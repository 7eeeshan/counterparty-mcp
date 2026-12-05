import type { Env } from "./env";

export interface UsageEvent {
  tool: string;
  outcome: "free" | "trial" | "paid" | "payment_required" | "payment_invalid" | "replay_rejected" | "idempotent_replay" | "settle_failed" | "error";
  usd: number;
  payer: string;
  tx?: string;
}

/**
 * Records usage + revenue. Analytics Engine is append-only and cheap; query it with SQL
 * (see README "Revenue reporting"). Also emits a structured log line for Workers Logs.
 * Payer addresses are public on-chain identifiers; client IPs are hashed upstream before
 * they reach here (see index.ts) so no raw IPs are stored.
 */
export function meter(env: Env, e: UsageEvent) {
  try {
    env.USAGE?.writeDataPoint({
      blobs: [e.tool, e.outcome, e.payer, e.tx ?? ""],
      doubles: [e.usd, 1],
      indexes: [e.tool],
    });
  } catch {
    // metering must never break a paid call
  }
  console.log(JSON.stringify({ evt: "usage", ...e }));
}
