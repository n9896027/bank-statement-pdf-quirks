# Reconciliation in minor units

Read the sign and separators in context. A trailing minus or parentheses can mark a debit. An Australian balance suffix describes the balance itself. In the DATEV fixture, `14.250,75` means `1425075` cents.

| Display | Currency | Decimal places | Minor units |
| --- | --- | ---: | ---: |
| -1,245.60 | USD | 2 | -124560 |
| 1,250,000 | JPY | 0 | 1250000 |
| 42.125 | KWD | 3 | 42125 |

The corpus uses two decimal places. The [offline worksheet](tieout-bench.html) accepts zero to six. Validate digit groups, split the decimal string and pad the fractional digits on the right. Reject excess precision. Convert the signed digits to an integer directly. The worksheet uses `BigInt`. The generator stores small exact integers in JSON and uses integer division for formatting.

## Period and row checks

```text
residual = opening_minor + deposits_minor - withdrawals_minor - closing_minor
running[i] = running[i - 1] + amount_minor[i]
```

Deposits and withdrawals are unsigned totals. Each row carries its sign. Compare running balances to printed values when available. A computed chain alone cannot detect a missing row if both the rows and the expected totals came from the same extraction.

A zero residual is necessary but leaves several questions open. The following controls use the synthetic statements directly.

| Case | Additional check |
| --- | --- |
| 13, 14 | Parse fixed column positions, dates, wrapped text and printed balances before comparing with CSV. |
| 15 | For each sale, gross less the positive fee equals net. Post gross and a negative fee once. The two nets less the payout increase cash by 179.70. |
| 16 | Printed payment and card totals are -800.00, 400.00 and 153.45. Reverse signs for the ledger. Its closing liability is -553.45. |
| 17 | Check currency before summing. The USD wallet belongs to a separate ledger even if the amounts happen to cancel. |
| 18 | Compare the January close and February opening before joining. A one-cent gap must stop the join. Replaying J02 produces a residual of -12525 cents. Removing its repeated copy restores zero. |
| 19 | Keep distinct same-day entries. Escape the merchant text after truncating the name, then check the decoded name and memo against CSV. |
| 20 | Follow the trailer's `/Encrypt` reference and read the stream using the public test password. An unreadable page cannot establish a zero balance. |
| 21, 29 | Prefer the posting date over a value date or a late-night event. Validate the full year and leap day. |
| 22 | The USD refund is 139 cents less than the original charge. The difference is memo text. Book the separate fee once. |
| 23–25 | Determine the sign of the amount separately from the running balance or the amount due. Retain repeated references on reversals. |
| 26, 27 | Discard subtotals, page headers and carryovers while retaining a memo that spans pages. |
| 28 | Use the booking date and the debit or credit column with decimal-comma amounts. |
| 30 | Dropping two equal captures or including a hold and its release can corrupt row counts even when totals look plausible. |

## Stable transaction IDs

The fixture ID includes a date, a digest prefix derived from the synthetic account, date, amount and occurrence index, and the index itself. Tests compare CSV and QBO IDs, enforce uniqueness per file and limit each ID to 32 characters. These IDs require stable ordering. For overlapping extracts, use a stable bank reference within the same account and currency. Flag conflicting references for review.

## Verification

Run `npm test` at the repository root. See the [30-case table](../README.md#synthetic-statements) and [machine-readable manifest](../corpus/manifest.json) for the expected files.
