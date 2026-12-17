/**
 * Writes the website calculators into web/fd-webmcp.js, between the
 * BEGIN/END GENERATED markers, so the browser tools run exactly the same
 * code as the MCP server.
 *
 *   npx tsx scripts/build-webmcp.ts
 *
 * Run it after changing src/tools/site-calculators*.ts, then commit
 * web/fd-webmcp.js. The site loads it from jsDelivr (@main).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
import { z } from "zod";
import { siteCalculatorTools } from "../src/tools/site-calculators.js";

const FILE = "web/fd-webmcp.js";
const BEGIN = "  // BEGIN GENERATED: website calculators (scripts/build-webmcp.ts)";
const END = "  // END GENERATED: website calculators";

// Zod -> JSON Schema, keeping defaults so the browser can apply them.
function toJson(t: z.ZodTypeAny): Record<string, unknown> {
  let f = t, def: unknown, optional = false;
  const desc = t._def.description;
  for (;;) {
    if (f instanceof z.ZodOptional) { optional = true; f = f._def.innerType; }
    else if (f instanceof z.ZodDefault) { optional = true; def = f._def.defaultValue(); f = f._def.innerType; }
    else break;
  }
  const p: Record<string, unknown> = {};
  if (f instanceof z.ZodNumber) {
    p.type = "number";
    for (const c of (f._def.checks ?? []) as Array<{ kind: string; value?: number }>) {
      if (c.kind === "min") p.minimum = c.value;
      if (c.kind === "max") p.maximum = c.value;
      if (c.kind === "int") p.type = "integer";
    }
  } else if (f instanceof z.ZodBoolean) p.type = "boolean";
  else if (f instanceof z.ZodEnum) { p.type = "string"; p.enum = f.options; }
  else p.type = "string";
  if (def !== undefined) p.default = def;
  if (desc ?? f._def.description) p.description = desc ?? f._def.description;
  p.__optional = optional;
  return p;
}
function objectSchema(s: z.ZodObject<z.ZodRawShape>) {
  const properties: Record<string, unknown> = {}; const required: string[] = [];
  for (const [k, v] of Object.entries(s.shape)) {
    const p = toJson(v as z.ZodTypeAny); if (!p.__optional) required.push(k); delete p.__optional; properties[k] = p;
  }
  return { type: "object", properties, required, additionalProperties: false };
}

const tools = siteCalculatorTools.map((t) => ({
  name: t.metadata.name,
  description: t.metadata.description,
  inputSchema: objectSchema(t.schema as unknown as z.ZodObject<z.ZodRawShape>),
}));

// Bundle the zod-free logic for the browser.
const runNames: Record<string, string> = {
  fd_commercial_mortgage_calculator: "runCommercialMortgage",
  fd_semi_commercial_mortgage_calculator: "runSemiCommercial",
  fd_mortgage_borrowing_calculator: "runBorrowing",
  fd_mortgage_repayment_calculator: "runRepayment",
  fd_rental_yield_calculator: "runRentalYield",
  fd_self_build_mortgage_calculator: "runSelfBuild",
  fd_hmo_valuation_calculator: "runHmoValuation",
  fd_investment_portfolio_mortgage_calculator: "runPortfolioMortgage",
};
for (const t of tools) if (!runNames[t.name]) throw new Error("No run function mapped for " + t.name);

const entry =
  `import * as L from "./src/tools/site-calculators-logic.ts";\n` +
  `export const RUN = {${Object.entries(runNames).map(([n, f]) => `${JSON.stringify(n)}: L.${f}`).join(", ")}};\n`;
const out = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "iife", globalName: "FDSiteCalcs", target: "es2019", minify: true, legalComments: "none",
});
const bundled = out.outputFiles[0].text;
if (/from\s+["']zod["']|ZodObject/.test(bundled)) throw new Error("zod leaked into the browser bundle");

const block = `${BEGIN}
  // Do not edit by hand. Source: src/tools/site-calculators-logic.ts and site-calculators.ts.
  (function () {
${bundled.replace(/^/gm, "    ")}
    var TOOLS = ${JSON.stringify(tools, null, 2).replace(/\n/g, "\n    ")};
    function withDefaults(schema, input) {
      var o = {}; var k;
      for (k in (input || {})) o[k] = input[k];
      for (k in schema.properties) if (o[k] === undefined && schema.properties[k]['default'] !== undefined) o[k] = schema.properties[k]['default'];
      return o;
    }
    TOOLS.forEach(function (t) {
      mc.registerTool({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: { readOnlyHint: true, untrustedContentHint: false },
        async execute(input) {
          try { return FDSiteCalcs.RUN[t.name](withDefaults(t.inputSchema, input)); }
          catch (e) { return { error: String((e && e.message) || e), _source: source('calculators') }; }
        },
      });
    });
  })();
${END}`;

let file = readFileSync(FILE, "utf8");
const marker = "  // -----------------------------------------------------------------\n  // Registration signal";
if (file.includes(BEGIN)) {
  file = file.slice(0, file.indexOf(BEGIN)) + block + file.slice(file.indexOf(END) + END.length);
} else {
  if (!file.includes(marker)) throw new Error("Registration signal marker not found in " + FILE);
  file = file.replace(marker, block + "\n\n" + marker);
}
writeFileSync(FILE, file);
console.log(`Wrote ${tools.length} tools into ${FILE} (${(file.length / 1024).toFixed(1)} KB)`);
