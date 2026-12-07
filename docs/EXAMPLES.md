# Agent quickstart and examples

Endpoint: `https://counterparty-mcp.7eeshan.workers.dev/mcp` (Streamable HTTP, stateless, no account).

## 1. Free call: resolve a company

```bash
curl -s https://counterparty-mcp.7eeshan.workers.dev/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"resolve_company","arguments":{"query":"Apple"}}}'
```

Returns the CIK, ticker and name. Use the CIK in the paid tools.

## 2. Paid call: what the payment challenge looks like

Basic tools include a few free trial calls a day. After that, a call without payment returns
`isError: true` and an x402 `PaymentRequired` object in the result:

```bash
curl -s https://counterparty-mcp.7eeshan.workers.dev/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"counterparty_brief","arguments":{"query":"AAPL"}}}'
# -> amount "150000" (= 0.15 USDC, 6 decimals), network eip155:8453 (Base), scheme "exact"
```

To pay, an x402-capable MCP client signs a USDC authorization for the quoted amount and retries the
same call with it in `params._meta["x402/payment"]`. You are charged only if the tool succeeds, and
retrying with the same payment and arguments never charges twice. Keep the signing key in your
agent's wallet; never paste it into prompts or chat.

## 3. Example prompts

- "Run a counterparty check on Acme Corp before we approve them as a vendor." (`counterparty_brief`, $0.15)
- "Is 'Rosneft' or any of its aliases on the OFAC SDN list?" (`screen_sanctions`, $0.02)
- "Has this company filed a bankruptcy, auditor-change or restatement 8-K in the last year?" (`sec_filings`, $0.02)
- "Is the LEI for this German supplier still active, and who is its parent?" (`lei_lookup`, $0.01)

## Prices

| Tool | Price (USDC) |
|---|---|
| resolve_company | free |
| lei_lookup | 0.01 |
| screen_sanctions | 0.02 |
| sec_filings | 0.02 |
| financial_snapshot | 0.03 |
| counterparty_brief | 0.15 |

Source of truth: `/pricing.json`. Results are informational, not legal advice.
