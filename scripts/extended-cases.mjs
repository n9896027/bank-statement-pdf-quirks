import { stressCases } from "./stress-cases.mjs";
import { demoPassword } from "./pdf-security.mjs";

const tx = (date, description, amount_minor) => ({ date, description, amount_minor });
const settlements = [
  { date: "2026-03-04", ref: "P41", gross_minor: 125000, fee_minor: 3655, net_minor: 121345 },
  { date: "2026-03-11", ref: "P42", gross_minor: 48050, fee_minor: 1425, net_minor: 46625 }
];

export function extendedCases(page) {
  function statement(id, title, currency, start, end, opening, quirks, transactions, pages, checks = {}) {
    const number = id.slice(0, 2);
    const account = "SYN-" + currency + "-00" + number;
    const card = number === "16" || number === "25";
    return {
      id, title: "Synthetic Case " + number + " - " + title, bank_style: title,
      account_id: account, account_type: card ? "CREDITCARD" : "CHECKING",
      statement_sign_inverted: card, currency, decimals: 2,
      period_start: start, period_end: end, opening_minor: opening,
      quirks_tested: quirks, transactions, checks,
      renderPages() {
        return pages.map((lines, i) => page([
          { text: "SYNTHETIC  /  " + title, bold: true, size: 12 },
          `${start} to ${end}    ${currency}    Account: ${account}    Page ${i + 1} of ${pages.length}`,
          "", ...lines
        ], 740, 18));
      }
    };
  }

  return [
    statement("13-uk-three-col-sort-code-rollover", "UK business current account", "GBP",
      "2025-12-16", "2026-01-15", 300000, ["three_columns", "sort_code", "year_rollover"], [
        tx("2025-12-29", "FASTER PAYMENT WREN", 124025),
        tx("2025-12-31", "DIRECT DEBIT RENT", -89000),
        tx("2026-01-02", "BACS CREDIT ALDER", 76050),
        tx("2026-01-08", "ACCOUNT FEE", -995)
      ], [[
        "Sort Code: 00-00-00    Business current account",
        "Opening balance  3,000.00",
        "",
        "Date    Details                        Money out      Money in       Balance",
        "29 Dec  FASTER PAYMENT WREN                           1,240.25      4,240.25",
        "31 Dec  DIRECT DEBIT RENT                 890.00                    3,350.25",
        "02 Jan  BACS CREDIT ALDER                               760.50      4,110.75",
        "08 Jan  ACCOUNT FEE                         9.95                    4,100.80",
        "",
        "Closing balance  4,100.80"
      ]]),
    statement("14-ca-au-dualcol-multiline-rollover", "Canadian business chequing", "CAD",
      "2025-12-20", "2026-01-19", 500000, ["dual_columns", "merchant_continuation", "year_rollover"], [
        tx("2025-12-30", "MAPLE PRINT VANCOUVER BC ORDER 28 DEC 2025", -23460),
        tx("2025-12-31", "INTERAC CREDIT FIR", 95000),
        tx("2026-01-02", "HARBOUR SUPPLY TORONTO ON", -8415),
        tx("2026-01-02", "EFT CREDIT SPRUCE", 6610)
      ], [[
        "Opening balance  5,000.00", "",
        "Date          Merchant                         Debit      Credit     Balance",
        "30 Dec 2025   MAPLE PRINT                     234.60                4,765.40",
        "              VANCOUVER BC",
        "              ORDER 28 DEC 2025",
        "31 Dec 2025   INTERAC CREDIT FIR                          950.00    5,715.40",
        "02 Jan 2026   HARBOUR SUPPLY                   84.15                5,631.25",
        "              TORONTO ON",
        "02 Jan 2026   EFT CREDIT SPRUCE                            66.10    5,697.35",
        "", "Closing balance  5,697.35"
      ]]),
    statement("15-paypal-gross-fee-net-settlement", "PayPal Business settlement", "USD",
      "2026-03-01", "2026-03-31", 30000, ["gross_fee_net", "fee_split"], [
        ...settlements.flatMap(s => [
          tx(s.date, s.ref + " SALE", s.gross_minor), tx(s.date, s.ref + " FEE", -s.fee_minor)
        ]),
        tx("2026-03-15", "BANK PAYOUT", -150000)
      ], [[
        "Opening balance  300.00", "",
        "Date          Reference                      Gross        Fee          Net",
        "2026-03-04    P41 SALE                    1,250.00      36.55     1,213.45",
        "2026-03-11    P42 SALE                      480.50      14.25       466.25",
        "2026-03-15    BANK PAYOUT                -1,500.00       0.00    -1,500.00",
        "", "Closing balance  479.70"
      ]], { settlements }),
    statement("16-corporate-card-no-running-balance", "US corporate card", "USD",
      "2026-04-01", "2026-04-30", -80000, ["credit_card_inverted", "no_running_balance", "section_totals"], [
        tx("2026-04-02", "AUTOPAY", 80000),
        tx("2026-04-07", "ATLAS HOSTING", -42050),
        tx("2026-04-10", "ATLAS CREDIT", 2050),
        tx("2026-04-14", "CEDAR RAIL", -12345),
        tx("2026-04-21", "WREN TAXI", -3000)
      ], [[
        "Previous amount due  800.00", "",
        "Posted         Activity                                      Amount",
        "Payments",
        "2026-04-02     AUTOPAY                                      -800.00",
        "Payments total                                              -800.00", "",
        "Virtual card A",
        "2026-04-07     ATLAS HOSTING                                 420.50",
        "2026-04-10     ATLAS CREDIT                                  -20.50",
        "Card A total                                                 400.00", "",
        "Virtual card B",
        "2026-04-14     CEDAR RAIL                                    123.45",
        "2026-04-21     WREN TAXI                                      30.00",
        "Card B total                                                 153.45", "",
        "New amount due  553.45"
      ]], { running_balance_printed: false, printed_section_totals_minor: [-80000, 40000, 15345] }),
    statement("17-multicurrency-sgd-and-mixed-ccy-trap", "Singapore multi-currency account", "SGD",
      "2026-05-01", "2026-05-31", 200000, ["sgd_prefix", "mixed_currency_trap"], [
        tx("2026-05-04", "FAST CREDIT PIER", 68540),
        tx("2026-05-08", "GIRO UTILITIES", -15525),
        tx("2026-05-19", "PAYNOW STUDIO", -9900)
      ], [[
        "SGD wallet    Opening S$2,000.00",
        "2026-05-04    FAST CREDIT PIER            S$685.40",
        "2026-05-08    GIRO UTILITIES             -S$155.25",
        "2026-05-19    PAYNOW STUDIO               -S$99.00",
        "SGD wallet    Closing S$2,431.15", "",
        "USD wallet    Opening US$100.00",
        "2026-05-20    WIRE CREDIT                 US$75.00",
        "USD wallet    Closing US$175.00"
      ]], { mixed_currency_trap: {
        action: "reject_merge", ledger_currency: "SGD", foreign_currency: "USD",
        foreign_amount_minor: 7500, foreign_description: "WIRE CREDIT"
      } }),
    statement("18-cross-month-continuity-and-dedup", "Monthly account statements", "USD",
      "2026-01-01", "2026-02-28", 100000, ["month_continuity", "overlap_dedup"], [
        tx("2026-01-12", "J01 CLIENT WIRE", 82500),
        tx("2026-01-31", "J02 FREIGHT", -12525),
        tx("2026-02-02", "F01 SALES BATCH", 38000),
        tx("2026-02-14", "F02 LEASE", -45000)
      ], [[
        "January 2026    Opening 1,000.00",
        "2026-01-12    J01 CLIENT WIRE                 825.00",
        "2026-01-31    J02 FREIGHT                    -125.25",
        "January 2026    Closing 1,699.75"
      ], [
        "February 2026   Opening 1,699.75",
        "Prior activity",
        "2026-01-31    J02 FREIGHT                    -125.25",
        "Current activity",
        "2026-02-02    F01 SALES BATCH                 380.00",
        "2026-02-14    F02 LEASE                      -450.00",
        "February 2026   Closing 1,629.75"
      ]], { continuity: {
        january_closing_minor: 169975, february_opening_minor: 169975,
        broken_opening_minor: 169976, duplicate_reference: "J02", raw_residual_minor: -12525
      } }),
    statement("19-qbo-sgml-escaping-and-fitid-bounds", "Merchant text and repeated amounts", "USD",
      "2026-06-01", "2026-06-30", 90000, ["sgml_escaping", "fitid_bounds"], [
        tx("2026-06-05", 'PINE & CO <EAST> "A"', -1999),
        tx("2026-06-05", 'PINE & CO <EAST> "B"', -1999),
        tx("2026-06-08", "CREDIT <RETURN> & HANDLING", 500)
      ], [[
        "Opening balance  900.00",
        '2026-06-05    PINE & CO <EAST> "A"                  -19.99',
        '2026-06-05    PINE & CO <EAST> "B"                  -19.99',
        "2026-06-08    CREDIT <RETURN> & HANDLING              5.00",
        "Closing balance  865.02"
      ]], { fitid_max_length: 32 }),
    statement("20-password-protected-pdf-header", "Password-protected current account", "USD",
      "2026-07-01", "2026-07-31", 150000, ["encrypted_pdf", "password_required"], [
        tx("2026-07-03", "CEDAR INVOICE", 62540),
        tx("2026-07-09", "OFFICE SUPPLIES", -8735),
        tx("2026-07-21", "WIRE FEE", -1200)
      ], [[
        "Opening balance  1,500.00",
        "2026-07-03    CEDAR INVOICE                    625.40",
        "2026-07-09    OFFICE SUPPLIES                  -87.35",
        "2026-07-21    WIRE FEE                         -12.00",
        "Closing balance  2,026.05"
      ]], { encryption: { filter: "Standard", revision: 2, cipher: "RC4-40", test_password: demoPassword } }),
    ...stressCases(statement, tx)
  ];
}
