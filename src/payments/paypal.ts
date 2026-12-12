/**
 * PayPal Orders v2 client for prepaid credit top-ups (PayPal balance or a debit/credit card).
 *
 * Money only comes in: this module creates orders and captures them. It never calls refunds,
 * payouts, or any other endpoint that sends money out of the merchant account.
 */
import type { Env } from "../env";

export type TopupMethod = "paypal" | "card";

export interface PayPalOrder {
  id: string;
  approveUrl: string;
}

export interface CaptureResult {
  /** completed: money taken; pending: PayPal is still checking it; not_approved: buyer hasn't approved; declined; error. */
  status: "completed" | "pending" | "not_approved" | "declined" | "error";
  captureId?: string;
  currency?: string;
  value?: string;
  /** True when PayPal said the order was captured by an earlier request. */
  alreadyCaptured?: boolean;
  issue?: string;
}

export class PayPalError extends Error {
  constructor(
    message: string,
    readonly issue: string,
  ) {
    super(message);
  }
}

export function paypalEnabled(env: Env): boolean {
  return Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET);
}

export function paypalApiBase(env: Env): string {
  return env.PAYPAL_ENV === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
}

let cachedToken: { key: string; token: string; expiresAt: number } | undefined;

/** Test hook. */
export function _resetPayPalToken() {
  cachedToken = undefined;
}

async function accessToken(env: Env, fetchImpl: typeof fetch): Promise<string> {
  const key = `${paypalApiBase(env)}|${env.PAYPAL_CLIENT_ID}`;
  if (cachedToken && cachedToken.key === key && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.token;
  const res = await fetchImpl(`${paypalApiBase(env)}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_CLIENT_SECRET}`)}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: "grant_type=client_credentials",
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) throw new PayPalError("PayPal sign-in failed", `auth_${res.status}`);
  cachedToken = { key, token: data.access_token, expiresAt: Date.now() + Math.max(60, Number(data.expires_in ?? 300)) * 1000 };
  return data.access_token;
}

async function call(env: Env, fetchImpl: typeof fetch, method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  const token = await accessToken(env, fetchImpl);
  const res = await fetchImpl(`${paypalApiBase(env)}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json", prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

const firstIssue = (data: any): string => String(data?.details?.[0]?.issue ?? data?.name ?? "unknown");

/** Creates a capture order. "card" opens PayPal's guest card form; "paypal" opens the PayPal sign-in. */
export async function createOrder(
  env: Env,
  fetchImpl: typeof fetch,
  o: { value: string; method: TopupMethod; reference: string; returnUrl: string; cancelUrl: string },
): Promise<PayPalOrder> {
  const { status, data } = await call(env, fetchImpl, "POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [
      {
        reference_id: o.reference,
        description: "Counterparty MCP prepaid credit",
        amount: { currency_code: "USD", value: o.value },
      },
    ],
    application_context: {
      brand_name: "Counterparty MCP",
      shipping_preference: "NO_SHIPPING",
      user_action: "PAY_NOW",
      landing_page: o.method === "card" ? "BILLING" : "LOGIN",
      return_url: o.returnUrl,
      cancel_url: o.cancelUrl,
    },
  });
  const approveUrl = (data?.links ?? []).find((l: any) => l?.rel === "approve" || l?.rel === "payer-action")?.href;
  if ((status !== 200 && status !== 201) || typeof data?.id !== "string" || typeof approveUrl !== "string") {
    throw new PayPalError("PayPal could not start the checkout", firstIssue(data));
  }
  return { id: data.id, approveUrl };
}

function readCapture(data: any): CaptureResult {
  const cap = data?.purchase_units?.[0]?.payments?.captures?.[0];
  if (!cap) return { status: "pending" };
  const base = { captureId: String(cap.id ?? ""), currency: cap.amount?.currency_code, value: cap.amount?.value };
  if (cap.status === "COMPLETED") return { status: "completed", ...base };
  if (cap.status === "PENDING") return { status: "pending", ...base };
  return { status: "declined", issue: String(cap.status ?? "unknown"), ...base };
}

/** Captures an approved order. If an earlier request already captured it, reads the order instead. */
export async function captureOrder(env: Env, fetchImpl: typeof fetch, orderId: string): Promise<CaptureResult> {
  const path = `/v2/checkout/orders/${encodeURIComponent(orderId)}`;
  const { status, data } = await call(env, fetchImpl, "POST", `${path}/capture`, {});
  if (status === 200 || status === 201) return readCapture(data);
  const issue = firstIssue(data);
  if (issue === "ORDER_ALREADY_CAPTURED") {
    const got = await call(env, fetchImpl, "GET", path);
    if (got.status === 200) return { ...readCapture(got.data), alreadyCaptured: true };
    return { status: "error", issue: firstIssue(got.data) };
  }
  if (issue === "ORDER_NOT_APPROVED") return { status: "not_approved", issue };
  if (issue === "INSTRUMENT_DECLINED") return { status: "declined", issue };
  return { status: "error", issue };
}
