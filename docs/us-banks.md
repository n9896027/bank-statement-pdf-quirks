# U.S. Bank Statement PDF Parsing Quirks (18 Institutions)

U.S. business checking and corporate card statements share a common lineage of mainframe report generators, which means visually simple PDFs frequently hide structural traps in the underlying text stream.

## 1. Year-Rollover Omission (`MM/DD` Without Year)
Affected profiles: **Chase Business**, **Wells Fargo**, **PNC**, **Truist**, **TD Bank US**, **BMO US**, **Citizens**, **Fifth Third**, **Regions**.

- Rows print `12/29`, `12/31`, `01/02`, `01/04` without a four-digit year.
- The statement period header contains the anchor range, e.g. `December 16, 2025 through January 15, 2026`.
- **Safe resolution rule**: Parse `(periodStartYear, periodStartMonth)` and `(periodEndYear, periodEndMonth)`. When `periodStartYear !== periodEndYear`, map months `>= periodStartMonth` to `periodStartYear` and months `<= periodEndMonth` to `periodEndYear`. Never assume the current system clock year.

## 2. Unsigned Section-Based Polarity
Affected profiles: **Chase**, **Bank of America**, **PNC**, **Truist**, **TD Bank US**, **Citizens**, **Regions**.

- Amounts under `DEPOSITS AND ADDITIONS` and `ELECTRONIC WITHDRAWALS` are both formatted as unsigned positives (`1,450.00`).
- A stateless line regex cannot infer debit vs. credit polarity.
- **Safe resolution rule**: Maintain a finite-state section parser (`OPENING`, `DEPOSITS`, `CHECKS`, `WITHDRAWALS`, `FEES`, `DAILY_BALANCE`). Reset polarity whenever a recognized section banner appears, and stop emitting transactions once `DAILY ENDING BALANCE` begins.

## 3. Daily Ending Balance Trap Tables
Affected profiles: **Chase**, **Wells Fargo**, **PNC**, **TD Bank US**, **BMO US**, **Regions**.

- Many U.S. banks append a two-column `Daily Ending Balance` table on the final page:
  ```text
  12/28   42,180.50      01/03   48,910.25
  12/30   41,620.00      01/05   46,310.75
  ```
- Because each pair looks like `<date> <amount>`, generic regex extractors ingest daily balances as real transactions and destroy reconciliation.

## 4. Multi-Column Check Grids (`Checks Paid`)
Affected profiles: **Bank of America** (2-column), **Fifth Third** (2-column), **PNC** (3-column).

- Checks are laid out in parallel newspaper columns on the same horizontal baseline:
  `1042  12/29  450.00    1043  12/30  1,200.00    1044* 01/02  89.50`
- Asterisks (`1044*`) indicate a gap in check sequence numbers.
- **Safe resolution rule**: Cluster PDF text spans by X-coordinate bands before line joining, and strip trailing `*` markers from check numbers while preserving the check reference in `<CHECKNUM>` for `.QBO`.

## 5. Trailing Minus Signs & Parenthesized Negatives
Affected profiles: **U.S. Bank** (`1,420.50-`), **Citizens** (`(45.00)`).

- JavaScript `Number("1,420.50-")` returns `NaN`.
- Normalize sign tokens before parsing into integer cents:
  - Leading `-` -> negative
  - Trailing `-` -> negative
  - Matching outer `(...)` -> negative

## 6. Credit Card Polarity Inversion
Affected profiles: **Capital One Spark Card**, **Brex Card**, **American Express Corporate Card**.

- Bank checking statements represent spending as negative (`-250.00`) and deposits as positive (`+5,000.00`).
- Credit card statements represent purchases as positive (`250.00`) and payments/credits as negative (`-2,500.00`).
- **QuickBooks `.QBO` / Xero rule**: Verify `<ACCTTYPE>CREDITCARD</ACCTTYPE>` vs `<ACCTTYPE>CHECKING</ACCTTYPE>` and invert `<TRNAMT>` polarity accordingly so expenses do not import as refunds.

## 7. Multi-Line ACH & Wire Continuation Rows
Affected profiles: **All 18 U.S. banks**, especially **Chase**, **Bank of America**, **Citibank**, **Mercury**, **SVB (First Citizens)**.

- ACH rows routinely span 3–5 lines (`ORIG CO NAME`, `CO ENTRY DESCR`, `IND ID`, `TRACE #`), and continuation lines often embed secondary dates (e.g. `EFF DATE 251230` or `12/30/2025`).
- Only start a new transaction when a date token appears within the left-most date X-coordinate column band.
