/**
 * Local stdio entry point (Node), used for Glama's automated checks and local testing.
 * Runs the same MCP server as the Worker, with an in-memory KV in place of Workers KV.
 * Run: npx tsx src/stdio.ts
 */
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Env } from "./env";
import { buildServer } from "./mcp";
import { refreshSdnIndex } from "./data/ofac";
import { memoryCreditsNamespace } from "./payments/creditLedger";

class MemoryKV {
  private store = new Map<string, { value: string; expires?: number }>();
  async get(key: string, type?: "text" | "json"): Promise<unknown> {
    const e = this.store.get(key);
    if (!e || (e.expires && e.expires < Date.now())) return null;
    return type === "json" ? JSON.parse(e.value) : e.value;
  }
  async put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> {
    this.store.set(key, { value, expires: opts?.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : undefined });
  }
  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }
}

const e = process.env;
const kv = new MemoryKV() as unknown as KVNamespace;
const env: Env = {
  X402_NETWORK: e.X402_NETWORK ?? "eip155:84532",
  X402_ASSET: e.X402_ASSET ?? "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  X402_ASSET_NAME: e.X402_ASSET_NAME ?? "USDC",
  X402_ASSET_VERSION: e.X402_ASSET_VERSION ?? "2",
  X402_FACILITATOR_URL: e.X402_FACILITATOR_URL ?? "https://x402.org/facilitator",
  PUBLIC_BASE_URL: e.PUBLIC_BASE_URL ?? "https://counterparty-mcp.7eeshan.workers.dev",
  FREE_TRIAL_CALLS_PER_DAY: e.FREE_TRIAL_CALLS_PER_DAY ?? "3",
  PAYER_DAILY_SPEND_CAP_USD: e.PAYER_DAILY_SPEND_CAP_USD ?? "25",
  SEC_USER_AGENT: e.SEC_USER_AGENT ?? "CounterpartyMCP local-stdio",
  X402_PAY_TO: e.X402_PAY_TO ?? "0x0DdA4EF44779070cd1C4e3Ac630723D1f318b9D6",
  X402_FACILITATOR_AUTH: e.X402_FACILITATOR_AUTH,
  CDP_API_KEY_ID: e.CDP_API_KEY_ID,
  CDP_API_KEY_SECRET: e.CDP_API_KEY_SECRET,
  LEDGER: kv,
  CREDITS: memoryCreditsNamespace(() => env),
};

// Load the OFAC index in the background; screen_sanctions reports "not loaded yet" until it lands.
refreshSdnIndex(kv).catch((err) => console.error(`ofac refresh failed: ${String(err)}`));

const server = buildServer(env, { clientIp: "stdio" });
await server.connect(new StdioServerTransport());
