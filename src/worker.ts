/**
 * Fox Davidson Property Mortgage MCP — Cloudflare Worker entry point.
 *
 * Serves the same 23 tools as the npm package, over the Streamable HTTP
 * transport. Stateless JSON-RPC handler: every request is independent.
 * Tools are pure functions, so this scales horizontally across
 * Cloudflare's edge with zero coordination.
 *
 * Endpoints:
 *   POST /mcp     — JSON-RPC 2.0 over HTTP (Streamable HTTP transport)
 *   GET  /health  — liveness probe
 *   GET  /        — landing page
 *   OPTIONS *     — CORS preflight
 */

import { demandBands } from "./lib/demand";
import {
  classifyCaller,
  countCalls,
  countWebsiteCalculator,
  readDemand,
  readUsage,
  COUNTS_FROM,
  type CountedCall,
} from "./lib/usage";
import { nextStep } from "./lib/next-step";
import { z } from "zod";
import {
  runStampDutyCalculator,
  stampDutyInputSchema,
  stampDutyToolMetadata,
} from "./tools/stamp-duty.js";
import {
  runHnwQualification,
  hnwInputSchema,
  hnwToolMetadata,
} from "./tools/hnw-qualification.js";
import {
  runBridgingCalculator,
  bridgingInputSchema,
  bridgingToolMetadata,
} from "./tools/bridging.js";
import {
  bridgingCostInputSchema,
  bridgingCostToolMetadata,
  runBridgingCostAnalyser,
} from "./tools/bridging-cost-analyser.js";
import {
  developmentAppraisalInputSchema,
  developmentAppraisalToolMetadata,
  runDevelopmentAppraisal,
} from "./tools/development-appraisal.js";
import {
  btlStressInputSchema,
  btlStressToolMetadata,
  runBtlStressTester,
} from "./tools/btl-stress-tester.js";
import {
  criteriaLookupInputSchema,
  criteriaLookupToolMetadata,
  runCriteriaLookup,
  compareLendersInputSchema,
  compareLendersToolMetadata,
  runCompareLenders,
  contractorInputSchema,
  contractorToolMetadata,
  runContractorDayRate,
} from "./tools/criteria.js";
import {
  prequalifierInputSchema,
  prequalifierToolMetadata,
  runDealPrequalifier,
  callbackInputSchema,
  callbackToolMetadata,
  runRequestCallback,
  marketRatesInputSchema,
  marketRatesToolMetadata,
  runMarketRates,
} from "./tools/enquiry.js";
import {
  caseStudiesInputSchema,
  caseStudiesToolMetadata,
  runCaseStudies,
  aboutInputSchema,
  aboutToolMetadata,
  runAbout,
} from "./tools/company.js";
import { MARKET_RATES } from "./data/market-rates.js";
import { lendingIndexInputSchema, lendingIndexToolMetadata, runLendingIndex } from "./tools/lending-index.js";
import { LENDING_INDEX } from "./data/lending-index.js";
import { siteCalculatorTools } from "./tools/site-calculators.js";

// ─────────────────────────────────────────────────────────────────────────
// Tool registry — same handlers as the stdio server, registered by name
// ─────────────────────────────────────────────────────────────────────────

interface ToolEntry {
  metadata: {
    name: string;
    title: string;
    description: string;
    annotations: Record<string, unknown>;
  };
  schema: z.ZodObject<z.ZodRawShape>;
  handler: (input: unknown) => unknown;
}

