/**
 * Cloudflare Worker entry point.
 *
 * Adds the Microsoft-only endpoint in front of the main worker, without
 * changing it:
 *   POST /mcp-microsoft — same 23 tools as /mcp, but a Microsoft Entra ID
 *        sign-in is required (for Microsoft Copilot certification).
 *   GET  /.well-known/oauth-protected-resource/mcp-microsoft — tells the
 *        client where to sign in.
 * Every other request, including the open /mcp used by Claude, ChatGPT,
 * Muse and Gemini, goes straight to ./worker unchanged.
 */

import main, { type Env as MainEnv } from "./worker";
import {
  MICROSOFT_PATH,
  verifyEntraRequest,
  protectedResourceMetadata,
  metadataPath,
  authErrorResponse,
} from "./lib/entra-auth";

export interface Env extends MainEnv {
  /** Entra app registration for /mcp-microsoft (public, not secret). */
  ENTRA_CLIENT_ID?: string;
  ENTRA_APP_ID_URI?: string;
}

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS, DELETE",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, Mcp-Protocol-Version, WWW-Authenticate",
  "Access-Control-Max-Age": "86400",
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const cfg = { clientId: env.ENTRA_CLIENT_ID, appIdUri: env.ENTRA_APP_ID_URI };

    if (url.pathname === metadataPath() && request.method === "GET") {
      return new Response(JSON.stringify(protectedResourceMetadata(url.origin, cfg)), {
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600", ...CORS },
      });
    }

    if (url.pathname === MICROSOFT_PATH) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (request.method === "POST") {
        const auth = await verifyEntraRequest(request.headers.get("authorization"), cfg);
        if (!auth.ok) return authErrorResponse(url.origin, auth, CORS);
      }
      // Signed in: hand over to the main worker's /mcp handler. The token is
      // not passed on, and usage is counted under the "microsoft" client.
      const headers = new Headers(request.headers);
      headers.delete("authorization");
      headers.set("user-agent", "microsoft-copilot " + (request.headers.get("user-agent") ?? ""));
      const inner = new URL(url.toString());
      inner.pathname = "/mcp";
      return main.fetch(new Request(inner.toString(), { method: request.method, headers, body: request.method === "POST" ? await request.arrayBuffer() : undefined }), env, ctx);
    }

    return main.fetch(request, env, ctx);
  },
};
