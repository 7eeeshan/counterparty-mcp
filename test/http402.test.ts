import { beforeEach, describe, expect, it } from "vitest";
import { handleHttpX402 } from "../src/index";
import { _resetSdnCache } from "../src/data/ofac";
import { _resetTickerCache } from "../src/data/sec";
import { fakeFacilitator, makeEnv, makePayment, mockFetch } from "./helpers";

const b64 = (o: unknown) => btoa(JSON.stringify(o));
const unb64 = (s: string) => JSON.parse(atob(s));
const req = (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) =>
  new Request(`https://x.test${path}`, { ...init, headers });

beforeEach(() => {
  _resetSdnCache();
  _resetTickerCache();
});

describe("plain-HTTP x402 route", () => {
  it("unpaid GET returns 402 with a PAYMENT-REQUIRED header naming the HTTP resource and no trial", async () => {
    const env = makeEnv({ FREE_TRIAL_CALLS_PER_DAY: "5" });
    const res = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft"), env, { clientIp: "c1" }, "screen_sanctions");
    expect(res.status).toBe(402);
    const pr = unb64(res.headers.get("payment-required")!);
    expect(pr.x402Version).toBe(2);
    expect(pr.accepts[0]).toMatchObject({ scheme: "exact", amount: "20000" });
    expect(pr.resource.url).toMatch(/\/x402\/screen_sanctions$/);
    expect(pr.extensions.bazaar.info.input).toMatchObject({ type: "http", method: "GET", queryParams: { name: "Rosneft" } });
    expect(await res.json()).toEqual(pr);
  });

  it("unknown or free tools are 404", async () => {
    const env = makeEnv();
    expect((await handleHttpX402(req("/x402/nope"), env, { clientIp: "c1" }, "nope")).status).toBe(404);
    expect((await handleHttpX402(req("/x402/resolve_company"), env, { clientIp: "c1" }, "resolve_company")).status).toBe(404);
  });

  it("paid GET verifies, runs, settles and returns JSON + PAYMENT-RESPONSE", async () => {
    const env = makeEnv();
    const { f, calls } = fakeFacilitator();
    const rc = { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: f };
    const res = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft", { "payment-signature": b64(makePayment("20000")) }), env, rc, "screen_sanctions");
    expect(res.status).toBe(200);
    expect(calls).toMatchObject({ verify: 1, settle: 1 });
    expect(unb64(res.headers.get("payment-response")!)).toMatchObject({ success: true });
    const body: any = await res.json();
    expect(body.potential_match).toBe(true);
  });

  it("accepts the v1 X-PAYMENT header and POST JSON bodies", async () => {
    const env = makeEnv();
    const { f, calls } = fakeFacilitator();
    const rc = { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: f };
    const res = await handleHttpX402(
      req("/x402/screen_sanctions", { "x-payment": b64(makePayment("20000")), "content-type": "application/json" }, { method: "POST", body: JSON.stringify({ name: "Rosneft" }) }),
      env, rc, "screen_sanctions",
    );
    expect(res.status).toBe(200);
    expect(calls.settle).toBe(1);
  });

  it("wrong amount gets a 402 challenge back and nothing is charged", async () => {
    const env = makeEnv();
    const { f, calls } = fakeFacilitator();
    const res = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft", { "payment-signature": b64(makePayment("10000")) }), env, { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: f }, "screen_sanctions");
    expect(res.status).toBe(402);
    expect(unb64(res.headers.get("payment-required")!).error).toBe("amount_mismatch");
    expect(calls.settle).toBe(0);
  });

  it("garbage payment header gets 402; bad arguments get 400 without settling", async () => {
    const env = makeEnv();
    const { f, calls } = fakeFacilitator();
    const rc = { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: f };
    expect((await handleHttpX402(req("/x402/screen_sanctions?name=x", { "payment-signature": "%%%" }), env, rc, "screen_sanctions")).status).toBe(402);
    const bad = await handleHttpX402(req("/x402/lei_lookup", { "payment-signature": b64(makePayment("10000")) }), env, rc, "lei_lookup");
    expect(bad.status).toBe(400);
    expect(calls.settle).toBe(0);
  });
});
