import os
import subprocess
import tempfile
import unittest
from pathlib import Path


class HostProvisioningTest(unittest.TestCase):
    def test_new_vm_uses_instance_ssh_keys(self):
        script = Path(__file__).resolve().parents[1] / "provision-gcp-cloud-host.sh"
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            calls = root / "calls"
            stub = root / "gcloud"
            stub.write_text("""#!/bin/sh
echo "$*" >> "$CALLS"
case "$*" in
  *"instances describe agent-host-fixture --zone us-west1-b") exit 1 ;;
  *"value(resourcePolicies)"*) echo black4-agent-hosts-daily-us-west1 ;;
esac
""")
            stub.chmod(0o755)
            env = dict(os.environ, PATH=directory + os.pathsep + os.environ["PATH"], CALLS=str(calls))
            subprocess.run(["bash", str(script), "fixture", "--skip-deploy", "--zone", "us-west1-b",
                            "--project", "fixture", "--env", "staging"], env=env, check=True, capture_output=True)
            create, = [line.split() for line in calls.read_text().splitlines() if "instances create" in line]
            metadata = create[create.index("--metadata") + 1].split(",")
            self.assertIn("block-project-ssh-keys=TRUE", metadata)
