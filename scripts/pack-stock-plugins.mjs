import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [directory, buzzodz] = process.argv.slice(2);
if (!directory || !buzzodz) throw new Error("Usage: node scripts/pack-stock-plugins.mjs <output> <buzzodz>");
const output = resolve(directory);
mkdirSync(output, { recursive: true });
const scratch = mkdtempSync(join(output, ".pack-"));

try {
  const core = join(scratch, "black4");
  cpSync("plugins/black4", core, { recursive: true });
  const codeFile = join(core, "plugin.js");
  const code = readFileSync(codeFile, "utf8");
  // Older promoted revisions have no stock update check and pack unchanged.
  writeFileSync(codeFile, code.replace("const STOCK_BUZZ_DOWNLOAD = false;", "const STOCK_BUZZ_DOWNLOAD = true;"));

  for (const [id, input, file] of [
    ["ai.black4", core, "black4-core.json"],
    ["ai.black4.subscriptions", "plugins/subscriptions", "black4-local-subscriptions.json"],
  ]) {
    const pack = execFileSync(buzzodz, ["plugin", "pack", input, join(output, file)], { encoding: "utf8" });
    if (JSON.parse(pack).id !== id) throw new Error(`Unexpected plugin in ${file}.`);
    process.stdout.write(pack);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
