import { beforeEach, describe, expect, it } from "vitest";
import { handleHttpX402, handleMcp } from "../src/index";
import { _resetSdnCache } from "../src/data/ofac";
import { _resetTickerCache } from "../src/data/sec";
import { _resetPayPalToken } from "../src/payments/paypal";
import { completeTopup, getAccount, handleBalance, handleTopup, hashKey, newApiKey, readApiKey } from "../src/payments/credits";
import { landingHtml, llmsTxt } from "../src/discovery";
import { fakeFacilitator, makeEnv, mockFetch } from "./helpers";
import type { Env } from "../src/env";

const PP = { PAYPAL_CLIENT_ID: "test-client", PAYPAL_CLIENT_SECRET: "test-secret", PAYPAL_ENV: "sandbox" };
const BASE = "https://cp.test";

/** Fake PayPal sandbox. Records every URL so tests can prove only order/capture endpoints are used. */
function fakePayPal(o: { captureStatus?: string; captureValue?: string; alreadyCaptured?: boolean } = {}) {
  const calls: { url: string; method: string; body?: any }[] = [];
  let orderValue = "10.00";
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" && init.body.startsWith("{") ? JSON.parse(init.body) : init?.body;
    calls.push({ url, method, body });
    if (url.endsWith("/v1/oauth2/token")) return Response.json({ access_token: "tok", expires_in: 3600 });
    if (url.endsWith("/v2/checkout/orders") && method === "POST") {
      orderValue = body.purchase_units[0].amount.value;
      return Response.json(
        { id: "5O190127TN364715T", status: "CREATED", links: [{ rel: "approve", href: "https://www.sandbox.paypal.com/checkoutnow?token=5O190127TN364715T" }] },
        { status: 201 },
      );
    }
    const captured = {
      id: "5O190127TN364715T",
      status: "COMPLETED",
      purchase_units: [{ payments: { captures: [{ id: "3C679366HH908993F", status: o.captureStatus ?? "COMPLETED", amount: { currency_code: "USD", value: o.captureValue ?? orderValue } }] } }],
    };
    if (url.endsWith("/capture")) {
      if (o.alreadyCaptured) return Response.json({ name: "UNPROCESSABLE_ENTITY", details: [{ issue: "ORDER_ALREADY_CAPTURED" }] }, { status: 422 });
      return Response.json(captured, { status: 201 });
    }
    if (url.endsWith("/v2/checkout/orders/5O190127TN364715T") && method === "GET") return Response.json(captured);
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { impl, calls };
}

const topupReq = (body: unknown) => new Request(`${BASE}/v1/topup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function fundedKey(env: Env, usd = 10) {
  const key = newApiKey();
  const now = Date.now();
  await env.LEDGER.put(`credit:${await hashKey(key)}`, JSON.stringify({ balanceMicros: usd * 1e6, hint: key.slice(-4), createdAt: now, updatedAt: now, toppedUpMicros: usd * 1e6 }));
  return key;
}

let id = 0;
async function call(env: Env, rc: any, name: string, args: any) {
  const req = new Request(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } }),
  });
  const body: any = await (await handleMcp(req, env, rc)).json();
  if (body.error) throw new Error(JSON.stringify(body.error));
  return body.result;
}

beforeEach(() => {
  _resetSdnCache();
  _resetTickerCache();
  _resetPayPalToken();
});

describe("card and PayPal top-up", () => {
  it("is off until the PayPal keys are set", async () => {
    const res = await handleTopup(topupReq({ amount_usd: 10, method: "card" }), makeEnv(), BASE, fakePayPal().impl, {});
    expect(res.status).toBe(503);
    expect(((await res.json()) as any).error).toBe("topup_unavailable");
  });

  it("starts a card checkout and hands out a new key that holds nothing yet", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    const res = await handleTopup(topupReq({ amount_usd: 25, method: "card" }), env, BASE, pp.impl, {});
    expect(res.status).toBe(200);
    const d: any = await res.json();
    expect(d.approve_url).toMatch(/^https:\/\/www\.sandbox\.paypal\.com\//);
    expect(d.key).toMatch(/^cpk_[0-9a-f]{48}$/);
    expect(d.key_hint).toBe(d.key.slice(-4));
    const order = pp.calls.find((c) => c.url.endsWith("/v2/checkout/orders"))!;
    expect(order.url.startsWith("https://api-m.sandbox.paypal.com")).toBe(true);
    expect(order.body.intent).toBe("CAPTURE");
    expect(order.body.purchase_units[0].amount).toEqual({ currency_code: "USD", value: "25.00" });
    expect(order.body.application_context.landing_page).toBe("BILLING");
    expect(order.body.application_context.return_url).toBe(`${BASE}/v1/paypal/return`);
    expect(await getAccount(env, await hashKey(d.key))).toBeNull();
  });

  it("PayPal checkout opens the PayPal sign-in, and an existing key gets no new key", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    const key = await fundedKey(env, 5);
    const d: any = await (await handleTopup(topupReq({ amount_usd: 5, method: "paypal", key }), env, BASE, pp.impl, {})).json();
    expect(d.key).toBeUndefined();
    expect(d.key_hint).toBe(key.slice(-4));
    expect(pp.calls.find((c) => c.url.endsWith("/v2/checkout/orders"))!.body.application_context.landing_page).toBe("LOGIN");
  });

  it("rejects amounts outside the list and unknown methods", async () => {
    const env = makeEnv(PP);
    for (const body of [{ amount_usd: 3, method: "card" }, { amount_usd: 7.5, method: "card" }, { amount_usd: 10, method: "bank" }]) {
      expect((await handleTopup(topupReq(body), env, BASE, fakePayPal().impl, {})).status).toBe(400);
    }
  });

  it("adds the captured amount once, even if the return page is opened twice", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    const d: any = await (await handleTopup(topupReq({ amount_usd: 10, method: "card" }), env, BASE, pp.impl, {})).json();
    const first = await completeTopup(env, d.order_id, pp.impl);
    expect(first).toMatchObject({ kind: "credited", addedUsd: 10, balanceUsd: 10 });
    const second = await completeTopup(env, d.order_id, pp.impl);
    expect(second).toMatchObject({ kind: "credited", addedUsd: 0, balanceUsd: 10 });
    expect((await getAccount(env, await hashKey(d.key)))!.balanceMicros).toBe(10e6);
    expect(pp.calls.filter((c) => c.url.endsWith("/capture"))).toHaveLength(1);
  });

  it("credits an order another request already captured by reading it back", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal({ alreadyCaptured: true });
    const d: any = await (await handleTopup(topupReq({ amount_usd: 10, method: "card" }), env, BASE, pp.impl, {})).json();
    expect(await completeTopup(env, d.order_id, pp.impl)).toMatchObject({ kind: "credited", addedUsd: 10 });
  });

  it("adds nothing when the captured amount differs from the order", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal({ captureValue: "1.00" });
    const d: any = await (await handleTopup(topupReq({ amount_usd: 10, method: "card" }), env, BASE, pp.impl, {})).json();
    expect((await completeTopup(env, d.order_id, pp.impl)).kind).toBe("mismatch");
    expect(await getAccount(env, await hashKey(d.key))).toBeNull();
    expect((await completeTopup(env, d.order_id, pp.impl)).kind).toBe("mismatch");
  });

  it("adds nothing while PayPal is still checking, or when it declines", async () => {
    for (const [status, kind] of [["PENDING", "pending"], ["DECLINED", "declined"]]) {
      const env = makeEnv(PP);
      const pp = fakePayPal({ captureStatus: status });
      const d: any = await (await handleTopup(topupReq({ amount_usd: 10, method: "paypal" }), env, BASE, pp.impl, {})).json();
      expect((await completeTopup(env, d.order_id, pp.impl)).kind).toBe(kind);
      expect(await getAccount(env, await hashKey(d.key))).toBeNull();
    }
  });

  it("ignores return links for orders this server didn't create", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    expect((await completeTopup(env, "9XX99999XX9999999", pp.impl)).kind).toBe("not_found");
    expect((await completeTopup(env, "../../v1/payouts", pp.impl)).kind).toBe("not_found");
    expect(pp.calls).toHaveLength(0);
  });

  it("money only comes in: the only PayPal calls are sign-in, create order, capture and read order", async () => {
    const env = makeEnv(PP);
    const pp = fakePayPal();
    const d: any = await (await handleTopup(topupReq({ amount_usd: 50, method: "card" }), env, BASE, pp.impl, {})).json();
    await completeTopup(env, d.order_id, pp.impl);
    for (const c of pp.calls) {
      expect(c.url).toMatch(/^https:\/\/api-m\.sandbox\.paypal\.com\/(v1\/oauth2\/token|v2\/checkout\/orders(\/[A-Z0-9]+(\/capture)?)?)$/);
      expect(c.url).not.toMatch(/refund|payout|transfer/i);
    }
  });
});

describe("paying for calls with credit", () => {
  it("a funded key pays without x402 and the price comes off the balance", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 1);
    const { f, calls } = fakeFacilitator();
    const r = await call(env, { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: f, apiKey: key }, "screen_sanctions", { name: "Rosneft Oil" });
    expect(r.isError).toBeFalsy();
    expect(r._meta["credit/charged-usd"]).toBe(0.02);
    expect(r._meta["credit/balance-usd"]).toBe(0.98);
    expect(calls.verify + calls.settle).toBe(0);
    expect((await getAccount(env, await hashKey(key)))!.balanceMicros).toBe(980_000);
  });

  it("premium tools work on credit too", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 1);
    const r = await call(env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: key }, "counterparty_brief", { query: "SHKY" });
    expect(r.isError).toBeFalsy();
    expect((await getAccount(env, await hashKey(key)))!.balanceMicros).toBe(850_000);
  });

  it("a failed call takes nothing", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 1);
    const r = await call(env, { clientIp: "c1", fetchImpl: mockFetch({ "submissions/": () => new Response("down", { status: 503 }) }).impl, apiKey: key }, "sec_filings", { cik: "1111111" });
    expect(r.isError).toBe(true);
    expect((await getAccount(env, await hashKey(key)))!.balanceMicros).toBe(1e6);
  });

  it("an empty key is told how much is left and is not charged", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 0);
    const r = await call(env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: key }, "screen_sanctions", { name: "Rosneft" });
    expect(r.isError).toBe(true);
    const e = JSON.parse(r.content[0].text);
    expect(e.error).toBe("insufficient_credit");
    expect(e.message).toContain("/#buy");
  });

  it("an unknown key gets a clear error, not a free call", async () => {
    const env = makeEnv(PP);
    const r = await call(env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: newApiKey() }, "screen_sanctions", { name: "Rosneft" });
    expect(JSON.parse(r.content[0].text).error).toBe("unknown_api_key");
  });

  it("free tools never touch the credit", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 1);
    const r = await call(env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: key }, "resolve_company", { query: "AAPL" });
    expect(r.isError).toBeFalsy();
    expect((await getAccount(env, await hashKey(key)))!.balanceMicros).toBe(1e6);
  });

  it("the plain-HTTP route accepts a key instead of an x402 signature", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 1);
    const req = new Request(`${BASE}/x402/screen_sanctions?name=Rosneft%20Oil`);
    const res = await handleHttpX402(req, env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: key }, "screen_sanctions");
    expect(res.status).toBe(200);
    expect(res.headers.get("credit-balance-usd")).toBe("0.98");
    const empty = await fundedKey(env, 0);
    const res2 = await handleHttpX402(new Request(`${BASE}/x402/screen_sanctions?name=Rosneft`), env, { clientIp: "c1", fetchImpl: mockFetch().impl, apiKey: empty }, "screen_sanctions");
    expect(res2.status).toBe(402);
    expect(((await res2.json()) as any).error).toBe("insufficient_credit");
  });

  it("reads keys only from cpk_ bearer tokens or x-api-key", () => {
    const k = newApiKey();
    expect(readApiKey(new Request(BASE, { headers: { authorization: `Bearer ${k}` } }))).toBe(k);
    expect(readApiKey(new Request(BASE, { headers: { "x-api-key": k } }))).toBe(k);
    expect(readApiKey(new Request(BASE, { headers: { authorization: "Bearer some-oauth-token" } }))).toBeUndefined();
    expect(readApiKey(new Request(BASE))).toBeUndefined();
  });

  it("shows the balance for a key", async () => {
    const env = makeEnv(PP);
    const key = await fundedKey(env, 5);
    const res = await handleBalance(new Request(`${BASE}/v1/balance`, { headers: { authorization: `Bearer ${key}` } }), env, {});
    expect(await res.json()).toMatchObject({ key_hint: key.slice(-4), balance_usd: 5 });
    expect((await handleBalance(new Request(`${BASE}/v1/balance`), env, {})).status).toBe(401);
  });
});

describe("pages", () => {
  it("shows the card and PayPal buy box only when top-ups are on", () => {
    const on = landingHtml(BASE, "eip155:8453", [], { credits: true });
    expect(on).toContain('id="buy"');
    expect(on).toContain("Pay with card");
    expect(on).toContain("Pay with PayPal");
    const off = landingHtml(BASE, "eip155:8453");
    expect(off).not.toContain('id="buy"');
    expect(llmsTxt(BASE, "eip155:8453", [], { credits: true })).toContain("/v1/balance");
    expect(llmsTxt(BASE, "eip155:8453")).not.toContain("/v1/balance");
  });
});
