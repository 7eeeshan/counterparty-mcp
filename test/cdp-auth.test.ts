import { describe, expect, it } from "vitest";
import { decodeProtectedHeader, exportJWK, exportPKCS8, generateKeyPair, importJWK, jwtVerify } from "jose";
import { cdpJwt } from "../src/payments/cdp-auth";
import { FacilitatorClient, facilitatorFromEnv } from "../src/payments/x402";
import { makeEnv, makePayment } from "./helpers";

const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function ed25519Secret() {
  const { privateKey, publicKey } = await generateKeyPair("EdDSA", { crv: "Ed25519", extractable: true });
  const jwk = await exportJWK(privateKey);
  const raw = new Uint8Array([...fromB64url(jwk.d!), ...fromB64url(jwk.x!)]);
  return { secret: btoa(String.fromCharCode(...raw)), publicKey };
}

const URL_SETTLE = "https://api.cdp.coinbase.com/platform/v2/x402/settle";

describe("CDP facilitator JWT", () => {
  it("signs an Ed25519 JWT with the claims CDP expects", async () => {
    const { secret, publicKey } = await ed25519Secret();
    const jwt = await cdpJwt("key-id-123", secret, "POST", URL_SETTLE);
    const h = decodeProtectedHeader(jwt);
    expect(h).toMatchObject({ alg: "EdDSA", kid: "key-id-123", typ: "JWT" });
    expect(String(h.nonce)).toMatch(/^[0-9a-f]{32}$/);
    const { payload } = await jwtVerify(jwt, publicKey);
    expect(payload).toMatchObject({ sub: "key-id-123", iss: "cdp", uris: ["POST api.cdp.coinbase.com/platform/v2/x402/settle"] });
    expect(payload.exp! - payload.iat!).toBe(120);
  });

  it("signs an ES256 JWT from a PKCS#8 PEM key", async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
    const pem = await exportPKCS8(privateKey);
    const jwt = await cdpJwt("ec-key", pem, "POST", URL_SETTLE);
    expect(decodeProtectedHeader(jwt).alg).toBe("ES256");
    await expect(jwtVerify(jwt, publicKey)).resolves.toBeTruthy();
  });

  it("rejects malformed secrets", async () => {
    await expect(cdpJwt("k", "bm90LWEta2V5", "POST", URL_SETTLE)).rejects.toThrow(/Invalid CDP key/);
  });

  it("facilitator client sends a fresh path-scoped JWT on each call", async () => {
    const { secret, publicKey } = await ed25519Secret();
    const seen: { url: string; auth: string }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, auth: (init.headers as Record<string, string>).authorization! });
      return Response.json({ isValid: true });
    }) as unknown as typeof fetch;
    const env = makeEnv({ X402_FACILITATOR_URL: "https://api.cdp.coinbase.com/platform/v2/x402", CDP_API_KEY_ID: "kid", CDP_API_KEY_SECRET: secret });
    const fc = facilitatorFromEnv(env) as any;
    const client = new FacilitatorClient(env.X402_FACILITATOR_URL, fc.auth, fetchImpl);
    const p = makePayment("20000");
    await client.verify(p, p.accepted);
    await client.settle(p, p.accepted);
    expect(seen.map((s) => s.url)).toEqual([
      "https://api.cdp.coinbase.com/platform/v2/x402/verify",
      "https://api.cdp.coinbase.com/platform/v2/x402/settle",
    ]);
    const v = await jwtVerify(seen[0]!.auth.replace("Bearer ", ""), publicKey);
    expect(v.payload.uris).toEqual(["POST api.cdp.coinbase.com/platform/v2/x402/verify"]);
  });
});
