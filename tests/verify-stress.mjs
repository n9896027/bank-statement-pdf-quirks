import { statementDate } from "../scripts/statement-fields.mjs";
import assert from "node:assert/strict";

// Read the actual Courier rows back from the printed PDF streams. No values
// from the golden ledgers are used to select dates, signs or columns.
export function verifyStress(meta, pages, rows, cents) {
  const id = Number(meta.id.slice(0, 2));
  const parsed = [];
  const lines = pages.flat().map(s => s.replace(/\\([()\\])/g, "$1"));
  let running = meta.opening_minor;
  for (const line of lines) {
    if (id === 27 && /^ {12}\S/.test(line)) {
      assert.ok(parsed.length, "Orphaned memo continuation");
      parsed.at(-1)[1] += " " + line.trim();
      continue;
    }
    if (!/^\d\d(?:\/|\d\d-|\.)/.test(line) || line.includes("Account:")) continue;
    if (id === 26 && /SUBTOTAL|FORWARD/.test(line)) continue;
    if (id === 30 && !line.endsWith("BOOKED")) continue;
    const fields = line.split(/ {2,}/);
    let date = fields.shift();
    if (id === 21) {
      fields.shift();
      date = statementDate(date, meta.period_start, meta.period_end);
    }
    if (id === 28) {
      date = date.split(".").reverse().join("-");
      fields.shift();
    }
    if (id === 29) fields.shift();
    const name = fields.shift();
    if (id === 30) fields.pop();
    let amount = id === 22 ? fields.at(-1) : fields[0];
    if (id === 28) {
      const column = line.indexOf(amount);
      assert.ok(column >= 40);
      amount = (column < 53 ? "-" : "") + amount;
    }
    if (id === 25) {
      assert.match(amount, /^[\d,.]+ (DR|CR)$/);
      amount = (amount.endsWith(" DR") ? "-" : "") + amount.slice(0, -3);
    }
    const change = cents(amount, id === 28);
    running += change;
    if (id === 23 || id === 25) assert.equal(cents(fields.at(-1)) * (id === 25 ? -1 : 1), running);
    parsed.push([statementDate(date, meta.period_start, meta.period_end), name, change]);
  }
  assert.deepEqual(parsed, rows.map(r => [r[0], r[1], Number(r[2])]), meta.id);
  if (id === 22) {
    assert.equal(parsed[0][2] + parsed[2][2], -139);
    assert.match(lines.join("\n"), /EUR 123\.45 +1\.0888/);
  }
  if (id === 26 || id === 27) assert.equal(pages.length, 2);
  if (id === 30) assert.equal(lines.filter(s => /PENDING|HOLD/.test(s)).length, 2);
}