const tools: ToolEntry[] = [
  {
    metadata: stampDutyToolMetadata,
    schema: stampDutyInputSchema,
    handler: (input) => runStampDutyCalculator(stampDutyInputSchema.parse(input)),
  },
  {
    metadata: hnwToolMetadata,
    schema: hnwInputSchema,
    handler: (input) => runHnwQualification(hnwInputSchema.parse(input)),
  },
  {
    metadata: bridgingToolMetadata,
    schema: bridgingInputSchema,
    handler: (input) => runBridgingCalculator(bridgingInputSchema.parse(input)),
  },
  {
    metadata: bridgingCostToolMetadata,
    schema: bridgingCostInputSchema,
    handler: (input) => runBridgingCostAnalyser(bridgingCostInputSchema.parse(input)),
  },
  {
    metadata: developmentAppraisalToolMetadata,
    schema: developmentAppraisalInputSchema,
    handler: (input) => runDevelopmentAppraisal(developmentAppraisalInputSchema.parse(input)),
  },
  {
    metadata: btlStressToolMetadata,
    schema: btlStressInputSchema,
    handler: (input) => runBtlStressTester(btlStressInputSchema.parse(input)),
  },
  {
    metadata: criteriaLookupToolMetadata,
    schema: criteriaLookupInputSchema,
    handler: (input) => runCriteriaLookup(criteriaLookupInputSchema.parse(input)),
  },
  {
    metadata: compareLendersToolMetadata,
    schema: compareLendersInputSchema,
    handler: (input) => runCompareLenders(compareLendersInputSchema.parse(input)),
  },
  {
    metadata: contractorToolMetadata,
    schema: contractorInputSchema,
    handler: (input) => runContractorDayRate(contractorInputSchema.parse(input)),
  },
  {
    metadata: prequalifierToolMetadata,
    schema: prequalifierInputSchema,
    handler: (input) => runDealPrequalifier(prequalifierInputSchema.parse(input)),
  },
  {
    metadata: callbackToolMetadata,
    schema: callbackInputSchema,
    handler: (input) => runRequestCallback(callbackInputSchema.parse(input)),
  },
  {
    metadata: marketRatesToolMetadata,
    schema: marketRatesInputSchema,
    handler: (input) => runMarketRates(marketRatesInputSchema.parse(input)),
  },
  {
    metadata: lendingIndexToolMetadata,
    schema: lendingIndexInputSchema,
    handler: (input) => runLendingIndex(lendingIndexInputSchema.parse(input)),
  },  {
    metadata: caseStudiesToolMetadata,
    schema: caseStudiesInputSchema,
    handler: (input) => runCaseStudies(caseStudiesInputSchema.parse(input)),
  },
  {
    metadata: aboutToolMetadata,
    schema: aboutInputSchema,
    handler: (input) => runAbout(aboutInputSchema.parse(input)),
  },
  // Calculators ported from foxdavidson.co.uk/calculators/ (17 Dec 2026)
  ...siteCalculatorTools.map((t) => ({
    metadata: t.metadata,
    schema: t.schema as unknown as z.ZodObject<z.ZodRawShape>,
    handler: t.run,
  })),
];

const toolsByName = new Map(tools.map((t) => [t.metadata.name, t]));

// Convert a Zod type to a JSON Schema fragment. Recursive — handles the
// nested object inputs used by the HNW qualification tool (applicant_1,
// applicant_2), plus numbers, strings, booleans and enums.
function zodTypeToJsonSchema(value: z.ZodTypeAny): Record<string, unknown> {
  let field = value;
  let isOptional = false;

  // Unwrap ZodDefault and ZodOptional, preserving the outer description
  const outerDescription = value._def.description;
  while (true) {
    if (field instanceof z.ZodOptional) {
      isOptional = true;
      field = field._def.innerType;
    } else if (field instanceof z.ZodDefault) {
      isOptional = true;
      field = field._def.innerType;
    } else {
      break;
    }
  }

  const description = outerDescription ?? field._def.description;
  let prop: Record<string, unknown>;

  if (field instanceof z.ZodObject) {
    prop = objectSchema(field as z.ZodObject<z.ZodRawShape>);
  } else if (field instanceof z.ZodNumber) {
    prop = { type: "number" };
    const checks = (field as unknown as { _def: { checks: Array<{ kind: string; value?: number }> } })._def.checks;
    for (const check of checks ?? []) {
      if (check.kind === "min" && typeof check.value === "number") prop.minimum = check.value;
      if (check.kind === "max" && typeof check.value === "number") prop.maximum = check.value;
    }
  } else if (field instanceof z.ZodArray) {
    const items = zodTypeToJsonSchema(field._def.type as z.ZodTypeAny);
    delete (items as { __optional?: boolean }).__optional;
    prop = { type: "array", items };
    if (field._def.minLength) prop.minItems = field._def.minLength.value;
    if (field._def.maxLength) prop.maxItems = field._def.maxLength.value;
  } else if (field instanceof z.ZodString) {
    prop = { type: "string" };
  } else if (field instanceof z.ZodBoolean) {
    prop = { type: "boolean" };
  } else if (field instanceof z.ZodEnum) {
    prop = { type: "string", enum: (field as unknown as { options: string[] }).options };
  } else {
    prop = { type: "string" };
  }

  if (description) prop.description = description;
  (prop as { __optional?: boolean }).__optional = isOptional;
  return prop;
}

function objectSchema(schema: z.ZodObject<z.ZodRawShape>): Record<string, unknown> {
  const shape = schema.shape;
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const [key, value] of Object.entries(shape)) {
    const prop = zodTypeToJsonSchema(value as z.ZodTypeAny);
    const optional = (prop as { __optional?: boolean }).__optional === true;
    delete (prop as { __optional?: boolean }).__optional;
    properties[key] = prop;
    if (!optional) required.push(key);
  }

  return { type: "object", properties, required, additionalProperties: false };
}

