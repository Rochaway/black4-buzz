// ---- Fleet Command Center: UI screens --------------------------------------
// Drawn strictly with the Buzz UI kit (kit/buzz-ui.js). Zero homemade CSS or
// raw HTML controls. Consumes the per-community deployment FleetSnapshot model
// (Agent.deployments[], Agent.working[], Issue.evidence[], Edit & Deploy).

function fleetEpoch(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function fleetFormatAge(ts, now = Date.now()) {
  const ms = fleetEpoch(ts);
  const ref = fleetEpoch(now) ?? Date.now();
  if (ms == null) return "—";
  const diff = Math.max(0, Math.round((ref - ms) / 1000));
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
  if (state === "stuck") return "Stuck";
  if (state === "idle") return "Idle";
  if (state === "stopped") return "Stopped";
  if (state === "error") return "Error";
  return "Unknown";
}

function fleetStateTone(state) {
  if (state === "working") return "working";
  if (state === "stuck") return "warning";
  if (state === "error") return "down";
  if (state === "stopped") return "stopped";
  if (state === "idle") return "ok";
  return "unknown";
}

function fleetRunsLabel(runs) {
  if (runs === "this-mac") return "This Mac";
  if (runs === "hosted") return "Hosted";
  if (runs === "machine") return "Agent machine";
  if (runs === "cloud") return "Black 4 Cloud";
  if (runs === "mixed") return "Mixed";
  if (runs === "someone-else") return "Someone's computer";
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

function fleetDeploymentTone(dep) {
  if (!dep) return "unknown";
  if (dep.health === "down") return "down";
  if (dep.health === "warning") return "warning";
  if (dep.state === "working") return "working";
  if (dep.health === "unknown") return "unknown";
  if (dep.state === "stopped") return "stopped";
  return "ok";
}

function fleetDeploymentsOf(agent) {
  if (!agent) return [];
  if (Array.isArray(agent.deployments) && agent.deployments.length) return agent.deployments;
  return (agent.communities ?? []).map((c) => ({
    communityId: c.id,
    runs: agent.runs ?? "unknown",
    host: agent.host,
    state: agent.state ?? "unknown",
    health: agent.health ?? "unknown",
    reasons: agent.reasons ?? [],
    lastSeen: agent.lastSeen ?? null,
    current: agent.current?.communityId === c.id ? agent.current : undefined,
    channels: c.channels,
  }));
}

function fleetWorkingOf(agent) {
  if (!agent) return [];
  if (Array.isArray(agent.working) && agent.working.length) return agent.working;
  const fromDeps = fleetDeploymentsOf(agent).filter((d) => d.current).map((d) => d.current);
  if (fromDeps.length) return fromDeps;
  return agent.current ? [agent.current] : [];
}

function fleetEvidenceOf(dep, agent) {
  const list = [];
  if (Array.isArray(dep?.evidence) && dep.evidence.length) list.push(...dep.evidence);
  else if (Array.isArray(dep?.reasons) && dep.reasons.length) list.push(...dep.reasons.map((text) => ({ health: dep.health, source: "buzz", at: null, text })));
  if (!list.length && Array.isArray(agent?.issues) && agent.issues.length) list.push(...agent.issues);
  else if (!list.length && Array.isArray(agent?.reasons) && agent.reasons.length) list.push(...agent.reasons.map((text) => ({ health: agent.health, source: "buzz", at: null, text })));
  return list;
}

function fleetCapabilitiesOf(agent) {
  if (agent?.capabilities) return agent.capabilities;
  if (agent?.can) {
    const edit = agent.can.edit ?? {};
    const deploy = agent.can.deploy ?? {};
    const editAllowed = Boolean(edit.scope);
    const deployAllowed = Array.isArray(deploy.candidates);
    return {
      edit: {
        allowed: editAllowed,
        mode: editAllowed ? "buzz" : "none",
        scope: edit.scope,
        communities: edit.communities ?? [],
        reason: editAllowed ? undefined : (edit.reason ?? "This computer doesn't manage this agent."),
      },
      deploy: {
        allowed: deployAllowed,
        mode: deployAllowed ? "buzz-join" : "none",
        candidates: deploy.candidates ?? [],
        reason: deployAllowed ? undefined : (deploy.reason ?? "Only agents this computer runs can be added to another community from here."),
      },
    };
  }
  const local = agent?.runs === "this-mac";
  return {
    edit: {
      allowed: local,
      mode: local ? "buzz" : "none",
      reason: local ? undefined : "Only editable when managed on this device or via a reachable host.",
    },
    deploy: {
      allowed: local,
      mode: local ? "buzz-join" : "none",
      candidates: [],
      reason: local ? undefined : "Only local agents you own on this device can be deployed from here.",
    },
  };
}

function fleetDeploymentSummary(dep, commName) {
  const fullName = String(commName ?? dep?.communityId ?? "").trim() || String(dep?.communityId ?? "");
  if (dep?.health === "down" || dep?.health === "warning" || dep?.state === "stuck") return `Needs attention in ${fullName}`;
  if (dep?.state === "working") return `Working in ${fullName}`;
  if (dep?.state === "stopped") return `Stopped in ${fullName}`;
  if (dep?.health === "unknown") return `Unknown in ${fullName}`;
  return `Idle in ${fullName}`;
}

function fleetNormalizeIssue(issue, idx = 0) {
  if (!issue) return null;
  const evidence = Array.isArray(issue.evidence) ? issue.evidence : [];
  const whereEv = evidence.find((e) => e?.where?.channelId || e?.where?.threadId);
  const jump = issue.jump ?? (issue.communityId ? {
    communityId: issue.communityId,
    ...(whereEv?.where?.channelId ? { channelId: whereEv.where.channelId } : {}),
    ...(whereEv?.where?.threadId ? { threadId: whereEv.where.threadId } : {}),
  } : null);
  const actions = Array.isArray(issue.actions) ? issue.actions.map((act, aIdx) => {
    if (typeof act === "object" && act !== null) return act;
    if (act === "open-community") return { id: `open-${aIdx}`, kind: "open", label: jump?.channelId ? "Open affected conversation" : "Open in Buzz" };
    if (act === "edit") return { id: `edit-${aIdx}`, kind: "edit", label: "Edit agent" };
    if (act === "open-host") return { id: `host-${aIdx}`, kind: "refresh", label: "Retry host check" };
    return { id: `act-${aIdx}`, kind: "refresh", label: String(act) };
  }) : [];
  return {
    ...issue,
    id: issue.id ?? `${issue.hostId ?? issue.agentPubkey ?? issue.communityId ?? "issue"}-${issue.communityId ?? ""}-${idx}`,
    detail: issue.detail ?? evidence[0]?.text ?? "",
    evidence,
    jump,
    actions,
  };
}

function fleetSeverityRank(agent) {
  if (agent.health === "down") return 60;
  if (agent.health === "warning") return 50;
  if (agent.state === "stuck") return 46;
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
    Group, Row, Stack, Actions, CountBadge, ChipRow, Avatar, Notice, Failure, Input, TextField,
    EmptyState, Skeleton, Disclosure, Lines, Line, Strong, Caption, Value, Alert,
    StatusDot, StatusBadge, Kbd, ActivityStrip, AttentionLane, DataTable, CommandPalette, CommandWorkspace, RailRow,
  } = ui;

  function useFleetStore() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
    const raw = store.snapshot();
    if (!raw) return { snapshot: null, loading: true, error: null };
    if (typeof raw === "object" && "snapshot" in raw) return raw;
    return { snapshot: raw, loading: false, error: null };
  }

  function CommandCenterPage(props = {}) {
    const isCustomer = (props?.audience ?? bridge?.audience) === "customer";
    const data = useFleetStore();
    const snap = data.snapshot;
    const now = fleetEpoch(snap?.at) ?? Date.now();
    const attentionList = React.useMemo(
      () => (snap?.attention ?? []).map((item, idx) => fleetNormalizeIssue(item, idx)).filter(Boolean),
      [snap],
    );

    // Rail, filters, sorting, grouping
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

    // Drawer, active deployment, focused issue, Edit & Deploy flows
    const [selectedPubkey, setSelectedPubkey] = React.useState(null);
    const [selectedDeploymentId, setSelectedDeploymentId] = React.useState(null);
    const [focusedIssue, setFocusedIssue] = React.useState(null);
    const [drawerMode, setDrawerMode] = React.useState("overview"); // "overview" | "edit" | "deploy"
    const [editDraft, setEditDraft] = React.useState({ name: "", model: "", instructions: "" });
    const [editStatus, setEditStatus] = React.useState(null); // { saving?, saved?, error? }
    const [deployTargetId, setDeployTargetId] = React.useState(null);
    const [deployStatus, setDeployStatus] = React.useState(null); // { running?, receipt?, error?, retryingId? }

    const [laneCollapsed, setLaneCollapsed] = React.useState(false);
    const [sourcesOpen, setSourcesOpen] = React.useState(false);
    const [paletteOpen, setPaletteOpen] = React.useState(false);
    const [paletteQuery, setPaletteQuery] = React.useState("");
    const [copiedKey, setCopiedKey] = React.useState(null);
    const [scopeState, setScopeState] = React.useState(() => (isCustomer ? "community" : (props?.scope ?? bridge?.defaultScope ?? "all")));
    const [navError, setNavError] = React.useState(null);
    const activeScope = isCustomer ? "community" : (props?.scope ?? scopeState);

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
    const selectedDeployments = React.useMemo(() => fleetDeploymentsOf(selectedAgent), [selectedAgent]);
    const activeDeployment = React.useMemo(() => {
      if (!selectedDeployments.length) return null;
      if (selectedDeploymentId) {
        const exact = selectedDeployments.find((d) => d.communityId === selectedDeploymentId);
        if (exact) return exact;
      }
      return selectedDeployments.find((d) => d.health === "down" || d.health === "warning")
        ?? selectedDeployments.find((d) => d.state === "working")
        ?? selectedDeployments[0];
    }, [selectedDeployments, selectedDeploymentId]);

    const openAgentDrawer = (pubkey, { communityId = null, issue = null, mode = "overview" } = {}) => {
      setSelectedPubkey(pubkey);
      setSelectedDeploymentId(communityId);
      setFocusedIssue(issue);
      setDrawerMode(mode);
      setEditStatus(null);
      setDeployTargetId(null);
      setDeployStatus(null);
      if (mode === "edit") {
        const ag = agentsByKey.get(pubkey);
        if (ag) setEditDraft({ name: ag.name ?? "", model: ag.model ?? "", instructions: ag.instructions ?? "" });
      }
    };

    const startEditMode = (agent) => {
      if (!agent) return;
      setEditDraft({ name: agent.name ?? "", model: agent.model ?? "", instructions: agent.instructions ?? "" });
      setEditStatus(null);
      setDrawerMode("edit");
    };

    const startDeployMode = () => {
      setDeployTargetId(null);
      setDeployStatus(null);
      setDrawerMode("deploy");
    };

    const jumpTo = (target) => {
      if (!target || !bridge?.openTarget) return;
      setNavError(null);
      try {
        const res = bridge.openTarget(target);
        if (res && typeof res.then === "function") {
          void res.then((outcome) => {
            if (outcome === false || outcome?.ok === false) {
              setNavError(outcome?.error ?? "Buzz could not open that destination.");
            }
          }, (err) => {
            setNavError(String(err?.message ?? err ?? "Buzz could not open that destination."));
          });
        } else if (res === false) {
          setNavError("Buzz could not open that destination.");
        }
      } catch (err) {
        setNavError(String(err?.message ?? err ?? "Buzz could not open that destination."));
      }
    };

    const agentJumpTarget = (agent, preferredCommunityId = null) => {
      if (!agent) return null;
      const deps = fleetDeploymentsOf(agent);
      const dep = (preferredCommunityId ? deps.find((d) => d.communityId === preferredCommunityId) : null)
        ?? deps.find((d) => d.current)
        ?? deps[0];
      if (dep?.current?.communityId) {
        return { communityId: dep.current.communityId, channelId: dep.current.channelId, threadId: dep.current.threadId };
      }
      if (dep?.communityId) return { communityId: dep.communityId };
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
          if (drawerMode !== "overview") setDrawerMode("overview");
          else if (selectedPubkey) setSelectedPubkey(null);
        } else if (event.key === "o" && selectedAgent) {
          const t = agentJumpTarget(selectedAgent, activeDeployment?.communityId);
          if (t) { event.preventDefault(); jumpTo(t); }
        }
      };
      document.addEventListener("keydown", onKeyDown);
      return () => document.removeEventListener("keydown", onKeyDown);
    }, [paletteOpen, selectedPubkey, selectedAgent, activeDeployment, drawerMode]);

    const togglePin = (communityId) => {
      setPinnedCommunities((prev) => {
        const next = new Set(prev);
        if (next.has(communityId)) next.delete(communityId);
        else next.add(communityId);
        return next;
      });
    };

    const currentCommunity = React.useMemo(() => {
      const list = snap?.communities ?? [];
      const explicitId = typeof bridge?.currentCommunityId === "function" ? bridge.currentCommunityId() : bridge?.currentCommunityId;
      if (explicitId) {
        const match = list.find((c) => c.id === explicitId);
        if (match) return match;
      }
      return list.find((c) => c.selected)
        ?? (selectedCommunity ? list.find((c) => c.id === selectedCommunity) : null)
        ?? list[0]
        ?? null;
    }, [snap, selectedCommunity]);
    const currentCommunityId = currentCommunity?.id ?? (typeof bridge?.currentCommunityId === "function" ? bridge.currentCommunityId() : bridge?.currentCommunityId) ?? null;
    const currentCommunityName = currentCommunity?.name ?? bridge?.currentCommunityName ?? "this community";
    const effectiveCommunityId = activeScope === "community" ? currentCommunityId : selectedCommunity;

    const answerChannelTarget = (agent, communityId = null) => {
      if (!agent) return null;
      const deps = fleetDeploymentsOf(agent);
      const dep = (communityId ? deps.find((d) => d.communityId === communityId) : null) ?? deps[0];
      if (!dep) return agentJumpTarget(agent, communityId);
      const firstEntry = dep.answerChannels?.[0];
      const firstChannel = firstEntry?.id ?? dep.current?.channelId ?? null;
      const firstName = firstEntry?.name ? String(firstEntry.name).replace(/^#/, "") : null;
      if (firstChannel) {
        return {
          communityId: dep.communityId,
          channelId: firstChannel,
          ...(firstName ? { channelName: firstName } : {}),
        };
      }
      return { communityId: dep.communityId };
    };

    const askInChannel = (agent, target) => {
      if (!target) return;
      if (agent?.pubkey && target.channelId && typeof bridge?.askAgentInChannel === "function") {
        setNavError(null);
        try {
          const res = bridge.askAgentInChannel({ agent, target });
          if (res && typeof res.then === "function") {
            void res.then((outcome) => {
              if (outcome === false || outcome?.ok === false) {
                setNavError(outcome?.error ?? "Buzz could not open that conversation.");
              }
            }, (err) => {
              setNavError(String(err?.message ?? err ?? "Buzz could not open that conversation."));
            });
          } else if (res === false || res?.ok === false) {
            setNavError(res?.error ?? "Buzz could not open that conversation.");
          }
        } catch (err) {
          setNavError(String(err?.message ?? err ?? "Buzz could not open that conversation."));
        }
        return;
      }
      jumpTo(target);
    };

    // Fleet KPI counts (Unknown is NEVER folded into Healthy)
    const allAgents = snap?.agents ?? [];
    const scopedAgents = React.useMemo(() => {
      if (activeScope !== "community" || !currentCommunityId) return allAgents;
      return allAgents.filter((a) => fleetDeploymentsOf(a).some((d) => d.communityId === currentCommunityId));
    }, [allAgents, activeScope, currentCommunityId]);
    const scopedAttention = React.useMemo(() => {
      if (activeScope !== "community" || !currentCommunityId) return attentionList;
      return attentionList.filter((i) => !i.communityId || i.communityId === currentCommunityId);
    }, [attentionList, activeScope, currentCommunityId]);

    const kpiCounts = React.useMemo(() => {
      let attention = 0, working = 0, ok = 0, stopped = 0, unknown = 0, down = 0;
      for (const a of scopedAgents) {
        if (a.health === "down") { attention += 1; down += 1; }
        else if (a.health === "warning") attention += 1;
        if (a.state === "working") working += 1;
        if (a.health === "unknown") unknown += 1;
        else if (a.state === "stopped") stopped += 1;
        else if (a.health === "ok") ok += 1;
      }
      return { total: scopedAgents.length, attention, down, working, ok, stopped, unknown };
    }, [scopedAgents]);

    const kpiSegments = [
      { id: "attention", label: "Needs you", count: kpiCounts.attention, tone: kpiCounts.down > 0 ? "down" : "warning", hint: "Down or warning deployments" },
      { id: "working", label: "Working", count: kpiCounts.working, tone: "working", hint: "Currently executing a turn in one or more communities" },
      { id: "ok", label: "Healthy", count: kpiCounts.ok, tone: "ok", hint: "Verified healthy across deployments" },
      { id: "stopped", label: "Stopped", count: kpiCounts.stopped, tone: "stopped", hint: "Confirmed stopped" },
      { id: "unknown", label: "Unknown", count: kpiCounts.unknown, tone: "unknown", hint: "Unopened community, unreachable host, or stale telemetry (never counted as healthy)" },
    ];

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
      return scopedAgents.filter((a) => {
        const deps = fleetDeploymentsOf(a);
        if (effectiveCommunityId && !deps.some((d) => d.communityId === effectiveCommunityId)) return false;
        if (kpiFilter === "attention" && a.health !== "down" && a.health !== "warning") return false;
        if (kpiFilter === "working" && a.state !== "working") return false;
        if (kpiFilter === "ok" && (a.health !== "ok" || a.state === "stopped")) return false;
        if (kpiFilter === "stopped" && a.state !== "stopped") return false;
        if (kpiFilter === "unknown" && a.health !== "unknown") return false;
        if (healthFilter === "attention" && a.health !== "down" && a.health !== "warning") return false;
        if (healthFilter !== "all" && healthFilter !== "attention" && a.health !== healthFilter) return false;
        if (stateFilter !== "all" && a.state !== stateFilter) return false;
        if (runsFilter === "machines-cloud") {
          const isManaged = (r) => r === "machine" || r === "cloud";
          if (!deps.some((d) => isManaged(d.runs)) && !isManaged(a.runs)) return false;
        } else if (runsFilter !== "all" && !deps.some((d) => d.runs === runsFilter) && a.runs !== runsFilter) {
          return false;
        }
        if (q) {
          const commNames = deps.map((d) => communitiesById.get(d.communityId)?.name ?? d.communityId).join(" ");
          const depEvidence = deps.flatMap((d) => (d.evidence ?? []).map((e) => e.text).concat(d.reasons ?? [])).join(" ");
          const hostLabels = deps.map((d) => d.host?.label).filter(Boolean).join(" ");
          const issueText = (a.issues ?? []).map((e) => e.text).concat(a.reasons ?? []).join(" ");
          const workText = fleetWorkingOf(a).map((w) => w.summary).join(" ");
          const hay = [a.name, a.about, a.pubkey, a.owner?.name, a.owner?.email, a.host?.label, hostLabels, a.runs, a.harness, a.model, workText, commNames, depEvidence, issueText].join(" ");
          if (!fleetMatchesQuery(hay, q)) return false;
        }
        return true;
      });
    }, [scopedAgents, effectiveCommunityId, kpiFilter, healthFilter, stateFilter, runsFilter, query, communitiesById]);

    const sortedAgents = React.useMemo(() => {
      const dir = sort.dir === "asc" ? 1 : -1;
      const list = [...filteredAgents];
      list.sort((a, b) => {
        let diff = 0;
        const aHost = a.host?.label ?? fleetDeploymentsOf(a).find((d) => d.host)?.host?.label ?? fleetRunsLabel(a.runs);
        const bHost = b.host?.label ?? fleetDeploymentsOf(b).find((d) => d.host)?.host?.label ?? fleetRunsLabel(b.runs);
        if (sort.key === "name") diff = a.name.localeCompare(b.name);
        else if (sort.key === "health") diff = fleetSeverityRank(a) - fleetSeverityRank(b);
        else if (sort.key === "state") diff = fleetStateLabel(a.state).localeCompare(fleetStateLabel(b.state));
        else if (sort.key === "runs") diff = aHost.localeCompare(bHost);
        else if (sort.key === "communities") diff = fleetDeploymentsOf(a).length - fleetDeploymentsOf(b).length;
        else if (sort.key === "lastSeen") diff = (fleetEpoch(a.lastSeen?.at) ?? 0) - (fleetEpoch(b.lastSeen?.at) ?? 0);
        else diff = fleetSeverityRank(a) - fleetSeverityRank(b);
        if (diff !== 0) return diff * dir;
        return ((fleetEpoch(b.lastSeen?.at) ?? 0) - (fleetEpoch(a.lastSeen?.at) ?? 0)) || a.name.localeCompare(b.name);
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
        const deps = fleetDeploymentsOf(agent);
        if (groupBy === "community") {
          const primaryId = selectedCommunity ?? deps[0]?.communityId ?? "unassigned";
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
        key: "name", label: "Agent", sortable: true, width: "20%",
        render: ({ agent }) => h(ChipRow, null,
          h(Avatar, { name: agent.name, picture: agent.picture, size: "tiny", shape: "squircle" }),
          Lines(
            Strong(agent.name),
            Caption(`${agent.owner?.name ?? agent.owner?.email ?? "Unknown owner"}${agent.owner?.staff ? " · Staff" : ""}`))),
      },
      {
        key: "health", label: "Health", sortable: true, width: "15%",
        render: ({ agent }) => {
          const failingDep = fleetDeploymentsOf(agent).find((d) => d.health === "down" || d.health === "warning");
          const ev = fleetEvidenceOf(failingDep, agent);
          const reason = ev.find((e) => e.health === "down" || e.health === "warning")?.text ?? ev[0]?.text ?? null;
          return Lines(
            h(StatusBadge, { tone: fleetHealthTone(agent.health), title: reason || fleetHealthLabel(agent.health) }, fleetHealthLabel(agent.health)),
            reason ? Caption(reason) : null);
        },
      },
      {
        key: "state", label: "Activity", sortable: true, width: "20%",
        render: ({ agent }) => {
          const work = fleetWorkingOf(agent);
          const summary = work.length > 1
            ? `Active in ${work.length} communities`
            : work[0]?.summary ?? null;
          return Lines(
            h(StatusBadge, { tone: fleetStateTone(agent.state) }, fleetStateLabel(agent.state)),
            summary ? Caption(summary) : null);
        },
      },
      {
        key: "runs", label: "Runs on", sortable: true, width: "14%",
        render: ({ agent }) => {
          const primaryHost = agent.host ?? fleetDeploymentsOf(agent).find((d) => d.host)?.host ?? null;
          return Lines(
            Strong(primaryHost?.label ?? fleetRunsLabel(agent.runs)),
            Caption(primaryHost ? `${fleetRunsLabel(agent.runs)}${primaryHost.healthy === false ? " · Unreachable" : ""}` : fleetRunsLabel(agent.runs)));
        },
      },
      {
        key: "communities", label: "Deployments", sortable: true, width: "20%",
        render: ({ agent }) => {
          const deps = fleetDeploymentsOf(agent);
          if (!deps.length) return Caption("None");
          // Sort deployments so failing and live working deployments appear first on the one identity row
          const ordered = [...deps].sort((a, b) => {
            const rank = (d) => d.health === "down" ? 4 : d.health === "warning" ? 3 : d.state === "working" ? 2 : d.health === "unknown" ? 1 : 0;
            return rank(b) - rank(a);
          });
          const shown = ordered.slice(0, 2);
          return h(ChipRow, null,
            ...shown.map((dep) => {
              const name = communitiesById.get(dep.communityId)?.name ?? dep.communityId;
              const label = fleetDeploymentSummary(dep, name);
              return h(Button, {
                key: dep.communityId,
                size: "sm",
                variant: "ghost",
                title: `${name}: ${fleetHealthLabel(dep.health)} · ${fleetStateLabel(dep.state)}`,
                onClick: (event) => {
                  event?.stopPropagation?.();
                  openAgentDrawer(agent.pubkey, { communityId: dep.communityId });
                },
              }, h(StatusBadge, { tone: fleetDeploymentTone(dep) }, label));
            }),
            ordered.length > 2 ? Caption(`+${ordered.length - 2}`) : null);
        },
      },
      {
        key: "lastSeen", label: "Last seen", sortable: true, numeric: true, width: "8%",
        render: ({ agent }) => Lines(
          Strong(agent.lastSeen ? fleetFormatAge(agent.lastSeen.at, now) : "—"),
          Caption(agent.lastSeen?.source ?? "no data")),
      },
      {
        key: "jump", label: "", align: "right", width: "2.5rem",
        render: ({ agent }) => {
          const target = agentJumpTarget(agent, effectiveCommunityId);
          return h(IconButton, {
            label: `Open ${agent.name} in Buzz`,
            glyph: "external",
            disabled: !target,
            onClick: (event) => { event.stopPropagation(); jumpTo(target); },
          });
        },
      },
    ];

    const customerColumns = [
      {
        key: "name", label: "Agent", sortable: true, width: "24%",
        render: ({ agent }) => h(ChipRow, null,
          h(Avatar, { name: agent.name, picture: agent.picture, size: "tiny", shape: "squircle" }),
          Lines(
            Strong(agent.name),
            Caption(agent.owner?.name ?? agent.owner?.email ?? fleetRunsLabel(agent.runs)))),
      },
      {
        key: "job", label: "Job", sortable: false, width: "32%",
        render: ({ agent }) => {
          const dep = fleetDeploymentsOf(agent).find((d) => !currentCommunityId || d.communityId === currentCommunityId) ?? fleetDeploymentsOf(agent)[0] ?? null;
          const job = agent.about || dep?.status || `Available in ${currentCommunityName}`;
          const channelHint = dep?.answerChannels?.length
            ? dep.answerChannels.slice(0, 2).map((c) => c.name).join(", ")
            : null;
          return Lines(
            Line(job),
            channelHint ? Caption(`Answers in ${channelHint}`) : null);
        },
      },
      {
        key: "status", label: "Status", sortable: true, width: "20%",
        render: ({ agent }) => {
          const dep = fleetDeploymentsOf(agent).find((d) => !currentCommunityId || d.communityId === currentCommunityId) ?? fleetDeploymentsOf(agent)[0] ?? null;
          const tone = dep ? fleetDeploymentTone(dep) : fleetHealthTone(agent.health);
          const label = dep
            ? (dep.health === "down" || dep.health === "warning" ? fleetHealthLabel(dep.health) : fleetStateLabel(dep.state))
            : fleetStateLabel(agent.state);
          const detail = dep?.current?.summary ?? dep?.status ?? null;
          return Lines(
            h(StatusBadge, { tone }, label),
            detail ? Caption(detail) : null);
        },
      },
      {
        key: "open", label: "", align: "right", width: "24%",
        render: ({ agent }) => {
          const target = answerChannelTarget(agent, currentCommunityId);
          const label = target?.channelName ? `Ask in #${target.channelName}` : "Open a channel where it answers";
          return h(Button, {
            size: "sm",
            variant: "outline",
            disabled: !target,
            onClick: (event) => {
              event?.stopPropagation?.();
              askInChannel(agent, target);
            },
          }, label);
        },
      },
    ];

    // Command palette groups
    const paletteGroups = React.useMemo(() => {
      const q = paletteQuery.trim().toLowerCase();
      const attentionItems = attentionList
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
          : fleetMatchesQuery(`${a.name} ${a.owner?.name ?? ""} ${a.host?.label ?? ""} ${fleetDeploymentsOf(a).map((d) => d.host?.label).filter(Boolean).join(" ")} ${a.pubkey}`, q))
        .slice(0, 10)
        .map((a) => {
          const hostLabel = a.host?.label ?? fleetDeploymentsOf(a).find((d) => d.host)?.host?.label ?? fleetRunsLabel(a.runs);
          return {
            id: `agent-${a.pubkey}`,
            kind: "agent",
            agent: a,
            title: a.name,
            subtitle: `${a.owner?.name ?? "Unknown owner"} · ${hostLabel}`,
            meta: `${fleetHealthLabel(a.health)} · ${fleetStateLabel(a.state)}`,
            tone: a.health === "down" || a.health === "warning" ? fleetHealthTone(a.health) : fleetStateTone(a.state),
          };
        });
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
      if (item.kind === "agent") openAgentDrawer(item.agent.pubkey, { communityId: selectedCommunity });
      else if (item.kind === "community") setSelectedCommunity(item.community.id);
      else if (item.kind === "issue") {
        if (item.issue.agentPubkey) openAgentDrawer(item.issue.agentPubkey, { communityId: item.issue.communityId ?? null, issue: item.issue });
        else if (item.issue.communityId) setSelectedCommunity(item.issue.communityId);
      }
    };

    const onPaletteJump = (item) => {
      if (item.kind === "agent") jumpTo(agentJumpTarget(item.agent, selectedCommunity));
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

    // Community rail row helper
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

    // ---- Agent Detail Drawer (deployment-centric + Edit agent + Deploy to community…) ----
    let drawer = null;
    if (selectedAgent) {
      const caps = fleetCapabilitiesOf(selectedAgent);
      const depNames = selectedDeployments.map((d) => communitiesById.get(d.communityId)?.name ?? d.communityId);
      const activeComm = activeDeployment ? communitiesById.get(activeDeployment.communityId) : null;
      const activeCommName = activeComm?.name ?? activeDeployment?.communityId ?? "this community";
      const matchingIssue = (focusedIssue && focusedIssue.agentPubkey === selectedAgent.pubkey && (!activeDeployment || !focusedIssue.communityId || focusedIssue.communityId === activeDeployment.communityId))
        ? fleetNormalizeIssue(focusedIssue)
        : attentionList.find((i) => i.agentPubkey === selectedAgent.pubkey && (!activeDeployment || i.communityId === activeDeployment.communityId)) ?? null;

      // Save handler for Edit agent: requires a real editAgent handler and re-reads saved state before reporting success.
      const handleSaveEdit = async () => {
        if (typeof bridge?.editAgent !== "function") {
          setEditStatus({ error: "Direct editing is not wired for this runtime. Open agent settings in Buzz instead." });
          return;
        }
        setEditStatus({ saving: true });
        try {
          await bridge.editAgent(selectedAgent, editDraft, { destinations: depNames });
          await Promise.resolve(store.refresh?.({ remote: true }));
          setEditStatus({ saved: `Saved shared fields across ${depNames.length} ${depNames.length === 1 ? "community" : "communities"} (${depNames.join(", ")}).` });
        } catch (err) {
          setEditStatus({ error: String(err?.message ?? err) });
        }
      };

      // Deploy handler (resolved destination -> switch Buzz to B -> join -> confirm membership -> receipt)
      const deployedIds = new Set(selectedDeployments.map((d) => d.communityId));
      const candidateCommunities = (snap?.communities ?? []).filter((c) => !deployedIds.has(c.id));
      const unknownMembershipComms = candidateCommunities.filter((c) => c.membershipUnknown || c.session === "offline" || c.session === "not-open");
      const eligibleComms = candidateCommunities.filter((c) => !c.membershipUnknown && (c.session === "live" || c.session === "cached"));
      const chosenDeployComm = deployTargetId ? eligibleComms.find((c) => c.id === deployTargetId) ?? null : null;

      const handleRunDeploy = async (dest) => {
        if (!dest) return;
        if (typeof bridge?.deployAgent !== "function") {
          setDeployStatus({ error: "Deploy is not available in this Buzz host." });
          return;
        }
        setDeployStatus({ running: true });
        try {
          const receipt = await bridge.deployAgent({
            pubkey: selectedAgent.pubkey,
            agentName: selectedAgent.name,
            communityId: dest.id,
            communityName: dest.name,
          });
          setDeployStatus({
            receipt: {
              communityId: receipt?.communityId ?? dest.id,
              communityName: receipt?.communityName ?? dest.name,
              verified: receipt?.verified === true,
            },
          });
        } catch (err) {
          setDeployStatus({ error: String(err?.message ?? err) });
        }
      };

      const handleCheckMembership = async (receipt) => {
        if (!receipt) return;
        setDeployStatus({ receipt, checking: true });
        try {
          let verified = false;
          if (typeof bridge?.checkMembership === "function") {
            verified = Boolean(await bridge.checkMembership({ pubkey: selectedAgent.pubkey, communityId: receipt.communityId }));
          } else {
            await Promise.resolve(store.refresh?.({ remote: true }));
            const raw = store.snapshot?.();
            const latest = raw && typeof raw === "object" && "snapshot" in raw ? raw.snapshot : raw;
            const refreshed = (latest?.agents ?? []).find((a) => a.pubkey === selectedAgent.pubkey);
            verified = Boolean(refreshed && fleetDeploymentsOf(refreshed).some((d) => d.communityId === receipt.communityId));
          }
          setDeployStatus({ receipt: { ...receipt, verified }, checking: false });
        } catch (err) {
          setDeployStatus({ receipt, checking: false, error: `Could not confirm ${receipt.communityName} membership: ${String(err?.message ?? err)}` });
        }
      };

      const handleRetryMembership = async (comm) => {
        setDeployStatus({ retryingId: comm.id });
        try {
          if (typeof bridge?.retryCommunityMembership === "function") {
            await bridge.retryCommunityMembership(comm.id);
          } else {
            await store.refresh?.();
          }
          setDeployStatus(null);
        } catch (err) {
          setDeployStatus({ error: `Could not read ${comm.name} membership: ${String(err?.message ?? err)}` });
        }
      };

      // Drawer body by mode
      let drawerBody;
      if (drawerMode === "edit") {
        const scopeLabel = depNames.length > 1
          ? `Applies in all ${depNames.length} communities`
          : `Applies in ${depNames[0] ?? "1 community"}`;
        drawerBody = h(Stack, { gap: 4 },
          h(Notice, { title: scopeLabel },
            Line(`Editing Name, Instructions, Model, or Workspace updates this local agent in: ${depNames.join(", ")}.`),
            Line(`Picture, Memory, and Attention belong to each community separately (${activeCommName}).`)),
          h(Group, { layout: "rows" },
            h(Row, {
              title: "Name",
              description: scopeLabel,
              trailing: h(Input, {
                controlSize: "sm", width: "12rem", value: editDraft.name,
                onChange: (event) => setEditDraft((d) => ({ ...d, name: event.target.value })),
              }),
            }),
            h(Row, {
              title: "Model",
              description: scopeLabel,
              trailing: h(Input, {
                controlSize: "sm", width: "12rem", value: editDraft.model,
                onChange: (event) => setEditDraft((d) => ({ ...d, model: event.target.value })),
              }),
            }),
            selectedAgent.workspace ? h(Row, {
              title: "Workspace",
              description: scopeLabel,
              trailing: Value(selectedAgent.workspace),
            }) : null),
          h(TextField, {
            label: `Instructions (${scopeLabel})`,
            description: `Destinations: ${depNames.join(", ")}`,
            value: editDraft.instructions,
            rows: 4,
            onChange: (val) => setEditDraft((d) => ({ ...d, instructions: val })),
          }),
          h(Group, { layout: "rows" },
            h(Row, {
              title: `Per community (${activeCommName})`,
              description: "Picture, Memory, and Attention are stored per community.",
              trailing: activeDeployment ? h(Button, {
                size: "sm", variant: "outline",
                onClick: () => jumpTo({ communityId: activeDeployment.communityId }),
              }, `Open in ${activeCommName}`) : null,
            })),
          editStatus?.error ? Alert(editStatus.error) : null,
          editStatus?.saved ? h(Notice, { title: "Saved" }, Line(editStatus.saved)) : null,
          h(Actions, null,
            h(Button, { key: "save", variant: "prominent", size: "sm", loading: Boolean(editStatus?.saving), onClick: () => void handleSaveEdit() },
              depNames.length > 1 ? `Save to ${depNames.length} communities` : "Save changes"),
            h(Button, { key: "cancel", variant: "outline", size: "sm", onClick: () => setDrawerMode("overview") }, "Back")));
      } else if (drawerMode === "deploy") {
        drawerBody = h(Stack, { gap: 4 },
          deployStatus?.receipt
            ? h(Stack, { gap: 3 },
              deployStatus.receipt.verified
                ? h(Notice, { title: `Deployed to ${deployStatus.receipt.communityName}` },
                  Line(`${selectedAgent.name} is confirmed in ${deployStatus.receipt.communityName}.`),
                  Line("Your current fleet filters are preserved."))
                : h(Notice, { title: `Join sent — ${deployStatus.receipt.communityName} membership not confirmed yet` },
                  Line(`Could not confirm ${selectedAgent.name} in ${deployStatus.receipt.communityName} yet. Check membership before trying again.`)),
              deployStatus?.error ? Alert(deployStatus.error) : null,
              h(Actions, null,
                !deployStatus.receipt.verified ? h(Button, {
                  key: "check-membership", variant: "prominent", size: "sm",
                  loading: Boolean(deployStatus?.checking),
                  onClick: () => void handleCheckMembership(deployStatus.receipt),
                }, "Check membership") : null,
                h(Button, {
                  key: "open-dest", variant: deployStatus.receipt.verified ? "prominent" : "outline", size: "sm",
                  onClick: () => jumpTo({ communityId: deployStatus.receipt.communityId }),
                }, `Open in ${deployStatus.receipt.communityName}`),
                h(Button, {
                  key: "back-fleet", variant: "outline", size: "sm",
                  onClick: () => { setDrawerMode("overview"); setDeployStatus(null); },
                }, "Back to filtered fleet")))
            : h(Stack, { gap: 3 },
              h(Notice, { title: `Deploy ${selectedAgent.name}` },
                Line(`Choose a community to add ${selectedAgent.name} to.`)),
              eligibleComms.length
                ? h(Group, { layout: "rows" },
                  ...eligibleComms.map((comm) => h(Row, {
                    key: comm.id,
                    title: comm.name,
                    description: `${comm.session} · not a member yet`,
                    trailing: h(Button, {
                      size: "sm",
                      variant: deployTargetId === comm.id ? "prominent" : "outline",
                      onClick: () => setDeployTargetId(comm.id),
                    }, deployTargetId === comm.id ? "Selected" : "Choose"),
                  })))
                : h(EmptyState, { title: "No eligible communities available", description: "This agent is already in every reachable community.", frame: "none" }),
              chosenDeployComm
                ? h(Notice, { title: `Resolved destination: ${chosenDeployComm.name}` },
                  Line(`Origin: ${chosenDeployComm.id}`),
                  Line(`Buzz will switch to ${chosenDeployComm.name}, add ${selectedAgent.name}, and confirm membership.`),
                  h(Actions, null,
                    h(Button, {
                      key: "confirm-deploy", variant: "prominent", size: "sm",
                      loading: Boolean(deployStatus?.running),
                      onClick: () => void handleRunDeploy(chosenDeployComm),
                    }, `Deploy to ${chosenDeployComm.name}`),
                    h(Button, { key: "clear-dest", variant: "ghost", size: "sm", onClick: () => setDeployTargetId(null) }, "Cancel")))
                : null,
              unknownMembershipComms.length
                ? h(Stack, { gap: 2 },
                  Caption("Membership unknown (unreachable — cannot deploy until membership is verified)"),
                  h(Group, { layout: "rows" },
                    ...unknownMembershipComms.map((comm) => h(Row, {
                      key: comm.id,
                      title: comm.name,
                      description: `Membership unknown (${comm.session})`,
                      trailing: h(ChipRow, null,
                        h(StatusBadge, { tone: "unknown" }, "Membership unknown"),
                        h(Button, {
                          size: "sm", variant: "outline",
                          loading: deployStatus?.retryingId === comm.id,
                          onClick: () => void handleRetryMembership(comm),
                        }, "Retry")),
                    }))))
                : null,
              deployStatus?.error ? Alert(deployStatus.error) : null,
              h(Actions, null,
                h(Button, { key: "back", variant: "outline", size: "sm", onClick: () => setDrawerMode("overview") }, "Back"))));
      } else {
        // Overview mode: customer community view vs staff deployment-centric view
        const answerTarget = answerChannelTarget(selectedAgent, activeDeployment?.communityId ?? currentCommunityId);
        const answerChannels = activeDeployment?.answerChannels ?? [];
        const showEditAction = !isCustomer || caps.edit?.allowed;
        const showDeployAction = !isCustomer || caps.deploy?.allowed;
        drawerBody = h(Stack, { gap: 4 },
          h(ChipRow, null,
            h(Avatar, { name: selectedAgent.name, picture: selectedAgent.picture, size: "compact", shape: "squircle" }),
            Lines(
              Strong(selectedAgent.name),
              selectedAgent.about ? Line(selectedAgent.about) : null,
              Caption(`${selectedAgent.owner?.name ?? selectedAgent.owner?.email ?? "Unknown owner"}${selectedAgent.owner?.staff ? " · Staff" : ""}`),
              !isCustomer ? Caption([selectedAgent.harness, selectedAgent.model].filter(Boolean).join(" · ") || "Unknown runtime") : null)),

          // Actions: in customer mode, channel-first and no Edit/Deploy for agents the viewer doesn't own.
          h(Stack, { gap: 2 },
            h(Actions, null,
              isCustomer ? h(Button, {
                key: "open-answer-channel", size: "sm", variant: "prominent",
                disabled: !answerTarget,
                onClick: () => askInChannel(selectedAgent, answerTarget),
              }, answerTarget?.channelName ? `Ask in #${answerTarget.channelName}` : "Open a channel where it answers") : null,
              showEditAction ? h(Button, {
                key: "edit", size: "sm", variant: !isCustomer && caps.edit?.allowed ? "prominent" : "outline",
                disabled: !caps.edit?.allowed,
                title: caps.edit?.reason ?? "Edit agent settings",
                onClick: () => {
                  if (typeof bridge?.openBuzzAgents === "function" && typeof bridge?.editAgent !== "function") {
                    setNavError(null);
                    const targetComm = activeDeployment?.communityId ?? selectedCommunity ?? selectedDeployments[0]?.communityId;
                    void Promise.resolve(bridge.openBuzzAgents(selectedAgent.pubkey, targetComm)).catch((err) => {
                      setNavError(String(err?.message ?? err ?? "Buzz could not open agent settings."));
                    });
                  } else {
                    startEditMode(selectedAgent);
                  }
                },
              }, "Edit agent") : null,
              showDeployAction ? h(Button, {
                key: "deploy", size: "sm", variant: "outline",
                disabled: !caps.deploy?.allowed,
                title: caps.deploy?.reason ?? "Deploy this agent to another community",
                onClick: startDeployMode,
              }, "Deploy to community…") : null,
              !isCustomer ? h(Button, {
                key: "copy-key", variant: "ghost", size: "sm",
                onClick: () => {
                  try { globalThis.navigator?.clipboard?.writeText?.(selectedAgent.pubkey); } catch {}
                  setCopiedKey(selectedAgent.pubkey);
                },
              }, copiedKey === selectedAgent.pubkey ? "Copied pubkey" : fleetShortKey(selectedAgent.pubkey)) : null),
            !isCustomer && !caps.edit?.allowed && caps.edit?.reason ? Caption(`Edit unavailable: ${caps.edit.reason}`) : null,
            !isCustomer && !caps.deploy?.allowed && caps.deploy?.reason ? Caption(`Deploy unavailable: ${caps.deploy.reason}`) : null),

          // Channels where this agent answers (shown in customer mode or when available)
          isCustomer && answerChannels.length
            ? h(Group, { layout: "rows" },
              ...answerChannels.map((ch) => h(Row, {
                key: ch.id,
                title: ch.name,
                description: `Answers in ${currentCommunityName}`,
                trailing: h(Button, {
                  size: "sm", variant: "outline",
                  onClick: () => askInChannel(selectedAgent, {
                    communityId: activeDeployment?.communityId ?? currentCommunityId,
                    channelId: ch.id,
                    channelName: ch.name,
                  }),
                }, "Ask"),
              })))
            : null,

          // Per-community deployment switcher (staff only)
          !isCustomer && selectedDeployments.length
            ? h(Stack, { gap: 2 },
              Caption(`Deployments (${selectedDeployments.length})`),
              h(ChipRow, null,
                ...selectedDeployments.map((dep) => {
                  const cName = communitiesById.get(dep.communityId)?.name ?? dep.communityId;
                  const active = activeDeployment?.communityId === dep.communityId;
                  return h(Button, {
                    key: dep.communityId, size: "sm",
                    variant: active ? "subtle" : "outline",
                    onClick: () => { setSelectedDeploymentId(dep.communityId); setFocusedIssue(null); },
                  }, h(ChipRow, null,
                    h(StatusDot, { tone: fleetDeploymentTone(dep), size: 7 }),
                    cName));
                })))
            : null,

          // Issue evidence card when inspecting a failing deployment
          matchingIssue
            ? h(Notice, { title: matchingIssue.title },
              Line(matchingIssue.detail, { danger: matchingIssue.severity === "down" }),
              matchingIssue.owner ? Caption(`Owner: ${matchingIssue.owner.name ?? matchingIssue.owner.email ?? "Unknown"}`) : null,
              ...(matchingIssue.evidence ?? []).map((ev, idx) =>
                Line(`[${ev.source} · ${ev.at ? fleetFormatAge(ev.at, now) : "unknown"}] ${ev.text}`, { key: idx })),
              matchingIssue.actions?.length ? h(Actions, null,
                ...matchingIssue.actions.map((act) => h(Button, {
                  key: act.id, size: "sm",
                  variant: act.kind === "open" ? "prominent" : "outline",
                  disabled: act.kind === "edit" && !caps.edit?.allowed,
                  onClick: () => {
                    if (act.kind === "open") jumpTo(matchingIssue.jump ?? { communityId: activeDeployment?.communityId });
                    else if (act.kind === "edit") startEditMode(selectedAgent);
                    else if (act.kind === "deploy") startDeployMode();
                    else store.refresh?.();
                  },
                }, act.label))) : null)
            : null,

          // Active deployment card
          activeDeployment
            ? h(Group, { layout: "rows" },
              h(Row, {
                title: `Deployment · ${activeCommName}`,
                description: `${activeComm?.session ?? "unknown"}${activeDeployment.channels ? ` · ${activeDeployment.channels} channels` : ""}`,
                trailing: h(Button, { size: "sm", variant: "outline", onClick: () => jumpTo({ communityId: activeDeployment.communityId }) }, `Open in ${activeCommName}`),
              }),
              h(Row, { title: "Health", trailing: h(StatusBadge, { tone: fleetHealthTone(activeDeployment.health) }, fleetHealthLabel(activeDeployment.health)) }),
              h(Row, { title: "State", trailing: h(StatusBadge, { tone: fleetStateTone(activeDeployment.state) }, fleetStateLabel(activeDeployment.state)) }),
              h(Row, {
                title: "Last seen",
                description: activeDeployment.lastSeen ? `Source: ${activeDeployment.lastSeen.source}` : "No telemetry source reported",
                trailing: Value(activeDeployment.lastSeen ? fleetFormatAge(activeDeployment.lastSeen.at, now) : "Unknown"),
              }),
              h(Row, { title: "Runs on", trailing: Value(fleetRunsLabel(activeDeployment.runs)) }),
              activeDeployment.host ? h(Row, {
                title: "Host",
                description: `${activeDeployment.host.kind}${activeDeployment.host.checkedAt ? ` · checked ${fleetFormatAge(activeDeployment.host.checkedAt, now)} ago` : ""}`,
                trailing: h(StatusBadge, {
                  tone: activeDeployment.host.healthy === true ? "ok" : activeDeployment.host.healthy === false ? "down" : "unknown",
                }, activeDeployment.host.label),
              }) : null)
            : null,

          activeDeployment?.current
            ? h(Group, { layout: "rows" },
              h(Row, {
                title: "Current work",
                description: activeDeployment.current.summary,
                trailing: Value(fleetFormatAge(activeDeployment.current.since, now)),
              }),
              h(Row, {
                title: "Channel",
                description: `${activeCommName} · ${activeDeployment.current.channelId}`,
                trailing: h(Button, {
                  size: "sm", variant: "prominent",
                  onClick: () => jumpTo({
                    communityId: activeDeployment.current.communityId ?? activeDeployment.communityId,
                    channelId: activeDeployment.current.channelId,
                    threadId: activeDeployment.current.threadId,
                  }),
                }, "Jump to thread"),
              }))
            : null,

          selectedAgent.black4 ? h(Group, { layout: "rows" },
            h(Row, {
              title: "Black 4 access",
              description: selectedAgent.black4.ownerEmail ? `${selectedAgent.black4.ownerEmail}${selectedAgent.black4.seats?.length ? ` · ${selectedAgent.black4.seats.length} business seats` : ""}` : undefined,
              trailing: selectedAgent.black4.blocked
                ? Alert("Blocked")
                : Value(selectedAgent.black4.lastCalledAt ? `Called ${fleetFormatAge(selectedAgent.black4.lastCalledAt, now)} ago` : "Linked"),
            })) : null,

          !isCustomer ? h(Disclosure, { title: `All communities (${selectedDeployments.length})`, defaultOpen: false },
            h(Group, { layout: "rows" },
              ...selectedDeployments.map((dep) => {
                const comm = communitiesById.get(dep.communityId);
                return h(Row, {
                  key: dep.communityId,
                  title: comm?.name ?? dep.communityId,
                  description: `${fleetHealthLabel(dep.health)} · ${fleetStateLabel(dep.state)}`,
                  trailing: h(Button, { size: "sm", variant: "outline", onClick: () => jumpTo({ communityId: dep.communityId }) }, "Open"),
                });
              }))) : null);
      }

      drawer = h(Subview, {
        header: h(PanelHeader, {
          title: drawerMode === "edit" ? `Edit · ${selectedAgent.name}` : drawerMode === "deploy" ? `Deploy · ${selectedAgent.name}` : selectedAgent.name,
          actions: [
            h(IconButton, { key: "close", label: "Close agent drawer", glyph: "x", onClick: () => setSelectedPubkey(null) }),
          ],
        }),
      }, h(PanelBody, null, drawerBody));
    }

    // Page heading & scope switch
    const pageTitle = isCustomer ? `Agents in ${currentCommunityName}` : "Command Center";
    const pageSubtitle = !isCustomer && activeScope === "community" ? currentCommunityName : null;

    // Header actions
    const headerActions = isCustomer
      ? [
        typeof bridge?.openGuide === "function"
          ? h(Button, {
            key: "guide", size: "sm", variant: "subtle",
            onClick: () => bridge.openGuide(),
          }, "How Agents Work")
          : null,
        h(IconButton, {
          key: "refresh", label: "Refresh agents", glyph: "refresh", large: true,
          disabled: data.loading,
          onClick: () => store.refresh?.({ remote: true }),
        }),
      ].filter(Boolean)
      : [
        h(ChipRow, { key: "scope-switch" },
          h(Button, {
            key: "scope-community", size: "sm",
            variant: activeScope === "community" ? "subtle" : "ghost",
            onClick: () => setScopeState("community"),
          }, "This community"),
          h(Button, {
            key: "scope-all", size: "sm",
            variant: activeScope === "all" ? "subtle" : "ghost",
            onClick: () => setScopeState("all"),
          }, "All communities")),
        typeof bridge?.openNewHardwareAgent === "function"
          ? h(Button, {
            key: "new-hardware", size: "sm", variant: "outline",
            title: "Open Agents → New agent → Black 4 hardware to create one on a Black 4 machine",
            onClick: () => bridge.openNewHardwareAgent(),
          }, "Open Agents")
          : null,
        typeof bridge?.openGuide === "function"
          ? h(Button, {
            key: "guide", size: "sm", variant: "subtle",
            onClick: () => bridge.openGuide(),
          }, "How Agents Work")
          : null,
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
          onClick: () => store.refresh?.({ remote: true }),
        }),
      ].filter(Boolean);

    // Table toolbar
    const mainHeader = isCustomer
      ? h(Toolbar, {
        trailing: [
          h(Fragment, { key: "count" }, Caption(`${sortedAgents.length} ${sortedAgents.length === 1 ? "agent" : "agents"}`)),
          query.trim() ? h(Button, { key: "clear", size: "sm", variant: "ghost", onClick: () => setQuery("") }, "Clear") : null,
        ].filter(Boolean),
      },
      h(SearchField, { key: "q", value: query, onChange: setQuery, inputRef: searchRef, label: "Search agents", placeholder: `Search agents in ${currentCommunityName}…`, width: "18rem" }))
      : h(Toolbar, {
        trailing: [
          h(Fragment, { key: "count" }, Caption(`Showing ${sortedAgents.length} of ${scopedAgents.length}`)),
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
          { id: "stuck", label: "Stuck" },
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
          { id: "machines-cloud", label: "Black 4 machines & cloud" },
          { id: "this-mac", label: "This Mac" },
          { id: "hosted", label: "Hosted" },
          { id: "machine", label: "Agent machine" },
          { id: "cloud", label: "Black 4 Cloud" },
          { id: "someone-else", label: "Someone's computer" },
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
      const navBanner = navError
        ? h(Notice, { title: "Couldn't open destination" },
          Line(navError, { danger: true }),
          h(Actions, null, h(Button, { size: "sm", variant: "ghost", onClick: () => setNavError(null) }, "Dismiss")))
        : null;

      const strip = isCustomer
        ? navBanner
        : h(Fragment, null,
          h(ActivityStrip, {
            label: "Fleet status matrix",
            segments: kpiSegments,
            activeId: kpiFilter,
            onSelect: setKpiFilter,
            sparkline,
            trailing: Caption(`Updated ${fleetFormatAge(snap.at, now)}`),
          }),
          navBanner,
          sourcesOpen ? h(Notice, { title: "Telemetry sources" },
            ...sourceEntries.map((s) => h(ChipRow, { key: s.id },
              h(StatusBadge, { tone: fleetSourceTone(s.state) }, `${s.label}: ${s.state}`),
              Caption(`${s.at ? fleetFormatAge(s.at, now) : "never"}${s.note ? ` · ${s.note}` : ""}`)))) : null);

      const lane = isCustomer
        ? null
        : h(AttentionLane, {
          title: "Needs you",
          items: scopedAttention,
          collapsed: laneCollapsed,
          onToggle: () => setLaneCollapsed((v) => !v),
          onSelect: (issue) => {
            if (issue.agentPubkey) openAgentDrawer(issue.agentPubkey, { communityId: issue.communityId ?? null, issue });
            else if (issue.communityId) setSelectedCommunity(issue.communityId);
          },
          onJump: (issue) => jumpTo(issue.jump),
        });

      const table = h(DataTable, {
        label: isCustomer ? pageTitle : "Fleet agents",
        columns: isCustomer ? customerColumns : columns,
        rows: !isCustomer && tableGroups ? [] : sortedAgents.map(toTableRow),
        groups: isCustomer ? null : tableGroups,
        sort,
        onSort: handleSort,
        selectedId: selectedPubkey,
        onSelect: (row) => openAgentDrawer(row.id, { communityId: effectiveCommunityId }),
        onActivate: (row) => openAgentDrawer(row.id, { communityId: effectiveCommunityId }),
        empty: h(EmptyState, {
          glyph: "robot",
          title: scopedAgents.length ? "No agents match these filters" : isCustomer ? `No agents in ${currentCommunityName} yet` : "No agents discovered yet",
          description: scopedAgents.length
            ? "Try clearing a filter or search term."
            : isCustomer
              ? "When your team adds an agent to this community, it will appear here."
              : "Open a community or connect an agent host to see fleet activity.",
          action: hasFilters ? h(Button, { variant: "outline", size: "sm", onClick: clearFilters }, "Clear filters") : null,
          frame: "none",
        }),
      });

      content = h(CommandWorkspace, {
        label: pageTitle,
        strip,
        lane,
        rail: activeScope === "all" && !isCustomer ? rail : null,
        railHeader: activeScope === "all" && !isCustomer ? railHeader : null,
        main: table,
        mainHeader,
        drawer,
      });
    }

    return h(Page, {
      label: pageTitle,
      fill: true,
      header: h(PanelHeader, { title: pageTitle, subtitle: pageSubtitle, glyph: isCustomer ? "robot" : "radar", actions: headerActions }),
      onFocus: () => { focusedRef.current = true; },
      onBlur: (event) => { if (!event?.currentTarget?.contains?.(event.relatedTarget)) focusedRef.current = false; },
    },
      content,
      !isCustomer ? h(CommandPalette, {
        open: paletteOpen,
        onClose: () => { setPaletteOpen(false); setPaletteQuery(""); },
        query: paletteQuery,
        onQueryChange: setPaletteQuery,
        groups: paletteGroups,
        onSelect: onPaletteSelect,
        onJump: onPaletteJump,
      }) : null);
  }

  return { CommandCenterPage };
}

export { fleetScreens, fleetCapabilitiesOf, fleetDeploymentsOf, fleetFormatAge, fleetNormalizeIssue };
