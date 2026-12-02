# Working in black4-buzz

Status: current  
Owner: Black 4 platform  
Updated: 2026-11-29

Read [README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md) first. They
cover what each plugin does, how builds and releases work, and the rules this
repository keeps.

## Editing & building plugins

- **Never hand-edit generated subscription bundles.** For `claude-subscription`,
  `codex-subscription`, `gemini-subscription`, and `grok-subscription`, edit `subscriptions/src/*` and
  run `npm run build --prefix subscriptions` so `plugins/<provider>-subscription/`
  stays in sync.
- **Rebuild Black 4 plugin parts when changing `src/` or `kit/`.** Run
  `npm run build` so `plugins/black4/plugin.js` matches its sources.
- **Plugin screens:** draw them only with the Buzz UI kit and follow its rules
  ([kit/README.md](kit/README.md)). Write no `className`, `style` or raw control
  in plugin code. `npm test` refuses homemade UI. Check a changed screen on
  screen next to Buzz's own Settings.

## Security & compatibility rules

- **Opt-in by default for broader access.** Any change that widens CLI flags,
  MCP server visibility, allowed tools, or host capabilities must be opt-in and
  off by default so existing users' unattended turns stay safe.
- **Avoid changing `manifest.host` unless strictly required.** Changes to
  `manifest.host` force every user to manually re-approve permissions in Buzz and
  cannot be hot-reloaded with `plugin_reload`.
- **Buzz API contract:** when a plugin starts using a new Buzz API, update
  `canary/contract.json` in the same commit.
- **Customer names:** never put customer names, emails, or private details in
  this repository, which is public. Use fictional businesses and people in tests.

## Verification before opening a PR

1. Run the full local verification suite:
   ```sh
   npm run setup   # once per checkout
   npm run check
   npm run test:subscriptions
   ```
2. Verify the changed plugin live in Buzz by installing its `plugins/<name>`
   folder via **Settings → Plugins → Manage plugins → Add → Browse** (not
   drag-and-drop), then reloading with `plugin_reload` and confirming `active`
   with `plugin_status`.
3. Fill out `.github/PULL_REQUEST_TEMPLATE.md` clearly, calling out any
   `manifest.json` changes and how you tested live in Buzz.
