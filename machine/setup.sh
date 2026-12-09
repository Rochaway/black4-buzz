#!/bin/sh
# Installs what a Buzz agent needs on a Black 4 machine, under ~/workforce.
# Run from a checkout, on a computer that can reach the machine:
#   machine/deploy.sh <machine> [name]
# That copies agentctl and the Black 4 connector next to this script and runs
# it there. Piped on its own (ssh <machine> 'sh -s' < machine/setup.sh) it
# installs Node and the ACP adapters only.
# MACHINE_NAME is what machine.status reports (default: the host name).
# Safe to run again: it only fetches what is missing. No sudo on a Mac; on
# Linux, root or passwordless sudo only for Chromium's system libraries and
# `loginctl enable-linger` (printed as commands to run when neither is there).
# Runs on Apple Silicon Macs and on Linux (x86_64 and aarch64, glibc); every
# download is pinned and checked against the hash for that platform below.
set -eu

NODE_VERSION=24.22.3
NODE_SHA256=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd  # node-v24.22.3-darwin-arm64.tar.gz
NODE_SHA256_LINUX_X64=061ec3e3062115705b56b51fa9cc330ab50d34b6969387d4e4b1a50c6809acc2  # node-v24.22.3-linux-x64.tar.gz (nodejs.org SHASUMS256.txt)
NODE_SHA256_LINUX_ARM64=261af2af250dfd7e9f25cf151d1b2713a0adf8f10a9ad116c4947f68627affe8  # node-v24.22.3-linux-arm64.tar.gz (nodejs.org SHASUMS256.txt)
# buzz-acp is Buzz's headless harness. On a Mac it is vendored by hand into
# vendor/buzz-0.5.30 (machine/pins.json). On Linux it comes out of Buzz's own
# package for the same release; Buzz 0.5.30 publishes one for amd64 only.
BUZZ_RELEASE=0.5.30
BUZZ_DEB_SHA256_AMD64=1834e4db989637a800e481d48ea2d0a743d31d62bcb9d0361ca8d253828324d6  # Buzz_0.5.30_amd64.deb (the release's own digest)
# The ACP adapters must speak the protocol of the buzz-acp harness, which is
# Buzz 0.5.30's (vendor/buzz-0.5.30). Its initialize offers protocolVersion 2
# with a `clientInfo` field. @agentclientprotocol/sdk 2.0.1 and later reject
# that shape with -32602 (they want `info`), so agents never start. SDK 2.0.0
# and 1.x answer with protocolVersion 1, which buzz-acp accepts. These are the
# newest adapters on such an SDK; each SDK is pinned exactly below. Move these
# only together with the vendored Buzz, and check the initialize handshake.
CLAUDE_ACP_VERSION=0.94.0   # @agentclientprotocol/claude-agent-acp (SDK 2.0.0)
CLAUDE_ACP_SDK=2.0.0
CODEX_ACP_VERSION=2.2.2     # @agentclientprotocol/codex-acp (SDK ^1.5.0)
CODEX_ACP_SDK=1.9.0
# codex-acp runs the Codex CLI's app-server; it depends on @openai/codex
# ^0.160.1, held here to the exact build it was tested with. agentctl runs the
# same CLI for sign-in (codex login --device-auth) and the sign-in check.
CODEX_CLI_VERSION=0.160.1   # @openai/codex
# Grok Build is xAI's own CLI and ACP agent (grok agent stdio). xAI publishes
# no checksums, so this is the SHA-256 of the gzip from x.ai/cli that was
# checked against buzz-acp (Apple-signed, team 5Y6N3AJ54S).
GROK_VERSION=1.0.70
GROK_SHA256=9c83a2b8b28064574b65e1fa50e8342dd5d797d81c5c724c1d60bb0ad35e3199  # grok-1.0.70-macos-aarch64.gz
GROK_SHA256_LINUX_X64=11d27a30adfb75c4b9b180072ab27412a1916f054ff5497ab70fb9a77d304bcc  # grok-1.0.70-linux-x86_64.gz
GROK_SHA256_LINUX_ARM64=0d9e47fc2cb14db2f52f99e9289c41b3723b64de05c284a9f18c2e8df52550cf  # grok-1.0.70-linux-aarch64.gz
# Qwen Code is Alibaba's CLI and ACP agent (qwen --acp), run on QwenCloud's API
# with a key agentctl keeps in secrets/qwen. It is installed in its own folder
# (vendor/qwen-code) so moving this pin never reinstalls the adapters above.
QWEN_CODE_VERSION=0.27.4   # @qwen-code/qwen-code
# Antigravity is Google's CLI and ACP agent (agy acp), run on a Gemini
# subscription or a Gemini API key. Google's installer fetches the newest build
# from a manifest; this takes the exact build that was checked against buzz-acp
# (Apple-signed, team EQHXZ8M8AV) and its SHA-512 from that manifest. Its
# folder is read-only, so the CLI cannot replace itself with a newer build.
# Google publishes the same build for Linux (its manifests have moved on to a
# newer build, so the Linux hashes are of the downloads, checked on 2026-11-28).
ANTIGRAVITY_VERSION=1.5.18
ANTIGRAVITY_BUILD=1.5.18-6386224290725888
ANTIGRAVITY_SHA512=d10e124f5eb4da94ebb6c494cd2e7b38744f9f66e8e87145d2cbad1cbd3c4160fd88a79cd4220dfce7c9da0ddead652346bcc839914575f6447438ae8d1d5dcc  # cli_mac_arm64.tar.gz
ANTIGRAVITY_SHA512_LINUX_X64=ef379ec869719112f696e8c7cfddf776618712e58fc38e53df80801d6528abb4677782c7c8778f9c09c9123fa44c2c32675d228c06f2a8f7a8f4214e75f5bb26  # cli_linux_x64.tar.gz
ANTIGRAVITY_SHA512_LINUX_ARM64=6c59cbce5a7632083dd4ef594296e52ce0abdc12f8b4ecb55523e093748cf178f8f8383d7e51e9ed7859ea6e46c83a43a7b46364b0e033dd13afb24d6bfbe4c8  # cli_linux_arm64.tar.gz
# The Antigravity quota reader: a newer build used only for `agy usage`, which
# the agents' build above lacks. Agents never run it; agentctl runs it on a
# private copy of a sign-in, so it never touches an agent's home. It is not
# needed to run agents, so a failed download only leaves quota unread.
AGY_QUOTA_VERSION=1.5.27
AGY_QUOTA_BUILD=1.5.27-6126849739325440
AGY_QUOTA_SHA512=3a6b3b50c27d2977439518818bfedb18f76df7248be7b0a9fe8cfdc2fd70e1fdd761be1fff08ef58311f9b90484ae80cf169d00a4925ecbdd8307875423b1ff2  # cli_mac_arm64.tar.gz
AGY_QUOTA_SHA512_LINUX_X64=10e4b681c388e020d56f25e07c1838d5dee2a23a57b2cd36bc354c02a58d212b6cbc3b0b7e713c8acd697ac1e74317abbd60aeebb6351ae21c3a158c7ecef8be  # cli_linux_x64.tar.gz
AGY_QUOTA_SHA512_LINUX_ARM64=a3fd0c0844122e9c49471dca97064a34767291243466465be87ade0a258c2f3f36b206b3d0b3c4d281464a8541f56f8675c179952bb258b75d018b95e4d2bf23  # cli_linux_arm64.tar.gz
# The browser, on Linux: Playwright's Chromium, headless. The npm package is
# pinned; `playwright install chromium` fetches the Chromium build that
# version was released with. A Mac has its own browsers.
PLAYWRIGHT_VERSION=1.65.1

