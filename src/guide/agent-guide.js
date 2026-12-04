// ---- How Agents Work: bundled explainer guide & setup summary ----------------
// Drawn only with the Buzz UI kit. Explains agent types, audiences, Black 4
// identity/permissions (NIP-OA attestation), and Reviews using fictional names.

const AGENT_GUIDE_PAGE = "how-agents-work";

/** Structured sections for the bundled "How Agents Work" guide. */
const AGENT_GUIDE_SECTIONS = Object.freeze([
  {
    id: "types",
    label: "Agent types",
    title: "Types of agents",
    subtitle: "Where an agent runs determines when it is awake and what tools it can reach.",
    items: [
      {
        title: "Local agents (this computer)",
        badge: "Local",
        tone: "neutral",
        description: "Run on your Mac or PC inside Buzz (Claude Code, Codex, Gemini, Grok). They use your computer's files and your local sign-in, and pause when Buzz closes or your computer sleeps.",
      },
      {
        title: "Cloud & hosted agents",
        badge: "Cloud · 24/7",
        tone: "success",
        description: "Run continuously on Black 4 Cloud or a dedicated Black 4 machine, even when your laptop is closed. Ideal for heartbeats, scheduled jobs, and always-on channel support.",
      },
      {
        title: "Shared team agents",
        badge: "Team",
        tone: "neutral",
        description: "Hosted agents set up for a business or staff team. Teammates can @mention them in shared channels and view or update their instructions and settings together in Black 4 team.",
      },
    ],
  },
  {
    id: "audience",
    label: "Who they answer",
    title: "Who agents respond to",
    subtitle: "Audience controls who can wake an agent in channels. Direct messages always stay restricted to the agent's owner.",
    items: [
      {
        title: "Only me (owner-only)",
        badge: "Owner only",
        tone: "neutral",
        description: "Answers only the person who created the agent and their own agents. Best for personal drafts, private workspaces, or agents with broad local file access.",
      },
      {
        title: "Staff (staff)",
        badge: "Staff",
        tone: "neutral",
        description: "Answers verified Black 4 staff members in channels and threads. Default for new Black 4 hardware agents.",
      },
      {
        title: "One business (business)",
        badge: "Business",
        tone: "neutral",
        description: "Answers Black 4 staff plus people linked to that specific business. Customer-facing agents run with platform-only Black 4 tools (no shell or local files).",
      },
      {
        title: "Anyone in channel (anyone)",
        badge: "Anyone in channel",
        tone: "neutral",
        description: "Answers any member who @mentions the agent in a shared channel. Local agents on your computer can also receive channel @mentions while Buzz is open.",
      },
    ],
  },
  {
    id: "identity",
    label: "Identity & permissions",
    title: "How identity & permissions work",
    subtitle: "Every Black 4 MCP request is signed with the agent's Buzz key and its owner's NIP-OA attestation.",
    notice: {
      title: "Black 4 authorizes the agent's linked account — not the person who tagged it",
      body: "When someone @mentions an agent in chat, Platform Control checks which Black 4 account and Reviewer seat is linked to the agent's owner key. The agent acts with that linked account's permissions, regardless of who wrote the message.",
    },
    items: [
      {
        title: "Signed requests (NIP-OA attestation)",
        badge: "Verified",
        tone: "success",
        description: "Each Black 4 tool call carries a cryptographic signature from the agent's key plus its owner's attestation. No passwords or static API keys are handed to the model.",
      },
      {
        title: "Personal agents vs. shared team agents",
        badge: "Key difference",
        tone: "neutral",
        description: "A personal agent inherits all businesses its owner can access. A shared team agent scoped to one business keeps customer work contained to that business.",
      },
    ],
    example: {
      title: "Example: Alex and Sam at Acme Co",
      lines: [
        "Alex links their Buzz identity to their Black 4 account, which has access to both Acme Co and Beta Labs.",
        "If Alex leaves a personal agent open to Anyone in channel and Sam @mentions it in a shared channel, the agent calls Black 4 as Alex — using Alex's linked Black 4 account and permissions, not Sam's.",
        "For shared channels, use a Shared team agent scoped to Acme Co, or set personal agents to Only me so private access stays personal.",
      ],
    },
  },
  {
    id: "approvals",
    label: "Setup & approvals",
    title: "Connecting identities & approvals",
    subtitle: "Three layers keep agents useful without giving up control.",
    items: [
      {
        title: "1. Link your Buzz identity",
        badge: "Settings → Black 4",
        tone: "neutral",
        description: "In Settings → Black 4 → Agent access, linking connects your Buzz key to your Black 4 account so your agents can authenticate to Black 4 MCP. You can remove the link at any time.",
      },
      {
        title: "2. Tool access in Platform Control",
        badge: "Platform Control",
        tone: "neutral",
        description: "Platform Control governs which businesses, connectors, and skills an account can reach. Buzz plugins never invent or widen permissions on their own.",
      },
      {
        title: "3. Human decisions in Reviews",
        badge: "Humans decide",
        tone: "success",
        description: "Agents can read data and draft work, while writes to customer systems (ads, storefronts, CRM, publishing) open a Review. Only a human reviewer can approve, ask for changes, or reject.",
      },
    ],
  },
]);

