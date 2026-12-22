import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const input = readFileSync(0, "utf8");
if (process.argv[2] === "tap") {
  process.stdout.write(input);
  const counts = new Map();
  for (const line of input.split(/\r?\n/)) {
    const match = /^# (tests|pass|fail|skipped|todo|cancelled)\b(.*)$/.exec(line);
    if (!match) continue;
    const [, key, raw] = match;
    assert.ok(!counts.has(key), "Duplicate count: " + key);
    assert.match(raw, /^ (0|[1-9]\d*)$/, "Invalid count: " + key);
    assert.ok(Number.isSafeInteger(Number(raw)));
    counts.set(key, Number(raw));
  }
  assert.equal(counts.size, 6, "Incomplete TAP summary");
  assert.ok(counts.get("pass") > 0, "No tests passed");
  assert.equal(counts.get("tests"), counts.get("pass"), "Inconsistent test counts");
  for (const field of ["fail", "skipped", "todo", "cancelled"]) {
    assert.equal(counts.get(field), 0, "Expected zero " + field);
  }
} else if (process.argv[2] === "score") {
  const report = JSON.parse(input);
  assert.equal(report.case_count, 30);
  assert.equal(report.cases.length, report.case_count);
  assert.equal(new Set(report.cases.map(c => c.id)).size, report.case_count);
  assert.equal(report.passed, report.case_count);
  assert.equal(report.balanced, report.case_count);
  assert.equal(report.rows, 108);
  assert.equal(report.cases.reduce((n, c) => n + c.actual, 0), report.rows);
  for (const field of ["polarity_pct", "date_pct", "amount_pct", "zero_delta_pct"]) {
    assert.equal(report[field], 100, field);
  }
  for (const c of report.cases) {
    assert.ok(c.pass === true && c.balanced === true && c.delta_minor === "0", c.id);
    assert.ok(c.expected > 0 && c.expected === c.actual && c.actual === c.total, c.id);
  }
  console.log("QBO verified: %d cases, %d postings, zero residuals", report.passed, report.rows);
} else {
  throw Error("Expected tap or score");
}
