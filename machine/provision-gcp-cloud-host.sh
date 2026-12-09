#!/usr/bin/env bash
# Provision or reconcile one isolated GCP Linux VM for a Black 4 Cloud customer
# agent host, inside Platform Control's private VPC (no public Funnel needed).
#
# Usage:
#   machine/provision-gcp-cloud-host.sh <slug> [options]
#
# Options:
#   --business-id <id>         Black 4 businessId bound to this customer VM (required)
#   --zone <zone>              GCP zone (default: us-west1-b)
#   --machine-type <type>      GCE machine type (default: e2-standard-2)
#   --disk-size <gb>           Boot disk GB (default: 50)
#   --static-ip                Reserve a dedicated static outbound IP for allowlists
#   --project <project>        GCP project (default: black4-platform-control)
#   --env <env>                Platform Control VPC env (default: production)
#   --skip-deploy              Only create/reconcile GCP infra, skip deploy.sh
#
# Safe to rerun: every step checks what already exists before creating it.
# Connects over Google IAP (--tunnel-through-iap); never opens public SSH.
set -euo pipefail

usage() {
  sed -n '2,18p' "$0" >&2
  exit 2
}

[ $# -ge 1 ] || usage
SLUG="$1"
shift
case "$SLUG" in
  ""|*[!a-z0-9-]*|-*|*-)
    echo "slug must be lowercase letters, digits and hyphens (e.g. northwind): $SLUG" >&2
    exit 1
    ;;
esac

PROJECT="${PROJECT:-black4-platform-control}"
ENV="${ENV:-production}"
REGION="${REGION:-us-west1}"
ZONE="${ZONE:-${REGION}-b}"
MACHINE_TYPE="${MACHINE_TYPE:-e2-standard-2}"
DISK_SIZE="${DISK_SIZE:-50}"
STATIC_IP=0
SKIP_DEPLOY=0
BUSINESS_ID="${BUSINESS_ID:-}"

while [ $# -gt 0 ]; do
  case "$1" in
    --business-id) BUSINESS_ID="$2"; shift 2 ;;
    --zone) ZONE="$2"; shift 2 ;;
    --machine-type) MACHINE_TYPE="$2"; shift 2 ;;
    --disk-size) DISK_SIZE="$2"; shift 2 ;;
    --static-ip) STATIC_IP=1; shift ;;
    --project) PROJECT="$2"; shift 2 ;;
    --env) ENV="$2"; shift 2 ;;
    --skip-deploy) SKIP_DEPLOY=1; shift ;;
    -h|--help) usage ;;
    *) echo "unknown option: $1" >&2; usage ;;
  esac
done

case "$BUSINESS_ID" in
  "")
    echo "--business-id <businessId> (or BUSINESS_ID env var) is required so customer-vm runner.json enforces strict tenant scope" >&2
    exit 1
    ;;
  *[!a-zA-Z0-9_-]*)
    echo "businessId contains invalid characters: $BUSINESS_ID" >&2
    exit 1
    ;;
esac

NETWORK="pc-${ENV}"
API_SUBNET_RANGE="10.30.0.0/24"
AGENTS_SUBNET="pc-${ENV}-agents-${REGION}"
AGENTS_SUBNET_RANGE="10.30.16.0/20"
if [ "$ENV" != "production" ]; then
  API_SUBNET_RANGE="10.20.0.0/24"
  AGENTS_SUBNET_RANGE="10.20.16.0/20"
fi
TAG="black4-agent-host"
VM_NAME="agent-host-${SLUG}"
IP_NAME="agent-host-${SLUG}-ip"
SNAPSHOT_POLICY="black4-agent-hosts-daily-${REGION}"
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

g() { gcloud --project "$PROJECT" --quiet "$@"; }
exists() { "$@" >/dev/null 2>&1; }
log() { printf '\n== %s\n' "$*"; }

log "1. Reconciling agent-host subnet (${AGENTS_SUBNET} in ${NETWORK})"
exists g compute networks subnets describe "$AGENTS_SUBNET" --region "$REGION" ||
  g compute networks subnets create "$AGENTS_SUBNET" \
    --network "$NETWORK" \
    --region "$REGION" \
    --range "$AGENTS_SUBNET_RANGE" \
    --enable-private-ip-google-access

