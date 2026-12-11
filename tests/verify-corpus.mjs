#!/usr/bin/env node
/**
 * Deterministic verification suite for bank-statement-pdf-quirks:
 * 1. Validates catalog/banks-quirks-55.json schema and regional counts.
 * 2. Regenerates the 12-case synthetic PDF + golden CSV/QBO corpus.
 * 3. Audits raw PDF 1.4 byte structure (header, xref offset, page count, streams, EOF).
 * 4. Proves exact-cent reconciliation using integer minor-unit arithmetic (zero floats).
 */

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

  assert.deepEqual(actualRegions, expectedRegions, "Regional bank distribution mismatch");
  console.log("[PASS] Catalog schema verified: 55 banks (US:18, UK_EU:15, UAE_GCC:8, APAC_CA_AU:14).");
}

function verifyPdfBytes(pdfPath, expectedPages) {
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
  assert.ok(text.includes("BT\n") && text.includes("\nET\n"), `${pdfPath} missing text stream`);
}

function verifyCase(entry) {
  const pdfPath = path.join(ROOT_DIR, entry.pdf);
  const csvPath = path.join(ROOT_DIR, entry.csv);
  const qboPath = path.join(ROOT_DIR, entry.qbo);
  const metaPath = path.join(ROOT_DIR, entry.meta);

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  assert.equal(meta.synthetic_only, true, `${entry.id} must be marked synthetic_only`);

  // 1. PDF byte-level integrity
  verifyPdfBytes(pdfPath, meta.page_count);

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
    const amountMinor = Number.parseInt(cols[2], 10);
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
  const manifest = generateAll();
  assert.ok(manifest.total_cases >= 12, "Corpus must contain at least 12 synthetic cases");

  for (const entry of manifest.cases) {
    verifyCase(entry);
  }

  console.log(
    `[PASS] All ${manifest.total_cases} synthetic PDFs, golden CSVs, and golden QBO ledgers passed exact-cent reconciliation.`
  );
}

main();
