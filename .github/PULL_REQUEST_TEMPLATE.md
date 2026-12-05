## Summary

<!-- What problem does this solve, and how does it work? -->

## Affected plugin(s)

- [ ] `plugins/black4`
- [ ] `plugins/staff`
- [ ] `plugins/subscriptions`
- [ ] `plugins/claude-subscription`
- [ ] `plugins/codex-subscription`
- [ ] `plugins/gemini-subscription`
- [ ] `plugins/grok-subscription`
- [ ] Other (docs / CI / tooling)

## Security & compatibility

- [ ] **No `manifest.host` changes** (or explained below why new host permissions are required)
- [ ] **Opt-in by default** if this expands tools, MCP access, CLI flags, or host capabilities
- [ ] **No customer names or private data** in code, fixtures, or tests

<!-- If manifest.json changed, explain why every user should re-approve it: -->

## Verification

- [ ] `npm run check` passed
- [ ] `npm run test:subscriptions` passed
- [ ] Tested live in Buzz (describe what you verified):
