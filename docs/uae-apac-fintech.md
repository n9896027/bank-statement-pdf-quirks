# UAE, GCC, Canada, Australia and Asia-Pacific

The [catalog](../catalog/banks-quirks-55.json) includes eight UAE and GCC profiles and fourteen Canadian, Australian and Asia-Pacific profiles. The numbered cases are synthetic exercises.

## UAE and GCC

Case 06 uses a placeholder for an Arabic heading. It tests header placement and zero-filled inactive amount cells. It does not test Arabic shaping or OCR. For Emirates NBD and ADCB layouts, group spans by row and column before reading the amounts. For Al Rajhi, distinguish calendar labels before parsing dates. Select the currency scale per account. AED uses two decimal places, while KWD, BHD and OMR use three.

## Canada and Australia

- **BMO Canada and RBC**. Check whether an indented line contains a reference or a new posting. TD Canada Trust profiles also include compact dates such as `DEC29`. Scotiabank profiles include bilingual headers.
- **CommBank and Westpac**. A merchant location or value date can wrap beneath the transaction. Case 14 uses CAD and a shared dual-column layout with `DD Mon YYYY`. Join the Vancouver order memo to 30 December 2025. Keep both 2 January 2026 entries even though the second follows a continuation line.
- **ANZ and NAB**. Exclude page totals and carried balances. In case 08, `CR` denotes a positive cash balance. The two copies of the page boundary balance represent no movement.

## Singapore and multi-currency accounts

Case 10 repeats page headings. Case 17 tests currency boundaries relevant to DBS multi-currency and cross-border digital accounts. Interpret `S$` in the SGD wallet separately from `US$` in the USD wallet. Its three SGD entries close at S$2,431.15. A US$75.00 credit belongs only to the USD wallet. The metadata field `mixed_currency_trap` describes the rejected merge. OCBC profiles also distinguish transaction and value dates. UOB and HSBC HK may abbreviate carried balances as B/F or C/F.

For MUFG yen amounts, use zero decimal places. For ICICI, validate Indian digit grouping such as `12,34,567.89` before stripping separators.

Run `npm test` from the root. See the [corpus table](../README.md#synthetic-statements) and [reconciliation checks](reconciliation-math.md).
