# Bank Statement PDF Quirks (55+ Global Banks · Synthetic Corpus · Exact-Cent Benchmarks)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Banks Cataloged](https://img.shields.io/badge/Banks%20Cataloged-55-emerald.svg)](catalog/banks-quirks-55.json)
[![Synthetic Corpus](https://img.shields.io/badge/Synthetic%20Cases-12%20PDF%20%2B%20CSV%20%2B%20QBO-orange.svg)](corpus/manifest.json)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0%20(Node%20Stdlib)-brightgreen.svg)](package.json)

An open-source engineering field guide and deterministic test suite documenting **how real bank statement PDFs break naive parsers** across 55 global institutions—complete with a zero-dependency synthetic PDF/CSV/QBO benchmark corpus and integer minor-unit reconciliation proofs.

> **Looking for a production-ready local converter instead of maintaining 55+ parser rules by hand?**
> - **[StatementLocal](https://statementlocal.app/?utm_source=github&utm_medium=bank_quirks_repo)** — 100% local offline Rust WASM + Tauri engine converting messy bank PDFs into QuickBooks `.QBO`, Xero CSV & Excel with exact-cent reconciliation (`$0` cloud upload, free 3-second browser preflight at **[statementlocal.app/preflight](https://statementlocal.app/preflight/?utm_source=github&utm_medium=bank_quirks_repo)**, and a `$119` Founding Lifetime Pass).
> - **[Picily](https://picily.com/?utm_source=github&utm_medium=bank_quirks_repo)** — Free zero-upload browser inspector to strip hidden EXIF/PDF metadata and redact bank screenshots before sharing bug reports.
> - **[statement-tieout-cli](https://github.com/n9896027/statement-tieout-cli)** — Zero-dependency Node.js CLI to verify exact-cent ledger tie-out in CI or shell pipelines.

---

## Why This Repository Exists

Most PDF-to-CSV prototypes pass on one clean sample statement and silently corrupt client books on the next 20 banks. Common silent failure modes include:
- **December-to-January year rollover** on `MM/DD` statements that drop the year on every row.
- **Unsigned section tables** where deposits and withdrawals are both printed as positive numbers.
- **Daily Ending Balance & Carried Forward rows** getting ingested as phantom transactions.
- **European comma decimals (`1.250,75`)**, German DATEV **`S`/`H` (Soll/Haben)** markers, UAE **bilingual RTL headers**, Australian **`CR`/`DR` balance suffixes**, zero-decimal **JPY**, and Indian **2-2-3 lakh/crore grouping**.
- **IEEE-754 floating-point drift** creating `±$0.01` reconciliation residuals on high-volume statements.

---

## Global 55-Bank Quirks Matrix (Highlights)

Full machine-readable dataset: [`catalog/banks-quirks-55.json`](catalog/banks-quirks-55.json) (US: 18 · UK & EU/DATEV: 15 · UAE & GCC: 8 · Canada/Australia/APAC: 14).

| Bank / Account Profile | Region | Date Format | Year-Rollover | Unsigned Sections | Multi-Line Memo | Trailing Minus | Balance Trap | Primary Accounting Gotcha |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **JPMorgan Chase Business** | US | `MM/DD` | Yes | Yes | Yes | No | Yes | Daily Ending Balance table mimics ledger rows |
| **Bank of America Business** | US | `MM/DD/YY` | No | Yes | Yes | No | Yes | 2-column Checks Paid grid & inline subtotals |
| **Wells Fargo Business** | US | `M/D` | Yes | Dual Col | Yes | No | Yes | Unpadded dates + blank intermediate balances |
| **U.S. Bank Business** | US | `MMM DD` | Yes | Yes | Yes | **Yes** | Yes | Trailing minus (`1,420.50-`) fails `Number()` |
| **PNC Bank Treasury** | US | `MM/DD` | Yes | Yes | Yes | No | Yes | 3-up horizontal newspaper check grid |
| **Capital One Spark / Amex / Brex Card** | US | `MMM DD` / `MM/DD/YY` | Mixed | Signed | Yes | No | Yes | **Inverted polarity** (charges `+`, payments `-`) |
| **Mercury / Relay Financial** | US | `MMM DD, YYYY` | No | Signed | Yes | No | Yes | Multi-account PDFs & internal envelope pairs |
| **Barclays / HSBC UK / NatWest** | UK | `DD MMM` | Yes | Dual Col | Yes | No | **Yes** | `BROUGHT/CARRIED FORWARD` + same-day ditto dates |
| **Revolut / Wise Business** | UK/EU | `DD MMM YYYY` | No | Dual/Signed | Yes | No | **Yes** | Pending auth section & inline FX sub-rows |
| **Deutsche Bank / Commerzbank / Sparkasse** | DE (DATEV) | `DD.MM.YYYY` | No | `S`/`H` | Yes | **Yes** | Yes | `1.250,75` comma decimal + Soll/Haben (`S`/`H`) |
| **BNP Paribas / ING Business NL** | FR/NL | `DD.MM` / `DD-MM-YYYY` | FR Yes | Dual / `Af`/`Bij` | Yes | No | Yes | Non-breaking space thousands (`1 450,20`) |
| **Emirates NBD / ADCB / FAB / Wio** | UAE | `DD/MM/YYYY` | No | Dual Col | Yes | No | Yes | Bilingual RTL headers & ADCB `0.00` placeholders |
| **Al Rajhi / QNB** | GCC | `DD/MM/YYYY` | No | Dual Col | Yes | No | Yes | Hijri dual-calendar headers & 3-decimal GCC risk |
| **RBC / TD Canada / Scotiabank / BMO** | CA | `DD MMM` / `DEC29` | Yes | Dual Col | Yes | No | Yes | TD compact `DEC29` dates & bilingual FR/EN headers |
| **CommBank / ANZ / Westpac / NAB** | AU | `DD MMM` | Yes | Dual Col | Yes | No | Yes | `CR` suffix on positive balances & page totals |
| **DBS / OCBC / UOB / HSBC HK** | SG/HK | `DD MMM YYYY` | HK Yes | Dual Col | Yes | No | Yes | Multi-currency composite PDFs & `B/F` / `C/F` tags |
| **MUFG Bank Japan** | JP | `YYYY/MM/DD` | No | Dual Col | Yes | No | Yes | **Zero-decimal JPY** breaks hardcoded `/ 100` |
| **ICICI Bank Business** | IN | `DD-MM-YYYY` | No | Dual Col | Yes | No | Yes | Indian `12,34,567.89` 2-2-3 comma grouping |

---

## 12-Case Synthetic Dirty PDF Corpus (`0` PII)

Every fixture in `corpus/` is generated deterministically from pure Node.js standard libraries with **100% fictional accounts and transactions** (`synthetic_only: true`). Each case ships 4 synchronized artifacts:
- `<case>.pdf` — Valid PDF 1.4 file containing deliberate layout traps
- `<case>.golden.csv` — Exact integer `amount_minor`, `running_balance_minor`, and deterministic `fitid`
- `<case>.golden.qbo` — Import-ready QuickBooks OFX/QBO 1.x ledger
- `<case>.meta.json` — Opening, deposits, withdrawals, closing balances, and tested quirk tags

| # | Case ID | Currency | Pages | Layout Traps Verified |
| :-: | :--- | :---: | :-: | :--- |
| 01 | `01-year-rollover-dec-jan` | USD | 1 | `MM/DD` Dec-to-Jan year inference, unsigned section headers |
| 02 | `02-unsigned-section-headers` | USD | 1 | Unsigned Deposits/Withdrawals/Fees sections + inline subtotals |
| 03 | `03-dual-debit-credit-columns` | GBP | 1 | X-coordinate Paid Out / Paid In columns + same-day ditto date omission |
| 04 | `04-trailing-minus-signs` | USD | 1 | Trailing minus (`1,245.60-`) mixed with parenthesized negatives `(320.00)` |
| 05 | `05-multiline-ach-swift-memos` | USD | 1 | 3–4 line ACH/SWIFT continuations with embedded value dates |
| 06 | `06-uae-bilingual-mixed-headers` | AED | 1 | Bilingual RTL header block, `0.00` opposite-column placeholders, `CR` balance |
| 07 | `07-running-balance-trap-rows` | USD | 1 | Tight amount/balance columns + trailing Daily Ending Balance table |
| 08 | `08-brought-carried-forward-rows` | AUD | 2 | Multi-page `BALANCE BROUGHT/CARRIED FORWARD` + `CR` balance suffixes |
| 09 | `09-european-datev-comma-sh` | EUR | 1 | European `1.250,75` comma decimals + German DATEV `S` / `H` polarity |
| 10 | `10-multi-page-repeated-headers-footers` | SGD | 3 | 3-page repeated headers, page counters, and dollar-bearing footer disclaimers |
| 11 | `11-fx-fee-split-subrows` | EUR | 1 | Original currency FX rate sub-rows, split FX fee rows, excluded Pending block |
| 12 | `12-credit-card-inverted-polarity` | USD | 1 | Inverted corporate card sign convention + employee cardmember subtotal row |

---

## Quick Start (3 Steps · Zero Dependencies)

Requires Node.js `>= 18`.

```bash
git clone https://github.com/n9896027/bank-statement-pdf-quirks.git
cd bank-statement-pdf-quirks
npm test
```

`npm test` runs [`tests/verify-corpus.mjs`](tests/verify-corpus.mjs), which:
1. Validates all 55 institutions and regional totals in `catalog/banks-quirks-55.json`.
2. Regenerates all 12 synthetic PDFs, golden CSVs, and golden `.QBO` files via `scripts/generate-synthetic-corpus.mjs`.
3. Audits every generated PDF at the raw byte level (`%PDF-1.4` header, exact `startxref` byte offset pointing to `xref`, page count, text streams, `%%EOF`).
4. Proves exact integer reconciliation (`Opening + Deposits - Withdrawals === Closing`, per-row running balance chain, and `.QBO` `<BALAMT>`/`<TRNAMT>`/`<FITID>` parity) with zero floating-point math.

---

## Regional Field Guides

- [U.S. Banks Field Guide (18 Institutions)](docs/us-banks.md)
- [UK, European & DATEV Field Guide (15 Institutions)](docs/uk-eu-datev.md)
- [UAE, GCC, Canada, Australia & APAC Field Guide (22 Institutions)](docs/uae-apac-fintech.md)
- [Exact-Cent Reconciliation Math & FITID Rules](docs/reconciliation-math.md)
- [LLM-Ready Structured Reference (`llms.txt`)](llms.txt)

---

## Production-Ready Local Solution & Related Tools

Building and maintaining bank-specific PDF parsers in-house is high-leverage only if PDF extraction is your core product. For accounting firms, bookkeepers, and finance teams that need zero-upload privacy and exact-cent proof out of the box:

- **[StatementLocal](https://statementlocal.app/?utm_source=github&utm_medium=bank_quirks_repo)** — 100% local offline **Rust WASM + Tauri** engine converting messy bank PDFs into QuickBooks `.QBO`, Xero CSV, and Excel with exact-cent reconciliation (`$0` cloud upload). Test any statement instantly with the free 3-second browser preflight at **[statementlocal.app/preflight](https://statementlocal.app/preflight/?utm_source=github&utm_medium=bank_quirks_repo)**, or lock in the **`$119` Founding Lifetime Pass**.
- **[Picily](https://picily.com/?utm_source=github&utm_medium=bank_quirks_repo)** — Free zero-upload browser inspector to strip hidden EXIF/PDF metadata and redact sensitive account numbers on bank screenshots before sharing with support or teammates.
- **[statement-tieout-cli](https://github.com/n9896027/statement-tieout-cli)** — Open-source zero-dependency Node.js CLI to verify exact-cent ledger tie-out (`Opening + Deposits - Withdrawals === Closing`) on any exported CSV.

---

## Contributing

Pull requests adding new regional bank quirks (with **synthetic-only** examples—never commit real customer statements, account numbers, or PII) are welcome under the [MIT License](LICENSE).
