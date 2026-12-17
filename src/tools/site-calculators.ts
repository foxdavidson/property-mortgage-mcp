/**
 * WEBSITE CALCULATORS
 *
 * Eight calculators that were live on foxdavidson.co.uk/calculators/ but not
 * yet in the MCP server. Each one is a straight port of the JavaScript on the
 * live page (taken 17 Dec 2026), so the connector gives the same figures as
 * the website. Defaults match the page's own defaults.
 *
 *  1. fd_commercial_mortgage_calculator   /calculators/commercial-mortgage-calculator/
 *  2. fd_semi_commercial_mortgage_calculator /calculators/semi-commercial-mortgage-calculator/
 *  3. fd_mortgage_borrowing_calculator    /calculators/mortgage-borrowing-calculator/
 *  4. fd_mortgage_repayment_calculator    /calculators/mortgage-repayment-calculator/
 *                                         (also the million pound mortgage calculator)
 *  5. fd_rental_yield_calculator          /calculators/buy-to-let-rental-yield-calculator/
 *  6. fd_self_build_mortgage_calculator   /calculators/self-build-mortgage-calculator/
 *  7. fd_hmo_valuation_calculator         /calculators/hmo-valuation-calculator/
 *  8. fd_investment_portfolio_mortgage_calculator
 *                                         /large-mortgages/investment-backed-mortgages/
 *
 * If a page's formula changes, change it here too.
 */

import { z } from "zod";
import { attribution } from "../lib/attribution.js";
import type { ToolResponse } from "../lib/types.js";

const r0 = (n: number) => Math.round(n);
const r2 = (n: number) => Number(n.toFixed(2));
const gbp = (n: number) => (n < 0 ? "-" : "") + "£" + Math.round(Math.abs(n)).toLocaleString("en-GB");
const ANN = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const COMMERCIAL_NOTE = "Commercial mortgages are not regulated by the FCA.";

function ciPayment(p: number, monthlyRate: number, months: number): number {
  if (monthlyRate === 0) return p / months;
  return (p * monthlyRate * Math.pow(1 + monthlyRate, months)) / (Math.pow(1 + monthlyRate, months) - 1);
}
function maxLoanFromPayment(monthlyPayment: number, annualRate: number, years: number): number {
  const r = annualRate / 12;
  const n = years * 12;
  if (r === 0) return monthlyPayment * n;
  return (monthlyPayment * (1 - Math.pow(1 + r, -n))) / r;
}

// ═════════════════════════════════════════════════════════════════════════
// 1. Commercial mortgage calculator
// ═════════════════════════════════════════════════════════════════════════

export const commercialInputSchema = z.object({
  mode: z
    .enum(["trading_business", "investment_property", "repayment"])
    .describe(
      "trading_business: owner-occupied or trading premises, maximum loan from EBITDA and a debt service cover ratio. " +
        "investment_property: let commercial property, maximum loan from gross rent and an interest cover ratio. " +
        "repayment: monthly cost of a given commercial loan."
    ),
  annual_ebitda_gbp: z.number().positive().optional().describe("trading_business: annual EBITDA or adjusted profit. Example: 18493."),
  min_dscr: z
    .enum(["1.25", "1.35", "1.50", "1.75", "2.00"])
    .default("1.50")
    .describe("trading_business: minimum DSCR. 1.25 strong covenant, 1.35 standard, 1.50 most trading business lenders (default), 1.75 conservative or specialist sector, 2.00 high-risk sector."),
  annual_gross_rent_gbp: z.number().positive().optional().describe("investment_property: annual gross rent. Lenders do not deduct operating costs."),
  icr: z
    .enum(["1.25", "1.40", "1.45"])
    .default("1.25")
    .describe("investment_property: interest cover. 1.25 limited company (default), 1.40 personal name, 1.45 personal name at stricter lenders."),
  stress_rate_pct: z
    .number()
    .positive()
    .max(30)
    .optional()
    .describe("Rate the loan is sized at. trading_business: the lender's stress rate, typically 5.75% to 7%. investment_property: about 8.5% notional for trackers, or the fixed rate on a 5-year-plus fix. Default 7 (trading) or 8.5 (investment)."),
  product_rate_pct: z
    .number()
    .positive()
    .max(30)
    .optional()
    .describe("investment_property: rate actually paid, used for the monthly payment only. repayment: the loan rate. Default 6.5."),
  loan_amount_gbp: z.number().positive().optional().describe("repayment: loan amount. Example: 500000."),
  term_years: z.number().int().min(1).max(35).default(25).describe("Loan term in years (1 to 35). Default 25."),
});
export type CommercialInput = z.infer<typeof commercialInputSchema>;

