#!/usr/bin/env node
/**
 * Deterministic verification suite for bank-statement-pdf-quirks:
 * 1. Validates catalog/banks-quirks-55.json schema and regional counts.
 * 2. Regenerates and compares the 20-case synthetic PDF + golden CSV/QBO corpus.
 * 3. Audits raw PDF 1.4 byte structure (header, xref offset, page count, streams, EOF).
 * 4. Proves exact-cent reconciliation using integer minor-unit arithmetic (zero floats).
 */

import { verifyLayout } from "./verify-layouts.mjs";
import { demoSecurity } from "../scripts/pdf-security.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateAll } from "../scripts/generate-synthetic-corpus.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function decimalStringToMinor(str, decimals = 2) {
  const trimmed = String(str).trim();
  const match = /^(-)?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  assert.ok(match, `Invalid decimal string: "${str}"`);
  const sign = match[1] ? -1 : 1;
  const whole = BigInt(match[2]);
  const fracRaw = match[3] ?? "";
  assert.ok(fracRaw.length <= decimals, `Too many fractional digits in "${str}"`);
  const frac = decimals > 0 ? BigInt(fracRaw.padEnd(decimals, "0")) : 0n;
  const scale = 10n ** BigInt(decimals);
  return Number(BigInt(sign) * (whole * scale + frac));
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function verifyCatalog() {
  const catalogPath = path.join(ROOT_DIR, "catalog", "banks-quirks-55.json");
  const raw = fs.readFileSync(catalogPath, "utf8");
  const data = JSON.parse(raw);

  assert.equal(data.summary.total_banks, 55, "summary.total_banks must be 55");
  assert.equal(data.banks.length, 55, "banks array must contain exactly 55 institutions");

  const expectedRegions = { US: 18, UK_EU: 15, UAE_GCC: 8, APAC_CA_AU: 14 };
  const actualRegions = { US: 0, UK_EU: 0, UAE_GCC: 0, APAC_CA_AU: 0 };
  const seenIds = new Set();
  const requiredTags = {
    "uk-barclays-business": "sort_code", "ca-bmo-canada-business": "merchant_continuation",
    "au-commbank-business": "merchant_continuation", "us-brex-cash": "no_running_balance",
    "sg-dbs-business": "mixed_currency_trap", "eu-wise-business": "fee_split"
  };

  const requiredStringFields = [
    "id",
    "bank_name",
    "region",
    "country",
    "currency",
    "account_type",
    "date_format",
    "amount_layout",
    "sign_convention",
    "balance_column_trap",
    "multiline_wrapping_rule",
    "qbo_xero_datev_gotcha"
  ];

  for (const bank of data.banks) {
    assert.ok(!seenIds.has(bank.id), `Duplicate bank id: ${bank.id}`);
    seenIds.add(bank.id);
    assert.equal(new Set(bank.quirk_tags).size, bank.quirk_tags.length);
    if (requiredTags[bank.id]) assert.ok(bank.quirk_tags.includes(requiredTags[bank.id]));
    assert.ok(
      Object.prototype.hasOwnProperty.call(actualRegions, bank.region),
      `Unknown region "${bank.region}" on ${bank.id}`
    );
    actualRegions[bank.region] += 1;

    for (const field of requiredStringFields) {
      assert.equal(typeof bank[field], "string", `${bank.id}.${field} must be string`);
      assert.ok(bank[field].trim().length > 0, `${bank.id}.${field} must be non-empty`);
    }
    assert.ok(
      Array.isArray(bank.quirk_tags) && bank.quirk_tags.length > 0,
      `${bank.id}.quirk_tags must be a non-empty array`
    );
  }

  for (const id of Object.keys(requiredTags)) assert.ok(seenIds.has(id));
  assert.deepEqual(actualRegions, expectedRegions, "Regional bank distribution mismatch");
  console.log("[PASS] Catalog schema verified: 55 banks (US:18, UK_EU:15, UAE_GCC:8, APAC_CA_AU:14).");
}

function verifyPdfBytes(pdfPath, expectedPages, encrypted) {
  const buf = fs.readFileSync(pdfPath);
  const text = buf.toString("latin1");

  assert.ok(text.startsWith("%PDF-1.4\n"), `${pdfPath} must start with %PDF-1.4`);
  assert.ok(text.trimEnd().endsWith("%%EOF"), `${pdfPath} must end with %%EOF`);

  const startxrefMatch = /startxref\n(\d+)\n%%EOF\s*$/.exec(text);
  assert.ok(startxrefMatch, `${pdfPath} missing valid startxref pointer`);
  const xrefOffset = Number.parseInt(startxrefMatch[1], 10);
  const sliceAtXref = buf.subarray(xrefOffset, xrefOffset + 5).toString("ascii");
  assert.equal(
    sliceAtXref,
    "xref\n",
    `${pdfPath} startxref offset ${xrefOffset} does not point to xref table`
  );

  assert.ok(text.includes("/Type /Catalog"), `${pdfPath} missing /Type /Catalog`);
  assert.ok(
    text.includes(`/Count ${expectedPages}`),
    `${pdfPath} missing expected /Count ${expectedPages}`
  );
  const xref = text.slice(xrefOffset).split("\n");
  const count = Number(xref[1].split(" ")[1]);
  assert.equal(xref[2], "0000000000 65535 f ");
  assert.equal(xref[count + 2], "trailer");
  const objects = [null];
  for (let i = 1; i < count; i++) {
    const pos = Number(xref[i + 2].slice(0, 10));
    assert.ok(text.startsWith(i + " 0 obj\n", pos), `Bad xref for object ${i}`);
    objects.push(text.slice(pos, text.indexOf("\nendobj", pos)));
  }
  const trailer = xref[count + 3];
  assert.equal(trailer.includes("/Encrypt"), encrypted);
  const security = encrypted ? demoSecurity() : null;
  if (encrypted) {
    const enc = /\/Encrypt (\d+) 0 R/.exec(trailer);
    assert.ok(enc && trailer.includes(`/ID [<${security.id}> <${security.id}>]`));
    assert.ok(objects[Number(enc[1])].endsWith(security.dictionary));
    assert.match(text, /\/Filter \/Standard \/V 1 \/R 2/);
    assert.doesNotMatch(text, /CEDAR INVOICE|625\.40|statement-demo-2026/);
  }
  const pages = [];
  for (const obj of objects.slice(1)) {
    if (!obj.includes("/Type /Page ")) continue;
    const n = Number(/\/Contents (\d+) 0 R/.exec(obj)[1]);
    const stream = objects[n];
    const len = Number(/\/Length (\d+)/.exec(stream)[1]);
    const start = stream.indexOf("\nstream\n") + 8;
    assert.match(stream.slice(start + len), /^\n?endstream$/);
    const bytes = Buffer.from(stream.slice(start, start + len), "latin1");
    const content = (security ? security.transform(n, bytes) : bytes).toString();
    assert.ok(content.startsWith("BT\n") && content.endsWith("\nET\n"), pdfPath);
    pages.push([...content.matchAll(/^\((.*)\) Tj$/gm)].map(m => m[1]));
  }
  assert.equal(pages.length, expectedPages);
  return pages;
}

function verifyCase(entry) {
  const pdfPath = path.join(ROOT_DIR, entry.pdf);
  const csvPath = path.join(ROOT_DIR, entry.csv);
  const qboPath = path.join(ROOT_DIR, entry.qbo);
  const metaPath = path.join(ROOT_DIR, entry.meta);

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  assert.equal(meta.synthetic_only, true, `${entry.id} must be marked synthetic_only`);

  // 1. PDF byte-level integrity
  assert.equal(meta.id, entry.id);
  assert.match(meta.account_id, /^SYN-/);
  for (const value of [meta.opening_minor, meta.closing_minor, meta.deposits_minor, meta.withdrawals_minor]) {
    assert.ok(Number.isSafeInteger(value));
  }
  const pages = verifyPdfBytes(pdfPath, meta.page_count, entry.id.startsWith("20-"));

  // 2. Golden CSV integer minor-unit reconciliation
  const csvLines = fs
    .readFileSync(csvPath, "utf8")
    .trim()
    .split(/\r?\n/);
  const headers = parseCsvLine(csvLines[0]);
  assert.deepEqual(headers, [
    "date",
    "description",
    "amount_minor",
    "amount_decimal",
    "running_balance_minor",
    "running_balance_decimal",
    "fitid",
    "type"
  ]);

  const txLines = csvLines.slice(1);
  assert.equal(txLines.length, meta.transaction_count, `${entry.id} CSV row count mismatch`);

  let depositsMinor = 0;
  let withdrawalsMinor = 0;
  let running = meta.opening_minor;
  const csvFitIds = [];
  const csvAmounts = [];

  for (const rawLine of txLines) {
    const cols = parseCsvLine(rawLine);
    assert.equal(cols.length, headers.length);
    assert.ok(cols[0] >= meta.period_start && cols[0] <= meta.period_end);
    assert.match(cols[2], /^-?\d+$/);
    assert.match(cols[4], /^-?\d+$/);
    const amountMinor = Number(cols[2]);
    assert.ok(Number.isSafeInteger(amountMinor));
    const amountDecAsMinor = decimalStringToMinor(cols[3], meta.decimals);
    const runningMinor = Number.parseInt(cols[4], 10);
    const runningDecAsMinor = decimalStringToMinor(cols[5], meta.decimals);
    const fitid = cols[6];

    assert.equal(amountMinor, amountDecAsMinor, `${entry.id} amount_minor vs decimal mismatch`);
    running += amountMinor;
    assert.equal(runningMinor, running, `${entry.id} running_balance_minor chain mismatch`);
    assert.equal(runningDecAsMinor, running, `${entry.id} running_balance_decimal mismatch`);

    if (amountMinor >= 0) {
      depositsMinor += amountMinor;
    } else {
      withdrawalsMinor += Math.abs(amountMinor);
    }

    assert.equal(cols[7], amountMinor < 0 ? "DEBIT" : "CREDIT");
    assert.match(fitid, /^[A-Z0-9-]{1,32}$/);
    assert.ok(Number.isSafeInteger(running));
    csvFitIds.push(fitid);
    csvAmounts.push(amountMinor);
  }

  assert.equal(new Set(csvFitIds).size, csvFitIds.length, `${entry.id} duplicate FITID in CSV`);
  assert.equal(depositsMinor, meta.deposits_minor, `${entry.id} deposits_minor mismatch`);
  assert.equal(withdrawalsMinor, meta.withdrawals_minor, `${entry.id} withdrawals_minor mismatch`);
  assert.equal(
    meta.opening_minor + depositsMinor - withdrawalsMinor,
    meta.closing_minor,
    `${entry.id} Opening + Deposits - Withdrawals !== Closing`
  );
  assert.equal(running, meta.closing_minor, `${entry.id} final running balance !== closing`);

  // 3. Golden QBO OFX verification
  const qboText = fs.readFileSync(qboPath, "utf8");
  assert.ok(qboText.startsWith("OFXHEADER:100"), `${entry.id} QBO missing OFXHEADER`);
  assert.ok(qboText.includes("<OFX>") && qboText.includes("</OFX>"), `${entry.id} QBO missing OFX root`);

  assert.ok(qboText.includes(`<CURDEF>${meta.currency}</CURDEF>`));
  assert.ok(qboText.includes(`<ACCTID>${meta.account_id}</ACCTID>`));
  const rows = txLines.map(parseCsvLine);
  assert.deepEqual([...qboText.matchAll(/<DTPOSTED>(\d{8})\d{6}<\/DTPOSTED>/g)].map(m => m[1]),
    rows.map(row => row[0].replaceAll("-", "")));
  assert.deepEqual([...qboText.matchAll(/<TRNTYPE>([A-Z]+)<\/TRNTYPE>/g)].map(m => m[1]),
    rows.map(row => row[7]));
  for (const field of ["NAME", "MEMO"]) {
    const fields = [...qboText.matchAll(new RegExp(`<${field}>([^<]*)</${field}>`, "g"))];
    const names = fields.map(([, value]) => {
      assert.doesNotMatch(value, /[<>"]|&(?!amp;|lt;|gt;|quot;)/);
      return value.replaceAll("&lt;", "<").replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"').replaceAll("&amp;", "&");
    });
    assert.deepEqual(names, rows.map(r => field === "NAME" ? r[1].slice(0, 32) : r[1]));
  }
  verifyLayout(meta, pages, rows, raw => decimalStringToMinor(raw.replaceAll(",", ""), meta.decimals), qboText);

  const trnAmtMatches = [...qboText.matchAll(/<TRNAMT>([^<\n]+)/g)].map((m) =>
    decimalStringToMinor(m[1], meta.decimals)
  );
  const fitIdMatches = [...qboText.matchAll(/<FITID>([^<\n]+)/g)].map((m) => m[1].trim());
  const balAmtMatch = /<BALAMT>([^<\n]+)/.exec(qboText);

  assert.ok(balAmtMatch, `${entry.id} QBO missing <BALAMT>`);
  assert.equal(
    decimalStringToMinor(balAmtMatch[1], meta.decimals),
    meta.closing_minor,
    `${entry.id} QBO <BALAMT> !== closing_minor`
  );
  assert.deepEqual(trnAmtMatches, csvAmounts, `${entry.id} QBO <TRNAMT> list !== CSV`);
  assert.deepEqual(fitIdMatches, csvFitIds, `${entry.id} QBO <FITID> list !== CSV`);
}

function main() {
  verifyCatalog();
  const manifest = generateAll((relative, data) => {
    const file = fs.readFileSync(path.join(ROOT_DIR, relative));
    assert.ok(file.equals(Buffer.from(data)), `Stale artifact: ${relative}. Run npm run generate.`);
  });
  assert.equal(manifest.total_cases, 20);
  assert.equal(manifest.synthetic_only, true);
  assert.deepEqual(manifest.cases.map(c => c.id.slice(0, 2)),
    Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, "0")));

  for (const entry of manifest.cases) {
    verifyCase(entry);
  }

  console.log("[PASS] Rollover, settlement, card totals, currency rejection, continuity, deduplication, SGML, FITID and encrypted streams.");
  console.log(
    `[PASS] All ${manifest.total_cases} synthetic PDFs, golden CSVs, and golden QBO ledgers passed exact-cent reconciliation.`
  );
}

main();
