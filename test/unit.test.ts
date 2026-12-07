import { describe, expect, it } from "vitest";
import { nameScore, normalizeName } from "../src/data/match";
import { buildIndex, parseCsv } from "../src/data/ofac";
import { llmsTxt, pricingJson } from "../src/discovery";
import { toAtomic } from "../src/pricing";
import { stableStringify } from "../src/payments/paywall";

describe("matching", () => {
  it("normalizes suffixes and punctuation", () => {
    expect(normalizeName("Rosneft Oil Company, PJSC")).toBe("ROSNEFT OIL");
  });
  it("is order-insensitive for person names", () => {
    expect(nameScore("John Q Doe", "DOE, John Q.")).toBeGreaterThan(0.95);
  });
  it("keeps unrelated names below threshold", () => {
    expect(nameScore("Apple", "AEROCARIBBEAN AIRLINES")).toBeLessThan(0.88);
  });
});

describe("ofac parsing", () => {
  it("handles quotes, embedded commas, and -0- nulls", () => {
    const rows = parseCsv('1,"A, B",-0- \n2,"He said ""hi""",x\n');
    expect(rows[0]![1]).toBe("A, B");
    expect(rows[1]![1]).toBe('He said "hi"');
  });
  it("joins aliases and splits programs", () => {
    const idx = buildIndex('7140,"ROSNEFT",-0- ,"UKRAINE-EO13662] [RUSSIA-EO14024",-0-,-0-,-0-,-0-,-0-,-0-,-0-,-0- \n', '7140,1,"aka","OAO ROSNEFT",-0- \n');
    expect(idx[0]).toMatchObject({ type: "", programs: ["UKRAINE-EO13662", "RUSSIA-EO14024"], aliases: ["OAO ROSNEFT"] });
  });
});

describe("pricing + discovery", () => {
  it("converts USD to USDC atomic units without float drift", () => {
    expect(toAtomic(0.15)).toBe("150000");
    expect(toAtomic(0.03)).toBe("30000");
  });
  it("stable stringify ignores key order", () => {
    expect(stableStringify({ b: 1, a: [1, { d: 2, c: 3 }] })).toBe(stableStringify({ a: [1, { c: 3, d: 2 }], b: 1 }));
  });
  it("llms.txt lists every tool with its price", () => {
    const t = llmsTxt("https://cp.test", "eip155:8453");
    expect(t).toContain("counterparty_brief](https://cp.test/llms-full.txt#counterparty_brief): $0.15");
    expect(t).toContain("resolve_company](https://cp.test/llms-full.txt#resolve_company): free");
    expect(pricingJson("https://cp.test", "eip155:8453").tools.screen_sanctions?.usd).toBe(0.02);
  });
});

import { _resetSdnCache, loadSdn, refreshSdnIndex, SDN_KV_KEY } from "../src/data/ofac";
import { MemoryKV, mockFetch } from "./helpers";

describe("OFAC index in KV", () => {
  it("cron refresh stores the index; requests then read KV without downloading", async () => {
    const kv = new MemoryKV() as unknown as KVNamespace;
    const m1 = mockFetch();
    _resetSdnCache();
    expect(await refreshSdnIndex(kv, m1.impl)).toBe(3);
    expect((kv as unknown as MemoryKV).store.has(SDN_KV_KEY)).toBe(true);
    _resetSdnCache();
    const m2 = mockFetch();
    const idx = await loadSdn({ kv, fetchImpl: m2.impl });
    expect(idx.entries.length).toBe(3);
    expect(m2.calls.length).toBe(0);
  });

  it("fails fast (no download) when the KV index is missing", async () => {
    const kv = new MemoryKV() as unknown as KVNamespace;
    _resetSdnCache();
    const m = mockFetch();
    await expect(loadSdn({ kv, fetchImpl: m.impl })).rejects.toThrow(/not loaded yet/);
    expect(m.calls.length).toBe(0);
  });
});

import { FacilitatorClient } from "../src/payments/x402";

describe("facilitator client", () => {
  it("calls fetch unbound (Workers throws Illegal invocation otherwise)", async () => {
    const strictFetch = function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return Promise.resolve(new Response(JSON.stringify({ isValid: true, payer: "0xabc" })));
    } as unknown as typeof fetch;
    const c = new FacilitatorClient("https://f.example", undefined, strictFetch);
    const r = await c.verify({} as any, {} as any);
    expect(r.isValid).toBe(true);
  });
});

import { errCode, flushStats, meter, _pendingStats } from "../src/metering";
import { makeEnv } from "./helpers";
describe("usage stats", () => {
  it("aggregates counts per tool/outcome/error code into a daily KV doc, without queries or payers", async () => {
    const env = makeEnv();
    _pendingStats().clear();
    meter(env, { tool: "lei_lookup", outcome: "error", usd: 0, payer: "0xabc", code: "not_found" });
    meter(env, { tool: "lei_lookup", outcome: "error", usd: 0, payer: "0xdef", code: "not_found" });
    meter(env, { tool: "screen_sanctions", outcome: "paid", usd: 0.02, payer: "0xabc", tx: "0x1" });
    const now = Date.parse("2026-12-07T10:00:00Z");
    await flushStats(env, now);
    meter(env, { tool: "screen_sanctions", outcome: "payment_required", usd: 0, payer: "x" });
    await flushStats(env, now);
    const doc = (await env.LEDGER.get("stats:2026-12-07", "json")) as { counts: Record<string, number> };
    expect(doc.counts).toEqual({
      "lei_lookup|error|not_found": 2,
      "screen_sanctions|paid": 1,
      revenue_micro_usd: 20000,
      "screen_sanctions|payment_required": 1,
    });
    expect(JSON.stringify(doc)).not.toMatch(/0xabc|0x1"/);
  });
  it("extracts error codes safely", () => {
    expect(errCode({ isError: true, content: [{ type: "text", text: '{"error":"not_found"}' }] })).toBe("not_found");
    expect(errCode({ isError: true, content: [{ type: "text", text: "boom" }] })).toBe("unknown");
    expect(errCode({ isError: false, content: [] })).toBeUndefined();
  });
});
