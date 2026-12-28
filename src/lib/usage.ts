// Usage and demand counts, stored in Cloudflare D1.
//
// Each call adds one to a counter with a single SQL statement, so calls that
// arrive together cannot overwrite each other (the old KV tallies could).
//
// Stored: day, tool, type of caller and count, plus banded calculator inputs
// for recognised AI assistants and the website's own calculators only.
// Never stored: exact figures, IP addresses, full user agents or anything
// that identifies a person.

export type CallerGroup = "assistant" | "bot" | "script";
export interface Caller {
  group: CallerGroup;
  client: string;
}

/** First day counted in D1. Earlier days are in KV and are not split by caller. */
export const COUNTS_FROM = "2026-12-28";

const CRAWLERS = ["claudebot", "gptbot", "oai-searchbot", "claude-searchbot"];
const ASSISTANTS: [string, string][] = [
  ["microsoft-copilot", "microsoft"],
  ["openai", "openai"],
  ["chatgpt", "openai"],
  ["claude", "claude"],
  ["anthropic", "claude"],
  ["gemini", "gemini"],
  ["cursor", "cursor"],
];
const LIBRARIES = [
  "python-httpx", "python-requests", "python-urllib", "aiohttp", "go-http-client", "node-fetch",
  "node", "undici", "axios", "curl", "okhttp", "java", "ruby", "bun", "deno", "reqwest",
];
const BOT_WORDS =
  /bot\b|bot\/|bot-|probe|prober|collector|crawl|spider|scan|scout|monitor|liveness|verify|verifier|check|index|harvest|beat\b|directory|incremental|sitetools|free-test|\+https?:/;

export function classifyCaller(userAgent: string): Caller {
  const ua = userAgent.trim().toLowerCase();
  if (!ua) return { group: "script", client: "blank" };
  // Name only, no version or contact details.
  const product = (ua.match(/^[a-z0-9._-]+/)?.[0] ?? "other").slice(0, 40);
  const crawler = CRAWLERS.find((c) => ua.includes(c));
  if (crawler) return { group: "bot", client: crawler };
  // Assistants acting for a person, which may sit inside a browser-style user agent.
  const acting = ua.match(/\b(chatgpt|claude|perplexity|gemini|mistralai)-user\b/)?.[1];
  if (acting) return { group: "assistant", client: acting === "chatgpt" ? "openai" : acting };
  // Match assistants on the product name, so a bot that mentions one in its
  // description is not counted as a real assistant.
  for (const [text, client] of ASSISTANTS) if (product.includes(text)) return { group: "assistant", client };
  const library = LIBRARIES.find((l) => product === l);
  if (library) return { group: "script", client: library };
  if (BOT_WORDS.test(ua)) return { group: "bot", client: product === "mozilla" ? "other-bot" : product };
  for (const [text, client] of ASSISTANTS) if (ua.includes(text)) return { group: "assistant", client };
  return { group: "script", client: product === "mozilla" ? "browser" : "other" };
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS usage_daily (day TEXT NOT NULL, tool TEXT NOT NULL, grp TEXT NOT NULL, client TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, tool, grp, client)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS demand_daily (day TEXT NOT NULL, tool TEXT NOT NULL, band TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, tool, band)) WITHOUT ROWID`,
];

/** Runs a query, creating the tables first if this is a new database. */
async function withTables<T>(db: D1Database, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (!String(err).includes("no such table")) throw err;
    await db.batch(SCHEMA.map((s) => db.prepare(s)));
    return run();
  }
}

export type Bands = Record<string, string | string[]>;
export interface CountedCall {
  tool: string;
  bands: Bands | null;
}

function bandList(bands: Bands, client: string): string {
  const out = ["_n", "client=" + client];
  for (const [k, v] of Object.entries(bands))
    for (const one of Array.isArray(v) ? v : [v]) out.push(k + "=" + String(one).slice(0, 36));
  return JSON.stringify(out);
}

// Caps each tool at 500 different bands a day, and the website at 80 calculators,
// so made-up values cannot fill the table. Existing rows always keep counting.
const DEMAND_SQL = `INSERT INTO demand_daily (day, tool, band, n)
  SELECT ?1, ?2, j.value, 1 FROM json_each(?3) AS j
  WHERE EXISTS (SELECT 1 FROM demand_daily e WHERE e.day = ?1 AND e.tool = ?2 AND e.band = j.value)
     OR ((SELECT COUNT(*) FROM demand_daily c WHERE c.day = ?1 AND c.tool = ?2) < 500
         AND (?2 NOT LIKE 'web:%' OR (SELECT COUNT(DISTINCT w.tool) FROM demand_daily w WHERE w.day = ?1 AND w.tool LIKE 'web:%' AND w.tool <> ?2) < 80))
  ON CONFLICT (day, tool, band) DO UPDATE SET n = n + 1`;

const today = () => new Date().toISOString().slice(0, 10);

export async function countCalls(db: D1Database, calls: CountedCall[], caller: Caller): Promise<void> {
  if (calls.length === 0) return;
  const day = today();
  await withTables(db, () => {
    const batch: D1PreparedStatement[] = [];
    for (const c of calls) {
      batch.push(
        db
          .prepare(
            `INSERT INTO usage_daily (day, tool, grp, client, n) VALUES (?1, ?2, ?3, ?4, 1)
             ON CONFLICT (day, tool, grp, client) DO UPDATE SET n = n + 1`
          )
          .bind(day, c.tool, caller.group, caller.client)
      );
      if (c.bands && caller.group === "assistant")
        batch.push(db.prepare(DEMAND_SQL).bind(day, c.tool, bandList(c.bands, caller.client)));
    }
    return db.batch(batch);
  });
}

export async function countWebsiteCalculator(db: D1Database, calculator: string, bands: Bands): Promise<void> {
  await withTables(db, () =>
    db.prepare(DEMAND_SQL).bind(today(), "web:" + calculator, bandList(bands, "web")).run()
  );
}

export interface UsageRow { day: string; tool: string; grp: CallerGroup; client: string; n: number }
export interface DemandRow { day: string; tool: string; band: string; n: number }

export async function readUsage(db: D1Database, since: string): Promise<UsageRow[]> {
  const r = await withTables(db, () =>
    db.prepare(`SELECT day, tool, grp, client, n FROM usage_daily WHERE day >= ?1 ORDER BY day DESC`).bind(since).all<UsageRow>()
  );
  return r.results;
}

export async function readDemand(db: D1Database, since: string): Promise<DemandRow[]> {
  const r = await withTables(db, () =>
    db.prepare(`SELECT day, tool, band, n FROM demand_daily WHERE day >= ?1 ORDER BY day DESC`).bind(since).all<DemandRow>()
  );
  return r.results;
}
