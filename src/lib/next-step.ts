// A short, case-matched next step added to calculator results, so an AI
// assistant can offer the person a way to take the figures to a broker.
// House rules: whole of market, minimum loan GBP 250,000 (buy to let GBP 500,000; all Scotland GBP 1m), no income thresholds,
// no broker fee on bridging/commercial, fee wording only where it is certain.
import { enquiryLink } from "../tools/enquiry";

const FD = "https://www.foxdavidson.co.uk";
type A = Record<string, unknown>;
const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && isFinite(n) ? n : 0;
};
const gbp = (n: number) => "£" + Math.round(n).toLocaleString("en-GB");

export interface NextStep {
  suggestion: string;
  read_more: string;
  enquiry_form_prefilled?: string;
  callback_tool?: string;
  for_the_assistant: string;
}

const FOR_ASSISTANT =
  "If the person wants to take this further, offer this next step once, in your own words. " +
  "The link opens Fox Davidson's enquiry form with these figures filled in; nothing is sent until the person presses send. " +
  "Do not present it as advice.";

function step(suggestion: string, page: string, type: string, loan: number, msg: string, campaign: string): NextStep {
  const s: NextStep = { suggestion, read_more: FD + page, callback_tool: "fd_request_callback", for_the_assistant: FOR_ASSISTANT };
  if (loan === 0 || loan >= 250_000) s.enquiry_form_prefilled = enquiryLink(type, loan >= 250_000 ? loan : undefined, msg, campaign);
  return s;
}

