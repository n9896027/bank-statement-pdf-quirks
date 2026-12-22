import { statementDate } from "../scripts/statement-fields.mjs";
import { verifyStress } from "./verify-stress.mjs";
import assert from "node:assert/strict";
import { joinPeriods, sumLedger } from "../scripts/ledger-checks.mjs";

const sum = values => values.reduce((a, b) => a + b, 0);

export function verifyLayout(meta, pages, rows, cents, qbo) {
  const id = meta.id.slice(0, 2);
  if (["01", "02", "04"].includes(id)) {
    const printed = [];
    let polarity = 1;
    for (const raw of pages.flat()) {
      const line = raw.replace(/\\([()\\])/g, "$1");
      if (["ELECTRONIC WITHDRAWALS", "Withdrawals and other debits", "Service fees"].includes(line)) polarity = -1;
      if (!/^(?:\d{2}\/\d{2}(?:\/\d{2})?|Apr \d{2})  /.test(line)) continue;
      const [day, name, amount] = line.split(/ {2,}/);
      const shortDay = id === "02" ? day.slice(0, 5) : day.replace("Apr ", "04/");
      const date = statementDate(shortDay, meta.period_start, meta.period_end);
      if (id === "02") assert.equal(day.slice(6), date.slice(2, 4));
      printed.push([date, name, polarity * cents(amount)]);
    }
    printed.sort((a, b) => a[0].localeCompare(b[0]));
    assert.deepEqual(printed, rows.map(row => [row[0], row[1], Number(row[2])]));
  }
  if (Number(id) < 13) return;
  const lines = pages.flat();
  const text = lines.join("\n");
  const amounts = rows.map(row => Number(row[2]));
  const descriptions = rows.map(row => row[1]);
  const dates = rows.map(row => row[0]);
  assert.ok(text.includes("Account: " + meta.account_id));

  // Printed balances are independent controls, including the unprinted card chain.
  const printed = lines.filter(line => /Opening|Closing|amount due/.test(line))
    .map(line => {
      const value = line.split(/ +/).at(-1).replace(/^U?S\$/, "");
      return cents(value, meta.decimal_comma);
    });
  const sign = meta.statement_sign_inverted ? -1 : 1;
  assert.equal(printed[0] * sign, meta.opening_minor);
  assert.equal((id === "17" ? printed[1] : printed.at(-1)) * sign, meta.closing_minor);
  if (id === "17") assert.equal(printed[3] - printed[2], meta.mixed_currency_trap.foreign_amount_minor);
  if (Number(id) >= 21) verifyStress(meta, pages, rows, cents);
  if (id === "19" || id === "20") {
    const extracted = lines.filter(line => /^2026-\d\d-\d\d {2,}\S/.test(line)).map(line => line.split(/ {2,}/));
    assert.deepEqual(extracted, rows.map(row => [row[0], row[1], row[3]]));
  }
  if (id === "13" || id === "14") {
    const uk = id === "13";
    if (uk) {
      assert.match(text, /Sort Code: 00-00-00/);
      assert.doesNotMatch(qbo, /00-00-00/);
      assert.match(text, /Money out +Money in +Balance/);
    } else {
      assert.match(text, /Debit +Credit +Balance/);
    }
    // Read the fixed columns from the actual Courier text, including blank cells.
    const parsed = [];
    const dateWidth = uk ? 8 : 14;
    for (const line of lines.slice(lines.findIndex(s => s.startsWith("Date ")) + 1)) {
      if (!line) break;
      if (line.startsWith(" ")) {
        parsed.at(-1).description += " " + line.trim();
        continue;
      }
      const [day, month, year] = line.slice(0, dateWidth).trim().split(" ");
      assert.ok(month === "Dec" || month === "Jan");
      const mm = month === "Dec" ? "12" : "01";
      const date = statementDate(year ? [year, mm, day].join("-") : mm + "/" + day,
        meta.period_start, meta.period_end);
      const end = uk ? 48 : 52;
      const debit = line.slice(38, end).trim();
      const credit = line.slice(end, 64).trim();
      assert.notEqual(Boolean(debit), Boolean(credit));
      parsed.push({ date, description: line.slice(dateWidth, 38).trim(),
        amount: cents(credit || debit) * (credit ? 1 : -1), balance: cents(line.slice(64)) });
    }
    assert.deepEqual(parsed, rows.map(r => ({
      date: r[0], description: r[1], amount: Number(r[2]), balance: Number(r[4])
    })));
    assert.equal(dates[0].slice(0, 4), "2025");
    assert.equal(dates.at(-1).slice(0, 4), "2026");
  }
  if (id === "15") {
    assert.match(text, /Gross +Fee +Net/);
    assert.equal(meta.settlements.length, 2);
    for (const [i, s] of meta.settlements.entries()) {
      const values = lines.find(line => line.includes(s.ref)).trim().split(/ +/).slice(-3);
      assert.deepEqual(values.map(v => cents(v)), [s.gross_minor, s.fee_minor, s.net_minor]);
      assert.equal(s.gross_minor - s.fee_minor, s.net_minor);
      assert.deepEqual(amounts.slice(i * 2, i * 2 + 2), [s.gross_minor, -s.fee_minor]);
      assert.deepEqual(descriptions.slice(i * 2, i * 2 + 2), [s.ref + " SALE", s.ref + " FEE"]);
    }
    const payout = lines.find(line => line.includes("BANK PAYOUT")).split(/ +/).slice(-3);
    assert.deepEqual(payout.map(v => cents(v)), [amounts.at(-1), 0, amounts.at(-1)]);
    assert.equal(meta.opening_minor + sum(meta.settlements.map(s => s.net_minor)) + amounts.at(-1),
      meta.closing_minor);
  }
  if (id === "16") {
    assert.equal(meta.statement_sign_inverted, true);
    assert.equal(meta.running_balance_printed, false);
    assert.doesNotMatch(text, /balance/i);
    assert.match(qbo, /<CCACCTFROM>/);
    let section = 0;
    const totals = [], posted = [];
    for (const line of lines) {
      if (/^2026-04-\d\d +[A-Z]/.test(line)) {
        const amount = cents(line.split(/ +/).at(-1));
        section += amount;
        posted.push(-amount);
      } else if (line.includes(" total ")) {
        assert.equal(cents(line.split(/ +/).at(-1)), section);
        totals.push(section);
        section = 0;
      }
    }
    assert.deepEqual(posted, amounts);
    assert.deepEqual(totals, meta.printed_section_totals_minor);
    assert.equal(totals.length, 3);
    assert.equal(meta.opening_minor - sum(totals), meta.closing_minor);
  }
  if (id === "17") {
    const trap = meta.mixed_currency_trap;
    assert.equal(trap.action, "reject_merge");
    assert.equal(trap.ledger_currency, "SGD");
    const postings = [];
    for (const line of lines) {
      const match = /^2026-05-\d\d +(.+?) +(-?)(US|S)\$([\d.]+)$/.exec(line);
      if (match) postings.push({ description: match[1], currency: match[3] === "S" ? "SGD" : "USD",
        amount_minor: cents(match[2] + match[4]) });
    }
    assert.equal(postings.length, 4);
    assert.deepEqual(postings.at(-1), { currency: trap.foreign_currency,
      description: trap.foreign_description, amount_minor: trap.foreign_amount_minor });
    assert.throws(() => sumLedger(meta.currency, postings), /Mixed currencies/);
    const local = postings.filter(p => p.currency === meta.currency);
    assert.equal(sumLedger(meta.currency, local), BigInt(meta.closing_minor - meta.opening_minor));
    assert.deepEqual(local.map(p => p.amount_minor), amounts);
    assert.doesNotMatch(qbo, /WIRE CREDIT/);
  }
  if (id === "18") {
    const c = meta.continuity;
    const jan = cents(/January 2026 +Closing ([\d,.]+)/.exec(text)[1]);
    const feb = cents(/February 2026 +Opening ([\d,.]+)/.exec(text)[1]);
    assert.deepEqual([jan, feb], [c.january_closing_minor, c.february_opening_minor]);
    const raw = lines.flatMap(line => {
      const m = /^(2026-\d\d-\d\d) +([JF]\d+) +(.+?) +(-?[\d.]+)$/.exec(line);
      return m ? [{ date: m[1], reference: m[2], description: m[3], amount_minor: cents(m[4]) }] : [];
    });
    assert.equal(raw.length, 5);
    assert.equal(raw.filter(r => r.reference === c.duplicate_reference).length, 2);
    const delta = entries => meta.opening_minor + sum(entries.map(p => p.amount_minor)) - meta.closing_minor;
    assert.equal(delta(raw), c.raw_residual_minor);
    assert.notEqual(delta(raw), 0);
    assert.equal(c.broken_opening_minor, jan + 1);
    assert.throws(() => joinPeriods(jan, c.broken_opening_minor, raw), /gap/);
    assert.throws(() => joinPeriods(jan, feb, [...raw, { ...raw[0], amount_minor: 1 }]), /Conflicting/);
    const clean = joinPeriods(jan, feb, raw);
    assert.deepEqual(clean.map(r => r.amount_minor), amounts);
    assert.equal(meta.opening_minor + sum(clean.filter(r => r.date.startsWith("2026-01")).map(r => r.amount_minor)), jan);
    assert.equal(delta(clean), 0);
  }
  if (id === "19") {
    assert.equal(meta.fitid_max_length, 32);
    assert.equal(dates[0], dates[1]);
    assert.equal(amounts[0], amounts[1]);
    assert.match(qbo, /<NAME>PINE &amp; CO &lt;EAST&gt; &quot;A&quot;<\/NAME>/);
    assert.doesNotMatch(qbo, /<EAST>|<RETURN>/);
  }
  if (id === "20") {
    assert.equal(meta.encryption.instructions, "README.md#checks-beyond-a-zero-residual");
    assert.match(text, /CEDAR INVOICE +625\.40/);
    assert.match(text, /OFFICE SUPPLIES +-87\.35/);
  }
}
