import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const checkPromotion = fileURLToPath(new URL("../scripts/check-plugin-promotion.sh", import.meta.url));

test("production only advances to the exact staged commit", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "black4-promotion-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, {
    cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const check = (channel, commit) => spawnSync("bash", [checkPromotion, channel, commit], {
    cwd: directory, encoding: "utf8",
  });

  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  git("config", "commit.gpgsign", "false");
  git("commit", "--allow-empty", "-m", "current release");
  const released = git("rev-parse", "HEAD");
  git("branch", "stable");
  git("init", "--bare", "origin");
  git("remote", "add", "origin", join(directory, "origin"));
  git("push", "origin", "main", "stable");

  // A first staging release can use today's stable commit and must create its own ref.
  const initialStaging = check("staging", released);
  assert.equal(initialStaging.status, 0, initialStaging.stderr);
  assert.equal(initialStaging.stdout.trim(), "");

  git("commit", "--allow-empty", "-m", "candidate");
  const candidate = git("rev-parse", "HEAD");
  git("push", "origin", "main");
  assert.match(check("stable", candidate).stderr, /on staging first/);

  git("push", "origin", "HEAD:staging");
  git("commit", "--allow-empty", "-m", "new untested change");
  const untested = git("rev-parse", "HEAD");
  git("push", "origin", "main");
  assert.match(check("stable", untested).stderr, /on staging first/);
  assert.match(check("staging", released).stderr, /must fast-forward/);
  const promotion = check("stable", candidate);
  assert.equal(promotion.status, 0, promotion.stderr);
  assert.equal(promotion.stdout.trim(), released);
});
