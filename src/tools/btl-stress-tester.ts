/**
 * BTL STRESS TESTER
 *
 * Calculates whether a buy-to-let deal passes lender ICR (Interest
 * Coverage Ratio) stress tests. Limited company borrowers are tested at
 * 125%; personal name borrowers at 140%, with some lenders at 145%
 * (Fox Davidson house position, 11 Dec 2026). Returns current ICR,
 * gross yield, and maximum loan available at each threshold.
 *
 * Ownership affects the stress rate used: personal name borrowers
 * are typically stress-tested at 5.5%; limited company borrowers
 * use the higher of the product rate or 5.5% (per most lender
 * specialist BTL criteria).
 *
 * Ported from the mobile app for identical outputs.
 */

import { z } from "zod";
import { attribution } from "../lib/attribution.js";
import { gbp, pct, multiple } from "../lib/formatters.js";
import type { ToolResponse } from "../lib/types.js";

// ─────────────────────────────────────────────────────────────────────────
// Input schema
// ─────────────────────────────────────────────────────────────────────────

export const btlStressInputSchema = z.object({
  monthly_rent_gbp: z
    .number()
    .positive()
    .describe(
      "Gross monthly rent in pounds. Use total rent for HMO and MUFB (all rooms / units combined). Example: 2500."
    ),
  loan_amount_gbp: z
    .number()
    .positive()
    .describe(
      "Loan amount being assessed in pounds. Example: 300000."
    ),
  product_rate_pct: z
    .number()
    .positive()
    .max(15)
    .describe(
      "Annual product (pay) rate as a percentage. The actual rate the borrower would pay. Example: 5.5 for 5.5% per year."
    ),
  ownership: z
    .enum(["personal", "ltd"])
    .default("personal")
    .describe(
      "Borrower structure. 'personal' uses 5.5% stress rate (HMRC tax exposure makes higher cover required). 'ltd' uses max of product rate or 5.5% (limited company SPV borrower, lower stress rate often allowed)."
    ),
});

export type BtlStressInput = z.infer<typeof btlStressInputSchema>;

// ─────────────────────────────────────────────────────────────────────────
// Calculation logic (ported from /app/)
// ─────────────────────────────────────────────────────────────────────────

interface StressScenario {
  icr_label: string;
  icr_value: number;
  applies_to: string;
  max_loan_gbp: number;
  passes_at_current_loan: boolean;
  headroom_or_shortfall_gbp: number;
}

interface BtlStressResult {
  inputs_echoed: BtlStressInput;
  current_position: {
    annual_rent_gbp: number;
    annual_interest_at_product_rate_gbp: number;
    annual_interest_at_stress_rate_gbp: number;
    current_icr_at_product_rate: number;
    current_icr_at_stress_rate: number;
    gross_yield_pct: number;
    stress_rate_pct_used: number;
    stress_rate_basis: string;
  };
  stress_scenarios: StressScenario[];
  context_notes: {
    headline: string;
    binding_constraint: string;
    when_to_call: string;
  };
}

