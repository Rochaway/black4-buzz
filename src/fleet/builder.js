// ---- Who an agent works for: the screens -------------------------------------
// Drawn only with the Buzz UI kit (kit/buzz-ui.js). Four screens around one
// agent: the builder (who it works for, which business and what it can use,
// what happens next), the person's request card (Accept / Not now), the agent's
// Works for card on its profile, and the list of agents with Works for + status.
// Everything reads from src/fleet/bindings.js; the screens never see an
// operation name or a field like inEffect.

/**
 * `source`: { client (bindingsClient), viewer {email, name, staff, admin}, people, businesses, tools, seatTools,
 *   policy ("byo" | "black4" | "mix"), agentOf(agentKey) → {name, picture}, openProfile(email) }.
 */
function agentBuilderScreens(React, source) {
  const h = React.createElement;
  const ui = buzzUi(React);
  const {
    Page, PanelHeader, PanelBody, Subview, IconButton, Button, Group, Row, Pill, SwitchRow, Checkbox, ChoiceCards, Stack, Actions, SectionTitle,
    InfoCard, Chip, ChipRow, Avatar, Lines, Line, Strong, Caption, Heading, Note, QuietLine, DecisionBar, DecisionCard, Byline, StatusBadge,
    AgentBrowse, AgentGrid, AgentCard, AgentPanel, AgentProfile, CardMark, EmptyState, Alert, Status, Glyph,
  } = ui;
  const people = () => source.people ?? [];
  const businesses = () => source.businesses ?? [];
  const context = () => ({ people: people(), businesses: businesses(), seatTools: source.seatTools ?? null, viewerEmail: source.viewer?.email ?? null });
  const agentOf = (key) => source.agentOf?.(key) ?? { name: "Agent", picture: undefined };
  const personName = (email) => { const p = bindingPerson(email, people()); return p?.name ?? p?.email ?? "someone"; };
  const isYou = (email) => !!email && !!source.viewer?.email && email.toLowerCase() === source.viewer.email.toLowerCase();
  const companyTools = () => (source.tools ?? []).filter((t) => !t.personal);
  const personalTools = () => (source.tools ?? []).filter((t) => t.personal);
  const names = () => Object.fromEntries((source.tools ?? []).map((t) => [t.id, t.name]));
  const whoIs = (email) => bindingWho(email, context());
  /** Platform Control said the record changed underneath the viewer: say so, and read it again. */
  const refetch = async (agentKey) => { try { return await source.client.one(agentKey); } catch { return null; } };

  /** An agent's identity line: its portrait, name and where it was made. */
  const Identity = ({ agent, under, badge }) => h(ChipRow, null,
    h(Avatar, { name: agent.name, picture: agent.picture, size: "compact", shape: "squircle" }),
    Lines(badge ? h(ChipRow, null, Strong(agent.name), badge) : Strong(agent.name), under ? Caption(under) : null));

  const STEPS = ["Who it works for", "What it can use", "What happens next"];

  /** The builder: three steps, then the agent as the list will show it. `initial` lets a caller open it at a step
   * with a draft already filled in; `onDone(binding)` and `onClose()` return to the list. */
  const AgentBuilder = ({ agent, initial = {}, onDone, onClose }) => {
    const staff = !!source.viewer?.staff;
    const admin = !!source.viewer?.admin;
    // Admins and staff choose who it works for. Anyone else only ever makes their own assistant: the builder opens on what it can use.
    const canChoose = staff || admin;
    const firstStep = canChoose ? 1 : 2;
    const [step, setStep] = React.useState(initial.step ?? firstStep);
    const [draft, setDraft] = React.useState(() => ({
      agentKey: agent.key, label: agent.name, worksFor: canChoose ? "team" : "person", businessId: businesses()[0]?.id ?? null, personEmail: canChoose ? null : source.viewer?.email ?? null,
      tools: companyTools().map((t) => t.id), readOnly: true, runsOn: null, askedBy: "team", audience: businesses()[0]?.id ? `business:${businesses()[0].id}` : "business", ...(initial.draft ?? {}),
    }));
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const [made, setMade] = React.useState(initial.made ?? null);
    const patch = (next) => setDraft((cur) => ({ ...cur, ...next }));
    const choices = bindingWorksForChoices({ staff, admin, businessName: businesses().find((b) => b.id === draft.businessId)?.name ?? businesses()[0]?.name ?? "your business" });
    const business = businesses().find((b) => b.id === draft.businessId) ?? null;
    const runsOn = bindingRunsOn(draft, source.policy ?? "black4", context());
    const who = draft.worksFor === "person" ? whoIs(draft.personEmail) : null;
    const first = who?.first ?? null;
    const self = !!who?.you;
    const delegated = draft.worksFor === "person" && !self;
    const stepNumber = step === "done" ? null : `Step ${step - firstStep + 1} of ${4 - firstStep}`;

    const ready = step === 1 ? !!draft.worksFor
      : step === 2 ? (draft.worksFor === "staff" || (!!draft.businessId && (draft.worksFor === "team" || (!!draft.personEmail && draft.tools.length > 0))))
      : step === 3 ? !runsOn.choice || !!runsOn.chosen
      : true;

    const create = async () => {
      setBusy(true); setError(null);
      try {
        const operation = bindingDraftToOperation(draft);
        const result = await source.client.set(operation);
        // What Platform Control recorded is what the done screen shows: it decides delegated, accepted and in effect.
        const made = result?.binding ?? { ...operation, principal: operation.personEmail ? { email: operation.personEmail } : null, businessIds: operation.businessId ? [operation.businessId] : [], delegated, acceptedAt: delegated ? null : new Date().toISOString() };
        setMade(made);
        setStep("done");
        onDone?.(made);
      } catch (failure) { setError(String(failure?.message ?? failure)); }
      finally { setBusy(false); }
    };

    const stepOne = h(Stack, { gap: 4 },
      Heading("Who does it work for?"),
      h(ChoiceCards, { label: "Who it works for", value: draft.worksFor, options: choices, disabled: busy,
        onChange: (worksFor) => patch({ worksFor, ...(worksFor === "person" && !draft.personEmail ? { personEmail: people().find((p) => !p.staff && !isYou(p.email))?.email ?? null } : {}) }) }));

    const toolRows = companyTools().map((tool) => h(Row, { key: tool.id, title: tool.name, description: tool.description,
      trailing: h(Checkbox, { label: tool.name, checked: draft.tools.includes(tool.id), disabled: busy,
        onCheckedChange: (on) => patch({ tools: on ? [...new Set([...draft.tools, tool.id])] : draft.tools.filter((id) => id !== tool.id) }) }) }));
    const stepTwo = h(Stack, { gap: 4 },
      Heading(draft.worksFor === "staff" ? "Where it works" : "Which business, and what it can use"),
      draft.worksFor === "staff"
        ? h(InfoCard, { glyph: "lock", tone: "blue", title: "Answers Black 4 staff only", lead: "It never answers a customer, in any community." },
            Caption("No business to choose: it works across Black 4 for staff."))
        : h(Group, null,
            h(Row, { title: "Business", trailing: h(Pill, { label: "Business", value: draft.businessId ?? "", disabled: busy,
              options: businesses().map((b) => ({ id: b.id, label: b.name })), onChange: (businessId) => patch({ businessId }) }) }),
            draft.worksFor === "person" ? h(Row, { title: "Works for", description: self ? "Your own assistant. Nobody needs to accept it." : "They get a request to accept it.",
              trailing: canChoose ? h(Pill, { label: "Works for", value: draft.personEmail ?? "", disabled: busy,
                options: people().filter((p) => !p.staff).map((p) => ({ id: p.email, label: isYou(p.email) ? `${p.name ?? p.email} (you)` : p.name ?? p.email, detail: p.role })), onChange: (personEmail) => patch({ personEmail }) })
                : Caption("You") }) : null),
      draft.worksFor === "team" ? h(InfoCard, { glyph: "people", tone: "green", title: "Uses the team's tools", lead: business ? `Everything the team at ${business.name} has connected.` : "Everything the team has connected." },
        h(ChipRow, null, ...(source.seatTools ?? []).map((id) => h(Chip, { key: id, label: names()[id] ?? id })))) : null,
      draft.worksFor === "team" ? h(Stack, { gap: 2 },
        h(SectionTitle, { title: "Who can ask it, and what it uses for them" }),
        h(Group, null, h(Row, { title: "Who can ask it", description: "In a shared channel, who may ask it to use those tools.",
          trailing: h(Pill, { label: "Who can ask it", value: draft.audience ?? "", disabled: busy, options: bindingAudienceOptions(business), onChange: (audience) => patch({ audience }) }) })),
        h(ChoiceCards, { label: "When someone on the team asks it for something", value: draft.askedBy ?? "team", disabled: busy,
          options: bindingAskedByChoices(business?.name ?? "the business"), onChange: (askedBy) => patch({ askedBy }) }),
        Caption("A dedicated agent such as Front Desk or a store agent usually wants the first. A company-wide general helper may want the second.")) : null,
      draft.worksFor === "person" ? h(Stack, { gap: 2 },
        h(SectionTitle, { title: `What it can use, within ${who?.poss ?? "their"} access`, subtitle: self ? "Only company tools you already can use. Nothing it does reaches past you." : `Only company tools ${first ?? "they"} already can use. Nothing it does reaches past ${first ?? "them"}.` }),
        h(Group, null, ...toolRows,
          h(SwitchRow, { label: "Read only", description: "It can look things up, never change them.", checked: !!draft.readOnly, disabled: busy, onCheckedChange: (readOnly) => patch({ readOnly }) })),
        h(QuietLine, { glyph: "people" }, bindingAskedByLine({ ...draft, people: people(), viewerEmail: source.viewer?.email ?? null })),
        h(QuietLine, { glyph: "lock" }, self
          ? `Your own accounts (${personalTools().map((t) => t.name).join(", ") || "email, calendar"}) are a separate step. You approve each one in your profile if it ever asks.`
          : `${first ?? "Their"}'s own accounts (${personalTools().map((t) => t.name).join(", ") || "email, calendar"}) are a separate step. ${first ?? "They"} approves each one in their profile if it ever asks.`)) : null);

    const summaryChips = draft.worksFor === "person" ? draft.tools.map((id) => bindingToolLabel(id, { readOnly: !!draft.readOnly, names: names() }))
      : draft.worksFor === "team" ? (source.seatTools ?? []).map((id) => names()[id] ?? id) : [];
    const worksForLine = draft.worksFor === "staff" ? "Works for Black 4 staff"
      : draft.worksFor === "person" ? `Works for ${who?.name ?? first}${business ? ` at ${business.name}` : ""}` : `Works for the team${business ? ` at ${business.name}` : ""}`;
    const askedLine = bindingAskedByLine({ ...draft, people: people(), viewerEmail: source.viewer?.email ?? null }, business?.name);
    const audienceLine = bindingAudienceLine(draft, business);
    const stepThree = h(Stack, { gap: 4 },
      Heading("What happens next"),
      h(InfoCard, null,
        h(Identity, { agent, under: worksForLine, badge: delegated ? h(Chip, { label: `Waiting for ${first} to accept`, glyph: "clock" }) : null }),
        summaryChips.length ? h(ChipRow, null, ...summaryChips.map((label) => h(Chip, { key: label, label }))) : Caption(bindingCanUse({ worksFor: draft.worksFor, tools: null }, context()).line),
        Caption(runsOn.line)),
      h(Stack, { gap: 2 }, ...bindingNextSteps(draft, context()).map((text, i) => Line(text, { key: i })),
        audienceLine ? Line(audienceLine, { key: "audience" }) : null,
        askedLine ? Line(askedLine, { key: "asked" }) : null),
      runsOn.choice ? h(Stack, { gap: 2 },
        h(SectionTitle, { title: "Whose subscription it runs on" }),
        h(ChoiceCards, { label: "Whose subscription it runs on", variant: "default", value: draft.runsOn ?? "", disabled: busy,
          options: runsOn.choice.map((option) => ({ id: option.id, title: option.title })), onChange: (runsOn) => patch({ runsOn }) })) : null,
      h(QuietLine, { glyph: "key" }, "Accepting an agent never moves anyone's model sign-in."),
      error ? Alert(error) : null);

    const done = made ? (() => {
      // The record as Platform Control returned it; nothing about its state is assumed here.
      const view = bindingView(made, context());
      return h(Stack, { gap: 4 },
        h(AgentGrid, { label: "The new agent", rows: true }, h(WorksForRow, { agent, view })),
        view.status.detail ? Caption(view.status.detail) : null,
        h(Stack, { gap: 2 }, ...bindingNextSteps(draft, context()).map((text, i) => Line(text, { key: i }))),
        h(Actions, null, h(Button, { variant: "prominent", size: "sm", onClick: onClose }, "Done"),
          view.worksFor.kind === "person" && source.openProfile ? h(Button, { variant: "outline", size: "sm", onClick: () => source.openProfile(made.principal?.email) }, view.worksFor.you ? "Open my profile" : `Open ${first}'s profile`) : null));
    })() : null;

    const body = step === 1 ? stepOne : step === 2 ? stepTwo : step === 3 ? stepThree : done;
    const header = h(PanelHeader, {
      title: step === "done" ? `${agent.name} is set up` : "New agent",
      meta: step === "done" ? null : Caption(`${stepNumber} · ${STEPS[step - 1]}`),
      navigation: h(IconButton, { glyph: "back", label: step === firstStep || step === "done" ? "Back to agents" : "Previous step", disabled: busy,
        onClick: () => (step === firstStep || step === "done" ? onClose?.() : setStep(step - 1)) }),
    });
    const footer = step === "done" ? null : h(DecisionBar, { status: Caption(step === 1 ? "Pick one. You can stop it later from the agent's profile." : step === 2 ? worksForLine : runsOn.line) },
      step > firstStep ? h(Button, { variant: "outline", size: "sm", disabled: busy, onClick: () => setStep(step - 1) }, "Back") : h(Button, { variant: "outline", size: "sm", disabled: busy, onClick: onClose }, "Cancel"),
      step < 3 ? h(Button, { variant: "prominent", size: "sm", disabled: !ready || busy, onClick: () => setStep(step + 1) }, "Continue")
        : h(Button, { variant: "prominent", size: "sm", disabled: !ready, loading: busy, onClick: create }, delegated ? `Send to ${first}` : "Create"));
    return h(Subview, { header, footer }, h(PanelBody, { narrow: true }, h(Stack, { gap: 4 },
      step === "done" ? null : h(Identity, { agent, under: agent.madeIn ? `Made in Buzz · ${agent.madeIn}` : "Made in Buzz" }), body)));
  };

  /** The request the person gets: who set it up, what it can use, Accept or Not now. The card shows the record as
   * Platform Control returns it; after Accept that record says whether it is in effect yet. `state` may force
   * "declined" (or "accepted" for a record that already carries acceptedAt). */
  const AgentRequestCard = ({ binding, state: given, onAccepted, onDeclined }) => {
    const [current, setCurrent] = React.useState(binding);
    React.useEffect(() => setCurrent(binding), [binding]);
    const [declined, setDeclined] = React.useState(given === "declined");
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState(null);
    const agent = agentOf(current.agentKey);
    const view = bindingView(current, context());
    const state = declined ? "declined" : view.accepted || given === "accepted" ? "accepted" : "waiting";
    const builder = bindingPerson(current.builtBy, people());
    const business = view.worksFor.places[0] ?? null;
    const run = async (action) => {
      setBusy(true); setError(null);
      try {
        if (action === "accept") {
          const result = await source.client.accept(current);
          if (result?.binding) setCurrent(result.binding);
          onAccepted?.(result?.binding ?? current);
        } else { setDeclined(true); onDeclined?.(); }
      } catch (failure) {
        setError(String(failure?.message ?? failure));
        if (bindingChanged(failure)) { const fresh = await refetch(current.agentKey); if (fresh) setCurrent(fresh); }
      } finally { setBusy(false); }
    };
    const header = [h(Byline, { key: "by", avatar: h(Avatar, { name: builder?.name ?? "?", picture: builder?.picture, size: "tiny" }), name: builder?.name ?? current.builtBy,
      detail: state === "accepted" ? "set up an assistant for you · you accepted" : state === "declined" ? "set up an assistant for you · not now" : "set up an assistant for you" })];
    const footer = state === "waiting" ? h(DecisionBar, { status: error ? Alert(error) : Caption("Accept the assistant. It can use the company tools shown here when the new permissions are enabled. Your personal accounts stay locked until you approve them separately.") },
      h(Button, { variant: "prominent", size: "sm", loading: busy, onClick: () => run("accept") }, "Accept"),
      h(Button, { variant: "outline", size: "sm", disabled: busy, onClick: () => run("decline") }, "Not now"))
      : h(DecisionBar, { status: state === "accepted"
        ? h(ChipRow, null, h(StatusBadge, { tone: view.status.tone }, view.status.label),
            Caption(view.inEffect ? `In effect: ${agent.name} works for you${business ? ` at ${business}` : ""}.` : "Recorded, starts when the new permissions are enabled."))
        : Caption(`${builder?.name ?? "They"} can ask again later.`) });
    return h(DecisionCard, { label: `${agent.name}: a request to accept`, header, footer },
      h(Identity, { agent, under: state === "accepted" ? `Works for you${business ? ` at ${business}` : ""}` : `Would work for you${business ? ` at ${business}` : ""}` }),
      h(Stack, { gap: 2 },
        Heading("What it can use"),
        view.canUse.chips.length ? h(ChipRow, null, ...view.canUse.chips.map((label) => h(Chip, { key: label, label }))) : Caption(view.canUse.line),
        Caption(view.canUse.readOnly ? "Read only: it can look things up, never change them." : "Within your access, nothing more.")),
      state === "accepted" ? h(QuietLine, { glyph: "lock" }, `Your own accounts (${personalTools().map((t) => t.name).join(", ") || "email, calendar"}) are still locked to it. If it ever asks, you approve each one in your profile.`) : null,
      state === "accepted" && source.openProfile ? h(Actions, null, h(Button, { variant: "link", size: "text", onClick: () => source.openProfile(source.viewer?.email) }, "Open my profile")) : null);
  };

  /** One agent in the list: name, who it works for, its status and what it can use. The status reads once, in the
   * badge; a status with more to say ("acts as Maya until then") adds it to the line under the name. */
  const WorksForRow = ({ agent, view, selected = false, onSelect, onOpen, action }) => {
    const status = view.status;
    const summary = status.rowNote ? `${view.worksFor.sentence} · ${status.rowNote}` : view.worksFor.sentence;
    const uses = view.canUse.chips.length ? view.canUse.chips.join(", ") : view.canUse.line?.replace(/\.$/, "");
    return h(AgentCard, { name: agent.name ?? view.label, picture: agent.picture, compact: true, selected, unavailable: view.revoked,
      badge: h(Chip, { label: view.worksFor.chip, glyph: view.worksFor.kind === "team" ? "people" : view.worksFor.kind === "staff" ? "lock" : "user" }),
      summary, detail: [uses, view.by].filter(Boolean).join(" · "),
      action: action ?? h(StatusBadge, { tone: status.tone }, status.label),
      onSelect, onOpen });
  };

  /** The agents, each with Works for + status. `bindings` are what list_agent_bindings returned. */
  const AgentsWorksForList = ({ bindings, selectedKey = null, onSelect, onRestore }) => {
    const staff = !!source.viewer?.staff;
    const rows = bindings.map((binding) => ({ binding, view: bindingView(binding, context()), agent: agentOf(binding.agentKey) }));
    const live = rows.filter((r) => !r.view.revoked);
    const revoked = rows.filter((r) => r.view.revoked);
    const row = (r) => h(WorksForRow, { key: r.binding.agentKey, agent: r.agent, view: r.view, selected: r.binding.agentKey === selectedKey,
      onSelect: () => onSelect?.(r.binding.agentKey), onOpen: () => onSelect?.(r.binding.agentKey),
      action: r.view.revoked && staff && onRestore ? h(Button, { size: "sm", variant: "outline", onClick: () => onRestore(r.binding) }, "Restore") : undefined });
    if (!rows.length) return h(EmptyState, { glyph: "robot", title: "No agents yet", description: "New agent sets one up and says who it works for." });
    return h(Stack, { gap: 4 },
      h(AgentGrid, { label: "Agents", rows: true }, ...live.map(row)),
      revoked.length ? h(Stack, { gap: 2 }, h(SectionTitle, { title: "Revoked", subtitle: "Refused from their next request. They never fall back to anyone's access." }),
        h(AgentGrid, { label: "Revoked agents", rows: true }, ...revoked.map(row))) : null);
  };

  /** The agent's Works for card, on its profile: who it works for, its status, what it can use, personal accounts,
   * and the one action the viewer may take (Accept, Revoke, or staff's Restore). */
  const AgentWorksForCard = ({ binding, onChanged }) => {
    const [current, setCurrent] = React.useState(binding);
    React.useEffect(() => setCurrent(binding), [binding]);
    const [busy, setBusy] = React.useState(null);
    const [error, setError] = React.useState(null);
    const view = bindingView(current, context());
    const you = isYou(current.principal?.email);
    const staff = !!source.viewer?.staff;
    const admin = !!source.viewer?.admin;
    // Every action shows the record Platform Control returns; a 409 (it changed underneath the viewer) reads it again.
    const act = async (name, run, fallback) => {
      setBusy(name); setError(null);
      try { const result = await run(); const changed = result?.binding ?? fallback(); setCurrent(changed); onChanged?.(changed); }
      catch (failure) {
        setError(String(failure?.message ?? failure));
        if (bindingChanged(failure)) { const fresh = await refetch(current.agentKey); if (fresh) { setCurrent(fresh); onChanged?.(fresh); } }
      } finally { setBusy(null); }
    };
    const canStop = !view.revoked && (staff || admin || isYou(current.builtBy) || you);
    const accept = view.status.id === "waiting" && you ? h(Button, { key: "accept", variant: "prominent", size: "sm", loading: busy === "accept", disabled: !!busy && busy !== "accept",
      onClick: () => act("accept", () => source.client.accept(current), () => ({ ...current, acceptedAt: new Date().toISOString() })) }, "Accept") : null;
    const stop = canStop ? h(Button, { key: "stop", variant: "outline", size: "sm", loading: busy === "stop", disabled: !!busy && busy !== "stop",
      onClick: () => act("stop", () => source.client.revoke(current.agentKey), () => ({ ...current, revokedAt: new Date().toISOString(), inEffect: false })) }, "Stop this agent") : null;
    const restore = view.revoked && staff ? h(Button, { key: "restore", variant: "outline", size: "sm", loading: busy === "restore",
      onClick: () => act("restore", () => source.client.restore(current.agentKey), () => ({ ...current, revokedAt: null })) }, "Restore") : null;
    const consequence = view.revoked ? (staff ? "Stopped. Restoring lets it answer again from its next request." : "Stopped. Black 4 staff can restore it.")
      : accept ? "Accept the assistant. It can use the company tools shown here when the new permissions are enabled. Stopping refuses it from its next request; Black 4 staff can restore it."
      : "It's refused from its next request. Black 4 staff can restore it.";
    const footer = canStop || view.revoked ? h(DecisionBar, { status: error ? Alert(error) : Caption(consequence) }, accept, stop, restore) : null;
    const title = view.worksFor.kind === "staff" ? "Black 4 staff" : view.worksFor.kind === "team" ? `The team${view.worksFor.places[0] ? ` at ${view.worksFor.places[0]}` : ""}`
      : `${you ? "You" : view.worksFor.person?.name ?? view.worksFor.chip}${view.worksFor.places[0] ? ` at ${view.worksFor.places[0]}` : ""}`;
    return h(Stack, { gap: 4 },
      h(InfoCard, { glyph: view.worksFor.kind === "team" ? "people" : view.worksFor.kind === "staff" ? "lock" : "user", tone: view.revoked ? undefined : view.worksFor.kind === "team" ? "green" : view.worksFor.kind === "staff" ? "blue" : "purple",
        eyebrow: "Works for", title, badge: h(StatusBadge, { tone: view.status.tone }, view.status.label), lead: view.status.detail ?? undefined },
        view.status.more ? Caption(view.status.more) : null,
        view.canUse.chips.length ? h(ChipRow, null, ...view.canUse.chips.map((label) => h(Chip, { key: label, label }))) : Caption(view.canUse.line),
        view.builtBy ? Caption(view.builtBy) : null),
      // Personal accounts only matter once the agent is accepted: nothing to manage while it waits.
      view.personal && view.status.id !== "waiting" ? h(QuietLine, { glyph: "lock" }, view.personal.line, " · ",
        view.personal.you && source.openProfile ? h(Button, { variant: "link", size: "text", onClick: () => source.openProfile(source.viewer?.email) }, `${view.personal.manage} →`) : view.personal.manage) : null,
      error && !footer ? Alert(error) : null,
      footer);
  };

  /** The agents page a business sees: the list, New agent, and the open agent's profile beside it. */
  const AgentsWorksForPage = ({ label, newAgent, initialSelected = null, initialBuilder = null, onOpenConversation }) => {
    const [bindings, setBindings] = React.useState(null);
    const [error, setError] = React.useState(null);
    const [selected, setSelected] = React.useState(initialSelected);
    const [building, setBuilding] = React.useState(initialBuilder);
    const [tick, setTick] = React.useState(0);
    const staff = !!source.viewer?.staff;
    React.useEffect(() => {
      let live = true;
      (staff ? source.client.listAll() : source.client.list({ businessId: businesses()[0]?.id })).then((rows) => { if (live) setBindings(rows); }, (failure) => { if (live) setError(String(failure?.message ?? failure)); });
      return () => { live = false; };
    }, [tick]);
    const refresh = () => setTick((n) => n + 1);
    const open = (bindings ?? []).find((b) => b.agentKey === selected) ?? null;
    const side = open ? (() => {
      const agent = agentOf(open.agentKey);
      return h(AgentPanel, { name: agent.name, picture: agent.picture, onClose: () => setSelected(null) },
        h(AgentProfile, { name: agent.name, picture: agent.picture, under: bindingView(open, context()).worksFor.sentence },
          h(AgentWorksForCard, { key: open.agentKey, binding: open, onChanged: refresh })));
    })() : null;
    // The builder takes the whole page (a filled Page, its bar and footer pinned) and returns to the list when done.
    if (building) return h(Page, { label, fill: true },
      h(AgentBuilder, { agent: building, onClose: () => { setBuilding(null); refresh(); }, onDone: () => refresh() }));
    return h(AgentBrowse, { label, side,
      action: newAgent ? h(Button, { size: "sm", variant: "prominent", onClick: () => setBuilding(newAgent()) }, "New agent") : undefined },
      error ? Alert(error) : bindings === null ? Status("Loading agents…")
        : h(AgentsWorksForList, { bindings, selectedKey: selected, onSelect: (key) => setSelected((cur) => (cur === key ? null : key)),
          onRestore: async (b) => { try { await source.client.restore(b.agentKey); refresh(); } catch (failure) { setError(String(failure?.message ?? failure)); } } }));
  };

  return { AgentBuilder, AgentRequestCard, AgentWorksForCard, AgentsWorksForList, AgentsWorksForPage, WorksForRow };
}

export { agentBuilderScreens };