/** Structured setup summary for an agent, shown at the top of its view so
 * where it runs, who can wake it, and which Black 4 identity it acts as are
 * unmistakable at a glance. */
function agentSetupSummary({ machine, respondTo, businessRows = [], createdBy, yours = true, account, agentLink, access = "full", local = false } = {}) {
  const isCloud = !local && machine?.kind === "cloud";
  const location = local
    ? { label: "Local computer", badge: "Local", tone: "neutral", detail: "Runs on this computer while Buzz is open." }
    : isCloud
      ? { label: machine?.label || "Black 4 Cloud", badge: "Cloud · 24/7", tone: "success", detail: "Runs 24/7 in the cloud, even when your computer is off." }
      : { label: machine?.label || "Black 4 hardware", badge: "Hosted · 24/7", tone: "success", detail: "Runs continuously on a dedicated Black 4 machine." };

  const rawAudience = String(respondTo || (local ? "anyone" : ""));
  let audience;
  if (rawAudience === "owner-only") {
    audience = { label: "Owner only", badge: "Owner only", tone: "neutral", open: false, detail: "Only the agent's owner can wake or message it." };
  } else if (rawAudience === "staff") {
    audience = { label: "Black 4 staff", badge: "Staff", tone: "neutral", open: true, detail: "Any verified Black 4 staff member can @mention it in channels. Actions still run under its linked Black 4 identity." };
  } else if (rawAudience.startsWith("business:")) {
    const bizId = rawAudience.slice("business:".length);
    const bizName = (businessRows ?? []).find((row) => row.id === bizId)?.name || bizId;
    audience = {
      label: bizName,
      badge: `Business · ${bizName}`,
      tone: "neutral",
      open: true,
      detail: access === "platform"
        ? `Staff and ${bizName} members can @mention it in channels. Restricted to Black 4 tools only.`
        : `Staff and ${bizName} members can @mention it in channels. Actions still run under its linked Black 4 identity.`,
    };
  } else if (rawAudience === "anyone") {
    audience = {
      label: "Anyone in channel",
      badge: "Anyone in channel",
      tone: "neutral",
      open: true,
      detail: local
        ? "Anyone in a shared channel can @mention it while Buzz is open. Actions run under your linked Black 4 identity."
        : "Anyone in a shared channel can @mention it. Actions still run under its linked Black 4 identity.",
    };
  } else {
    audience = { label: "Checking…", badge: "Checking…", tone: "neutral", open: false, detail: "Reading who can wake this agent." };
  }

  let identity;
  const linked = agentLink?.status === "linked";
  if (yours === false && createdBy) {
    identity = {
      label: `${createdBy}’s Black 4 account`,
      badge: "Owner’s seat",
      tone: "neutral",
      detail: access === "platform"
        ? "Acts with its creator's Black 4 identity · Black 4 tools only (writes gated by Reviews)."
        : "Acts with its creator's Black 4 identity · writes to customer systems require human approval in Reviews.",
    };
  } else if (account?.email) {
    identity = {
      label: account.email,
      badge: linked ? "Linked" : agentLink?.status ? "Not linked" : "Connected",
      tone: linked ? "success" : "neutral",
      detail: access === "platform"
        ? "Acts as your Black 4 account · Black 4 tools only (no shell or local files)."
        : "Acts as your Black 4 account · writes to customer systems require human approval in Reviews.",
    };
  } else {
    identity = {
      label: "Linked Black 4 account",
      badge: linked ? "Linked" : "Sign in",
      tone: linked ? "success" : "neutral",
      detail: "Signs Black 4 MCP requests with the agent's key and its owner's NIP-OA attestation.",
    };
  }

  return { location, audience, identity };
}

