import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { benchmark, score } from "../bin/quirks-bench.mjs";
import { parseCsvLine } from "../scripts/golden-csv.mjs";

const read = file => readFileSync(file, "utf8");
const entries = JSON.parse(read("corpus/manifest.json")).cases;
const fixture = entries[23];
const meta = JSON.parse(read(fixture.meta));
const rows = read(fixture.csv).trim().split(/\r?\n/).slice(1).map(parseCsvLine);
const qbo = read(fixture.qbo);
const check = text => score(meta, rows, text);

test("all 30 fixture ledgers are scored in JSON and Markdown", () => {
  const report = benchmark();
  assert.equal(report.case_count, 30);
  assert.equal(report.rows, 108);
  assert.equal(report.passed, 30);
  for (const field of ["zero_delta_pct", "polarity_pct", "date_pct", "amount_pct"]) assert.equal(report[field], 100);
  const result = spawnSync(process.execPath, ["bin/quirks-bench.mjs", "--format", "markdown"], { encoding: "utf8" });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.match(/\| PASS \|/g).length, 30);
  assert.match(result.stdout, /StatementLocal offline desktop/);
});

test("a one-cent discrepancy, wrong currency or incorrect closing balance fails", () => {
  const cent = check(qbo.replace("-1045.25", "-1045.24"));
  assert.equal(cent.delta_minor, "1");
  assert.equal(cent.balanced, false);
  assert.equal(check(qbo.replace("<CURDEF>CAD", "<CURDEF>USD")).pass, false);
  assert.equal(check(qbo.replace("<BALAMT>1454.75", "<BALAMT>1454.74")).pass, false);
});

test("swapping opposite signs can balance while failing polarity", () => {
  const reversed = check(qbo.replace("<TRNAMT>1045.25", "<TRNAMT>-1045.25")
    .replace("<TRNAMT>-1045.25", "<TRNAMT>1045.25"));
  assert.equal(reversed.delta_minor, "0");
  assert.equal(reversed.polarity, 1);
  assert.equal(reversed.pass, false);
  assert.equal(check(qbo.replace("<TRNTYPE>DEBIT", "<TRNTYPE>CREDIT")).polarity, 2);
});

test("equal and opposite magnitude errors cannot hide behind correct dates and signs", () => {
  const shifted = check(qbo.replace("-1045.25", "-1045.24").replace(">1045.25", ">1045.24"));
  assert.equal(shifted.balanced, true);
  assert.equal(shifted.amounts, 1);
  assert.equal(shifted.pass, false);
});

test("candidate files with a wrong year and missing rows return a nonzero CLI status", () => {
  mkdirSync("tmp", { recursive: true });
  const dir = mkdtempSync("tmp/candidates-");
  try {
    const file = item => join(dir, item.id + ".qbo");
    for (const item of entries) copyFileSync(item.qbo, file(item));
    assert.equal(benchmark(dir).passed, 30);
    const year = entries[20];
    writeFileSync(file(year), read(year.qbo).replace("<DTPOSTED>20270104", "<DTPOSTED>20260104"));
    writeFileSync(file(fixture), qbo.replace(/<STMTTRN>[\s\S]*?<\/STMTTRN>/, ""));
    rmSync(file(entries[0]));
    const result = spawnSync(process.execPath, ["bin/quirks-bench.mjs", "--json", "--input", dir], { encoding: "utf8" });
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.equal(report.passed, 27);
    assert.equal(report.cases[0].error, "ENOENT");
    assert.equal(report.cases[20].dates, 2);
    assert.equal(report.cases[20].balanced, true);
    assert.equal(report.cases[23].actual, 2);
    assert.equal(report.cases[23].total, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("malformed timestamps, duplicate amounts and incomplete postings fail closed", () => {
  assert.throws(() => check(qbo.replace("20260414120000", "20260414oops")), /posting date/);
  assert.throws(() => check(qbo.replace("<TRNAMT>", "<TRNAMT>0.00\n<TRNAMT>")), /TRNAMT/);
  assert.throws(() => check(qbo.replace("</STMTTRN>", "")), /Incomplete posting/);
});