export function runCommercialMortgage(input: CommercialInput): ToolResponse<Record<string, unknown>> {
  const src = attribution("calculators/commercial-mortgage-calculator");
  const years = input.term_years;

  if (input.mode === "trading_business") {
    if (!input.annual_ebitda_gbp) throw new Error("annual_ebitda_gbp is required for trading_business mode.");
    const ebitda = input.annual_ebitda_gbp;
    const rate = (input.stress_rate_pct ?? 7) / 100;
    const dscr = parseFloat(input.min_dscr);
    const maxAnnualDebt = ebitda / dscr;
    const ciLoan = maxLoanFromPayment(maxAnnualDebt / 12, rate, years);
    const ciMonthly = ciPayment(ciLoan, rate / 12, years * 12);
    const ioLoan = maxAnnualDebt / rate;
    const ioMonthly = (ioLoan * rate) / 12;
    return {
      result: {
        mode: "trading_business",
        inputs_used: { annual_ebitda_gbp: ebitda, rate_pct: rate * 100, term_years: years, min_dscr: dscr },
        maximum_annual_debt_service_gbp: r0(maxAnnualDebt),
        capital_and_interest: { maximum_loan_gbp: r0(ciLoan), monthly_payment_gbp: r0(ciMonthly), dscr_at_this_loan: r2(ebitda / (ciMonthly * 12)) },
        interest_only: { maximum_loan_gbp: r0(ioLoan), monthly_payment_gbp: r0(ioMonthly), dscr_at_this_loan: r2(ebitda / (ioMonthly * 12)) },
        notes: [
          `Profit of ${gbp(ebitda)} at ${dscr.toFixed(2)}x cover supports ${gbp(maxAnnualDebt)} a year of loan payments, which is ${gbp(ciLoan)} on capital and interest over ${years} years at ${r2(rate * 100)}%.`,
          "The lender also caps the loan by loan to value, usually 65% to 75% of the property value for owner-occupied premises. The actual loan is the lower of the two.",
          "Professional practice lenders (dental, medical, veterinary, legal) often apply sector-specific cover and may lend on covenant and goodwill as well as property.",
          "Fox Davidson arranges commercial mortgages from £250,000 (from £1m in Scotland), whole of market, with no broker fee. " + COMMERCIAL_NOTE,
        ],
      },
      _source: src,
    };
  }

  if (input.mode === "investment_property") {
    if (!input.annual_gross_rent_gbp) throw new Error("annual_gross_rent_gbp is required for investment_property mode.");
    const gross = input.annual_gross_rent_gbp;
    const stress = (input.stress_rate_pct ?? 8.5) / 100;
    const actual = (input.product_rate_pct ?? 6.5) / 100;
    const icr = parseFloat(input.icr);
    const ioLoan = gross / icr / stress;
    const ioMonthly = (ioLoan * actual) / 12;
    const ciLoan = maxLoanFromPayment(gross / icr / 12, stress, years);
    const ciMonthly = ciPayment(ciLoan, actual / 12, years * 12);
    return {
      result: {
        mode: "investment_property",
        inputs_used: { annual_gross_rent_gbp: gross, stress_rate_pct: stress * 100, product_rate_pct: actual * 100, term_years: years, icr },
        interest_only: { maximum_loan_gbp: r0(ioLoan), monthly_payment_gbp: r0(ioMonthly), icr_at_this_loan: r2(gross / (ioLoan * stress)) },
        capital_and_interest: { maximum_loan_gbp: r0(ciLoan), monthly_payment_gbp: r0(ciMonthly), icr_at_this_loan: r2(gross / (ciLoan * stress)) },
        notes: [
          `Interest only: maximum loan = gross rent ÷ ICR ÷ stress rate = ${gbp(gross)} ÷ ${icr.toFixed(2)} ÷ ${r2(stress * 100)}% = ${gbp(ioLoan)}.`,
          "The loan is sized at the stress rate; monthly payments are shown at the product rate.",
          "The actual loan is the lower of this figure and the loan to value limit, typically 65% to 75% for commercial investment property.",
          "Fox Davidson arranges commercial mortgages from £250,000 (from £1m in Scotland), whole of market, with no broker fee. " + COMMERCIAL_NOTE,
        ],
      },
      _source: src,
    };
  }

  if (!input.loan_amount_gbp) throw new Error("loan_amount_gbp is required for repayment mode.");
  const loan = input.loan_amount_gbp;
  const rate = (input.product_rate_pct ?? 6.5) / 100;
  const ciMonthly = ciPayment(loan, rate / 12, years * 12);
  const ciTotal = ciMonthly * years * 12;
  const ioMonthly = (loan * rate) / 12;
  const ioInterest = ioMonthly * years * 12;
  return {
    result: {
      mode: "repayment",
      inputs_used: { loan_amount_gbp: loan, rate_pct: rate * 100, term_years: years },
      capital_and_interest: { monthly_payment_gbp: r0(ciMonthly), total_interest_gbp: r0(ciTotal - loan), total_cost_gbp: r0(ciTotal) },
      interest_only: { monthly_payment_gbp: r0(ioMonthly), total_interest_gbp: r0(ioInterest), total_cost_gbp: r0(ioInterest + loan) },
      notes: [COMMERCIAL_NOTE],
    },
    _source: src,
  };
}

