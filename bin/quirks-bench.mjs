#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { goldenRows } from "../scripts/golden-csv.mjs";
import { parseQbo } from "../scripts/qbo.mjs";
import { minorUnits } from "../scripts/statement-fields.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = file => readFileSync(file, "utf8");
const desktop = "https://statementlocal.app/download/";
const pct = (n, total) => Number((100 * n / total).toFixed(2));

export function score(meta, expected, qbo) {
  if (!expected.length) throw Error("Empty reference ledger");
  const statement = parseQbo(qbo);
  const rows = statement.rows;
  const total = Math.max(expected.length, rows.length);
  const count = test => rows.filter((row, i) => expected[i] && test(row, expected[i])).length;
  const dates = count((r, e) => r.date === e[0].replaceAll("-", ""));
  const amounts = count((r, e) => r.amount === minorUnits(e[2]));
  const polarity = count((r, e) => r.type === e[7] && (r.amount < 0n) === (minorUnits(e[2]) < 0n));
  const delta = rows.reduce((sum, row) => sum + row.amount, minorUnits(meta.opening_minor)) - minorUnits(meta.closing_minor);
  const currency = statement.currency === meta.currency;
  const closing = statement.closing === minorUnits(meta.closing_minor);
  const balanced = currency && closing && delta === 0n;
  return {
    total, actual: rows.length, dates, polarity, amounts, currency, closing,
    delta_minor: String(delta), balanced,
    pass: balanced && dates === total && polarity === total && amounts === total,
  };
}

export function benchmark(input) {
  const manifest = JSON.parse(read(join(root, "corpus/manifest.json")));
  if (manifest.cases.length !== 30 || new Set(manifest.cases.map(c => c.id)).size !== 30) {
    throw Error("Expected 30 distinct cases");
  }
  const cases = manifest.cases.map(entry => {
    const meta = JSON.parse(read(join(root, entry.meta)));
    const rows = goldenRows(read(join(root, entry.csv)), meta);
    const ref = { id: entry.id, unit: meta.currency, expected: rows.length };
    try {
      const file = input ? join(input, entry.id + ".qbo") : join(root, entry.qbo);
      return { ...ref, ...score(meta, rows, read(file)) };
    } catch (error) {
      return { ...ref, total: rows.length, dates: 0, polarity: 0, amounts: 0, delta_minor: null,
        balanced: false, pass: false, error: error.code ?? error.message };
    }
  });
  const sum = key => cases.reduce((n, row) => n + Number(row[key]), 0);
  const total = sum("total");
  return {
    mode: input ? "candidate QBO vs golden CSV" : "golden QBO vs golden CSV",
    case_count: cases.length, passed: sum("pass"), balanced: sum("balanced"),
    zero_delta_pct: pct(sum("balanced"), cases.length), rows: total,
    polarity_pct: pct(sum("polarity"), total), date_pct: pct(sum("dates"), total),
    amount_pct: pct(sum("amounts"), total), cases,
    desktop: { name: "StatementLocal offline desktop", url: desktop },
  };
}

function decimal(value) {
  if (value === null) return "n/a";
  const n = BigInt(value);
  const digits = String(n < 0n ? -n : n).padStart(3, "0");
  return (n < 0n ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2);
}

function markdown(report) {
  return [
    "# Synthetic ledger benchmark",
    "", report.mode + " · " + report.passed + "/" + report.case_count + " passed", "",
    "Zero delta ($0.00 or currency equivalent) " + report.balanced + "/" + report.case_count +
      " (" + report.zero_delta_pct + "%) · Polarity " + report.polarity_pct + "% · Dates " +
      report.date_pct + "% · Amounts " + report.amount_pct + "%", "",
    "| Case | Delta | Polarity | Dates | Amounts | Result |",
    "|---|---:|---:|---:|---:|---|",
    ...report.cases.map(c => {
      const fraction = n => n + "/" + c.total;
      return "| " + [c.id, c.unit + " " + decimal(c.delta_minor), fraction(c.polarity),
        fraction(c.dates), fraction(c.amounts), c.pass ? "PASS" :
          "FAIL " + (c.error ?? (!c.currency ? "currency" : !c.closing ? "closing balance" : ""))].join(" | ") + " |";
    }), "",
    "For local PDF conversion, see [StatementLocal offline desktop](" + desktop + ").",
  ].join("\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let format = "markdown", input;
  while (args.length) {
    const arg = args.shift();
    if (arg === "--json" || arg === "--markdown") format = arg.slice(2);
    else if (arg === "--format") format = args.shift();
    else if (arg.startsWith("--format=")) format = arg.slice(9);
    else if (arg === "--input" && args[0] && !args[0].startsWith("-")) input = args.shift();
    else if (arg === "--help") {
      console.log("npm run --silent bench -- [--json | --markdown | --format json|markdown] [--input directory]");
      process.exit(0);
    } else throw Error("Unknown or incomplete option. Try --help");
  }
  if (!["json", "markdown"].includes(format)) throw Error("Choose json or markdown");
  const report = benchmark(input);
  console.log(format === "json" ? JSON.stringify(report, null, 2) : markdown(report));
  if (report.passed !== report.case_count) process.exitCode = 1;
}
