// The release packer flips this only in stock Buzz's Core download.
// A managed policy owns its own pins and consent prompts.
const STOCK_BUZZ_DOWNLOAD = false;
const STOCK_RELEASE_FEED = "https://api.black4.ai/api/v1/agent-hosts/buzz/plugins";
const STOCK_SUBSCRIPTIONS_PAGE = "https://app.black4.ai/api/v1/agent-hosts/buzz/plugins/subscriptions";
const STOCK_PLUGINS = [
  { key: "core", id: "ai.black4", file: "black4-core.json" },
  { key: "subscriptions", id: "ai.black4.subscriptions", file: "black4-local-subscriptions.json" },
];

export function stockUpdateChecks({ installer, request }) {
  if (!installer?.sources?.includes("url") || typeof installer.getInstallationArtifactHash !== "function"
    || typeof installer.getInstallationSource !== "function" || typeof installer.requestInstall !== "function") return;

  let release = null;
  let checking;
  const listeners = new Set();
  const reviewing = new Set();
  const candidates = () => STOCK_PLUGINS.flatMap(({ key, id }) => {
    if (!release?.[key] || installer.getInstallationSource(id) !== "url") return [];
    const { status, sha256: installedRevision } = installer.getInstallationArtifactHash(id);
    const source = release[key];
    return status === "available" && installedRevision !== source.sha256
      ? [{ id, installedRevision, candidateRevision: source.sha256, token: `${id}:${source.sha256}`, source }]
      : [];
  });

  const refresh = async () => {
    const response = await request({ url: STOCK_RELEASE_FEED, method: "GET", timeoutMs: 10_000 });
    if (response.status !== 200 || typeof response.body !== "string" || response.body.length > 4096) return;
    const payload = JSON.parse(response.body);
    const pins = {};
    for (const { key, id, file } of STOCK_PLUGINS) {
      const source = payload?.[key];
      if (source?.id !== id || typeof source.url !== "string" || typeof source.sha256 !== "string"
        || !/^[a-f0-9]{64}$/.test(source.sha256)) return;
      const url = new URL(source.url);
      const [, owner, repo, releasePath, download, tag, asset, extra] = url.pathname.split("/");
      if (url.origin !== "https://github.com" || url.username || url.password || url.search || url.hash
        || owner !== "joeyblack4" || repo !== "black4-buzz" || releasePath !== "releases" || download !== "download"
        || !/^stable-\d{4}-\d{2}-\d{2}-[a-f0-9]{7}$/.test(tag) || asset !== file || extra !== undefined) return;
      pins[key] = { id, url: url.href, sha256: source.sha256 };
    }
    release = pins;
    for (const listener of listeners) listener();
  };

  return {
    getSnapshot: () => ({ candidates: candidates().map(({ source: _source, ...candidate }) => candidate) }),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    refresh() {
      checking ??= refresh().catch(() => {}).finally(() => { checking = undefined; });
      return checking;
    },
    queueUpdates(tokens) {
      const candidate = candidates().find(({ token }) => tokens.includes(token));
      if (!candidate || reviewing.has(candidate.id)) return false;
      reviewing.add(candidate.id);
      void Promise.resolve().then(() => installer.requestInstall(candidate.source)).catch(() => {}).finally(() => {
        reviewing.delete(candidate.id);
        for (const listener of listeners) listener();
      });
      return true;
    },
  };
}
