/**
 * Durable Object that owns one access key's prepaid credit. There is exactly one instance per key
 * (idFromName(keyHash)) and every change runs one at a time, so:
 *   - two calls on the same key can't both spend the same cents,
 *   - a top-up and a call that arrive together can't overwrite each other,
 *   - a PayPal order is added at most once, even if the return page loads twice at the same moment.
 *
 * Balances used to live in KV (credit:<keyHash>). The first time a key is touched here, its KV
 * balance is copied in once; after that KV is never read for that key again.
 *
 * It speaks plain JSON over fetch so it needs no runtime-only imports (and runs under unit tests).
 */
import type { Env } from "../env";

export interface CreditAccount {
  balanceMicros: number;
  hint: string;
  createdAt: number;
  updatedAt: number;
  toppedUpMicros: number;
}

export type LedgerOp =
  | { op: "get"; keyHash: string }
  | { op: "reserve"; keyHash: string; micros: number }
  | { op: "refund"; keyHash: string; micros: number }
  | { op: "topup"; keyHash: string; orderId: string; micros: number; hint: string };

export type ReserveResult = { status: "ok" | "insufficient" | "unknown"; balanceMicros: number };
export type TopupResult = { added: boolean; balanceMicros: number };

/** Minimal slice of DurableObjectStorage this class uses. */
export interface LedgerStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put<T = unknown>(key: string, value: T): Promise<void>;
}

export class CreditLedger {
  private queue: Promise<unknown> = Promise.resolve();
  private storage: LedgerStorage;

  constructor(state: { storage: LedgerStorage }, private env: Env) {
    this.storage = state.storage;
  }

  async fetch(request: Request): Promise<Response> {
    let op: LedgerOp;
    try {
      op = (await request.json()) as LedgerOp;
    } catch {
      return Response.json({ error: "bad_request" }, { status: 400 });
    }
    return Response.json(await this.run(op));
  }

  /** Runs ops strictly one after another, even across awaits on outside I/O (the KV migration read). */
  run(op: LedgerOp): Promise<unknown> {
    const next = this.queue.then(() => this.apply(op));
    this.queue = next.catch(() => {});
    return next;
  }

  private async load(keyHash: string): Promise<CreditAccount | null> {
    const acct = await this.storage.get<CreditAccount>("acct");
    if (acct) return acct;
    if (await this.storage.get<boolean>("migrated")) return null;
    const legacy = (await this.env.LEDGER.get(`credit:${keyHash}`, "json")) as CreditAccount | null;
    if (legacy) await this.storage.put("acct", legacy);
    await this.storage.put("migrated", true);
    return legacy;
  }

  private async apply(op: LedgerOp): Promise<unknown> {
    const acct = await this.load(op.keyHash);
    const now = Date.now();
    switch (op.op) {
      case "get":
        return acct;
      case "reserve": {
        if (!acct) return { status: "unknown", balanceMicros: 0 } satisfies ReserveResult;
        if (acct.balanceMicros < op.micros) return { status: "insufficient", balanceMicros: acct.balanceMicros } satisfies ReserveResult;
        const after = { ...acct, balanceMicros: acct.balanceMicros - op.micros, updatedAt: now };
        await this.storage.put("acct", after);
        return { status: "ok", balanceMicros: after.balanceMicros } satisfies ReserveResult;
      }
      case "refund": {
        if (!acct) return { balanceMicros: 0 };
        const after = { ...acct, balanceMicros: acct.balanceMicros + op.micros, updatedAt: now };
        await this.storage.put("acct", after);
        return { balanceMicros: after.balanceMicros };
      }
      case "topup": {
        if (await this.storage.get<boolean>(`order:${op.orderId}`)) {
          return { added: false, balanceMicros: acct?.balanceMicros ?? 0 } satisfies TopupResult;
        }
        const base = acct ?? { balanceMicros: 0, hint: op.hint, createdAt: now, updatedAt: now, toppedUpMicros: 0 };
        const after = { ...base, balanceMicros: base.balanceMicros + op.micros, toppedUpMicros: base.toppedUpMicros + op.micros, updatedAt: now };
        await this.storage.put("acct", after);
        await this.storage.put(`order:${op.orderId}`, true);
        return { added: true, balanceMicros: after.balanceMicros } satisfies TopupResult;
      }
    }
  }
}

/** Calls the key's ledger object. */
export async function ledgerCall<T>(env: Env, op: LedgerOp): Promise<T> {
  const ns = env.CREDITS;
  const stub = ns.get(ns.idFromName(op.keyHash));
  const res = await stub.fetch("https://credit-ledger/op", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(op) });
  if (!res.ok) throw new Error(`credit ledger ${res.status}`);
  return (await res.json()) as T;
}

/**
 * In-process stand-in for the CREDITS namespace (local stdio mode and tests): one CreditLedger per
 * name with its own in-memory storage, called through fetch like a real stub.
 */
export function memoryCreditsNamespace(getEnv: () => Env): DurableObjectNamespace {
  const objects = new Map<string, CreditLedger>();
  return {
    idFromName: (name: string) => name,
    get(id: string) {
      let o = objects.get(id);
      if (!o) {
        const store = new Map<string, unknown>();
        const storage: LedgerStorage = {
          get: async <T>(k: string) => (store.has(k) ? (structuredClone(store.get(k)) as T) : undefined),
          put: async <T>(k: string, v: T) => void store.set(k, structuredClone(v)),
        };
        o = new CreditLedger({ storage }, getEnv());
        objects.set(id, o);
      }
      const obj = o;
      return { fetch: (url: string, init?: RequestInit) => obj.fetch(new Request(url, init)) };
    },
  } as unknown as DurableObjectNamespace;
}
