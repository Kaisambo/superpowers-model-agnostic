import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareResults } from "../../evals-local/lib/compare.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cli = path.join(repoRoot, "evals-local", "compare-results.mjs");

function runCli(baseline, after) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "superpowers-compare-"));
  try {
    const baselinePath = path.join(dir, "baseline.json");
    const afterPath = path.join(dir, "after.json");
    fs.writeFileSync(baselinePath, JSON.stringify(baseline));
    fs.writeFileSync(afterPath, JSON.stringify(after));
    return spawnSync(process.execPath, [cli, baselinePath, afterPath], {
      encoding: "utf8",
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("detects a regression", () => {
  const baseline = [{ id: "new-feature", pass: true }, { id: "bug", pass: true }];
  const after = [{ id: "new-feature", pass: true }, { id: "bug", pass: false }];
  const { regressions } = compareResults(baseline, after);
  assert.deepEqual(regressions, ["bug"]);
});

test("detects an improvement", () => {
  const baseline = [{ id: "new-feature", pass: false }];
  const after = [{ id: "new-feature", pass: true }];
  const { improvements } = compareResults(baseline, after);
  assert.deepEqual(improvements, ["new-feature"]);
});

test("no regression when both pass", () => {
  const baseline = [{ id: "trivial", pass: true }];
  const after = [{ id: "trivial", pass: true }];
  assert.deepEqual(compareResults(baseline, after).regressions, []);
});

test("CLI exits 1 when an id regresses", () => {
  const result = runCli(
    [{ id: "bug", pass: true }],
    [{ id: "bug", pass: false }],
  );
  assert.equal(result.status, 1, result.stderr);
});

test("CLI exits 0 when no id regresses", () => {
  const result = runCli(
    [{ id: "bug", pass: true }],
    [{ id: "bug", pass: true }],
  );
  assert.equal(result.status, 0, result.stderr);
});
