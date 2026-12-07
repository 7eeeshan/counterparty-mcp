# Launch posts: final, ready to publish

## Before you post (10 minutes)

1. **Deploy the latest version** so the website shows the landing page, not a redirect:
   `git pull` then `npm run deploy` in your project folder.
2. **Check it:** open https://counterparty-mcp.7eeshan.workers.dev in a browser. You should see the page with the shield icon and price table.
3. **Strongly recommended: one real paid call** (`npm run pay:test` with about $1 USDC on Base in the test wallet). Readers will try paying. Proving one settlement first means you're not debugging live in front of HN.

## When to post

- **Hacker News:** a weekday morning, US Eastern time (about 5 to 7 PM Dubai). Stay in the thread for the first 2 hours and answer every comment.
- **Reddit:** the next day.
- **X / LinkedIn:** the same day as HN, with a link to the HN thread once it's up.

---

## 1. Hacker News (Show HN)

Go to https://news.ycombinator.com/submit. Enter the title and URL, leave the text box empty, and submit. Then post the comment below as the first comment on your own thread.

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

Go to https://www.reddit.com/r/mcp/submit and read the rules in the sidebar first. Choose **Text**, then switch the editor to **Markdown mode** so the table renders.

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

**Cross-post:** r/AI_Agents with the same body, if its rules allow it.

---

## 3. X / LinkedIn

Agents that move money need a "should we trust this company?" step.

Counterparty MCP: OFAC sanctions, SEC red-flag filings, financials and LEI checks for AI agents. Pay per call in USDC via x402, with no account or key. From $0.01.

https://counterparty-mcp.7eeshan.workers.dev

---

## If people ask

- **"How is this different from Strale or other KYB APIs?"** No signup or key, open source (MIT), SEC filing red flags with a source link on every flag, and you pay only for successful calls.
- **"How do I try it without a wallet?"** resolve_company is free, and basic tools allow a few free calls a day per client.
- **"Is this compliance-grade?"** No. It's screening from official public data. Confirm potential matches against the cited source.
- **"Why x402 instead of API keys?"** Agents can't sign up for accounts. x402 lets them pay per call with no onboarding.
