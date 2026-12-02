// Calculator demand data: grouped (banded) inputs per tool call.
// Stores bands only. Never exact figures, never IPs, never anything that
// identifies a person. Used for Fox Davidson's published demand data.

type Args = Record<string, unknown>;

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && isFinite(n) ? n : null;
};

function band(v: number | null, edges: number[], labels: string[]): string {
  if (v === null) return "unknown";
  for (let i = 0; i < edges.length; i++) if (v < edges[i]) return labels[i];
  return labels[labels.length - 1];
}

const PRICE_EDGES = [250e3, 500e3, 750e3, 1e6, 1.5e6, 2e6, 5e6];
const PRICE_LABELS = ["<250k", "250k-500k", "500k-750k", "750k-1m", "1m-1.5m", "1.5m-2m", "2m-5m", "5m+"];
const LOAN_EDGES = [250e3, 500e3, 1e6, 2e6, 5e6];
const LOAN_LABELS = ["<250k", "250k-500k", "500k-1m", "1m-2m", "2m-5m", "5m+"];
const LTV_EDGES = [50, 60, 70, 75.0001];
const LTV_LABELS = ["<50", "50-60", "60-70", "70-75", "75+"];
const TERM_EDGES = [7, 13, 19, 25];
const TERM_LABELS = ["<=6m", "7-12m", "13-18m", "19-24m", "25m+"];
const MRATE_EDGES = [0.5, 0.65, 0.8, 0.95, 1.1];
const MRATE_LABELS = ["<0.50", "0.50-0.64", "0.65-0.79", "0.80-0.94", "0.95-1.09", "1.10+"];

const bool = (v: unknown) => v === true || v === "true";

export function demandBands(tool: string, raw: unknown): Record<string, string> | null {
  const a = (raw && typeof raw === "object" ? raw : {}) as Args;
  switch (tool) {
    case "uk_stamp_duty_calculator":
      return {
        price: band(num(a.property_price_gbp), PRICE_EDGES, PRICE_LABELS),
        buyer: String(a.buyer_type ?? "standard"),
        region: String(a.region ?? "england"),
      };
    case "uk_bridging_loan_calculator": {
      const value = num(a.property_value_gbp);
      const gross = (num(a.existing_charges_gbp) ?? 0) + (num(a.additional_funds_gbp) ?? 0);
      const ltv = value && value > 0 ? (gross / value) * 100 : null;
      const inc = num(a.annual_net_income_gbp);
      const assets = num(a.net_assets_gbp);
      return {
        loan: band(gross || null, LOAN_EDGES, LOAN_LABELS),
        ltv: band(ltv, LTV_EDGES, LTV_LABELS),
        term: band(num(a.term_months), TERM_EDGES, TERM_LABELS),
        type: (num(a.existing_charges_gbp) ?? 0) > 0 ? "refinance" : "purchase",
        regulated: a.regulated === undefined ? "unstated" : bool(a.regulated) ? "yes" : "no",
        interest: String(a.interest_structure ?? "default"),
        rate_pm: band(num(a.monthly_rate_pct), MRATE_EDGES, MRATE_LABELS),
        hnw: (inc !== null && inc >= 300000) || (assets !== null && assets >= 3e6) ? "yes" : "no",
      };
    }
    case "bridging_cost_analyser":
      return {
        loan: band(num(a.loan_amount_gbp), LOAN_EDGES, LOAN_LABELS),
        term: band(num(a.term_months), TERM_EDGES, TERM_LABELS),
        interest: String(a.interest_structure ?? "default"),
        rate_pm: band(num(a.monthly_interest_rate_pct), MRATE_EDGES, MRATE_LABELS),
      };
    case "fd_hnw_mortgage_qualification": {
      const inc = num(a.annual_net_income_gbp);
      return {
        income: band(inc, [100e3, 200e3, 300e3, 500e3, 1e6], ["<100k", "100k-200k", "200k-300k", "300k-500k", "500k-1m", "1m+"]),
        home: band(num(a.primary_residence_value_gbp), [1e6, 2e6, 3e6, 5e6, 10e6], ["<1m", "1m-2m", "2m-3m", "3m-5m", "5m-10m", "10m+"]),
        pension_in_test: bool(a.include_pension_in_test) ? "yes" : "no",
      };
    }
    case "development_appraisal": {
      const gdv = num(a.gdv_gbp);
      const loan = num(a.loan_amount_gbp);
      const ltgdv = gdv && loan ? (loan / gdv) * 100 : null;
      return {
        gdv: band(gdv, [1e6, 2.5e6, 5e6, 10e6, 25e6], ["<1m", "1m-2.5m", "2.5m-5m", "5m-10m", "10m-25m", "25m+"]),
        ltgdv: band(ltgdv, [50, 60, 65, 70], ["<50", "50-60", "60-65", "65-70", "70+"]),
        term: band(num(a.finance_term_months), [13, 19, 25], ["<=12m", "13-18m", "19-24m", "25m+"]),
      };
    }
    case "btl_stress_tester":
      return {
        loan: band(num(a.loan_amount_gbp), LOAN_EDGES, LOAN_LABELS),
        rent: band(num(a.monthly_rent_gbp), [1500, 2500, 4000, 7500], ["<1.5k", "1.5k-2.5k", "2.5k-4k", "4k-7.5k", "7.5k+"]),
        ownership: String(a.ownership ?? "personal"),
      };
    default:
      return null;
  }
}

// Stored per day under "dm:YYYY-MM-DD": { tool: { "dim=value": count, "_n": count, "client=x": count } }
export function addDemand(
  rec: Record<string, Record<string, number>>,
  tool: string,
  bands: Record<string, string>,
  client: string
): void {
  const t = (rec[tool] = rec[tool] ?? {});
  t._n = (t._n ?? 0) + 1;
  t["client=" + client] = (t["client=" + client] ?? 0) + 1;
  for (const [k, v] of Object.entries(bands)) {
    const key = k + "=" + String(v).slice(0, 24);
    t[key] = (t[key] ?? 0) + 1;
  }
}
