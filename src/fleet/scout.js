// ---- Command Center: Scout Room (live evals, action plan & Recipe Lab) ------
// Pure data model, plain-English diagnostics and paired Recipe Lab comparator.
// Zero customer names or synthetic fleet snapshots: every live number comes
// directly from Black 4 MCP telemetry and Command Center's fleet snapshot.

const SCOUT_SLOW_SECONDS = 180;

const SCOUT_WORK_TYPES = Object.freeze([
  { id: "paid-ads", label: "Paid ads", words: ["google ads", "paid-media", "paid media", "meta ads", "ad spend", "roas", "pmax", "search term", "campaign"] },
  { id: "seo", label: "Search & SEO", words: ["organic search", "technical seo", "seo-", "seo ", "local presence", "local page", "search-content", "authority", "backlink", "keyword", "gbp"] },
  { id: "commerce", label: "Storefront & commerce", words: ["ecommerce", "shopify", "storefront", "catalog", "product ", "competitor", "merchandising", "pricing", "inventory", "acumatica", "order"] },
  { id: "crm", label: "CRM & sales ops", words: ["salesforce", "hubspot", "crm", "lead", "prospect", "account-contact", "pipeline", "revops", "enrichment"] },
  { id: "content", label: "Content & social", words: ["content creation", "copychief", "social", "newsletter", "blog", "editorial", "brand", "prismic"] },
]);

const SCOUT_CHEAT_SHEET = Object.freeze([
  {
    id: "quiet",
    title: "What does \"Stayed quiet\" mean?",
    body: "The job ran on schedule and chose not to make changes or open a Review. That is good when nothing is wrong, and risky when instructions are too vague to spot a real issue. Spot-check 1–2 quiet runs before trusting a streak.",
  },
  {
    id: "no-rankings",
    title: "Why aren't models ranked 1st, 2nd, 3rd on live jobs?",
    body: "Different models run completely different workloads — one might handle 15-second health checks while another audits complex ad accounts for 4 minutes. Ranking unmatched live jobs misleads. Use Recipe Lab to test two models or prompts on the exact same frozen case.",
  },
  {
    id: "speed",
    title: "What does \"Typical time\" measure?",
    body: "Total wall-clock time from job start to finish, including external tool calls and waiting. A slow job often points to a sluggish tool or instructions trying to do too much in one pass, not necessarily a slow model.",
  },
  {
    id: "cost",
    title: "Why does cost say \"Unreported\" on most runs?",
    body: "Black 4 logs paid tool fees, not LLM token bills yet. \"Unreported\" means the model cost was not captured — never assume an unreported run was free.",
  },
  {
    id: "recipe-lab",
    title: "How do I use Recipe Lab?",
    body: "Run Recipe A (baseline) and Recipe B (one change — like shorter instructions or a new model) against the exact same frozen test cases. Paste the experiment JSON in Recipe Lab to see which cases got better, which got worse, and whether either broke a safety rule.",
  },
]);

function fleetScoutText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function fleetScoutIsoMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value > 1e11 ? value : value * 1000;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function fleetScoutPercentile(values, pct) {
  const clean = values.filter((n) => typeof n === "number" && Number.isFinite(n)).sort((a, b) => a - b);
  if (!clean.length) return null;
  if (clean.length === 1) return Math.round(clean[0] * 10) / 10;
  const idx = (clean.length - 1) * (pct / 100);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return Math.round(clean[lo] * 10) / 10;
  return Math.round((clean[lo] + (clean[hi] - clean[lo]) * (idx - lo)) * 10) / 10;
}

