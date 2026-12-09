// Builds the subscription plugins Buzz installs. Each is one
// self-contained plugin.js (the shared runtime plus its provider) and a
// manifest.json. Buzz never runs a build, so the output is committed;
// `--check` refuses a committed copy that no longer matches its source.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const here = new URL(".", import.meta.url);
const read = (path) => readFileSync(new URL(path, here), "utf8");
const PROVIDERS = [
  // Claude Code installs with Anthropic's native installer (no Node.js): ~/.local/bin/claude on macOS and Linux,
  // %USERPROFILE%\.local\bin\claude.exe on Windows, which Buzz launches directly. npm's claude.cmd it cannot (and
  // npm itself is npm.cmd there). The Windows installer leaves PATH alone, so the command adds the folder for this user.
  { provider: "claude", title: "Claude Sub Plugin", defaultModel: "opus", windowsInstall: true,
    install: { program: "bash", args: ["-c", "curl -fsSL https://claude.ai/install.sh | bash"] },
    installWindows: { program: "powershell", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
      "$ErrorActionPreference = 'Stop'; irm https://claude.ai/install.ps1 | iex; $b = Join-Path $env:USERPROFILE '.local\\bin'; $p = [string][Environment]::GetEnvironmentVariable('Path','User'); if (($p -split ';') -notcontains $b) { [Environment]::SetEnvironmentVariable('Path', (($p.TrimEnd(';') + ';' + $b).TrimStart(';')), 'User') }"] },
    description: "Claude subscription agents with personal sign-in, models, reasoning effort, coding and Buzz tools. Runs on your computer, Windows included." },
  { provider: "grok", title: "Grok Sub Plugin", defaultModel: "grok-4.6", cli: "@xai-official/grok" },
  // Google's Antigravity CLI is not on npm: Google's own installer fetches it
  // and checks its SHA-512 (into ~/.local/bin/agy, on Buzz's PATH). Plans
  // differ in what they list (Carbon and Neon on Pro and Ultra; Hydrogen and
  // Flash on a free or Plus account), so a new Gemini agent runs the model
  // Antigravity picks for its account; this one stands in only while that
  // is unknown, and it is the one every plan lists.
  { provider: "gemini", title: "Gemini Sub Plugin", defaultModel: "gemini-4-hydrogen", program: "agy",
    install: { program: "bash", args: ["-c", "curl -fsSL https://antigravity.google/cli/install.sh | bash"] },
    description: "Gemini subscription agents on Google's Antigravity, with personal sign-in, models, thinking, coding and Buzz tools. Runs on your computer." },
  // Buzz's own Codex harness runs only on macOS and Linux; this one also runs
  // on Windows, where Buzz starts codex.exe directly. OpenAI's standalone
  // installer needs no Node.js; on Windows it is PowerShell's, and it puts
  // codex.exe on the user's PATH, which Buzz reads when it next starts.
  // Models come from the sign-in's own catalog (`codex debug models`).
  { provider: "codex", title: "Codex Sub Plugin", defaultModel: "", windowsInstall: true,
    install: { program: "bash", args: ["-c", "curl -fsSL https://chatgpt.com/codex/install.sh | CODEX_NON_INTERACTIVE=1 sh"] },
    installWindows: { program: "powershell", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", "$env:CODEX_NON_INTERACTIVE = '1'; irm https://chatgpt.com/codex/install.ps1 | iex"] },
    description: "Codex agents on your ChatGPT subscription, with personal sign-in, models, reasoning effort, coding and Buzz tools. Runs on your computer, Windows included." },
];
const check = process.argv.includes("--check");
const common = read("src/common.js");
const usage = read("src/usage.js");
const quotas = read("src/quotas.js");
const conversations = read("src/conversations.js");
const kitStart = common.indexOf("// ---- buzz-ui kit:");
const kitEnd = common.indexOf("// ---- end buzz-ui kit ----") + "// ---- end buzz-ui kit ----".length;
const kit = common.slice(kitStart, kitEnd);
const commonRuntime = common.slice(0, kitStart) + common.slice(kitEnd);
let stale = false;
const combinedProviders = [];
const combinedProcesses = [];
// The single-provider bundles are what the tests start (one provider each).
// They no longer ship: the old per-provider plugin folders are retired and
// frozen (see README), and Black 4 Local Subscriptions carries every provider.
const bundlesOnly = process.argv.includes("--bundles");
function writeTestBundle(directory, files) {
  const out = new URL(`bundles/${directory}/`, here);
  mkdirSync(out, { recursive: true });
  for (const [file, text] of Object.entries(files)) writeFileSync(new URL(file, out), text);
}
function writeBundle(directory, files) {
  if (bundlesOnly) return;
  const out = new URL(`../plugins/${directory}/`, here);
  for (const [file, text] of Object.entries(files)) {
    if (check) {
      let current = "";
      try { current = readFileSync(new URL(file, out), "utf8"); } catch {}
      if (current !== text) {
        console.error(`plugins/${directory}/${file} is stale: run npm run build --prefix subscriptions`);
        stale = true;
      }
    } else {
      mkdirSync(out, { recursive: true });
      writeFileSync(new URL(file, out), text);
    }
  }
}
for (const { provider, title, defaultModel, cli, program = provider, install, installWindows, windowsInstall, description } of PROVIDERS) {
  const name = provider[0].toUpperCase() + provider.slice(1);
  const spec = JSON.stringify({ provider, title, defaultModel, ...(windowsInstall ? { windowsInstall } : {}) }).replace(/":/g, '": ').replace(/,"/g, ', "');
  const plugin = `export const inject = ["agents", "host", "react"];\nexport function apply(ctx) {\nconst spec = ${spec};\n${usage}\n${quotas}\nconst usageStore = subscriptionUsageStore();\n${common}\n${conversations}\n${read(`src/${provider}.js`)}\n}\n`;
  const manifest = `${JSON.stringify({
    id: `black4.${provider}-subscription`,
    name: title,
    apiVersion: 1,
    description: description ?? `${name} subscription agents with personal sign-in, models, reasoning effort, coding and Buzz tools. Runs on your computer.`,
    updates: { defaultEnabled: true },
    host: {
      processes: [
        { id: provider, program },
        { id: "install", ...(install ?? { program: "npm", args: ["install", "-g", cli] }) },
        ...(installWindows ? [{ id: "install-windows", ...installWindows }] : []),
      ],
      mcp: true,
      files: true,
    },
  }, null, 2)}\n`;
  writeTestBundle(`${provider}-subscription`, { "plugin.js": plugin, "manifest.json": manifest });

  const specCombined = {
    provider, title: `${name} · Local subscription`, defaultModel,
    windowsInstall: Boolean(windowsInstall),
    installId: `${provider}-install`,
    installWindowsId: `${provider}-install-windows`,
  };
  combinedProviders.push({ spec: specCombined, source: read(`src/${provider}.js`).trimEnd() });
  combinedProcesses.push(...JSON.parse(manifest).host.processes.map((process) => ({
    ...process, id: process.id === provider ? provider : `${provider}-${process.id}`,
  })));
}

const plugin = [
  "// Generated by subscriptions/build.mjs. Edit subscriptions/src/.",
  'export const inject = ["agents", "host", "react", "settingsCards"];',
  kit,
  read("../src/updates/watch.js").trimEnd(),
  usage.trimEnd(),
  quotas.trimEnd(),
  "export { subscriptionUsageStore, codexQuotaData, antigravityQuotaData, claudeQuotaData, grokQuotaData };",
  `const providers = ${JSON.stringify(combinedProviders.map(({ spec }) => spec), null, 2)};`,
  "function registerSubscription(ctx, spec, usageStore) {",
  commonRuntime.trimEnd(),
  conversations.trimEnd(),
  "switch (spec.provider) {",
  ...combinedProviders.map(({ spec, source }) => `case "${spec.provider}": {\n${source}\nbreak;\n}`),
  "}\nreturn { providerName, provider: spec.provider, SignInRow, refreshQuota, quota: () => observedQuota };\n}",
  read("src/unified.js").trimEnd() + "\n",
].join("\n");
const manifest = {
  id: "ai.black4.subscriptions",
  name: "Black 4 Local Subscriptions",
  apiVersion: 1,
  description: "Optional. Agents on this computer on your own Claude, ChatGPT, Gemini or Grok subscription, in one plugin. Buzz shows the providers your operating system can run.",
  updates: { defaultEnabled: true },
  host: { processes: combinedProcesses, mcp: true, files: true },
};
writeBundle("subscriptions", { "plugin.js": plugin, "manifest.json": `${JSON.stringify(manifest, null, 2)}\n` });
process.exit(stale ? 1 : 0);
