function day(value) {
  return `${Number(value).toFixed(1)} days`;
}

function pct(value) {
  return `${Math.round(Number(value) * 100)}%`;
}

function r2(value) {
  return Number(value).toFixed(3);
}

function thousands(value) {
  return Math.round(Number(value)).toLocaleString("en-US");
}

function money(value) {
  return `$${thousands(Math.round(Number(value) / 1000) * 1000)}`;
}

// Turns model_v2/scores.json (copied from the model repo) into the sentences
// the page and the downloaded report both use.
export function scoreCopy(scores) {
  if (!scores?.metrics?.v2 || !scores.metrics.baseline) return null;
  const rows = [
    ["Our forecast", scores.metrics.v2],
    ...(scores.metrics.v1 ? [["First model", scores.metrics.v1]] : []),
    ["Guessing the average", scores.metrics.baseline],
  ];
  const list = (pick) => rows.map(([name, row]) => `${name} ${pick(row)}`).join(", ");
  const total = scores.train_filings + scores.test_filings;
  const guessDays = Math.round(scores.baseline_days);
  const span = scores.start_year ? `${scores.start_year} on` : "2019 to 2026";
  const saved = scores.dollars_saved_per_job_vs_v1;
  const bars = [
    { label: "Our forecast", miss: `off by ${Math.round(scores.metrics.v2.mae)} days`, width: `${(scores.metrics.v2.mae / scores.metrics.baseline.mae * 100).toFixed(1)}%`, ours: true },
  ];
  if (scores.metrics.v1) {
    bars.push({ label: "Our first model (v1)", miss: `off by ${Math.round(scores.metrics.v1.mae)} days`, width: `${(scores.metrics.v1.mae / scores.metrics.baseline.mae * 100).toFixed(1)}%`, ours: false });
  }
  bars.push({ label: `Guessing ${guessDays} days for every job`, miss: `off by ${Math.round(scores.metrics.baseline.mae)} days`, width: "100%", ours: false });
  return {
    total: thousands(total),
    test: thousands(scores.test_filings),
    learned: `Our model learned from ${thousands(scores.train_filings)} real NYC permit filings from ${span}, including how each job was described.`,
    intro: `Every forecast comes from NYC Department of Buildings job filings from ${span}. The model learned from ${thousands(scores.train_filings)} of them. The scores below use only the other ${thousands(scores.test_filings)}, which it had never seen.`,
    bars,
    title: "How this model was scored",
    lines: [
      `Average miss: ${list((row) => day(row.mae))}.`,
      `Size of the miss (RMSE): ${list((row) => day(row.rmse))}.`,
      `Share of the variation explained (R²): ${list((row) => r2(row.r2))}.`,
      `Right book-or-wait call when work starts 90 days after filing: ${list((row) => pct(row.right_call_start_90d))}.`,
      `Idle crew days if the crew is booked for the forecast day: ${list((row) => day(row.idle_crew_days))}.`,
      `The likely range held the real wait for ${pct(scores.range_80_coverage)} of those test filings. A typical range was ${Math.round(scores.range_80_median_width_days)} days wide.`,
      ...(saved ? [`An idle crew costs about $2,000 to $8,000 a day. ${Number(scores.idle_crew_days_saved_per_job_vs_v1).toFixed(1)} fewer idle days than the first model is about ${money(saved[0])} to ${money(saved[1])} a job.`] : []),
      "Filing year is left out on purpose. A filing only enters this data once its permit is issued, so the newest years are missing their slowest jobs.",
    ],
    fine: `This is an estimate, not a promise. On ${thousands(scores.test_filings)} filings it had never seen, the wait was off by about ${Math.round(scores.metrics.v2.mae)} days on average, and the likely range held the real wait ${pct(scores.range_80_coverage)} of the time.`,
  };
}
