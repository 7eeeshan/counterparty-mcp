import { beforeEach, describe, expect, it } from "vitest";
import { handleMcp } from "../src/index";
import { _resetSdnCache } from "../src/data/ofac";
import { _resetTickerCache } from "../src/data/sec";
import { _resetPayPalToken } from "../src/payments/paypal";
import { completeTopup, getAccount, handleTopup, hashKey, newApiKey } from "../src/payments/credits";
import { makeEnv, mockFetch } from "./helpers";
import type { Env } from "../src/env";

const PP = { PAYPAL_CLIENT_ID: "test-client", PAYPAL_CLIENT_SECRET: "test-secret", PAYPAL_ENV: "sandbox" };
const BASE = "https://cp.test";
const ORDER = "5O190127TN364715T";

/** Fake PayPal whose capture always answers COMPLETED, as two near-simultaneous captures can both appear to. */
function fakePayPal() {
  let value = "10.00";
  let captures = 0;
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/v1/oauth2/token")) return Response.json({ access_token: "tok", expires_in: 3600 });
    if (url.endsWith("/v2/checkout/orders") && init?.method === "POST") {
      value = JSON.parse(String(init.body)).purchase_units[0].amount.value;
      return Response.json({ id: ORDER, status: "CREATED", links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/checkoutnow?token=x" }] }, { status: 201 });
    }
    if (url.endsWith("/capture")) {
      captures++;
      await new Promise((r) => setTimeout(r, 5));
      return Response.json(
        { id: ORDER, status: "COMPLETED", purchase_units: [{ payments: { captures: [{ id: "CAP1", status: "COMPLETED", amount: { currency_code: "USD", value } }] } }] },
        { status: 201 },
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { impl, captures: () => captures };
}

const topupReq = (body: unknown) => new Request(`${BASE}/v1/topup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function kvFundedKey(env: Env, usd: number) {
  const key = newApiKey();
  const now = Date.now();
  await env.LEDGER.put(`credit:${await hashKey(key)}`, JSON.stringify({ balanceMicros: Math.round(usd * 1e6), hint: key.slice(-4), createdAt: now, updatedAt: now, toppedUpMicros: Math.round(usd * 1e6) }));
  return key;
}

let id = 0;
async function call(env: Env, key: string, name: string, args: any) {
  const req = new Request(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
  });
  const body: any = await (await handleMcp(req, env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: key } as any)).json();
  return body.result;
}

const balance = async (env: Env, key: string) => (await getAccount(env, await hashKey(key)))!.balanceMicros;

beforeEach(() => {
  _resetSdnCache();
  _resetTickerCache();
  _resetPayPalToken();
});

describe("credit ledger under simultaneous requests", () => {
  it("credits a payment once when the return page loads twice at the same moment", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    const d: any = await (await handleTopup(topupReq({ amount_usd: 10, method: "card" }), env, BASE, pp.impl, {})).json();
    const [a, b] = await Promise.all([completeTopup(env, d.order_id, pp.impl), completeTopup(env, d.order_id, pp.impl)]);
    expect(pp.captures()).toBe(2); // both requests got past the KV status check
    expect([a, b].map((o: any) => o.addedUsd).sort()).toEqual([0, 10]);
    expect(await balance(env, d.key)).toBe(10e6);
  });

  it("simultaneous calls can't spend more than the balance", async () => {
    const env = makeEnv(PP);
    const key = await kvFundedKey(env, 0.05);
    const results = await Promise.all(Array.from({ length: 5 }, () => call(env, key, "screen_sanctions", { name: "Rosneft Oil" })));
    const ok = results.filter((r) => !r.isError).length;
    expect(ok).toBe(2);
    expect(results.filter((r) => r.isError && JSON.parse(r.content[0].text).error === "insufficient_credit")).toHaveLength(3);
    expect(await balance(env, key)).toBe(10_000);
  });

  it("a top-up that lands during a call is kept", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    const d: any = await (await handleTopup(topupReq({ amount_usd: 10, method: "card" }), env, BASE, pp.impl, {})).json();
    // Give the key $1 first via an earlier order-less KV balance, then race a call against the top-up.
    const now = Date.now();
    await env.LEDGER.put(`credit:${await hashKey(d.key)}`, JSON.stringify({ balanceMicros: 1e6, hint: d.key_hint, createdAt: now, updatedAt: now, toppedUpMicros: 1e6 }));
    const [r] = await Promise.all([call(env, d.key, "screen_sanctions", { name: "Rosneft Oil" }), completeTopup(env, d.order_id, pp.impl)]);
    expect(r.isError).toBeFalsy();
    expect(await balance(env, d.key)).toBe(1e6 - 20_000 + 10e6);
  });

  it("copies an old KV balance in once, then ignores KV for that key", async () => {
    const env = makeEnv(PP);
    const key = await kvFundedKey(env, 1);
    expect(await balance(env, key)).toBe(1e6);
    await env.LEDGER.put(`credit:${await hashKey(key)}`, JSON.stringify({ balanceMicros: 99e6, hint: "x", createdAt: 0, updatedAt: 0, toppedUpMicros: 0 }));
    expect(await balance(env, key)).toBe(1e6);
  });
});
