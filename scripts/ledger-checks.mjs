import { minorUnits } from "./statement-fields.mjs";

// A currency partition is required even when two different wallets sum to zero.
export function sumLedger(currency, postings) {
  return postings.reduce((sum, row) => {
    if (row.currency !== currency) throw new Error("Mixed currencies");
    return sum + minorUnits(row.amount_minor);
  }, 0n);
}

// The caller supplies a single account/currency partition with stable bank references.
export function joinPeriods(previousClose, nextOpen, postings) {
  if (previousClose !== nextOpen) throw new Error("Opening balance gap");
  const seen = new Map();
  for (const row of postings) {
    const prior = seen.get(row.reference);
    if (prior && (prior.date !== row.date || prior.amount_minor !== row.amount_minor ||
        prior.description !== row.description)) {
      throw new Error("Conflicting bank reference");
    }
    seen.set(row.reference, row);
  }
  return [...seen.values()];
}