export const commercialToolMetadata = {
  name: "fd_commercial_mortgage_calculator",
  title: "UK Commercial Mortgage Calculator (DSCR and ICR)",
  description:
    "Size a UK commercial mortgage. Trading business mode gives the maximum loan from EBITDA at a debt service cover ratio (1.25x to 2.00x), " +
    "capital and interest and interest only. Investment property mode gives the maximum loan from gross rent at an interest cover ratio (125%, 140%, 145%) " +
    "and a stress rate. Repayment mode gives monthly cost and total interest. Same formulas as the Fox Davidson commercial mortgage calculator. " +
    "Use when someone asks how much a business can borrow on its profit, what a commercial property's rent supports, or the cost of a commercial loan.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 2. Semi-commercial mortgage calculator
// ═════════════════════════════════════════════════════════════════════════

export const semiCommercialInputSchema = z.object({
  residential_rent_monthly_gbp: z.number().min(0).describe("Monthly rent from the residential part (flats). Example: 1500."),
  commercial_rent_monthly_gbp: z.number().min(0).describe("Monthly rent from the commercial part (shop, office). Example: 2667."),
  property_value_gbp: z.number().positive().describe("Property value. Example: 500000."),
  ltv_pct: z.number().min(50).max(80).default(75).describe("Blended loan to value, 50 to 80. Default 75."),
  ownership: z.enum(["ltd", "personal"]).default("ltd").describe("ltd: tested at 125% rental cover (default). personal: 140%."),
  rate_type: z.enum(["variable", "fixed"]).default("variable").describe("variable: tested at an 8% notional rate (default). fixed: tested at fixed_rate_pct."),
  fixed_rate_pct: z.number().min(1).max(15).default(6).describe("Fixed rate used when rate_type is fixed. Default 6."),
  payment_type: z.enum(["io", "repayment"]).default("io").describe("io: interest only (default). repayment: capital and interest."),
  term_years: z.number().int().min(5).max(30).default(25).describe("Term in years, 5 to 30. Default 25."),
});
export type SemiCommercialInput = z.infer<typeof semiCommercialInputSchema>;

export function runSemiCommercial(input: SemiCommercialInput): ToolResponse<Record<string, unknown>> {
  const annualRent = (input.residential_rent_monthly_gbp + input.commercial_rent_monthly_gbp) * 12;
  if (annualRent <= 0) throw new Error("Enter at least one rent figure.");
  const ltv = input.ltv_pct / 100;
  const icr = input.ownership === "ltd" ? 1.25 : 1.4;
  const notional = input.rate_type === "variable" ? 8 : input.fixed_rate_pct;
  const r = notional / 100;
  const icrLoan = annualRent / (icr * r);
  const ltvCap = input.property_value_gbp * ltv;
  const maxLoan = Math.min(icrLoan, ltvCap);
  const ltvBound = ltvCap <= icrLoan;
  const monthly = input.payment_type === "io" ? (maxLoan * r) / 12 : ciPayment(maxLoan, r / 12, input.term_years * 12);
  const achieved = annualRent / (maxLoan * r);
  return {
    result: {
      inputs_used: { ...input, annual_rent_gbp: annualRent, icr_required: icr, notional_rate_pct: notional },
      maximum_loan_gbp: r0(maxLoan),
      loan_supported_by_rent_gbp: r0(icrLoan),
      loan_to_value_cap_gbp: r0(ltvCap),
      limiting_factor: ltvBound ? "loan_to_value" : "rental_cover",
      monthly_payment_gbp: r0(monthly),
      loan_to_value_pct: Number(((maxLoan / input.property_value_gbp) * 100).toFixed(1)),
      achieved_rental_cover: r2(achieved),
      explanation: ltvBound
        ? `LTV is the limiting factor. Rental income supports a loan of ${gbp(icrLoan)} but the ${(ltv * 100).toFixed(1)}% LTV cap limits the loan to ${gbp(ltvCap)}. Achieved rental cover: ${achieved.toFixed(2)}x (required: ${icr.toFixed(2)}x).`
        : `Rental income is the limiting factor. At ${icr.toFixed(2)}x ICR and ${notional}% notional rate, gross rent of ${gbp(annualRent)}/yr supports a maximum loan of ${gbp(icrLoan)}. LTV would allow ${gbp(ltvCap)}.`,
      notes: ["Fox Davidson arranges semi-commercial mortgages from £250,000 (from £1m in Scotland), whole of market, with no broker fee. " + COMMERCIAL_NOTE],
    },
    _source: attribution("calculators/semi-commercial-mortgage-calculator"),
  };
}

export const semiCommercialToolMetadata = {
  name: "fd_semi_commercial_mortgage_calculator",
  title: "UK Semi-Commercial Mortgage Calculator",
  description:
    "Maximum loan on a UK semi-commercial (mixed use) property: residential plus commercial rent, tested at 125% (limited company) or 140% (personal name) " +
    "against an 8% notional rate or a fixed rate, capped by loan to value. Shows which limit binds and the monthly payment. " +
    "Same formulas as the Fox Davidson semi-commercial mortgage calculator. Use for shop-with-flat, office-over-flats and other mixed use questions.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 3. Mortgage borrowing calculator (income multiples by lender tier)
// ═════════════════════════════════════════════════════════════════════════

export const borrowingInputSchema = z.object({
  salary_1_gbp: z.number().min(0).describe("Applicant 1 basic salary before tax."),
  bonus_1_gbp: z.number().min(0).default(0).describe("Applicant 1 typical annual bonus or commission."),
  rsu_1_gbp: z.number().min(0).default(0).describe("Applicant 1 annual RSU or share vesting value."),
  salary_2_gbp: z.number().min(0).default(0).describe("Applicant 2 basic salary (0 for a single applicant)."),
  bonus_2_gbp: z.number().min(0).default(0).describe("Applicant 2 bonus or commission."),
  rsu_2_gbp: z.number().min(0).default(0).describe("Applicant 2 RSU or share vesting value."),
  monthly_commitments_gbp: z.number().min(0).default(0).describe("Monthly credit commitments (loans, car finance, credit cards)."),
  deposit_gbp: z.number().min(0).default(0).describe("Deposit available, used for an indicative purchase budget."),
});
export type BorrowingInput = z.infer<typeof borrowingInputSchema>;

export function runBorrowing(input: BorrowingInput): ToolResponse<Record<string, unknown>> {
  const r500 = (n: number) => Math.max(0, Math.floor(n / 500) * 500);
  const salaries = input.salary_1_gbp + input.salary_2_gbp;
  if (salaries <= 0) throw new Error("Enter at least one salary to calculate borrowing.");
  const bonuses = input.bonus_1_gbp + input.bonus_2_gbp;
  const rsus = input.rsu_1_gbp + input.rsu_2_gbp;
  const annCommit = input.monthly_commitments_gbp * 12;
  const stdInc = Math.max(0, salaries + 0.5 * bonuses - annCommit);
  const pbInc = Math.max(0, salaries + 0.75 * bonuses + 0.5 * rsus - annCommit);
  const joint = input.salary_2_gbp > 0;
  const grossInc = salaries + bonuses + rsus;
  const okEnh = stdInc >= 60000;
  const okJoint = joint && salaries >= 150000;
  const okPB = grossInc >= 545000;
  const tiers = [
    { tier: "Standard high street", multiple: "4.5x to 5x", qualifies: true, indicative_borrowing_gbp: r500(stdInc * 4.5), note: "Salary plus 50% of bonus, up to 5x with some lenders" },
    { tier: "Enhanced tiers", multiple: "5.5x", qualifies: okEnh, indicative_borrowing_gbp: okEnh ? r500(stdInc * 5.5) : 0, note: "For higher earners" },
    { tier: "Professional / high-earner schemes", multiple: "6x", qualifies: okEnh, indicative_borrowing_gbp: okEnh ? r500(stdInc * 6) : 0, note: "Higher earners, criteria apply" },
    { tier: "Joint high earners", multiple: "6.5x", qualifies: okJoint, indicative_borrowing_gbp: okJoint ? r500(stdInc * 6.5) : 0, note: okJoint ? "Joint salaries over £150,000, usually at 75% LTV or less" : "Needs two applicants with over £150,000 joint salary" },
    { tier: "Private bank", multiple: "6x+", qualifies: okPB, indicative_borrowing_gbp: okPB ? r500(pbInc * 6) : 0, note: okPB ? "Case by case; bonus at 75%, stock at 50%" : "Needs £300,000+ net income (about £545,000 gross) or £3m net assets" },
  ];
  const best = Math.max(...tiers.filter((t) => t.qualifies).map((t) => t.indicative_borrowing_gbp));
  return {
    result: {
      inputs_used: input,
      assessable_income_standard_gbp: r0(stdInc),
      indicative_maximum_borrowing_gbp: best,
      indicative_purchase_budget_gbp: input.deposit_gbp > 0 ? best + input.deposit_gbp : null,
      tiers,
      notes: [
        "Indicative maximum borrowing at the strongest tier qualified for. Lenders also run their own affordability models.",
        annCommit > 0 ? `Commitments of ${gbp(input.monthly_commitments_gbp)} per month reduce assessable income by ${gbp(annCommit)} per year in this model.` : "No monthly commitments entered.",
        "Fox Davidson arranges residential mortgages from £250,000, whole of market.",
      ],
    },
    _source: attribution("calculators/mortgage-borrowing-calculator"),
  };
}

export const borrowingToolMetadata = {
  name: "fd_mortgage_borrowing_calculator",
  title: "UK Mortgage Borrowing Calculator (income multiples by lender tier)",
  description:
    "How much can I borrow on a UK residential mortgage. Takes salary, bonus and RSUs for one or two applicants, monthly commitments and deposit, " +
    "and shows indicative borrowing at each lender tier: high street 4.5x to 5x, enhanced 5.5x, professional 6x, joint high earners 6.5x and private bank 6x+. " +
    "Same formulas as the Fox Davidson mortgage borrowing calculator.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 4. Mortgage repayment calculator (also the million pound calculator)
// ═════════════════════════════════════════════════════════════════════════

export const repaymentInputSchema = z.object({
  loan_amount_gbp: z.number().min(1000).describe("Loan amount. Example: 1000000."),
  rate_pct: z.number().positive().max(15).describe("Annual interest rate. Example: 4.5."),
  term_years: z.number().min(1).max(40).default(25).describe("Term in years. Default 25."),
  repayment_type: z.enum(["ci", "io", "pp"]).default("ci").describe("ci: capital and interest (default). io: interest only. pp: part and part."),
  interest_only_share_pct: z.number().min(1).max(99).default(50).describe("pp only: percentage of the loan on interest only. Default 50."),
  monthly_overpayment_gbp: z.number().min(0).default(0).describe("Optional extra monthly payment on a capital and interest loan, to see time and interest saved."),
});
export type RepaymentInput = z.infer<typeof repaymentInputSchema>;

export function runRepayment(input: RepaymentInput): ToolResponse<Record<string, unknown>> {
  const loan = input.loan_amount_gbp;
  const mr = input.rate_pct / 100 / 12;
  const n = input.term_years * 12;
  let monthly: number, total: number, interest: number, endBal: number, note: string;
  if (input.repayment_type === "ci") {
    monthly = ciPayment(loan, mr, n); total = monthly * n; interest = total - loan; endBal = 0;
    note = "Capital and interest. Each payment clears interest plus a slice of capital. Balance is zero at the end of the term.";
  } else if (input.repayment_type === "io") {
    monthly = loan * mr; total = monthly * n; interest = total; endBal = loan;
    note = "Interest only. The capital does not reduce. The full original loan is owed at the end of the term and needs an agreed repayment vehicle (property sale, investment portfolio, business sale, pension, bonus or RSU vesting).";
  } else {
    const ioSlice = loan * (input.interest_only_share_pct / 100);
    const ciSlice = loan - ioSlice;
    monthly = ciPayment(ciSlice, mr, n) + ioSlice * mr; total = monthly * n; interest = total - ciSlice; endBal = ioSlice;
    note = `Part and part. The capital and interest slice clears over the term. The interest-only slice (${Math.round(input.interest_only_share_pct)}% of the loan, ${gbp(ioSlice)}) is still owed at the end and needs an agreed repayment plan.`;
  }

  let overpayment: Record<string, unknown> | null = null;
  if (input.monthly_overpayment_gbp > 0) {
    const nn = Math.round(input.term_years * 12);
    const m = (loan * mr) / (1 - Math.pow(1 + mr, -nn));
    let b = loan, k = 0, ti = 0;
    while (b > 0.005 && k < nn) { const it = b * mr; ti += it; b = b + it - (m + input.monthly_overpayment_gbp); k++; }
    const early = nn - k;
    overpayment = {
      normal_monthly_payment_gbp: r0(m),
      overpayment_gbp: input.monthly_overpayment_gbp,
      cleared_in: `${Math.floor(k / 12)} years ${k % 12} months`,
      time_saved: `${Math.floor(early / 12)} years ${early % 12} months`,
      interest_saved_gbp: r0(Math.max(m * nn - loan - ti, 0)),
      basis: "Capital and interest loan. Check the lender's overpayment allowance, often 10% a year without charges during a fixed rate.",
    };
  }
  return {
    result: {
      inputs_used: input,
      monthly_payment_gbp: r0(monthly),
      total_paid_gbp: r0(total),
      total_interest_gbp: r0(interest),
      balance_owed_at_end_gbp: r0(endBal),
      explanation: note,
      overpayment,
    },
    _source: attribution(loan >= 1_000_000 ? "calculators/million-pound-mortgage-calculator" : "calculators/mortgage-repayment-calculator"),
  };
}

export const repaymentToolMetadata = {
  name: "fd_mortgage_repayment_calculator",
  title: "UK Mortgage Repayment Calculator (incl. £1m+ mortgages and overpayments)",
  description:
    "Monthly payment, total interest and balance owed at the end for a UK mortgage on capital and interest, interest only or part and part, " +
    "with an optional monthly overpayment showing time and interest saved. Covers large loans, including the cost of a million pound mortgage. " +
    "Same formulas as the Fox Davidson mortgage repayment and million pound mortgage calculators.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 5. Buy to let rental yield calculator
// ═════════════════════════════════════════════════════════════════════════

export const rentalYieldInputSchema = z.object({
  property_price_gbp: z.number().positive().describe("Purchase price or value. Example: 300000."),
  monthly_rent_gbp: z.number().positive().describe("Monthly rent. Example: 1600."),
  running_costs_pct: z.number().min(0).max(90).default(20).describe("Running costs as % of rent (letting, maintenance, insurance, voids). Default 20."),
  loan_amount_gbp: z.number().min(0).default(0).describe("Loan to test against the rent. 0 to skip."),
  pay_rate_pct: z.number().min(0).max(15).optional().describe("Mortgage rate actually paid, for monthly cash flow."),
  stress_rate_pct: z.number().positive().max(15).default(5.5).describe("Lender stress rate. Default 5.5."),
  icr_pct: z.enum(["125", "130", "135", "140", "145"]).default("125").describe("Rental cover required. 125 limited company (default), 140 or 145 personal name."),
});
export type RentalYieldInput = z.infer<typeof rentalYieldInputSchema>;

export function runRentalYield(input: RentalYieldInput): ToolResponse<Record<string, unknown>> {
  const rent = input.monthly_rent_gbp * 12;
  const cost = input.running_costs_pct / 100;
  const st = input.stress_rate_pct / 100;
  const icr = parseFloat(input.icr_pct) / 100;
  const loan = input.loan_amount_gbp;
  const max = rent / (icr * st);
  const need = (loan * icr * st) / 12;
  let verdict: string;
  if (loan <= 0) verdict = "Enter a loan to test it against the rent.";
  else if (max >= loan) verdict = `The rent passes the lender test for this loan, with ${gbp(max - loan)} to spare.`;
  else verdict = `The rent falls short by ${gbp(need - rent / 12)} a month. A five-year fix, a limited company, top slicing or a smaller loan could close the gap.`;
  return {
    result: {
      inputs_used: input,
      gross_yield_pct: r2((rent / input.property_price_gbp) * 100),
      net_yield_pct: r2(((rent * (1 - cost)) / input.property_price_gbp) * 100),
      monthly_cash_flow_gbp: input.pay_rate_pct ? r0((rent * (1 - cost) - loan * (input.pay_rate_pct / 100)) / 12) : null,
      maximum_loan_rent_supports_gbp: r0(max),
      rent_needed_for_this_loan_monthly_gbp: loan > 0 ? r0(need) : null,
      loan_to_value_pct: loan > 0 ? Number(((loan / input.property_price_gbp) * 100).toFixed(1)) : null,
      verdict,
      notes: ["Fox Davidson arranges buy to let mortgages from £500,000 per case (a single loan or a portfolio), whole of market."],
    },
    _source: attribution("calculators/buy-to-let-rental-yield-calculator"),
  };
}

export const rentalYieldToolMetadata = {
  name: "fd_rental_yield_calculator",
  title: "UK Buy to Let Rental Yield Calculator",
  description:
    "Gross and net rental yield, monthly cash flow, and whether the rent passes the lender rental cover test for a given loan (maximum loan the rent supports, " +
    "rent needed). Same formulas as the Fox Davidson buy to let rental yield calculator. For a fuller ICR test by ownership use btl_stress_tester.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 6. Self-build mortgage calculator
// ═════════════════════════════════════════════════════════════════════════

const SB_STAGES: [string, number][] = [
  ["Foundations", 0.15], ["Wall plate", 0.25], ["Roof and watertight", 0.2], ["First fix and plastering", 0.2], ["Completion", 0.2],
];

export const selfBuildInputSchema = z.object({
  plot_value_gbp: z.number().min(0).describe("Plot cost or value. Example: 450000."),
  plot_already_owned: z.boolean().default(false).describe("true if the plot is already owned (no plot purchase outlay)."),
  build_cost_gbp: z.number().positive().describe("Build cost. Example: 900000."),
  contingency_pct: z.number().min(0).max(50).default(10).describe("Contingency as % of build cost. Default 10."),
  fees_gbp: z.number().min(0).default(75000).describe("Professional fees, planning, warranty and other costs. Default 75000."),
  finished_value_gbp: z.number().positive().describe("Expected finished value (GDV). Example: 1900000."),
  cash_available_gbp: z.number().min(0).default(0).describe("Cash the client has available."),
  stage_release: z.enum(["arrears", "advance"]).default("arrears").describe("arrears: stage money released after each stage (default). advance: released before."),
  land_ltv_pct: z.number().min(0).max(100).default(60).describe("Advance against the plot, % of plot value. Default 60."),
  ltc_pct: z.number().min(0).max(100).default(75).describe("Maximum loan to total cost. Default 75."),
  ltv_finished_pct: z.number().min(0).max(100).default(70).describe("Maximum loan to finished value. Default 70."),
  build_months: z.number().min(3).max(48).default(18).describe("Build period in months. Default 18."),
  rate_pct: z.number().min(0).max(15).default(6).describe("Interest rate. Default 6."),
  term_years: z.number().min(5).max(40).default(25).describe("Mortgage term once built. Default 25."),
});
export type SelfBuildInput = z.infer<typeof selfBuildInputSchema>;

export function runSelfBuild(input: SelfBuildInput): ToolResponse<Record<string, unknown>> {
  const plot = input.plot_value_gbp, own = input.plot_already_owned, build = input.build_cost_gbp;
  const cont = (build * input.contingency_pct) / 100, fees = input.fees_gbp, gdv = input.finished_value_gbp;
  const adv = input.stage_release === "advance";
  const lland = input.land_ltv_pct / 100, ltc = input.ltc_pct / 100, ltv = input.ltv_finished_pct / 100;
  const months = Math.max(1, input.build_months), r = input.rate_pct / 100, term = Math.max(1, input.term_years);
  const capc = ltc * (plot + build + cont), capv = ltv * gdv, max = Math.max(0, Math.min(capc, capv));
  const outlay = (own ? 0 : plot) + build + cont + fees;
  const land = Math.min(lland * plot, max);
  const buildLoan = Math.max(0, max - land);
  const spend = build + cont;
  let drawn = land, out = (own ? 0 : plot) - land + fees, peak = Math.max(0, out), interest = (land * r * months) / 12;
  const stages = SB_STAGES.map(([name, share], i) => {
    const cost = spend * share, rel = Math.min(buildLoan * share, cost), mine = cost - rel;
    const remain = months * (1 - (i + 1) / SB_STAGES.length) + (months / SB_STAGES.length) * (adv ? 1 : 0);
    if (adv) { out += mine; peak = Math.max(peak, out); } else { out += cost; peak = Math.max(peak, out); out -= rel; }
    drawn += rel; interest += (rel * r * Math.max(0, remain)) / 12;
    return { stage: name, cost_gbp: r0(cost), lender_release_gbp: r0(rel), client_pays_gbp: r0(mine), total_drawn_gbp: r0(drawn) };
  });
  const need = outlay - max;
  const peakCash = Math.max(peak, need);
  const gap = input.cash_available_gbp - peakCash;
  const mr = r / 12, n = term * 12;
  const pmt = mr > 0 ? (max * mr) / (1 - Math.pow(1 + mr, -n)) : max / n;
  let route: string;
  if (max < 500000) route = "Below £500,000. We arrange self-build finance where the borrowing is £500,000 or more. A building society self-build mortgage through a self-build specialist is the usual route at this size.";
  else if (max <= 1000000) route = "£500,000 to £1 million. A building society self-build mortgage is usually the first route, but limits tighten as the loan rises (one lender publishes 80% to £600,000, 70% to £800,000 and 60% to £1 million). A private bank is worth comparing at the top of this band.";
  else if (max <= 1250000) route = "£1 million to £1.25 million. Only a handful of building society self-build products reach this size. Private banks and development finance for your own home are the main alternatives.";
  else route = "Over £1.25 million. This is private bank or development finance territory: the build is funded in drawdowns against a monitoring surveyor and refinanced onto a mortgage once the house is finished.";
  return {
    result: {
      inputs_used: input,
      total_outlay_gbp: r0(outlay),
      loan_cap_on_total_cost_gbp: r0(capc),
      loan_cap_on_finished_value_gbp: r0(capv),
      maximum_loan_gbp: r0(max),
      binding_limit: capc <= capv
        ? "The limit on total cost sets the loan. A higher finished value would not raise it."
        : "The limit on finished value sets the loan. The build costs more than the valuer thinks it adds.",
      land_advance_gbp: r0(land),
      stages,
      client_contribution_gbp: r0(Math.max(0, need)),
      peak_cash_needed_gbp: r0(peakCash),
      cash_position: gap >= 0 ? `${gbp(gap)} to spare` : `${gbp(-gap)} short`,
      build_period_interest_gbp: r0(interest),
      monthly_payment_once_built_gbp: r0(pmt),
      likely_route: route,
    },
    _source: attribution("calculators/self-build-mortgage-calculator"),
  };
}

export const selfBuildToolMetadata = {
  name: "fd_self_build_mortgage_calculator",
  title: "UK Self-Build Mortgage Calculator",
  description:
    "Self-build finance: maximum loan (lower of loan to cost and loan to finished value), land advance, stage-by-stage releases in arrears or advance, " +
    "peak cash needed, build period interest, monthly payment once built and the likely lender route by loan size. " +
    "Same formulas as the Fox Davidson self-build mortgage calculator.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 7. HMO valuation calculator
// ═════════════════════════════════════════════════════════════════════════

export const hmoInputSchema = z.object({
  annual_gross_rent_gbp: z.number().positive().describe("Annual gross rent from all rooms. Example: 84000."),
  operating_costs_pct: z.number().min(0).max(95).default(28).describe("Operating costs as % of rent (bills, management, maintenance, voids). Default 28."),
  yield_pct: z.number().min(1).max(20).default(8.5).describe("Investment yield a valuer would apply for the area. Default 8.5."),
  ltv_pct: z.number().min(0).max(85).default(75).describe("Lender loan to value. Default 75."),
  stress_rate_pct: z.number().min(1).max(15).default(6.5).describe("Lender stress rate. Default 6.5."),
  icr_pct: z.number().min(100).max(200).default(145).describe("Rental cover required. Default 145."),
});
export type HmoInput = z.infer<typeof hmoInputSchema>;

export function runHmoValuation(input: HmoInput): ToolResponse<Record<string, unknown>> {
  const gross = input.annual_gross_rent_gbp;
  const opPct = Math.min(input.operating_costs_pct, 95);
  const opAmount = gross * (opPct / 100);
  const noi = gross - opAmount;
  const val = noi / (input.yield_pct / 100);
  const loanLtv = val * (Math.min(input.ltv_pct, 100) / 100);
  const loanIcr = gross / ((input.stress_rate_pct / 100) * (input.icr_pct / 100));
  return {
    result: {
      inputs_used: input,
      gross_rent_gbp: r0(gross),
      operating_costs_gbp: r0(opAmount),
      net_operating_income_gbp: r0(noi),
      investment_value_gbp: r0(val),
      loan_on_value_gbp: r0(loanLtv),
      loan_on_rental_cover_gbp: r0(loanIcr),
      maximum_loan_gbp: r0(Math.min(loanLtv, loanIcr)),
      binding_constraint: loanLtv <= loanIcr
        ? "Loan to value is the binding constraint. The rent covers more than the valuation will release."
        : "Rental cover is the binding constraint. The valuation supports more than the rent will service at the stressed rate.",
      notes: [
        "Investment value = net operating income ÷ yield. Larger HMOs (usually 7+ bedrooms) are often valued this way rather than on bricks and mortar.",
        "Fox Davidson arranges HMO finance for HMOs of more than six bedrooms, from £500,000 per case, whole of market.",
      ],
    },
    _source: attribution("calculators/hmo-valuation-calculator"),
  };
}

export const hmoToolMetadata = {
  name: "fd_hmo_valuation_calculator",
  title: "UK HMO Valuation Calculator (investment method)",
  description:
    "Value a large HMO on the investment method (net operating income ÷ yield) and size the loan as the lower of loan to value and rental cover at a stress rate. " +
    "Same formulas as the Fox Davidson HMO valuation calculator.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// 8. Investment portfolio (investment-backed) mortgage calculator
// ═════════════════════════════════════════════════════════════════════════

export const portfolioInputSchema = z.object({
  portfolio_value_gbp: z.number().positive().describe("Investment portfolio value. Example: 3000000."),
  eligible_pct: z.number().min(0).max(100).default(100).describe("% of the portfolio a lender will count. Default 100."),
  other_income_gbp: z.number().min(0).default(0).describe("Other annual income (salary etc). Example: 150000."),
  draw_basis: z.enum(["3", "4", "5", "dep"]).default("4").describe("How the portfolio is turned into income: '3', '4' or '5' = that % a year (default 4), 'dep' = 90% of the portfolio spread over the term."),
  term_years: z.number().min(10).default(10).describe("Term used for the 'dep' basis, minimum 10. Default 10."),
  income_multiple: z.enum(["5.5", "6", "6.5"]).default("5.5").describe("Income multiple applied. Default 5.5."),
});
export type PortfolioInput = z.infer<typeof portfolioInputSchema>;

export function runPortfolioMortgage(input: PortfolioInput): ToolResponse<Record<string, unknown>> {
  const base = input.portfolio_value_gbp * (Math.min(100, input.eligible_pct) / 100);
  const T = Math.max(10, input.term_years);
  const m = parseFloat(input.income_multiple);
  const pinOf = (x: string) => (x === "dep" ? (base * 0.9) / T : (base * parseFloat(x)) / 100);
  const pinc = pinOf(input.draw_basis);
  const tinc = input.other_income_gbp + pinc;
  const loan = tinc * m;
  let flag: string | null = null;
  if (loan < 250000) flag = "This is below our £250,000 minimum.";
  else if (base < loan) flag = "The counted portfolio is smaller than the loan. Banks are most comfortable when the portfolio is at least as large as the mortgage, so expect closer questions on affordability.";
  return {
    result: {
      inputs_used: input,
      income_from_portfolio_gbp: r0(pinc),
      total_assessable_income_gbp: r0(tinc),
      indicative_loan_gbp: r0(loan),
      uplift_explanation: `The portfolio adds ${gbp(pinc * m)} to what other income supports on its own (${gbp(input.other_income_gbp * m)}).`,
      all_bases: ["3", "4", "5", "dep"].map((x) => {
        const pi = pinOf(x);
        return { basis: x === "dep" ? `90% over ${T} years` : `${x}%`, portfolio_income_gbp: r0(pi), total_income_gbp: r0(input.other_income_gbp + pi), indicative_loan_gbp: r0((input.other_income_gbp + pi) * m) };
      }),
      flag,
    },
    _source: attribution("large-mortgages/investment-backed-mortgages"),
  };
}

export const portfolioToolMetadata = {
  name: "fd_investment_portfolio_mortgage_calculator",
  title: "UK Investment-Backed Mortgage Calculator",
  description:
    "How much an investment portfolio adds to mortgage borrowing: turns the portfolio into assessable income (3%, 4% or 5% a year, or 90% spread over the term), " +
    "adds other income and applies a 5.5x to 6.5x multiple. Same formulas as the Fox Davidson investment portfolio mortgage calculator. " +
    "For the 90% over the term method by lender, see fd_lender_criteria_lookup with topic investments_as_income.",
  annotations: ANN,
};

// ═════════════════════════════════════════════════════════════════════════
// Registry used by server.ts and worker.ts
// ═════════════════════════════════════════════════════════════════════════

export const siteCalculatorTools = [
  { metadata: commercialToolMetadata, schema: commercialInputSchema, run: (i: unknown) => runCommercialMortgage(commercialInputSchema.parse(i)) },
  { metadata: semiCommercialToolMetadata, schema: semiCommercialInputSchema, run: (i: unknown) => runSemiCommercial(semiCommercialInputSchema.parse(i)) },
  { metadata: borrowingToolMetadata, schema: borrowingInputSchema, run: (i: unknown) => runBorrowing(borrowingInputSchema.parse(i)) },
  { metadata: repaymentToolMetadata, schema: repaymentInputSchema, run: (i: unknown) => runRepayment(repaymentInputSchema.parse(i)) },
  { metadata: rentalYieldToolMetadata, schema: rentalYieldInputSchema, run: (i: unknown) => runRentalYield(rentalYieldInputSchema.parse(i)) },
  { metadata: selfBuildToolMetadata, schema: selfBuildInputSchema, run: (i: unknown) => runSelfBuild(selfBuildInputSchema.parse(i)) },
  { metadata: hmoToolMetadata, schema: hmoInputSchema, run: (i: unknown) => runHmoValuation(hmoInputSchema.parse(i)) },
  { metadata: portfolioToolMetadata, schema: portfolioInputSchema, run: (i: unknown) => runPortfolioMortgage(portfolioInputSchema.parse(i)) },
];
