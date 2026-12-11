# Exact-Cent Reconciliation Math

An automated bank statement parser that does not mathematically prove its output against the statement's Opening and Closing balances will eventually corrupt a client's general ledger.

## 1. Why IEEE-754 Floating Point Fails Accounting

In JavaScript, Python (`float`), and most C-family runtimes, binary floating-point arithmetic cannot represent base-10 fractions like `0.10` or `0.20` exactly:

```js
0.1 + 0.2 === 0.3 // false (0.30000000000000004)
19.99 * 100       // 1998.9999999999998
```

Summing 400 bank rows in floating point routinely introduces `±0.01` rounding drift, causing false-positive tie-out failures or silent penny discrepancies in QuickBooks and Xero.

## 2. Integer Minor-Unit Representation

Convert every monetary string directly into an exact integer in the currency's smallest unit (`minor_units`) without passing through `parseFloat`:

| Currency | Decimal Places (`d`) | Display String | Exact Integer (`minor_units`) |
| :--- | :---: | :---: | ---: |
| USD / EUR / GBP / AED / CAD / AUD / SGD | 2 | `-1,245.60` | `-124560` |
| JPY / KRW | 0 | `1,250,000` | `1250000` |
| KWD / BHD / OMR | 3 | `42.125` | `42125` |

Reference string-to-minor-unit algorithm:
1. Detect and strip sign indicators (leading `-`, trailing `-`, outer `(...)`, or `DR`/`S` debit polarity).
2. Normalize regional separators (strip non-breaking spaces; for European comma decimals, strip `.` thousands separators and convert `,` to `.`).
3. Split on `.` into `[whole, frac = ""]`.
4. Verify `frac.length <= decimals` and right-pad `frac` with zeros to `decimals`.
5. Parse with `BigInt` (or safe integer when `< 2^53 - 1`): `sign * (BigInt(whole) * 10n ** BigInt(decimals) + BigInt(frac))`.

## 3. The Two Mandatory Tie-Out Invariants

### Invariant A: Statement Period Tie-Out (Required for Every Statement)

$$
\text{Opening}_{\text{minor}} + \sum \text{Deposits}_{\text{minor}} - \sum \text{Withdrawals}_{\text{minor}} \equiv \text{Closing}_{\text{minor}}
$$

Using signed transaction amounts (`deposits > 0`, `withdrawals < 0`):

$$
\text{Opening}_{\text{minor}} + \sum_{i=1}^{N} \text{Amount}_{i,\text{minor}} \equiv \text{Closing}_{\text{minor}}
$$

If the residual `delta = (opening + sum(amounts)) - closing` is non-zero:
- **Never silently export to QBO/Xero.**
- Flag the exact residual in minor units (`delta`), surface candidate causes (missing page, unparsed check column, swallowed carried-forward row, inverted sign), and block automated ledger import until resolved.

### Invariant B: Per-Row Running Balance Chain (When Printed by Bank)

Whenever row $i$ prints a running balance $B_i$:

$$
B_{i-1} + \text{Amount}_{i,\text{minor}} \equiv B_i
$$

Running-balance chaining pinpoints the **exact single row** where an OCR glitch, swapped Debit/Credit column, or swallowed continuation line occurred—turning a 20-page manual hunt into a 1-line deterministic diagnostic.

## 4. Duplicate-Safe `.QBO` / OFX `FITID` Construction

QuickBooks Online deduplicates `.QBO` imports by `<FITID>`.
- Naive sequential IDs (`1`, `2`, `3`) collide across overlapping statement uploads.
- Include `(account_hash, posting_date_yyyymmdd, signed_minor_units, occurrence_index_for_same_day_amount)` inside a deterministic hash so identical recurring charges on the same day receive distinct, reproducible `FITID` values.