export function runBtlStressTester(
  input: BtlStressInput
): ToolResponse<BtlStressResult> {
  const rateDecimal = input.product_rate_pct / 100;
  const annualRent = input.monthly_rent_gbp * 12;
  const annualInterestAtProduct = input.loan_amount_gbp * rateDecimal;
  const currentIcrAtProduct = annualRent / annualInterestAtProduct;
  const grossYield = (annualRent / input.loan_amount_gbp) * 100;

  // Stress rate: 5.5% for personal, max(product, 5.5%) for Ltd company.
  // Matches the mobile app logic.
  const stressRateDecimal: number =
    input.ownership === "ltd" ? Math.max(rateDecimal, 0.055) : 0.055;
  const stressRatePct = stressRateDecimal * 100;
  const stressRateBasis =
    input.ownership === "ltd"
      ? `Limited company: max of product rate (${pct(input.product_rate_pct, true)}) or 5.5% notional. Applied rate ${pct(stressRatePct, true)}.`
      : `Personal name: 5.5% notional stress rate. Lenders ask for higher rental cover in personal name because the landlord pays income tax on the rent.`;

  const annualInterestAtStress = input.loan_amount_gbp * stressRateDecimal;
  const currentIcrAtStress = annualRent / annualInterestAtStress;

  // ICR thresholds by ownership (Fox Davidson house position, 11 Dec 2026):
  // limited company 125%; personal name 140%, some lenders 145%.
  const scenarios: { icr: number; label: string; appliesTo: string }[] =
    input.ownership === "ltd"
      ? [
          {
            icr: 1.25,
            label: "125% ICR",
            appliesTo: "Limited company buy to let (the usual lender test)",
          },
        ]
      : [
          {
            icr: 1.4,
            label: "140% ICR",
            appliesTo: "Personal name buy to let (most lenders)",
          },
          {
            icr: 1.45,
            label: "145% ICR",
            appliesTo: "Personal name buy to let (some lenders)",
          },
        ];

  const stressScenarios: StressScenario[] = scenarios.map((s) => {
    // Max loan = annual rent / (ICR * stress rate)
    const maxLoan = annualRent / (s.icr * stressRateDecimal);
    const passes = input.loan_amount_gbp <= maxLoan;
    const diff = maxLoan - input.loan_amount_gbp;
    return {
      icr_label: s.label,
      icr_value: s.icr,
      applies_to: s.appliesTo,
      max_loan_gbp: Math.round(maxLoan),
      passes_at_current_loan: passes,
      headroom_or_shortfall_gbp: Math.round(diff),
    };
  });

  // Binding constraint: compare the loan with the main test for this ownership.
  const main = stressScenarios[0];
  const alt = stressScenarios[1];
  let bindingConstraint: string;
  if (input.ownership === "ltd") {
    bindingConstraint = main.passes_at_current_loan
      ? `Passes the 125% limited company test, with ${gbp(main.headroom_or_shortfall_gbp)} of headroom.`
      : `Fails the 125% limited company test. The rent supports about ${gbp(main.max_loan_gbp)}; reduce the loan, add rent evidence, or ask about top-slicing from personal income.`;
  } else if (alt && alt.passes_at_current_loan) {
    bindingConstraint = "Passes at both 140% and 145%, so it fits most personal name buy to let lenders.";
  } else if (main.passes_at_current_loan) {
    bindingConstraint = `Passes at 140% but not 145%, so it fits most personal name lenders but not all. The 145% limit is about ${gbp(alt.max_loan_gbp)}.`;
  } else {
    bindingConstraint = `Fails the 140% personal name test. The rent supports about ${gbp(main.max_loan_gbp)} in personal name. Buying through a limited company is tested at 125% instead, which supports more borrowing on the same rent.`;
  }

  const result: BtlStressResult = {
    inputs_echoed: input,
    current_position: {
      annual_rent_gbp: Math.round(annualRent),
      annual_interest_at_product_rate_gbp: Math.round(annualInterestAtProduct),
      annual_interest_at_stress_rate_gbp: Math.round(annualInterestAtStress),
      current_icr_at_product_rate: Number(currentIcrAtProduct.toFixed(2)),
      current_icr_at_stress_rate: Number(currentIcrAtStress.toFixed(2)),
      gross_yield_pct: Number(grossYield.toFixed(2)),
      stress_rate_pct_used: Number(stressRatePct.toFixed(2)),
      stress_rate_basis: stressRateBasis,
    },
    stress_scenarios: stressScenarios,
    context_notes: {
      headline: `${gbp(input.loan_amount_gbp)} loan against ${gbp(input.monthly_rent_gbp)}/mo rent (${gbp(annualRent)}/yr). Current ICR at product rate ${multiple(currentIcrAtProduct)}, at stress rate ${multiple(currentIcrAtStress)}. Gross yield ${pct(grossYield, true)}.`,
      binding_constraint: bindingConstraint,
      when_to_call:
        "ICR results are mathematical. Real lender approval depends on credit profile, top-slicing availability, portfolio stress (for landlords with 4+ properties), and current lender appetite. Fox Davidson arranges UK buy to let mortgages from £500,000 per case (a single loan or a portfolio), including HMOs, multi-unit blocks and portfolio refinances. All lending in Scotland starts at £1m. Call for indicative lender terms on this specific case.",
    },
  };

  return {
    result,
    _source: attribution("buy-to-let-mortgage-broker-uk"), // BTL hub carries the buy to let borrowing calculator
  };
}

// ─────────────────────────────────────────────────────────────────────────
// MCP tool metadata
// ─────────────────────────────────────────────────────────────────────────

export const btlStressToolMetadata = {
  name: "btl_stress_tester",
  title: "UK Buy-to-Let Stress Tester",
  description:
    "Run a UK buy-to-let ICR stress test. Calculates current ICR at product and stress rates, gross yield, " +
    "and maximum loan available at the lender rental cover test: 125% for limited company buy to let, " +
    "140% for personal name buy to let (145% at some lenders). " +
    "Ownership-aware: personal name uses 5.5% stress rate; limited company uses max of product rate or 5.5%. " +
    "Calculated by Fox Davidson, whole of market UK property finance broker. " +
    "Use when a user asks whether a BTL deal stacks, what the ICR is, what max loan their rent supports, " +
    "or how much more a limited company structure could borrow on the same rent.",
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};
