// ---- Welcome: post-sign-in Black 4 welcome screen inside Buzz ----------------
// Drawn solely with the Buzz UI kit (kit/README.md). Shown once after sign-in
// until dismissed, and reachable anytime from Black 4 → Settings.

const WELCOME_PAGE = "welcome";
const WELCOME_STORAGE_KEY = "ai.black4.welcome.v1";
const WELCOME_SUBSCRIPTION_WHY = "Run agents on this computer using the Claude, ChatGPT, Gemini, or Grok plan you already pay for — no API keys or extra usage bills. Agents run while this computer is on and Buzz is open.";

const welcomeHost = (value) => {
  try { return new URL(String(value ?? "").replace(/^relay:/, "")).host.toLowerCase(); } catch { return ""; }
};

/** Detects whether the current computer runs Windows, matching Local Subscriptions. */
function welcomePlatform(platform = globalThis.navigator?.userAgentData?.platform ?? globalThis.navigator?.platform ?? "") {
  return /^Win/i.test(String(platform ?? "")) ? "windows" : "other";
}

/** Local AI subscription providers available on this OS. */
function welcomeProviders(platform) {
  return welcomePlatform(platform) === "windows"
    ? ["Claude", "ChatGPT"]
    : ["Claude", "ChatGPT", "Gemini", "Grok"];
}

/** Resolves a single company name for the welcome screen, or null when the
 * account has multiple businesses without a unique community match or none. */
function welcomeCompanyName({ businesses, communityHost: host = "", buzzSetup = null } = {}) {
  const active = (Array.isArray(businesses) ? businesses : []).filter((row) => row && row.status !== "retired");
  const normalizedHost = host ? host.toLowerCase() : "";
  if (active.length) {
    if (normalizedHost) {
      const matched = active.filter((row) => welcomeHost(row.buzzCommunity?.communityId ?? row.buzzCommunity?.host) === normalizedHost);
      if (matched.length === 1) {
        const name = typeof matched[0].name === "string" ? matched[0].name.trim() : "";
        return name || null;
      }
      if (matched.length > 1) return null;
    }
    if (active.length === 1) {
      const name = typeof active[0].name === "string" ? active[0].name.trim() : "";
      return name || null;
    }
    return null;
  }
  const setupName = typeof buzzSetup?.businessName === "string" && buzzSetup.businessName.trim()
    ? buzzSetup.businessName.trim()
    : typeof buzzSetup?.communityName === "string" && buzzSetup.communityName.trim()
      ? buzzSetup.communityName.trim()
      : "";
  return setupName || null;
}

/** Real business context counts when already present in state/payload,
 * otherwise a calm fallback line. Never invents counts. */
function welcomeContextSummary({ businesses, communityHost: host = "", counts = null } = {}) {
  const readCounts = (source) => {
    if (!source || typeof source !== "object") return null;
    const num = (...keys) => {
      for (const key of keys) {
        const value = source[key];
        if (typeof value === "number" && Number.isFinite(value) && value >= 0) return Math.trunc(value);
      }
      return null;
    };
    const goals = num("goalsCount", "activeGoalsCount");
    const docs = num("contextDocsCount", "docsCount", "contextDocumentsCount");
    const tools = num("connectedToolsCount", "connectorsCount");
    const parts = [];
    if (goals !== null) parts.push(`${goals} ${goals === 1 ? "goal" : "goals"}`);
    if (docs !== null) parts.push(`${docs} ${docs === 1 ? "context doc" : "context docs"}`);
    if (tools !== null) parts.push(`${tools} ${tools === 1 ? "connected tool" : "connected tools"}`);
    return parts.length ? parts.join(" · ") : null;
  };
  const direct = readCounts(counts);
  if (direct) return direct;
  const active = (Array.isArray(businesses) ? businesses : []).filter((row) => row && row.status !== "retired");
  const normalizedHost = host ? host.toLowerCase() : "";
  const matched = normalizedHost
    ? active.filter((row) => welcomeHost(row.buzzCommunity?.communityId ?? row.buzzCommunity?.host) === normalizedHost)
    : [];
  const chosen = matched.length === 1 ? matched[0] : active.length === 1 ? active[0] : null;
  return readCounts(chosen) ?? "Ready in your channels";
}

/** The three Day-1 starter prompts, personalized when a single company is known. */
function welcomeStarterPrompts(company) {
  return [
    {
      id: "reviews",
      category: "REVIEWS",
      prompt: company
        ? `What's waiting in Reviews for ${company} right now?`
        : "What's waiting in Reviews right now?",
    },
    {
      id: "weekly-pulse",
      category: "WEEKLY PULSE",
      prompt: "Summarize our active goals and what our agents ran this week.",
    },
    {
      id: "draft-work",
      category: "DRAFT WORK",
      prompt: "Draft a quick update for the team based on our latest numbers.",
    },
  ];
}

