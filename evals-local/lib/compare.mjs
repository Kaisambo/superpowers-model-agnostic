export function compareResults(baseline, after) {
  const before = new Map(baseline.map((r) => [r.id, r.pass]));
  const regressions = [];
  const improvements = [];
  for (const result of after) {
    if (!before.has(result.id)) continue;
    const was = before.get(result.id);
    if (was && !result.pass) regressions.push(result.id);
    if (!was && result.pass) improvements.push(result.id);
  }
  return { regressions, improvements };
}