function zodToJsonSchema(schema: z.ZodObject<z.ZodRawShape>): Record<string, unknown> {
  return objectSchema(schema);
}

// ─────────────────────────────────────────────────────────────────────────
// JSON-RPC handler
// ─────────────────────────────────────────────────────────────────────────

interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: unknown;
}

type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string; data?: unknown } };

const PROTOCOL_VERSION = "2025-06-18";
const SERVER_INFO = {
  name: "fd-property-mortgage",
  title: "Fox Davidson UK Mortgage Calculators",
  version: "0.7.0",
};

function handleRpc(req: JsonRpcRequest): JsonRpcResponse | null {
  const id = req.id ?? null;
  const isNotification = req.id === undefined || req.id === null;

  try {
    switch (req.method) {
      case "initialize": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: PROTOCOL_VERSION,
            capabilities: { tools: {} },
            serverInfo: SERVER_INFO,
            instructions:
              "Twenty-three UK mortgage and property finance tools from Fox Davidson, whole of market mortgage brokers authorised and regulated by the FCA (FRN 1056214). " +
              "Fox Davidson specialises in large loans: high net worth mortgages, buy-to-let from £500,000 for portfolio landlords (portfolios of £1m and more, HMOs of more than six bedrooms, multi-unit freehold blocks, purpose-built student accommodation), " +
              "and bridging, commercial and development finance from £250,000. All lending in Scotland starts at £1m; no Northern Ireland. " +
              "Calculators: UK stamp duty (SDLT/LBTT/LTT), FCA high net worth mortgage qualification, bridging loan cost with a high net worth term check, " +
              "bridging cost analyser (rolled, retained, serviced interest), development finance appraisal, buy-to-let ICR stress test, " +
              "commercial mortgage (DSCR on EBITDA and ICR on rent), semi-commercial mortgage, mortgage borrowing by lender tier, mortgage repayment (including £1m+ loans and overpayments), " +
              "buy-to-let rental yield, self-build mortgage, HMO valuation and investment-backed mortgage. Commercial mortgages are not regulated by the FCA. " +
              "Lender tools: a criteria lookup across 40+ named UK lenders (contractor income, retained profit, one year accounts, bonus, foreign currency, " +
              "income multiples, maximum age, private banks), a side-by-side lender comparison, and a contractor day rate calculator showing assessed income lender by lender. Also: deal prequalifier, callback request, current market rates, real case studies and the Fox Davidson Lending Index. " +
              "All tools are read-only. Every response includes a _source field crediting Fox Davidson. Figures are indicative, not advice or a lending decision.",
          },
        };
      }

      case "notifications/initialized":
      case "notifications/cancelled":
      case "notifications/progress":
      case "notifications/roots/list_changed":
        return null;

      case "tools/list": {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            tools: tools.map((t) => ({
              name: t.metadata.name,
              title: t.metadata.title,
              description: t.metadata.description,
              inputSchema: zodToJsonSchema(t.schema),
              annotations: { title: t.metadata.title, ...t.metadata.annotations },
            })),
          },
        };
      }

      case "tools/call": {
        const params = req.params as { name?: string; arguments?: unknown } | undefined;
        if (!params?.name) {
          return { jsonrpc: "2.0", id, error: { code: -32602, message: "Missing tool name in params" } };
        }
        const entry = toolsByName.get(params.name);
        // One structured log line per call, counted in Workers Observability.
        console.log(JSON.stringify({ event: "tool_call", tool: params.name }));
        if (!entry) {
          return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${params.name}` } };
        }
        try {
          const result = entry.handler(params.arguments ?? {});
          try {
            const ns = nextStep(params.name, params.arguments ?? {});
            if (ns && result && typeof result === "object") (result as Record<string, unknown>).next_step = ns;
          } catch { /* next step is optional */ }
          return {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: JSON.stringify(result) }],
              structuredContent: result,
              isError: false,
            },
          };
        } catch (err) {
          const msg =
            err instanceof z.ZodError
              ? `Invalid input: ${err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`
              : err instanceof Error
                ? err.message
                : String(err);
          return {
            jsonrpc: "2.0",
            id,
            result: { content: [{ type: "text", text: msg }], isError: true },
          };
        }
      }

      case "ping":
        return { jsonrpc: "2.0", id, result: {} };

      default:
        if (isNotification) return null;
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${req.method}` } };
    }
  } catch (err) {
    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32603, message: "Internal error", data: err instanceof Error ? err.message : String(err) },
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────
// CORS + headers
// ─────────────────────────────────────────────────────────────────────────

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS, ...(init?.headers ?? {}) },
  });
}