# BLACK4_WORKFORCE_ROOT puts a second runner beside the real one (for example
# $HOME/workforce-dev), with its own agents, sign-ins and cron lines.
ROOT="${BLACK4_WORKFORCE_ROOT:-$HOME/workforce}"
case "$ROOT" in /*) ;; *) ROOT="$HOME/$ROOT" ;; esac
# Files shipped with this script by deploy.sh (absent when piped to sh -s).
case "$0" in
  */setup.sh) SRC=$(cd "$(dirname "$0")/.." && pwd) ;;
  *) SRC=/nonexistent ;;
esac
VENDOR="$ROOT/vendor"
BIN="$ROOT/bin"
ACP_DIR="$VENDOR/acp"

# The platform: which build of each pinned download, and its hash. The pins
# above are the Mac's; on Linux the checks below compare against this
# platform's, taken from its own pin here.
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)
    OS=darwin; NODE_PLATFORM=darwin-arm64; BUZZ_DEB_ARCH=
    GROK_FILE="grok-$GROK_VERSION-macos-aarch64.gz"; AGY_FILE=darwin-arm/cli_mac_arm64.tar.gz ;;
  Linux-x86_64)
    OS=linux; NODE_PLATFORM=linux-x64; NODE_SHA256=$NODE_SHA256_LINUX_X64
    GROK_FILE="grok-$GROK_VERSION-linux-x86_64.gz"; GROK_SHA256=$GROK_SHA256_LINUX_X64
    AGY_FILE=linux-x64/cli_linux_x64.tar.gz; ANTIGRAVITY_SHA512=$ANTIGRAVITY_SHA512_LINUX_X64; AGY_QUOTA_SHA512=$AGY_QUOTA_SHA512_LINUX_X64
    BUZZ_DEB_ARCH=amd64; BUZZ_DEB_SHA256=$BUZZ_DEB_SHA256_AMD64 ;;
  Linux-aarch64)
    OS=linux; NODE_PLATFORM=linux-arm64; NODE_SHA256=$NODE_SHA256_LINUX_ARM64
    GROK_FILE="grok-$GROK_VERSION-linux-aarch64.gz"; GROK_SHA256=$GROK_SHA256_LINUX_ARM64
    AGY_FILE=linux-arm/cli_linux_arm64.tar.gz; ANTIGRAVITY_SHA512=$ANTIGRAVITY_SHA512_LINUX_ARM64; AGY_QUOTA_SHA512=$AGY_QUOTA_SHA512_LINUX_ARM64
    BUZZ_DEB_ARCH= ;;  # Buzz 0.5.30 publishes no Linux arm64 package
  *) echo "this script is for Apple Silicon Macs and Linux on x86_64 or aarch64, not $(uname -s) $(uname -m)" >&2; exit 1 ;;
