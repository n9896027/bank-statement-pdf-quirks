import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyPdfBytes } from "./verify-corpus.mjs";
import { verifyLayout } from "./verify-layouts.mjs";
import { printedCents as cents } from "../scripts/statement-fields.mjs";
import { goldenRows } from "../scripts/golden-csv.mjs";

const entries = JSON.parse(readFileSync("corpus/manifest.json")).cases;
const pdf = n => readFileSync(entries[n - 1].pdf);
function fixture(n) {
  const entry = entries[n - 1];
  const meta = JSON.parse(readFileSync(entry.meta));
  const pages = verifyPdfBytes(pdf(n), meta.page_count);
  const rows = goldenRows(readFileSync(entry.csv, "utf8"), meta);
  return {pages, meta, rows, lines: pages.flat()};
}

// Mutate copies in memory. Equal-width edits keep later xref positions valid.
for (const [label, find, replacement] of [
  ["bad header", "%PDF-1.4", "%PDF-1.3"],
  ["wrong cross-reference offset", /startxref\n\d+/, "startxref\n1"],
  ["bad object pointer", /\d{10} 00000 n /, "0000000000 00000 n "],
  ["broken object", "endobj", "endobx"],
  ["duplicate page reference", "/Kids [6 0 R]", "/Kids [5 0 R]"],
  ["non-stream content reference", "/Contents 5 0 R", "/Contents 4 0 R"],
  ["missing length", "/Length ", "/LenXth "],
  ["undersized stream", /\/Length (\d+)/, (_, n) => "/Length " + (Number(n) - 1)],
  ["oversized stream", /\/Length (\d+)/, (_, n) => "/Length " + (Number(n) + 1)],
  ["missing delimiter", "\nstream\n", "\nstrEam\n"],
  ["missing end marker", "endstream", "endstrEam"],
  ["invalid drawing op", ") Tj\n", ") Tq\n"],
  ["unterminated text", "\nET\n", "\nXX\n"],
  ["broken UTF-8", "NORTH RENT", "\xffORTH RENT"],
  ["truncated file", /trailer[\s\S]+$/, ""],
  ["trailing garbage", "%%EOF", "%%EOF\nextra"]
]) test("PDF rejects " + label, () => {
  const text = pdf(21).toString("latin1");
  const damaged = text.replace(find, replacement);
  assert.notEqual(damaged, text);
  assert.throws(() => verifyPdfBytes(Buffer.from(damaged, "latin1"), 1));
});

for (const n of [1, 2, 4, 13, 14, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]) {
  test("printed posting dates, descriptions and signs: case " + n, () => {
    const {pages, meta, rows} = fixture(n);
    verifyLayout(meta, pages, rows, cents, readFileSync(entries[n - 1].qbo, "utf8"));
  });
}

test("03: derive polarity from column positions and carry over the blank date", () => {
  const {rows} = fixture(3);
  const ops = [...pdf(3).toString("latin1").matchAll(/1 0 0 1 (\d+) (\d+) Tm\n\(([^()]*)\) Tj/g)];
  const columns = new Map();
  for (const [, x, y, text] of ops) {
    if (!columns.has(y)) columns.set(y, {});
    columns.get(y)[x] = text;
  }
  const data = [];
  let day;
  for (const row of columns.values()) {
    if (!row[105] || !row[505] || !/^\d/.test(row[505]) || /BALANCE/.test(row[105])) continue;
    if (row[42]) day = row[42].slice(0, 2);
    assert.notEqual(Boolean(row[345]), Boolean(row[425]));
    data.push(["2026-03-" + day, row[105], cents(row[425] || row[345]) * (row[425] ? 1 : -1), cents(row[505])]);
  }
  assert.deepEqual(data, rows.map(r => [r[0], r[1], +r[2], +r[4]]));
});

for (const n of [5, 6, 9]) test("join wrapped memo lines without promoting value dates: case " + n, () => {
  const {lines, rows} = fixture(n);
  const data = [];
  for (const line of lines) {
    if (/^ {12,}\S/.test(line)) {
      data.at(-1)[1] += " " + line.trim();
    } else if (n === 5 && /^\d\d\//.test(line)) {
      const [date, memo, amount] = line.split(/ {2,}/);
      data.push(["2026-05-" + date.slice(3, 5), memo, cents(amount)]);
    } else if (n === 6 && /^\d\d\//.test(line)) {
      const [, day, memo, debit, credit, balance] = /^(\d\d)\/06\/2026 \S+ (.+?) +([\d,.]+) +([\d,.]+) +([\d,.]+) CR$/.exec(line);
      assert.equal(cents(balance), +rows[data.length][4]);
      data.push(["2026-06-" + day, memo, cents(credit) - cents(debit)]);
    } else if (n === 9 && /^\d\d\./.test(line)) {
      const [, day, memo, amount, side] = /^(\d\d)\.09\.2026 \S+ (.+?) +([\d,.]+) ([SH])$/.exec(line);
      data.push(["2026-09-" + day, memo, cents(amount, true) * (side === "S" ? -1 : 1)]);
    }
  }
  assert.deepEqual(data, rows.map(r => [r[0], r[1], +r[2]]));
});

for (const n of [7, 8, 10]) test("exclude summaries, page furniture and carryovers: case " + n, () => {
  const {lines, rows, meta} = fixture(n);
  const data = [];
  let prior = meta.opening_minor;
  for (const line of lines) {
    const match = /^(?:07\/(\d\d)\/2026|(\d\d) Aug|(\d\d) Oct 2026) +(.+?) +(-?[\d,.]+) +([\d,.]+)(?: CR)?$/.exec(line);
    if (!match) continue;
    const [, july, august, october, name, amount, running] = match;
    const balance = cents(running);
    const delta = balance - prior;
    assert.equal(cents(amount), n === 8 ? Math.abs(delta) : delta);
    data.push(["2026-" + (july ? "07-" + july : august ? "08-" + august : "10-" + october), name, delta]);
    prior = balance;
  }
  assert.deepEqual(data, rows.map(r => [r[0], r[1], +r[2]]));
  assert.equal(prior, meta.closing_minor);
});
