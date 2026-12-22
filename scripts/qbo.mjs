import { decimalMinor, postingDay, textDocument } from "./statement-fields.mjs";

// This is the single-statement OFX 1.x fixture dialect, not a general XML
// parser. Aggregates must close. A leaf may end at the next tag.
const groups = new Set([
  "OFX", "SIGNONMSGSRSV1", "SONRS", "STATUS", "BANKMSGSRSV1", "STMTTRNRS",
  "STMTRS", "BANKACCTFROM", "BANKTRANLIST", "STMTTRN", "LEDGERBAL",
  "CREDITCARDMSGSRSV1", "CCSTMTTRNRS", "CCSTMTRS", "CCACCTFROM", "AVAILBAL"
]);
const statements = new Set(["STMTRS", "CCSTMTRS"]);
const postingFields = new Set(["DTPOSTED", "TRNAMT", "TRNTYPE"]);

function one(fields, key, value) {
  if (!value || fields.has(key)) throw Error("Expected one " + key);
  fields.set(key, value);
}

export function parseQbo(input) {
  const text = textDocument(input);
  const start = text.search(/<OFX>/i);
  if (start < 0 || !/^(?:[A-Z0-9.]+:[^\r\n<>]*\r?\n|\s)*$/i.test(text.slice(0, start))) {
    throw Error("Invalid OFX header");
  }
  const stack = [], rows = [], summary = new Map();
  let at = start, leaf, transaction, statement = false, list = false, ledger = false;
  const tags = /<(\/?)([A-Z][A-Z0-9.]*)>/gi;
  tags.lastIndex = start;
  let tag;
  while ((tag = tags.exec(text))) {
    const between = text.slice(at, tag.index);
    if (between.trim()) throw Error("Invalid OFX content");
    const key = tag[2].toUpperCase(), parent = stack.at(-1);
    if (at !== start && !parent) throw Error("Multiple OFX roots");
    at = tags.lastIndex;
    if (tag[1] && key === leaf) { leaf = undefined; continue; }
    leaf = undefined;
    if (tag[1]) {
      if (key !== parent) {
        if (transaction || key === "STMTTRN") throw Error("Incomplete posting");
        throw Error("Mismatched OFX group");
      }
      if (key === "STMTTRN") {
        if (transaction.size !== 3) throw Error("Incomplete posting");
        const type = transaction.get("TRNTYPE");
        if (type !== "DEBIT" && type !== "CREDIT") throw Error("Invalid posting type");
        rows.push({date: postingDay(transaction.get("DTPOSTED")),
          amount: decimalMinor(transaction.get("TRNAMT")), type});
        transaction = undefined;
      }
      stack.pop();
      continue;
    }
    if (groups.has(key)) {
      if (transaction) throw Error("Incomplete posting");
      if (key === "OFX" && parent) throw Error("Nested OFX root");
      if (statements.has(key)) {
        if (statement) throw Error("Multiple statements");
        statement = true;
      }
      if (key === "BANKTRANLIST") {
        if (list || !statements.has(parent)) throw Error("Invalid transaction list");
        list = true;
      }
      if (key === "LEDGERBAL") {
        if (ledger || !statements.has(parent)) throw Error("Invalid ledger balance");
        ledger = true;
      }
      if (key === "STMTTRN") {
        if (parent !== "BANKTRANLIST") throw Error("Misplaced posting");
        transaction = new Map();
      }
      stack.push(key);
      continue;
    }

    const end = text.indexOf("<", at);
    if (end < 0) throw Error("Incomplete OFX leaf");
    const value = text.slice(at, end).trim();
    if (/[<>\r\n]/.test(value)) throw Error("Invalid OFX leaf");
    if (postingFields.has(key)) {
      if (!transaction) throw Error("Misplaced posting field");
      one(transaction, key, value);
    } else if (key === "CURDEF") {
      if (!statements.has(parent)) throw Error("Misplaced currency");
      one(summary, key, value);
    } else if (key === "BALAMT") {
      if (parent === "LEDGERBAL") one(summary, key, value);
      else if (parent !== "AVAILBAL") throw Error("Misplaced balance");
    }
    leaf = key;
    at = tags.lastIndex = end;
  }
  if (transaction) throw Error("Incomplete posting");
  if (stack.length || text.slice(at).trim() || !list || !ledger || summary.size !== 2 || !rows.length) {
    throw Error("Incomplete OFX statement");
  }
  return {rows, currency: summary.get("CURDEF"), closing: decimalMinor(summary.get("BALAMT"))};
}
