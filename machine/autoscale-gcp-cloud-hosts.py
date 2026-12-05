#!/usr/bin/env python3
"""Vertical autoscaler for Black 4 Cloud customer agent host VMs.

Inspects every RUNNING GCE VM labeled role=agent-host in a GCP project using
Cloud Monitoring Ops Agent metrics:
  - RAM: if 30-min average memory/percent_used (state=used) >= RAM_THRESHOLD
    (default 80%) with at least MIN_RAM_SAMPLES samples, steps the VM up one
    rung on the E2 ladder (e2-medium -> e2-standard-2 -> e2-standard-4 ->
    e2-standard-8, capped at e2-standard-8).
  - Disk: if 15-min average disk/percent_used (state=used, root device) >=
    DISK_THRESHOLD (default 80%), resizes the boot disk online by +DISK_STEP_GB
    (default 25 GB, capped at DISK_MAX_GB = 200 GB).

Uses only Python stdlib + GCP metadata/ADC token (or `gcloud auth print-access-token`
when run locally) so it runs in any tiny Python/gcloud container with zero pip deps.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

LADDER = ["e2-medium", "e2-standard-2", "e2-standard-4", "e2-standard-8"]

PROJECT = os.environ.get("GCP_PROJECT", "black4-platform-control")
RAM_THRESHOLD = float(os.environ.get("RAM_THRESHOLD_PCT", "80"))
RAM_WINDOW_MIN = int(os.environ.get("RAM_WINDOW_MIN", "30"))
MIN_RAM_SAMPLES = int(os.environ.get("MIN_RAM_SAMPLES", "10"))
DISK_THRESHOLD = float(os.environ.get("DISK_THRESHOLD_PCT", "80"))
DISK_WINDOW_MIN = int(os.environ.get("DISK_WINDOW_MIN", "15"))
DISK_STEP_GB = int(os.environ.get("DISK_STEP_GB", "25"))
DISK_MAX_GB = int(os.environ.get("DISK_MAX_GB", "200"))
DRY_RUN = os.environ.get("DRY_RUN", "false").lower() in ("1", "true", "yes")


def get_access_token() -> str:
    # 1. Try GCP metadata server (Cloud Run Job / GCE)
    req = urllib.request.Request(
        "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
        headers={"Metadata-Flavor": "Google"},
    )
    try:
        with urllib.request.urlopen(req, timeout=2) as resp:
            return json.loads(resp.read().decode())["access_token"]
    except Exception:
        pass
    # 2. Fallback to gcloud CLI for local runs
    out = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    if not out:
        raise RuntimeError("Could not obtain GCP access token")
    return out


def api_request(token: str, method: str, url: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Authorization": f"Bearer {token}"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")
        raise RuntimeError(f"{method} {url} -> HTTP {e.code}: {detail}") from e


def wait_zone_op(token: str, zone: str, op_name: str, timeout_s: int = 300) -> None:
    url = f"https://compute.googleapis.com/compute/v1/projects/{PROJECT}/zones/{zone}/operations/{op_name}"
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        op = api_request(token, "GET", url)
        if op.get("status") == "DONE":
            if op.get("error"):
                raise RuntimeError(f"GCE op {op_name} failed: {op['error']}")
            return
        time.sleep(3)
    raise TimeoutError(f"GCE op {op_name} timed out after {timeout_s}s")


def list_agent_hosts(token: str) -> list[dict]:
    url = (
        f"https://compute.googleapis.com/compute/v1/projects/{PROJECT}/aggregated/instances"
        f"?filter={urllib.parse.quote('labels.role=agent-host AND status=RUNNING')}"
    )
    data = api_request(token, "GET", url)
    hosts = []
    for zone_key, entry in (data.get("items") or {}).items():
        for inst in entry.get("instances") or []:
            zone = inst["zone"].rsplit("/", 1)[-1]
            mtype = inst["machineType"].rsplit("/", 1)[-1]
            boot_disk = next((d for d in inst.get("disks") or [] if d.get("boot")), None)
            hosts.append({
                "id": str(inst["id"]),
                "name": inst["name"],
                "zone": zone,
                "machine_type": mtype,
                "boot_disk_name": boot_disk["source"].rsplit("/", 1)[-1] if boot_disk else None,
                "boot_disk_gb": int(boot_disk.get("diskSizeGb", 0)) if boot_disk else 0,
            })
    return hosts


def query_metric_avg(token: str, metric_filter: str, window_min: int) -> tuple[float | None, int]:
    now = dt.datetime.now(dt.timezone.utc)
    start = now - dt.timedelta(minutes=window_min)
    params = urllib.parse.urlencode({
        "filter": metric_filter,
        "interval.startTime": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "interval.endTime": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
    })
    url = f"https://monitoring.googleapis.com/v3/projects/{PROJECT}/timeSeries?{params}"
    data = api_request(token, "GET", url)
    values = []
    for series in data.get("timeSeries") or []:
        for pt in series.get("points") or []:
            val = pt.get("value", {})
            if "doubleValue" in val:
                values.append(float(val["doubleValue"]))
            elif "int64Value" in val:
                values.append(float(val["int64Value"]))
    if not values:
        return None, 0
    return sum(values) / len(values), len(values)


ROOT_DEVICES = ("/dev/root", "/dev/sda1", "/dev/nvme0n1p1", "sda1", "nvme0n1p1")


def scale_disk_if_needed(token: str, host: dict) -> bool:
    if not host["boot_disk_name"] or host["boot_disk_gb"] <= 0:
        return False
    filt = (
        f'metric.type="agent.googleapis.com/disk/percent_used" '
        f'AND resource.labels.instance_id="{host["id"]}" '
        f'AND metric.labels.state="used"'
    )
    now = dt.datetime.now(dt.timezone.utc)
    start = now - dt.timedelta(minutes=DISK_WINDOW_MIN)
    params = urllib.parse.urlencode({
        "filter": filt,
        "interval.startTime": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "interval.endTime": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
    })
    url = f"https://monitoring.googleapis.com/v3/projects/{PROJECT}/timeSeries?{params}"
    data = api_request(token, "GET", url)
    values = []
    matched_device = None
    for series in data.get("timeSeries") or []:
        dev = (series.get("metric", {}).get("labels") or {}).get("device", "")
        if dev not in ROOT_DEVICES:
            continue
        matched_device = dev
        for pt in series.get("points") or []:
            val = pt.get("value", {})
            if "doubleValue" in val:
                values.append(float(val["doubleValue"]))
            elif "int64Value" in val:
                values.append(float(val["int64Value"]))
    avg = (sum(values) / len(values)) if values else None
    n = len(values)
    print(f"[{host['name']}] disk_used={f'{avg:.1f}%' if avg is not None else 'n/a'} (device={matched_device or 'none'}, samples={n}, current={host['boot_disk_gb']}GB)")
    if avg is None or avg < DISK_THRESHOLD:
        return False
    new_gb = min(host["boot_disk_gb"] + DISK_STEP_GB, DISK_MAX_GB)
    if new_gb <= host["boot_disk_gb"]:
        print(f"[{host['name']}] disk already at cap ({DISK_MAX_GB}GB); skipping resize")
        return False
    print(f"[{host['name']}] ACTION: resizing disk {host['boot_disk_name']} {host['boot_disk_gb']}GB -> {new_gb}GB (dry_run={DRY_RUN})")
    if DRY_RUN:
        return True
    url = (
        f"https://compute.googleapis.com/compute/v1/projects/{PROJECT}/zones/{host['zone']}"
        f"/disks/{host['boot_disk_name']}/resize"
    )
    op = api_request(token, "POST", url, {"sizeGb": str(new_gb)})
    wait_zone_op(token, host["zone"], op["name"])
    print(f"[{host['name']}] disk resized to {new_gb}GB")
    return True


def scale_ram_if_needed(token: str, host: dict) -> bool:
    filt = (
        f'metric.type="agent.googleapis.com/memory/percent_used" '
        f'AND resource.labels.instance_id="{host["id"]}" '
        f'AND metric.labels.state="used"'
    )
    avg, n = query_metric_avg(token, filt, RAM_WINDOW_MIN)
    print(f"[{host['name']}] ram_used={f'{avg:.1f}%' if avg is not None else 'n/a'} (samples={n}, type={host['machine_type']})")
    if avg is None or n < MIN_RAM_SAMPLES or avg < RAM_THRESHOLD:
        return False
    if host["machine_type"] not in LADDER:
        print(f"[{host['name']}] machine type {host['machine_type']} not in ladder {LADDER}; skipping")
        return False
    idx = LADDER.index(host["machine_type"])
    if idx + 1 >= len(LADDER):
        print(f"[{host['name']}] already at max rung ({LADDER[-1]}); skipping vertical scale")
        return False
    next_type = LADDER[idx + 1]
    print(f"[{host['name']}] ACTION: scaling {host['machine_type']} -> {next_type} (dry_run={DRY_RUN})")
    if DRY_RUN:
        return True
    base = f"https://compute.googleapis.com/compute/v1/projects/{PROJECT}/zones/{host['zone']}/instances/{host['name']}"
    op = api_request(token, "POST", f"{base}/stop")
    wait_zone_op(token, host["zone"], op["name"])
    op = api_request(
        token,
        "POST",
        f"{base}/setMachineType",
        {"machineType": f"zones/{host['zone']}/machineTypes/{next_type}"},
    )
    wait_zone_op(token, host["zone"], op["name"])
    op = api_request(token, "POST", f"{base}/start")
    wait_zone_op(token, host["zone"], op["name"])
    print(f"[{host['name']}] scaled to {next_type} and restarted")
    return True


def main() -> int:
    token = get_access_token()
    hosts = list_agent_hosts(token)
    print(f"Checking {len(hosts)} running agent-host VM(s) in {PROJECT} (dry_run={DRY_RUN})")
    for host in hosts:
        try:
            scale_disk_if_needed(token, host)
            scale_ram_if_needed(token, host)
        except Exception as exc:
            print(f"[{host['name']}] ERROR: {exc}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
