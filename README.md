# Bank Statement PDF Quirks

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Fifty-five bank PDF layouts, twelve synthetic statements, and an integer cent check. The fixtures contain no real customer data. `synthetic_only` is true on every meta file, and the account ids look like `SYN-US-0001`.

A clean sample teaches a parser the wrong lesson. The next file drops the year, prints deposits and withdrawals as unsigned sections, or stores a daily ending balance where a transaction should be. The residual is often one cent, and QuickBooks still accepts the file.

## The identity

Money is an integer in minor units. For a two-decimal currency, `$15,000.00` is `1500000`. The period check is:

```text
opening_minor + deposits_minor - withdrawals_minor = closing_minor
```

`0.1 + 0.2 === 0.3` is false in IEEE-754 binary floating point (`0.30000000000000004`). `19.99 * 100` in JavaScript is `1998.9999999999998`. Summing a few hundred statement rows as floats is enough to invent a cent. The test in this repo never passes a monetary amount through `parseFloat`.

These twelve totals are the `opening_minor`, `deposits_minor`, `withdrawals_minor`, and `closing_minor` fields in `corpus/*/*.meta.json`. Each row satisfies the identity.

| Case | Ccy | Opening | Deposits | Withdrawals | Closing | Txns |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `01-year-rollover-dec-jan` | USD | 15,000.00 | 13,150.50 | 4,571.00 | 23,579.50 | 4 |
| `02-unsigned-section-headers` | USD | 28,450.10 | 9,460.90 | 4,235.00 | 33,676.00 | 4 |
| `03-dual-debit-credit-columns` | GBP | 9,200.45 | 5,140.75 | 1,435.20 | 12,906.00 | 4 |
| `04-trailing-minus-signs` | USD | 5,000.00 | 3,250.00 | 2,465.00 | 5,785.00 | 4 |
| `05-multiline-ach-swift-memos` | USD | 41,000.00 | 14,500.00 | 13,035.50 | 42,464.50 | 3 |
| `06-uae-bilingual-mixed-headers` | AED | 85,000.00 | 24,000.00 | 33,361.00 | 75,639.00 | 4 |
| `07-running-balance-trap-rows` | USD | 12,000.00 | 2,850.00 | 2,140.25 | 12,709.75 | 3 |
| `08-brought-carried-forward-rows` | AUD | 18,000.00 | 7,150.50 | 5,550.50 | 19,600.00 | 4 |
| `09-european-datev-comma-sh` | EUR | 14,250.75 | 4,850.25 | 3,350.50 | 15,750.50 | 3 |
| `10-multi-page-repeated-headers-footers` | SGD | 30,000.00 | 11,600.50 | 8,950.50 | 32,650.00 | 5 |
| `11-fx-fee-split-subrows` | EUR | 6,500.00 | 4,575.00 | 152.90 | 10,922.10 | 4 |
| `12-credit-card-inverted-polarity` | USD | -1,450.00 | 1,485.00 | 1,225.40 | -1,190.40 | 5 |

Case 09 is the DATEV comma. The opening prints as `14.250,75`. Case 12 sets `statement_sign_inverted` to true: a card statement that stores charges and payments on the opposite sign from a checking account. Copy the printed signs into a checking export and the identity fails.

Case 01 covers 2025-12-16 through 2026-01-15. The rows print `MM/DD`. A parser that keeps December's year for the January rows posts them into the wrong period, and the closing balance still looks plausible if you only glance at it.

## Run the check

Node.js 18 or newer. No packages.

```bash
git clone https://github.com/n9896027/bank-statement-pdf-quirks.git
cd bank-statement-pdf-quirks
npm test
```

`npm test` runs `tests/verify-corpus.mjs`. That file regenerates the twelve PDFs, CSVs, and QBO files, then checks the PDF header, the `startxref` offset, and the integer identity above.

Open `docs/tieout-bench.html` in a browser on your machine. GitHub's file view does not run the script. Pick a fixture. The residual has to be `0` minor units. Typed totals stay in the page.

The PDF inspector at <https://picily.com/tools/pdf-bank-statement-inspector/> reads `/Info`, XMP, and extra `%%EOF` revisions in the browser. It does not parse the transactions, and it does not export QBO.

`statement-tieout-cli` repeats the integer identity on a CSV in a shell, and exits 2 when the residual is not zero: <https://github.com/n9896027/statement-tieout-cli>.

## What the layouts break

Full table: `catalog/banks-quirks-55.json` (US 18, UK and EU/DATEV 15, UAE and GCC 8, Canada/Australia/APAC 14).

| Profile | What the parser gets wrong |
| --- | --- |
| Chase-style US checking | `MM/DD` with the year missing, and a daily ending balance that looks like a ledger row |
| Bank of America business | Two-column checks-paid grid and inline subtotals |
| Wells Fargo business | Unpadded `M/D` dates and blank intermediate balances |
| U.S. Bank | Trailing minus (`1,420.50-`) which `Number()` does not accept as negative |
| Barclays, HSBC UK, NatWest | `BROUGHT FORWARD` / `CARRIED FORWARD` and ditto dates |
| Deutsche Bank, Sparkasse | `1.250,75` and DATEV `S` / `H` |
| Emirates NBD, ADCB, FAB, Wio | Bilingual headers and `0.00` placeholders in the other amount column |
| MUFG | Zero-decimal JPY, so a hardcoded `/ 100` divides yen by a hundred |
| ICICI business | Indian grouping `12,34,567.89` |
| Corporate cards (Amex, Spark, Brex-style) | Charges printed positive and payments printed negative |

Each of the twelve PDFs is PDF 1.4 with a matching `.golden.csv` and `.golden.qbo`. Regional notes: `docs/us-banks.md`, `docs/uk-eu-datev.md`, `docs/uae-apac-fintech.md`, `docs/reconciliation-math.md`.

## Contributing

Add a quirk with a synthetic statement. Do not commit a real account number, a real customer name, or a scanned statement. MIT license.
