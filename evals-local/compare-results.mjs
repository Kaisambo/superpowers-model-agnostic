#!/usr/bin/env node
import fs from "node:fs";
import { compareResults } from "./lib/compare.mjs";

const [baselinePath, afterPath] = process.argv.slice(2);
if (!baselinePath || !afterPath) {
  console.error("Usage: node evals-local/compare-results.mjs baseline.json after.json");
  process.exit(2);
}

const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
const after = JSON.parse(fs.readFileSync(afterPath, "utf8"));
const { regressions, improvements } = compareResults(baseline, after);

for (const id of improvements) console.log(`IMPROVED ${id}`);
for (const id of regressions) console.log(`REGRESSED ${id}`);
console.log(`regressions=${regressions.length} improvements=${improvements.length}`);
process.exit(regressions.length === 0 ? 0 : 1);
