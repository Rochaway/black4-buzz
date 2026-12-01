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
  { provider: "claude", title: "Claude Sub Plugin", defaultModel: "opus",
    install: { program: "bash", args: ["-c", "curl -fsSL https://claude.ai/install.sh | bash"] },
    installWindows: { program: "powershell", args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command",
      "irm https://claude.ai/install.ps1 | iex; $b = Join-Path $env:USERPROFILE '.local\\bin'; $p = [Environment]::GetEnvironmentVariable('Path','User'); if (($p -split ';') -notcontains $b) { [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';') + ';' + $b), 'User') }"] } },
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
];
const check = process.argv.includes("--check");
const common = read("src/common.js");
const conversations = read("src/conversations.js");
let stale = false;
for (const { provider, title, defaultModel, cli, program = provider, install, installWindows, description } of PROVIDERS) {
  const name = provider[0].toUpperCase() + provider.slice(1);
  const spec = JSON.stringify({ provider, title, defaultModel }).replace(/":/g, '": ').replace(/,"/g, ', "');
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
  for (const [file, text] of [["plugin.js", plugin], ["manifest.json", manifest]]) {
    if (check) {
      let current = "";
      try { current = readFileSync(new URL(file, out), "utf8"); } catch {}
      if (current !== text) { console.error(`plugins/${provider}-subscription/${file} is stale: run npm run build --prefix subscriptions`); stale = true; }
    } else {
      mkdirSync(out, { recursive: true });
      writeFileSync(new URL(file, out), text);
    }
  }
}
process.exit(stale ? 1 : 0);
