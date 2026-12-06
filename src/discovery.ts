/**
 * Agent-discovery documents, generated from PRICES so pricing can never drift between
 * code, llms.txt, and registry metadata. Served at /llms.txt, /llms-full.txt, /pricing.json,
 * /.well-known/mcp/server.json. `npm run gen:docs` also writes them to ./public for registries.
 */
import { PRICES, type ToolName } from "./pricing";
import { SERVER_INFO } from "./mcp";

const TOOL_DOCS: Record<ToolName, { summary: string; args: string; example: string }> = {
  resolve_company: {
    summary: "Find SEC-registered companies by name, ticker or CIK. Returns CIK, ticker, name, match score.",
    args: '{"query": "Apple", "limit": 5}',
    example: "Which SEC registrant is ticker PLTR?",
  },
  screen_sanctions: {
    summary: "Fuzzy-screen a person/organization name and aliases against the U.S. OFAC SDN list. Returns scored potential matches, sanctions programs and Treasury source links.",
    args: '{"name": "Acme Trading LLC", "type": "entity", "threshold": 0.88}',
    example: "Is 'Rosneft' on the OFAC SDN list?",
  },
  sec_filings: {
    summary: "Company profile plus recent EDGAR filings with 8-K items decoded and red flags marked (bankruptcy, auditor change, restatement, delisting notice, cyber incident, change in control).",
    args: '{"cik": "320193", "forms": ["8-K"], "limit": 20}',
    example: "Has this supplier filed any red-flag 8-Ks in the past year?",
  },
  financial_snapshot: {
    summary: "Latest annual revenue, net income, assets, liabilities, equity, cash, debt, operating cash flow from XBRL, plus current ratio, leverage, net margin.",
    args: '{"cik": "320193"}',
    example: "Summarize the latest annual financials for CIK 320193.",
  },
  lei_lookup: {
    summary: "GLEIF LEI record by LEI code or legal name: registration status (lapsed?), jurisdiction, legal address, direct and ultimate parent. Works for non-US entities.",
    args: '{"name": "Siemens AG"}',
    example: "Who is the ultimate parent of LEI 5493001KJTIIGC8Y1R12?",
  },
  counterparty_brief: {
    summary: "One-call due-diligence brief: resolve + SEC profile + red-flag 8-Ks + filing timeliness + financial ratios + OFAC screening of current and former names + LEI status, with risk flags and evidence links.",
    args: '{"query": "Tesla"}',
    example: "Run a counterparty check on our new vendor Acme Corp before we sign.",
  },
};

const fmt = (usd: number) => (usd === 0 ? "free" : `$${usd.toFixed(2)}`);

export function pricingJson(baseUrl: string, network: string) {
  return {
    currency: "USD",
    settlement: { protocol: "x402", version: 2, scheme: "exact", asset: "USDC", network },
    free_trial: "A few trial calls per day per client on basic tools (no wallet needed).",
    tools: Object.fromEntries(Object.entries(PRICES).map(([k, v]) => [k, { usd: v.usd, tier: v.tier }])),
    volume: "For >100k calls/month or invoiced billing, contact the operator (see README).",
    endpoint: `${baseUrl}/mcp`,
  };
}

export function llmsTxt(baseUrl: string, network: string): string {
  const rows = (Object.keys(PRICES) as ToolName[])
    .map((t) => `- [${t}](${baseUrl}/llms-full.txt#${t}): ${fmt(PRICES[t].usd)}. ${TOOL_DOCS[t].summary}`)
    .join("\n");
  return `# Counterparty MCP

> Pay-per-call counterparty due-diligence tools for AI agents: OFAC SDN sanctions screening, SEC EDGAR filings with red-flag 8-K detection, XBRL annual financials, GLEIF LEI records, and a one-call counterparty brief. No account or API key: paid tools settle per call in USDC via x402.

- MCP endpoint (Streamable HTTP, stateless): ${baseUrl}/mcp
- Payment: x402 v2 MCP transport, scheme "exact", USDC on ${network}. Unpaid calls to paid tools return isError=true with a PaymentRequired object; retry with params._meta["x402/payment"].
- Idempotent: retrying the same tool + arguments with the same signed payment returns the original result and does not charge again.
- You are only charged when the tool succeeds. Upstream errors return isError without settlement.
- Data sources: U.S. Treasury OFAC SDN list, SEC EDGAR APIs, GLEIF LEI API (all public, official).
- Not legal advice; potential matches must be confirmed against the cited source.

## Tools

${rows}

## Docs

- [Full tool reference with schemas and examples](${baseUrl}/llms-full.txt)
- [Machine-readable pricing](${baseUrl}/pricing.json)
- [MCP registry metadata](${baseUrl}/.well-known/mcp/server.json)
`;
}

export function llmsFullTxt(baseUrl: string, network: string): string {
  const sections = (Object.keys(PRICES) as ToolName[])
    .map(
      (t) => `## ${t}

Price: ${fmt(PRICES[t].usd)} per successful call${PRICES[t].trialEligible ? " (trial-eligible)" : ""}.

${TOOL_DOCS[t].summary}

Example arguments:

\`\`\`json
${TOOL_DOCS[t].args}
\`\`\`

Example prompt: "${TOOL_DOCS[t].example}"
`,
    )
    .join("\n");
  return `${llmsTxt(baseUrl, network)}
## Connecting

Any MCP client that supports Streamable HTTP:

\`\`\`json
{ "mcpServers": { "counterparty": { "url": "${baseUrl}/mcp" } } }
\`\`\`

To pay automatically, use an x402-capable MCP client (for example the x402 MCP client wrappers in the \`@x402/mcp\` package, Cloudflare Agents' \`withX402Client\`, or an MCP gateway that supports x402) with a wallet holding USDC on ${network}.

## Payment flow

1. Call a paid tool without payment. Response: \`isError: true\`, \`structuredContent\` = x402 PaymentRequired (\`x402Version: 2\`, \`accepts[0]\` has \`amount\` in USDC atomic units (6 decimals), \`payTo\`, \`asset\`, \`network\`, \`maxTimeoutSeconds\`).
2. Sign an EIP-3009 transferWithAuthorization for exactly that amount to \`payTo\` (validBefore no more than ~3 minutes ahead).
3. Retry the identical call with \`params._meta["x402/payment"]\` = PaymentPayload.
4. Server verifies with the facilitator, runs the tool, settles, and returns the result with \`_meta["x402/payment-response"]\` (transaction hash).

Error codes in PaymentRequired.error: amount_mismatch, payto_mismatch, network_mismatch, authorization_expired, authorization_window_too_long, payment_already_used, invalid_payment_payload, Settlement failed: <reason>.
Other tool errors (JSON in content[0].text): spend_cap_reached, payment_in_progress, facilitator_unavailable, upstream_unavailable, not_found.

## Limits

- 60 requests/minute per client IP.
- Default per-payer spend cap: configurable by the operator (default $25/day) to protect agents from runaway loops.

${sections}`;
}

export function registryServerJson(baseUrl: string) {
  // Shape follows the official MCP Registry server.json (remote server). Validate with `mcp-publisher validate` before publishing.
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    name: "io.github.7eeeshan/counterparty-mcp",
    title: "Counterparty MCP",
    description: "Pay-per-call counterparty checks: OFAC sanctions, SEC red flags, financials, LEI. x402 USDC.",
    version: SERVER_INFO.version,
    websiteUrl: `${baseUrl}/llms.txt`,
    remotes: [{ type: "streamable-http", url: `${baseUrl}/mcp` }],
  };
}
