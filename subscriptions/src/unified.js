// One place to install a local provider or connect its subscription.
export function apply(ctx) {
  const React = ctx.react;
  const h = React.createElement;
  const windows = /^Win/i.test(globalThis.navigator?.userAgentData?.platform ?? globalThis.navigator?.platform ?? "");
  const usage = subscriptionUsageStore();
  ctx.provide?.("black4SubscriptionUsage", Object.freeze({ snapshot: usage.snapshot }));
  const active = providers.filter((spec) => !windows || spec.windowsInstall).map((spec) => registerSubscription(ctx, spec, usage));
  const ui = buzzUi(React);
  const lookup = (name) => { try { return ctx.reflect?.get?.(name); } catch { return undefined; } };
  const updates = createUpdateWatch({
    pluginId: "ai.black4.subscriptions", label: "Black 4 Local Subscriptions", pauseTools: false,
    updates: lookup("pluginInstaller")?.updates, notices: lookup("notices"),
    storage: (() => { try { return globalThis.localStorage; } catch { return undefined; } })(),
  });
  ctx.effect(() => { updates.start(); return () => updates.stop(); });

  function SubscriptionsSettings() {
    return h(ui.Stack, { gap: "section" },
      h(ui.Header, { title: "Black 4 Local Subscriptions", subtitle: "Connect a subscription to run agents on this computer." }),
      ...active.map(({ providerName, SignInRow }) => h(ui.Stack, { key: providerName, gap: 2 },
        h(ui.SectionTitle, { title: providerName === "Codex" ? "ChatGPT (Codex)" : providerName }),
        h(ui.Group, null, h(SignInRow, { disabled: false })))));
  }
  ctx.settingsCards?.register({ id: "subscriptions", title: "Black 4 Local Subscriptions", component: SubscriptionsSettings });
}
