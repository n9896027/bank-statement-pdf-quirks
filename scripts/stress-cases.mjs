// Amounts and ISO dates are independent expectations for the printed rows.
// Totals, page carryovers, value dates and FX quotations are deliberately printed too.
export function stressCases(statement, tx) {
  return [
    statement("21-short-dates-across-new-year", "Yearless posting dates", "USD",
      "2026-12-28", "2027-01-04", 85000, ["short_dates", "year_rollover", "value_date"], [
        tx("2026-12-28", "NORTH RENT", -62500),
        tx("2026-12-31", "NIGHT DEPOSIT", 90540),
        tx("2027-01-04", "WIRE FEE", -1540)
      ], [[
        "Opening balance  850.00",
        "Posted  Value   Details                                 Amount",
        "12/28   12/29   NORTH RENT                             -625.00",
        "12/31   01/02   NIGHT DEPOSIT                          +905.40",
        "01/04   01/04   WIRE FEE                                -15.40",
        "Closing balance  1,115.00"
      ]], { note: "Infer the posting year from the eight-day period. The December deposit settles in January." }),

    statement("22-fx-rounding-and-refund", "FX refund at a new rate", "USD",
      "2026-02-01", "2026-02-28", 200000, ["fx_spread", "foreign_amount", "fee_split"], [
        tx("2026-02-02", "HOTEL BERLIN", -13580),
        tx("2026-02-03", "FX SERVICE", -204),
        tx("2026-02-07", "HOTEL REFUND", 13441)
      ], [[
        "Opening balance  2,000.00",
        "Posted      Details               Original      Rate        Booked USD",
        "2026-02-02  HOTEL BERLIN          EUR 123.45    1.1000         -135.80",
        "2026-02-03  FX SERVICE                                            -2.04",
        "2026-02-07  HOTEL REFUND          EUR 123.45    1.0888         +134.41",
        "Memo only - exchange difference USD 1.39",
        "Closing balance  1,996.57"
      ]], { note: "The EUR refund uses a new rate. The USD 1.39 loss is already in the two booked amounts. Post the fee once." }),

    statement("23-overdraft-parentheses", "Overdraft in parentheses", "GBP",
      "2026-03-01", "2026-03-31", 12500, ["parentheses", "overdraft", "running_balance"], [
        tx("2026-03-02", "VAN LEASE", -18600),
        tx("2026-03-04", "LEASE REBATE", 4000),
        tx("2026-03-05", "BACS IN", 7110)
      ], [[
        "Opening balance  125.00",
        "Posted      Details                     Amount      Balance",
        "2026-03-02  VAN LEASE                 (186.00)      (61.00)",
        "2026-03-04  LEASE REBATE                 40.00      (21.00)",
        "2026-03-05  BACS IN                      71.10        50.10",
        "Closing balance  50.10"
      ]], { note: "Read parentheses separately in each column. The rebate is a credit even while the account is overdrawn." }),

    statement("24-trailing-minus-reversal", "Trailing minus and reversal", "CAD",
      "2026-04-01", "2026-04-30", 250000, ["trailing_minus", "reversal", "repeated_reference"], [
        tx("2026-04-14", "EFT REF A-19", -104525),
        tx("2026-04-14", "REVERSAL REF A-19", 104525),
        tx("2026-04-14", "EFT REF A-20", -104525)
      ], [[
        "Opening balance  2,500.00",
        "Posted      Details                      Amount",
        "2026-04-14  EFT REF A-19              1,045.25-",
        "2026-04-14  REVERSAL REF A-19          1,045.25",
        "2026-04-14  EFT REF A-20              1,045.25-",
        "Closing balance  1,454.75"
      ]], { note: "Keep all three postings. Only the minus after the last digit marks a debit. A hyphen in a reference has no sign." }),

    statement("25-card-cr-dr-inversion", "Card charges and credits", "USD",
      "2026-05-01", "2026-05-31", -60000, ["card_liability", "cr_dr", "inverted_polarity"], [
        tx("2026-05-04", "RAIL PASS", -24580),
        tx("2026-05-06", "REFUND RAIL", 4580),
        tx("2026-05-14", "PAYMENT", 70000)
      ], [[
        "Opening amount due  600.00",
        "Posted      Details                      Activity    Due",
        "2026-05-04  RAIL PASS                   245.80 DR    845.80",
        "2026-05-06  REFUND RAIL                  45.80 CR    800.00",
        "2026-05-14  PAYMENT                     700.00 CR    100.00",
        "Closing amount due  100.00"
      ]], { note: "The amount due is a liability. DR increases the debt and CR reduces it. Check the sign of the closing balance." }),

    statement("26-subtotals-between-pages", "Page and cycle subtotals", "AUD",
      "2026-06-01", "2026-06-30", 500000, ["page_subtotal", "balance_forward", "dated_summary"], [
        tx("2026-06-03", "INVOICE M1", 450000),
        tx("2026-06-14", "STOCK", -315025),
        tx("2026-06-15", "INSURANCE", -34975),
        tx("2026-06-30", "INVOICE M2", 90000)
      ], [[
        "Opening balance  5,000.00",
        "Posted      Details                         Amount",
        "2026-06-03  INVOICE M1                   +4,500.00",
        "2026-06-14  STOCK                        -3,150.25",
        "2026-06-14  PAGE SUBTOTAL                +1,349.75",
        "2026-06-14  CARRIED FORWARD               6,349.75"
      ], [
        "2026-06-15  BROUGHT FORWARD               6,349.75",
        "Posted      Details                         Amount",
        "2026-06-15  INSURANCE                      -349.75",
        "2026-06-30  INVOICE M2                     +900.00",
        "2026-06-30  CYCLE SUBTOTAL               +1,900.00",
        "Closing balance  6,900.00"
      ]], { note: "Skip the two dated subtotals and both balance carryovers. Only four entries affect the ledger." }),

    statement("27-page-spanning-memo", "Memo across a page break", "SGD",
      "2026-07-01", "2026-07-31", 800000, ["continuation", "page_break", "memo_date"], [
        tx("2026-07-02", "FAST LANTERN TRADING PO 17 / 2026-06-30 PART 2 OF 3", -180025),
        tx("2026-07-05", "PAYNOW EAST BAY UNIT 05-02", 65050)
      ], [[
        "Opening balance  8,000.00",
        "Posted      Details                          Amount",
        "2026-07-02  FAST LANTERN TRADING          -1,800.25",
        "            PO 17 / 2026-06-30"
      ], [
        "Posted      Details                          Amount",
        "            PART 2 OF 3",
        "2026-07-05  PAYNOW EAST BAY                 +650.50",
        "            UNIT 05-02",
        "Closing balance  6,850.25"
      ]], { note: "Join the continuation across the repeated page heading. The purchase order date belongs in the memo." }),

    statement("28-euro-comma-value-date", "European amount columns", "EUR",
      "2026-08-01", "2026-08-31", 123456, ["decimal_comma", "grouping_dot", "dual_date"], [
        tx("2026-08-03", "SEPA LINDEN", 123456),
        tx("2026-08-11", "MIETE", -150050),
        tx("2026-08-26", "GEBUEHR", -999)
      ], [[
        "Opening balance  1.234,56",
        "Buchung     Valuta      Details               Soll        Haben",
        "03.08.2026  04.08.2026  SEPA LINDEN                    1.234,56",
        "11.08.2026  10.08.2026  MIETE             1.500,50",
        "26.08.2026  26.08.2026  GEBUEHR               9,99",
        "Closing balance  958,63"
      ]], { note: "Use the booking date and read 1.234,56 as 123456 cents. Soll is the debit column and Haben is the credit column.", decimal_comma: true }),

    statement("29-leap-day-overnight", "Leap day and midnight", "GBP",
      "2028-02-28", "2028-03-02", 90000, ["leap_day", "posting_date", "cutoff"], [
        tx("2028-02-29", "MIDNIGHT POS", -1001),
        tx("2028-02-29", "BACS PAY", 21001),
        tx("2028-03-01", "NIGHT BUS", -300)
      ], [[
        "Opening balance  900.00",
        "Posted      Local event         Details                 Amount",
        "2028-02-29  28 Feb 23:59        MIDNIGHT POS            -10.01",
        "2028-02-29  29 Feb 08:00        BACS PAY               +210.01",
        "2028-03-01  29 Feb 23:58        NIGHT BUS                -3.00",
        "Closing balance  1,097.00"
      ]], { note: "Keep 29 February in this leap year. Use the posting date even when local events occurred the previous night." }),

    statement("30-pending-released-rebooked", "Hold replaced by capture", "USD",
      "2026-10-01", "2026-10-31", 100000, ["pending", "hold_release", "partial_capture"], [
        tx("2026-10-05", "CAPTURE K7", -7245),
        tx("2026-10-05", "CAPTURE K8", -7245),
        tx("2026-10-06", "CREDIT K7", 245)
      ], [[
        "Opening balance  1,000.00",
        "Posted      Details                       Amount    State",
        "2026-10-03  AUTH K7                       -80.00    PENDING",
        "2026-10-05  RELEASE K7                    +80.00    HOLD",
        "2026-10-05  CAPTURE K7                    -72.45    BOOKED",
        "2026-10-05  CAPTURE K8                    -72.45    BOOKED",
        "2026-10-06  CREDIT K7                      +2.45    BOOKED",
        "Closing balance  857.55"
      ]], { note: "The hold and release cancel each other but neither belongs in the ledger. Keep both equal captures with distinct references." })
  ];
}
