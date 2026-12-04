// ---- How Agents Work: bundled explainer guide & setup summary ----------------
// Drawn only with the Buzz UI kit. Shows how a request becomes work (who can
// ask, where it runs, whose access it uses, who decides), answers common
// questions in plain words, and keeps the technical detail folded away.

const AGENT_GUIDE_PAGE = "how-agents-work";
/** The page's dock glyph: a light bulb, so it isn't a second Black 4 mark beside Black 4 team. */
const AGENT_GUIDE_GLYPH = "bulb";

/** The guide's four steps: how a request becomes work, in plain words. */
const AGENT_GUIDE_STEPS = Object.freeze([
  {
    glyph: "message",
    eyebrow: "1 · You ask",
    title: "@mention it, or let a job wake it",
    body: "Each agent has an Audience setting for who's allowed to ask it.",
    chips: ["Only me", "Staff", "One business", "Anyone in channel"],
  },
  {
    glyph: "clock",
    eyebrow: "2 · It runs",
    title: "On your computer, or 24/7",
    body: "Local agents pause when Buzz closes or your computer sleeps. Cloud agents keep running.",
    chips: ["Local", "Cloud · 24/7"],
  },
  {
    glyph: "lock",
    eyebrow: "3 · It acts as its owner",
    title: "With its owner's access, never more",
    body: "Not the access of whoever asked. A team agent set to one business sees only that business.",
  },
  {
    glyph: "circleCheck",
    eyebrow: "4 · You decide",
    title: "Changes wait in Reviews",
    body: "Ads, emails, prices, storefront and CRM edits: a person approves before anything goes live.",
  },
]);

/** Common questions, answered in a sentence or two. Fictional names only. */
const AGENT_GUIDE_QUESTIONS = Object.freeze([
  {
    question: "Can an agent spend money or email a customer on its own?",
    answer: "Not by default. It drafts the change and opens a Review, and nothing goes out until a person approves it. A job runs on its own only if someone sets it to Autonomous actions, and those runs still show in Reviews.",
  },
  {
    question: "If Sam asks my agent something, whose access does it use?",
    answer: "Yours. An agent always works as its owner. For a shared channel, use a team agent set to one business, or set your own agent's Audience to Only me.",
  },
  {
    question: "What happens when I close my laptop?",
    answer: "Local agents stop until Buzz is open again. Cloud agents keep running, and so do their scheduled jobs.",
  },
  {
    question: "What can a team agent for one business see?",
    answer: "Only that business, through Black 4 tools. It has no files or terminal on anyone's computer.",
  },
]);

/** The technical detail, kept out of the way until someone opens it. */
const AGENT_GUIDE_DETAILS = Object.freeze([
  "Every Black 4 request an agent makes is signed with its Buzz key and its owner's NIP-OA attestation. No passwords or API keys are handed to the model.",
  "Settings → Black 4 → Agent access links your Buzz identity to your Black 4 account so your agents can use Black 4. You can remove the link at any time.",
  "Platform Control decides which businesses, connections and skills an account can reach. A Buzz plugin never widens that.",
  "Audience settings: Only me (owner-only), Staff (staff), One business (business), Anyone in channel (anyone). Direct messages always stay with the agent's owner.",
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
  const { Page, PanelHeader, PanelBody, Stack, Header, SectionTitle, Columns, InfoCard, ChipRow, Chip, Paragraph, Line, Disclosure, Button, Actions } = ui;
  return function AgentGuidePage() {
    const headerActions = [
      openReviews ? h(Button, { key: "reviews", size: "sm", variant: "outline", onClick: openReviews }, "Reviews") : null,
      openSettings ? h(Button, { key: "settings", size: "sm", variant: "outline", onClick: openSettings }, "Settings") : null,
    ].filter(Boolean);
    return h(Page, {
      label: "How Agents Work",
      header: h(PanelHeader, { title: "How Agents Work", glyph: AGENT_GUIDE_GLYPH, actions: headerActions }),
    },
      h(PanelBody, null,
        h(Stack, { gap: "section" },
          h(Header, {
            level: 2,
            title: "What your agents do, and what they can't",
            subtitle: "Agents read your business, do the work and draft changes. Anything that touches a customer, money or a live system waits for a person to approve it.",
          }),
          h("section", { "aria-label": "How it works" },
            h(Columns, { label: "How it works" },
              ...AGENT_GUIDE_STEPS.map((step) => h(InfoCard, { key: step.eyebrow, glyph: step.glyph, eyebrow: step.eyebrow, title: step.title },
                Line(step.body),
                step.chips ? h(ChipRow, null, ...step.chips.map((chip) => h(Chip, { key: chip, label: chip }))) : null)))),
          h("section", { "aria-label": "Common questions" },
            h(SectionTitle, { title: "Common questions" }),
            h(Columns, { label: "Common questions" },
              ...AGENT_GUIDE_QUESTIONS.map((item) => h(InfoCard, { key: item.question, title: item.question }, Line(item.answer))))),
          h(Disclosure, { title: "Technical details" },
            h(Stack, { gap: 2 }, ...AGENT_GUIDE_DETAILS.map((line, index) => h("div", { key: String(index) }, Paragraph(line))))),
          (openReviews || openSettings) ? h(Actions, null,
            openSettings ? h(Button, { key: "settings-cta", variant: "prominent", onClick: openSettings }, "Check your Black 4 settings") : null,
            openReviews ? h(Button, { key: "reviews-cta", variant: "outline", onClick: openReviews }, "Go to Reviews") : null) : null)));
  };
}
