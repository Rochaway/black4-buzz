// Read Buzz's own activity models from joined communities whose sessions Buzz
// already retains. This page neither selects a community nor opens a relay.
const COMMUNITY_ACTIVITY_PAGE = "community-activity";
const COMMUNITY_ACTIVITY_LIMIT = 75;

function activityChannelMember(channel, viewer) {
  if (channel.cached || channel.metadataCached || channel.metadataPending || channel.pending ||
      channel.archived || channel.huddle || channel.channelType === "solo" || channel.channelType === "system") return false;
  const membership = channel.viewerMembership;
  return membership ? membership.pubkey === viewer && membership.joined : channel.members?.includes(viewer);
}

function activityDestination(row) {
  return {
    version: 1,
    kind: "conversation",
    scope: row.scope,
    channelId: row.channelId,
    ...(row.messageId ? { messageId: row.messageId } : {}),
    ...(row.rootId && row.rootId !== row.messageId ? { threadRootId: row.rootId } : {}),
  };
}

/** Names, access, preview text and exact mention targets all come from Buzz. */
function communityActivityRows(community, snapshot) {
  const { viewer, origin, session } = snapshot;
  const scope = { viewer, communityOrigin: origin };
  const roster = session.channels.list();
  const inbox = session.unread.inbox();
  const channels = new Map(roster.channels
    .filter((channel) => activityChannelMember(channel, viewer))
    .map((channel) => [channel.id, channel]));
  const rows = [];
  const covered = new Map();

  for (const item of inbox.items) {
    const channel = channels.get(item.channelId);
    if (!channel || !item.messageId) continue;
    const add = (notice, mention, kind) => {
      rows.push({
        id: [origin, kind, notice.id].join("|"),
        scope, communityId: community.id, community: community.name,
        channelId: channel.id, channel: channel.name,
        title: mention ? "Mentioned you" : channel.channelType === "dm" ? "Direct message" : "Thread activity",
        mention, exactMention: kind === "mention",
        preview: notice.preview, at: notice.createdAt,
        unread: notice.unreadCount > 0,
        messageId: notice.previewMessageId || notice.messageId, rootId: notice.rootId,
      });
    };
    // An activity group can lead with a newer, unrelated reply. Use Buzz's
    // separate mention projection to navigate to the actual tag.
    if (item.mentioned) add(item.mention ?? item, true, "mention");
    if (!item.mentioned || (item.mention && item.mention.previewMessageId !== item.previewMessageId)) {
      add(item, false, "inbox");
    }
    covered.set(channel.id, Math.max(covered.get(channel.id) ?? 0, item.createdAt));
  }

  for (const channel of channels.values()) {
    if (channel.channelType === "dm" || !(channel.lastActivityAt > (covered.get(channel.id) ?? 0))) continue;
    rows.push({
      id: [origin, "channel", channel.id].join("|"),
      scope, communityId: community.id, community: community.name,
      channelId: channel.id, channel: channel.name,
      title: "Channel activity", preview: channel.preview, at: channel.lastActivityAt,
    });
  }
  return rows;
}

function readyActivitySession(snapshot, viewer) {
  return snapshot?.status === "ready" && snapshot.viewer === viewer && !!snapshot.origin && !snapshot.cached
    && !!snapshot.session?.channels?.list && !!snapshot.session?.unread?.inbox;
}

function observeCommunityActivity(reader, publish) {
  const subscriptions = new Map();
  let fleet = [];
  let closed = false;
  let queued = false;

  function report() {
    const rows = fleet.flatMap(({ community, snapshot }) => snapshot ? communityActivityRows(community, snapshot) : []);
    rows.sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
    publish({
      fleet: fleet.map(({ community, snapshot }) => {
        const roster = snapshot?.session.channels.list();
        const mentions = snapshot?.session.inboxFeed?.snapshot?.();
        return {
          ...community, connected: !!snapshot,
          limited: !!snapshot && (roster.status !== "ready" || roster.coverage === "partial"
            || roster.activityStatus !== "ready" || mentions?.status !== "ready" || !!mentions.incomplete?.length),
        };
      }),
      rows,
    });
  }

  function refresh() {
    if (closed) return;
    const inventory = reader.snapshot();
    fleet = (inventory.memberships ?? []).map((membership) => {
      const community = { id: membership.id, name: membership.localName || membership.publishedName || membership.name || membership.id };
      let snapshot;
      if (inventory.status === "ready" && inventory.viewer) {
        const candidate = reader.retained({ viewer: inventory.viewer, communityOrigin: community.id });
        if (readyActivitySession(candidate, inventory.viewer)) snapshot = candidate;
      }
      return { community, snapshot };
    });

    const current = new Set(fleet.flatMap(({ snapshot }) => snapshot ? [snapshot.session] : []));
    for (const [session, stop] of subscriptions) {
      if (current.has(session)) continue;
      subscriptions.delete(session);
      stop();
    }
    for (const session of current) {
      if (subscriptions.has(session)) continue;
      // Native inbox reads are bounded and idempotent. Wait for the native
      // roster before asking for mention history, as Buzz's Activity does.
      let requested = false;
      const rosterChanged = () => {
        if (!requested && session.channels.list().status === "ready") {
          requested = true;
          void session.inboxFeed?.ensure?.()?.catch?.(() => {});
        }
        queueRefresh();
      };
      const stops = [
        session.channels.subscribeList(rosterChanged),
        session.unread.subscribeInbox(queueRefresh),
        session.inboxFeed?.subscribe?.(queueRefresh),
        session.channels.demandActivity?.(),
      ];
      subscriptions.set(session, () => { for (const stop of stops) stop?.(); });
      session.channels.ensureList?.();
      rosterChanged();
    }
    report();
  }

  function queueRefresh() {
    if (queued || closed) return;
    queued = true;
    queueMicrotask(() => { queued = false; refresh(); });
  }

  // The inventory reports joins, leaves and identity changes. Retained
  // readiness can also change without an inventory event. This checks
  // local snapshots only, while the page is mounted.
  const off = reader.subscribe(refresh);
  const interval = setInterval(refresh, 5000);
  refresh();
  return () => {
    closed = true;
    clearInterval(interval);
    off();
    for (const stop of subscriptions.values()) stop();
    subscriptions.clear();
  };
}

