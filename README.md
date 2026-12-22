# Bank Statement PDF Quirks

A test corpus for statement parsers and accounting exports. Each of the 30 synthetic PDF 1.4 statements comes with a golden CSV, a QBO file and JSON metadata. The [manifest](corpus/manifest.json) lists every path. All accounts and transactions are fictional. Each metadata file sets `synthetic_only` to `true`.

## Run the checks

Node.js 18+ and zero npm packages. From the repository root, run

```sh
npm test
```

The verifier regenerates expected bytes in memory and compares them with the checked-in files. It checks the 55-profile catalog, PDF cross-references, page streams, CSV running balances, QBO amounts, merchant text and FITIDs. The test suite also reads printed posting lines and layout-specific controls for cases 01–10 and 13–30. The verifier reads this generator's PDF structure. It is a fixture test, not a general PDF importer.

To rebuild the artifacts and offline presets after editing a case, run

```sh
npm run generate
npm test
```

Open [the tie-out worksheet](docs/tieout-bench.html) from a local checkout in a browser. The file works offline. Edit a total, replay a duplicate in case 18 or try merging wallets in case 17. The four fields use integer minor units internally. The reference ledger stays fixed when you type.

```text
opening_minor + deposits_minor - withdrawals_minor = closing_minor
```

## Benchmark an export

Run the bundled QBO files against the golden CSV rows and statement metadata, or supply your own exports.

```sh
npm run bench
npm run --silent bench -- --json
npm run --silent bench -- --format markdown --input ./my-exports
```

For candidate mode, put one `<case-id>.qbo` per case in the input directory, for example `21-short-dates-across-new-year.qbo`. Use the fixture OFX dialect with closed transaction blocks, two-decimal amounts, CREDIT or DEBIT types and the same posting order as the reference. Missing files and malformed rows fail the run. JSON uses strings for signed minor-unit deltas to preserve precision.

A candidate file may begin with one UTF-8 BOM and use LF or CRLF line endings. Supply one OFX statement, a closed transaction list and a ledger balance. Posting dates must include a valid calendar year, month and day. A printed date such as 12/31 is assigned a year only when exactly one date falls in the statement period. The scorecard never guesses an omitted QBO year.

The worksheet and fixture checks accept accounting parentheses and trailing minus signs. QBO amounts use a leading sign if needed, a decimal point and up to two fractional digits. The CSV generator prefixes formula-like merchant text with an apostrophe and rejects control characters in descriptions. Negative amounts remain numeric.

Use the manifest paths for case 20. Its files live under `corpus/20-encrypted-pdf-header/`, and the original case ID still names candidate exports.

The table reports three independent row checks and a statement-level balance check.

- **Zero delta** requires the expected currency, ending balance and a zero residual in that currency. No currencies are added together.
- **Polarity** checks the amount sign and transaction type. **Dates** use the first eight digits of DTPOSTED. **Amounts** must agree to the cent.
- Each case uses the larger of expected and observed row counts as its denominator. Missing files receive zero correct rows. All checks must pass for exit code 0.

The default score measures consistency between the bundled exports. To evaluate a parser, feed it the PDFs and run the benchmark against its QBO files. Case 30 shows why a zero residual alone can miss two extra rows.

## Synthetic statements

Amounts below are in major currency units. Each link opens a directory with the PDF, `.golden.csv`, `.golden.qbo` and `.meta.json`. The entries column counts normalized postings.