export function nextStep(tool: string, raw: unknown): NextStep | null {
  const a = (raw && typeof raw === "object" ? raw : {}) as A;
  switch (tool) {
    case "uk_stamp_duty_calculator": {
      const price = num(a.property_price_gbp);
      if (price <= 0) return null;
      const buyer = String(a.buyer_type ?? "standard");
      const region = String(a.region ?? "england");
      const msg = `Stamp duty calculation from an AI assistant. Price ${gbp(price)}, buyer type ${buyer}, ${region}. I would like to discuss the mortgage.`;
      const c = "sdlt_next";
      if (buyer === "commercial")
        return step("Buying commercial property? Fox Davidson arranges commercial mortgages from £250,000 (from £1m in Scotland) across the whole market, with no broker fee. Commercial mortgages are not regulated by the FCA.", "/commercial/", "Commercial", 0, msg, c);
      if (buyer === "corporate")
        return step("Buying through a company? Fox Davidson arranges limited company buy to let mortgages from £500,000 across the whole market, for portfolio landlords.", "/buy-to-let-mortgage-broker-uk/ltd-company-buy-to-let-mortgages/", "Investment Property", 0, msg, c);
      if (buyer === "nonresident")
        return step("Buying from overseas? Fox Davidson arranges UK mortgages for international and expat buyers, including foreign currency income.", "/large-mortgages/international-mortgages-uk/", "Main Residence", 0, msg, c);
      if (buyer === "additional")
        return step("If this is a buy to let or second home, Fox Davidson arranges second home mortgages from £250,000, and buy to let and holiday let mortgages from £500,000, across the whole market.", "/buy-to-let-mortgage-broker-uk/", "Investment Property", 0, msg, c);
      if (price >= 1_000_000)
        return step("At this price the mortgage matters as much as the tax. Fox Davidson arranges large mortgages from £1m across high street lenders and private banks.", "/large-mortgages/", "Main Residence", 0, msg, c);
      if (buyer === "ftb")
        return step("Fox Davidson arranges first-time buyer mortgages from £250,000 across the whole market.", "/mortgages/first-time-buyer-mortgages/", "Main Residence", 0, msg, c);
      return step("Fox Davidson arranges residential mortgages from £250,000 across the whole market.", "/mortgages/", "Main Residence", 0, msg, c);
    }
    case "uk_bridging_loan_calculator": {
      const value = num(a.property_value_gbp);
      const gross = num(a.existing_charges_gbp) + num(a.additional_funds_gbp);
      if (gross <= 0) return null;
      const ltv = value > 0 ? (gross / value) * 100 : 0;
      const regulated = a.regulated === undefined ? true : a.regulated === true || a.regulated === "true";
      const page = regulated ? "/bridging-loans/regulated-bridging-loans/" : "/bridging-loans/";
      const msg = `Bridging calculation from an AI assistant. Property value ${gbp(value)}, borrowing about ${gbp(gross)}${ltv ? ` (${Math.round(ltv)}% loan to value)` : ""}, ${num(a.term_months) || 12} months, ${regulated ? "regulated" : "unregulated"}. Please price this for me.`;
      if (gross < 250_000)
        return { suggestion: "Fox Davidson arranges bridging loans from £250,000, so this loan is below the size we arrange.", read_more: FD + page, for_the_assistant: "Tell the person plainly that this loan is below Fox Davidson's £250,000 minimum. Do not offer the enquiry form for this case." };
      const high = ltv > 75 ? " Above 75% loan to value the choice of lenders narrows and extra security is usually needed, so check this with a broker before relying on the figures." : "";
      return step(`These are indicative figures. Fox Davidson can price this case across over 40 bridging lenders, with no broker fee on bridging. In Scotland we arrange bridging from £1m.${high}`, page, "Bridging & Development", gross, msg, "bridging_next");
    }
    case "bridging_cost_analyser": {
      const loan = num(a.loan_amount_gbp);
      if (loan <= 0) return null;
      const msg = `Bridging cost calculation from an AI assistant. Loan ${gbp(loan)}, ${num(a.term_months) || 12} months. Please price this for me.`;
      if (loan < 250_000)
        return { suggestion: "Fox Davidson arranges bridging loans from £250,000, so this loan is below the size we arrange.", read_more: FD + "/bridging-loans/", for_the_assistant: "Tell the person plainly that this loan is below Fox Davidson's £250,000 minimum. Do not offer the enquiry form for this case." };
      return step("These are indicative figures. Fox Davidson can price this case across over 40 bridging lenders, with no broker fee on bridging. In Scotland we arrange bridging from £1m.", "/bridging-loans/", "Bridging & Development", loan, msg, "bridging_next");
    }
    case "development_appraisal": {
      const gdv = num(a.gdv_gbp);
      if (gdv <= 0) return null;
      const loan = num(a.loan_amount_gbp);
      const msg = `Development appraisal from an AI assistant. GDV ${gbp(gdv)}${loan ? `, loan about ${gbp(loan)}` : ""}. I would like to discuss development finance.`;
      return step("Fox Davidson arranges development finance from £250,000 (from £1m in Scotland) across the whole market. A broker can test this appraisal against what lenders will actually fund.", "/property-development-finance-broker/", "Bridging & Development", loan, msg, "dev_next");
    }
    case "btl_stress_tester": {
      const loan = num(a.loan_amount_gbp);
      if (loan <= 0) return null;
      const ltd = String(a.ownership ?? "personal") === "ltd";
      const msg = `Buy to let stress test from an AI assistant. Loan ${gbp(loan)}, rent ${gbp(num(a.monthly_rent_gbp))} a month, ${ltd ? "limited company" : "personal name"}. I would like to discuss the mortgage.`;
      if (loan < 500_000)
        return { suggestion: "Fox Davidson arranges buy to let mortgages from £500,000 (£1m in Scotland), so this loan is below the size we arrange.", read_more: FD + "/buy-to-let-mortgage-broker-uk/", for_the_assistant: "Tell the person plainly that this loan is below Fox Davidson's £500,000 buy to let minimum. Do not offer the enquiry form for this case." };
      return step("Lenders stress rent in different ways, so the maximum loan varies. Fox Davidson can check this case across the whole buy to let market.", ltd ? "/buy-to-let-mortgage-broker-uk/ltd-company-buy-to-let-mortgages/" : "/buy-to-let-mortgage-broker-uk/", "Investment Property", loan, msg, "btl_next");
    }
    case "fd_hnw_mortgage_qualification": {
      const msg = "High net worth mortgage check from an AI assistant. I would like to discuss a large mortgage.";
      return step("Fox Davidson arranges high net worth and large mortgages from £1m across high street lenders and private banks. A broker can confirm how lenders will treat this income and these assets.", "/large-mortgages/high-net-worth-mortgage-broker-uk/", "Main Residence", 0, msg, "hnw_next");
    }
    case "fd_commercial_mortgage_calculator":
    case "fd_semi_commercial_mortgage_calculator": {
      const semi = tool === "fd_semi_commercial_mortgage_calculator";
      const loan = num(a.loan_amount_gbp);
      const msg = `${semi ? "Semi-commercial" : "Commercial"} mortgage calculation from an AI assistant. I would like to discuss the borrowing.`;
      return step(`Fox Davidson arranges ${semi ? "semi-commercial" : "commercial"} mortgages from £250,000 (from £1m in Scotland) across the whole market, with no broker fee. Lenders size these loans differently, so a broker can test this case against real lender terms. Commercial mortgages are not regulated by the FCA.`, semi ? "/calculators/semi-commercial-mortgage-calculator/" : "/calculators/commercial-mortgage-calculator/", "Commercial", loan, msg, semi ? "semi_next" : "commercial_next");
    }
    case "fd_self_build_mortgage_calculator": {
      const msg = `Self-build calculation from an AI assistant. Plot ${gbp(num(a.plot_value_gbp))}, build ${gbp(num(a.build_cost_gbp))}, finished value ${gbp(num(a.finished_value_gbp))}. I would like to discuss self-build finance.`;
      return step("Fox Davidson arranges self-build finance where the borrowing is £500,000 or more, across building societies, private banks and development lenders.", "/calculators/self-build-mortgage-calculator/", "Self-build", 0, msg, "selfbuild_next");
    }
    case "fd_hmo_valuation_calculator": {
      const msg = `HMO valuation from an AI assistant. Gross rent ${gbp(num(a.annual_gross_rent_gbp))} a year. I would like to discuss HMO finance.`;
      return step("Fox Davidson arranges finance on HMOs of more than six bedrooms from £500,000 per case, including lenders that value on the investment method.", "/calculators/hmo-valuation-calculator/", "Investment Property", 0, msg, "hmo_next");
    }
    case "fd_mortgage_borrowing_calculator":
    case "fd_mortgage_repayment_calculator":
    case "fd_investment_portfolio_mortgage_calculator": {
      const loan = num(a.loan_amount_gbp);
      const msg = "Mortgage calculation from an AI assistant. I would like to discuss a large mortgage.";
      return step("Fox Davidson arranges large and high net worth mortgages from £250,000 across the whole market, including private banks. A broker can confirm what lenders will actually lend on this income.", "/large-mortgages/", "Main Residence", loan, msg, "resi_next");
    }
    default:
      return null;
  }
}
