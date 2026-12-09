import { describe, expect, it } from "vitest";
import { handleHttpX402 } from "../src/index";
import { acceptedRequirements, EXTRA_USDC } from "../src/payments/x402";
import { fakeFacilitator, makeEnv, makePayment, mockFetch } from "./helpers";

const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const mainnet = (extra?: string) =>
  makeEnv({ X402_NETWORK: "eip155:8453", X402_ASSET: BASE_USDC, X402_ASSET_NAME: "USD Coin", X402_ASSET_VERSION: "2", ...(extra !== undefined ? { X402_EXTRA_NETWORKS: extra } : {}) } as any);
const on = (network: string, asset: string, amount = "20000") => {
  const p = makePayment(amount, { nonce: "0x" + network.length.toString(16).padStart(2, "0").repeat(32) });
  p.accepted = { ...p.accepted, network, asset, extra: { name: "USD Coin", version: "2" } };
  return p;
};
const b64 = (o: unknown) => btoa(JSON.stringify(o));
const unb64 = (s: string) => JSON.parse(atob(s));
const req = (path: string, headers: Record<string, string> = {}) => new Request(`https://x.test${path}`, { headers });

describe("extra payment networks", () => {
  it("off by default: only Base is offered", () => {
    expect(acceptedRequirements(mainnet(), "screen_sanctions").map((r) => r.network)).toEqual(["eip155:8453"]);
  });

  it("when enabled, the 402 challenge offers Base, Polygon and Arbitrum USDC to the same wallet", async () => {
    const env = mainnet("eip155:137, eip155:42161, eip155:999");
    const res = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft"), env, { clientIp: "c1" }, "screen_sanctions");
    const pr = unb64(res.headers.get("payment-required")!);
    expect(pr.accepts.map((a: any) => a.network)).toEqual(["eip155:8453", "eip155:137", "eip155:42161"]);
    expect(pr.accepts[1]).toMatchObject({ asset: EXTRA_USDC["eip155:137"]!.asset, amount: "20000", payTo: env.X402_PAY_TO, extra: { name: "USD Coin", version: "2" } });
    expect(new Set(pr.accepts.map((a: any) => a.payTo)).size).toBe(1);
  });


  it("a Polygon payment is verified and settled against the Polygon requirements", async () => {
    const env = mainnet("eip155:137");
    const { f, calls } = fakeFacilitator();
    let seen: any;
    const spy = { ...f, verify: async (p: any, r: any) => ((seen = r), f.verify(p, r)) };
    const pay = on("eip155:137", EXTRA_USDC["eip155:137"]!.asset);
    const res = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft", { "payment-signature": b64(pay) }), env, { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: spy as any }, "screen_sanctions");
    expect(res.status).toBe(200);
    expect(seen).toMatchObject({ network: "eip155:137", asset: EXTRA_USDC["eip155:137"]!.asset });
    expect(calls.settle).toBe(1);
  });

  it("rejects a Polygon payment that names the Base token, and any network that is not enabled", async () => {
    const env = mainnet("eip155:137");
    const { f, calls } = fakeFacilitator();
    const rc = { clientIp: "c1", fetchImpl: mockFetch().impl, facilitator: f };
    const wrongAsset = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft", { "payment-signature": b64(on("eip155:137", BASE_USDC)) }), env, rc, "screen_sanctions");
    expect(unb64(wrongAsset.headers.get("payment-required")!).error).toBe("asset_mismatch");
    const arb = await handleHttpX402(req("/x402/screen_sanctions?name=Rosneft", { "payment-signature": b64(on("eip155:42161", EXTRA_USDC["eip155:42161"]!.asset)) }), env, rc, "screen_sanctions");
    expect(unb64(arb.headers.get("payment-required")!).error).toBe("network_mismatch");
    expect(calls.verify).toBe(0);
  });

});
