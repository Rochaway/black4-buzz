# Managed Black 4 plugin releases

**Staging** tests an exact plugin commit in the Black 4 community. **Stable** is
the production channel for every customer. A managed Buzz desktop installer
chooses the channel for that installation, across every profile and community
it opens. Use a test computer or VM for the staging installer so it can own
the `buzz://` protocol on that machine. Both channels use upstream Buzz.

The managed policy installs and updates the core Black 4 plugin over HTTPS.
The first install needs no Git or terminal. The Claude and Codex subscription
plugins are recommended in **Settings → Plugins** over HTTPS (no Git required,
including on Windows) and receive automatic updates once installed. Cloud users
only get the core plugin automatically on first install. Once someone removes
the plugin,
Buzz remembers that choice. Updates apply automatically when the plugin
publisher and host permissions are unchanged. Buzz asks for review when
either changes. The policy refreshes at startup and every six hours while Buzz
is running. A published policy records the target, and **Manage plugins** on
the desktop shows what reached that device.

## Provision the two desktop channels

1. In this repository, configure the `managed-staging` and
   `managed-production` GitHub environments. Put the channel's dedicated
   policy signing key in `BUZZ_MANAGED_PLUGINS_SIGNING_KEY` and its matching
   64-character hex public key in `BUZZ_MANAGED_PLUGINS_SIGNER`. Use
   independently held keys for the two channels, with release-owner access
   for production. These sign plugin policies. Desktop installer signing and
   app updater signing have their own credentials.
2. Publish the first signed staging policy from the current stable commit.
   Use **Managed Buzz desktop candidate** to build test installers for Windows
   x64 and Intel or Apple Silicon Macs. The workflow verifies the policy with Buzz
   before compiling and produces unsigned artifacts for isolated tests.
3. Verify a fresh install, an upgrade from stock Buzz with the Git-installed
   plugin, and an automatic update from a second staging policy. Confirm the
   revision in **Manage plugins**, open the Black 4 community, sign in, and
   make a read-only Black 4 tool call. Close and reopen Buzz to verify it
   retains the working install. Confirm an update with different host
   permissions still opens Buzz's review.
4. Publish the matching production policy and build the production candidate.
   Production retains the upstream application ID and deep-link scheme to
   support migration. Verify an in-place upgrade and invite join on Windows
   and macOS, including preserved profiles and existing Black 4 sign-in.
   Sign the Windows installer, sign and notarize the Mac package, and publish
   both to the Black 4 download location before pointing onboarding at them.

The desktop build workflow packages a pinned upstream Buzz release. It emits
internal candidates. Before customer distribution, arrange a signed desktop
updater feed so future Buzz app releases retain the embedded policy. This is
separate from the plugin policy feed.

## Release a plugin change

1. Run **promote-stable** with channel `staging` and the full merged commit SHA.
   It runs the plugin tests and advances the staging branch. Run
   **Publish managed plugin policy** with channel `staging` and that SHA.
2. On the staging desktop, confirm the new revision loaded and exercise the
   affected workflow in the Black 4 community. Use the candidate SHA and
   installed artifact digest in the test receipt.
3. Run **promote-stable** with channel `stable` and the same SHA. It requires
   the exact tip of staging. Run **Publish managed plugin policy** with channel
   `stable` and that SHA. It checks the customer bundles byte-for-byte against
   the staged bundles, then publishes the signed policy and checksum-pinned
   bundle together. The workflow records the plugin and policy commit SHAs.

The existing Git-installed clients still get Buzz's normal update prompt
when `stable` advances. The production policy can take over an existing
Git-installed plugin during desktop migration. If a plugin release regresses,
revert it on `main` and send the revert through the same channels. This puts
both Git-installed and managed copies back on the previous behavior with a
traceable, forward-moving release.

[Buzz managed plugin policy](https://github.com/block/buzz-app/blob/v1.0.11/docs/managed-plugins.md)
