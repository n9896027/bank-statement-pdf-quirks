import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { goldenRows } from "../scripts/golden-csv.mjs";
import { score } from "../bin/quirks-bench.mjs";

const entry = JSON.parse(readFileSync("corpus/manifest.json")).cases[20];
const meta = JSON.parse(readFileSync(entry.meta));
const rows = goldenRows(readFileSync(entry.csv, "utf8"), meta);
const qbo = readFileSync(entry.qbo, "utf8");
const check = text => score(meta, rows, text);
test("UTF-8 BOM, CRLF and unclosed OFX 1.x scalar fields", () => {
  const sgml = qbo.replace(/<\/(?:TRNAMT|DTPOSTED|TRNTYPE|CURDEF|BALAMT)>/g, "");
  assert.equal(check("\uFEFF" + sgml.replaceAll("\n", "\r\n")).pass, true);
});
test("timestamp offset keeps the local posting date", () =>
  assert.equal(check(qbo.replace("20261228120000", "20261228235959.999[-5:EST]")).pass, true));
test("available balance does not replace ledger balance", () => {
  const text = qbo.replace("</LEDGERBAL>", "</LEDGERBAL><AVAILBAL><BALAMT>5.00</BALAMT></AVAILBAL>");
  assert.equal(check(text).pass, true);
  assert.equal(check(text.replace("<BALAMT>1115.00", "<BALAMT>1114.99")).pass, false);
});
for (const [label, before, after] of [
  ["missing root close", "</OFX>", ""], ["duplicate root", "</OFX>", "</OFX><OFX></OFX>"],
  ["orphan posting", "</BANKTRANLIST>", "</STMTTRN></BANKTRANLIST>"],
  ["duplicate posting start", "<STMTTRN>", "<STMTTRN><STMTTRN>"],
  ["unclosed list", "</BANKTRANLIST>", ""], ["missing ledger", "</LEDGERBAL>", ""],
  ["mismatched leaf", "</TRNAMT>", "</NAME>"], ["broken amount", "-625.00", "-625.00\nbad"],
  ["duplicate empty amount", "<TRNAMT>", "<TRNAMT></TRNAMT><TRNAMT>"],
  ["double currency", "<CURDEF>", "<CURDEF>USD<CURDEF>"],
  ["unknown type", "DEBIT", "OTHER"], ["embedded NUL", "RENT", "R\0ENT"],
  ["duplicate BOM", "OFXHEADER", "\uFEFF\uFEFFOFXHEADER"], ["invalid UTF-8", "RENT", "R\uFFFDENT"],
  ["outside text", "</OFX>", "</OFX>after"]
]) test("reject damaged OFX: " + label, () => {
  assert.ok(qbo.includes(before));
  assert.throws(() => check(qbo.replace(before, after)));
});
for (const day of ["1228", "20260229", "20261301", "20261200", "20261131", "20261228240000",
  "20261228126000", "20261228120060", "20261228120000[zone]"]) {
  test("reject invalid DTPOSTED " + day, () => assert.throws(() => check(qbo.replace("20261228120000", day))));
}
for (const amount of ["", "NaN", "Inf", "1e2", "0x10", ".01", "1.", "12.345", "1,000.00",
  "(625.00)", "625.00-", "--1.00", "+-0.01", "625.00 USD"]) {
  test("strict machine amount " + JSON.stringify(amount), () => {
    assert.throws(() => check(qbo.replace("-625.00", amount)));
    assert.throws(() => check(qbo.replace("1115.00", amount)));
  });
}
test("reject a balanced but empty ledger", () => {
  assert.throws(() => score(meta, [], qbo));
  assert.throws(() => check(qbo.replace(/<STMTTRN>[\s\S]*?<\/STMTTRN>/g, "")));
});
