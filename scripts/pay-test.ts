// One real paid call, end to end: asks the server for its price, signs an x402 "exact"
// USDC authorization with YOUR payer wallet, sends it, and prints the result and the tx.
//
// Usage (PowerShell):
//   $env:PAYER_PRIVATE_KEY = "0x..."     # a throwaway wallet holding ~$1 USDC on Base. Never commit it.
//   npm run pay:test                      # screen_sanctions "Rosneft", costs $0.02
//   Remove-Item Env:PAYER_PRIVATE_KEY     # clear it afterwards
//
// The key stays on your machine: it only signs locally. No ETH is needed; the facilitator pays gas.
import { privateKeyToAccount } from "viem/accounts";
import { randomBytes } from "node:crypto";

const URL_ = process.env.MCP_URL ?? "https://counterparty-mcp.7eeshan.workers.dev/mcp";
const TOOL = process.env.TOOL ?? "screen_sanctions";
const ARGS = JSON.parse(process.env.TOOL_ARGS ?? '{"name":"Rosneft"}');
const MAX_ATOMIC = 200_000n; // refuse to sign anything above $0.20

async function call(meta?: Record<string, unknown>) {
  const res = await fetch(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: TOOL, arguments: ARGS, ...(meta ? { _meta: meta } : {}) } }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  return ((await res.json()) as any).result;
}

async function main() {
  const key = process.env.PAYER_PRIVATE_KEY;
  if (!key?.startsWith("0x")) throw new Error("Set PAYER_PRIVATE_KEY (0x-prefixed) for the paying wallet.");
  const account = privateKeyToAccount(key as `0x${string}`);

  const first = await call();
  const pr = first?.structuredContent;
  if (!first?.isError || !pr?.accepts?.length) {
    console.log("No payment requested (free trial call used instead):\n", first?.content?.[0]?.text?.slice(0, 600));
    return;
  }
  // NETWORK=eip155:137 (Polygon) or eip155:42161 (Arbitrum) picks another accepted chain; default is the first (Base).
  const req = pr.accepts.find((a: any) => a.network === process.env.NETWORK) ?? pr.accepts[0];
  if (BigInt(req.amount) > MAX_ATOMIC) throw new Error(`Price ${req.amount} exceeds the $0.20 safety cap`);
  const chainId = Number(String(req.network).split(":")[1]);
  console.log(`Paying ${Number(req.amount) / 1e6} USDC on ${req.network} from ${account.address} to ${req.payTo}`);

  const now = Math.floor(Date.now() / 1000);
  const authorization = {
    from: account.address,
    to: req.payTo,
    value: req.amount,
    validAfter: String(now - 10),
    validBefore: String(now + Math.min(req.maxTimeoutSeconds, 120)),
    nonce: ("0x" + randomBytes(32).toString("hex")) as `0x${string}`,
  };
  const signature = await account.signTypedData({
    domain: { name: req.extra.name, version: req.extra.version, chainId, verifyingContract: req.asset },
    types: {
      TransferWithAuthorization: [
        { name: "from", type: "address" },
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "validAfter", type: "uint256" },
        { name: "validBefore", type: "uint256" },
        { name: "nonce", type: "bytes32" },
      ],
    },
    primaryType: "TransferWithAuthorization",
    message: {
      from: authorization.from,
      to: authorization.to,
      value: BigInt(authorization.value),
      validAfter: BigInt(authorization.validAfter),
      validBefore: BigInt(authorization.validBefore),
      nonce: authorization.nonce,
    },
  });

  // Diagnostics only: PAY_TEST_CORRUPT_SIGNATURE=1 flips one byte so you can see how the facilitator reports a bad signature.
  const sig = process.env.PAY_TEST_CORRUPT_SIGNATURE === "1" ? ((signature.slice(0, 10) + (signature[10] === "0" ? "1" : "0") + signature.slice(11)) as `0x${string}`) : signature;
  const paid = await call({
    "x402/payment": { x402Version: 2, resource: pr.resource, accepted: req, payload: { signature: sig, authorization }, ...(pr.extensions ? { extensions: pr.extensions } : {}) },
  });
  const receipt = paid?._meta?.["x402/payment-response"];
  console.log(paid?.isError ? "FAILED:" : "OK:", (paid?.content?.[0]?.text ?? "").slice(0, 800));
  if (receipt) console.log("Receipt:", JSON.stringify(receipt), receipt.transaction ? `\ntx ${receipt.transaction} on ${receipt.network}` : "");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
