#!/usr/bin/env node
/**
 * Zero-dependency synthetic bank statement corpus generator.
 * Produces 30 structurally valid PDF 1.4 statements containing deliberate
 * real-world layout traps alongside exact-cent golden CSV, QBO, and metadata files.
 *
 * Account identifiers and transactions are fictional. Brand names describe layout families.
 */

import { csvText } from "./golden-csv.mjs";
import { statementDate } from "./statement-fields.mjs";
import { extendedCases } from "./extended-cases.mjs";
import { demoSecurity } from "./pdf-security.mjs";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function escapePdfText(str) {
  return String(str)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

/**
 * Build a minimal, spec-compliant PDF 1.4 byte buffer with valid xref offsets.
 * Each page is an array of { x, y, text, size?, font? } drawing ops.
 */
function buildPdfDocument(pages, title, encrypted) {
  const security = encrypted ? demoSecurity() : null;
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  // Reserve obj 1 (Catalog) and obj 2 (Pages)
  addObj(""); // 1
  addObj(""); // 2
  const fontRegularId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>"
  );
  const fontBoldId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold >>"
  );

  const pageIds = [];
  for (const ops of pages) {
    const lines = ["BT"];
    for (const op of ops) {
      const fontRef = op.bold ? "/F2" : "/F1";
      const fontSize = op.size ?? 9;
      lines.push(`${fontRef} ${fontSize} Tf`);
      lines.push(`1 0 0 1 ${op.x} ${op.y} Tm`);
      lines.push(`(${escapePdfText(op.text)}) Tj`);
    }
    lines.push("ET");
    const plain = Buffer.from(lines.join("\n") + "\n");
    const stream = security ? security.transform(objects.length + 1, plain) : plain;
    const contentId = addObj(Buffer.concat([
      Buffer.from(`<< /Length ${stream.length} >>\nstream\n`), stream,
      Buffer.from(security ? "\nendstream" : "endstream")
    ]));
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  const infoId = security ? null : addObj(
    `<< /Title (${escapePdfText(title)}) /Producer (bank-statement-pdf-quirks synthetic generator) >>`
  );

  const trailerFields = security
    ? `/Encrypt ${addObj(security.dictionary)} 0 R /ID [<${security.id}> <${security.id}>]`
    : `/Info ${infoId} 0 R`;

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks = [];
  const offsets = [0];
  let cursor = 0;

  const pushStr = (s) => {
    const buf = Buffer.from(s, "utf8");
    chunks.push(buf);
    cursor += buf.length;
  };

  pushStr("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

  for (let i = 0; i < objects.length; i++) {
    offsets.push(cursor);
    const objNum = i + 1;
    pushStr(`${objNum} 0 obj\n`);
    pushStr(objects[i]);
    pushStr("\nendobj\n");
  }

  const xrefStart = cursor;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr("0000000000 65535 f \n");
  for (let i = 1; i < offsets.length; i++) {
    const padded = String(offsets[i]).padStart(10, "0");
    pushStr(`${padded} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailerFields} >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  return Buffer.concat(chunks);
}

function formatMinorDecimal(minor, decimals = 2, opts = {}) {
  const { european = false, signed = true, thousands = false } = opts;
  const neg = minor < 0;
  if (!Number.isSafeInteger(minor)) throw new RangeError("Unsafe minor units");
  const abs = BigInt(Math.abs(minor));
  const scale = 10n ** BigInt(decimals);
  const whole = abs / scale;
  const frac = decimals > 0 ? String(abs % scale).padStart(decimals, "0") : "";
  let wholeStr = String(whole);
  if (thousands) {
    const sep = european ? "." : ",";
    wholeStr = wholeStr.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  }
  const decSep = european ? "," : ".";
  const num = decimals > 0 ? `${wholeStr}${decSep}${frac}` : wholeStr;
  if (!signed) return num;
  return neg ? `-${num}` : num;
}

function makeFitId(accountId, dateIso, amountMinor, occIndex) {
  const payload = `${accountId}|${dateIso}|${amountMinor}|${occIndex}`;
  const hash = crypto.createHash("sha256").update(payload).digest("hex").slice(0, 12).toUpperCase();
  return `${dateIso.replace(/-/g, "")}-${hash}-${occIndex}`;
}

export function buildGoldenCsv(spec) {
  const decimals = spec.decimals ?? 2;
  const header = [
    "date",
    "description",
    "amount_minor",
    "amount_decimal",
    "running_balance_minor",
    "running_balance_decimal",
    "fitid",
    "type"
  ].join(",");

  let running = spec.opening_minor;
  const occMap = new Map();
  const rows = [header];

  for (const tx of spec.transactions) {
    if (statementDate(tx.date, spec.period_start, spec.period_end) !== tx.date) throw Error("Expected ISO date");
    if (!Number.isSafeInteger(tx.amount_minor)) throw RangeError("Invalid posting amount");
    running += tx.amount_minor;
    const key = `${tx.date}|${tx.amount_minor}`;
    const occ = (occMap.get(key) ?? 0) + 1;
    occMap.set(key, occ);
    const fitid = makeFitId(spec.account_id, tx.date, tx.amount_minor, occ);
    const txType = tx.amount_minor >= 0 ? "CREDIT" : "DEBIT";
    rows.push(
      [
        tx.date,
        csvText(tx.description),
        String(tx.amount_minor),
        formatMinorDecimal(tx.amount_minor, decimals, { signed: true }),
        String(running),
        formatMinorDecimal(running, decimals, { signed: true }),
        fitid,
        txType
      ].join(",")
    );
  }

  return rows.join("\n") + "\n";
}

function escapeSgml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function buildGoldenQbo(spec) {
  const decimals = spec.decimals ?? 2;
  const occMap = new Map();
  const dtStart = spec.period_start.replace(/-/g, "") + "000000";
  const dtEnd = spec.period_end.replace(/-/g, "") + "235959";
  const isCard = spec.account_type === "CREDITCARD";

  const stmts = spec.transactions.map((tx) => {
    const key = `${tx.date}|${tx.amount_minor}`;
    const occ = (occMap.get(key) ?? 0) + 1;
    occMap.set(key, occ);
    const fitid = makeFitId(spec.account_id, tx.date, tx.amount_minor, occ);
    const trnType = tx.amount_minor >= 0 ? "CREDIT" : "DEBIT";
    const dtPosted = tx.date.replace(/-/g, "") + "120000";
    const amt = formatMinorDecimal(tx.amount_minor, decimals, { signed: true });
    const name = escapeSgml(tx.description.slice(0, 32));
    const memo = escapeSgml(tx.description);
    return [
      "          <STMTTRN>",
      `            <TRNTYPE>${trnType}</TRNTYPE>`,
      `            <DTPOSTED>${dtPosted}</DTPOSTED>`,
      `            <TRNAMT>${amt}</TRNAMT>`,
      `            <FITID>${fitid}</FITID>`,
      `            <NAME>${name}</NAME>`,
      `            <MEMO>${memo}</MEMO>`,
      "          </STMTTRN>"
    ].join("\n");
  });

  const closingDec = formatMinorDecimal(spec.closing_minor, decimals, { signed: true });
  const acctSection = isCard
    ? [
        "        <CCACCTFROM>",
        `          <ACCTID>${spec.account_id}</ACCTID>`,
        "        </CCACCTFROM>"
      ].join("\n")
    : [
        "        <BANKACCTFROM>",
        "          <BANKID>000000000</BANKID>",
        `          <ACCTID>${spec.account_id}</ACCTID>`,
        "          <ACCTTYPE>CHECKING</ACCTTYPE>",
        "        </BANKACCTFROM>"
      ].join("\n");

  const msgWrapOpen = isCard ? "  <CREDITCARDMSGSRSV1>\n    <CCSTMTTRNRS>\n      <TRNUID>1001</TRNUID>\n      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>\n      <CCSTMTRS>" : "  <BANKMSGSRSV1>\n    <STMTTRNRS>\n      <TRNUID>1001</TRNUID>\n      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>\n      <STMTRS>";
  const msgWrapClose = isCard ? "      </CCSTMTRS>\n    </CCSTMTTRNRS>\n  </CREDITCARDMSGSRSV1>" : "      </STMTRS>\n    </STMTTRNRS>\n  </BANKMSGSRSV1>";

  return [
    "OFXHEADER:100",
    "DATA:OFXSGML",
    "VERSION:102",
    "SECURITY:NONE",
    "ENCODING:USASCII",
    "CHARSET:1252",
    "COMPRESSION:NONE",
    "OLDFILEUID:NONE",
    "NEWFILEUID:NONE",
    "",
    "<OFX>",
    "  <SIGNONMSGSRSV1>",
    "    <SONRS>",
    "      <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>",
    `      <DTSERVER>${dtEnd}</DTSERVER>`,
    "      <LANGUAGE>ENG</LANGUAGE>",
    "      <INTU.BID>3000</INTU.BID>",
    "    </SONRS>",
    "  </SIGNONMSGSRSV1>",
    msgWrapOpen,
    `        <CURDEF>${spec.currency}</CURDEF>`,
    acctSection,
    "        <BANKTRANLIST>",
    `          <DTSTART>${dtStart}</DTSTART>`,
    `          <DTEND>${dtEnd}</DTEND>`,
    ...stmts,
    "        </BANKTRANLIST>",
    "        <LEDGERBAL>",
    `          <BALAMT>${closingDec}</BALAMT>`,
    `          <DTASOF>${dtEnd}</DTASOF>`,
    "        </LEDGERBAL>",
    msgWrapClose,
    "</OFX>",
    ""
  ].join("\n");
}

function buildTextLinesPage(lines, startY = 740, lineStep = 14) {
  return lines.map((entry, idx) => {
    if (typeof entry === "string") {
      return { x: 42, y: startY - idx * lineStep, text: entry, size: 9, bold: false };
    }
    return {
      x: entry.x ?? 42,
      y: entry.y ?? startY - idx * lineStep,
      text: entry.text,
      size: entry.size ?? 9,
      bold: Boolean(entry.bold)
    };
  });
}

function defineSyntheticCases() {
  return [
    {
      id: "01-year-rollover-dec-jan",
      title: "Synthetic Case 01 - Year-Rollover Dec-to-Jan (MM/DD Omitted Year)",
      bank_style: "US Business Checking (Chase-style)",
      account_id: "SYN-US-0001",
      account_type: "CHECKING",
      currency: "USD",
      decimals: 2,
      period_start: "2025-12-16",
      period_end: "2026-01-15",
      opening_minor: 1500000,
      quirks_tested: ["year_rollover", "unsigned_sections"],
      transactions: [
        { date: "2025-12-28", description: "STRIPE PAYOUT MERCH-8812", amount_minor: 425050 },
        { date: "2025-12-30", description: "AWS CLOUD SERVICES US-EAST", amount_minor: -112075 },
        { date: "2026-01-02", description: "ACME CLIENT WIRE INV-904", amount_minor: 890000 },
        { date: "2026-01-05", description: "GUSTO PAYROLL TAX DEBIT", amount_minor: -345025 }
      ],
      renderPages(spec) {
        return [
          buildTextLinesPage([
            { text: "NORTHWIND BUSINESS BANK - SYNTHETIC STATEMENT", bold: true, size: 11 },
            "Account: XXXX-0001 | Period: December 16, 2025 through January 15, 2026",
            "Beginning Balance: $15,000.00   Ending Balance: $23,579.50",
            "------------------------------------------------------------------------",
            { text: "DEPOSITS AND ADDITIONS", bold: true },
            "DATE   DESCRIPTION                                             AMOUNT",
            "12/28  STRIPE PAYOUT MERCH-8812                              4,250.50",
            "01/02  ACME CLIENT WIRE INV-904                              8,900.00",
            "Total Deposits and Additions                                13,150.50",
            "",
            { text: "ELECTRONIC WITHDRAWALS", bold: true },
            "DATE   DESCRIPTION                                             AMOUNT",
            "12/30  AWS CLOUD SERVICES US-EAST                            1,120.75",
            "01/05  GUSTO PAYROLL TAX DEBIT                               3,450.25",
            "Total Electronic Withdrawals                                 4,571.00"
          ])
        ];
      }
    },
    {
      id: "02-unsigned-section-headers",
      title: "Synthetic Case 02 - Unsigned Section Headers (Deposits vs Withdrawals)",
      bank_style: "US Commercial Checking (BofA-style)",
      account_id: "SYN-US-0002",
      account_type: "CHECKING",
      currency: "USD",
      decimals: 2,
      period_start: "2026-02-01",
      period_end: "2026-02-28",
      opening_minor: 2845010,
      quirks_tested: ["unsigned_sections", "subtotal_rows"],
      transactions: [
        { date: "2026-02-03", description: "MERCHANT BATCH DEPOSIT 4401", amount_minor: 612000 },
        { date: "2026-02-11", description: "CUSTOMER ACH REMITTANCE INV-221", amount_minor: 334090 },
        { date: "2026-02-14", description: "OFFICE LEASE COMMERCIAL PMT", amount_minor: -420000 },
        { date: "2026-02-22", description: "MONTHLY TREASURY SERVICE FEE", amount_minor: -3500 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "APEX HARBOR BANK - BUSINESS ADVANTAGE (SYNTHETIC)", bold: true, size: 11 },
            "Statement Period: 02/01/2026 - 02/28/2026 | Account: XXXX-0002",
            "Beginning balance on February 1, 2026: 28,450.10",
            "Ending balance on February 28, 2026:   33,676.00",
            "========================================================================",
            { text: "Deposits and other credits", bold: true },
            "02/03/26  MERCHANT BATCH DEPOSIT 4401                        6,120.00",
            "02/11/26  CUSTOMER ACH REMITTANCE INV-221                    3,340.90",
            "Total deposits and other credits                             9,460.90",
            "",
            { text: "Withdrawals and other debits", bold: true },
            "02/14/26  OFFICE LEASE COMMERCIAL PMT                        4,200.00",
            "Total withdrawals and other debits                           4,200.00",
            "",
            { text: "Service fees", bold: true },
            "02/22/26  MONTHLY TREASURY SERVICE FEE                          35.00",
            "Total service fees                                              35.00"
          ])
        ];
      }
    },
    {
      id: "03-dual-debit-credit-columns",
      title: "Synthetic Case 03 - Dual Debit/Credit Columns (Coordinate-Dependent Sign)",
      bank_style: "UK/CA Dual-Column Checking",
      account_id: "SYN-UK-0003",
      account_type: "CHECKING",
      currency: "GBP",
      decimals: 2,
      period_start: "2026-03-01",
      period_end: "2026-03-31",
      opening_minor: 920045,
      quirks_tested: ["dual_columns", "ditto_date_omission"],
      transactions: [
        { date: "2026-03-04", description: "FASTER PMT CLIENT ALPHA LTD", amount_minor: 450000 },
        { date: "2026-03-04", description: "DD CLOUDFLARE LONDON", amount_minor: -18520 },
        { date: "2026-03-12", description: "BP LEGAL COUNSEL LLP", amount_minor: -125000 },
        { date: "2026-03-25", description: "CR VAT REFUND HMRC", amount_minor: 64075 }
      ],
      renderPages() {
        const ops = [
          { x: 42, y: 740, text: "MERIDIAN COMMERCIAL BANK UK - SYNTHETIC GBP LEDGER", size: 11, bold: true },
          { x: 42, y: 724, text: "Period: 01 Mar 2026 to 31 Mar 2026 | Sort Code: 00-00-00 | Acct: 00000003" },
          { x: 42, y: 700, text: "Date", bold: true },
          { x: 105, y: 700, text: "Description", bold: true },
          { x: 345, y: 700, text: "Paid Out", bold: true },
          { x: 425, y: 700, text: "Paid In", bold: true },
          { x: 505, y: 700, text: "Balance", bold: true },
          { x: 42, y: 682, text: "01 Mar" },
          { x: 105, y: 682, text: "OPENING BALANCE" },
          { x: 505, y: 682, text: "9,200.45" },
          { x: 42, y: 664, text: "04 Mar" },
          { x: 105, y: 664, text: "FASTER PMT CLIENT ALPHA LTD" },
          { x: 425, y: 664, text: "4,500.00" },
          { x: 505, y: 664, text: "13,700.45" },
          { x: 42, y: 646, text: "" },
          { x: 105, y: 646, text: "DD CLOUDFLARE LONDON" },
          { x: 345, y: 646, text: "185.20" },
          { x: 505, y: 646, text: "13,515.25" },
          { x: 42, y: 628, text: "12 Mar" },
          { x: 105, y: 628, text: "BP LEGAL COUNSEL LLP" },
          { x: 345, y: 628, text: "1,250.00" },
          { x: 505, y: 628, text: "12,265.25" },
          { x: 42, y: 610, text: "25 Mar" },
          { x: 105, y: 610, text: "CR VAT REFUND HMRC" },
          { x: 425, y: 610, text: "640.75" },
          { x: 505, y: 610, text: "12,906.00" },
          { x: 42, y: 588, text: "31 Mar" },
          { x: 105, y: 588, text: "CLOSING BALANCE", bold: true },
          { x: 505, y: 588, text: "12,906.00", bold: true }
        ];
        return [ops];
      }
    },
    {
      id: "04-trailing-minus-signs",
      title: "Synthetic Case 04 - Trailing Minus Signs & Parenthesized Negatives",
      bank_style: "Legacy Core Mainframe (US Bank / Citizens hybrid)",
      account_id: "SYN-US-0004",
      account_type: "CHECKING",
      currency: "USD",
      decimals: 2,
      period_start: "2026-04-01",
      period_end: "2026-04-30",
      opening_minor: 500000,
      quirks_tested: ["trailing_minus", "parentheses_negative"],
      transactions: [
        { date: "2026-04-03", description: "CLIENT RETAINER ACH DEPOSIT", amount_minor: 325000 },
        { date: "2026-04-08", description: "SOFTWARE SUBSCRIPTION DEBIT", amount_minor: -124560 },
        { date: "2026-04-15", description: "WIRE TRANSFER FEE ADJUSTMENT", amount_minor: -32000 },
        { date: "2026-04-24", description: "EQUIPMENT VENDOR ACH", amount_minor: -89940 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "HEARTLAND LEGACY BANK - SYNTHETIC STATEMENT", bold: true, size: 11 },
            "Statement Cycle: Apr 01, 2026 - Apr 30, 2026 | Acct: XXXX-0004",
            "Previous Balance: 5,000.00   Current Balance: 5,785.00",
            "------------------------------------------------------------------------",
            "DATE     DESCRIPTION                                       AMOUNT",
            "Apr 03   CLIENT RETAINER ACH DEPOSIT                     3,250.00",
            "Apr 08   SOFTWARE SUBSCRIPTION DEBIT                     1,245.60-",
            "Apr 15   WIRE TRANSFER FEE ADJUSTMENT                     (320.00)",
            "Apr 24   EQUIPMENT VENDOR ACH                              899.40-",
            "------------------------------------------------------------------------",
            "Ending Balance as of Apr 30, 2026                        5,785.00"
          ])
        ];
      }
    },
    {
      id: "05-multiline-ach-swift-memos",
      title: "Synthetic Case 05 - Multi-Line ACH/SWIFT Memos With Embedded Dates",
      bank_style: "Commercial Treasury Wire/ACH",
      account_id: "SYN-US-0005",
      account_type: "CHECKING",
      currency: "USD",
      decimals: 2,
      period_start: "2026-05-01",
      period_end: "2026-05-31",
      opening_minor: 4100000,
      quirks_tested: ["multiline_memo", "embedded_memo_dates"],
      transactions: [
        { date: "2026-05-04", description: "FEDWIRE CREDIT ORIG: HELIOS SUPPLY AG REF 20260503-8821 VALUE 05/03/2026", amount_minor: 1450000 },
        { date: "2026-05-11", description: "ACH DEBIT ORIG CO NAME: VANGUARD PAYROLL CO ENTRY DESCR: PAYROLL EFF DATE 05/10/2026 TRACE 091000019283746", amount_minor: -982550 },
        { date: "2026-05-19", description: "SWIFT OUTBOUND BENEFICIARY: NORDIC DESIGN GMBH INV 05/15/2026 FEE INCLUDED", amount_minor: -321000 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "CONTINENTAL TREASURY BANK - SYNTHETIC COMMERCIAL LEDGER", bold: true, size: 11 },
            "Period: 05/01/2026 - 05/31/2026 | Account: XXXX-0005",
            "Opening Balance: 41,000.00 | Closing Balance: 42,464.50",
            "------------------------------------------------------------------------",
            "DATE        DESCRIPTION                                     AMOUNT",
            "05/04/2026  FEDWIRE CREDIT ORIG: HELIOS SUPPLY AG        14,500.00",
            "            REF 20260503-8821",
            "            VALUE 05/03/2026",
            "05/11/2026  ACH DEBIT ORIG CO NAME: VANGUARD PAYROLL     -9,825.50",
            "            CO ENTRY DESCR: PAYROLL",
            "            EFF DATE 05/10/2026",
            "            TRACE 091000019283746",
            "05/19/2026  SWIFT OUTBOUND BENEFICIARY: NORDIC DESIGN    -3,210.00",
            "            GMBH INV 05/15/2026 FEE INCLUDED"
          ])
        ];
      }
    },
    {
      id: "06-uae-bilingual-mixed-headers",
      title: "Synthetic Case 06 - UAE Bilingual Mixed Headers & Zero Placeholders",
      bank_style: "UAE Corporate Banking (ENBD / ADCB hybrid)",
      account_id: "SYN-AE-0006",
      account_type: "CHECKING",
      currency: "AED",
      decimals: 2,
      period_start: "2026-06-01",
      period_end: "2026-06-30",
      opening_minor: 8500000,
      quirks_tested: ["rtl_mixed_headers", "zero_placeholder_trap", "dual_columns"],
      transactions: [
        { date: "2026-06-03", description: "UAEFTS INWARD REMITTANCE DUBAI TRADING LLC", amount_minor: 2400000 },
        { date: "2026-06-09", description: "DEWA UTILITY AUTOPAY REF 882104", amount_minor: -185050 },
        { date: "2026-06-18", description: "UAEFTS TRANSFER FEE + 5% VAT", amount_minor: -1050 },
        { date: "2026-06-27", description: "WPS SALARY DISBURSEMENT JUNE", amount_minor: -3150000 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "GULF HORIZON CORPORATE BANK UAE  |  [AR-HEADER-RTL-BLOCK]", bold: true, size: 10 },
            "Account: AE00-0000-0000-0006 | Currency: AED | Period: 01/06/2026 - 30/06/2026",
            "Opening Balance: 85,000.00 CR  |  Closing Balance: 75,639.00 CR",
            "------------------------------------------------------------------------",
            "TXN DATE   VAL DATE   NARRATIVE                  DEBIT     CREDIT    BALANCE",
            "03/06/2026 03/06/2026 UAEFTS INWARD REMITTANCE    0.00  24,000.00 109,000.00 CR",
            "                      DUBAI TRADING LLC",
            "09/06/2026 09/06/2026 DEWA UTILITY AUTOPAY    1,850.50       0.00 107,149.50 CR",
            "                      REF 882104",
            "18/06/2026 18/06/2026 UAEFTS TRANSFER FEE        10.50       0.00 107,139.00 CR",
            "                      + 5% VAT",
            "27/06/2026 27/06/2026 WPS SALARY DISBURSEMENT 31,500.00      0.00  75,639.00 CR",
            "                      JUNE"
          ])
        ];
      }
    },
    {
      id: "07-running-balance-trap-rows",
      title: "Synthetic Case 07 - Running Balance Trap & Daily Ending Balance Table",
      bank_style: "US Daily-Balance Snapshot Trap",
      account_id: "SYN-US-0007",
      account_type: "CHECKING",
      currency: "USD",
      decimals: 2,
      period_start: "2026-07-01",
      period_end: "2026-07-31",
      opening_minor: 1200000,
      quirks_tested: ["balance_trap", "tight_amount_balance_spacing"],
      transactions: [
        { date: "2026-07-05", description: "SHOPIFY PAYOUT #7721", amount_minor: 285000 },
        { date: "2026-07-12", description: "UPS FREIGHT SHIPPING", amount_minor: -64025 },
        { date: "2026-07-20", description: "META ADS BILLING", amount_minor: -150000 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "PACIFIC COMMERCE BANK - SYNTHETIC LEDGER", bold: true, size: 11 },
            "Period: 07/01/2026 - 07/31/2026 | Acct: XXXX-0007",
            "Beginning Balance: 12,000.00 | Ending Balance: 12,709.75",
            "------------------------------------------------------------------------",
            "DATE       DESCRIPTION                            AMOUNT     BALANCE",
            "07/05/2026 SHOPIFY PAYOUT #7721                  2,850.00   14,850.00",
            "07/12/2026 UPS FREIGHT SHIPPING                   -640.25   14,209.75",
            "07/20/2026 META ADS BILLING                     -1,500.00   12,709.75",
            "",
            { text: "DAILY ENDING BALANCE SUMMARY (DO NOT IMPORT AS TRANSACTIONS)", bold: true },
            "07/05  14,850.00      07/12  14,209.75      07/20  12,709.75",
            "07/31  12,709.75"
          ])
        ];
      }
    },
    {
      id: "08-brought-carried-forward-rows",
      title: "Synthetic Case 08 - Multi-Page Brought/Carried Forward Rows",
      bank_style: "UK/HK/AU Page-Break Forwarded Balances",
      account_id: "SYN-HK-0008",
      account_type: "CHECKING",
      currency: "AUD",
      decimals: 2,
      period_start: "2026-08-01",
      period_end: "2026-08-31",
      opening_minor: 1800000,
      quirks_tested: ["carried_forward", "cr_dr_balance_suffix", "multi_page"],
      transactions: [
        { date: "2026-08-03", description: "OSKO DEPOSIT SYDNEY RETAIL PTY", amount_minor: 520000 },
        { date: "2026-08-10", description: "BPAY ATO BAS PAYMENT", amount_minor: -310050 },
        { date: "2026-08-19", description: "DIRECT ENTRY WAREHOUSE RENT", amount_minor: -245000 },
        { date: "2026-08-26", description: "OSKO DEPOSIT MELBOURNE CLIENT", amount_minor: 195050 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "SOUTHERN CROSS BUSINESS BANK AU - PAGE 1 OF 2 (SYNTHETIC)", bold: true, size: 10 },
            "Period: 01 Aug 2026 - 31 Aug 2026 | Acct: XXXX-0008 | Currency: AUD",
            "------------------------------------------------------------------------",
            "DATE     DETAILS                        DEBIT      CREDIT       BALANCE",
            "01 Aug   BALANCE BROUGHT FORWARD                             18,000.00 CR",
            "03 Aug   OSKO DEPOSIT SYDNEY RETAIL PTY           5,200.00   23,200.00 CR",
            "10 Aug   BPAY ATO BAS PAYMENT         3,100.50               20,099.50 CR",
            "10 Aug   BALANCE CARRIED FORWARD                             20,099.50 CR"
          ]),
          buildTextLinesPage([
            { text: "SOUTHERN CROSS BUSINESS BANK AU - PAGE 2 OF 2 (SYNTHETIC)", bold: true, size: 10 },
            "Period: 01 Aug 2026 - 31 Aug 2026 | Acct: XXXX-0008 | Currency: AUD",
            "------------------------------------------------------------------------",
            "DATE     DETAILS                        DEBIT      CREDIT       BALANCE",
            "11 Aug   BALANCE BROUGHT FORWARD                             20,099.50 CR",
            "19 Aug   DIRECT ENTRY WAREHOUSE RENT  2,450.00               17,649.50 CR",
            "26 Aug   OSKO DEPOSIT MELBOURNE CLIENT            1,950.50   19,600.00 CR",
            "31 Aug   CLOSING BALANCE                                     19,600.00 CR"
          ])
        ];
      }
    },
    {
      id: "09-european-datev-comma-sh",
      title: "Synthetic Case 09 - European DATEV Decimal Comma & Soll/Haben Polarity",
      bank_style: "German DATEV Kontoauszug (Sparkasse / Deutsche Bank)",
      account_id: "SYN-DE-0009",
      account_type: "CHECKING",
      currency: "EUR",
      decimals: 2,
      period_start: "2026-09-01",
      period_end: "2026-09-30",
      opening_minor: 1425075,
      quirks_tested: ["european_decimal", "datev_sh_polarity"],
      transactions: [
        { date: "2026-09-02", description: "SEPA-UEBERWEISUNG KUNDE BERLIN GMBH RE-2026-88", amount_minor: 485025 },
        { date: "2026-09-11", description: "SEPA-LASTSCHRIFT HETZNER ONLINE GMBH", amount_minor: -125050 },
        { date: "2026-09-21", description: "FINANZAMT UMSATZSTEUER VORAUSZAHLUNG", amount_minor: -210000 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "RHEINLAND FIRMENBANK DE - KONTOAUSZUG (SYNTHETIC DATEV)", bold: true, size: 10 },
            "IBAN: DE00000000000000000009 | Zeitraum: 01.09.2026 - 30.09.2026 | EUR",
            "Alter Kontostand am 01.09.2026:                            14.250,75 H",
            "------------------------------------------------------------------------",
            "BUCHUNG    WERT       VERWENDUNGSZWECK                      BETRAG S/H",
            "02.09.2026 02.09.2026 SEPA-UEBERWEISUNG KUNDE BERLIN GMBH  4.850,25 H",
            "                      RE-2026-88",
            "11.09.2026 11.09.2026 SEPA-LASTSCHRIFT HETZNER ONLINE GMBH 1.250,50 S",
            "21.09.2026 21.09.2026 FINANZAMT UMSATZSTEUER VORAUSZAHLUNG 2.100,00 S",
            "------------------------------------------------------------------------",
            "Neuer Kontostand am 30.09.2026:                            15.750,50 H"
          ])
        ];
      }
    },
    {
      id: "10-multi-page-repeated-headers-footers",
      title: "Synthetic Case 10 - 3-Page Repeated Headers, Footers & Disclaimer Noise",
      bank_style: "Corporate Multi-Page Report",
      account_id: "SYN-SG-0010",
      account_type: "CHECKING",
      currency: "SGD",
      decimals: 2,
      period_start: "2026-10-01",
      period_end: "2026-10-31",
      opening_minor: 3000000,
      quirks_tested: ["repeated_headers", "multi_page", "footer_disclaimer_noise"],
      transactions: [
        { date: "2026-10-02", description: "FAST CREDIT LION CITY LOGISTICS", amount_minor: 750000 },
        { date: "2026-10-08", description: "GIRO DEBIT SINGTEL BUSINESS", amount_minor: -42000 },
        { date: "2026-10-14", description: "PAYNOW CORPORATE SUPPLIER ONE", amount_minor: -238050 },
        { date: "2026-10-21", description: "FAST CREDIT MARINA VENTURES", amount_minor: 410050 },
        { date: "2026-10-28", description: "GIRO DEBIT CPF BOARD CONTRIBUTION", amount_minor: -615000 }
      ],
      renderPages() {
        const makeHeader = (p) => [
          { text: `STRAITS CORPORATE BANK SG - SYNTHETIC STATEMENT (PAGE ${p} OF 3)`, bold: true, size: 10 },
          "Account: SG-000-0010 | Currency: SGD | Period: 01 Oct 2026 - 31 Oct 2026",
          "DATE        DESCRIPTION                             AMOUNT      BALANCE",
          "------------------------------------------------------------------------"
        ];
        const footer = [
          "------------------------------------------------------------------------",
          "Notice: Report discrepancies within 14 days. Minimum fee SGD 10.00 applies."
        ];
        return [
          buildTextLinesPage([
            ...makeHeader(1),
            "01 Oct 2026 OPENING BALANCE                                   30,000.00",
            "02 Oct 2026 FAST CREDIT LION CITY LOGISTICS       7,500.00    37,500.00",
            "08 Oct 2026 GIRO DEBIT SINGTEL BUSINESS            -420.00    37,080.00",
            ...footer
          ]),
          buildTextLinesPage([
            ...makeHeader(2),
            "14 Oct 2026 PAYNOW CORPORATE SUPPLIER ONE        -2,380.50    34,699.50",
            "21 Oct 2026 FAST CREDIT MARINA VENTURES           4,100.50    38,800.00",
            ...footer
          ]),
          buildTextLinesPage([
            ...makeHeader(3),
            "28 Oct 2026 GIRO DEBIT CPF BOARD CONTRIBUTION    -6,150.00    32,650.00",
            "31 Oct 2026 CLOSING BALANCE                                   32,650.00",
            ...footer
          ])
        ];
      }
    },
    {
      id: "11-fx-fee-split-subrows",
      title: "Synthetic Case 11 - Cross-Border FX Rate Sub-Rows & Split Fee Lines",
      bank_style: "Multi-Currency Fintech (Wise / Revolut style)",
      account_id: "SYN-EU-0011",
      account_type: "CHECKING",
      currency: "EUR",
      decimals: 2,
      period_start: "2026-11-01",
      period_end: "2026-11-30",
      opening_minor: 650000,
      quirks_tested: ["fx_subrow", "pending_section_trap"],
      transactions: [
        { date: "2026-11-03", description: "CARD PURCHASE LINEAR APP SAN FRANCISCO (ORIG USD 120.00 @ 0.9200)", amount_minor: -11040 },
        { date: "2026-11-03", description: "FX CONVERSION FEE FOR LINEAR APP", amount_minor: -110 },
        { date: "2026-11-12", description: "INCOMING WIRE USD 5,000.00 CONVERTED @ 0.9150", amount_minor: 457500 },
        { date: "2026-11-22", description: "CARD PURCHASE FIGMA INC (ORIG USD 45.00 @ 0.9200)", amount_minor: -4140 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "BORDERLESS FINTECH EUR ACCOUNT - SYNTHETIC STATEMENT", bold: true, size: 11 },
            "Period: 01 Nov 2026 - 30 Nov 2026 | Account: EU-SYN-0011 | EUR",
            "Opening Balance: 6,500.00 EUR   Closing Balance: 10,922.10 EUR",
            "------------------------------------------------------------------------",
            "DATE        DESCRIPTION                                 AMOUNT   BALANCE",
            "03 Nov 2026 CARD PURCHASE LINEAR APP SAN FRANCISCO     -110.40  6,389.60",
            "            Original amount: USD 120.00 | FX Rate: 0.9200",
            "03 Nov 2026 FX CONVERSION FEE FOR LINEAR APP             -1.10  6,388.50",
            "12 Nov 2026 INCOMING WIRE USD 5,000.00 CONVERTED      4,575.00 10,963.50",
            "            Converted @ 0.9150 | Ref WISE-SYN-9921",
            "22 Nov 2026 CARD PURCHASE FIGMA INC                     -41.40 10,922.10",
            "            Original amount: USD 45.00 | FX Rate: 0.9200",
            "",
            { text: "PENDING AUTHORIZATIONS (EXCLUDED FROM CLOSING BALANCE)", bold: true },
            "29 Nov 2026 PENDING HOTEL DEPOSIT HOLD                 -250.00"
          ])
        ];
      }
    },
    {
      id: "12-credit-card-inverted-polarity",
      title: "Synthetic Case 12 - Corporate Credit Card Inverted Sign Polarity",
      bank_style: "US Corporate Charge Card (Amex / Spark / Brex Card)",
      account_id: "SYN-CC-0012",
      account_type: "CREDITCARD",
      currency: "USD",
      decimals: 2,
      period_start: "2026-12-01",
      period_end: "2026-12-31",
      opening_minor: -145000,
      statement_sign_inverted: true,
      quirks_tested: ["credit_card_inverted", "cardmember_subtotals"],
      transactions: [
        { date: "2026-12-02", description: "AUTOPAY PAYMENT - THANK YOU", amount_minor: 145000 },
        { date: "2026-12-06", description: "DELTA AIR LINES TICKET 006-SYN-991", amount_minor: -68540 },
        { date: "2026-12-14", description: "ANTHROPIC API CONSOLE USAGE", amount_minor: -42000 },
        { date: "2026-12-19", description: "DELTA BAGGAGE FEE REFUND", amount_minor: 3500 },
        { date: "2026-12-23", description: "VERCEL PRO TEAM SUBSCRIPTION", amount_minor: -12000 }
      ],
      renderPages() {
        return [
          buildTextLinesPage([
            { text: "SUMMIT CORPORATE CARD - SYNTHETIC STATEMENT (INVERTED SIGN)", bold: true, size: 10 },
            "Card Ending: 0012 | Cycle: 12/01/2026 - 12/31/2026 | Currency: USD",
            "Previous Balance Due: $1,450.00   New Balance Due: $1,190.40",
            "(Note: Card statements print purchases as positive and payments as negative.)",
            "------------------------------------------------------------------------",
            "TRANS DATE  POST DATE  DESCRIPTION                              AMOUNT",
            "12/02/26    12/02/26   AUTOPAY PAYMENT - THANK YOU           -1,450.00",
            "",
            { text: "CARDMEMBER: ALEX RIVERA (CARD 0012)", bold: true },
            "12/06/26    12/07/26   DELTA AIR LINES TICKET 006-SYN-991       685.40",
            "12/14/26    12/14/26   ANTHROPIC API CONSOLE USAGE              420.00",
            "12/19/26    12/20/26   DELTA BAGGAGE FEE REFUND                 -35.00",
            "12/23/26    12/23/26   VERCEL PRO TEAM SUBSCRIPTION             120.00",
            "Total for ALEX RIVERA                                         1,190.40"
          ])
        ];
      }
    }
  ];
}

function writeArtifact(relative, data) {
  const target = path.join(ROOT_DIR, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, data);
}

export function generateAll(emit = writeArtifact) {
  const cases = [...defineSyntheticCases(), ...extendedCases(buildTextLinesPage)];
  const presets = [];
  const manifestCases = [];

  for (const spec of cases) {
    let depositsMinor = 0;
    let withdrawalsMinor = 0;
    for (const tx of spec.transactions) {
      if (tx.amount_minor >= 0) {
        depositsMinor += tx.amount_minor;
      } else {
        withdrawalsMinor += Math.abs(tx.amount_minor);
      }
    }
    spec.deposits_minor = depositsMinor;
    spec.withdrawals_minor = withdrawalsMinor;
    spec.closing_minor = spec.opening_minor + depositsMinor - withdrawalsMinor;

    // Keep the public candidate ID stable while naming storage by document type.
    const stem = spec.id.startsWith("20-") ? "20-encrypted-pdf-header" : spec.id;
    const base = `corpus/${stem}/${stem}`;

    const pdfPages = spec.renderPages(spec);
    const pdfBuf = buildPdfDocument(pdfPages, spec.title, spec.checks?.encryption);
    const csvText = buildGoldenCsv(spec);
    const qboText = buildGoldenQbo(spec);

    const meta = {
      id: spec.id,
      title: spec.title,
      bank_style: spec.bank_style,
      account_id: spec.account_id,
      account_type: spec.account_type,
      currency: spec.currency,
      decimals: spec.decimals,
      period_start: spec.period_start,
      period_end: spec.period_end,
      opening_minor: spec.opening_minor,
      deposits_minor: spec.deposits_minor,
      withdrawals_minor: spec.withdrawals_minor,
      closing_minor: spec.closing_minor,
      transaction_count: spec.transactions.length,
      page_count: pdfPages.length,
      statement_sign_inverted: Boolean(spec.statement_sign_inverted),
      quirks_tested: spec.quirks_tested,
      ...spec.checks,
      synthetic_only: true
    };

    emit(base + ".pdf", pdfBuf);
    emit(base + ".golden.csv", csvText);
    emit(base + ".golden.qbo", qboText);
    emit(base + ".meta.json", JSON.stringify(meta, null, 2) + "\n");
    presets.push({
      id: spec.id, currency: spec.currency, decimals: spec.decimals,
      period: [spec.period_start, spec.period_end],
      totals: [spec.opening_minor, depositsMinor, withdrawalsMinor, spec.closing_minor],
      rows: spec.transactions.map(t => [t.date, t.description, t.amount_minor]),
      ...spec.checks,
      ...(spec.checks?.note && { label: spec.bank_style }),
      ...(spec.checks?.fitid_max_length && {
        encoded: qboText.match(/<MEMO>[^<]+<\/MEMO>/)[0],
        fitids: [...qboText.matchAll(/<FITID>([^<]+)/g)].map(match => match[1])
      }),
      ...(spec.checks?.encryption && {
        marker: pdfBuf.toString("latin1").match(/\/Encrypt \d+ 0 R/)[0]
      })
    });

    manifestCases.push({
      id: spec.id,
      currency: spec.currency,
      pages: pdfPages.length,
      transactions: spec.transactions.length,
      quirks_tested: spec.quirks_tested,
      pdf: `${base}.pdf`,
      csv: `${base}.golden.csv`,
      qbo: `${base}.golden.qbo`,
      meta: `${base}.meta.json`
    });
  }

  const manifest = {
    schema_version: "1.0.0",
    synthetic_only: true,
    total_cases: manifestCases.length,
    cases: manifestCases
  };
  emit("corpus/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
  const benchPath = "docs/tieout-bench.html";
  const html = fs.readFileSync(path.join(ROOT_DIR, benchPath), "utf8");
  const slot = /<script id="presets" type="application\/json">[\s\S]*?<\/script>/;
  if (!slot.test(html)) throw new Error("Missing bench presets");
  const json = presets.map(row => JSON.stringify(row).replaceAll("<", "\\u003c")).join(",\n");
  emit(benchPath, html.replace(slot, () =>
    `<script id="presets" type="application/json">[\n${json}\n]</script>`));
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const manifest = generateAll();
  console.log(`Generated ${manifest.total_cases} synthetic bank statement cases in corpus/.`);
}