function communityActivitySlot(ctx, { allowed, subscribe, reader, navigation }) {
  if (!reader?.retained || !navigation?.open || typeof ctx.plugin !== "function") return;
  let slot = null;
  const sync = () => {
    if (!allowed()) {
      const old = slot;
      slot = null;
      void old?.dispose();
      return;
    }
    if (!slot) slot = ctx.plugin({
      name: "black4-community-activity",
      inject: ["react", "pages"],
      apply: (child) => registerCommunityActivity(child, { allowed, reader, navigation }),
    });
  };
  ctx.effect(() => {
    const off = subscribe(sync);
    sync();
    return () => { off(); const old = slot; slot = null; void old?.dispose(); };
  });
}

function registerCommunityActivity(ctx, { allowed, reader, navigation }) {
  const React = ctx.react;
  const h = React.createElement;
  const ui = buzzUi(React);
  const dates = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  function ActivityPage() {
    const [data, setData] = React.useState(null);
    const [mode, setMode] = React.useState("all");
    const [community, setCommunity] = React.useState("");
    const [error, setError] = React.useState("");
    React.useEffect(() => {
      if (!allowed()) return;
      return observeCommunityActivity(reader, setData);
    }, []);
    async function open(row) {
      setError("");
      if (!allowed()) return;
      const snapshot = reader.retained(row.scope);
      const channel = snapshot?.session?.channels?.list?.().channels?.find((entry) => entry.id === row.channelId);
      if (!readyActivitySession(snapshot, row.scope.viewer) || !channel || !activityChannelMember(channel, row.scope.viewer)) {
        setError("This conversation is no longer available to you.");
        return;
      }
      try {
        const result = await navigation.open(activityDestination(row));
        if (result?.status !== "opened") setError("Buzz couldn’t open this conversation.");
      } catch {
        setError("Buzz couldn’t open this conversation.");
      }
    }

    if (!allowed()) return null;
    const fleet = data?.fleet ?? [];
    const selected = fleet.some((entry) => entry.id === community) ? community : "";
    const all = data?.rows.filter((row) => !selected || row.communityId === selected) ?? [];
    const mentions = all.filter((row) => row.exactMention);
    const rows = mode === "mentions" ? mentions : all;
    const visible = rows.slice(0, COMMUNITY_ACTIVITY_LIMIT);
    const offline = fleet.filter((entry) => !entry.connected);
    const limited = fleet.filter((entry) => entry.limited);
    const scopeLabel = selected ? fleet.find((entry) => entry.id === selected).name : "All communities";
    const empty = !fleet.length ? "Join a community in Buzz to see its activity here."
      : mode === "mentions" ? "No mentions in the activity Buzz has loaded." : "No activity in the conversations Buzz has loaded.";
    return h(ui.Page, { label: "Community activity", fill: true, header: h(ui.PanelHeader, { title: "Community activity" }) },
      h(ui.PanelBody, null,
        h(ui.Stack, null,
          h(ui.Actions, null,
            h(ui.Tabs, {
              label: "Activity", value: mode, onChange: setMode,
              items: [{ value: "all", label: "Activity" }, { value: "mentions", label: mentions.length ? "Mentions (" + mentions.length + ")" : "Mentions" }],
            }),
            h(ui.Pill, {
              label: "Community", value: selected, onChange: setCommunity,
              options: [{ id: "", label: "All communities" }, ...fleet.map((entry) => ({ id: entry.id, label: entry.name }))],
            }),
          ),
          offline.length ? ui.Note("Activity unavailable: " + offline.map((entry) => entry.name).join(", ")) : null,
          limited.length ? ui.Note("Activity may be incomplete: " + limited.map((entry) => entry.name).join(", ")) : null,
          error ? ui.ErrorLine(error) : null,
          !data ? ui.Status("Loading activity")
            : !visible.length ? h(ui.EmptyState, { title: "No activity to show", description: empty })
              : h(ui.ListGroup, { label: scopeLabel },
                visible.map((row) => h(ui.SelectRow, {
                  key: row.id, title: row.community + " · " + row.channel,
                  subtitle: row.title + (row.preview ? " · " + row.preview : ""),
                  meta: dates.format(row.at * 1000),
                  avatar: row.unread ? h(ui.Dot, { label: "Unread" }) : null,
                  onOpen: () => void open(row),
                }))),
          rows.length > visible.length ? ui.Note("Showing the latest " + visible.length + " items.") : null)));
  }

  ctx.pages.register({
    id: COMMUNITY_ACTIVITY_PAGE, title: "Community activity", primary: true, placement: "dock",
    layout: "workspace", component: ActivityPage,
  });
}

export { activityDestination, communityActivityRows, observeCommunityActivity, communityActivitySlot };