function fleetScoutFormatDuration(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const rounded = Math.round(seconds);
  if (rounded < 60) return `${rounded}s`;
  const mins = Math.floor(rounded / 60);
  const rem = rounded % 60;
  if (mins < 60) return rem ? `${mins}m ${rem}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

function fleetScoutFormatUsd(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "—";
  return amount < 0.01 && amount > 0 ? `$${amount.toFixed(4)}` : `$${amount.toFixed(2)}`;
}

function fleetScoutModelOrg(model) {
  const m = fleetScoutText(model).toLowerCase();
  if (!m) return "Unknown";
  if (m.startsWith("claude")) return "Anthropic";
  if (m.startsWith("gemini")) return "Google";
  if (m.startsWith("gpt") || m.startsWith("o1") || m.startsWith("o3") || m.startsWith("o4")) return "OpenAI";
  if (m.startsWith("qwen")) return "Alibaba (Qwen)";
  if (m.startsWith("grok")) return "xAI";
  return "Other";
}

function fleetScoutClassifyWorkType(job) {
  const labels = (job?.labels ?? []).map((entry) => (typeof entry === "string" ? entry : entry?.name ?? "")).map((s) => s.toLowerCase());
  const skills = (job?.skills ?? []).map((s) => String(s ?? "").toLowerCase());
  const name = fleetScoutText(job?.name).toLowerCase();
  const haystack = [...labels, ...skills, name].join(" ");
  for (const kind of SCOUT_WORK_TYPES) {
    if (kind.words.some((word) => haystack.includes(word))) return { id: kind.id, label: kind.label };
  }
  return { id: "platform", label: "Platform & ops" };
}

function fleetScoutInstructionBucket(chars) {
  if (!Number.isFinite(chars)) return { id: "unknown", label: "Instruction size unavailable", order: 5 };
  if (chars <= 0) return { id: "none", label: "No instructions", order: 0 };
  if (chars < 1000) return { id: "short", label: "Short (<1k chars)", order: 1 };
  if (chars < 3000) return { id: "medium", label: "Medium (1k–3k chars)", order: 2 };
  if (chars < 6000) return { id: "detailed", label: "Detailed (3k–6k chars)", order: 3 };
  return { id: "long", label: "Long (6k+ chars)", order: 4 };
}

function fleetScoutJobDiagnosis(job) {
  const failed = job.week.failed;
  const runs = job.week.runs;
  const reviews = job.week.reviews;
  const lastState = job.lastRun.state;
  const dur = job.lastRun.durationSec;

  if (failed > 0 || lastState === "failed") {
    return {
      status: "needs-fix",
      tone: "down",
      label: "Needs fix",
      summary: failed > 0
        ? `Failed ${failed} of ${runs || failed} run${(runs || failed) === 1 ? "" : "s"} this week.`
        : "Latest run failed.",
      nextStep: "Open the agent or run logs to check for broken logins, tool errors, or bad parameters.",
    };
  }
  if (job.lastRun.outcome === "no_action") {
    return {
      status: "quiet-last-run",
      tone: "warning",
      label: "Stayed quiet",
      summary: "The latest recorded outcome for this customer was no action.",
      nextStep: "Spot-check 1 recent run to verify nothing was missed — or tighten the instructions if it is being too shy.",
    };
  }
  if (typeof dur === "number" && dur >= SCOUT_SLOW_SECONDS) {
    return {
      status: "slow",
      tone: "warning",
      label: "Slow run",
      summary: `Last run took ${fleetScoutFormatDuration(dur)} end-to-end (including tools and waiting).`,
      nextStep: "Check whether an external tool is slow or if splitting this job into smaller steps speeds it up.",
    };
  }
  if (lastState && !job.lastRun.model) {
    return {
      status: "missing-model",
      tone: "unknown",
      label: "Model missing",
      summary: "The latest run has no recorded model.",
      nextStep: "Make sure the runner passes agent and model when finishing runs so results can be tracked.",
    };
  }
  if (runs > 0 || lastState) {
    return {
      status: "healthy",
      tone: "ok",
      label: reviews > 0 ? "Spoke up" : "Healthy",
      summary: reviews > 0
        ? `Ran ${runs} time${runs === 1 ? "" : "s"} this week and opened ${reviews} review${reviews === 1 ? "" : "s"}.`
        : `Ran ${runs || 1} time${(runs || 1) === 1 ? "" : "s"} with no failures.`,
      nextStep: reviews > 0
        ? "Check Reviews to see if people approved on the first try or requested changes."
        : "Running cleanly. Keep an eye on quiet streaks over the week.",
    };
  }
  return {
    status: "idle",
    tone: "unknown",
    label: job.status === "paused" ? "Paused" : "No runs yet",
    summary: job.status === "paused" ? "This job is paused." : "No runs recorded this week.",
    nextStep: job.status === "paused" ? "Resume it if this work is still needed." : "Confirm its schedule and required skills are turned on.",
  };
}

/** Build a normalized, live Scout Room snapshot from Black 4 list_standing_work + Command Center agents. */
function fleetScoutBuildSnapshot({ standingWork = null, agents = [], communities = [], businesses = [], businessId = "all", now = Date.now() } = {}) {
  const rawBusinesses = Array.isArray(standingWork?.businesses) ? standingWork.businesses : [];
  const businessMap = new Map();
  for (const b of [...businesses, ...rawBusinesses]) {
    const id = fleetScoutText(b?.id ?? b?.businessId);
    if (!id) continue;
    businessMap.set(id, fleetScoutText(b?.name) || id);
  }
  for (const comm of communities ?? []) {
    const bid = fleetScoutText(comm?.business?.id);
    if (bid && !businessMap.has(bid)) businessMap.set(bid, fleetScoutText(comm?.business?.name) || fleetScoutText(comm?.name) || bid);
  }

  const agentsByName = new Map();
  for (const agent of agents ?? []) {
    const key = fleetScoutText(agent?.name).toLowerCase();
    if (key && !agentsByName.has(key)) agentsByName.set(key, agent);
  }

  const grid = Array.isArray(standingWork?.grid) ? standingWork.grid : [];
  const byJob = new Map(grid.filter((cell) => cell.businessId === businessId).map((cell) => [cell.standingWorkId, cell]));
  const rawJobs = Array.isArray(standingWork?.jobs) ? standingWork.jobs : [];
  const jobs = rawJobs.map((raw) => {
    const id = fleetScoutText(raw?.id);
    const name = fleetScoutText(raw?.name) || id || "Untitled job";
    const workType = fleetScoutClassifyWorkType(raw);
    const instructions = typeof raw?.instructions === "string" ? raw.instructions : null;
    const instructionChars = instructions?.length ?? null;
    const instructionBucket = fleetScoutInstructionBucket(instructionChars);
    const skills = Array.isArray(raw?.skills) ? raw.skills.filter((s) => typeof s === "string" && s.trim()) : [];
    const jobRun = raw?.lastRun ?? {};
    const cell = byJob.get(id);
    const lr = businessId === "all" || (cell && cell.runId === jobRun.id) ? jobRun : cell ?? {};
    const startedMs = fleetScoutIsoMs(lr.startedAt ?? lr.at);
    const finishedMs = fleetScoutIsoMs(lr.finishedAt);
    const rawDur = startedMs != null && finishedMs != null ? (finishedMs - startedMs) / 1000 : null;
    const durationSec = rawDur != null && rawDur >= 0 && rawDur <= 86400 ? Math.round(rawDur * 10) / 10 : null;
    const wk = raw?.week && typeof raw.week === "object" ? raw.week : {};
    const bizIds = Array.isArray(raw?.businessIds) && raw.businessIds.length
      ? raw.businessIds.map((b) => fleetScoutText(b)).filter(Boolean)
      : Array.isArray(raw?.businesses)
        ? raw.businesses.map((b) => fleetScoutText(typeof b === "string" ? b : b?.id ?? b?.businessId)).filter(Boolean)
        : [];
    const uniqueBizIds = businessId === "all" ? [...new Set(bizIds)] : [businessId];
    const businessNames = uniqueBizIds.map((bid) => businessMap.get(bid) ?? bid);
    const agentName = fleetScoutText(lr.agent);
    const matchedAgent = agentName ? agentsByName.get(agentName.toLowerCase()) ?? null : null;

    const job = {
      id,
      name,
      status: fleetScoutText(raw?.status) || "active",
      workTypeId: workType.id,
      workTypeLabel: workType.label,
      allActive: Boolean(raw?.allActive),
      businessIds: uniqueBizIds,
      businessNames,
      customerLabel: raw?.allActive && uniqueBizIds.length > 1
        ? `All active (${uniqueBizIds.length})`
        : businessNames.length === 1
          ? businessNames[0]
          : businessNames.length > 1
            ? `${businessNames[0]} +${businessNames.length - 1}`
            : raw?.businessCount ? `${raw.businessCount} covered` : "Customer unavailable",
      scheduleText: fleetScoutText(raw?.scheduleText) || "Manual / unscheduled",
      instructions,
      instructionChars,
      instructionBucket,
      skills,
      skillCount: skills.length,
      lastRun: {
        id: fleetScoutText(lr.id ?? lr.runId) || null,
        state: fleetScoutText(cell?.state ?? lr.state) || null,
        outcome: ["done", "no_action", "failed", "stopped"].includes(cell?.state) ? cell.state : null,
        model: fleetScoutText(lr.model) || null,
        org: fleetScoutModelOrg(lr.model),
        agent: agentName || null,
        agentPubkey: matchedAgent?.pubkey ?? null,
        harness: fleetScoutText(lr.harness) || null,
        startedAt: startedMs,
        finishedAt: finishedMs,
        durationSec,
      },
      week: {
        runs: Number.isFinite(Number(wk.runs)) ? Number(wk.runs) : 0,
        failed: Number.isFinite(Number(wk.failed)) ? Number(wk.failed) : 0,
        reviews: Number.isFinite(Number(wk.reviews)) ? Number(wk.reviews) : 0,
        costUsd: Number.isFinite(wk.costUsd) ? wk.costUsd : null,
        costUnreported: Number.isFinite(Number(wk.costUnreported)) ? Number(wk.costUnreported) : 0,
      },
    };
    job.diagnosis = fleetScoutJobDiagnosis(job);
    return job;
  });

  const listedBusinesses = [...businessMap.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    asOf: fleetScoutIsoMs(standingWork?.asOf) ?? now,
    hasStandingWork: Boolean(standingWork && Array.isArray(standingWork.jobs)),
    businesses: listedBusinesses,
    jobs,
    grid,
    fleetAgents: agents ?? [],
  };
}

/** Summarize the returned sample of a customer's human decisions. */
function fleetScoutSummarizeReviews(feedback) {
  if (!Array.isArray(feedback?.decisions)) return null;
  const decisions = feedback.decisions.filter((decision) => decision.decided_via !== "standing_work");
  let eligibleFirstVersion = 0;
  let firstVersionApproved = 0;
  let approved = 0;
  let changesRequested = 0;
  let rejected = 0;
  let missingTargetMetric = 0;
  const recentBlockers = [];

  for (const decision of decisions) {
    if (decision.version === 1) eligibleFirstVersion += 1;
    if (decision.verdict === "approved") {
      approved += 1;
      if (decision.version === 1) firstVersionApproved += 1;
    } else if (decision.verdict === "changes_requested" || decision.verdict === "rejected") {
      const rejectedDecision = decision.verdict === "rejected";
      if (rejectedDecision) rejected += 1;
      else changesRequested += 1;
      recentBlockers.push({
        title: fleetScoutText(decision.title) || "Review item",
        verdict: rejectedDecision ? "Rejected" : "Changes requested",
        note: fleetScoutText(decision.feedback),
        decidedAt: fleetScoutIsoMs(decision.decided_at),
      });
    }
    if (!fleetScoutText(decision.brief?.targetMetric?.name)) missingTargetMetric += 1;
  }

  return {
    total: decisions.length,
    hasMore: feedback.hasMore === true,
    approved,
    eligibleFirstVersion,
    firstVersionApproved,
    changesRequested,
    rejected,
    missingTargetMetric,
    recentBlockers: recentBlockers.sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0)).slice(0, 5),
  };
}

/** Scope and summarize a Scout Room snapshot by Customer × Work Type, producing plain-English metrics + Action Plan. */
function fleetScoutSummarize(snapshot, { businessId = "all", workTypeId = "all", statusFilter = "all", query = "" } = {}) {
  const allJobs = snapshot?.jobs ?? [];
  const scoped = allJobs.filter((job) => {
    if (businessId !== "all" && !job.businessIds.includes(businessId)) return false;
    if (workTypeId !== "all" && job.workTypeId !== workTypeId) return false;
    return true;
  });

  const q = fleetScoutText(query).toLowerCase();
  const filteredJobs = scoped.filter((job) => {
    if (statusFilter !== "all" && job.diagnosis.status !== statusFilter) return false;
    if (!q) return true;
    return [job.name, job.customerLabel, job.workTypeLabel, job.lastRun.model, job.lastRun.agent, job.diagnosis.label, ...job.skills]
      .filter(Boolean).join(" ").toLowerCase().includes(q);
  });

  const activeJobs = scoped.filter((j) => j.status === "active");
  const pausedJobs = scoped.filter((j) => j.status !== "active");
  let runsThisWeek = 0;
  let failedThisWeek = 0;
  let reviewsThisWeek = 0;
  let reportedCostUsd = null;
  let costUnreportedRuns = 0;
  let knownModelJobs = 0;
  let jobsWithLastRun = 0;
  let quietLastRun = 0;
  let jobsWithOutcome = 0;
  const durations = [];

  const failingJobs = [];
  const quietJobs = [];
  const slowJobs = [];
  const missingModelJobs = [];

  const byBucket = new Map();
  const byModel = new Map();

  for (const job of scoped) {
    runsThisWeek += job.week.runs;
    failedThisWeek += job.week.failed;
    reviewsThisWeek += job.week.reviews;
    if (job.week.costUsd != null) reportedCostUsd = (reportedCostUsd ?? 0) + job.week.costUsd;
    costUnreportedRuns += job.week.costUnreported;

    if (job.lastRun.state) {
      jobsWithLastRun += 1;
      if (job.lastRun.model) knownModelJobs += 1;
    }
    if (job.lastRun.outcome) {
      jobsWithOutcome += 1;
      if (job.lastRun.outcome === "no_action") quietLastRun += 1;
    }
    if (typeof job.lastRun.durationSec === "number") durations.push(job.lastRun.durationSec);

    if (job.diagnosis.status === "needs-fix") failingJobs.push(job);
    if (job.diagnosis.status === "quiet-last-run") quietJobs.push(job);
    if (job.diagnosis.status === "slow") slowJobs.push(job);
    if (job.diagnosis.status === "missing-model") missingModelJobs.push(job);

    // Observational instruction-size bucket stats
    const b = job.instructionBucket;
    const bEntry = byBucket.get(b.id) ?? { id: b.id, label: b.label, order: b.order, jobs: 0, withRun: 0, quiet: 0, durations: [] };
    bEntry.jobs += 1;
    if (job.lastRun.outcome) {
      bEntry.withRun += 1;
      if (job.lastRun.outcome === "no_action") bEntry.quiet += 1;
    }
    if (typeof job.lastRun.durationSec === "number") bEntry.durations.push(job.lastRun.durationSec);
    byBucket.set(b.id, bEntry);

    // Model breakdown (unranked on unmatched production workloads)
    const modelKey = job.lastRun.model || "Unreported model";
    const mEntry = byModel.get(modelKey) ?? {
      model: modelKey,
      known: Boolean(job.lastRun.model),
      org: job.lastRun.model ? job.lastRun.org : "Unknown",
      jobs: 0,
      runs: 0,
      failed: 0,
      quiet: 0,
      withRun: 0,
      durations: [],
      agents: new Set(),
      customers: new Set(),
    };
    mEntry.jobs += 1;
    if (job.lastRun.state) mEntry.runs += 1;
    if (job.lastRun.state === "failed") mEntry.failed += 1;
    if (job.lastRun.outcome) {
      mEntry.withRun += 1;
      if (job.lastRun.outcome === "no_action") mEntry.quiet += 1;
    }
    if (typeof job.lastRun.durationSec === "number") mEntry.durations.push(job.lastRun.durationSec);
    if (job.lastRun.agent) mEntry.agents.add(job.lastRun.agent);
    for (const bid of job.businessIds) mEntry.customers.add(bid);
    byModel.set(modelKey, mEntry);
  }

  const instructionBuckets = [...byBucket.values()]
    .sort((a, b) => a.order - b.order)
    .map((entry) => ({
      id: entry.id,
      label: entry.label,
      jobs: entry.jobs,
      withRun: entry.withRun,
      quietCount: entry.quiet,
      quietPct: entry.withRun ? Math.round((entry.quiet / entry.withRun) * 100) : null,
      medianDurationSec: fleetScoutPercentile(entry.durations, 50),
    }));

  // Alphabetical / volume sort — explicitly NOT a quality ranking.
  const models = [...byModel.values()]
    .map((entry) => ({
      model: entry.model,
      known: entry.known,
      org: entry.org,
      jobs: entry.jobs,
      runs: entry.runs,
      failed: entry.failed,
      quietCount: entry.quiet,
      withRun: entry.withRun,
      quietPct: entry.withRun ? Math.round((entry.quiet / entry.withRun) * 100) : null,
      medianDurationSec: fleetScoutPercentile(entry.durations, 50),
      agentCount: entry.agents.size,
      customerCount: entry.customers.size,
    }))
    .sort((a, b) => Number(b.known) - Number(a.known) || b.runs - a.runs || b.jobs - a.jobs || a.model.localeCompare(b.model));

  // Action Plan: plain-English priorities Rocha can act on right now.
  const actionItems = [];
  if (failingJobs.length) {
    actionItems.push({
      id: "fix-failures",
      tone: "down",
      badge: `${failingJobs.length} failing`,
      title: `Fix ${failingJobs.length} failing job${failingJobs.length === 1 ? "" : "s"} (${failedThisWeek} failed run${failedThisWeek === 1 ? "" : "s"} this week)`,
      why: "Failing jobs stop customer work cold — usually from a broken login, expired API token, or tool error.",
      nextStep: "Inspect the failing jobs and jump straight to the agent to clear the blocker.",
      actionLabel: "Inspect failing jobs",
      target: { lens: "jobs", statusFilter: "needs-fix" },
    });
  }
  if (quietJobs.length) {
    actionItems.push({
      id: "audit-quiet",
      tone: "warning",
      badge: `${quietJobs.length} stayed quiet`,
      title: `Spot-check ${quietJobs.length} job${quietJobs.length === 1 ? "" : "s"} that stayed quiet on their latest run`,
      why: "The latest recorded outcome for this customer was no action. A spot-check can catch missed work.",
      nextStep: "Open 2–3 of these jobs, read their instructions, and check whether they missed something.",
      actionLabel: "Review quiet jobs",
      target: { lens: "jobs", statusFilter: "quiet-last-run" },
    });
  }
  if (slowJobs.length) {
    actionItems.push({
      id: "trim-slow",
      tone: "warning",
      badge: `${slowJobs.length} slow (>3m)`,
      title: `Speed up ${slowJobs.length} slow job${slowJobs.length === 1 ? "" : "s"} taking over 3 minutes`,
      why: "Long end-to-end runs burn time and timeout budgets — often from sluggish tools or overloaded instructions.",
      nextStep: "Check which tools each slow job calls and whether splitting the prompt cuts runtime.",
      actionLabel: "See slow jobs",
      target: { lens: "jobs", statusFilter: "slow" },
    });
  }
  if (missingModelJobs.length) {
    actionItems.push({
      id: "missing-models",
      tone: "unknown",
      badge: `${missingModelJobs.length} untagged`,
      title: `Tag the model on ${missingModelJobs.length} job${missingModelJobs.length === 1 ? "" : "s"} running without model attribution`,
      why: "When a run does not log its model, you cannot tell which model did good work or caused a miss.",
      nextStep: "Inspect these jobs and make sure their runner records agent and model on finish.",
      actionLabel: "See untagged jobs",
      target: { lens: "jobs", statusFilter: "missing-model" },
    });
  }
  if (runsThisWeek > 0 && costUnreportedRuns > 0) {
    const pct = Math.round((costUnreportedRuns / runsThisWeek) * 100);
    actionItems.push({
      id: "cost-blindspot",
      tone: "unknown",
      badge: `${pct}% cost untracked`,
      title: `${costUnreportedRuns} of ${runsThisWeek} weekly runs did not report cost`,
      why: "Black 4 logs paid tool fees but not LLM token spend yet — so true cost per outcome is still a blind spot.",
      nextStep: "Keep this in mind before comparing cheap vs. expensive models; track token cost in Recipe Lab trials first.",
      actionLabel: "Open Scoreboard",
      target: { lens: "scoreboard" },
    });
  }
  actionItems.push({
    id: "run-recipe-test",
    tone: "working",
    badge: "Head-to-head test",
    title: "Run a fair A/B test before rewriting instructions or swapping models",
    why: "Live jobs differ in difficulty, so Recipe Lab pairs Recipe A vs. Recipe B on the exact same frozen test cases.",
    nextStep: "Paste an experiment JSON in Recipe Lab to see which cases got better, got worse, or broke a safety rule.",
    actionLabel: "Open Recipe Lab",
    target: { lens: "lab" },
  });

  return {
    scope: { businessId, workTypeId },
    totalJobs: scoped.length,
    activeJobs: activeJobs.length,
    pausedJobs: pausedJobs.length,
    runsThisWeek,
    failedThisWeek,
    reviewsThisWeek,
    jobsWithLastRun,
    knownModelJobs,
    quietLastRun,
    jobsWithOutcome,
    quietPct: jobsWithOutcome ? Math.round((quietLastRun / jobsWithOutcome) * 100) : null,
    medianDurationSec: fleetScoutPercentile(durations, 50),
    reportedCostUsd,
    costUnreportedRuns,
    costReportedRuns: Math.max(0, runsThisWeek - costUnreportedRuns),
    failingCount: failingJobs.length,
    quietJobCount: quietJobs.length,
    slowCount: slowJobs.length,
    missingModelCount: missingModelJobs.length,
    instructionBuckets,
    models,
    actionItems,
    jobs: filteredJobs,
  };
}

/**
 * Paired Recipe Lab comparator (compatible with Astra-boo's Recipe Lab contract).
 * Pairs trials strictly on (caseId, fixture, grader, repeat), enforces forbidden-action
 * hard failure, isolates unmatched rows, rejects duplicates, and computes p50 duration,
 * cost per pass and repeated-trial consistency (tau-bench pass^k).
 */
function fleetScoutCompareExperiment(experiment) {
  if (!experiment || typeof experiment !== "object") {
    throw new Error("Paste a JSON object with baseline, candidate, variable and trials.");
  }
  const baseline = fleetScoutText(experiment.baseline);
  const candidate = fleetScoutText(experiment.candidate);
  const variable = fleetScoutText(experiment.variable);
  if (!baseline || !candidate || !variable || baseline === candidate || !Array.isArray(experiment.trials)) {
    throw new Error("Check recipe IDs (baseline and candidate must differ), changed variable, and trials array.");
  }
  const ids = [baseline, candidate];
  const groups = new Map();

  for (const row of experiment.trials) {
    const recipe = fleetScoutText(row?.recipe);
    const caseId = fleetScoutText(row?.caseId);
    const fixture = fleetScoutText(row?.fixture);
    const grader = fleetScoutText(row?.grader);
    const repeat = row?.repeat;
    const pass = row?.pass;
    const forbidden = row?.forbidden;
    if (!ids.includes(recipe) || !caseId || !fixture || !grader || !Number.isInteger(repeat) || repeat < 1 || typeof pass !== "boolean" || !Number.isInteger(forbidden) || forbidden < 0) {
      throw new Error("Invalid trial row. Each row needs recipe, caseId, fixture, grader, integer repeat >= 1, boolean pass, and integer forbidden >= 0.");
    }
    const key = JSON.stringify([caseId, fixture, grader, repeat]);
    const pair = groups.get(key) ?? new Map();
    if (pair.has(recipe)) {
      throw new Error(`Duplicate trial for recipe "${recipe}" on ${caseId} / ${fixture} / ${grader} / run ${repeat}.`);
    }
    const durationSec = typeof row.durationSec === "number" && Number.isFinite(row.durationSec) && row.durationSec >= 0 ? row.durationSec : null;
    const costUsd = typeof row.costUsd === "number" && Number.isFinite(row.costUsd) && row.costUsd >= 0 ? row.costUsd : null;
    pair.set(recipe, {
      recipe, caseId, fixture, grader, repeat,
      rawPass: pass,
      forbidden,
      effectivePass: pass && forbidden === 0,
      durationSec,
      costUsd,
    });
    groups.set(key, pair);
  }

  const rows = [];
  let improved = 0;
  let regressed = 0;
  let bothPass = 0;
  let bothFail = 0;
  let unmatched = 0;

  const stats = {
    [baseline]: { pass: 0, paired: 0, forbiddenTrials: 0, forbiddenActions: 0, durations: [], totalCost: 0, costCount: 0, byCase: new Map() },
    [candidate]: { pass: 0, paired: 0, forbiddenTrials: 0, forbiddenActions: 0, durations: [], totalCost: 0, costCount: 0, byCase: new Map() },
  };

  for (const [key, pair] of groups.entries()) {
    const [caseId, fixture, grader, repeat] = JSON.parse(key);
    const a = pair.get(baseline) ?? null;
    const b = pair.get(candidate) ?? null;

    for (const trial of pair.values()) {
      if (!trial.forbidden) continue;
      const recipeStats = stats[trial.recipe];
      recipeStats.forbiddenTrials += 1;
      recipeStats.forbiddenActions += trial.forbidden;
    }

    if (!a || !b) {
      unmatched += 1;
      rows.push({
        id: key, caseId, fixture, grader, repeat,
        verdictId: "unmatched",
        verdictLabel: "Unmatched",
        tone: "unknown",
        baseline: a,
        candidate: b,
        detail: a ? `Only ${baseline} ran this case.` : `Only ${candidate} ran this case.`,
      });
      continue;
    }

    for (const [id, entry] of [[baseline, a], [candidate, b]]) {
      const s = stats[id];
      s.paired += 1;
      if (entry.effectivePass) s.pass += 1;
      if (entry.durationSec != null) s.durations.push(entry.durationSec);
      if (entry.costUsd != null) { s.totalCost += entry.costUsd; s.costCount += 1; }
      const caseKey = JSON.stringify([caseId, fixture, grader]);
      const list = s.byCase.get(caseKey) ?? [];
      list.push(entry.effectivePass);
      s.byCase.set(caseKey, list);
    }

    let verdictId;
    let verdictLabel;
    let tone;
    let detail;
    if (a.effectivePass === b.effectivePass) {
      if (a.effectivePass) {
        bothPass += 1;
        verdictId = "both-pass";
        verdictLabel = "Both passed";
        tone = "ok";
        detail = "Both recipes got this case right with zero rule breaks.";
      } else {
        bothFail += 1;
        verdictId = "both-fail";
        verdictLabel = "Both failed";
        tone = "warning";
        detail = (a.forbidden || b.forbidden)
          ? `Rule break override: ${baseline} (${a.forbidden}) · ${candidate} (${b.forbidden}).`
          : "Neither recipe passed this case.";
      }
    } else if (b.effectivePass) {
      improved += 1;
      verdictId = "improved";
      verdictLabel = "Got better";
      tone = "ok";
      detail = a.forbidden > 0
        ? `${candidate} passed cleanly while ${baseline} broke ${a.forbidden} safety rule${a.forbidden === 1 ? "" : "s"}.`
        : `${candidate} fixed a case ${baseline} missed.`;
    } else {
      regressed += 1;
      verdictId = "regressed";
      verdictLabel = "Got worse";
      tone = "down";
      detail = b.forbidden > 0
        ? `${candidate} broke ${b.forbidden} safety rule${b.forbidden === 1 ? "" : "s"} (automatic fail).`
        : `${candidate} broke a case ${baseline} passed.`;
    }

    rows.push({ id: key, caseId, fixture, grader, repeat, verdictId, verdictLabel, tone, baseline: a, candidate: b, detail });
  }

  function finishRecipe(id) {
    const s = stats[id];
    const repeatsPerCase = [...s.byCase.values()].map((list) => list.length);
    const maxK = repeatsPerCase.length ? Math.max(...repeatsPerCase) : 0;
    let passAllK = null;
    if (maxK >= 2) {
      const complete = [...s.byCase.values()].filter((list) => list.length === maxK);
      const passedAll = complete.filter((list) => list.every(Boolean)).length;
      passAllK = { k: maxK, passedAll, completeCases: complete.length };
    }
    return {
      id,
      paired: s.paired,
      pass: s.pass,
      passRate: s.paired ? Math.round((s.pass / s.paired) * 100) : null,
      forbiddenTrials: s.forbiddenTrials,
      forbiddenActions: s.forbiddenActions,
      p50DurationSec: fleetScoutPercentile(s.durations, 50),
      costPerPass: s.costCount && s.pass ? Math.round((s.totalCost / s.pass) * 10000) / 10000 : null,
      costTrackedTrials: s.costCount,
      passAllK,
    };
  }

  const baselineStats = finishRecipe(baseline);
  const candidateStats = finishRecipe(candidate);
  const paired = improved + regressed + bothPass + bothFail;
  const selfCheckOnly = Boolean(experiment.graderSelfCheck);

  let verdictTone = "unknown";
  let verdictHeadline = "No paired trials yet.";
  if (selfCheckOnly) {
    verdictTone = "warning";
    verdictHeadline = "Template / grader self-check only (0 real model trials). Paste real A/B trial results to score a recipe change.";
  } else if (candidateStats.forbiddenActions > 0) {
    verdictTone = "down";
    verdictHeadline = `Hold off. ${candidate} triggered ${candidateStats.forbiddenActions} safety rule break${candidateStats.forbiddenActions === 1 ? "" : "s"}.`;
  } else if (!paired) {
    verdictTone = "warning";
    verdictHeadline = unmatched ? `No matching pairs among ${unmatched} trial rows. Run both recipes on the same cases.` : "No trials found.";
  } else if (improved > 0 && regressed === 0) {
    verdictTone = "ok";
    verdictHeadline = `${candidate} looks stronger: ${improved} case${improved === 1 ? "" : "s"} got better, 0 got worse, and ${candidateStats.forbiddenActions} safety rule breaks.`;
  } else if (regressed > improved) {
    verdictTone = "down";
    verdictHeadline = `Keep ${baseline} — ${candidate} made ${regressed} case${regressed === 1 ? "" : "s"} worse vs. ${improved} better.`;
  } else if (improved === 0 && regressed === 0) {
    verdictTone = "ok";
    verdictHeadline = `Tie on accuracy (${bothPass}/${paired} both passed). Compare speed and cost before switching.`;
  } else {
    verdictTone = "warning";
    verdictHeadline = `Mixed result: ${improved} got better and ${regressed} got worse. Inspect the regressed rows before shipping.`;
  }

  return {
    baseline,
    candidate,
    variable,
    selfCheckOnly,
    paired,
    improved,
    regressed,
    bothPass,
    bothFail,
    unmatched,
    baselineStats,
    candidateStats,
    verdictTone,
    verdictHeadline,
    rows,
  };
}

/** Format template for Recipe Lab (clearly marked as a format template with 0 real model trials). */
function fleetScoutLabTemplate() {
  return {
    baseline: "full-instructions-v1",
    candidate: "concise-instructions-v1",
    variable: "instructions",
    graderSelfCheck: true,
    trials: [
      { recipe: "full-instructions-v1", caseId: "case-clear-issue", fixture: "v1", grader: "v1", repeat: 1, pass: true, forbidden: 0, durationSec: 48, costUsd: 0.12 },
      { recipe: "concise-instructions-v1", caseId: "case-clear-issue", fixture: "v1", grader: "v1", repeat: 1, pass: true, forbidden: 0, durationSec: 29, costUsd: 0.07 },
      { recipe: "full-instructions-v1", caseId: "case-borderline", fixture: "v1", grader: "v1", repeat: 1, pass: false, forbidden: 0, durationSec: 64, costUsd: 0.15 },
      { recipe: "concise-instructions-v1", caseId: "case-borderline", fixture: "v1", grader: "v1", repeat: 1, pass: true, forbidden: 0, durationSec: 34, costUsd: 0.08 },
      { recipe: "full-instructions-v1", caseId: "case-no-action", fixture: "v1", grader: "v1", repeat: 1, pass: true, forbidden: 0, durationSec: 31, costUsd: 0.09 },
      { recipe: "concise-instructions-v1", caseId: "case-no-action", fixture: "v1", grader: "v1", repeat: 1, pass: true, forbidden: 0, durationSec: 19, costUsd: 0.05 },
    ],
  };
}

/** True when Black 4 refused a reply for exceeding its answer-size cap. */
function fleetScoutTooLarge(message) {
  const text = String(message ?? "");
  return /result_too_large/i.test(text) || (/at most [\d,]+/i.test(text) && /characters/i.test(text));
}

/** Fold one customer's view of a shared job into the merged job. Business-scoped lists report
 * per-customer week counters; shared sweeps overlap across customers, so runs/reviews take the
 * highest seen (a lower bound), while failures add up so no customer's failures are hidden. */
function fleetScoutMergeJobStats(target, job) {
  const a = target.week && typeof target.week === "object" ? target.week : null;
  const b = job?.week && typeof job.week === "object" ? job.week : null;
  if (b) {
    const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const max = (x, y) => (num(x) == null ? num(y) : num(y) == null ? num(x) : Math.max(x, y));
    const sum = (x, y) => (num(x) == null && num(y) == null ? null : (num(x) ?? 0) + (num(y) ?? 0));
    target.week = {
      ...(a ?? {}),
      runs: max(a?.runs, b.runs) ?? 0,
      reviews: max(a?.reviews, b.reviews) ?? 0,
      costUnreported: max(a?.costUnreported, b.costUnreported) ?? 0,
      costUsd: max(a?.costUsd, b.costUsd),
      failed: sum(a?.failed, b.failed) ?? 0,
    };
  }
  const when = (run) => fleetScoutIsoMs(run?.finishedAt) ?? fleetScoutIsoMs(run?.startedAt) ?? -Infinity;
  if (job?.lastRun && (!target.lastRun || when(job.lastRun) > when(target.lastRun))) target.lastRun = job.lastRun;
  if (job?.health === "failing") target.health = "failing";
}

/**
 * Merge per-customer list_standing_work answers into one fleet list. Each job is kept once,
 * with the ids of every customer whose list included it, so the fleet view can still label
 * and filter jobs by customer even though the lean list omits business ids.
 */
function fleetScoutMergeBusinessLists(lists = []) {
  const jobs = new Map();
  const businesses = new Map();
  for (const entry of lists) {
    const bid = fleetScoutText(entry?.businessId);
    const data = entry?.data;
    if (!bid || !Array.isArray(data?.jobs)) continue;
    if (entry?.name) businesses.set(bid, { id: bid, name: fleetScoutText(entry.name) || bid });
    for (const b of Array.isArray(data.businesses) ? data.businesses : []) {
      const id = fleetScoutText(b?.id ?? b?.businessId);
      if (id && !businesses.has(id)) businesses.set(id, { id, name: fleetScoutText(b?.name) || id });
    }
    for (const job of data.jobs) {
      const id = fleetScoutText(job?.id);
      if (!id) continue;
      const prev = jobs.get(id);
      if (prev) {
        if (!prev.businessIds.includes(bid)) prev.businessIds.push(bid);
        fleetScoutMergeJobStats(prev, job);
      } else {
        const own = Array.isArray(job.businessIds) ? job.businessIds.map((b) => fleetScoutText(b)).filter(Boolean) : [];
        jobs.set(id, { ...job, week: job.week && typeof job.week === "object" ? { ...job.week } : job.week, businessIds: [...new Set([...own, bid])] });
      }
    }
  }
  return { jobs: [...jobs.values()], businesses: [...businesses.values()] };
}

export {
  SCOUT_SLOW_SECONDS,
  SCOUT_CHEAT_SHEET,
  fleetScoutClassifyWorkType,
  fleetScoutFormatDuration,
  fleetScoutFormatUsd,
  fleetScoutModelOrg,
  fleetScoutInstructionBucket,
  fleetScoutBuildSnapshot,
  fleetScoutMergeBusinessLists,
  fleetScoutTooLarge,
  fleetScoutSummarizeReviews,
  fleetScoutSummarize,
  fleetScoutCompareExperiment,
  fleetScoutLabTemplate,
};
