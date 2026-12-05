// ---- Fleet Command Center: UI screens --------------------------------------
// Drawn strictly with the Buzz UI kit (kit/buzz-ui.js). Zero homemade CSS or
// raw HTML controls. Consumes the FleetSnapshot contract (src/fleet/model.js).

function fleetFormatAge(ts, now = Date.now()) {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return "—";
  const diff = Math.max(0, Math.round((now - ts) / 1000));
  if (diff < 15) return "now";
  if (diff < 60) return `${diff}s`;
  const mins = Math.round(diff / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h`;
  return `${Math.round(hrs / 24)}d`;
}

function fleetHealthLabel(health) {
  if (health === "down") return "Down";
  if (health === "warning") return "Warning";
  if (health === "ok") return "Healthy";
  return "Unknown";
}

function fleetHealthTone(health) {
  if (health === "down") return "down";
  if (health === "warning") return "warning";
  if (health === "ok") return "ok";
  return "unknown";
}

function fleetStateLabel(state) {
  if (state === "working") return "Working";
  if (state === "idle") return "Idle";
  if (state === "stopped") return "Stopped";
  if (state === "error") return "Error";
  return "Unknown";
}

function fleetStateTone(state) {
  if (state === "working") return "working";
  if (state === "error") return "down";
  if (state === "stopped") return "stopped";
  if (state === "idle") return "ok";
  return "unknown";
}

function fleetRunsLabel(runs) {
  if (runs === "this-mac") return "This Mac";
  if (runs === "hosted") return "Hosted";
  if (runs === "machine") return "Machine";
  if (runs === "cloud") return "Cloud";
  if (runs === "someone-else") return "Someone else";
  return "Unknown";
}

function fleetSourceTone(state) {
  if (state === "live") return "ok";
  if (state === "partial") return "warning";
  if (state === "error") return "down";
  return "unknown";
}

function fleetCommunityTone(comm) {
  if (!comm) return "unknown";
  if ((comm.counts?.unhealthy ?? 0) > 0) return "down";
  if (comm.session === "offline") return "warning";
  if (comm.session === "not-open") return "unknown";
  if ((comm.counts?.working ?? 0) > 0) return "working";
  if ((comm.counts?.agents ?? 0) > 0 && comm.counts?.unknown === comm.counts?.agents) return "unknown";
  return "ok";
}

function fleetSeverityRank(agent) {
  if (agent.health === "down") return 60;
  if (agent.health === "warning") return 50;
  if (agent.state === "error") return 45;
  if (agent.state === "working") return 40;
  if (agent.health === "unknown") return 30;
  if (agent.state === "idle") return 20;
  if (agent.state === "stopped") return 10;
  return 0;
}

function fleetShortKey(pubkey) {
  const s = String(pubkey ?? "");
  return s.length > 12 ? `${s.slice(0, 8)}…${s.slice(-4)}` : s || "—";
}

function fleetMatchesQuery(text, query) {
  if (!query) return true;
  return String(text ?? "").toLowerCase().includes(query);
}

/** Command Center screens over a fleet snapshot store. */
function fleetScreens(React, store, bridge) {
  const h = React.createElement;
  const Fragment = React.Fragment;
  const ui = buzzUi(React);
  const {
    Page, PanelHeader, PanelBody, Subview, Toolbar, SearchField, Pill, Button, IconButton,
    Group, Row, Stack, Actions, CountBadge, ChipRow, Avatar, Notice, Failure,
    EmptyState, Skeleton, Disclosure, Lines, Line, Strong, Caption, Value, Alert,
    StatusDot, StatusBadge, Kbd, ActivityStrip, AttentionLane, DataTable, CommandPalette, CommandWorkspace, RailRow,
  } = ui;

  function useFleetStore() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    return store.snapshot();
  }

  function CommandCenterPage() {
    const data = useFleetStore();
    const snap = data.snapshot;
    const now = snap?.at ?? Date.now();

    // Filters, sorting, grouping, selection, community rail & palette state
    const [selectedCommunity, setSelectedCommunity] = React.useState(null);
    const [communityQuery, setCommunityQuery] = React.useState("");
    const [communitySort, setCommunitySort] = React.useState("attention");
    const [pinnedCommunities, setPinnedCommunities] = React.useState(() => new Set());

    const [query, setQuery] = React.useState("");
    const [kpiFilter, setKpiFilter] = React.useState(null);
    const [healthFilter, setHealthFilter] = React.useState("all");
    const [stateFilter, setStateFilter] = React.useState("all");
    const [runsFilter, setRunsFilter] = React.useState("all");
    const [groupBy, setGroupBy] = React.useState("none");
    const [sort, setSort] = React.useState({ key: "severity", dir: "desc" });

    const [selectedPubkey, setSelectedPubkey] = React.useState(null);
    const [laneCollapsed, setLaneCollapsed] = React.useState(false);
    const [sourcesOpen, setSourcesOpen] = React.useState(false);
    const [paletteOpen, setPaletteOpen] = React.useState(false);
    const [paletteQuery, setPaletteQuery] = React.useState("");
    const [copiedKey, setCopiedKey] = React.useState(null);

    const searchRef = React.useRef(null);
    const focusedRef = React.useRef(false);

    const communitiesById = React.useMemo(() => {
      const map = new Map();
      for (const c of snap?.communities ?? []) map.set(c.id, c);
      return map;
    }, [snap]);

    const agentsByKey = React.useMemo(() => {
      const map = new Map();
      for (const a of snap?.agents ?? []) map.set(a.pubkey, a);
      return map;
    }, [snap]);

    const selectedAgent = selectedPubkey ? agentsByKey.get(selectedPubkey) ?? null : null;

    const jumpTo = (target) => {
      if (!target || !bridge?.openTarget) return;
      bridge.openTarget(target);
    };

    const agentJumpTarget = (agent) => {
      if (!agent) return null;
      if (agent.current?.communityId) {
        return {
          communityId: agent.current.communityId,
          channelId: agent.current.channelId,
          threadId: agent.current.threadId,
        };
      }
      const firstComm = agent.communities?.[0]?.id;
      return firstComm ? { communityId: firstComm } : null;
    };

    // Scoped keyboard shortcuts (never steal from inputs)
    React.useEffect(() => {
      if (typeof document === "undefined") return undefined;
      const isEditable = (target) => {
        if (!target) return false;
        const tag = target.tagName;
        return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
      };
      const onKeyDown = (event) => {
        if (!focusedRef.current && !paletteOpen) return;
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
          event.preventDefault();
          setPaletteOpen((v) => !v);
          return;
        }
        if (paletteOpen || isEditable(event.target)) return;
        if (event.key === "/") {
          event.preventDefault();
          searchRef.current?.focus?.();
        } else if (event.key === "Escape") {
          if (selectedPubkey) setSelectedPubkey(null);
        } else if (event.key === "o" && selectedAgent) {
          const t = agentJumpTarget(selectedAgent);
          if (t) { event.preventDefault(); jumpTo(t); }
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return () => document.removeEventListener("keydown", onKeyDown);
    }, [paletteOpen, selectedPubkey, selectedAgent]);

    const togglePin = (communityId) => {
      setPinnedCommunities((prev) => {
        const next = new Set(prev);
        if (next.has(communityId)) next.delete(communityId);
        else next.add(communityId);
        return next;
      });
    };

    // Fleet KPI counts (Unknown is NEVER folded into Healthy)
    const allAgents = snap?.agents ?? [];
    const kpiCounts = React.useMemo(() => {
      let attention = 0, working = 0, ok = 0, stopped = 0, unknown = 0, down = 0;
      for (const a of allAgents) {
        if (a.health === "down") { attention += 1; down += 1; }
        else if (a.health === "warning") attention += 1;
        if (a.state === "working") working += 1;
        if (a.health === "unknown") unknown += 1;
        else if (a.state === "stopped") stopped += 1;
        else if (a.health === "ok") ok += 1;
      }
      return { total: allAgents.length, attention, down, working, ok, stopped, unknown };
    }, [allAgents]);

    const kpiSegments = [
      { id: "attention", label: "Needs you", count: kpiCounts.attention, tone: kpiCounts.down > 0 ? "down" : "warning", hint: "Down or warning agents" },
      { id: "working", label: "Working", count: kpiCounts.working, tone: "working", hint: "Currently executing a turn" },
      { id: "ok", label: "Healthy", count: kpiCounts.ok, tone: "ok", hint: "Verified healthy and idle/working" },
      { id: "stopped", label: "Stopped", count: kpiCounts.stopped, tone: "stopped", hint: "Confirmed stopped" },
      { id: "unknown", label: "Unknown", count: kpiCounts.unknown, tone: "unknown", hint: "Unopened community, unreachable host, or stale telemetry (never counted as healthy)" },
    ];

    // Sparkline: active/total across top 14 communities by activity
    const sparkline = React.useMemo(() => {
      return [...(snap?.communities ?? [])]
        .sort((a, b) => (b.counts?.working ?? 0) - (a.counts?.working ?? 0) || (b.counts?.agents ?? 0) - (a.counts?.agents ?? 0))
        .slice(0, 14)
        .map((c) => ({
          id: c.id,
          label: c.name,
          value: (c.counts?.working ?? 0) || (c.counts?.agents ?? 0),
          tone: fleetCommunityTone(c),
        }));
    }, [snap]);

    // Community rail ordering & filtering
    const visibleCommunities = React.useMemo(() => {
      const q = communityQuery.trim().toLowerCase();
      const list = (snap?.communities ?? []).filter((c) => !q || fleetMatchesQuery(c.name, q) || fleetMatchesQuery(c.business?.name, q));
      const cmp = (a, b) => {
        if (communitySort === "name") return a.name.localeCompare(b.name);
        if (communitySort === "active") return (b.counts?.working ?? 0) - (a.counts?.working ?? 0) || (b.counts?.agents ?? 0) - (a.counts?.agents ?? 0) || a.name.localeCompare(b.name);
        return (b.counts?.unhealthy ?? 0) - (a.counts?.unhealthy ?? 0)
          || (b.counts?.working ?? 0) - (a.counts?.working ?? 0)
          || (b.counts?.unknown ?? 0) - (a.counts?.unknown ?? 0)
          || a.name.localeCompare(b.name);
      };
      const pinned = list.filter((c) => pinnedCommunities.has(c.id)).sort(cmp);
      const rest = list.filter((c) => !pinnedCommunities.has(c.id)).sort(cmp);
      return { pinned, rest };
    }, [snap, communityQuery, communitySort, pinnedCommunities]);

    // Agent filtering & sorting
    const filteredAgents = React.useMemo(() => {
      const q = query.trim().toLowerCase();
      return allAgents.filter((a) => {
        if (selectedCommunity && !(a.communities ?? []).some((c) => c.id === selectedCommunity)) return false;
        if (kpiFilter === "attention" && a.health !== "down" && a.health !== "warning") return false;
        if (kpiFilter === "working" && a.state !== "working") return false;
        if (kpiFilter === "ok" && (a.health !== "ok" || a.state === "stopped")) return false;
        if (kpiFilter === "stopped" && a.state !== "stopped") return false;
        if (kpiFilter === "unknown" && a.health !== "unknown") return false;
        if (healthFilter === "attention" && a.health !== "down" && a.health !== "warning") return false;
        if (healthFilter !== "all" && healthFilter !== "attention" && a.health !== healthFilter) return false;
        if (stateFilter !== "all" && a.state !== stateFilter) return false;
        if (runsFilter !== "all" && a.runs !== runsFilter) return false;
        if (q) {
          const commNames = (a.communities ?? []).map((c) => communitiesById.get(c.id)?.name ?? c.id).join(" ");
          const hay = [a.name, a.pubkey, a.owner?.name, a.owner?.email, a.host?.label, a.runs, a.harness, a.model, a.current?.summary, commNames, ...(a.reasons ?? [])].join(" ");
          if (!fleetMatchesQuery(hay, q)) return false;
        }
        return true;
      });
    }, [allAgents, selectedCommunity, kpiFilter, healthFilter, stateFilter, runsFilter, query, communitiesById]);

    const sortedAgents = React.useMemo(() => {
      const dir = sort.dir === "asc" ? 1 : -1;
      const list = [...filteredAgents];
      list.sort((a, b) => {
        let diff = 0;
        if (sort.key === "name") diff = a.name.localeCompare(b.name);
        else if (sort.key === "health") diff = fleetSeverityRank(a) - fleetSeverityRank(b);
        else if (sort.key === "state") diff = fleetStateLabel(a.state).localeCompare(fleetStateLabel(b.state));
        else if (sort.key === "runs") diff = (a.host?.label ?? fleetRunsLabel(a.runs)).localeCompare(b.host?.label ?? fleetRunsLabel(b.runs));
        else if (sort.key === "communities") diff = (a.communities?.length ?? 0) - (b.communities?.length ?? 0);
        else if (sort.key === "lastSeen") diff = (a.lastSeen?.at ?? 0) - (b.lastSeen?.at ?? 0);
        else diff = fleetSeverityRank(a) - fleetSeverityRank(b);
        if (diff !== 0) return diff * dir;
        return ((b.lastSeen?.at ?? 0) - (a.lastSeen?.at ?? 0)) || a.name.localeCompare(b.name);
      });
      return list;
    }, [filteredAgents, sort]);

    const handleSort = (key) => {
      setSort((prev) => prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "name" || key === "runs" || key === "state" ? "asc" : "desc" });
    };

    const hasFilters = Boolean(selectedCommunity || kpiFilter || healthFilter !== "all" || stateFilter !== "all" || runsFilter !== "all" || query.trim());
    const clearFilters = () => {
      setSelectedCommunity(null);
      setKpiFilter(null);
      setHealthFilter("all");
      setStateFilter("all");
      setRunsFilter("all");
      setQuery("");
    };

    // Table rows & optional grouping
    const toTableRow = (agent) => ({ id: agent.pubkey, agent });
    const tableGroups = React.useMemo(() => {
      if (groupBy === "none") return null;
      const buckets = new Map();
      const add = (id, label, tone, meta, agent) => {
        let entry = buckets.get(id);
        if (!entry) { entry = { id, label, tone, meta, rows: [] }; buckets.set(id, entry); }
        entry.rows.push(toTableRow(agent));
      };
      for (const agent of sortedAgents) {
        if (groupBy === "community") {
          const primaryId = selectedCommunity ?? agent.communities?.[0]?.id ?? "unassigned";
          const comm = communitiesById.get(primaryId);
          add(primaryId, comm?.name ?? "No community", fleetCommunityTone(comm), comm?.session ?? "", agent);
        } else if (groupBy === "owner") {
          const ownerKey = agent.owner?.pubkey ?? agent.owner?.email ?? agent.owner?.name ?? "unknown-owner";
          const ownerLabel = agent.owner?.name ?? agent.owner?.email ?? "Unknown owner";
          add(ownerKey, ownerLabel, agent.owner?.staff ? "working" : "ok", agent.owner?.staff ? "Staff" : "Customer", agent);
        } else if (groupBy === "host") {
          const hostKey = agent.host?.id ?? agent.runs ?? "unknown";
          const hostLabel = agent.host?.label ?? fleetRunsLabel(agent.runs);
          const hostTone = agent.host ? (agent.host.healthy === false ? "down" : agent.host.healthy === true ? "ok" : "unknown") : "unknown";
          add(hostKey, hostLabel, hostTone, agent.host?.kind ?? agent.runs, agent);
        }
      }
      return [...buckets.values()].map((g) => ({ ...g, count: g.rows.length }));
    }, [groupBy, sortedAgents, selectedCommunity, communitiesById]);

    const columns = [
      {
        key: "name", label: "Agent", sortable: true, width: "22%",
        render: ({ agent }) => h(ChipRow, null,
          h(Avatar, { name: agent.name, picture: agent.picture, size: "tiny", shape: "squircle" }),
          Lines(
            Strong(agent.name),
            Caption(`${agent.owner?.name ?? agent.owner?.email ?? "Unknown owner"}${agent.owner?.staff ? " · Staff" : ""}`))),
      },
      {
        key: "health", label: "Health", sortable: true, width: "16%",
        render: ({ agent }) => Lines(
          h(StatusBadge, { tone: fleetHealthTone(agent.health), title: agent.reasons?.join(" · ") || fleetHealthLabel(agent.health) }, fleetHealthLabel(agent.health)),
          agent.reasons?.[0] ? Caption(agent.reasons[0]) : null),
      },
      {
        key: "state", label: "Activity", sortable: true, width: "22%",
        render: ({ agent }) => Lines(
          h(StatusBadge, { tone: fleetStateTone(agent.state) }, fleetStateLabel(agent.state)),
          agent.current?.summary ? Caption(agent.current.summary) : null),
      },
      {
        key: "runs", label: "Runs on", sortable: true, width: "15%",
        render: ({ agent }) => Lines(
          Strong(agent.host?.label ?? fleetRunsLabel(agent.runs)),
          Caption(agent.host ? `${fleetRunsLabel(agent.runs)}${agent.host.healthy === false ? " · Unreachable" : ""}` : fleetRunsLabel(agent.runs))),
      },
      {
        key: "communities", label: "Communities", sortable: true, width: "13%",
        render: ({ agent }) => {
          const list = agent.communities ?? [];
          if (!list.length) return Caption("None");
          const first = communitiesById.get(list[0].id)?.name ?? list[0].id;
          return Lines(
            Strong(first),
            list.length > 1 ? Caption(`+${list.length - 1} more`) : null);
        },
      },
      {
        key: "lastSeen", label: "Last seen", sortable: true, numeric: true, width: "9%",
        render: ({ agent }) => Lines(
          Strong(agent.lastSeen ? fleetFormatAge(agent.lastSeen.at, now) : "—"),
          Caption(agent.lastSeen?.source ?? "no data")),
      },
      {
        key: "jump", label: "", align: "right", width: "2.5rem",
        render: ({ agent }) => {
          const target = agentJumpTarget(agent);
          return h(IconButton, {
            label: `Open ${agent.name} in Buzz`,
            glyph: "external",
            disabled: !target,
            onClick: (event) => { event.stopPropagation(); jumpTo(target); },
          });
        },
      },
    ];

    // Command palette groups
    const paletteGroups = React.useMemo(() => {
      const q = paletteQuery.trim().toLowerCase();
      const attentionItems = (snap?.attention ?? [])
        .filter((i) => !q || fleetMatchesQuery(`${i.title} ${i.detail}`, q))
        .slice(0, 6)
        .map((issue, idx) => ({
          id: `issue-${idx}-${issue.agentPubkey ?? issue.communityId ?? idx}`,
          kind: "issue",
          issue,
          title: issue.title,
          subtitle: issue.detail,
          meta: issue.severity === "down" ? "Down" : "Warning",
          tone: issue.severity === "down" ? "down" : "warning",
        }));
      const agentItems = allAgents
        .filter((a) => !q
          ? a.state === "working" || a.health === "down" || a.health === "warning"
          : fleetMatchesQuery(`${a.name} ${a.owner?.name ?? ""} ${a.host?.label ?? ""} ${a.pubkey}`, q))
        .slice(0, 10)
        .map((a) => ({
          id: `agent-${a.pubkey}`,
          kind: "agent",
          agent: a,
          title: a.name,
          subtitle: `${a.owner?.name ?? "Unknown owner"} · ${a.host?.label ?? fleetRunsLabel(a.runs)}`,
          meta: `${fleetHealthLabel(a.health)} · ${fleetStateLabel(a.state)}`,
          tone: a.health === "down" || a.health === "warning" ? fleetHealthTone(a.health) : fleetStateTone(a.state),
        }));
      const commItems = (snap?.communities ?? [])
        .filter((c) => !q || fleetMatchesQuery(`${c.name} ${c.business?.name ?? ""}`, q))
        .slice(0, 8)
        .map((c) => ({
          id: `comm-${c.id}`,
          kind: "community",
          community: c,
          title: c.name,
          subtitle: `${c.session} · ${c.counts?.agents ?? 0} agents`,
          meta: (c.counts?.unhealthy ?? 0) > 0 ? `${c.counts.unhealthy} unhealthy` : `${c.counts?.working ?? 0} working`,
          tone: fleetCommunityTone(c),
        }));
      return [
        ...(attentionItems.length ? [{ label: "Needs you", items: attentionItems }] : []),
        ...(agentItems.length ? [{ label: "Agents", items: agentItems }] : []),
        ...(commItems.length ? [{ label: "Communities", items: commItems }] : []),
      ];
    }, [snap, allAgents, paletteQuery]);

    const onPaletteSelect = (item) => {
      if (item.kind === "agent") setSelectedPubkey(item.agent.pubkey);
      else if (item.kind === "community") setSelectedCommunity(item.community.id);
      else if (item.kind === "issue") {
        if (item.issue.agentPubkey) setSelectedPubkey(item.issue.agentPubkey);
        else if (item.issue.communityId) setSelectedCommunity(item.issue.communityId);
      }
    };

    const onPaletteJump = (item) => {
      if (item.kind === "agent") jumpTo(agentJumpTarget(item.agent));
      else if (item.kind === "community") jumpTo({ communityId: item.community.id });
      else if (item.kind === "issue" && item.issue.jump) jumpTo(item.issue.jump);
      else onPaletteSelect(item);
    };

    // Source freshness pills
    const sources = snap?.sources ?? {};
    const sourceEntries = [
      { id: "buzz", label: "Buzz", ...(sources.buzz ?? { state: "unknown", at: null }) },
      { id: "platform", label: "Platform", ...(sources.platform ?? { state: "unknown", at: null }) },
      { id: "hosts", label: "Hosts", ...(sources.hosts ?? { state: "unknown", at: null }) },
    ];
    const degradedSources = sourceEntries.filter((s) => s.state !== "live");

    // Community rail row helper (uses RailRow so buttons never nest)
    const renderCommunityRow = (comm) => {
      const pinned = pinnedCommunities.has(comm.id);
      const selected = selectedCommunity === comm.id;
      const countText = comm.session === "not-open" && !comm.counts?.agents
        ? "—"
        : `${comm.counts?.working ?? 0}/${comm.counts?.agents ?? 0}`;
      return h(RailRow, {
        key: comm.id,
        selected,
        onClick: () => setSelectedCommunity(selected ? null : comm.id),
        leading: h(StatusDot, { tone: fleetCommunityTone(comm), size: 7 }),
        label: comm.name,
        subtitle: `${comm.session}${comm.counts?.unhealthy ? ` · ${comm.counts.unhealthy} issue` : ""}`,
        meta: countText,
        trailing: [
          h(IconButton, {
            key: "pin",
            label: pinned ? `Unpin ${comm.name}` : `Pin ${comm.name}`,
            glyph: "pin",
            onClick: (event) => { event.stopPropagation(); togglePin(comm.id); },
          }),
          h(IconButton, {
            key: "open",
            label: `Open ${comm.name}`,
            glyph: "external",
            onClick: (event) => { event.stopPropagation(); jumpTo({ communityId: comm.id }); },
          }),
        ],
      });
    };

    const railHeader = h(Stack, { gap: 2 },
      h(SearchField, { value: communityQuery, onChange: setCommunityQuery, label: "Filter communities", placeholder: "Filter communities…", width: "100%" }),
      h(Pill, {
        label: "Sort communities",
        value: communitySort,
        onChange: setCommunitySort,
        options: [
          { id: "attention", label: "Attention first" },
          { id: "active", label: "Most active" },
          { id: "name", label: "A–Z" },
        ],
      }));

    const rail = h(Stack, { gap: 2 },
      h(RailRow, {
        selected: selectedCommunity === null,
        onClick: () => setSelectedCommunity(null),
        label: `All communities (${snap?.communities?.length ?? 0})`,
        meta: kpiCounts.attention > 0
          ? h(CountBadge, { count: kpiCounts.attention, label: `${kpiCounts.attention} agents need attention` })
          : String(kpiCounts.total),
      }),
      visibleCommunities.pinned.length
        ? h(Fragment, null,
          Caption(`Pinned (${visibleCommunities.pinned.length})`),
          ...visibleCommunities.pinned.map(renderCommunityRow))
        : null,
      visibleCommunities.rest.length
        ? h(Fragment, null,
          visibleCommunities.pinned.length ? Caption("Communities") : null,
          ...visibleCommunities.rest.map(renderCommunityRow))
        : Caption("No matching communities"));

    // Agent detail drawer
    const drawer = selectedAgent ? h(Subview, {
      header: h(PanelHeader, {
        title: selectedAgent.name,
        actions: [
          h(IconButton, { key: "close", label: "Close agent drawer", glyph: "x", onClick: () => setSelectedPubkey(null) }),
        ],
      }),
    }, h(PanelBody, null,
      h(Stack, { gap: 4 },
        h(ChipRow, null,
          h(Avatar, { name: selectedAgent.name, picture: selectedAgent.picture, size: "compact", shape: "squircle" }),
          Lines(
            Strong(selectedAgent.name),
            Caption(`${selectedAgent.owner?.name ?? selectedAgent.owner?.email ?? "Unknown owner"}${selectedAgent.owner?.staff ? " · Staff" : ""}`),
            Caption([selectedAgent.harness, selectedAgent.model].filter(Boolean).join(" · ") || "Unknown runtime"))),
        h(Actions, null,
          selectedAgent.current?.communityId
            ? h(Button, {
              key: "jump-current", variant: "prominent", size: "sm",
              onClick: () => jumpTo({
                communityId: selectedAgent.current.communityId,
                channelId: selectedAgent.current.channelId,
                threadId: selectedAgent.current.threadId,
              }),
            }, "Jump to active thread")
            : null,
          selectedAgent.communities?.[0]?.id
            ? h(Button, {
              key: "jump-comm", variant: selectedAgent.current ? "outline" : "prominent", size: "sm",
              onClick: () => jumpTo({ communityId: selectedAgent.communities[0].id }),
            }, "Open community")
            : null,
          h(Button, {
            key: "copy-key", variant: "ghost", size: "sm",
            onClick: () => {
              try { globalThis.navigator?.clipboard?.writeText?.(selectedAgent.pubkey); } catch {}
              setCopiedKey(selectedAgent.pubkey);
            },
          }, copiedKey === selectedAgent.pubkey ? "Copied pubkey" : fleetShortKey(selectedAgent.pubkey))),

        h(Group, { layout: "rows" },
          h(Row, { title: "Health", trailing: h(StatusBadge, { tone: fleetHealthTone(selectedAgent.health) }, fleetHealthLabel(selectedAgent.health)) }),
          h(Row, { title: "State", trailing: h(StatusBadge, { tone: fleetStateTone(selectedAgent.state) }, fleetStateLabel(selectedAgent.state)) }),
          h(Row, {
            title: "Last seen",
            description: selectedAgent.lastSeen ? `Source: ${selectedAgent.lastSeen.source}` : "No telemetry source reported",
            trailing: Value(selectedAgent.lastSeen ? fleetFormatAge(selectedAgent.lastSeen.at, now) : "Unknown"),
          })),

        selectedAgent.reasons?.length
          ? h(Notice, { title: selectedAgent.health === "down" ? "Why this agent is down" : "Attention reasons" },
            ...selectedAgent.reasons.map((r, i) => Line(r, { key: i, danger: selectedAgent.health === "down" })))
          : null,

        selectedAgent.current
          ? h(Group, { layout: "rows" },
            h(Row, {
              title: "Current work",
              description: selectedAgent.current.summary,
              trailing: Value(fleetFormatAge(selectedAgent.current.since, now)),
            }),
            h(Row, {
              title: "Where",
              description: `${communitiesById.get(selectedAgent.current.communityId)?.name ?? selectedAgent.current.communityId} · ${selectedAgent.current.channelId}`,
              trailing: h(Button, {
                size: "sm", variant: "outline",
                onClick: () => jumpTo({
                  communityId: selectedAgent.current.communityId,
                  channelId: selectedAgent.current.channelId,
                  threadId: selectedAgent.current.threadId,
                }),
              }, "Open"),
            }))
          : null,

        h(Group, { layout: "rows" },
          h(Row, { title: "Runs on", trailing: Value(fleetRunsLabel(selectedAgent.runs)) }),
          selectedAgent.host ? h(Row, {
            title: "Host",
            description: `${selectedAgent.host.kind}${selectedAgent.host.checkedAt ? ` · checked ${fleetFormatAge(selectedAgent.host.checkedAt, now)} ago` : ""}`,
            trailing: h(StatusBadge, {
              tone: selectedAgent.host.healthy === true ? "ok" : selectedAgent.host.healthy === false ? "down" : "unknown",
            }, selectedAgent.host.label),
          }) : null,
          selectedAgent.black4 ? h(Row, {
            title: "Black 4 access",
            description: selectedAgent.black4.ownerEmail ? `${selectedAgent.black4.ownerEmail}${selectedAgent.black4.seats?.length ? ` · ${selectedAgent.black4.seats.length} business seats` : ""}` : undefined,
            trailing: selectedAgent.black4.blocked
              ? Alert("Blocked")
              : Value(selectedAgent.black4.lastCalledAt ? `Called ${fleetFormatAge(selectedAgent.black4.lastCalledAt, now)} ago` : "Linked"),
          }) : null),

        h(Disclosure, { title: `Communities (${selectedAgent.communities?.length ?? 0})`, defaultOpen: true },
          h(Group, { layout: "rows" },
            ...(selectedAgent.communities ?? []).map((cRef) => {
              const comm = communitiesById.get(cRef.id);
              return h(Row, {
                key: cRef.id,
                title: comm?.name ?? cRef.id,
                description: `${comm?.session ?? "unknown"}${cRef.channels ? ` · ${cRef.channels} channels` : ""}`,
                trailing: h(Button, { size: "sm", variant: "outline", onClick: () => jumpTo({ communityId: cRef.id }) }, "Open"),
              });
            })))))) : null;

    // Header actions
    const headerActions = [
      h(Button, {
        key: "palette", size: "sm", variant: "outline",
        onClick: () => setPaletteOpen(true),
      }, h(ChipRow, null, "Jump", h(Kbd, null, "⌘K"))),
      h(Button, {
        key: "sources", size: "sm", variant: degradedSources.length ? "subtle" : "ghost",
        onClick: () => setSourcesOpen((v) => !v),
      }, h(ChipRow, null,
        h(StatusDot, { tone: degradedSources.length ? "warning" : "ok", size: 7 }),
        `${sourceEntries.length - degradedSources.length}/${sourceEntries.length} sources live`)),
      h(IconButton, {
        key: "refresh", label: "Refresh fleet", glyph: "refresh", large: true,
        disabled: data.loading,
        onClick: () => store.refresh?.(),
      }),
    ];

    // Table toolbar
    const mainHeader = h(Toolbar, {
      trailing: [
        h(Fragment, { key: "count" }, Caption(`Showing ${sortedAgents.length} of ${allAgents.length}`)),
        hasFilters ? h(Button, { key: "clear", size: "sm", variant: "ghost", onClick: clearFilters }, "Clear") : null,
      ].filter(Boolean),
    },
      h(SearchField, { key: "q", value: query, onChange: setQuery, inputRef: searchRef, label: "Search agents", placeholder: "Search agent, owner, host, channel…  /", width: "16rem" }),
      h(Pill, {
        key: "group", label: "Group by", value: groupBy, onChange: setGroupBy,
        options: [
          { id: "none", label: "Group: None" },
          { id: "community", label: "Group: Community" },
          { id: "owner", label: "Group: Owner" },
          { id: "host", label: "Group: Host" },
        ],
      }),
      h(Pill, {
        key: "health", label: "Health filter", value: healthFilter, onChange: setHealthFilter,
        options: [
          { id: "all", label: "Health: All" },
          { id: "attention", label: "Needs attention" },
          { id: "down", label: "Down" },
          { id: "warning", label: "Warning" },
          { id: "ok", label: "Healthy" },
          { id: "unknown", label: "Unknown" },
        ],
      }),
      h(Pill, {
        key: "state", label: "State filter", value: stateFilter, onChange: setStateFilter,
        options: [
          { id: "all", label: "State: All" },
          { id: "working", label: "Working" },
          { id: "idle", label: "Idle" },
          { id: "stopped", label: "Stopped" },
          { id: "error", label: "Error" },
          { id: "unknown", label: "Unknown" },
        ],
      }),
      h(Pill, {
        key: "runs", label: "Runs filter", value: runsFilter, onChange: setRunsFilter,
        options: [
          { id: "all", label: "Runs: All" },
          { id: "this-mac", label: "This Mac" },
          { id: "hosted", label: "Hosted" },
          { id: "machine", label: "Machine" },
          { id: "cloud", label: "Cloud" },
          { id: "someone-else", label: "Someone else" },
          { id: "unknown", label: "Unknown" },
        ],
      }));

    // Body content
    let content;
    if (data.error && !snap) {
      content = h(PanelBody, null, h(Failure, { message: String(data.error?.message ?? data.error), retry: () => store.refresh?.() }));
    } else if (!snap) {
      content = h(PanelBody, null, h(Skeleton, { layout: "list" }));
    } else {
      const strip = h(Fragment, null,
        h(ActivityStrip, {
          label: "Fleet status matrix",
          segments: kpiSegments,
          activeId: kpiFilter,
          onSelect: setKpiFilter,
          sparkline,
          trailing: Caption(`Updated ${fleetFormatAge(snap.at, now)}`),
        }),
        sourcesOpen ? h(Notice, { title: "Telemetry sources" },
          ...sourceEntries.map((s) => h(ChipRow, { key: s.id },
            h(StatusBadge, { tone: fleetSourceTone(s.state) }, `${s.label}: ${s.state}`),
            Caption(`${s.at ? fleetFormatAge(s.at, now) : "never"}${s.note ? ` · ${s.note}` : ""}`)))) : null);

      const lane = h(AttentionLane, {
        title: "Needs you",
        items: snap.attention ?? [],
        collapsed: laneCollapsed,
        onToggle: () => setLaneCollapsed((v) => !v),
        onSelect: (issue) => {
          if (issue.agentPubkey) setSelectedPubkey(issue.agentPubkey);
          else if (issue.communityId) setSelectedCommunity(issue.communityId);
        },
        onJump: (issue) => jumpTo(issue.jump),
      });

      const table = h(DataTable, {
        label: "Fleet agents",
        columns,
        rows: tableGroups ? [] : sortedAgents.map(toTableRow),
        groups: tableGroups,
        sort,
        onSort: handleSort,
        selectedId: selectedPubkey,
        onSelect: (row) => setSelectedPubkey(row.id),
        onActivate: (row) => setSelectedPubkey(row.id),
        empty: h(EmptyState, {
          glyph: "robot",
          title: allAgents.length ? "No agents match these filters" : "No agents discovered yet",
          description: allAgents.length ? "Try clearing a filter or searching across all communities." : "Open a community or connect an agent host to see fleet activity.",
          action: hasFilters ? h(Button, { variant: "outline", size: "sm", onClick: clearFilters }, "Clear filters") : null,
          frame: "none",
        }),
      });

      content = h(CommandWorkspace, {
        label: "Command Center",
        strip,
        lane,
        rail,
        railHeader,
        main: table,
        mainHeader,
        drawer,
      });
    }

    return h(Page, {
      label: "Command Center",
      fill: true,
      header: h(PanelHeader, { title: "Command Center", glyph: "radar", actions: headerActions }),
      onFocus: () => { focusedRef.current = true; },
      onBlur: (event) => { if (!event?.currentTarget?.contains?.(event.relatedTarget)) focusedRef.current = false; },
    },
      content,
      h(CommandPalette, {
        open: paletteOpen,
        onClose: () => { setPaletteOpen(false); setPaletteQuery(""); },
        query: paletteQuery,
        onQueryChange: setPaletteQuery,
        groups: paletteGroups,
        onSelect: onPaletteSelect,
        onJump: onPaletteJump,
      }));
  }

  return { CommandCenterPage };
}