esac
NODE_DIR="$VENDOR/node-v$NODE_VERSION-$NODE_PLATFORM"
# A file's SHA-256 or SHA-512: macOS's shasum, or coreutils on Linux.
digest() {
  if [ "$OS" = darwin ]; then /usr/bin/shasum -a "$1" "$2"; else "sha$1sum" "$2"; fi | cut -d' ' -f1
}
if [ "$OS" = linux ]; then
  missing=""
  for tool in /usr/bin/curl /usr/bin/tar /usr/bin/gzip /usr/bin/sed /bin/ps /usr/bin/python3; do [ -x "$tool" ] || missing="$missing $(basename "$tool")"; done
  [ -z "$missing" ] || { echo "install these first (Debian/Ubuntu: sudo apt-get install -y curl tar gzip sed procps python3):$missing" >&2; exit 1; }
fi
mkdir -p "$VENDOR" "$BIN" "$ROOT/logins" "$ROOT/secrets" "$ROOT/run" "$ROOT/homes"
chmod 700 "$ROOT/logins" "$ROOT/secrets" "$ROOT/run" "$ROOT/homes"

if [ ! -x "$NODE_DIR/bin/node" ]; then
  tmp=$(mktemp -d "$VENDOR/.node.XXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  echo "downloading Node $NODE_VERSION"
  /usr/bin/curl -fsSL -o "$tmp/node.tar.gz" "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-$NODE_PLATFORM.tar.gz"
  got=$(digest 256 "$tmp/node.tar.gz")
  [ "$got" = "$NODE_SHA256" ] || { echo "Node download checksum mismatch: $got" >&2; exit 1; }
  /usr/bin/tar -xzf "$tmp/node.tar.gz" -C "$tmp"
  rm -rf "$NODE_DIR"
  mv "$tmp/node-v$NODE_VERSION-$NODE_PLATFORM" "$NODE_DIR"
  rm -rf "$tmp"
  trap - EXIT
fi
for tool in node npm npx; do ln -sfn "$NODE_DIR/bin/$tool" "$BIN/$tool"; done
export PATH="$NODE_DIR/bin:/usr/bin:/bin"

# buzz-acp and the buzz CLI on Linux, out of Buzz's own package for the pinned
# release, into the folder agentctl reads the version from (vendor/buzz-0.5.30,
# as on a Mac, where they are put there by hand).
if [ "$OS" = linux ]; then
  BUZZ_DIR="$VENDOR/buzz-$BUZZ_RELEASE"
  if [ ! -x "$BUZZ_DIR/buzz-acp" ]; then
    if [ -z "$BUZZ_DEB_ARCH" ]; then
      echo "buzz-acp: Buzz $BUZZ_RELEASE publishes no Linux $(uname -m) build. Build buzz-acp and buzz from block/buzz at desktop-v$BUZZ_RELEASE and put them in $BUZZ_DIR; until then this machine cannot run agents (doctor says so below)." >&2
    else
      tmp=$(mktemp -d "$VENDOR/.buzz.XXXXXX")
      trap 'rm -rf "$tmp"' EXIT
      echo "downloading Buzz $BUZZ_RELEASE ($BUZZ_DEB_ARCH) for buzz-acp"
      /usr/bin/curl -fsSL -o "$tmp/buzz.deb" "https://github.com/block/buzz/releases/download/desktop-v$BUZZ_RELEASE/Buzz_${BUZZ_RELEASE}_$BUZZ_DEB_ARCH.deb"
      got=$(digest 256 "$tmp/buzz.deb")
      [ "$got" = "$BUZZ_DEB_SHA256" ] || { echo "Buzz download checksum mismatch: $got" >&2; exit 1; }
      # A .deb is an ar archive around data.tar.gz: dpkg-deb reads it on
      # Debian and Ubuntu, ar (binutils) anywhere else.
      if [ -x /usr/bin/dpkg-deb ]; then
        /usr/bin/dpkg-deb --fsys-tarfile "$tmp/buzz.deb" | /usr/bin/tar -xf - -C "$tmp" usr/bin/buzz-acp usr/bin/buzz
      else
        (cd "$tmp" && ar x buzz.deb data.tar.gz) && /usr/bin/tar -xzf "$tmp/data.tar.gz" -C "$tmp" usr/bin/buzz-acp usr/bin/buzz
      fi
      mkdir -p "$tmp/out"
      mv "$tmp/usr/bin/buzz-acp" "$tmp/usr/bin/buzz" "$tmp/out/"
      chmod 755 "$tmp/out/buzz-acp" "$tmp/out/buzz"
      "$tmp/out/buzz-acp" --help </dev/null >/dev/null
      rm -rf "$BUZZ_DIR"
      mv "$tmp/out" "$BUZZ_DIR"
      rm -rf "$tmp"
      trap - EXIT
    fi
  fi
  for tool in buzz-acp buzz; do
    if [ -x "$BUZZ_DIR/$tool" ]; then ln -sfn "$BUZZ_DIR/$tool" "$BIN/$tool"; fi
  done
fi

want="@agentclientprotocol/claude-agent-acp@$CLAUDE_ACP_VERSION (sdk $CLAUDE_ACP_SDK) @agentclientprotocol/codex-acp@$CODEX_ACP_VERSION (sdk $CODEX_ACP_SDK, codex $CODEX_CLI_VERSION)"
have=$(cat "$ACP_DIR/.installed" 2>/dev/null || true)
if [ "$have" != "$want" ]; then
  echo "installing $want"
  rm -rf "$ACP_DIR"
  mkdir -p "$ACP_DIR"
  cat > "$ACP_DIR/package.json" <<JSON
{
  "name": "workforce-acp",
  "private": true,
  "dependencies": {
    "@agentclientprotocol/claude-agent-acp": "$CLAUDE_ACP_VERSION",
    "@agentclientprotocol/codex-acp": "$CODEX_ACP_VERSION"
  },
  "overrides": {
    "@agentclientprotocol/claude-agent-acp": { "@agentclientprotocol/sdk": "$CLAUDE_ACP_SDK" },
    "@agentclientprotocol/codex-acp": { "@agentclientprotocol/sdk": "$CODEX_ACP_SDK", "@openai/codex": "$CODEX_CLI_VERSION" }
  }
}
JSON
  npm install --prefix "$ACP_DIR" --no-fund --no-audit --loglevel=error
  echo "$want" > "$ACP_DIR/.installed"
fi
for tool in claude-agent-acp codex-acp; do ln -sfn "$ACP_DIR/node_modules/.bin/$tool" "$BIN/$tool"; done
# The Claude Code binary bundled with the adapter is what agents run; agentctl
# uses the same one for sign-in and for checking the stored credential.
ln -sfn "$ACP_DIR/node_modules/@anthropic-ai/claude-agent-sdk-$NODE_PLATFORM/claude" "$BIN/claude"
# Likewise the Codex CLI that codex-acp runs.
ln -sfn "$ACP_DIR/node_modules/.bin/codex" "$BIN/codex"

# Grok Build, one signed binary per version, checked against the pinned hash.
GROK_DIR="$VENDOR/grok-$GROK_VERSION"
if [ ! -x "$GROK_DIR/grok" ]; then
  tmp=$(mktemp -d "$VENDOR/.grok.XXXXXX")
  trap 'rm -rf "$tmp"' EXIT
  echo "downloading Grok $GROK_VERSION"
  /usr/bin/curl -fsSL -o "$tmp/grok.gz" "https://x.ai/cli/$GROK_FILE"
  got=$(digest 256 "$tmp/grok.gz")
  [ "$got" = "$GROK_SHA256" ] || { echo "Grok download checksum mismatch: $got" >&2; exit 1; }
  /usr/bin/gzip -dc "$tmp/grok.gz" > "$tmp/grok"
  chmod 755 "$tmp/grok"
  "$tmp/grok" --version </dev/null >/dev/null
  rm -f "$tmp/grok.gz"
  rm -rf "$GROK_DIR"
  mv "$tmp" "$GROK_DIR"
  trap - EXIT
fi
ln -sfn "$GROK_DIR/grok" "$BIN/grok"

# Antigravity, one signed binary per build, checked against the pinned hash.
AGY_DIR="$VENDOR/antigravity-$ANTIGRAVITY_VERSION"
if [ ! -x "$AGY_DIR/agy" ]; then
  tmp=$(mktemp -d "$VENDOR/.antigravity.XXXXXX")
  trap 'chmod -R u+w "$tmp" 2>/dev/null; rm -rf "$tmp"' EXIT
  echo "downloading Antigravity $ANTIGRAVITY_VERSION"
  /usr/bin/curl -fsSL -o "$tmp/agy.tar.gz" "https://storage.googleapis.com/antigravity-public/antigravity-cli/$ANTIGRAVITY_BUILD/$AGY_FILE"
  got=$(digest 512 "$tmp/agy.tar.gz")
  [ "$got" = "$ANTIGRAVITY_SHA512" ] || { echo "Antigravity download checksum mismatch: $got" >&2; exit 1; }
  /usr/bin/tar -xzf "$tmp/agy.tar.gz" -C "$tmp" antigravity
  mv "$tmp/antigravity" "$tmp/agy"
  rm -f "$tmp/agy.tar.gz"
  chmod 555 "$tmp/agy"
  [ "$("$tmp/agy" --version </dev/null)" = "$ANTIGRAVITY_VERSION" ] || { echo "Antigravity is not $ANTIGRAVITY_VERSION" >&2; exit 1; }
  chmod 555 "$tmp"
  if [ -d "$AGY_DIR" ]; then chmod -R u+w "$AGY_DIR"; rm -rf "$AGY_DIR"; fi
  mv "$tmp" "$AGY_DIR"
  trap - EXIT
fi
ln -sfn "$AGY_DIR/agy" "$BIN/agy"

# The Antigravity quota reader (see AGY_QUOTA_VERSION). Optional: any failure
# leaves the last good reader, or none, and setup goes on.
AGY_QUOTA_DIR="$VENDOR/antigravity-quota-$AGY_QUOTA_VERSION"
if [ ! -x "$AGY_QUOTA_DIR/agy" ]; then
  tmp=$(mktemp -d "$VENDOR/.antigravity-quota.XXXXXX")
  echo "downloading the Antigravity quota reader $AGY_QUOTA_VERSION"
  if /usr/bin/curl -fsSL -o "$tmp/agy.tar.gz" "https://storage.googleapis.com/antigravity-public/antigravity-cli/$AGY_QUOTA_BUILD/$AGY_FILE" \
    && [ "$(digest 512 "$tmp/agy.tar.gz")" = "$AGY_QUOTA_SHA512" ] \
    && /usr/bin/tar -xzf "$tmp/agy.tar.gz" -C "$tmp" antigravity && mv "$tmp/antigravity" "$tmp/agy" && rm -f "$tmp/agy.tar.gz" && chmod 555 "$tmp/agy" \
    && [ "$("$tmp/agy" --version </dev/null)" = "$AGY_QUOTA_VERSION" ]; then
    chmod 555 "$tmp"
    if [ -d "$AGY_QUOTA_DIR" ]; then chmod -R u+w "$AGY_QUOTA_DIR"; rm -rf "$AGY_QUOTA_DIR"; fi
    mv "$tmp" "$AGY_QUOTA_DIR"
  else
    echo "the Antigravity quota reader did not install; Antigravity quota stays unread" >&2
    chmod -R u+w "$tmp" 2>/dev/null; rm -rf "$tmp"
  fi
fi
[ -x "$AGY_QUOTA_DIR/agy" ] && ln -sfn "$AGY_QUOTA_DIR/agy" "$BIN/agy-quota"

# Qwen Code, from npm at its pinned version, in a folder of its own.
QWEN_DIR="$VENDOR/qwen-code"
want_qwen="@qwen-code/qwen-code@$QWEN_CODE_VERSION"
if [ "$(cat "$QWEN_DIR/.installed" 2>/dev/null || true)" != "$want_qwen" ]; then
  echo "installing $want_qwen"
  rm -rf "$QWEN_DIR"
  mkdir -p "$QWEN_DIR"
  cat > "$QWEN_DIR/package.json" <<JSON
{
  "name": "workforce-qwen",
  "private": true,
  "dependencies": {
    "@qwen-code/qwen-code": "$QWEN_CODE_VERSION"
  }
}
JSON
  npm install --prefix "$QWEN_DIR" --no-fund --no-audit --loglevel=error
  echo "$want_qwen" > "$QWEN_DIR/.installed"
fi
ln -sfn "$QWEN_DIR/node_modules/.bin/qwen" "$BIN/qwen"
# The Qwen membership sign-in, check and model list, through Qwen Code's own
# QwenSubscriptionSession (machine/qwen-account.mjs); agentctl runs it with node.
if [ -f "$SRC/machine/qwen-account.mjs" ]; then
  cp "$SRC/machine/qwen-account.mjs" "$BIN/qwen-account.mjs.tmp"
  chmod 644 "$BIN/qwen-account.mjs.tmp"
  mv "$BIN/qwen-account.mjs.tmp" "$BIN/qwen-account.mjs"
fi

# The browser, on Linux: Playwright at its pinned version in its own folder,
# its Chromium (headless; `playwright install` puts it in ~/.cache/ms-playwright,
# where agents find it: their HOME is this user's) and Chromium's system
# libraries, which come through apt and so need root. install-deps runs when
# this is root or sudo asks no password; otherwise the command is printed.
if [ "$OS" = linux ]; then
  BROWSER_DIR="$VENDOR/browser"
  want_browser="playwright@$PLAYWRIGHT_VERSION"
  if [ "$(cat "$BROWSER_DIR/.installed" 2>/dev/null || true)" != "$want_browser" ]; then
    echo "installing $want_browser"
    rm -rf "$BROWSER_DIR"
    mkdir -p "$BROWSER_DIR"
    cat > "$BROWSER_DIR/package.json" <<JSON
{
  "name": "workforce-browser",
  "private": true,
  "dependencies": {
    "playwright": "$PLAYWRIGHT_VERSION"
  }
}
JSON
    npm install --prefix "$BROWSER_DIR" --no-fund --no-audit --loglevel=error
    echo "$want_browser" > "$BROWSER_DIR/.installed"
  fi
  ln -sfn "$BROWSER_DIR/node_modules/.bin/playwright" "$BIN/playwright"
  PLAYWRIGHT="$BIN/node $BROWSER_DIR/node_modules/playwright/cli.js"
  $PLAYWRIGHT install chromium
  # Whether Chromium runs here is checked by running it, never remembered: its
  # libraries live in the OS, not under this folder.
  browser_runs() { "$BIN/node" -e "require('$BROWSER_DIR/node_modules/playwright').chromium.launch().then(b => b.close())" >/dev/null 2>&1; }
  if ! browser_runs; then
    if [ "$(id -u)" = 0 ]; then
      $PLAYWRIGHT install-deps chromium >"$ROOT/run/install-deps.log" 2>&1 || echo "Chromium's system libraries did not install (see $ROOT/run/install-deps.log)" >&2
    elif /usr/bin/sudo -n true 2>/dev/null; then
      echo "installing Chromium's system libraries (sudo)"
      /usr/bin/sudo -n env PATH="$PATH" $PLAYWRIGHT install-deps chromium >"$ROOT/run/install-deps.log" 2>&1 || echo "Chromium's system libraries did not install (see $ROOT/run/install-deps.log)" >&2
    else
      echo "Chromium's system libraries need root. Run once, then setup again:  sudo env PATH=\"$NODE_DIR/bin:\$PATH\" $PLAYWRIGHT install-deps chromium"
    fi
    if browser_runs; then echo "headless Chromium runs"; else echo "headless Chromium does not run here yet (its system libraries are missing); agents cannot use a browser until it does" >&2; fi
  fi
fi

# The Black 4 connector: every agent's MCP server (agentctl passes mcp/black4 to
# buzz-acp). Its one dependency, @noble/curves, is pinned with integrity hashes
# in package-lock.json and installed with npm ci; reinstalled only when the
# lockfile changes.
CONNECTOR="$SRC/bridge/black4-agent-mcp"
MCP_DIR="$VENDOR/black4-agent-mcp"
if [ -f "$CONNECTOR/black4-agent-mcp.mjs" ]; then
  want_mcp=$(digest 256 "$CONNECTOR/package-lock.json")
  if [ "$(cat "$MCP_DIR/.installed" 2>/dev/null || true)" != "$want_mcp" ] || [ ! -f "$MCP_DIR/node_modules/@noble/curves/package.json" ]; then
    echo "installing the Black 4 connector's dependencies"
    tmp=$(mktemp -d "$VENDOR/.mcp.XXXXXX")
    trap 'rm -rf "$tmp"' EXIT
    cp "$CONNECTOR/package.json" "$CONNECTOR/package-lock.json" "$tmp/"
    (cd "$tmp" && npm ci --omit=dev --no-fund --no-audit --loglevel=error)
    echo "$want_mcp" > "$tmp/.installed"
    rm -rf "$MCP_DIR.old"
    if [ -d "$MCP_DIR" ]; then mv "$MCP_DIR" "$MCP_DIR.old"; fi
    mv "$tmp" "$MCP_DIR"
    rm -rf "$MCP_DIR.old"
    trap - EXIT
  fi
  cp "$CONNECTOR/black4-agent-mcp.mjs" "$MCP_DIR/black4-agent-mcp.mjs.tmp"
  mv "$MCP_DIR/black4-agent-mcp.mjs.tmp" "$MCP_DIR/black4-agent-mcp.mjs"
  # Per-worker ACP proxy supplying verified BUZZ_ASKER_EVENT_FILE on stock buzz-acp.
  if [ -f "$CONNECTOR/asker-proxy.mjs" ]; then
    cp "$CONNECTOR/asker-proxy.mjs" "$MCP_DIR/asker-proxy.mjs.tmp"
    mv "$MCP_DIR/asker-proxy.mjs.tmp" "$MCP_DIR/asker-proxy.mjs"
  fi
  # The sign-in gate (agentctl, "the sign-in gate"): how an agent the owner
  # enrolled reaches a community that requires federated sign-in.
  cp "$CONNECTOR/fi-gate.mjs" "$MCP_DIR/fi-gate.mjs.tmp"
  mv "$MCP_DIR/fi-gate.mjs.tmp" "$MCP_DIR/fi-gate.mjs"
  mkdir -p "$ROOT/mcp"
  cat > "$ROOT/mcp/black4.tmp" <<'SH'
#!/bin/sh
# The Black 4 MCP for this machine's agents. buzz-acp starts it with the
# agent's key and owner attestation in the environment.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
exec "$ROOT/bin/node" "$ROOT/vendor/black4-agent-mcp/black4-agent-mcp.mjs" "$@"
SH
  chmod 755 "$ROOT/mcp/black4.tmp"
  mv "$ROOT/mcp/black4.tmp" "$ROOT/mcp/black4"
  if [ -f "$MCP_DIR/asker-proxy.mjs" ]; then
    cat > "$ROOT/mcp/asker-proxy.tmp" <<'SH'
#!/bin/sh
# Per-worker ACP proxy supplying verified BUZZ_ASKER_EVENT_FILE to black4-agent-mcp.
ROOT=$(cd "$(dirname "$0")/.." && pwd)
exec "$ROOT/bin/node" "$ROOT/vendor/black4-agent-mcp/asker-proxy.mjs" "$@"
SH
    chmod 755 "$ROOT/mcp/asker-proxy.tmp"
    mv "$ROOT/mcp/asker-proxy.tmp" "$ROOT/mcp/asker-proxy"
  fi
  echo "Black 4 connector installed at $ROOT/mcp/black4"
fi
if [ -f "$SRC/machine/agentctl" ]; then
  cp "$SRC/machine/agentctl" "$BIN/agentctl.tmp"
  chmod 755 "$BIN/agentctl.tmp"
  mv "$BIN/agentctl.tmp" "$BIN/agentctl"
  echo "agentctl installed"
fi

if [ -f "$SRC/machine/pins.json" ]; then cp "$SRC/machine/pins.json" "$ROOT/pins.json"; fi
# The static staff list: whom a staff agent answers until Platform Control
# answers get_buzz_audience (agentctl, "whom an agent answers").
if [ -f "$SRC/machine/staff.json" ]; then cp "$SRC/machine/staff.json" "$ROOT/staff.json.tmp"; mv "$ROOT/staff.json.tmp" "$ROOT/staff.json"; fi

if [ -n "${MACHINE_NAME:-}" ]; then
  printf '{"name": "%s"}\n' "$MACHINE_NAME" > "$ROOT/machine.json"
fi

# RUNNER_PROFILE=platform: the customer-facing runner (agentctl, "the
# customer-facing profile"), run by its own macOS user. It runs only platform
# agents and has no door: the main runner forwards to it.
if [ "${RUNNER_PROFILE:-}" = platform ]; then
  printf '{"profile": "platform"}\n' > "$ROOT/runner.json.tmp"
  mv "$ROOT/runner.json.tmp" "$ROOT/runner.json"
fi

if [ "$OS" = linux ]; then
  # Agents (and the door below) are kept up by systemd --user units, which run
  # at boot only for a user with linger on; without it the user's systemd
  # stops with the last login. Root can set it here; otherwise the command is
  # printed, and doctor names it as the problem until it is done.
  if [ "$(loginctl show-user "$(id -un)" -p Linger --value 2>/dev/null || true)" != yes ]; then
    if [ "$(id -u)" = 0 ] || /usr/bin/sudo -n true 2>/dev/null; then
      /usr/bin/sudo -n loginctl enable-linger "$(id -un)" 2>/dev/null || loginctl enable-linger "$(id -un)" 2>/dev/null ||
        echo "could not set linger for $(id -un) (no systemd logind here?); without it agents start only after a login"
    else
      echo "So agents start at boot with nobody logged in, run once as root:  loginctl enable-linger $(id -un)"
    fi
  fi
fi

# The hardware door (machine/door.mjs): agentctl over HTTPS for a Platform
# Control pass, on 127.0.0.1 (8410 for ~/workforce, 8411 for a dev root) behind
# Tailscale Funnel. It must run with no agent activated (the first provision
# comes through it), so it has its own cron lines, apart from the supervisor's,
# which agentctl drops once no agent is left. Each root has its own mark; the
# lines are matched on how they end, so one root never touches another's.
if [ -f "$SRC/machine/door.mjs" ] && [ "${RUNNER_PROFILE:-}" != platform ]; then
  cp "$SRC/machine/door.mjs" "$BIN/door.mjs.tmp"
  chmod 644 "$BIN/door.mjs.tmp"
  mv "$BIN/door.mjs.tmp" "$BIN/door.mjs"
  if [ "$ROOT" = "$HOME/workforce" ]; then DOOR_MARK="# black4-door"; DOOR_PORT=8410; DOOR_UNIT=black4-door; else DOOR_MARK="# black4-door:$ROOT"; DOOR_PORT=8411; DOOR_UNIT="black4-door-$(basename "$ROOT")"; fi
  DOOR_CMD="$BIN/node $BIN/door.mjs >/dev/null 2>&1"
  DOOR_BY_SYSTEMD=  # set when the user's systemd (re)started the door below
  if [ "$OS" = darwin ]; then
    current=$(/usr/bin/crontab -l 2>/dev/null || true)
    wanted=$( {
      printf '%s\n' "$current" | awk -v m="$DOOR_MARK" 'NF && substr($0, length($0) - length(m) + 1) != m'
      printf '@reboot %s %s\n* * * * * %s %s\n' "$DOOR_CMD" "$DOOR_MARK" "$DOOR_CMD" "$DOOR_MARK"
    } )
    if [ "$current" != "$wanted" ]; then printf '%s\n' "$wanted" | /usr/bin/crontab -; fi
  else
    # On Linux a systemd --user service holds the door up and brings it back
    # after a reboot (a VM may have no cron), as agentctl does for its
    # supervisor. It needs a user manager, which `loginctl enable-linger`
    # starts at boot with nobody logged in. KillMode=process, as for the
    # supervisor: an agent the door starts (a rename, new instructions, a
    # Connect from Buzz) runs in the door's cgroup, and a release restarts the
    # door, which would otherwise kill every such agent mid-turn.
    UNIT_DIR="$HOME/.config/systemd/user"
    mkdir -p "$UNIT_DIR"
    cat > "$UNIT_DIR/$DOOR_UNIT.service.tmp" <<UNIT
[Unit]
Description=Black 4 hardware door ($ROOT)
After=network-online.target
StartLimitIntervalSec=0

[Service]
ExecStart=$BIN/node $BIN/door.mjs
Restart=always
RestartSec=5
KillMode=process

[Install]
WantedBy=default.target
UNIT
    mv "$UNIT_DIR/$DOOR_UNIT.service.tmp" "$UNIT_DIR/$DOOR_UNIT.service"
    # restart, not start: a door running the previous file is replaced by one
    # running the new one, with no second copy started by hand below.
    if systemctl --user daemon-reload >/dev/null 2>&1 && systemctl --user enable "$DOOR_UNIT.service" >/dev/null 2>&1 &&
       systemctl --user restart "$DOOR_UNIT.service" >/dev/null 2>&1; then
      DOOR_BY_SYSTEMD=1
      sleep 2
    else
      echo "door: systemd --user is not answering for $(id -un), so $DOOR_UNIT.service is written but not enabled; once it answers (after enable-linger and a new login) run setup again"
    fi
  fi
  if [ -z "$DOOR_BY_SYSTEMD" ]; then
    # Start it now rather than at the next minute. A door running the previous
    # file exits within 5 s of the copy above; the second try takes the port.
    "$BIN/node" "$BIN/door.mjs" </dev/null >/dev/null 2>&1 &
    sleep 6
    "$BIN/node" "$BIN/door.mjs" </dev/null >/dev/null 2>&1 &
    sleep 1
  fi
  if [ -f "$ROOT/door.json" ]; then echo "door installed (door.json sets its port and keys)"
  elif health=$(/usr/bin/curl -fsS --max-time 3 "http://127.0.0.1:$DOOR_PORT/health" 2>/dev/null); then echo "door up on 127.0.0.1:$DOOR_PORT: $health"
  else echo "door installed; not answering on 127.0.0.1:$DOOR_PORT yet (see $ROOT/run/door.log)"
  fi
fi

if [ "$OS" = linux ]; then
  echo "node $("$BIN/node" --version), buzz-acp $BUZZ_RELEASE, $want, grok $GROK_VERSION, $want_qwen, antigravity $ANTIGRAVITY_VERSION, playwright $PLAYWRIGHT_VERSION"
else
  echo "node $("$BIN/node" --version), $want, grok $GROK_VERSION, $want_qwen, antigravity $ANTIGRAVITY_VERSION"
fi
# The self-test: pinned versions, buzz-acp's ACP handshake with each adapter,
# the connector, cron and disk. An install that cannot run an agent fails here.
if [ -x "$BIN/agentctl" ]; then
  echo "doctor:"
  BLACK4_WORKFORCE_ROOT="$ROOT" "$BIN/agentctl" doctor || { echo "setup finished, but this machine cannot run agents yet (see PROBLEM above)" >&2; exit 1; }
fi
echo "setup done"

# The main runner installs the same files for its customer-facing runner,
# when runner.json names one (machine/platform-user.sh writes it): as that
# user, through the one sudo rule that script adds, into its own home.
if [ "${RUNNER_PROFILE:-}" != platform ] && [ -d "$SRC/machine" ] && [ -f "$ROOT/runner.json" ]; then
  PLATFORM_USER=$(/usr/bin/sed -n 's/.*"user": *"\([a-z_][a-z0-9_-]*\)".*/\1/p' "$ROOT/runner.json" | head -n 1)
  if [ -n "$PLATFORM_USER" ]; then
    echo "customer-facing runner ($PLATFORM_USER):"
    (cd "$SRC" && COPYFILE_DISABLE=1 tar -cf - machine bridge) |
      /usr/bin/sudo -n -u "$PLATFORM_USER" -H /bin/sh -c 'set -e; cd "$HOME"; R="$HOME/workforce"; S="$R/.staging"; rm -rf "$S"; mkdir -p "$S"; tar -xf - -C "$S"; RUNNER_PROFILE=platform BLACK4_WORKFORCE_ROOT="$R" sh "$S/machine/setup.sh"'
  fi
fi
