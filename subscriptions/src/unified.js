// Unified Black 4 Subscriptions shell: mounts OS-supported local subscription
// providers, registers one Settings card using the Buzz UI kit, and runs the
// shared 24-hour Update Watch so every local CLI fix stays in sync.
function applyUnifiedSubscriptions(ctx, providerDefs, mountProvider) {
  const { agents, host, react: R } = ctx;
  const h = R.createElement;
  if (!agents?.harness || !host?.spawn || !host?.serveMcp) {
    throw new Error("Update Buzz desktop to use subscription agents.");
  }
  const windows = typeof navigator !== "undefined" && /^Win/.test(navigator.platform ?? "");
  const ui = buzzUi(R);
  const { Stack, Group, Row, Button, SectionTitle, Note, Notice, Actions, Value } = ui;

  const updates = (() => { try { return ctx.reflect?.get?.("pluginInstaller")?.updates; } catch { return undefined; } })();
  const notices = (() => { try { return ctx.reflect?.get?.("notices"); } catch { return undefined; } })();
  const updateListeners = new Set();
  const emitUpdate = () => { for (const fn of [...updateListeners]) { try { fn(); } catch {} } };
  const updateWatch = typeof createUpdateWatch === "function"
    ? createUpdateWatch({
        pluginId: "ai.black4.subscriptions",
        updates,
        notices,
        storage: (() => { try { return globalThis.localStorage; } catch { return undefined; } })(),
        onChange: emitUpdate,
      })
    : null;
  if (updateWatch) {
    ctx.effect(() => {
      updateWatch.start();
      return () => { updateWatch.stop(); updateListeners.clear(); };
    });
  }

  const activeProviders = providerDefs.filter((p) => !windows || p.windowsInstall);
  const mounted = activeProviders.map((spec) => mountProvider(ctx, spec));

  const settingsCards = (() => { try { return ctx.reflect?.get?.("settingsCards"); } catch { return undefined; } })();
  if (typeof settingsCards?.register === "function") {
    function SubscriptionsSettings() {
      const [updateState, setUpdateState] = R.useState(() => updateWatch?.status?.() ?? null);
      R.useEffect(() => {
        const sync = () => setUpdateState(updateWatch?.status?.() ?? null);
        updateListeners.add(sync);
        sync();
        return () => updateListeners.delete(sync);
      }, []);

      return h(
        Stack,
        { gap: 4 },
        updateState && h(
          Notice,
          {
            tone: updateState.overdue ? "danger" : "info",
            title: updateState.overdue ? "Update Black 4 Subscriptions now" : "Update available",
            action: h(Button, { size: "sm", variant: "prominent", onClick: () => void updateWatch?.install?.() }, "Update now"),
          },
          "A new version of Black 4 Subscriptions is ready. Update to keep your local AI subscription runners current.",
        ),
        Note(
          windows
            ? "Connect your personal Claude or ChatGPT (Codex) subscription to run local agents on Windows. Gemini and Grok require macOS or Linux."
            : "Connect your personal Claude, Gemini (Antigravity), ChatGPT (Codex), or Grok subscription to run local agents on this computer.",
        ),
        ...mounted.map((entry) =>
          h(
            "div",
            { key: entry.provider },
            h(SectionTitle, { title: entry.title }),
            h(
              Group,
              null,
              h(Row, { title: "Runs on", trailing: Value("This computer") }),
              h(entry.SignInRow, { disabled: false }),
            ),
          ),
        ),
      );
    }

    settingsCards.register({
      id: "subscriptions",
      title: "Black 4 Subscriptions",
      description: "Connect your personal Claude, Gemini, ChatGPT, or Grok subscription for local agents.",
      component: SubscriptionsSettings,
    });
  }
}
