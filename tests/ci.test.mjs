import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { benchmark } from "../bin/quirks-bench.mjs";

function status(mode, input) {
  const result = spawnSync(process.execPath, ["scripts/check-ci.mjs", mode], {input, encoding: "utf8"});
  assert.ifError(result.error);
  return result.status;
}

const tap = "# tests 1\n# pass 1\n# fail 0\n# skipped 0\n# cancelled 0\n# todo 0\n";
test("accept one passing test and CRLF", () => {
  assert.equal(status("tap", tap.replaceAll("\n", "\r\n")), 0);
});
for (const [name, input] of [
  ["empty", ""], ["zero tests", tap.replaceAll("1", "0")],
  ["missing", tap.replace("# skipped 0", "")], ["duplicate", tap + "# pass 1\n"],
  ["invalid", tap.replace("pass 1", "pass 1x")], ["inconsistent", tap.replace("tests 1", "tests 2")],
  ...["skipped", "fail", "todo", "cancelled"].map(k => [k, tap.replace(k + " 0", k + " 1")])
]) test("CI fails on " + name, () => assert.equal(status("tap", input), 1));

test("require all scorecard cases and postings", () => {
  const report = benchmark();
  assert.equal(status("score", JSON.stringify(report)), 0);
  for (const patch of [{passed:0}, {case_count:0}, {rows:107}, {amount_pct:99}, {cases:[]}]) {
    assert.equal(status("score", JSON.stringify({...report, ...patch})), 1);
  }
  report.cases[0].delta_minor = "1";
  assert.equal(status("score", JSON.stringify(report)), 1);
});
