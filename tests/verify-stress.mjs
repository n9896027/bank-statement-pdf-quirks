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
      const monthDay = date.replace("/", "-");
      const candidates = [meta.period_start, meta.period_end].map(s => s.slice(0, 5) + monthDay)
        .filter(s => s >= meta.period_start && s <= meta.period_end);
      assert.equal(candidates.length, 1);
      date = candidates[0];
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
      amount = (column < 53 ? "-" : "") + amount.replaceAll(".", "").replace(",", ".");
    }
    if (id === 25) amount = (amount.endsWith(" DR") ? "-" : "") + amount.slice(0, -3);
    const signed = value => cents(value.replace(/^\((.+)\)$/, "-$1").replace(/^(.+)-$/, "-$1").replace(/^\+/, ""));
    const change = signed(amount);
    running += change;
    if (id === 23 || id === 25) assert.equal(signed(fields.at(-1)) * (id === 25 ? -1 : 1), running);
    parsed.push([date, name, change]);
  }
  assert.deepEqual(parsed, rows.map(r => [r[0], r[1], Number(r[2])]), meta.id);
  if (id === 22) {
    assert.equal(parsed[0][2] + parsed[2][2], -139);
    assert.match(lines.join("\n"), /EUR 123\.45 +1\.0888/);
  }
  if (id === 26 || id === 27) assert.equal(pages.length, 2);
  if (id === 30) assert.equal(lines.filter(s => /PENDING|HOLD/.test(s)).length, 2);
}