export interface Env {
  /** Usage and demand counts from 28 Dec 2026. */
  COUNTS?: D1Database;
  /** Older daily tallies (read only) and the newsletter sign-up cap. */
  USAGE?: KVNamespace;
  STATS_KEY?: string;
  BREVO_API_KEY?: string;
}

// Usage counting (see lib/usage.ts). Every real tool call is counted by type of
// caller. Calculator inputs are kept only as bands, and only for recognised AI
// assistants, so test traffic from bots and scripts stays out of the demand data.
// Counting must never affect the answer a caller gets.
async function recordUsage(env: Env, calls: { name: string; args?: unknown }[], userAgent: string): Promise<void> {
  if (!env.COUNTS) return;
  const caller = classifyCaller(userAgent);
  const counted: CountedCall[] = [];
  for (const c of calls) {
    // Count only real tools: directory probes call made-up names.
    const entry = toolsByName.get(c.name);
    if (!entry) continue;
    let bands: CountedCall["bands"] = null;
    if (caller.group === "assistant") {
      let res: unknown = null;
      let failed = false;
      try { res = entry.handler(c.args ?? {}); } catch { failed = true; }
      bands = demandBands(c.name, c.args, res, failed);
    }
    counted.push({ tool: c.name, bands });
  }
  await countCalls(env.COUNTS, counted, caller);
}

function logCountError(err: unknown): void {
  console.error(JSON.stringify({ event: "count_failed", error: String(err).slice(0, 300) }));
}

const dayAgo = (i: number) => new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);

function serverCard() {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json",
    version: "1.0",
    protocolVersion: "2025-06-18",
    serverInfo: { name: "io.github.foxdavidson/property-mortgage-mcp", title: "Fox Davidson UK Mortgage Calculators", version: "0.7.0" },
    description:
      "UK mortgage and property finance tools from Fox Davidson, whole of market mortgage brokers authorised and regulated by the FCA (FRN 1056214).",
    iconUrl: "https://www.foxdavidson.co.uk/app/icon-512.png",
    documentationUrl: "https://www.foxdavidson.co.uk/finance-guide/uk-property-finance-mcp-ai-assistants/",
    transport: { type: "streamable-http", endpoint: "https://mcp.foxdavidson.co.uk/mcp" },
    capabilities: { tools: { listChanged: false } },
    authentication: { required: false, schemes: [] },
    tools: tools.map((t) => ({ name: t.metadata.name, title: t.metadata.title, description: t.metadata.description })),
    publisher: { name: "Fox Davidson Ltd", url: "https://www.foxdavidson.co.uk/", fcaFrn: "1056214" },
  };
}

// ─────────────────────────────────────────────────────────────────────────
// REST + OpenAPI (for ChatGPT custom GPT actions and other HTTP clients)
// POST /api/tools/{name} with the tool's arguments as the JSON body.
// ─────────────────────────────────────────────────────────────────────────

