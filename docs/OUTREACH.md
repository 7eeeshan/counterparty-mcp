# Launch and outreach kit

Everything here is ready to paste. Post and send it yourself, from your own accounts. Keep claims to what the server does today: no uptime promises, customer counts or "compliance-grade" wording.

- Live endpoint: `https://counterparty-mcp.7eeshan.workers.dev/mcp`
- Website: `https://counterparty-mcp.7eeshan.workers.dev`
- Repo: `https://github.com/7eeeshan/counterparty-mcp`
- Listed on: official MCP Registry (`io.github.7eeeshan/counterparty-mcp`), Glama

---

## 1. Show HN

Post at https://news.ycombinator.com/submit. Put the website in the URL field and leave the text field empty. Then add the first comment below straight away. HN favours a short title, a link you can try, and the maker explaining it in the comments.

**Title** (78 characters; HN allows 80)
Show HN: Counterparty MCP – sanctions and SEC checks an AI agent pays per call

**URL**
https://counterparty-mcp.7eeshan.workers.dev

**First comment**
Hi HN. I built this because agents are starting to approve vendors and send payments, and most have no step for "who is this company?"

It's a remote MCP server with six tools:

- screen_sanctions ($0.02): fuzzy match against the OFAC SDN list, aliases included
- sec_filings ($0.02): recent EDGAR filings, with 8-K items decoded and red flags marked (bankruptcy, auditor change, restatement, delisting)
- financial_snapshot ($0.03): annual figures and ratios from XBRL
- lei_lookup ($0.01): GLEIF status and parent companies
- counterparty_brief ($0.15): all of the above in one call, with a source link for every flag
- resolve_company: free

There's no signup and no API key. Paid tools use x402: an unpaid call returns a payment challenge, the agent's wallet signs a USDC authorization on Base, and the call is retried. Payment settles only if the tool succeeds, and a retry with the same signed payment returns the cached result instead of charging again. Basic tools get a few free calls a day.

Some implementation notes:
- It runs on Cloudflare Workers. The ledger that prevents double-charging lives in KV, and the on-chain nonce is the final guard.
- Treasury's OFAC download isn't reachable from Workers, so the list is built elsewhere and loaded into KV.
- One bug worth knowing about: calling a stored `this.fetchImpl()` on Workers throws "Illegal invocation", which silently broke every paid call until I caught it.

Data comes from OFAC, SEC EDGAR and GLEIF. It's screening, not legal advice. I'd value feedback on pricing, and on which checks you'd want before an agent pays someone.

---

## 2. Reddit: r/mcp

Post at https://www.reddit.com/r/mcp/submit. Read the subreddit rules first. If self-promotion is limited to a weekly thread, post there instead.

**Title**
I built a pay-per-call MCP server for counterparty checks (OFAC, SEC red flags, financials, LEI), no signup

**Body**
If your agent approves vendors, pays invoices or onboards business customers, it needs a quick "is this company OK?" step. I put one behind a remote MCP server:

| Tool | Price | What you get |
|---|---|---|
| screen_sanctions | $0.02 | OFAC SDN fuzzy match, aliases included |
| sec_filings | $0.02 | Recent EDGAR filings, red-flag 8-Ks marked |
| financial_snapshot | $0.03 | Annual financials and ratios (XBRL) |
| lei_lookup | $0.01 | GLEIF status and parents |
| counterparty_brief | $0.15 | Everything above, with risk flags and sources |
| resolve_company | free | Name or ticker to CIK |

Connect with streamable HTTP: `https://counterparty-mcp.7eeshan.workers.dev/mcp`

Payment is x402 (USDC on Base), so any x402-capable client works without an account. Failed calls aren't charged, and basic tools have a few free calls a day. The code is MIT on GitHub: https://github.com/7eeeshan/counterparty-mcp

What's missing for your use case? UK Companies House and EU VAT checks are next if people want them.

**Cross-post** to r/AI_Agents with the same body, if its rules allow it.

---

## 3. X / LinkedIn

Agents that move money need a "should we trust this company?" step.

