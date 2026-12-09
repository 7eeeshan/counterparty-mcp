// Revenue agent: reads the payTo wallet's USDC balance and incoming USDC payments on every chain
// the server can accept (Base, plus Polygon and Arbitrum when enabled). Read-only public RPC calls; no keys.
import fs from "node:fs";
const CHAINS = [
  { name: "Base", rpc: process.env.BASE_RPC ?? "https://base-rpc.publicnode.com", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", blockSec: 2, scan: "basescan.org" },
  { name: "Polygon", rpc: process.env.POLYGON_RPC ?? "https://polygon-bor-rpc.publicnode.com", usdc: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", blockSec: 2, scan: "polygonscan.com" },
  { name: "Arbitrum", rpc: process.env.ARBITRUM_RPC ?? "https://arb1.arbitrum.io/rpc", usdc: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", blockSec: 0.25, scan: "arbiscan.io" },
];
const PAY_TO = process.env.PAY_TO ?? "0x0DdA4EF44779070cd1C4e3Ac630723D1f318b9D6";
const HOURS = Number(process.env.HOURS ?? 24);
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
async function call(rpc, method, params) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (j.result !== undefined) return j.result;
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
  }
  throw new Error(`${method} failed`);
}
async function scan(c) {
  const balance = Number(BigInt(await call(c.rpc, "eth_call", [{ to: c.usdc, data: "0x70a08231" + pad(PAY_TO).slice(2) }, "latest"]))) / 1e6;
  const head = BigInt(await call(c.rpc, "eth_blockNumber", []));
  const span = BigInt(Math.ceil((HOURS * 3600) / c.blockSec));
  const payments = [];
  for (let from = head - span; from <= head; from += 9000n) {
    const to = from + 8999n > head ? head : from + 8999n;
    const logs = await call(c.rpc, "eth_getLogs", [{ address: c.usdc, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), topics: [TRANSFER, null, pad(PAY_TO)] }]);
    for (const l of logs) payments.push({ chain: c, usd: Number(BigInt(l.data)) / 1e6, from: "0x" + l.topics[1].slice(26), tx: l.transactionHash });
  }
  return { c, balance, payments };
}
const results = await Promise.all(CHAINS.map((c) => scan(c).catch((e) => ({ c, error: String(e) }))));
const ok = results.filter((r) => !r.error);
const payments = ok.flatMap((r) => r.payments);
const total = payments.reduce((s, p) => s + p.usd, 0);
const balance = ok.reduce((s, r) => s + r.balance, 0);
const md = [
  `### Revenue: $${total.toFixed(2)} USDC in the last ${HOURS} h (${payments.length} payments)`,
  "",
  `Wallet balance: **$${balance.toFixed(2)} USDC** (${results
    .map((r) => (r.error ? `${r.c.name}: unavailable` : `[${r.c.name} $${r.balance.toFixed(2)}](https://${r.c.scan}/token/${r.c.usdc}?a=${PAY_TO})`))
    .join(" · ")})`,
  "",
  ...(payments.length
    ? ["| Amount | Chain | From | Tx |", "|---|---|---|---|", ...payments.map((p) => `| $${p.usd.toFixed(2)} | ${p.chain.name} | ${p.from.slice(0, 8)}… | [view](https://${p.chain.scan}/tx/${p.tx}) |`)]
    : ["No payments in this window."]),
].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
fs.writeFileSync(process.env.OUT ?? "revenue.md", md + "\n");
console.log(md);
