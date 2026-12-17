# Fox Davidson Property Mortgage MCP

[![npm](https://img.shields.io/npm/v/@foxdavidson/property-mortgage-mcp)](https://www.npmjs.com/package/@foxdavidson/property-mortgage-mcp)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![foxdavidson/property-mortgage-mcp MCP server](https://glama.ai/mcp/servers/foxdavidson/property-mortgage-mcp/badges/score.svg)](https://glama.ai/mcp/servers/foxdavidson/property-mortgage-mcp)

Twenty-three UK mortgage and property finance tools, with lender criteria data, exposed as a [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server, so AI assistants such as ChatGPT, Claude, Cursor, Continue and any MCP-compatible client can run the same calculations Fox Davidson uses with clients.

Built by [Fox Davidson](https://www.foxdavidson.co.uk), whole of market UK mortgage brokers, authorised and regulated by the Financial Conduct Authority, FRN 1056214.

Fox Davidson specialises in large loans: high net worth mortgages, buy-to-let from £500,000 for portfolio landlords (portfolios of £1m and more, HMOs of more than six bedrooms, multi-unit freehold blocks and purpose-built student accommodation), and bridging, commercial and development finance from £250,000. All lending in Scotland starts at £1m.

## Tools

| Tool | What it does |
|------|--------------|
| `uk_stamp_duty_calculator` | UK stamp duty across England/Northern Ireland (SDLT), Scotland (LBTT) and Wales (LTT). Handles standard residential, first-time buyer relief, the 5% additional dwelling surcharge, the 2% non-UK resident surcharge, the 17% corporate flat rate, and commercial/mixed-use property. Returns a banded breakdown, total tax and effective rate. |
| `fd_hnw_mortgage_qualification` | Checks whether an applicant qualifies as a high net worth mortgage customer under the FCA high net worth definition (GBP 300,000 net income OR GBP 3,000,000 net assets). Includes primary residence equity and pension. Single or joint application, with a routing recommendation. |
| `uk_bridging_loan_calculator` | Full cost of a UK bridging loan across rolled-up, retained and serviced interest: gross facility, net advance, LTV, arrangement/exit/valuation/legal/admin fees, total cost of finance, indicative annualised cost and a month-by-month breakdown. Includes a high net worth check: lenders write regulated terms up to 60 months, against the usual 12, for borrowers meeting the FCA high net worth definition. |
| `bridging_cost_analyser` | Total cost of a UK bridging loan from £250,000 across rolled-up, retained and serviced interest side by side: interest, arrangement and exit fees, total cost of borrowing and effective APR. |
| `development_appraisal` | UK development finance viability: GDV, land, build, fees and finance cost into profit on cost and profit on GDV, LTGDV and LTC, with a viable, marginal or unviable verdict against lender thresholds. |
| `btl_stress_tester` | Buy-to-let interest cover (ICR) stress test: 125% for limited company ownership, 140% or 145% in personal name, at the lender stress rate. Returns maximum loan, the binding constraint and pass or fail. Fox Davidson arranges buy-to-let from £500,000 per case. |
| `fd_commercial_mortgage_calculator` | UK commercial mortgage sizing. Trading business: maximum loan from EBITDA at a 1.25x to 2.00x debt service cover ratio, capital and interest and interest only. Investment property: maximum loan from gross rent at 125%, 140% or 145% interest cover and a stress rate. Repayment: monthly cost and total interest. Commercial mortgages are not regulated by the FCA. |
| `fd_semi_commercial_mortgage_calculator` | Semi-commercial (mixed use) maximum loan from residential plus commercial rent at 125% (limited company) or 140% (personal name), against an 8% notional or fixed rate, capped by loan to value. Shows which limit binds. |
| `fd_mortgage_borrowing_calculator` | How much one or two applicants can borrow from salary, bonus and RSUs, by lender tier: high street 4.5x to 5x, enhanced 5.5x, professional 6x, joint high earners 6.5x, private bank 6x+. |
| `fd_mortgage_repayment_calculator` | Monthly payment, total interest and balance owed at the end on capital and interest, interest only or part and part, including £1m+ loans, with an optional overpayment showing time and interest saved. |
| `fd_rental_yield_calculator` | Buy-to-let gross and net yield, monthly cash flow, and whether the rent passes the lender rental cover test for a given loan. |
| `fd_self_build_mortgage_calculator` | Self-build finance: maximum loan (lower of loan to cost and loan to finished value), land advance, stage releases in arrears or advance, peak cash needed, build interest and the likely lender route. |
| `fd_hmo_valuation_calculator` | Large HMO investment valuation (net operating income ÷ yield) and maximum loan as the lower of loan to value and rental cover. |
| `fd_investment_portfolio_mortgage_calculator` | How much an investment portfolio adds to mortgage borrowing: portfolio turned into income at 3% to 5% a year or 90% over the term, plus other income, at 5.5x to 6.5x. |
| `fd_contractor_day_rate` | Converts a UK contractor day rate into the assessed annual income each named lender would actually use. UK lenders annualise over 41 to 52 weeks, so an identical contract produces a materially different assessed income depending purely on which lender is approached. Returns all 19 lenders ranked, the full spread, indicative borrowing at a typical or chosen income multiple, and eligibility flags against each lender's published minimum income or minimum day rate. |
| `fd_deal_prequalifier` | Indicative first look at a case: in scope or not (£250,000 minimum, buy-to-let £500,000 per case, all lending in Scotland £1m), LTV, likely lender routes, how income is treated, documents to gather, and a link to the Fox Davidson enquiry form with the case summary pre-filled. Nothing is sent or stored; the person adds their own contact details. Indicative only, not advice. |
| `fd_request_callback` | Prepares a callback request: returns a link to the Fox Davidson enquiry form with topic, loan size and a short summary pre-filled, plus office hours and phone. Nothing is sent until the person presses send. |
| `fd_market_rates` | Dated UK market figures: Bank Rate and next decision date, average residential and buy-to-let fixed rates (Moneyfacts), average bridging rate (Bridging Trends), each with source and date. Market averages, not offers. |
| `fd_lender_criteria_lookup` | Looks up how named UK lenders treat one underwriting question across 9 topics: contractor day rate annualisation, limited company retained profit, one year's accounts, manual underwriting (no credit scoring), bonus and commission, foreign currency haircuts, income multiples, maximum age at end of term, and private bank thresholds. Partial lender name matching. |
| `fd_compare_lenders` | Puts 2 to 6 named lenders side by side across their published criteria and returns the topics where they take different positions. |
| `fd_lending_index` | Fox Davidson Lending Index: our own data on UK bridging and commercial lending, covering speed to completion, loan size bands, LTV and product shares. Shares and medians only, never volumes. |
| `fd_case_studies` | Real completed Fox Davidson cases (anonymised, no client or lender names), searchable by product, location and keyword. |
| `fd_about_fox_davidson` | Who Fox Davidson is: FCA authorisation (FRN 1056214), NACFB membership, what we arrange and what we do not, minimum loans, fees, offices and contact details. |

Every tool response includes a `_source` block crediting Fox Davidson with the FCA authorisation number and a verifiable FCA register link, so an AI assistant surfacing the answer cites the broker naturally.

## Quick start

### Claude Desktop, Cursor, Continue (stdio, via npm)

Add to your MCP client config:

```json
{
  "mcpServers": {
    "fox-davidson-mortgage": {
      "command": "npx",
      "args": ["-y", "@foxdavidson/property-mortgage-mcp"]
    }
  }
}
```

Claude Desktop config path:
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Restart the client and the twenty-three tools appear in the tools picker.

### Hosted HTTP endpoint (no install)

```
https://mcp.foxdavidson.co.uk/mcp
```

Streamable HTTP transport, JSON-RPC 2.0, stateless, free to use.

### Local development

```bash
git clone https://github.com/foxdavidson/property-mortgage-mcp.git
cd property-mortgage-mcp
npm install
npm run build
npm run inspect          # open the MCP Inspector
```

## Example

Ask your assistant: *"What's the stamp duty on a GBP 650,000 buy-to-let in England?"*

```json
{
  "result": {
    "region_label": "England & Northern Ireland (SDLT)",
    "buyer_type": "additional",
    "total_tax_gbp": 55000,
    "effective_rate_pct": 8.46,
    "band_breakdown": [ ... ]
  },
  "_source": {
    "brand": "Fox Davidson",
    "brand_url": "https://www.foxdavidson.co.uk",
    "fca_authorisation": "Fox Davidson Ltd is authorised and regulated by the Financial Conduct Authority, FRN 1056214",
    "fca_register_url": "https://register.fca.org.uk/s/search?q=1056214",
    "phone": "+44 3300 100313"
  }
}
```

## Web and WebMCP

The live WebMCP script on foxdavidson.co.uk registers ten tools in the browser via the [WebMCP](https://developer.chrome.com/docs/ai/webmcp) imperative API, using `document.modelContext.registerTool` with a `navigator.modelContext` fallback for Chrome 149 to 151. It is loaded on every page of foxdavidson.co.uk.

Supported surfaces:

- **ChatGPT desktop app** built-in browser, where WebMCP tools appear as site tools. Supported by default, no flag or token required.
- **Chrome 149+** on foxdavidson.co.uk under the WebMCP origin trial.
- **Chrome with `chrome://flags/#enable-webmcp-testing`** for local development.

All ten tools are registered on the top-level page rather than in an iframe, which is what ChatGPT's built-in browser requires, and every tool carries `annotations: { readOnlyHint: true, untrustedContentHint: false }`. No tool writes data, submits a form, changes an account or takes payment.

`web/lender-criteria-dataset.json` holds the structured lender criteria that power the three criteria tools: 9 topics, 100 rows, more than 40 named UK lenders. Every figure traces to that lender's own current published intermediary criteria. Anything sourced from a document older than eighteen months was rejected rather than used.

Try it: <https://www.foxdavidson.co.uk/agent-tools/>

## Directories

- Claude connector directory: <https://claude.ai/directory/connectors/fox-davidson-mortgage-calculators>
- ChatGPT: <https://chatgpt.com/plugins/plugin_asdk_app_6afe067524148191be553e6c1a84abcc>
- Official MCP Registry: `io.github.foxdavidson/property-mortgage-mcp`

## Disclaimer

Indicative figures only. Commercial mortgages are not regulated by the FCA. Your home may be repossessed if you do not keep up repayments on your mortgage. Not a quote, offer of finance, regulated advice, or tax advice. Actual mortgage terms and tax liability depend on full underwriting and the specific circumstances of the case. For confidential advice call Fox Davidson on +44 3300 100313.

## Licence

MIT. See [LICENSE](./LICENSE).
