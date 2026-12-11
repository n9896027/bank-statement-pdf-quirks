# UAE, GCC, Canada, Australia & APAC PDF Quirks (22 Institutions)

Statements across the UAE/GCC, Canada, Australia, Singapore, Hong Kong, Japan, and India introduce bilingual RTL headers, compact date tokens, `CR`/`DR` balance suffixes, Indian comma grouping, and non-2-decimal currencies.

## 1. UAE & GCC Bilingual Arabic/English Headers & RTL Glyph Order
Affected profiles: **Emirates NBD**, **ADCB**, **FAB**, **Mashreq NeoBiz**, **Dubai Islamic Bank**, **Al Rajhi Bank**, **QNB**.

- Bilingual corporate statements print Arabic headers right-to-left alongside English labels on the same baseline.
- Raw PDF text extraction libraries that sort spans solely by stream emission order (instead of `(page, y_bucket, x_left)`) scramble column headers and misalign Debit/Credit boundaries.
- **Zero-placeholder trap (ADCB)**: Rows frequently print `0.00` in the inactive Debit or Credit column instead of leaving it blank (`Debit: 0.00 | Credit: 12,500.00`). Parsers that grab the first non-empty amount token record `0.00` for every deposit.
- **Hijri dual-calendar headers (Al Rajhi KSA)**: Statement headers can show both Hijri (`1448/06/15`) and Gregorian (`2026/12/11`) dates. Restrict ledger date validation to Gregorian bounds unless an explicit Hijri converter is enabled.
- **GCC 3-decimal currencies**: While AED, SAR, and QAR use 2 decimal places (`100` minor units), neighboring **KWD**, **BHD**, and **OMR** use **3 decimal places** (`1,000` minor units). Never hardcode `scale = 100` for multi-currency GCC engines.

## 2. Canadian Compact Dates & Bilingual Headers
Affected profiles: **RBC**, **TD Canada Trust**, **Scotiabank**, **BMO Canada**.

- **TD Canada Trust** prints compact month-day tokens with zero whitespace: `DEC29`, `JAN02`. Standard whitespace tokenizers miss these dates unless a dedicated `^(JAN|FEB|...|DEC)\d{2}$` matcher is included.
- **RBC** omits dates on subsequent same-day rows and omits intermediate running balances until the last entry of the day.
- **Scotiabank / BMO Canada** Quebec business statements include bilingual English/French column headers (`Withdrawals / Retraits`), requiring bilingual header matchers.

## 3. Australian `CR`/`DR` Balance Suffixes & Page Totals
Affected profiles: **CommBank**, **ANZ**, **Westpac**, **NAB**.

- Australian bank statements print `CR` next to positive customer bank balances (`28,450.15 CR`) because a customer's deposit is a liability (credit) on the bank's books.
- **Critical accounting trap**: Do not treat `CR` on a bank balance as a negative number. From the account holder's asset ledger perspective, `CR` = positive cash balance and `DR` = overdrawn (negative) balance.
- **ANZ** emits `TOTALS AT END OF PAGE` rows containing both Debit and Credit page totals on a single line; strip them before summation.

## 4. APAC Multi-Currency Packs, Zero-Decimal JPY & Indian Grouping
Affected profiles: **DBS**, **OCBC**, **UOB**, **HSBC HK**, **MUFG Japan**, **ICICI India**.

- **Composite multi-currency PDFs (DBS MCA / HSBC HK / Wio UAE)**: One PDF bundles multiple currency accounts (e.g., SGD + USD + EUR) sequentially, each with its own Opening Balance and Closing Balance. Split the document into independent sub-ledgers before reconciliation.
- **Abbreviated carry-forward tags (UOB / HSBC HK)**: Look for `BALANCE B/F`, `BALANCE C/F`, `B/F BALANCE`, and `C/F BALANCE` in addition to full-word `BROUGHT FORWARD`.
- **Zero-decimal currencies (MUFG JPY)**: Japanese Yen has `0` decimal places (`1,250,000`). Hardcoding integer cent multiplication (`* 100`) or division (`/ 100`) shifts every amount by 100x.
- **Indian 2-2-3 lakh/crore grouping (ICICI India)**: Amounts formatted as `12,34,567.89` fail strict `^\d{1,3}(,\d{3})*\.\d{2}$` validation. Strip grouping commas only after confirming the decimal separator and validating digit-only payload.