| Case | Currency | Opening | Deposits | Withdrawals | Closing | Entries |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [`01-year-rollover-dec-jan`](corpus/01-year-rollover-dec-jan/) | USD | 15,000.00 | 13,150.50 | 4,571.00 | 23,579.50 | 4 |
| [`02-unsigned-section-headers`](corpus/02-unsigned-section-headers/) | USD | 28,450.10 | 9,460.90 | 4,235.00 | 33,676.00 | 4 |
| [`03-dual-debit-credit-columns`](corpus/03-dual-debit-credit-columns/) | GBP | 9,200.45 | 5,140.75 | 1,435.20 | 12,906.00 | 4 |
| [`04-trailing-minus-signs`](corpus/04-trailing-minus-signs/) | USD | 5,000.00 | 3,250.00 | 2,465.00 | 5,785.00 | 4 |
| [`05-multiline-ach-swift-memos`](corpus/05-multiline-ach-swift-memos/) | USD | 41,000.00 | 14,500.00 | 13,035.50 | 42,464.50 | 3 |
| [`06-uae-bilingual-mixed-headers`](corpus/06-uae-bilingual-mixed-headers/) | AED | 85,000.00 | 24,000.00 | 33,361.00 | 75,639.00 | 4 |
| [`07-running-balance-trap-rows`](corpus/07-running-balance-trap-rows/) | USD | 12,000.00 | 2,850.00 | 2,140.25 | 12,709.75 | 3 |
| [`08-brought-carried-forward-rows`](corpus/08-brought-carried-forward-rows/) | AUD | 18,000.00 | 7,150.50 | 5,550.50 | 19,600.00 | 4 |
| [`09-european-datev-comma-sh`](corpus/09-european-datev-comma-sh/) | EUR | 14,250.75 | 4,850.25 | 3,350.50 | 15,750.50 | 3 |
| [`10-multi-page-repeated-headers-footers`](corpus/10-multi-page-repeated-headers-footers/) | SGD | 30,000.00 | 11,600.50 | 8,950.50 | 32,650.00 | 5 |
| [`11-fx-fee-split-subrows`](corpus/11-fx-fee-split-subrows/) | EUR | 6,500.00 | 4,575.00 | 152.90 | 10,922.10 | 4 |
| [`12-credit-card-inverted-polarity`](corpus/12-credit-card-inverted-polarity/) | USD | -1,450.00 | 1,485.00 | 1,225.40 | -1,190.40 | 5 |
| [`13-uk-three-col-sort-code-rollover`](corpus/13-uk-three-col-sort-code-rollover/) | GBP | 3,000.00 | 2,000.75 | 899.95 | 4,100.80 | 4 |
| [`14-ca-au-dualcol-multiline-rollover`](corpus/14-ca-au-dualcol-multiline-rollover/) | CAD | 5,000.00 | 1,016.10 | 318.75 | 5,697.35 | 4 |
| [`15-paypal-gross-fee-net-settlement`](corpus/15-paypal-gross-fee-net-settlement/) | USD | 300.00 | 1,730.50 | 1,550.80 | 479.70 | 5 |
| [`16-corporate-card-no-running-balance`](corpus/16-corporate-card-no-running-balance/) | USD | -800.00 | 820.50 | 573.95 | -553.45 | 5 |
| [`17-multicurrency-sgd-and-mixed-ccy-trap`](corpus/17-multicurrency-sgd-and-mixed-ccy-trap/) | SGD | 2,000.00 | 685.40 | 254.25 | 2,431.15 | 3 |
| [`18-cross-month-continuity-and-dedup`](corpus/18-cross-month-continuity-and-dedup/) | USD | 1,000.00 | 1,205.00 | 575.25 | 1,629.75 | 4 |
| [`19-qbo-sgml-escaping-and-fitid-bounds`](corpus/19-qbo-sgml-escaping-and-fitid-bounds/) | USD | 900.00 | 5.00 | 39.98 | 865.02 | 3 |
| [`20-password-protected-pdf-header`](corpus/20-encrypted-pdf-header/) | USD | 1,500.00 | 625.40 | 99.35 | 2,026.05 | 3 |
| [`21-short-dates-across-new-year`](corpus/21-short-dates-across-new-year/) | USD | 850.00 | 905.40 | 640.40 | 1,115.00 | 3 |
| [`22-fx-rounding-and-refund`](corpus/22-fx-rounding-and-refund/) | USD | 2,000.00 | 134.41 | 137.84 | 1,996.57 | 3 |
| [`23-overdraft-parentheses`](corpus/23-overdraft-parentheses/) | GBP | 125.00 | 111.10 | 186.00 | 50.10 | 3 |
| [`24-trailing-minus-reversal`](corpus/24-trailing-minus-reversal/) | CAD | 2,500.00 | 1,045.25 | 2,090.50 | 1,454.75 | 3 |
| [`25-card-cr-dr-inversion`](corpus/25-card-cr-dr-inversion/) | USD | -600.00 | 745.80 | 245.80 | -100.00 | 3 |
| [`26-subtotals-between-pages`](corpus/26-subtotals-between-pages/) | AUD | 5,000.00 | 5,400.00 | 3,500.00 | 6,900.00 | 4 |
| [`27-page-spanning-memo`](corpus/27-page-spanning-memo/) | SGD | 8,000.00 | 650.50 | 1,800.25 | 6,850.25 | 2 |
| [`28-euro-comma-value-date`](corpus/28-euro-comma-value-date/) | EUR | 1,234.56 | 1,234.56 | 1,510.49 | 958.63 | 3 |
| [`29-leap-day-overnight`](corpus/29-leap-day-overnight/) | GBP | 900.00 | 210.01 | 13.01 | 1,097.00 | 3 |
| [`30-pending-released-rebooked`](corpus/30-pending-released-rebooked/) | USD | 1,000.00 | 2.45 | 144.90 | 857.55 | 3 |

