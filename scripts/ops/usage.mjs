// Usage agent: reads the daily usage aggregates the Worker writes to KV (stats:YYYY-MM-DD) for the
// last 7 days and summarises the funnel: calls, payment challenges, paid calls, misses by error code.
// Needs CLOUDFLARE_API_TOKEN (KV read) and CLOUDFLARE_ACCOUNT_ID. Aggregates hold counts only.
import fs from "node:fs";
const NS = process.env.KV_NAMESPACE_ID ?? "4dc4c99701714431a0f2f66ad38d86c8";
const { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCOUNT } = process.env;
const DAYS = Number(process.env.DAYS ?? 7);
const write = (md) => {
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
  fs.writeFileSync(process.env.OUT ?? "usage.md", md + "\n");
  console.log(md);
};
if (!TOKEN || !ACCOUNT) {
  write("### Usage: not available (Cloudflare secrets missing)");
  process.exit(0);
}
const totals = {};
const perDay = [];
for (let i = DAYS - 1; i >= 0; i--) {
  const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/storage/kv/namespaces/${NS}/values/stats:${day}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  const counts = r.ok ? ((await r.json().catch(() => ({}))).counts ?? {}) : {};
  let calls = 0;
  for (const [k, n] of Object.entries(counts)) {
    totals[k] = (totals[k] ?? 0) + n;
    if (k.includes("|")) calls += n; // the other keys are money totals, not calls
  }
  perDay.push({ day, calls, paid: Object.entries(counts).filter(([k]) => k.endsWith("|paid")).reduce((a, [, n]) => a + n, 0) });
}
const sum = (re) => Object.entries(totals).filter(([k]) => re.test(k)).reduce((a, [, n]) => a + n, 0);
const tools = [...new Set(Object.keys(totals).filter((k) => k.includes("|")).map((k) => k.split("|")[0]))].sort();
const row = (t) => {
  const g = (o) => totals[`${t}|${o}`] ?? 0;
  const errs = Object.entries(totals).filter(([k]) => k.startsWith(`${t}|error`));
  const asked = g("payment_required") + g("payment_required|http");
  const bad = Object.entries(totals).filter(([k]) => k.startsWith(`${t}|payment_invalid`));
  const badN = bad.reduce((a, [, n]) => a + n, 0);
  const tried = badN + g("settle_failed") + g("replay_rejected") + g("paid");
  return `| ${t} | ${g("free") + g("trial")} | ${asked}${g("payment_required|http") ? ` (${g("payment_required|http")} via web)` : ""} | ${tried} | ${g("paid")} | ${bad.map(([k, n]) => `rejected payment${k.split("|")[2] ? ` (${k.split("|")[2]})` : ""} ×${n}, `).join("")}${g("settle_failed") ? `settle failed ×${g("settle_failed")}, ` : ""}${errs.map(([k, n]) => `${k.split("|")[2] ?? "error"} ×${n}`).join(", ") || "0"} |`;
};
const md = [
  `### Usage (last ${DAYS} days): ${sum(/\|/)} tool calls, ${sum(/\|payment_required(\|http)?$/)} payment challenges, ${sum(/\|(payment_invalid(\|.*)?|settle_failed|replay_rejected|paid)$/)} payment attempts, ${sum(/\|paid$/)} paid, $${((totals.revenue_micro_usd ?? 0) / 1e6).toFixed(2)} settled`,
  "",
  `Card/PayPal: $${((totals.topup_micro_usd ?? 0) / 1e6).toFixed(2)} of credit bought, ${sum(/\|credit$/)} calls paid from credit ($${((totals.credit_spent_micro_usd ?? 0) / 1e6).toFixed(2)}).`,
  "",
  ...(tools.length
    ? ["| Tool | Free/trial | Asked to pay | Tried to pay | Paid | Misses / errors |", "|---|---|---|---|---|---|", ...tools.map(row), "", `Per day: ${perDay.map((d) => `${d.day.slice(5)} ${d.calls}/${d.paid}`).join(" · ")} (calls/paid)`]
    : ["No tool calls recorded yet."]),
].join("\n");
write(md);
