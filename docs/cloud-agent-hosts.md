# Black 4 Cloud — Customer Agent Host Fleet Operations

Status: current  
Owner: Black 4 platform  
Updated: 2026-12-01

Each customer on Black 4 Cloud runs on its own isolated GCP Linux VM inside Platform Control's private VPC (`pc-production`). Buzz reaches the host exclusively through `https://api.black4.ai/v1/agent-hosts/:hostId/agentctl` — no public Tailscale Funnel, no SSH keys on customer computers, and no `manifest.host` edits when adding customers.

## Network & Isolation Boundary

- **One VM per business:** Never co-locate two customers on one OS user or VM.
- **VPC subnet:** `pc-production-agents-us-west1` (`10.30.16.0/20`) inside `pc-production`.
- **Private ingress only:**
  - TCP `8410` allowed only from Platform Control's Cloud Run subnet (`10.30.0.0/24`) to tag `black4-agent-host`.
  - TCP `22` allowed only from Google IAP (`35.235.240.0/20`) to tag `black4-agent-host`.
  - `door.mjs` binds strictly to the VM's private VPC IP (`~/workforce/door.json`: `{"host": "<internal-ip>", "port": 8410}`) and still verifies single-use 60-second ES256 passes signed by `api.black4.ai` with body SHA-256 and `jti` replay protection.

## Provisioning a New Customer Host

```sh
chmod +x machine/provision-gcp-cloud-host.sh
machine/provision-gcp-cloud-host.sh <slug> --business-id <businessId> --static-ip
```

The script is idempotent and reconciles:
1. Subnet `pc-production-agents-us-west1`, VPC firewall rules, and the 7-day daily snapshot schedule.
2. Ubuntu 24.04 LTS `e2-standard-2` (or `--machine-type e2-medium`) VM with shielded boot and optional dedicated static outbound IP for customer ERP/firewall allowlists.
3. `~/workforce/door.json` pinned to the VM's private VPC IP and `~/workforce/runner.json` (mode `0600`) pinned to `{"profile":"customer-vm","businessId":"<businessId>","allowedBusinessIds":["<businessId>"]}`.
4. Full `machine/setup.sh` install over IAP SSH (Node, `buzz-acp`, pinned CLIs/adapters, Playwright Chromium, `systemd --user` + linger, `door.mjs`, `agentctl doctor`).
5. Live `/health` verification on `http://<internal-ip>:8410/health`.

Then register the host in Platform Control (`POST /api/v1/agent-hosts`) with `label: "<Business> Cloud"`. Authorized people in that business immediately see **`<Business> Cloud`** under **Installed in the Community** in Buzz.

## Day-2 Fleet Management

- **`runner.json` backfill (pins the host allowlist):** `agentctl` falls back to each agent's own business when a `customer-vm` host's `~/workforce/runner.json` lacks `businessId`/`allowedBusinessIds`, so old VMs keep running. To pin the host allowlist on an existing customer VM that was provisioned with only `{"profile":"customer-vm"}`, atomically stamp `~/workforce/runner.json` (mode `0600`) with `{"profile":"customer-vm","businessId":"<businessId>","allowedBusinessIds":["<businessId>"]}` and read it back over IAP SSH to confirm before restarting agents.
- **Runtime upgrades:** Re-run `machine/provision-gcp-cloud-host.sh <slug> --business-id <businessId>` (or pipe `machine/deploy.sh` over IAP SSH). Roll to a staging/canary host first, confirm `/health`, `agentctl doctor`, and clean restarts, then roll to production customer VMs.
- **OS patching:** Ubuntu `unattended-upgrades` applies security patches automatically without unscheduled reboots. Kernel reboots run in a maintenance window; `loginctl enable-linger` and `@reboot` cron restore `door.mjs` and all activated agents within 60 seconds.
- **Health checks & capacity:** Probe `POST /api/v1/agent-hosts/:hostId/health` from Platform Control. Each host ships with a 4 GB swapfile (`vm.swappiness=10`), metrics-only `google-cloud-ops-agent`, and `BUZZ_ACP_IDLE_POOL_SLEEP=1800` (non-heartbeat agents release idle child processes after 30 minutes). `machine/autoscale-gcp-cloud-hosts.py` (run every 15 minutes as the `agent-host-autoscale` Cloud Run Job) automatically resizes disks online (+25 GB, capped at 200 GB) above 80% usage and steps up machine type (`e2-medium` → `e2-standard-2` → `e2-standard-4` → `e2-standard-8`) above 80% sustained 30-minute RAM.
- **API keys & spend caps:** Shared customer agents run on metered API keys (`pays: "key"`) with hard monthly provider caps (managed by Black 4 or customer BYOK).
- **Backup & offboarding:** Daily 7-day snapshots support <5-minute disk recovery. To offboard or emergency-stop a customer host, set `status: "paused"` or `"retired"` via `PATCH /api/v1/agent-hosts/:hostId` (blocks proxy immediately and removes the host from Buzz), revoke provider keys, stop the VM, and delete disks after the retention window.
