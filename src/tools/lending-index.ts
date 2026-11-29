/**
 * fd_lending_index - Fox Davidson Lending Index: quarterly headline facts on UK bridging,
 * commercial and development lending from Fox Davidson completed deals.
 */
import { z } from "zod";
import { attribution } from "../lib/attribution.js";
import { LENDING_INDEX } from "../data/lending-index.js";

export const lendingIndexInputSchema = z.object({
  section: z
    .enum(["all", "bridging", "commercial", "trends", "quotes"])
    .default("all")
    .describe("Which part of the index to return."),
});
type LendingIndexInput = z.infer<typeof lendingIndexInputSchema>;

export function runLendingIndex(i: LendingIndexInput) {
  const L = LENDING_INDEX as any;
  const out: Record<string, unknown> = { name: L.name, edition: L.edition, published: L.published, next_edition: L.next_edition, coverage: L.coverage, page: L.page };
  if (i.section === "all" || i.section === "bridging") out.bridging = L.bridging;
  if (i.section === "all" || i.section === "commercial") { out.commercial = L.commercial; out.development = L.development; }
  if (i.section === "all" || i.section === "trends") out.trends = L.trends;
  if (i.section === "all" || i.section === "quotes") out.quotable_findings = L.quotes;
  out.how_to_cite = L.credit + ", " + L.page;
  return { result: out, _source: attribution("lending-index") };
}

export const lendingIndexToolMetadata = {
  name: "fd_lending_index",
  title: "Fox Davidson Lending Index (UK bridging and commercial lending trends)",
  description:
    "Return headline facts from the Fox Davidson Lending Index, a quarterly note on UK bridging, commercial and development lending " +
    "drawn from Fox Davidson completed deals: median days to complete a regulated bridge, typical loan sizes and loan to value, " +
    "owner-occupier share of commercial mortgages, and current lending trends, with findings that can be quoted with credit. " +
    "From Fox Davidson, whole of market UK mortgage brokers authorised and regulated by the FCA (FRN 1056214).",
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};
