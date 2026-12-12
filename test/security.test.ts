import { describe, expect, it } from "vitest";
import worker from "../src/index";
import { cspFor, secureResponse } from "../src/security";
import { landingHtml } from "../src/discovery";
import { makeEnv } from "./helpers";

const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

describe("browser protections", () => {
  it("allows only the page's own inline scripts, by hash", async () => {
    const html = landingHtml("https://example.test", "eip155:8453", [], { credits: true });
    const csp = await cspFor(html);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toMatch(/script-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("connect-src 'self'");
  });

  it("blocks all scripts on a page that has none", async () => {
    expect(await cspFor("<p>hi</p>")).toContain("script-src 'none'");
  });

  it("adds the headers to HTML and to JSON", async () => {
    const page = await secureResponse(new Response("<script>1</script>", { headers: { "content-type": "text/html; charset=utf-8" } }));
    expect(page.headers.get("content-security-policy")).toContain("'sha256-");
    expect(page.headers.get("x-frame-options")).toBe("DENY");
    expect(page.headers.get("x-content-type-options")).toBe("nosniff");
    expect(page.headers.get("strict-transport-security")).toContain("max-age=");
    expect(await page.text()).toBe("<script>1</script>");
    const api = await secureResponse(new Response("{}", { headers: { "content-type": "application/json" } }));
    expect(api.headers.get("content-security-policy")).toBeNull();
    expect(api.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("keeps a stricter referrer policy that a route already set", async () => {
    const res = await secureResponse(new Response("x", { headers: { "content-type": "text/html", "referrer-policy": "no-referrer" } }));
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });

  it("protects every response from the worker, redirects included", async () => {
    const env = makeEnv();
    const home = await worker.fetch(new Request("https://example.test/", { headers: { accept: "text/html" } }), env, ctx);
    expect(home.headers.get("content-security-policy")).toContain("default-src 'none'");
    const redirect = await worker.fetch(new Request("https://example.test/"), env, ctx);
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get("x-content-type-options")).toBe("nosniff");
    const health = await worker.fetch(new Request("https://example.test/health"), env, ctx);
    expect(health.headers.get("strict-transport-security")).toContain("max-age=");
  });

  it("refuses an oversized top-up request", async () => {
    const res = await worker.fetch(
      new Request("https://example.test/v1/topup", { method: "POST", headers: { "content-type": "application/json", "content-length": "99999" }, body: "{}" }),
      makeEnv(),
      ctx,
    );
    expect(res.status).toBe(413);
  });
});
