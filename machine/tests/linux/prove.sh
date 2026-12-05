#!/bin/sh
# Runs inside the container run.sh starts (the checkout is at /src, read-only).
set -eu
R="$HOME/workforce"; S="$R/.staging"
sudo chown "$(id -u)" "$R"  # a fresh Docker volume is root's
rm -rf "$S"; mkdir -p "$S"
(cd /src && tar -cf - machine bridge/black4-agent-mcp/black4-agent-mcp.mjs bridge/black4-agent-mcp/fi-gate.mjs bridge/black4-agent-mcp/package.json bridge/black4-agent-mcp/package-lock.json) | tar -xf - -C "$S"
echo "=== setup.sh on $(uname -s) $(uname -m), as $(id -un) (uid $(id -u))"
rc=0
BLACK4_WORKFORCE_ROOT="$R" sh "$S/machine/setup.sh" || rc=$?
echo "=== setup.sh exit $rc"
echo "=== versions"
export PATH="$R/bin:$PATH"  # as agents have it (agentctl agent_path)
for t in node buzz-acp buzz claude codex grok agy qwen playwright; do
  if [ -x "$R/bin/$t" ]; then
    case $t in buzz-acp) out=$("$R/bin/$t" --help 2>&1 | head -1) ;; *) out=$("$R/bin/$t" --version 2>&1 </dev/null | head -1) ;; esac
    printf '%-10s -> %s\n   %s\n' "$t" "$(readlink "$R/bin/$t")" "$out"
  else echo "$t: not installed"; fi
done
echo "=== browser"
"$R/bin/node" /src/machine/tests/linux/browser-check.mjs "$R" || echo "browser check FAILED"
echo "=== systemd units"
cat "$HOME/.config/systemd/user/black4-door.service" 2>/dev/null || echo "(no door unit: door.mjs not shipped?)"
echo "--- agentctl's unit for ~/workforce, and for a second root:"
/usr/bin/python3 - "$R/bin/agentctl" <<'PY'
import importlib.machinery, importlib.util, os, sys
loader = importlib.machinery.SourceFileLoader("agentctl", sys.argv[1])
spec = importlib.util.spec_from_loader("agentctl", loader); a = importlib.util.module_from_spec(spec); loader.exec_module(a)
print(a.systemd_unit_path()); print(a.systemd_unit())
a.set_root(os.environ["HOME"], "workforce-dev")
print(a.systemd_unit_path()); print(a.systemd_unit())
a.set_root(os.environ["HOME"])
os.environ.pop("AGENTCTL_NO_CRON", None)
a.ensure_persistence()  # what the first agent start does
print("written:", a.systemd_unit_path(), a.systemd_unit_path().exists())
print("systemctl --user answers:", a.systemctl("is-enabled", "--quiet", "black4-workforce.service"), "(None: no user manager in this container)")
print("doctor would say, with an agent activated:", a.persistence_state(True))
PY
echo "=== the agentctl test suite, on Linux"
suite=0
(cd /tmp && /usr/bin/python3 -B -m unittest discover -s /src/machine/tests) >"$R/run/test-suite.log" 2>&1 || suite=$?
tail -4 "$R/run/test-suite.log"
echo "=== done (setup.sh exit $rc, test suite exit $suite)"
[ "$rc" = 0 ] && [ "$suite" = 0 ]