/** Compact, unmistakable setup card rendered at the top of an open agent. */
function agentSetupSummaryView(React, { summary, onOpenGuide }) {
  const h = React.createElement;
  const ui = buzzUi(React);
  const { SectionTitle, Group, Row, Badge, Button, Stack, Actions } = ui;
  return h("div", null,
    h(SectionTitle, { title: "How this agent is set up" }),
    h(Stack, { gap: 2 },
      h(Group, null,
        h(Row, {
          title: "Where it runs",
          description: summary.location.detail,
          trailing: h(Badge, { tone: summary.location.tone }, summary.location.badge),
        }),
        h(Row, {
          title: "Who can wake it",
          description: summary.audience.detail,
          trailing: h(Badge, { tone: summary.audience.tone }, summary.audience.badge),
        }),
        h(Row, {
          title: "Black 4 identity",
          description: `${summary.identity.label} · ${summary.identity.detail}`,
          trailing: h(Badge, { tone: summary.identity.tone }, summary.identity.badge),
        })),
      onOpenGuide
        ? h(Actions, null, h(Button, { size: "sm", variant: "subtle", onClick: onOpenGuide }, "How Agents Work"))
        : null));
}

/** The bundled "How Agents Work" page in Buzz, drawn solely with the Buzz UI kit. */
function agentGuidePage(React, { openReviews, openSettings } = {}) {
  const h = React.createElement;
  const ui = buzzUi(React);
  const { Page, PanelHeader, PanelBody, Stack, SectionTitle, Group, Row, Badge, Notice, Disclosure, Tabs, Paragraph, Button, Actions } = ui;
  return function AgentGuidePage() {
    const [topic, setTopic] = React.useState("all");
    const sections = topic === "all"
      ? AGENT_GUIDE_SECTIONS
      : AGENT_GUIDE_SECTIONS.filter((section) => section.id === topic);
    const headerActions = [
      openReviews ? h(Button, { key: "reviews", size: "sm", variant: "subtle", onClick: openReviews }, "Open Reviews") : null,
      openSettings ? h(Button, { key: "settings", size: "sm", variant: "outline", onClick: openSettings }, "Black 4 Settings") : null,
    ].filter(Boolean);
    return h(Page, {
      label: "How Agents Work",
      header: h(PanelHeader, { title: "How Agents Work", glyph: "robot", actions: headerActions }),
    },
      h(PanelBody, null,
        h(Stack, { gap: "section" },
          h(Tabs, {
            label: "Guide topics",
            value: topic,
            onChange: setTopic,
            items: [
              { value: "all", label: "All topics" },
              ...AGENT_GUIDE_SECTIONS.map((section) => ({ value: section.id, label: section.label })),
            ],
          }),
          ...sections.map((section) => h("section", { key: section.id, "aria-label": section.title },
            h(SectionTitle, { title: section.title, subtitle: section.subtitle }),
            h(Stack, { gap: 4 },
              section.notice
                ? h(Notice, { title: section.notice.title }, Paragraph(section.notice.body))
                : null,
              h(Group, null,
                ...section.items.map((item) => h(Row, {
                  key: item.title,
                  title: item.title,
                  description: item.description,
                  trailing: item.badge ? h(Badge, { tone: item.tone }, item.badge) : null,
                }))),
              section.example
                ? h(Disclosure, { title: section.example.title, defaultOpen: true },
                  h(Stack, { gap: 2 }, ...section.example.lines.map((line, index) => h("div", { key: String(index) }, Paragraph(line)))))
                : null))),
          (openReviews || openSettings) ? h(Actions, null,
            openSettings ? h(Button, { key: "settings-cta", variant: "prominent", onClick: openSettings }, "Check your Black 4 settings") : null,
            openReviews ? h(Button, { key: "reviews-cta", variant: "outline", onClick: openReviews }, "Go to Reviews") : null) : null)));
  };
}
