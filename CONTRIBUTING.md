# Contributing to Black 4 in Buzz

Thank you for helping improve Black 4's Buzz plugins. Pull requests from users,
teams, and their coding agents are welcome under the [Apache License 2.0](LICENSE).

## What lives here

Buzz never runs a build step when installing a plugin — it loads each folder under
`plugins/` directly. Edit the source, rebuild, test, and commit both the source
and the rebuilt plugin file.

| Plugin | Installed folder | Edit here | Rebuild command |
| --- | --- | --- | --- |
| **Black 4** (`ai.black4`) | `plugins/black4/` | `src/`, `kit/`, `plugins/black4/plugin.js` | `npm run build` |
| **Claude Sub Plugin** (`black4.claude-subscription`) | `plugins/claude-subscription/` | `subscriptions/src/claude.js`, `subscriptions/src/common.js`, `subscriptions/src/conversations.js` | `npm run build --prefix subscriptions` |
| **Gemini Sub Plugin** (`black4.gemini-subscription`) | `plugins/gemini-subscription/` | `subscriptions/src/gemini.js`, `subscriptions/src/common.js`, `subscriptions/src/conversations.js` | `npm run build --prefix subscriptions` |
| **Codex Sub Plugin** (`black4.codex-subscription`) | `plugins/codex-subscription/` | `subscriptions/src/codex.js`, `subscriptions/src/common.js`, `subscriptions/src/conversations.js` | `npm run build --prefix subscriptions` |
| **Grok Sub Plugin** (`black4.grok-subscription`) | `plugins/grok-subscription/` | `subscriptions/src/grok.js`, `subscriptions/src/common.js`, `subscriptions/src/conversations.js` | `npm run build --prefix subscriptions` |

## Local setup & verification

Requires Node.js >= 22.12 and Python 3.

```sh
npm run setup                  # once: installs the bridge's pinned dependency
npm run build --prefix subscriptions  # when changing subscriptions/src/*
npm run build                  # when changing src/* or kit/*
npm run check                  # syntax, build parity, UI kit rules, and tests
npm run test:subscriptions     # subscription plugin unit tests
```

`npm run check` fails if any generated `plugins/<name>/plugin.js` or
`manifest.json` is out of sync with its source.

## Testing your change live in Buzz

Unit tests do not exercise Buzz's real plugin host, sign-in, or CLI process
lifecycle. Test your change in Buzz before opening a pull request:

1. **Fastest local loop (folder install):**
   - Open **Settings → Plugins → Manage plugins → Add → Browse** under *Add from folder*.
   - Select your local `plugins/<name>` folder and click **Install plugin**. (Use **Browse**, not drag-and-drop — drag-and-drop copies the folder and cannot be reloaded.)
   - After further edits and rebuilds, reload the plugin in place (or use Buzz's `plugin_reload` tool and confirm `active` with `plugin_status`).
2. **Testing from your GitHub fork:**
   - Push your branch to your fork and install from **Settings → Plugins → Install from GitHub** with `<your-user>/black4-buzz`, your branch name, and `plugins/<name>`.

## Security & design rules

Buzz plugins are **trusted, unsandboxed JavaScript** running inside every user's
desktop app. Every pull request is reviewed against these rules:

- **Keep new capabilities opt-in.** Do not relax tool allowlists, MCP restrictions,
  file/network access, or unattended-turn safety defaults for all users. Put new
  capabilities behind an explicit per-agent or per-machine setting that defaults
  to off.
- **Avoid `manifest.host` changes unless strictly needed.** Any change to
  `manifest.json` host permissions (`networkOrigins`, `processes`, `commands`,
  `mcp`, `files`) forces every existing user to manually re-approve the update in
  Buzz. CI highlights all `manifest.json` diffs for explicit maintainer review.
- **Keep plugin folders clean.** Only `manifest.json`, `plugin.js`, `README.md`,
  and icon files may sit in `plugins/<name>/`.
- **Use the Buzz UI kit for screens.** Never write raw `className`, `style`, or
  custom HTML controls in plugin UI code; follow [kit/README.md](kit/README.md).
- **Update the Buzz canary when using new host APIs.** If a plugin uses a Buzz
  API not yet listed in `canary/contract.json`, update `canary/contract.json` in
  the same PR.
- **Never include customer names or private data.** This repository is public;
  use fictional businesses and people in tests and examples.
- **Keep PRs focused.** One clear change per PR with tests covering both the
  default (off) and enabled behavior.

## How merged changes reach users

1. Open a PR against `main` using the PR template.
2. Maintainers review the diff and approve CI on first-time fork PRs.
3. Once the change reaches `main` with green CI, promote the exact commit to
   `staging` with **promote-stable** and test it in the Black 4 community.
4. Promote that same commit to `stable` for customers. The
   [managed release guide](docs/managed-plugin-releases.md) covers signing the
   policies that carry each release to managed desktop installations.
