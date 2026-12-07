import test from "node:test";
import assert from "node:assert/strict";
import { compareResults } from "../../evals-local/lib/compare.mjs";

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
