import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");
const runner = path.join(root, "evals-local/run-scenarios.mjs");

test("lists all six scenarios", () => {
  const res = spawnSync(process.execPath, [runner, "--list"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stderr);
  for (const id of ["new-feature", "ambiguous", "trivial", "bug", "plan-exec", "completion"]) {
    assert.match(res.stdout, new RegExp(`^${id}\\t`, "m"));
  }
});

test("dry-run passes against the good fixtures", () => {
  const res = spawnSync(process.execPath, [runner, "--dry-run", "--json"], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout + res.stderr);
});