### Checks beyond a zero residual

- **13 and 14** span December and January. Case 13 separates the sort code from the account ID. Case 14 keeps two postings on the same day after a wrapped Canadian merchant name.
- **15 and 16** test summaries. For PayPal settlements, gross less fee equals net. For corporate cards, check section totals and invert the printed signs once. Running balances in the card CSV are calculated.
- **17 and 18** test consolidation. Reject the USD wallet before summing SGD. Check continuity between months even if each period balances independently. The duplicate in case 18 changes the residual by -12525 cents.
- **19** preserves `&`, `<`, `>` and `"` in merchant names. Two same-day purchases of 19.99 retain distinct FITIDs of at most 32 characters.
- **20** uses a deterministic legacy RC4 PDF fixture. Its public test password is `statement-demo-2026`. Use it only for reader compatibility tests. The golden files remain readable without a password.

- **21–25** cover yearless posting dates, a refund at a different exchange rate, overdraft parentheses, suffix signs and card liabilities.
- **26–30** cover dated subtotals, a memo split across pages, decimal commas, leap-day cutoffs and pending holds.

For an optional independent check of case 20, run this with Python and an existing installation of pypdf. Neither is needed by the Node test suite.

```sh
python3 - <<'PYTHON'
from pathlib import Path
from pypdf import PdfReader

reader = PdfReader(next(Path("corpus").glob("20-*/*.pdf")), strict=True)
assert reader.is_encrypted and not reader.decrypt("wrong")
assert reader.decrypt("statement-demo-2026")
text = reader.pages[0].extract_text()
assert "CEDAR INVOICE" in text and "625.40" in text
print("Password and amount verified")
PYTHON
```

## Layout catalog

The [catalog](catalog/banks-quirks-55.json) groups 55 profiles across the US (18), UK and Europe (15), UAE and GCC (8), and Canada, Australia and Asia-Pacific (14). Tags identify parsing scenarios to test. Layouts vary across products and versions. The fixtures make no claim of issuer certification or live import acceptance.

- [US checking and corporate cards](docs/us-banks.md) covers payment settlement, card sections, duplicate rows, QBO text and password handling.
- [UK and European layouts](docs/uk-eu-datev.md) covers sort codes, missing years, DATEV amounts, Wise and Revolut.
- [UAE, GCC, Canada, Australia and Asia-Pacific](docs/uae-apac-fintech.md) covers wrapped merchants, balance suffixes, SGD wallets and currency boundaries.
- [Reconciliation in minor units](docs/reconciliation-math.md) explains the integer arithmetic and failure controls.

## Contributing

Use fictional identifiers and transactions only. Include the expected ledger and a test for the failure mode. See the [MIT license](LICENSE).

## Related tools

For client statements, [StatementLocal desktop](https://statementlocal.app/download/) converts PDFs to accounting formats offline. For PDF structure and metadata checks, see the [Picily PDF Bank Statement Inspector](https://picily.com/tools/pdf-bank-statement-inspector/).
