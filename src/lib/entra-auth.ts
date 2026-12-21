/**
 * Microsoft Entra ID sign-in for the Microsoft-only endpoint (/mcp-microsoft).
 *
 * Microsoft's MCP certification needs an authenticated server. The public
 * /mcp endpoint used by Claude, ChatGPT, Muse and Gemini stays open; only
 * /mcp-microsoft checks a token. Users sign in with their own Microsoft work
 * account. We verify the token and store nothing about the user.
 *
 * Checks: RS256 signature against Microsoft's published keys, audience is our
 * app, issuer is a Microsoft Entra tenant (any organisation) matching the
 * token's tid, token not expired. Uses Web Crypto only: no extra dependency.
 */

export const MICROSOFT_PATH = "/mcp-microsoft";

const MICROSOFT_JWKS_URL = "https://login.microsoftonline.com/common/discovery/v2.0/keys";
const KEY_CACHE_MS = 6 * 60 * 60 * 1000;

/** Returns the public key (JWK) for a key id, or null if unknown. */
export type KeyLookup = (kid: string) => Promise<JsonWebKey | null>;

let cache: { at: number; keys: Map<string, JsonWebKey> } | null = null;

async function loadMicrosoftKeys(): Promise<Map<string, JsonWebKey>> {
  const res = await fetch(MICROSOFT_JWKS_URL, { cf: { cacheTtl: 3600 } } as RequestInit);
  if (!res.ok) throw new Error("jwks fetch failed: " + res.status);
  const body = (await res.json()) as { keys?: (JsonWebKey & { kid?: string })[] };
  const map = new Map<string, JsonWebKey>();
  for (const k of body.keys ?? []) if (k.kid && k.kty === "RSA") map.set(k.kid, k);
  return map;
}

export const microsoftKeys: KeyLookup = async (kid) => {
  if (!cache || Date.now() - cache.at > KEY_CACHE_MS || !cache.keys.has(kid)) {
    // Refresh on expiry or unknown kid (Microsoft rotates keys).
    cache = { at: Date.now(), keys: await loadMicrosoftKeys() };
  }
  return cache.keys.get(kid) ?? null;
};

export interface EntraConfig {
  /** Application (client) ID of the Fox Davidson app registration. */
  clientId?: string;
  /** Application ID URI, e.g. api://<client id>. */
  appIdUri?: string;
}

export type EntraResult =
  | { ok: true; tenantId: string }
  | { ok: false; status: 401 | 503; error: string; description: string };

// v2.0 tokens: https://login.microsoftonline.com/{tid}/v2.0
// v1.0 tokens: https://sts.windows.net/{tid}/
const ISSUER_PATTERNS = [
  /^https:\/\/login\.microsoftonline\.com\/([0-9a-f-]{36})\/v2\.0$/i,
  /^https:\/\/sts\.windows\.net\/([0-9a-f-]{36})\/$/i,
];

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson(s: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
}

const invalid = (description: string): EntraResult => ({ ok: false, status: 401, error: "invalid_token", description });

export async function verifyEntraRequest(
  authorization: string | null,
  cfg: EntraConfig,
  keys: KeyLookup = microsoftKeys
): Promise<EntraResult> {
  if (!cfg.clientId) {
    return { ok: false, status: 503, error: "temporarily_unavailable", description: "Microsoft sign-in is not configured yet." };
  }
  const match = /^Bearer\s+([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/i.exec((authorization ?? "").trim());
  if (!match) {
    return { ok: false, status: 401, error: "invalid_request", description: "Sign in with your Microsoft work account." };
  }
  const [, h64, p64, s64] = match;

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = b64urlJson(h64);
    payload = b64urlJson(p64);
  } catch {
    return invalid("The token could not be read.");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return invalid("Unsupported token type.");

  let jwk: JsonWebKey | null;
  try {
    jwk = await keys(header.kid);
  } catch {
    return { ok: false, status: 503, error: "temporarily_unavailable", description: "Could not reach Microsoft to check the sign-in." };
  }
  if (!jwk) return invalid("The token was not signed by Microsoft.");

  let valid = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"]
    );
    valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      b64urlToBytes(s64),
      new TextEncoder().encode(`${h64}.${p64}`)
    );
  } catch {
    valid = false;
  }
  if (!valid) return invalid("The token signature is not valid.");

  const now = Math.floor(Date.now() / 1000);
  const skew = 60;
  if (typeof payload.exp !== "number" || payload.exp + skew < now) return invalid("The sign-in has expired.");
  if (typeof payload.nbf === "number" && payload.nbf - skew > now) return invalid("The token is not valid yet.");

  const audiences = [cfg.clientId, cfg.appIdUri].filter(Boolean);
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.some((a) => audiences.includes(String(a)))) return invalid("The token is not for this server.");

  const iss = String(payload.iss ?? "");
  const tid = String(payload.tid ?? "");
  const issuerTenant = ISSUER_PATTERNS.map((p) => p.exec(iss)?.[1]).find(Boolean);
  if (!issuerTenant || issuerTenant.toLowerCase() !== tid.toLowerCase()) {
    return invalid("The token was not issued by Microsoft Entra ID.");
  }
  return { ok: true, tenantId: tid };
}

/** RFC 9728 protected resource metadata for the Microsoft endpoint. */
export function protectedResourceMetadata(origin: string, cfg: EntraConfig): Record<string, unknown> {
  const scopeBase = cfg.appIdUri ?? (cfg.clientId ? `api://${cfg.clientId}` : undefined);
  return {
    resource: origin + MICROSOFT_PATH,
    authorization_servers: ["https://login.microsoftonline.com/organizations/v2.0"],
    scopes_supported: scopeBase ? [`${scopeBase}/Calculators.Read`] : [],
    bearer_methods_supported: ["header"],
    resource_name: "Fox Davidson Mortgage Calculators (Microsoft)",
    resource_documentation: "https://github.com/foxdavidson/property-mortgage-mcp",
  };
}

export function metadataPath(): string {
  return "/.well-known/oauth-protected-resource" + MICROSOFT_PATH;
}

/** 401/503 response that tells the client where to sign in. */
export function authErrorResponse(
  origin: string,
  result: Extract<EntraResult, { ok: false }>,
  cors: Record<string, string>
): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json", ...cors };
  if (result.status === 401) {
    headers["WWW-Authenticate"] =
      `Bearer resource_metadata="${origin}${metadataPath()}", error="${result.error}", error_description="${result.description}"`;
  }
  return new Response(JSON.stringify({ error: result.error, error_description: result.description }), {
    status: result.status,
    headers,
  });
}