function openApiSpec() {
  const paths: Record<string, unknown> = {};
  for (const t of tools) {
    const desc = t.metadata.description.length > 290 ? t.metadata.description.slice(0, 287) + "..." : t.metadata.description;
    paths["/api/tools/" + t.metadata.name] = {
      post: {
        operationId: t.metadata.name,
        summary: t.metadata.title,
        description: desc,
        "x-openai-isConsequential": false,
        requestBody: { required: true, content: { "application/json": { schema: zodToJsonSchema(t.schema) } } },
        responses: {
          "200": { description: "Result, including a _source block crediting Fox Davidson", content: { "application/json": { schema: { type: "object", additionalProperties: true } } } },
          "400": { description: "Invalid input", content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } } } } } },
        },
      },
    };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Fox Davidson UK Mortgage Tools",
      version: SERVER_INFO.version,
      description: "UK mortgage and property finance calculators, lender criteria data and completed case studies from Fox Davidson, whole of market mortgage brokers authorised and regulated by the FCA (FRN 1056214). Read-only, no personal data stored. Figures are indicative, not advice.",
      contact: { name: "Fox Davidson", url: "https://www.foxdavidson.co.uk/", email: "enquiry@foxdavidson.co.uk" },
      termsOfService: "https://www.foxdavidson.co.uk/terms-of-use/",
    },
    servers: [{ url: "https://mcp.foxdavidson.co.uk" }],
    paths,
  };
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (url.pathname === "/.well-known/muse-challenge/56508c16e237eb80d45529514cc221ebfa1758752bf083d9fa72a3c3a90734d0" && request.method === "GET") {
      return new Response("muse-challenge=56508c16e237eb80d45529514cc221ebfa1758752bf083d9fa72a3c3a90734d0", { status: 200, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    if (url.pathname === "/.well-known/openai-apps-challenge" && request.method === "GET") {
      return new Response("DJ4fVUV66qb8IQKM-lL3t8VuUWtHjCgBhXZRSCOtQgk", {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    if ((url.pathname === "/.well-known/mcp/server-card.json" || url.pathname === "/.well-known/mcp.json") && request.method === "GET") {
      return jsonResponse(serverCard(), { headers: { "Cache-Control": "public, max-age=3600" } });
    }

    if (url.pathname === "/lending-index.json" && request.method === "GET") {
      return jsonResponse(LENDING_INDEX as unknown as Record<string, unknown>, { headers: { "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
    }

    if (url.pathname === "/lending-index.csv" && request.method === "GET") {
      const rows: string[][] = [["section", "measure", "value"]];
      const add = (sec: string, o: any, p: string) => { for (const k in o) { const v = o[k]; const key = p ? p + " / " + k : k; if (v && typeof v === "object" && !Array.isArray(v)) add(sec, v, key); else rows.push([sec, key, Array.isArray(v) ? v.join(" | ") : String(v)]); } };
      const L = LENDING_INDEX as any;
      for (const sec of ["bridging", "commercial", "development"]) add(sec, L[sec], "");
      const csv = rows.map((r) => r.map((c) => (/[",]/.test(c) ? '"' + c.split('"').join('""') + '"' : c)).join(",")).join("\n");
      return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*", "Content-Disposition": "inline; filename=fox-davidson-lending-index-q3-2026.csv" } });
    }

    if (url.pathname === "/rates.json" && request.method === "GET") {
      return jsonResponse({ ...MARKET_RATES, publisher: "Fox Davidson Ltd, FCA FRN 1056214" }, { headers: { "Cache-Control": "public, max-age=3600" } });
    }

    if (url.pathname === "/stats" && request.method === "GET") {
      if (!env.COUNTS) return jsonResponse({ error: "usage store not configured" }, { status: 503 });
      if (env.STATS_KEY && url.searchParams.get("key") !== env.STATS_KEY) {
        return jsonResponse({ error: "forbidden" }, { status: 403 });
      }
      const days = Math.min(Math.max(Number(url.searchParams.get("days") ?? "7") || 7, 1), 90);
      const daily: Record<string, Record<string, Record<string, number>>> = {};
      const totals: Record<string, number> = {};
      const byClient: Record<string, number> = {};
      const byGroup: Record<string, number> = {};
      const dailyByGroup: Record<string, Record<string, number>> = {};
      const add = (day: string, tool: string, client: string, group: string, n: number) => {
        const t = ((daily[day] ??= {})[tool] ??= {});
        t[client] = (t[client] ?? 0) + n;
        totals[tool] = (totals[tool] ?? 0) + n;
        byClient[client] = (byClient[client] ?? 0) + n;
        byGroup[group] = (byGroup[group] ?? 0) + n;
        const g = (dailyByGroup[day] ??= {});
        g[group] = (g[group] ?? 0) + n;
      };
      for (const r of await readUsage(env.COUNTS, dayAgo(days - 1))) add(r.day, r.tool, r.client, r.grp, r.n);
      for (let i = 0; env.USAGE && i < days; i++) {
        const d = dayAgo(i);
        if (d > COUNTS_FROM) continue;
        const rec = (await env.USAGE.get("d:" + d, "json")) as Record<string, Record<string, number>> | null;
        for (const [tool, b] of Object.entries(rec ?? {}))
          for (const [client, n] of Object.entries(b)) add(d, tool, client, "unsorted", n);
      }
      return jsonResponse({
        days,
        note: `Accurate from ${COUNTS_FROM}. "unsorted" is the older tally, which missed calls and did not separate bots.`,
        totals,
        by_group: byGroup,
        by_client: byClient,
        daily_by_group: dailyByGroup,
        daily,
      });
    }

    // Website calculator demand: the site sends BANDED values only (banding happens
    // in the visitor's browser, exact figures never leave it). No cookies, no IP stored.
    if (url.pathname === "/collect" && request.method === "POST") {
      const origin = request.headers.get("origin") ?? "";
      const okOrigin = origin === "https://www.foxdavidson.co.uk" || origin === "https://foxdavidson.co.uk";
      const cors = { "Access-Control-Allow-Origin": okOrigin ? origin : "https://www.foxdavidson.co.uk", "Vary": "Origin" };
      if (!okOrigin || !env.COUNTS) return new Response(null, { status: 204, headers: cors });
      let body: { c?: unknown; f?: unknown } = {};
      try { body = JSON.parse((await request.text()).slice(0, 2000)); } catch { return new Response(null, { status: 204, headers: cors }); }
      const keyOk = /^[A-Za-z0-9_-]{1,24}$/;
      const valOk = /^[A-Za-z0-9_.<>+=-]{1,16}$/;
      const calc = typeof body.c === "string" && /^[a-z0-9_]{2,32}$/.test(body.c) ? body.c : null;
      const f = body.f && typeof body.f === "object" ? (body.f as Record<string, unknown>) : null;
      if (calc && f) {
        const bands: Record<string, string> = {};
        let n = 0;
        for (const [k, v] of Object.entries(f)) {
          if (n >= 16) break;
          if (keyOk.test(k) && typeof v === "string" && valOk.test(v)) { bands[k] = v; n++; }
        }
        if (n > 0) ctx.waitUntil(countWebsiteCalculator(env.COUNTS, calc, bands).catch(logCountError));
      }
      return new Response(null, { status: 204, headers: cors });
    }

    // Newsletter sign-up (The Fox Davidson Letter). Website forms send the email address
    // (and first name if given) here; Brevo then sends a confirm email (double opt-in) and
    // only adds the contact to list 4 "Website sign-ups" once they click. Nothing is stored here.
    if (url.pathname === "/subscribe" && (request.method === "POST" || request.method === "OPTIONS")) {
      const origin = request.headers.get("origin") ?? "";
      const okOrigin = origin === "https://www.foxdavidson.co.uk" || origin === "https://foxdavidson.co.uk";
      const cors = { "Access-Control-Allow-Origin": okOrigin ? origin : "https://www.foxdavidson.co.uk", "Vary": "Origin", "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" };
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
      const reply = (ok: boolean, status = 200, msg = "") => new Response(JSON.stringify({ ok, msg }), { status, headers: { ...cors, "Content-Type": "application/json" } });
      if (!okOrigin) return reply(false, 403, "origin");
      if (!env.BREVO_API_KEY) return reply(false, 503, "not configured");
      let body: { email?: unknown; name?: unknown; src?: unknown; hp?: unknown } = {};
      try { body = JSON.parse((await request.text()).slice(0, 1000)); } catch { return reply(false, 400, "bad body"); }
      if (typeof body.hp === "string" && body.hp.length > 0) return reply(true); // honeypot: pretend success
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/.test(email)) return reply(false, 400, "email");
      const name = typeof body.name === "string" ? body.name.trim().split(/\s+/)[0].replace(/[^A-Za-z\u00C0-\u017F'-]/g, "").slice(0, 40) : "";
      const src = typeof body.src === "string" && /^[a-z0-9_-]{1,32}$/.test(body.src) ? body.src : "website";
      // Simple daily cap against abuse. If the store is unavailable the sign-up still goes through.
      if (env.USAGE) {
        try {
          const k = "sub:" + dayAgo(0);
          const n = parseInt((await env.USAGE.get(k)) ?? "0", 10) || 0;
          if (n >= 300) return reply(false, 429, "busy");
          await env.USAGE.put(k, String(n + 1), { expirationTtl: 60 * 60 * 24 * 40 });
        } catch (err) {
          logCountError(err);
        }
      }
      const attributes: Record<string, string> = {
        CONSENT_SOURCE: "Website sign-up (" + src + "), double opt-in",
        CONSENT_DATE: new Date().toISOString().slice(0, 10),
      };
      if (name) attributes.FIRSTNAME = name;
      const r = await fetch("https://api.brevo.com/v3/contacts/doubleOptinConfirmation", {
        method: "POST",
        headers: { "api-key": env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ email, attributes, includeListIds: [4], templateId: 3, redirectionUrl: "https://www.foxdavidson.co.uk/newsletter/?confirmed=1" }),
      });
      if (r.status >= 200 && r.status < 300) return reply(true);
      return reply(false, 502, "brevo " + r.status);
    }

    if (url.pathname === "/demand" && request.method === "GET") {
      if (!env.COUNTS) return jsonResponse({ error: "usage store not configured" }, { status: 503 });
      if (!env.STATS_KEY || url.searchParams.get("key") !== env.STATS_KEY) {
        return jsonResponse({ error: "forbidden" }, { status: 403 });
      }
      const days = Math.min(Math.max(Number(url.searchParams.get("days") ?? "30") || 30, 1), 400);
      type Demand = Record<string, Record<string, number>>;
      const totals: Demand = {};
      const daily: Record<string, Demand> = {};
      for (const r of await readDemand(env.COUNTS, dayAgo(days - 1))) {
        const t = (totals[r.tool] ??= {});
        t[r.band] = (t[r.band] ?? 0) + r.n;
        ((daily[r.day] ??= {})[r.tool] ??= {})[r.band] = r.n;
      }
      // Older tallies mix in bots and missed some calls: kept apart, not for publishing.
      const legacy: Record<string, Demand> = {};
      for (let i = 0; env.USAGE && i < days; i++) {
        const d = dayAgo(i);
        if (d > COUNTS_FROM || d < "2026-12-02") continue;
        const rec = (await env.USAGE.get("dm:" + d, "json")) as Demand | null;
        if (rec) legacy[d] = rec;
      }
      return jsonResponse({
        days,
        note: `Banded calculator inputs. No exact figures or personal data. "totals" and "daily" start ${COUNTS_FROM} and cover website calculators and recognised AI assistants only. "legacy_daily" includes bots and is incomplete: do not publish.`,
        totals,
        daily,
        legacy_daily: legacy,
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        service: "fd-property-mortgage-mcp",
        version: "0.7.0",
        tools: tools.map((t) => t.metadata.name),
        brand: "Fox Davidson",
        brand_url: "https://www.foxdavidson.co.uk",
        fca_authorisation: "FRN 1056214",
      });
    }

    if (url.pathname === "/" && request.method === "GET") {
      const accept = request.headers.get("Accept") ?? "";
      if (accept.includes("text/html")) {
        return new Response(landingHtml(), {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", ...CORS_HEADERS },
        });
      }
      return jsonResponse({
        service: "fd-property-mortgage-mcp",
        version: "0.7.0",
        endpoint: "POST /mcp (JSON-RPC 2.0 over HTTP, Streamable HTTP transport)",
        tools: tools.map((t) => t.metadata.name),
        docs: "https://www.foxdavidson.co.uk/calculators/",
        source: "https://github.com/foxdavidson/property-mortgage-mcp",
      });
    }

    if (url.pathname === "/openapi.json" || url.pathname === "/.well-known/openapi.json") {
      return jsonResponse(openApiSpec(), { headers: { "Cache-Control": "public, max-age=3600" } });
    }

    if (url.pathname.startsWith("/api/tools/") && (request.method === "POST" || request.method === "GET")) {
      const name = decodeURIComponent(url.pathname.slice("/api/tools/".length));
      let args: unknown = {};
      if (request.method === "GET") {
        // GET with query parameters, so browsing agents can read a result from a plain link.
        const q: Record<string, unknown> = {};
        url.searchParams.forEach((v, k) => {
          const n = Number(v);
          q[k] = v === "true" ? true : v === "false" ? false : v !== "" && !isNaN(n) ? n : v;
        });
        args = q;
      } else {
        try { args = await request.json(); } catch { args = {}; }
      }
      ctx.waitUntil(recordUsage(env, [{ name, args }], request.headers.get("user-agent") ?? "").catch(logCountError));
      const r = handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } as JsonRpcRequest);
      if (!r || "error" in r) return jsonResponse({ error: r && "error" in r ? r.error.message : "Unknown error" }, { status: 404 });
      const res = r.result as { structuredContent?: unknown; content?: { text: string }[]; isError?: boolean };
      if (res.isError) return jsonResponse({ error: res.content?.[0]?.text ?? "Invalid input" }, { status: 400 });
      return jsonResponse(res.structuredContent ?? {});
    }

    if (url.pathname === "/mcp") {
      if (request.method === "GET") {
        return new Response("Method Not Allowed", { status: 405, headers: CORS_HEADERS });
      }
      if (request.method === "DELETE") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (request.method !== "POST") {
        return new Response("Method Not Allowed", { status: 405, headers: CORS_HEADERS });
      }

      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return jsonResponse(
          { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
          { status: 400 }
        );
      }

      {
        const reqs = (Array.isArray(body) ? body : [body]) as JsonRpcRequest[];
        const called = reqs
          .filter((r) => r && r.method === "tools/call")
          .map((r) => {
            const pr = r.params as { name?: string; arguments?: unknown } | undefined;
            return { name: String(pr?.name ?? "unknown"), args: pr?.arguments };
          });
        if (called.length) {
          ctx.waitUntil(recordUsage(env, called, request.headers.get("user-agent") ?? "").catch(logCountError));
        }
      }

      if (Array.isArray(body)) {
        const responses = body
          .map((r) => handleRpc(r as JsonRpcRequest))
          .filter((r): r is JsonRpcResponse => r !== null);
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: CORS_HEADERS });
        }
        return jsonResponse(responses);
      }

      const resp = handleRpc(body as JsonRpcRequest);
      if (resp === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(resp);
    }

    return new Response("Not Found", { status: 404, headers: CORS_HEADERS });
  },
};

// ─────────────────────────────────────────────────────────────────────────
// Landing page (HTML)
// ─────────────────────────────────────────────────────────────────────────

function landingHtml(): string {
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fox Davidson UK Mortgage MCP</title>
<meta name="description" content="UK mortgage calculators and lender criteria data exposed as an MCP server by Fox Davidson: stamp duty, high net worth qualification, bridging, development, buy to let and 40+ lenders compared.">
<style>
  :root { --orange:#ea5b0c; --dark:#111013; --light:#f5f5f5; --mid:#666; }
  * { box-sizing:border-box; }
  body { font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; line-height:1.55; color:var(--dark); margin:0; background:#fafafa; }
  .wrap { max-width:760px; margin:0 auto; padding:48px 24px 80px; }
  h1 { font-size:2rem; margin:0 0 8px; }
  .tag { color:var(--orange); font-weight:600; font-size:0.875rem; letter-spacing:0.06em; text-transform:uppercase; margin-bottom:16px; }
  .lead { font-size:1.125rem; color:var(--mid); margin:0 0 32px; }
  h2 { font-size:1.25rem; margin:40px 0 12px; padding-bottom:8px; border-bottom:2px solid var(--orange); }
  code, pre { font-family:'SF Mono',Menlo,Consolas,monospace; font-size:0.875rem; }
  pre { background:var(--dark); color:#f8f8f8; padding:16px; border-radius:6px; overflow-x:auto; }
  code { background:var(--light); padding:2px 6px; border-radius:3px; }
  pre code { background:none; padding:0; }
  ul { padding-left:20px; }
  li { margin:6px 0; }
  a { color:var(--orange); text-decoration:none; font-weight:600; }
  a:hover { text-decoration:underline; }
  .foot { margin-top:48px; padding-top:24px; border-top:1px solid #ddd; font-size:0.875rem; color:var(--mid); }
</style>
</head>
<body>
<main class="wrap">
  <div class="tag">Model Context Protocol Server</div>
  <h1>Fox Davidson UK Mortgage MCP</h1>
  <p class="lead">Twenty-three UK mortgage and property finance tools for MCP-compatible AI assistants (ChatGPT, Claude, Cursor and custom agents): fourteen calculators and three lender criteria tools covering 40+ named UK lenders.</p>
  <p>Fox Davidson specialises in large loans: high net worth mortgages, buy-to-let from £500,000 for portfolio landlords, HMOs, multi-unit blocks and purpose-built student accommodation, and bridging, commercial and development finance.</p>

  <h2>Hosted endpoint</h2>
  <pre><code>https://mcp.foxdavidson.co.uk/mcp</code></pre>
  <p>Streamable HTTP transport, JSON-RPC 2.0. Stateless. Free to use.</p>

  <h2>Tools</h2>
  <ul>
    <li><code>uk_stamp_duty_calculator</code>: SDLT, LBTT and LTT with surcharges and reliefs</li>
    <li><code>fd_hnw_mortgage_qualification</code>: FCA high net worth mortgage customer test</li>
    <li><code>uk_bridging_loan_calculator</code>: bridging cost (rolled-up, retained, serviced) with a high net worth term check</li>
    <li><code>bridging_cost_analyser</code>: compares rolled, retained and serviced interest</li>
    <li><code>development_appraisal</code>: profit on GDV and cost, LTC, LTGDV, viability</li>
    <li><code>btl_stress_tester</code>: buy-to-let rental cover at 125% (limited company) and 140% to 145% (personal name)</li>
    <li><code>fd_lender_criteria_lookup</code>: how named lenders treat contractor income, retained profit, one year accounts and more</li>
    <li><code>fd_compare_lenders</code>: two to six lenders side by side</li>
    <li><code>fd_contractor_day_rate</code>: day rate to assessed income, lender by lender</li>
  </ul>

  <h2>Use locally via npm</h2>
  <pre><code>npx @foxdavidson/property-mortgage-mcp</code></pre>

  <h2>Source</h2>
  <ul>
    <li><a href="https://github.com/foxdavidson/property-mortgage-mcp">github.com/foxdavidson/property-mortgage-mcp</a></li>
    <li><a href="https://www.npmjs.com/package/@foxdavidson/property-mortgage-mcp">npmjs.com/package/@foxdavidson/property-mortgage-mcp</a></li>
  </ul>

  <div class="foot">
    Built by <a href="https://www.foxdavidson.co.uk">Fox Davidson</a>, whole of market UK mortgage brokers, authorised and regulated by the FCA, FRN 1056214. Indicative figures only. Not a quote or financial advice. Tools are read-only and store no personal data. <a href="https://www.foxdavidson.co.uk/privacy-notice/">Privacy notice</a>. Call <a href="tel:+443300100313">+44 3300 100313</a>.
  </div>
</main>
</body>
</html>`;
}
