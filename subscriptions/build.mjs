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
const conversations = read("src/conversations.js");
const unified = read("src/unified.js");
const updatesWatch = read("../src/updates/watch.js").replace(/^export /gm, "");

const KIT_BEGIN = "// ---- buzz-ui kit: stamped from kit/buzz-ui.js by `npm run kit`; edit it there ----";
const KIT_END = "// ---- end buzz-ui kit ----";
const kitStart = common.indexOf(KIT_BEGIN);
const kitStop = common.indexOf(KIT_END, kitStart);
if (kitStart < 0 || kitStop < 0) throw new Error("subscriptions/src/common.js is missing buzz-ui kit markers");
const kitBlock = common.slice(kitStart, kitStop + KIT_END.length);
const commonWithoutKit = `${common.slice(0, kitStart)}${common.slice(kitStop + KIT_END.length)}`;

let stale = false;
function writeOrCheck(dir, file, text) {
  if (check) {
    let current = "";
    try { current = readFileSync(new URL(file, dir), "utf8"); } catch {}
    if (current !== text) { console.error(`${dir.pathname}${file} is stale: run npm run build --prefix subscriptions`); stale = true; }
  } else {
    mkdirSync(dir, { recursive: true });
    writeFileSync(new URL(file, dir), text);
  }
}

for (const { provider, title, defaultModel, cli, program = provider, install, installWindows, windowsInstall, description } of PROVIDERS) {
  const name = provider[0].toUpperCase() + provider.slice(1);
  const spec = JSON.stringify({ provider, title, defaultModel, ...(windowsInstall ? { windowsInstall } : {}), deprecated: true }).replace(/":/g, '": ').replace(/,"/g, ', "');
  const plugin = `export const inject = ["agents", "host", "react"];\nexport function apply(ctx) {\nconst spec = ${spec};\n${common}\n${conversations}\n${read(`src/${provider}.js`)}\n}\n`;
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
  const out = new URL(`../plugins/${provider}-subscription/`, here);
  writeOrCheck(out, "plugin.js", plugin);
  writeOrCheck(out, "manifest.json", manifest);
}

// Unified Black 4 Subscriptions plugin (`ai.black4.subscriptions`)
const unifiedSpecs = PROVIDERS.map(({ provider, defaultModel, windowsInstall }) => ({
  provider,
  title: { claude: "Claude", gemini: "Gemini (Antigravity)", codex: "Codex (ChatGPT)", grok: "Grok" }[provider],
  defaultModel,
  ...(windowsInstall ? { windowsInstall } : {}),
  installProcess: `${provider}-install`,
  ...(windowsInstall ? { installWindowsProcess: `${provider}-install-windows` } : {}),
}));
const unifiedProcesses = PROVIDERS.flatMap(({ provider, cli, program = provider, install, installWindows }) => [
  { id: provider, program },
  { id: `${provider}-install`, ...(install ?? { program: "npm", args: ["install", "-g", cli] }) },
  ...(installWindows ? [{ id: `${provider}-install-windows`, ...installWindows }] : []),
]);
const providerSwitch = PROVIDERS.map(({ provider }) =>
  `if (spec.provider === ${JSON.stringify(provider)}) {\n${read(`src/${provider}.js`)}\n}`
).join(" else ");
const unifiedPlugin = `export const inject = ["agents", "host", "react"];
${kitBlock}
${updatesWatch}
function mountSubscriptionProvider(ctx, spec) {
${commonWithoutKit}
${conversations}
${providerSwitch}
return { provider: spec.provider, title: spec.title, providerName, SignInRow, checkAccount, useAccount };
}
${unified}
export function apply(ctx) {
const PROVIDER_SPECS = ${JSON.stringify(unifiedSpecs, null, 2)};
applyUnifiedSubscriptions(ctx, PROVIDER_SPECS, mountSubscriptionProvider);
}
`;
const unifiedManifest = `${JSON.stringify({
  id: "ai.black4.subscriptions",
  name: "Black 4 Subscriptions",
  apiVersion: 1,
  description: "Use your personal Claude, Gemini (Antigravity), ChatGPT (Codex), or Grok subscription to run local agents on your computer. macOS and Windows.",
  discovery: {
    category: "productivity",
    tags: ["black4", "subscriptions", "claude", "gemini", "codex", "grok", "agents"],
  },
  updates: { defaultEnabled: true },
  host: {
    processes: unifiedProcesses,
    mcp: true,
    files: true,
  },
}, null, 2)}\n`;
const unifiedOut = new URL("../plugins/subscriptions/", here);
writeOrCheck(unifiedOut, "plugin.js", unifiedPlugin);
writeOrCheck(unifiedOut, "manifest.json", unifiedManifest);

process.exit(stale ? 1 : 0);
