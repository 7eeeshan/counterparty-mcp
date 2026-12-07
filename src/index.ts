import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Env } from "./env";
import { buildServer, type RequestCtx } from "./mcp";
import { landingHtml, llmsFullTxt, llmsTxt, pricingJson, registryServerJson } from "./discovery";
import { ICON_PNG_BASE64 } from "./icon";
import { sha256Hex } from "./payments/paywall";
import { refreshSdnIndex } from "./data/ofac";
import { flushStats } from "./metering";

const MAX_BODY_BYTES = 64 * 1024;

const json = (data: unknown, status = 200, extra: HeadersInit = {}) =>
  new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json", ...extra } });

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, mcp-protocol-version, mcp-session-id, accept",
  "access-control-expose-headers": "mcp-session-id",
};

export async function handleMcp(request: Request, env: Env, rc: RequestCtx): Promise<Response> {
  if (request.method !== "POST") {
    // Stateless server: no server-initiated SSE stream, no sessions to delete.
    return json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, 405, { allow: "POST", ...CORS });
  }
  const len = Number(request.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) return json({ jsonrpc: "2.0", error: { code: -32600, message: "Request too large" }, id: null }, 413, CORS);

  // Fresh server + transport per request: fully stateless, safe on any isolate.
  const server = buildServer(env, rc);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(request);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const base = env.PUBLIC_BASE_URL?.replace(/\/$/, "") || url.origin;
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    // Hash IPs: used only for rate limit / trial keys, never stored raw.
    const clientId = (await sha256Hex(`ip:${ip}`)).slice(0, 24);

    if (env.RL_IP) {
      const { success } = await env.RL_IP.limit({ key: clientId });
      if (!success) return json({ error: "rate_limited", retry_after_seconds: 60 }, 429, { "retry-after": "60", ...CORS });
    }

    try {
      switch (url.pathname) {
        case "/mcp":
        {
          const res = await handleMcp(request, env, { clientIp: clientId });
          ctx?.waitUntil?.(flushStats(env));
          return res;
        }
        case "/llms.txt":
          return new Response(llmsTxt(base, env.X402_NETWORK), { headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
        case "/llms-full.txt":
          return new Response(llmsFullTxt(base, env.X402_NETWORK), { headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
        case "/pricing.json":
          return json(pricingJson(base, env.X402_NETWORK), 200, CORS);
        case "/.well-known/mcp/server.json":
          return json(registryServerJson(base), 200, CORS);
        case "/health":
          return json({ ok: true, network: env.X402_NETWORK, payTo_configured: /^0x[0-9a-fA-F]{40}$/.test(env.X402_PAY_TO ?? "") });
        case "/":
          // Browsers get the landing page; agents and tools that don't ask for HTML get llms.txt.
          if ((request.headers.get("accept") ?? "").includes("text/html")) {
            return new Response(landingHtml(base, env.X402_NETWORK), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
          }
          return Response.redirect(`${base}/llms.txt`, 302);
        case "/icon.png":
          return new Response(Uint8Array.from(atob(ICON_PNG_BASE64), (c) => c.charCodeAt(0)), {
            headers: { "content-type": "image/png", "cache-control": "public, max-age=86400", ...CORS },
          });
        default:
          return json({ error: "not_found" }, 404);
      }
    } catch (e) {
      console.error(JSON.stringify({ evt: "unhandled", path: url.pathname, err: String(e) }));
      return json({ error: "internal_error" }, 500, CORS);
    }
  },

  /** Cron (wrangler.jsonc "triggers"): refresh the OFAC SDN index in KV every 6 hours. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      refreshSdnIndex(env.LEDGER)
        .then((n) => console.log(JSON.stringify({ evt: "ofac_refresh", entries: n })))
        .catch((e) => console.error(JSON.stringify({ evt: "ofac_refresh_failed", err: String(e) }))),
    );
  },
} satisfies ExportedHandler<Env>;