log "2. Reconciling VPC firewall rules (private API -> 8410, IAP -> 22)"
exists g compute firewall-rules describe "pc-${ENV}-allow-api-to-agent-hosts" ||
  g compute firewall-rules create "pc-${ENV}-allow-api-to-agent-hosts" \
    --network "$NETWORK" \
    --direction INGRESS \
    --action ALLOW \
    --rules tcp:8410 \
    --source-ranges "$API_SUBNET_RANGE" \
    --target-tags "$TAG" \
    --description "Allow Platform Control Cloud Run API to reach agent-host door.mjs over private VPC."

exists g compute firewall-rules describe "pc-${ENV}-allow-iap-ssh-to-agent-hosts" ||
  g compute firewall-rules create "pc-${ENV}-allow-iap-ssh-to-agent-hosts" \
    --network "$NETWORK" \
    --direction INGRESS \
    --action ALLOW \
    --rules tcp:22 \
    --source-ranges "35.235.240.0/20" \
    --target-tags "$TAG" \
    --description "Allow Google IAP tunnel SSH into Black 4 Cloud agent hosts (no public SSH)."

log "3. Reconciling daily disk snapshot policy (${SNAPSHOT_POLICY})"
exists g compute resource-policies describe "$SNAPSHOT_POLICY" --region "$REGION" ||
  g compute resource-policies create snapshot-schedule "$SNAPSHOT_POLICY" \
    --region "$REGION" \
    --max-retention-days 7 \
    --on-source-disk-delete keep-auto-snapshots \
    --daily-schedule \
    --start-time 09:00 \
    --storage-location "$REGION"

EXTERNAL_IP=""
NET_ARGS="--subnet=${AGENTS_SUBNET} --no-address"
if [ "$STATIC_IP" = 1 ]; then
  log "4. Reconciling dedicated static outbound IP (${IP_NAME})"
  exists g compute addresses describe "$IP_NAME" --region "$REGION" ||
    g compute addresses create "$IP_NAME" --region "$REGION" --network-tier PREMIUM
  EXTERNAL_IP="$(g compute addresses describe "$IP_NAME" --region "$REGION" --format='value(address)')"
  NET_ARGS="--subnet=${AGENTS_SUBNET} --address=${EXTERNAL_IP}"
fi

log "5. Reconciling VM (${VM_NAME} in ${ZONE})"
if ! exists g compute instances describe "$VM_NAME" --zone "$ZONE"; then
  # shellcheck disable=SC2086
  g compute instances create "$VM_NAME" \
    --zone "$ZONE" \
    --machine-type "$MACHINE_TYPE" \
    --image-family ubuntu-2404-lts-amd64 \
    --image-project ubuntu-os-cloud \
    --boot-disk-size "${DISK_SIZE}GB" \
    --boot-disk-type pd-balanced \
    --tags "$TAG" \
    --labels "role=agent-host,env=${ENV},host-slug=${SLUG}" \
    --shielded-secure-boot \
    --shielded-vtpm \
    --shielded-integrity-monitoring \
    --metadata "enable-oslogin=FALSE,block-project-ssh-keys=FALSE" \
    $NET_ARGS
else
  STATUS="$(g compute instances describe "$VM_NAME" --zone "$ZONE" --format='value(status)')"
  if [ "$STATUS" != "RUNNING" ]; then
    log "Starting existing VM (${STATUS} -> RUNNING)"
    g compute instances start "$VM_NAME" --zone "$ZONE"
  fi
fi

# Ensure daily snapshot policy is attached to the boot disk.
if ! g compute disks describe "$VM_NAME" --zone "$ZONE" --format='value(resourcePolicies)' | grep -q "$SNAPSHOT_POLICY"; then
  g compute disks add-resource-policies "$VM_NAME" --zone "$ZONE" --resource-policies "$SNAPSHOT_POLICY"
fi

INTERNAL_IP="$(g compute instances describe "$VM_NAME" --zone "$ZONE" --format='value(networkInterfaces[0].networkIP)')"
if [ -z "$EXTERNAL_IP" ]; then
  EXTERNAL_IP="$(g compute instances describe "$VM_NAME" --zone "$ZONE" --format='value(networkInterfaces[0].accessConfigs[0].natIP)' || true)"
fi

