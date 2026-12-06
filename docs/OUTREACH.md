# Launch and outreach copy

Everything here is ready to paste. Replace nothing except where marked. Keep claims to what the server does today; don't promise uptime, accuracy guarantees or customer counts.

Live endpoint: `https://counterparty-mcp.7eeshan.workers.dev/mcp`
Agent docs: `https://counterparty-mcp.7eeshan.workers.dev/llms.txt`
Registry: `io.github.7eeeshan/counterparty-mcp` (official MCP Registry)

---

## 1. Show HN

**Title**
Show HN: Counterparty checks an AI agent can pay for per call (MCP + x402 USDC)

**Text**
I built a small remote MCP server that gives agents a due-diligence step before they pay, onboard or sign with a company:

- screen_sanctions ($0.02): fuzzy match against the OFAC SDN list, including aliases
- sec_filings ($0.02): recent EDGAR filings with 8-K items decoded and red flags marked (bankruptcy, auditor change, restatement, delisting)
- financial_snapshot ($0.03): annual revenue, net income, assets, liabilities, cash and ratios from XBRL
- lei_lookup ($0.01): GLEIF LEI status and parent companies
- counterparty_brief ($0.15): all of the above in one call with risk flags and a source link per flag
- resolve_company (free)

There are no accounts or API keys. Payment is per call in USDC on Base using x402 over MCP: an unpaid call returns a payment challenge, the agent's wallet signs, and the call is retried. You're only charged when the tool succeeds, and retrying with the same payment never charges twice.

It runs on Cloudflare Workers. Data comes from U.S. Treasury OFAC, SEC EDGAR and GLEIF. It's informational, not legal advice.

Endpoint: https://counterparty-mcp.7eeshan.workers.dev/mcp
Docs for agents: https://counterparty-mcp.7eeshan.workers.dev/llms.txt

I'd like feedback on pricing, and on which checks agent builders actually need before a payment or vendor approval.

---

## 2. Reddit (r/mcp, r/AI_Agents)

**Title**
Pay-per-call counterparty checks for agents: OFAC, SEC red flags, financials, LEI (remote MCP, x402)

**Body**
If your agent approves vendors, pays invoices or onboards customers, it probably needs a "who is this company" step. I put one behind a remote MCP server:

- OFAC sanctions screening with aliases: $0.02
- SEC filing red flags (8-K items decoded): $0.02
- Annual financials from XBRL: $0.03
- LEI and parent lookup: $0.01
- One-call brief with risk flags: $0.15
- Company resolver: free

No signup. Agents pay per call in USDC via x402, so it works with any x402-capable MCP client. Failed calls aren't charged.

Connect: `https://counterparty-mcp.7eeshan.workers.dev/mcp` (streamable HTTP)

Happy to hear what's missing. UK Companies House and EU VAT checks are next if there's demand.

---

## 3. X / LinkedIn post

Agents that move money need a "should we trust this company?" step.

Counterparty MCP: OFAC sanctions, SEC red-flag filings, financials and LEI checks for AI agents. Pay per call in USDC (x402). No accounts, no keys. From $0.01.

https://counterparty-mcp.7eeshan.workers.dev/llms.txt

---

## 4. Direct message to agent builders

Use for people building AP automation, procurement, payments or KYB agents. Personalize the first line.

> Hi NAME, I saw TEAM is building PRODUCT. I made a remote MCP server that gives agents a counterparty check before a payment or vendor approval: OFAC sanctions, SEC red-flag filings, financials and LEI in one $0.15 call, or individual checks from $0.01. It's pay-per-call over x402, so there's no contract or key to set up. Would a check like this be useful in your flow? I'm happy to cover your first calls if you want to try it.

Follow-up (5 to 7 days later, once):

> Quick follow-up on the counterparty check. If sanctions-only is all you need, it's $0.02 a call. Let me know if there's a data source you'd need that I don't have yet.

---

## 5. dev.to / blog write-up outline

Title: *Building a paid MCP server on Cloudflare Workers with x402 micropayments*

1. The problem: agents that pay or onboard need a cheap trust check.
2. Why pay per call: no accounts for agents, so x402 over MCP.
3. Architecture: stateless MCP on Workers, KV ledger, facilitator verify, execute, then settle.
4. Not double-charging: nonce ledger, settle only on success, withhold output if settlement fails.
5. The OFAC list problem: Treasury's download is unreachable from Workers, so the list is built outside and loaded into KV.
6. A bug worth sharing: calling `this.fetchImpl()` on Workers throws "Illegal invocation".
7. Discovery: the official MCP Registry plus x402 Bazaar metadata.
8. Numbers so far: fill in real figures only.

---

## 6. Directory submissions

Submission flows change often, so check each site's current "submit" or "add server" page. The "How" column is a starting point, not verified today.

| Directory | How | Notes |
| --- | --- | --- |
| Official MCP Registry | Done (GitHub Action) | Re-run the "Publish to MCP Registry" workflow after bumping `version` |
| x402 Bazaar / Agentic Market | Automatic after the first settled payment through the CDP facilitator | Metadata is declared in every payment challenge |
| Glama | Usually picks up registry servers automatically; otherwise "Add server" at glama.ai/mcp/servers | Sign in with GitHub |
| Smithery | smithery.ai → Publish → remote server URL | Sign in with GitHub |
| PulseMCP | pulsemcp.com → Submit | Email form |
| mcp.so | mcp.so → Submit | GitHub issue-based |
| MCPize, MCP-Hive | Seller signup on each site | Use the copy in LISTING.md |

Note: several directories link to the GitHub repo, which is private. Either make it public or leave the repo field empty and use the llms.txt URL as the website.