Counterparty MCP: OFAC sanctions, SEC red-flag filings, financials and LEI checks for AI agents. Pay per call in USDC via x402, with no account or key. From $0.01.

https://counterparty-mcp.7eeshan.workers.dev

---

## 4. Who to contact, and what to send

Send through each company's public channel: its contact or partnerships form, the founder's public X or LinkedIn, or a GitHub discussion for open-source projects. Send one message and at most one follow-up. Contact routes weren't verified individually, so check each site first.

**Base message.** Replace the bracketed parts.

> Hi [name], I saw [specific thing they built]. I run Counterparty MCP, a remote MCP server that gives agents a counterparty check before [their workflow]: OFAC sanctions, SEC red-flag filings, financials and LEI, at $0.15 for a full brief or from $0.01 per check. It's pay-per-call over x402, with no contract or key to set up. Would this be useful in [product]? I'm happy to cover your first calls so you can try it: https://counterparty-mcp.7eeshan.workers.dev

**Follow-up** (5 to 7 days later, once)

> Quick follow-up. If you only need sanctions screening, that's $0.02 a call. Is there a data source you'd need that isn't there yet?

### Targets

| # | Who | Why they fit | Angle for the first line |
|---|---|---|---|
| 1 | Apideck (apideck.com) | Publishes an AP-automation agent recipe built on its MCP server | "Your AP agent recipe ingests vendor bills. A sanctions and SEC check before payment fits right after vendor matching." |
| 2 | Empty Spaces (emptyspaces.ai) | AI AP software with its own MCP server | "Before your AP agent pays a new vendor, it could screen them for $0.02." |
| 3 | Loopfour (loopfour.ai) | Writes about MCP for AP and AR automation | Offer it as a tool readers can add to an AP agent. Pitch a guest example. |
| 4 | Meow (meow.com) | Business payments for AI agents over MCP | "Agents paying businesses through Meow could run a counterparty check first." |
| 5 | BILL (bill.com) | Has a read-only MCP server for AP | Pitch as a complementary vendor-risk tool for their MCP users (partnerships route). |
| 6 | Digits (digits.com) | Accounting MCP server since April 2026 | Vendor-risk flags on ledger counterparties. |
| 7 | Bookkeep (bookkeep.com) | Launched an AI accounting MCP in October 2026 | Same angle as Digits. |
| 8 | Beiing Human (beiinghuman.com) | AP MCP server for construction finance | Subcontractor and vendor screening before payment. |
| 9 | FluxaPay (fluxapay.xyz) | Writes about the agent payment stack: x402, KYA, MCP | "Know your agent" meets "know your counterparty". Pitch a cross-link or integration. |
| 10 | WAIaaS (waiaas.ai) | Agent wallets with native x402 | A ready example of a paid MCP tool their agents can call. |
| 11 | AgenticCommerce (github.com/kmatthewsio/AgenticCommerce) | .NET x402 implementation | Open a GitHub discussion and offer it as a live x402 MCP server to test against. |
| 12 | OpenClaw (github.com/openclaw/openclaw, issue #48140) | Discussing a plugin so agents can pay x402 services | Comment once with a live x402 MCP endpoint they can test the plugin against. Keep it useful, not salesy. |
| 13 | Hedwig AI (hedwigai.com) | Tracks what agents pay for on x402 | Ask them to include it in their x402 seller tracking. |
| 14 | Vaaya (vaaya.ai) | Compares agent payment protocols | Offer it as a worked x402-over-MCP example. |
| 15 | Rework (rework.com) | Publishes a "best AI agents for AP" list | Suggest adding a vendor-risk check category. |

### x402 marketplaces and directories (distribution)

These route agents to paid x402 tools, so a listing turns their users into callers. Ask to be listed rather than pitching a product.

| # | Who | Channel | Why they fit |
|---|---|---|---|
| 16 | ATXP (github.com/atxp-dev/atxp) | GitHub issue or their Discord | Gives agents a USDC wallet on Base plus 100+ x402-paid MCP tools; no compliance tool in that catalog |
| 17 | Gatefare (github.com/gatefareio/mcp-server) | GitHub issue | Marketplace MCP server for paid HTTP APIs, USDC on Base |
| 18 | gold-402 (github.com/Haustorium12/gold-402) | GitHub issue or PR | Curated x402 directory with "verified" badges for production services |
| 19 | Merit Systems awesome-agentic-commerce | PR adding one line under "Ecosystem" | Active list (150+ stars) that includes x402 MCP servers |
| 20 | x402-proxy (github.com/cascade-protocol/x402-proxy) | GitHub discussion | `curl` for x402 with an MCP stdio proxy; offer the endpoint as a live example |
| 21 | MCPay (github.com/microchipgnu/mcpay) | GitHub issue | Builds and lists monetized MCP servers |

**Message for 16, 17, 20, 21**

> Hi, I run Counterparty MCP, an open-source remote MCP server that gives agents a trust check on a company before paying or onboarding it: OFAC sanctions, SEC filing red flags, XBRL financials and GLEIF LEI, with a one-call brief for $0.15 and single checks from $0.01. It's x402 over MCP with USDC on Base: no signup or key, settle-on-success, no double charges. Could it be listed in [platform]'s catalog? Endpoint: https://counterparty-mcp.7eeshan.workers.dev/mcp, docs: https://counterparty-mcp.7eeshan.workers.dev/llms.txt, source: https://github.com/7eeeshan/counterparty-mcp. Happy to adapt the metadata or send a PR.

**Line for 18, 19**

> [Counterparty MCP](https://github.com/7eeeshan/counterparty-mcp) - Pay-per-call counterparty due diligence for agents: OFAC SDN sanctions screening, SEC EDGAR filings with 8-K red-flag detection, XBRL financials and GLEIF LEI lookup. Remote MCP, x402 USDC on Base, open source.

**Competitor to know about:** Strale (strale.dev) sells business-data and compliance APIs to agents with x402, including sanctions screening and KYB, and has an MCP server. Don't pitch it as a partner. When asked how this differs: one remote MCP endpoint with no signup, open source, SEC 8-K red-flag decoding, and a single brief where each risk flag links to its government source.

Track replies in a simple sheet with these columns: date sent, channel, reply, tried it (y/n), paid (y/n).

---

## 5. dev.to / blog write-up outline

Title: *Building a paid MCP server on Cloudflare Workers with x402 micropayments*

1. The problem: agents that pay or onboard need a cheap trust check.
2. Why pay per call: agents can't sign up for accounts, so x402 over MCP.
3. Architecture: stateless MCP on Workers, a KV ledger, facilitator verify, execute, then settle.
4. No double charges: a nonce ledger, settle only on success, withhold output if settlement fails.
5. The OFAC problem: Treasury's download is unreachable from Workers, so the list is built outside and loaded into KV.
6. The `this.fetchImpl()` "Illegal invocation" bug.
7. Discovery: the MCP Registry, Glama, and x402 Bazaar metadata.
8. Numbers so far: real figures only.

---

## 6. Directory status

| Directory | Status |
|---|---|
| Official MCP Registry | Listed (0.1.2). Re-run "Publish to MCP Registry" after bumping `version`. |
| Glama | Listed, claimed, Docker check passing |
| awesome-mcp-servers | PR #21947 open |
| mcp.so | Request filed (issue #9041 on chatmcp/mcpso) |
| ATXP | Listing request filed (atxp-dev/atxp issue #17) |
| Gatefare | Listing request filed (gatefareio/mcp-server issue #9) |
| gold-402 | PR #581 open (note: their probe expects HTTP 402; ours is in the MCP result) |
| awesome-agentic-commerce | PR #972 open |
| x402-proxy | Issue #22 filed (live test target for its MCP proxy) |
| MCPay | Listing request filed (issue #60) |
| AgenticCommerce (.NET x402) | Issue #1 filed (interop test target) |
| OpenClaw #48140 | Skipped: issue is closed |
| PulseMCP | Submissions paused; it ingests the official registry automatically |
| Smithery | Closed to new submissions since Oct 31, 2026 (curated only) |
| x402 Bazaar / Agentic Market | Automatic after the first settled mainnet payment through the CDP facilitator |
