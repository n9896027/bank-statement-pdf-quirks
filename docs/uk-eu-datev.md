# UK, European and DATEV layouts

The [catalog](../catalog/banks-quirks-55.json) covers 15 UK and European profiles. The cases below isolate layout features using synthetic data.

## UK business accounts

- **Barclays, HSBC UK and NatWest**. In case 03 a blank date with a populated amount column inherits the last transaction date inside the same section. A balance brought or carried forward marks a boundary. Case 08 demonstrates this pattern across two pages.
- **Barclays, Lloyds and Starling**. Check the positions of outgoing amounts, incoming amounts and balances separately. Case 13 prints `Money out`, `Money in` and `Balance`. The sort code `00-00-00` is a branch placeholder. The account field alone supplies the QBO account ID.
- **Year rollover**. Case 13 spans 16 December 2025 through 15 January 2026. Resolve `31 Dec` and `02 Jan` within that interval. A correct residual alone cannot validate the year.
- **Monzo and Santander UK**. Interpret numeric day-first dates using the profile. A balance suffix such as `OD` may indicate an overdraft.

## European amounts and digital accounts

Case 09 uses German decimal commas. Read `1.250,75` as 125075 cents. For this account, `S` (Soll) marks an outflow and `H` (Haben) an inflow. Deutsche Bank and Sparkasse profiles also include booking and value dates. Keep the posting date consistent throughout the export. Check for space grouping in French layouts and `Af` or `Bij` in Dutch ones.

For **Wise Business** and **Revolut Business**, distinguish an original currency memo from a posting and a pending hold from a settled debit. In case 11 the EUR fee changes cash while the quoted USD amount does not. If a second wallet has its own balances, apply the [case 17 currency check](uae-apac-fintech.md) before combining rows.

Run `npm test` from the root. See the [corpus table](../README.md#synthetic-statements) and [reconciliation checks](reconciliation-math.md).