log "VM network summary"
echo "  VM:           ${VM_NAME} (${ZONE})"
echo "  Internal IP:  ${INTERNAL_IP} (door: http://${INTERNAL_IP}:8410)"
echo "  Outbound IP:  ${EXTERNAL_IP:-Cloud NAT (pc-${ENV}-egress)}"

if [ "$SKIP_DEPLOY" = 1 ]; then
  exit 0
fi

log "6. Preparing OS prerequisites, 4G swap, Ops Agent, CLI toolkit parity, runner.json and door.json over IAP SSH"
g compute ssh "$VM_NAME" --zone "$ZONE" --tunnel-through-iap --command \
  "set -eu; \
   sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
     curl tar gzip sed procps python3 git unattended-upgrades ca-certificates \
     ripgrep jq gh ffmpeg pandoc poppler-utils sqlite3 zip unzip cloud-guest-utils \
     python3-pip python3-venv python3-pandas python3-openpyxl python3-pypdf \
     python3-docx python3-matplotlib python3-pil python3-requests; \
   if [ ! -f /swapfile ]; then sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile; fi; \
   swapon --show | grep -q /swapfile || sudo swapon /swapfile; \
   grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null; \
   echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-black4-swap.conf >/dev/null && sudo sysctl -q vm.swappiness=10; \
   if ! systemctl is-active --quiet google-cloud-ops-agent; then \
     curl -sSO https://dl.google.com/cloudagents/add-google-cloud-ops-agent-repo.sh && \
     sudo bash add-google-cloud-ops-agent-repo.sh --also-install && \
     rm -f add-google-cloud-ops-agent-repo.sh; \
   fi; \
   printf 'logging:\n  service:\n    pipelines: {}\nmetrics:\n  receivers:\n    hostmetrics:\n      type: hostmetrics\n      collection_interval: 60s\n  service:\n    pipelines:\n      default_pipeline:\n        receivers: [hostmetrics]\n' | sudo tee /etc/google-cloud-ops-agent/config.yaml >/dev/null; \
   sudo systemctl restart google-cloud-ops-agent; \
   mkdir -p \"\$HOME/workforce\"; \
   printf '{\"host\":\"%s\",\"port\":8410}\n' '${INTERNAL_IP}' > \"\$HOME/workforce/door.json\"; \
   printf '{\"profile\":\"customer-vm\",\"businessId\":\"%s\",\"allowedBusinessIds\":[\"%s\"]}\n' '${BUSINESS_ID}' '${BUSINESS_ID}' > \"\$HOME/workforce/runner.json\"; \
   chmod 600 \"\$HOME/workforce/door.json\" \"\$HOME/workforce/runner.json\""

log "7. Deploying Black 4 machine runtime via deploy.sh over IAP SSH"
# Stream the same deploy bundle over IAP SSH and run setup.sh.
(
  cd "$REPO_ROOT"
  # The machine files: one list, shared with deploy.sh and agentctl self-update.
  FILES=$(sed -e 's/#.*//' -e '/^[[:space:]]*$/d' machine/release-files.txt)
  # shellcheck disable=SC2086  # one path per word, by design
  COPYFILE_DISABLE=1 tar -czf - $FILES
) | g compute ssh "$VM_NAME" --zone "$ZONE" --tunnel-through-iap --command \
  "set -e; R=\$HOME/workforce; S=\$R/.staging; rm -rf \"\$S\"; mkdir -p \"\$S\"; tar -xzf - -C \"\$S\"; BLACK4_WORKFORCE_ROOT=\"\$R\" MACHINE_NAME='${SLUG}' sh \"\$S/machine/setup.sh\""

log "8. Verifying door /health on private VPC IP"
g compute ssh "$VM_NAME" --zone "$ZONE" --tunnel-through-iap --command \
  "curl -fsS http://${INTERNAL_IP}:8410/health; echo"

log "Done! Register this host in Platform Control:"
echo "  hostId:      ${SLUG}"
echo "  machineName: ${SLUG}"
echo "  doorUrl:     http://${INTERNAL_IP}:8410"
echo "  gcpInstance: ${VM_NAME}"
echo "  gcpZone:     ${ZONE}"
[ -n "$EXTERNAL_IP" ] && echo "  staticIp:    ${EXTERNAL_IP}"
