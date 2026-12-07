const SUBSCRIPTIONS_OPENED_KEY = "ai.black4.subscriptions.settings-opened";
const openedSubscriptionsRun = new Set();
/** Remembers on this device that Settings → Black 4 Local Subscriptions already
 * opened on first install, so ordinary launches and updates never take over
 * Settings. Without working storage or a revision, nothing opens by itself. */
const subscriptionsFirstOpen = {
  seen(revision) {
    if (openedSubscriptionsRun.has(revision)) return true;
    try {
      const storage = globalThis.localStorage;
      if (!storage) return null;
      return Boolean(storage.getItem(SUBSCRIPTIONS_OPENED_KEY));
    } catch { return null; }
  },
  remember(revision) {
    openedSubscriptionsRun.add(revision);
    try { globalThis.localStorage?.setItem(SUBSCRIPTIONS_OPENED_KEY, revision); } catch {}
  },
};

// One place to install a local provider or connect its subscription.
export function apply(ctx) {
  const React = ctx.react;
  const h = React.createElement;
  const windows = /^Win/i.test(globalThis.navigator?.userAgentData?.platform ?? globalThis.navigator?.platform ?? "");
  const active = providers.filter((spec) => !windows || spec.windowsInstall).map((spec) => registerSubscription(ctx, spec));
  const ui = buzzUi(React);
  const lookup = (name) => { try { return ctx.reflect?.get?.(name); } catch { return undefined; } };
  const revision = typeof ctx.pluginOwner?.revision === "string" && ctx.pluginOwner.revision ? ctx.pluginOwner.revision : null;
  const settingsSection = `${ctx.pluginOwner?.id ?? "ai.black4.subscriptions"}/subscriptions`;
  const updates = createUpdateWatch({
    pluginId: "ai.black4.subscriptions", label: "Black 4 Local Subscriptions", pauseTools: false,
    updates: lookup("pluginInstaller")?.updates, notices: lookup("notices"),
    storage: (() => { try { return globalThis.localStorage; } catch { return undefined; } })(),
  });

  function SubscriptionsSettings() {
    return h(ui.Stack, { gap: "section" },
      h(ui.Header, { title: "Black 4 Local Subscriptions", subtitle: "Connect a subscription to run agents on this computer." }),
      ...active.map(({ providerName, SignInRow }) => h(ui.Stack, { key: providerName, gap: 2 },
        h(ui.SectionTitle, { title: providerName === "Codex" ? "ChatGPT (Codex)" : providerName }),
        h(ui.Group, null, h(SignInRow, { disabled: false })))));
  }
  ctx.settingsCards?.register({ id: "subscriptions", title: "Black 4 Local Subscriptions", component: SubscriptionsSettings });

  ctx.effect(() => {
    let stopped = false;
    updates.start();
    if (revision && subscriptionsFirstOpen.seen(revision) === false) {
      const nav = lookup("navigation");
      if (!stopped && typeof nav?.open === "function") {
        const shown = (result) => {
          if (!(result?.status === "failed" && !result.presented)) subscriptionsFirstOpen.remember(revision);
        };
        try {
          Promise.resolve(nav.open({ version: 1, kind: "settings", section: settingsSection })).then(shown, () => {});
        } catch {}
      }
    }
    return () => {
      stopped = true;
      updates.stop();
    };
  });
}