/** Finds an active #general channel in the current Buzz community, if available. */
function welcomeGeneralChannel(relaySnap) {
  try {
    const channels = relaySnap?.session?.channels?.list?.()?.channels;
    if (!Array.isArray(channels)) return null;
    const general = channels.find((item) => item?.id && !item.archived
      && ["stream", "forum"].includes(item.channelType ?? "stream")
      && String(item.name ?? "").replace(/^#/, "").trim().toLowerCase() === "general");
    return general ? { id: general.id, name: String(general.name ?? "general").replace(/^#/, "").trim() || "general" } : null;
  } catch {
    return null;
  }
}

/** Whether Local Subscriptions is already connected/active, installed, or available to connect. */
function welcomeSubscriptionState(types, installer) {
  const present = (types ?? []).map((entry) => String(entry?.key ?? "")).filter(Boolean);
  if (present.some((key) => key.startsWith("ai.black4.subscriptions/"))) {
    return { status: "connected", entry: null };
  }
  const [entry] = installableHarnesses(types, installer);
  if (!entry) return { status: "connected", entry: null };
  return { status: entry.installStatus === "installed" ? "installed" : "available", entry };
}

/** Persistent welcome screen state (dismissed / subscriptionSkipped) backed by localStorage
 * with an in-memory fallback when storage is unavailable or blocked. */
function createWelcomeStore({ storage = () => { try { return globalThis.localStorage; } catch { return undefined; } }, key = WELCOME_STORAGE_KEY } = {}) {
  const resolveStorage = () => (typeof storage === "function" ? storage() : storage);
  const parse = (raw) => {
    if (!raw || typeof raw !== "string") return { dismissed: false, subscriptionSkipped: false };
    try {
      const value = JSON.parse(raw);
      return {
        dismissed: value?.dismissed === true,
        subscriptionSkipped: value?.subscriptionSkipped === true,
      };
    } catch {
      return { dismissed: false, subscriptionSkipped: false };
    }
  };
  let memory = (() => {
    try { return parse(resolveStorage()?.getItem?.(key)); } catch { return { dismissed: false, subscriptionSkipped: false }; }
  })();
  const listeners = new Set();
  const notify = () => { for (const listener of [...listeners]) { try { listener(); } catch {} } };
  const write = (next) => {
    memory = { dismissed: !!next.dismissed, subscriptionSkipped: !!next.subscriptionSkipped };
    try { resolveStorage()?.setItem?.(key, JSON.stringify(memory)); } catch {}
    notify();
  };
  return {
    read() {
      try {
        const raw = resolveStorage()?.getItem?.(key);
        if (typeof raw === "string") memory = parse(raw);
      } catch {}
      return { ...memory };
    },
    dismiss() { write({ ...this.read(), dismissed: true }); },
    reopen() { write({ ...this.read(), dismissed: false }); },
    skipSubscription() { write({ ...this.read(), subscriptionSkipped: true }); },
    unskipSubscription() { write({ ...this.read(), subscriptionSkipped: false }); },
    reset() {
      memory = { dismissed: false, subscriptionSkipped: false };
      try { resolveStorage()?.removeItem?.(key); } catch {}
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Factory returning the WelcomeContent component, rendered both in the dedicated
 * Welcome page and inline inside Black 4 → Settings right after first sign-in.
 * Drawn solely with buzzUi. */
function welcomeContent(React) {
  const h = React.createElement;
  const ui = buzzUi(React);
  const {
    Stack, Column, Header, SectionTitle, Columns, InfoCard, Chip, ChipRow,
    Button, Actions, Line, Caption, Strong, Group, Row, ErrorLine,
  } = ui;

  return function WelcomeContent({
    account = null,
    company = null,
    waiting = null,
    contextSummary = "Ready in your channels",
    platform,
    subscription = { status: "available" },
    subscriptionSkipped = false,
    onOpenReviews,
    onConnectSubscription,
    onManageSubscription,
    onSkipSubscription,
    onOpenGeneral,
    onFinish,
    onOpenFullPage,
    onCopyPrompt,
    inline = false,
  } = {}) {
    const [copiedId, setCopiedId] = React.useState("");
    const copyTimer = React.useRef(null);
    React.useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current); }, []);

    const who = (typeof account?.name === "string" && account.name.trim())
      || (typeof account?.email === "string" && account.email.trim())
      || "";
    const heroBadge = company ? `${company} · Black 4` : "Black 4 · Connected";
    const heroTitle = company
      ? `You're in — ${company} is ready in Buzz`
      : "You're in — Black 4 is ready in Buzz";
    const heroSubtitle = who
      ? `Signed in as ${who}. Everything your team and agents need is now right alongside your channels.`
      : "Everything your team and agents need is now right alongside your channels.";

    const waitingCount = typeof waiting === "number" && Number.isFinite(waiting) && waiting > 0 ? waiting : 0;
    const reviewsLinkLabel = waitingCount > 0 ? `${waitingCount} waiting for review →` : "Open Reviews →";
    const agentsTitle = company ? `Agents know ${company}` : "Agents know your business";
    const agentsBody = company
      ? `Your agents can now read ${company}'s goals, brand context, and live business data whenever you ask them for help.`
      : "Your agents can now read your company's goals, brand context, and live business data whenever you ask them for help.";

    const providers = welcomeProviders(platform);
    const subConnected = subscription?.status === "connected";
    const subBusy = Boolean(subscription?.busy);
    const subError = subscription?.error || "";

    const prompts = welcomeStarterPrompts(company);
    const canOpenGeneral = typeof onOpenGeneral === "function";
    const handlePromptClick = (item) => {
      setCopiedId(item.id);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopiedId(""), 3500);
      copyTimer.current?.unref?.();
      const copy = typeof onCopyPrompt === "function"
        ? () => Promise.resolve(onCopyPrompt(item.prompt))
        : () => Promise.resolve(globalThis.navigator?.clipboard?.writeText?.(item.prompt));
      void copy().catch(() => {});
      if (canOpenGeneral) {
        try { void onOpenGeneral(item); } catch {}
      }
    };

    const finishLabel = canOpenGeneral
      ? "Open #general →"
      : typeof onOpenReviews === "function"
        ? "Continue to Reviews →"
        : "Done";

    const handleFinish = () => {
      if (typeof onFinish === "function") onFinish();
      if (canOpenGeneral) { try { void onOpenGeneral(); } catch {} }
      else if (typeof onOpenReviews === "function") { try { void onOpenReviews(); } catch {} }
    };

    return h("section", { "aria-label": "Welcome to Black 4" },
      h(Stack, { gap: "section" },
        // Hero / Header
        h(Column, { gap: 2 },
          h(Chip, { label: heroBadge, glyph: "circleCheck", tone: "blue" }),
          h(Header, {
            level: 2,
            title: heroTitle,
            subtitle: heroSubtitle,
            actions: inline && typeof onOpenFullPage === "function"
              ? h(Button, { size: "sm", variant: "outline", onClick: onOpenFullPage }, "Open full view")
              : undefined,
          })),

        // Section 1: What just turned on
        h("section", { "aria-label": "What just turned on" },
          h(Stack, { gap: 2 },
            h(SectionTitle, { title: "What just turned on" }),
            h(Columns, { label: "What just turned on", min: "18rem" },
              h(InfoCard, { glyph: "decisions", tone: "blue", title: "Reviews & approvals" },
                Line("Review, approve, or request changes on agent drafts right inside Buzz. Nothing touches your customers or live systems without your approval."),
                typeof onOpenReviews === "function"
                  ? h(Actions, null, h(Button, { variant: "link", size: "text", onClick: onOpenReviews }, reviewsLinkLabel))
                  : null),
              h(InfoCard, { glyph: "sparkles", tone: "blue", title: agentsTitle },
                Line(agentsBody),
                Caption(contextSummary))))),

        // Section 2: Next step — Connect your AI subscription
        h("section", { "aria-label": "Next step: Connect your AI subscription" },
          h(Stack, { gap: 2 },
            h(SectionTitle, { title: "Next step: Connect your AI subscription" }),
            h(InfoCard, {
              accent: "blue",
              title: "Connect your AI subscription",
              badge: h(Chip, {
                label: subConnected ? "Connected" : "Recommended",
                glyph: subConnected ? "circleCheck" : undefined,
                tone: "blue",
              }),
            },
            Line(WELCOME_SUBSCRIPTION_WHY),
            h(ChipRow, null, ...providers.map((name) => h(Chip, { key: name, label: name }))),
            subError ? ErrorLine(subError) : null,
            subConnected
              ? h(Actions, null,
                Caption("Connected on this computer."),
                typeof onManageSubscription === "function"
                  ? h(Button, { size: "sm", variant: "outline", onClick: onManageSubscription }, "Manage subscription")
                  : null)
              : subscriptionSkipped
                ? h(Actions, null,
                  Caption("Skipped for now — you can connect anytime in Black 4 → Settings."),
                  typeof onConnectSubscription === "function"
                    ? h(Button, { size: "sm", variant: "subtle", disabled: subBusy, loading: subBusy, onClick: onConnectSubscription }, subBusy ? "Connecting…" : "Connect your AI subscription")
                    : null)
                : h(Actions, null,
                  typeof onConnectSubscription === "function"
                    ? h(Button, { variant: "prominent", disabled: subBusy, loading: subBusy, onClick: onConnectSubscription }, subBusy ? "Connecting…" : "Connect your AI subscription")
                    : null,
                  typeof onSkipSubscription === "function"
                    ? h(Button, { variant: "ghost", disabled: subBusy, onClick: onSkipSubscription }, "Skip for now")
                    : null)))),

        // Section 3: Try asking an agent
        h("section", { "aria-label": "Try asking an agent" },
          h(Stack, { gap: 2 },
            h(SectionTitle, {
              title: "Try asking an agent",
              subtitle: canOpenGeneral
                ? "Click any prompt to copy it and open #general."
                : "Click any prompt to copy it and paste it in #general.",
            }),
            h(Columns, { label: "Starter prompts", min: "14rem" },
              ...prompts.map((item) => h(InfoCard, { key: item.id, eyebrow: item.category },
                Strong(`"${item.prompt}"`),
                h(Actions, null,
                  h(Button, {
                    variant: "link",
                    size: "text",
                    onClick: () => handlePromptClick(item),
                  }, copiedId === item.id ? "Copied — paste in #general" : "Try in #general →"))))))),

        // Footer
        h(Group, null,
          h(Row, {
            title: "Ready when you are",
            description: "You can come back to this anytime in Black 4 → Settings.",
            trailing: h(Button, { variant: "prominent", onClick: handleFinish }, finishLabel),
          }))));
  };
}

/** Dedicated full-page Welcome workspace registered in Buzz. */
function welcomePage(React, {
  useState,
  SignInPrompt,
  openReviews,
  openSettings,
  openGeneral,
  connectSubscription,
  manageSubscription,
  skipSubscription,
  dismiss,
  mark,
} = {}) {
  const h = React.createElement;
  const ui = buzzUi(React);
  const { Page, PanelHeader, PanelBody, Picture, Strong, Caption, Chip, Button, CountBadge, Column, Status } = ui;
  const WelcomeContent = welcomeContent(React);

  return function WelcomePage() {
    const view = useState();
    const waiting = typeof view.waiting === "number" && view.waiting > 0 ? view.waiting : 0;
    const headerActions = [
      openReviews ? h(Button, { key: "reviews", size: "sm", variant: "outline", onClick: openReviews },
        "Reviews", waiting > 0 ? h(CountBadge, { count: waiting, label: `${waiting} waiting for review` }) : null) : null,
      openSettings ? h(Button, { key: "settings", size: "sm", variant: "outline", onClick: openSettings }, "Settings") : null,
    ].filter(Boolean);

    const lead = [
      mark ? h(Picture, { key: "mark", src: mark, size: 18 }) : null,
      h("span", { key: "brand" }, Strong("BLACK 4")),
      view.company ? h("span", { key: "company" }, Caption(view.company)) : null,
    ].filter(Boolean);

    const meta = view.status === "connected"
      ? h(Chip, { label: "Connected", glyph: "circleDot", tone: "blue" })
      : null;

    let body;
    if (view.status === "starting") {
      body = h(Column, null, Status("Connecting to Black 4"));
    } else if (view.status !== "connected") {
      body = h(Column, null, SignInPrompt ? h(SignInPrompt) : null);
    } else {
      body = h(WelcomeContent, {
        account: view.account,
        company: view.company,
        waiting: view.waiting,
        contextSummary: view.contextSummary,
        platform: view.platform,
        subscription: view.subscription,
        subscriptionSkipped: view.subscriptionSkipped,
        onOpenReviews: openReviews,
        onConnectSubscription: connectSubscription,
        onManageSubscription: manageSubscription,
        onSkipSubscription: skipSubscription,
        onOpenGeneral: view.openGeneral !== undefined ? view.openGeneral : openGeneral,
        onFinish: dismiss,
        inline: false,
      });
    }

    return h(Page, {
      label: "Welcome to Black 4",
      header: h(PanelHeader, { lead, meta, actions: headerActions }),
    }, h(PanelBody, null, body));
  };
}
