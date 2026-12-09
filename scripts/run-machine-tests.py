#!/usr/bin/env python3
"""Run machine/tests unittest cases in parallel shards across isolated subprocesses."""

from __future__ import annotations

import concurrent.futures
import os
import subprocess
import sys
import time
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TESTS_DIR = ROOT / "machine" / "tests"


def collect_test_ids(suite: unittest.TestSuite) -> list[str]:
    ids: list[str] = []
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            ids.extend(collect_test_ids(item))
        else:
            ids.append(item.id())
    return ids


def run_shard(shard: list[str]) -> tuple[int, int, str, str]:
    env = os.environ.copy()
    existing_pythonpath = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = f"{TESTS_DIR}{os.pathsep}{existing_pythonpath}" if existing_pythonpath else str(TESTS_DIR)
    proc = subprocess.run(
        [sys.executable, "-m", "unittest", *shard],
        cwd=str(ROOT),
        env=env,
        capture_output=True,
        text=True,
    )
    return len(shard), proc.returncode, proc.stdout, proc.stderr


def main() -> int:
    started = time.monotonic()
    os.chdir(ROOT)
    loader = unittest.TestLoader()
    suite = loader.discover(start_dir="machine/tests")
    test_ids = collect_test_ids(suite)
    if not test_ids:
        print(f"No unittest cases discovered in {TESTS_DIR}", file=sys.stderr)
        return 1

    env_workers = os.environ.get("MACHINE_TEST_WORKERS")
    default_workers = min(max(1, os.cpu_count() or 1), 4)
    workers = max(1, int(env_workers)) if env_workers else default_workers
    workers = min(workers, len(test_ids))

    # Round-robin sharding balances slow sleep/subprocess tests evenly across workers.
    shards: list[list[str]] = [[] for _ in range(workers)]
    for index, test_id in enumerate(test_ids):
        shards[index % workers].append(test_id)

    failed = False
    completed = 0
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        futures = [pool.submit(run_shard, shard) for shard in shards]
        for future in concurrent.futures.as_completed(futures):
            count, code, out, err = future.result()
            completed += count
            if code != 0:
                failed = True
                if out:
                    sys.stdout.write(out)
                if err:
                    sys.stderr.write(err)

    elapsed = time.monotonic() - started
    if failed:
        print(f"FAILED: {completed} machine tests across {workers} workers in {elapsed:.2f}s", file=sys.stderr)
        return 1

    print(f"Ran {completed} machine tests across {workers} workers in {elapsed:.2f}s (OK)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
