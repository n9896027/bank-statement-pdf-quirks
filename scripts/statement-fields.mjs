// The fixtures use Gregorian calendar dates, never local time or the host year.
function validDate(iso) {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [year, month, day] = iso.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year > 0 && day >= 1 && day <= [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month];
}

export function statementDate(raw, start, end) {
  if (!validDate(start) || !validDate(end) || start > end) throw Error("Invalid statement period");
  if (validDate(raw) && raw >= start && raw <= end) return raw;
  if (typeof raw !== "string" || !/^\d{2}\/\d{2}$/.test(raw)) throw Error("Invalid statement date");
  let match;
  for (let y = Number(start.slice(0, 4)); y <= Number(end.slice(0, 4)); y++) {
    const iso = String(y).padStart(4, "0") + "-" + raw.replace("/", "-");
    if (!validDate(iso) || iso < start || iso > end) continue;
    if (match) throw Error("Ambiguous yearless date");
    match = iso;
  }
  if (!match) throw Error("Invalid yearless date");
  return match;
}

// A QBO posting must supply its own year. Preserve the bank's calendar day.
export function postingDay(raw) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:(?:[01]\d|2[0-3])[0-5]\d[0-5]\d(?:\.\d+)?)?(?:\[[+-]?(?:[0-9]|0\d|1[0-4])(?:\.\d+)?(?::[A-Za-z]{1,10})?\])?$/.exec(raw);
  if (!match || !validDate(match.slice(1, 4).join("-"))) throw Error("Invalid posting date");
  return raw.slice(0, 8);
}

export function minorUnits(value) {
  if (typeof value === "bigint" || Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value);
  throw Error("Invalid integer minor units");
}

// Machine-readable exports use a decimal point and no presentation grouping.
export function decimalMinor(value) {
  const m = typeof value === "string" && /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!m) throw Error("Invalid two-decimal amount");
  return BigInt(m[1] + m[2] + (m[3] ?? "").padEnd(2, "0"));
}

// Printed values may use one sign convention, never a combination of them.
export function printedCents(raw, eu = false) {
  if (typeof raw !== "string") throw Error("Invalid printed amount");
  let s = raw.trim();
  const negative = s.startsWith("(") || s.startsWith("-") || s.endsWith("-");
  if (s.startsWith("(") && s.endsWith(")")) s = s.slice(1, -1);
  else if (s.endsWith("-")) s = s.slice(0, -1);
  else s = s.replace(/^[+-]/, "");
  if (eu) s = s.replace(/[.,]/g, mark => mark === "." ? "," : ".");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) throw Error("Invalid printed amount");
  const cents = Number(decimalMinor(s.replaceAll(",", "")));
  if (!Number.isSafeInteger(cents)) throw RangeError("Unsafe printed amount");
  return negative && cents ? -cents : cents;
}

export function textDocument(input) {
  if (typeof input !== "string") throw Error("Expected a text document");
  const text = input.replace(/^\uFEFF/, "");
  if (/[\uFEFF\uFFFD\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw Error("Invalid text encoding");
  return text;
}
