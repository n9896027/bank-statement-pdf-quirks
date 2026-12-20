# US checking, settlement and corporate cards

The [catalog](../catalog/banks-quirks-55.json) has 18 US profiles. They describe possible layouts. The numbered tests use fictional transactions and do not certify a particular issuer or version.

## Checking accounts

- **Chase, Wells Fargo and PNC**. Resolve abbreviated dates against the statement period. In case 01 the first January row belongs to 2026. Read unsigned deposits and withdrawals under their section headings in case 02.
- **Bank of America, Fifth Third and PNC**. Separate parallel checks-paid grids by horizontal position. A check-number suffix can indicate a sequence gap. Preserve the reference separately.
- **U.S. Bank and Citizens**. Case 04 includes a trailing minus and parentheses. Both encode debits.
- **Citibank Commercial and Mercury**. Keep ACH and wire references with their parent entry. Case 05 includes dates in a memo. Case 07 places a daily balance table below the ledger.
- **Overlapping periods**. Case 18 repeats J02 on a second statement. Check the prior closing balance against the new opening before matching the reference and posting details. Do not collapse entries solely by date and amount.

## Settlement and card exports

**PayPal Business** is the layout reference for case 15. Read gross, fee and net separately. P41 prints 1,250.00 gross, 36.55 fee and 1,213.45 net. Write two rows and check their sum against the printed net. The bank payout is a separate debit.

**Brex, Ramp and Citi commercial cards** are examples of products for which to test the card path separately from a cash account. Case 16 models virtual card sections, a credit and a payment with no running balance column. Check section totals before reversing the signs. In cases 12 and 16 the QBO statement uses `CCACCTFROM`. The CSV running balances are derived.

**Merchant text** in case 19 includes an ampersand, angle brackets and quotation marks. Decode the QBO entities once when comparing with CSV. Two purchases of 19.99 on the same date must retain different FITIDs.

**Password handling** in case 20 precedes extraction. The PDF header still reads `%PDF-1.4`. The trailer contains the encryption reference. The public password is `statement-demo-2026`. The fixture uses legacy RC4 solely to test compatibility.

Run `npm test` from the root. See the [corpus table](../README.md#synthetic-statements) and [reconciliation checks](reconciliation-math.md).
