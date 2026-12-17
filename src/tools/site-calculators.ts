/**
 * WEBSITE CALCULATORS: input schemas and registry.
 * Calculation logic is in site-calculators-logic.ts (shared with web/fd-webmcp.js).
 */

import { z } from "zod";
import {
  runCommercialMortgage,
  commercialToolMetadata,
  runSemiCommercial,
  semiCommercialToolMetadata,
  runBorrowing,
  borrowingToolMetadata,
  runRepayment,
  repaymentToolMetadata,
  runRentalYield,
  rentalYieldToolMetadata,
  runSelfBuild,
  selfBuildToolMetadata,
  runHmoValuation,
  hmoToolMetadata,
  runPortfolioMortgage,
  portfolioToolMetadata,
} from "./site-calculators-logic.js";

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

export const repaymentInputSchema = z.object({
  loan_amount_gbp: z.number().min(1000).describe("Loan amount. Example: 1000000."),
  rate_pct: z.number().positive().max(15).describe("Annual interest rate. Example: 4.5."),
  term_years: z.number().min(1).max(40).default(25).describe("Term in years. Default 25."),
  repayment_type: z.enum(["ci", "io", "pp"]).default("ci").describe("ci: capital and interest (default). io: interest only. pp: part and part."),
  interest_only_share_pct: z.number().min(1).max(99).default(50).describe("pp only: percentage of the loan on interest only. Default 50."),
  monthly_overpayment_gbp: z.number().min(0).default(0).describe("Optional extra monthly payment on a capital and interest loan, to see time and interest saved."),
});
export type RepaymentInput = z.infer<typeof repaymentInputSchema>;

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

export const hmoInputSchema = z.object({
  annual_gross_rent_gbp: z.number().positive().describe("Annual gross rent from all rooms. Example: 84000."),
  operating_costs_pct: z.number().min(0).max(95).default(28).describe("Operating costs as % of rent (bills, management, maintenance, voids). Default 28."),
  yield_pct: z.number().min(1).max(20).default(8.5).describe("Investment yield a valuer would apply for the area. Default 8.5."),
  ltv_pct: z.number().min(0).max(85).default(75).describe("Lender loan to value. Default 75."),
  stress_rate_pct: z.number().min(1).max(15).default(6.5).describe("Lender stress rate. Default 6.5."),
  icr_pct: z.number().min(100).max(200).default(145).describe("Rental cover required. Default 145."),
});
export type HmoInput = z.infer<typeof hmoInputSchema>;

export const portfolioInputSchema = z.object({
  portfolio_value_gbp: z.number().positive().describe("Investment portfolio value. Example: 3000000."),
  eligible_pct: z.number().min(0).max(100).default(100).describe("% of the portfolio a lender will count. Default 100."),
  other_income_gbp: z.number().min(0).default(0).describe("Other annual income (salary etc). Example: 150000."),
  draw_basis: z.enum(["3", "4", "5", "dep"]).default("4").describe("How the portfolio is turned into income: '3', '4' or '5' = that % a year (default 4), 'dep' = 90% of the portfolio spread over the term."),
  term_years: z.number().min(10).default(10).describe("Term used for the 'dep' basis, minimum 10. Default 10."),
  income_multiple: z.enum(["5.5", "6", "6.5"]).default("5.5").describe("Income multiple applied. Default 5.5."),
});
export type PortfolioInput = z.infer<typeof portfolioInputSchema>;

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
export * from "./site-calculators-logic.js";
