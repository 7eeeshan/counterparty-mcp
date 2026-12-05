/**
 * Per-request auth for the Coinbase CDP x402 facilitator (https://api.cdp.coinbase.com/platform/v2/x402).
 *
 * Mirrors generateJwt() from @coinbase/cdp-sdk/auth (as used by @coinbase/x402's createAuthHeader),
 * reimplemented on `jose` + WebCrypto so it runs on Cloudflare Workers without the full CDP SDK:
 *   header:  { alg: "EdDSA" | "ES256", kid: <apiKeyId>, typ: "JWT", nonce: <16 random bytes hex> }
 *   claims:  { sub: <apiKeyId>, iss: "cdp", uris: ["POST api.cdp.coinbase.com/platform/v2/x402/settle"], iat, nbf, exp: iat+120 }
 * Key formats: base64 Ed25519 (64 bytes: seed || public key; CDP's default) or PEM PKCS#8 EC (ES256).
 *
 * CDP_API_KEY_ID / CDP_API_KEY_SECRET are Worker SECRETS. This is an API key for calling the facilitator,
 * not a wallet key: it cannot move funds.
 */
import { SignJWT, importJWK, importPKCS8 } from "jose";

const b64ToBytes = (s: string) => Uint8Array.from(atob(s.replace(/\s+/g, "")), (c) => c.charCodeAt(0));
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

type Signer = { alg: "EdDSA" | "ES256"; key: CryptoKey | Uint8Array };
const keyCache = new Map<string, Promise<Signer>>();

async function loadKey(secret: string): Promise<Signer> {
  const trimmed = secret.trim().replace(/\\n/g, "\n");
  if (trimmed.includes("BEGIN")) {
    // CDP EC keys are often shown as "-----BEGIN EC PRIVATE KEY-----" (SEC1). jose needs PKCS#8.
    if (trimmed.includes("BEGIN EC PRIVATE KEY")) {
      throw new Error("CDP EC key is SEC1 PEM; convert to PKCS#8 (openssl pkcs8 -topk8 -nocrypt) or use an Ed25519 key");
    }
    return { alg: "ES256", key: await importPKCS8(trimmed, "ES256") };
  }
  const raw = b64ToBytes(trimmed);
  if (raw.length !== 64) throw new Error("Invalid CDP key: expected base64 Ed25519 (64 bytes) or PKCS#8 PEM EC key");
  const jwk = { kty: "OKP", crv: "Ed25519", d: b64url(raw.subarray(0, 32)), x: b64url(raw.subarray(32)) };
  return { alg: "EdDSA", key: (await importJWK(jwk, "EdDSA")) as CryptoKey };
}

export async function cdpJwt(apiKeyId: string, apiKeySecret: string, method: string, url: string, nowSec = Math.floor(Date.now() / 1000)) {
  const u = new URL(url);
  let signer = keyCache.get(apiKeySecret);
  if (!signer) {
    signer = loadKey(apiKeySecret);
    keyCache.set(apiKeySecret, signer);
    signer.catch(() => keyCache.delete(apiKeySecret));
  }
  const { alg, key } = await signer;
  const nonce = hex(crypto.getRandomValues(new Uint8Array(16)));
  return new SignJWT({ sub: apiKeyId, iss: "cdp", uris: [`${method.toUpperCase()} ${u.host}${u.pathname}`] })
    .setProtectedHeader({ alg, kid: apiKeyId, typ: "JWT", nonce })
    .setIssuedAt(nowSec)
    .setNotBefore(nowSec)
    .setExpirationTime(nowSec + 120)
    .sign(key);
}

/** Returns a header factory for FacilitatorClient. */
export function cdpAuthHeaders(apiKeyId: string, apiKeySecret: string) {
  return async (method: string, url: string): Promise<Record<string, string>> => ({
    authorization: `Bearer ${await cdpJwt(apiKeyId, apiKeySecret, method, url)}`,
    "correlation-context": "sdk_language=typescript,source=x402,source_version=counterparty-mcp",
  });
}
