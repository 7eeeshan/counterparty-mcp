// Revenue agent: reads the payTo wallet's USDC balance and incoming payments on Base.
// Read-only public RPC calls; no keys involved.
import fs from "node:fs";
const RPC = process.env.BASE_RPC ?? "https://base-rpc.publicnode.com";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const PAY_TO = process.env.PAY_TO ?? "0x0DdA4EF44779070cd1C4e3Ac630723D1f318b9D6";
const HOURS = Number(process.env.HOURS ?? 24);
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const pad = (a) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
async function call(method, params) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const j = await r.json().catch(() => ({}));
    if (j.result !== undefined) return j.result;
    await new Promise((s) => setTimeout(s, 1500 * (i + 1)));
  }
  throw new Error(`${method} failed`);
}
const balance = Number(BigInt(await call("eth_call", [{ to: USDC, data: "0x70a08231" + pad(PAY_TO).slice(2) }, "latest"]))) / 1e6;
const head = BigInt(await call("eth_blockNumber", []));
const span = BigInt(Math.ceil((HOURS * 3600) / 2)); // Base: ~2 s blocks
const payments = [];
for (let from = head - span; from <= head; from += 9000n) {
  const to = from + 8999n > head ? head : from + 8999n;
  const logs = await call("eth_getLogs", [{ address: USDC, fromBlock: "0x" + from.toString(16), toBlock: "0x" + to.toString(16), topics: [TRANSFER, null, pad(PAY_TO)] }]);
  for (const l of logs) payments.push({ usd: Number(BigInt(l.data)) / 1e6, from: "0x" + l.topics[1].slice(26), tx: l.transactionHash });
}
const total = payments.reduce((s, p) => s + p.usd, 0);
const md = [
  `### Revenue: $${total.toFixed(2)} USDC in the last ${HOURS} h (${payments.length} payments)`,
  "",
  `Wallet balance: **$${balance.toFixed(2)} USDC** · [${PAY_TO.slice(0, 6)}…${PAY_TO.slice(-4)} on BaseScan](https://basescan.org/token/${USDC}?a=${PAY_TO})`,
  "",
  ...(payments.length
    ? ["| Amount | From | Tx |", "|---|---|---|", ...payments.map((p) => `| $${p.usd.toFixed(2)} | ${p.from.slice(0, 8)}… | [view](https://basescan.org/tx/${p.tx}) |`)]
    : ["No payments in this window."]),
].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
fs.writeFileSync(process.env.OUT ?? "revenue.md", md + "\n");
console.log(md);
