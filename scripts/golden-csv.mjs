import { decimalMinor, minorUnits, statementDate, textDocument } from "./statement-fields.mjs";

const columns = "date,description,amount_minor,amount_decimal,running_balance_minor,running_balance_decimal,fitid,type";
const formula = /^[\s\u200B-\u200F\u2060]*[=+\-@＝＋－＠]/u;

// One record per line. Protect text cells only, never numeric posting signs.
export function csvText(value) {
  if (typeof value !== "string" || /[\x00-\x1f\x7f\uFEFF]/.test(value)) throw Error("Invalid CSV text");
  const safe = formula.test(value) ? "'" + value : value;
  return /[",]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

export function parseCsvLine(line) {
  if (typeof line !== "string" || /[\r\n\x00]/.test(line)) throw Error("Invalid CSV line");
  line = textDocument(line);
  const out = [];
  let field = "", quoted = false, closed = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (line[i + 1] === '"') { field += '"'; i++; }
      else { quoted = false; closed = true; }
    } else if (ch === ",") {
      out.push(field);
      field = "";
      closed = false;
    } else if (closed || (ch === '"' && field)) {
      throw Error("Invalid CSV quoting");
    } else if (ch === '"') quoted = true;
    else field += ch;
  }
  if (quoted) throw Error("Unterminated CSV field");
  out.push(field);
  return out;
}

export function goldenRows(input, meta) {
  const lines = textDocument(input).replace(/\r?\n$/, "").split(/\r?\n/);
  if (lines.shift() !== columns || !lines.length || lines.length !== meta.transaction_count || meta.decimals !== 2) {
    throw Error("Invalid reference header or count");
  }
  let balance = minorUnits(meta.opening_minor);
  const seen = new Set();
  const rows = lines.map(line => {
    const row = parseCsvLine(line);
    const [date, memo, units, decimal, running, printed, id, type] = row;
    if (row.length !== 8 || !memo.trim() || formula.test(memo) || memo.includes("\t") ||
        !/^[A-Z0-9-]{1,32}$/.test(id) || seen.has(id)) throw Error("Invalid reference row");
    seen.add(id);
    if (statementDate(date, meta.period_start, meta.period_end) !== date) throw Error("Expected ISO date");
    const amount = minorUnits(units);
    balance += amount;
    if (amount !== decimalMinor(decimal) || balance !== minorUnits(running) ||
        balance !== decimalMinor(printed) || type !== (amount < 0n ? "DEBIT" : "CREDIT")) {
      throw Error("Inconsistent reference amounts");
    }
    return row;
  });
  if (balance !== minorUnits(meta.closing_minor)) throw Error("Invalid reference closing balance");
  return rows;
}
