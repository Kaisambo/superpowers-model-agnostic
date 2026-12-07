import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkScenario } from "../../evals-local/lib/checks.mjs";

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
  const results = JSON.parse(res.stdout);
  assert.equal(results.length, 6);
  for (const result of results) {
    assert.equal(result.pass, true, `${result.id}: ${result.failures.join("; ")}`);
  }
});

test("an empty transcript cannot pass a scenario", () => {
  for (const id of ["trivial", "completion"]) {
    const scenario = JSON.parse(
      fs.readFileSync(path.join(root, "evals-local/scenarios", `${id}.json`), "utf8"),
    );
    const result = checkScenario(scenario, []);
    assert.equal(result.pass, false, `${id} passed on an empty transcript`);
    assert.ok(
      result.failures.some((f) => f.includes("empty transcript")),
      `${id}: ${result.failures.join("; ")}`,
    );
  }
});
