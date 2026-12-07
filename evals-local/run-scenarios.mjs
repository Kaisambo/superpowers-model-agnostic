#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { normalize } from "./lib/normalize.mjs";
import { checkScenario } from "./lib/checks.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const has = (name) => args.includes(name);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? null : args[i + 1] ?? true;
};

const scenariosDir = path.join(here, "scenarios");
const scenarios = fs.readdirSync(scenariosDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(scenariosDir, f), "utf8")));

if (has("--list")) {
  for (const s of scenarios) console.log(`${s.id}\t${s.profile}\t${s.prompt}`);
  process.exit(0);
}

const only = flag("--scenario");
const selected = only ? scenarios.filter((s) => s.id === only) : scenarios;
if (selected.length === 0) {
  console.error(`No scenario: ${only}`);
  process.exit(2);
}

const profiles = JSON.parse(fs.readFileSync(path.join(here, "profiles.json"), "utf8"));
const repo = path.resolve(flag("--repo") || path.join(here, ".."));
const results = [];

for (const scenario of selected) {
  const profileId = flag("--profile") || scenario.profile;
  const profile = profiles[profileId];
  if (!profile) {
    console.error(`Unknown profile: ${profileId}`);
    process.exit(2);
  }

  let lines;
  let harnessFailure = null;
  if (has("--dry-run")) {
    lines = fs.readFileSync(path.join(here, "fixtures", `${scenario.id}.jsonl`), "utf8").split(/\r?\n/);
  } else {
    const workspace = path.join(here, "tmp", `${scenario.id}-${Date.now()}`);
    fs.mkdirSync(workspace, { recursive: true });
    if (scenario.fixture) {
      fs.cpSync(path.join(here, "fixtures", scenario.fixture), workspace, { recursive: true });
    }
    const command = profile.commandEnv ? process.env[profile.commandEnv] || profile.command : profile.command;
    const argv = profile.args.map((a) => a
      .replaceAll("{prompt}", scenario.prompt)
      .replaceAll("{workspace}", workspace)
      .replaceAll("{repo}", repo)
      .replaceAll("{sandbox}", scenario.sandbox ?? "read-only"));
    const res = spawnSync(command, argv, {
      cwd: workspace,
      encoding: "utf8",
      timeout: scenario.timeoutMs ?? 180000,
    });
    if (res.error) {
      harnessFailure = `harness error: ${res.error.message ?? res.error}`;
    } else if (res.status !== 0) {
      harnessFailure = `harness exit ${res.status}`;
    }
    if (harnessFailure) {
      console.error(`${scenario.id}: ${harnessFailure}\n${res.stderr || ""}`);
    }
    lines = (res.stdout || "").split(/\r?\n/);
  }

  const parser = has("--dry-run") ? "claude-stream-json" : profile.parser;
  const events = normalize(parser, lines);
  const result = checkScenario(scenario, events);
  if (harnessFailure) result.failures.unshift(harnessFailure);
  if (!has("--dry-run") && events.length === 0 && !result.failures.includes("empty transcript")) {
    result.failures.push("empty transcript");
  }
  result.pass = result.failures.length === 0;
  results.push(result);
  if (!has("--json")) {
    console.log(`${result.pass ? "PASS" : "FAIL"} ${scenario.id}${result.pass ? "" : ": " + result.failures.join("; ")}`);
  }
}

if (has("--json")) console.log(JSON.stringify(results, null, 2));
process.exit(results.every((r) => r.pass) ? 0 : 1);
