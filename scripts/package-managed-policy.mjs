import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const [channel, commit, output, buzzodz] = process.argv.slice(2);
const policyBranches = { staging: "managed-staging", stable: "managed-production" };

if (!Object.hasOwn(policyBranches, channel) || !/^[0-9a-f]{40}$/.test(commit ?? "") || !output || !buzzodz) {
  throw new Error("Usage: node scripts/package-managed-policy.mjs <staging|stable> <SHA> <output> <buzzodz>");
}

const head = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== commit) throw new Error("Check out the release commit before packaging.");

const artifactDirectory = resolve(output, "artifacts", commit);
mkdirSync(artifactDirectory, { recursive: true });

const artifactBase = `https://raw.githubusercontent.com/joeyblack4/black4-buzz/${policyBranches[channel]}/artifacts/${commit}/`;
const plugins = [
  { directory: "black4", id: "ai.black4", install: "automatic" },
  { directory: "subscriptions", id: "ai.black4.subscriptions", install: "recommend" },
  // Keep updating existing managed installations without advertising the old plugins.
  ...["claude", "codex", "gemini", "grok"].map((provider) => ({
    directory: `${provider}-subscription`, id: `black4.${provider}-subscription`, install: "manual",
  })),
];

const policy = {
  version: 2,
  source: channel === "staging" ? "Black 4 Staging" : "Black 4",
  plugins: plugins.map(({ directory, id, install }) => {
    const filename = `${directory}.json`;
    const artifact = resolve(artifactDirectory, filename);
    const packed = JSON.parse(execFileSync(buzzodz, ["plugin", "pack", `plugins/${directory}`, artifact], {
      encoding: "utf8",
    }));
    const digest = createHash("sha256").update(readFileSync(artifact)).digest("hex");
    if (packed.id !== id || packed.sha256 !== digest) {
      throw new Error(`Buzz packed an unexpected plugin ID or SHA-256 for ${directory}.`);
    }
    console.log(`${id}: ${digest}`);
    return { id, url: `${artifactBase}${filename}`, sha256: digest, install, update: "automatic" };
  }),
};
writeFileSync(resolve(output, "managed-plugins.json"), `${JSON.stringify(policy, null, 2)}\n`);
console.log(`${policy.source} policy for ${commit}`);
