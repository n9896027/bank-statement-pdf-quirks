# UK, European & DATEV Bank Statement PDF Quirks (15 Institutions)

UK high-street banks, European SEPA institutions, and German DATEV-oriented business statements introduce localized number formats, date-order ambiguity, and page-boundary balance rows that routinely break U.S.-centric parsers.

## 1. `DD/MM/YYYY` vs `MM/DD/YYYY` Silent Flip
Affected profiles: **Santander UK**, **Monzo**, **Starling**, **Revolut**, **ING NL**, **Deutsche Bank**, **Commerzbank**, **Sparkasse**, **N26**.

- A date like `04/05/2026` means **4 May 2026** in the UK/EU, not April 5.
- If a CSV or QBO pipeline feeds `04/05/2026` into a US-locale importer without normalizing to ISO-8601 (`2026-05-04`) or OFX `YYYYMMDD` (`20260504`), transactions from the 1st through the 12th silently land in the wrong month.

## 2. Brought Forward & Carried Forward Page-Break Rows
Affected profiles: **Barclays**, **HSBC UK**, **NatWest**, **Commerzbank**, **Sparkasse**.

- Multi-page UK and German statements insert synthetic balance rows inside the transaction table at every page boundary:
  - `BALANCE BROUGHT FORWARD` / `Übertrag` (top of page N)
  - `BALANCE CARRIED FORWARD` / `Zwischensumme` (bottom of page N)
- These rows share the exact Balance column X-coordinate of normal transactions. Treating them as real movements breaks tie-out immediately.

## 3. Ditto Date Omission (Same-Day Blank Dates)
Affected profiles: **Barclays**, **HSBC UK**, **NatWest**.

- When four payments clear on `05 Jan`, only the first row prints `05 Jan`. Rows 2–4 leave the Date column blank.
- **Safe resolution rule**: Carry forward `lastTransactionDate` across subsequent rows within the same page/ledger block whenever the amount columns contain a valid numeric entry and the date column is empty.

## 4. European Decimal Commas, Space Thousands & `S`/`H` Polarity (DATEV)
Affected profiles: **Deutsche Bank**, **Commerzbank**, **Sparkasse**, **BNP Paribas**, **ING NL**, **N26**.

- German statements format numbers as `1.250,75` (period = thousands separator, comma = decimal separator).
- French statements (**BNP Paribas**) use a non-breaking space (`U+00A0`) as the thousands separator: `1 450,20`.
- German DATEV statements frequently indicate polarity with trailing `S` (*Soll* = debit/outflow) and `H` (*Haben* = credit/inflow), or Dutch `Af` (debit) / `Bij` (credit) at **ING NL**.
- **DATEV Buchungsstapel caution**: Confirm whether the accounting target expects German CSV (`;` delimiter, comma decimal, explicit `S`/`H` column) or Xero/QBO signed dot-decimal minor units.

## 5. Multi-Currency Fintech & Pending Sections
Affected profiles: **Revolut Business**, **Wise Business**, **Monzo Business**, **Starling Business**.

- **Pending transactions trap (Revolut)**: Pending card authorizations printed in a trailing section are *excluded* from the statement Closing Balance. Including them guarantees reconciliation failure.
- **FX sub-row trap (Wise / Revolut / N26)**: Cross-border transactions embed original currency amounts (`USD 420.00 @ 1.0842`) inside the description block. Anchor extraction by column X-coordinates, never by scanning for the first or last monetary regex match on a line.
- **Overdraft suffix (`D` / `OD`)**: UK banks mark overdrawn balances with a trailing `D` or `OD` (`1,240.15 D`). Convert to negative minor units (`-124015`) before checking running balances.
