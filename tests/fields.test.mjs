import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { decimalMinor, printedCents, minorUnits, statementDate } from "../scripts/statement-fields.mjs";
import { buildGoldenCsv } from "../scripts/generate-synthetic-corpus.mjs";
import { csvText, goldenRows, parseCsvLine } from "../scripts/golden-csv.mjs";
import { sumLedger } from "../scripts/ledger-checks.mjs";

const entry = JSON.parse(readFileSync("corpus/manifest.json")).cases[20];
const csv = readFileSync(entry.csv, "utf8");
const meta = JSON.parse(readFileSync(entry.meta));
const decJan = date => statementDate(date, meta.period_start, meta.period_end);

for (const [input, expected] of [
  ["12/28", "2026-12-28"], ["12/31", "2026-12-31"],
  ["01/01", "2027-01-01"], ["01/04", "2027-01-04"]
]) test("statement year for " + input, () => assert.equal(decJan(input), expected));
for (const input of ["12/27", "01/05", "02/29", "12/32", "00/01", "1/1", "2026-01-01"]) {
  test("reject out-of-period or malformed date " + input, () => assert.throws(() => decJan(input)));
}
test("same-year period yields just one match", () =>
  assert.equal(statementDate("03/04", "2026-03-01", "2026-03-05"), "2026-03-04"));
test("an intermediate leap year can be the unique match", () =>
  assert.equal(statementDate("02/29", "2027-12-01", "2029-01-31"), "2028-02-29"));
test("ambiguous and inverted periods must fail", () => {
  assert.throws(() => statementDate("02/01", "2026-01-01", "2027-03-01"), /Ambiguous/);
  assert.throws(() => statementDate("02/01", "2027-01-01", "2026-03-01"), /period/);
});

// The standalone worksheet has no imports. Exercise the actual inline parser
// with the same examples as the generator-specific PDF verifier.
const html = readFileSync("docs/tieout-bench.html", "utf8");
const parser = html.slice(html.indexOf("function parse(raw"), html.indexOf("function precision()"));
const worksheet = runInNewContext(parser + "\nparse");
for (const [text, cents, eu = false] of [
  ["0.00", 0], ["-10.25", -1025], ["+10.25", 1025], ["1,045.25-", -104525],
  ["(186.00)", -18600], ["(1,234.56)", -123456], ["1.234,56", 123456, true],
  ["(1.234,56)", -123456, true], ["1.234,56-", -123456, true], ["0.1", 10]
]) test("printed and worksheet values " + text, () => {
  assert.equal(printedCents(text, eu), cents);
  assert.equal(worksheet(text, 2, eu), BigInt(cents));
});
for (const input of ["", ".", "--1", "+1-", "-2-", "(-1)", "(+1)", "(1)-", "(1", "1)",
  "1,23.45", "1..0", "12.345", "1e2", "NaN", "Infinity", "0x10", "1 234.50"]) {
  test("refuse malformed printed amount " + JSON.stringify(input), () => {
    assert.throws(() => printedCents(input));
    assert.throws(() => worksheet(input, 2, false));
  });
}
test("printed Number range is checked while QBO retains exact integer precision", () => {
  assert.throws(() => printedCents("90071992547409.92"), /Unsafe/);
  assert.equal(decimalMinor("90071992547409.93"), 9007199254740993n);
});
test("reject coercions in integer ledgers", () => {
  for (const x of ["", "  ", "0x10", "1e2", true, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => minorUnits(x));
    assert.throws(() => sumLedger("EUR", [{currency:"EUR", amount_minor:x}]));
  }
  assert.equal(sumLedger("USD", [{currency:"USD", amount_minor:"-42"}]), -42n);
});

test("CSV accepts a single UTF-8 BOM and CRLF", () => {
  assert.deepEqual(goldenRows("\uFEFF" + csv.replaceAll("\n", "\r\n"), meta), goldenRows(csv, meta));
});
test("CSV preserves quotes, commas and empty fields", () => {
  assert.deepEqual(parseCsvLine('\uFEFF"date",description'), ["date", "description"]);
  const memo = 'A, "B"';
  assert.deepEqual(parseCsvLine(csvText(memo) + ",,"), [memo, "", ""]);
});
for (const memo of ["=1+2", "+42", "-12", "@SUM(1,2)", "  =42", "\u200B+4", "＝4", ' ="quoted,value"']) {
  test("protect formula-like description " + JSON.stringify(memo), () => {
    const spec = {...meta, transactions:[{date:meta.period_start, description:memo, amount_minor:-125}]};
    const row = parseCsvLine(buildGoldenCsv(spec).split("\n")[1]);
    assert.equal(row[1], "'" + memo);
    assert.deepEqual(row.slice(2,4), ["-125", "-1.25"]);
  });
}
test("CSV rejects controls and malformed quotes", () => {
  for (const s of ["\t=1", "a\rb", "a\nb", "a\0b", "\uFEFF+4"]) assert.throws(() => csvText(s));
  for (const s of ['"open', 'a"b', '"a"z', '""x', 'a\nb']) assert.throws(() => parseCsvLine(s));
});
for (const [label, from, to] of [
  ["date", "2026-12-28", "2026-12-32"], ["empty integer", "-62500", ""],
  ["hex units", "-62500", "0x20"], ["mismatched decimal", "-625.00", "-624.99"],
  ["text formula", "NORTH RENT", '"=1"'], ["embedded BOM", "NORTH RENT", "NORTH\uFEFF RENT"],
  ["row width", "NORTH RENT", "NORTH,RENT"], ["bad header", "date,", "value,"],
  ["polarity", "DEBIT", "CREDIT"], ["running balance", "22500", "22501"]
]) test("bad reference " + label, () => {
  assert.ok(csv.includes(from));
  assert.throws(() => goldenRows(csv.replace(from, to), meta));
});
