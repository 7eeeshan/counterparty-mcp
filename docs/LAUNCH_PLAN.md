# 30-day launch plan

Goal for day 30: 10 outside payers and a go/no-go decision on demand.

## Days 1-5: Testnet
- [x] Cloudflare Workers Paid ($5/mo), KV namespace, receiving wallet (public address only)
- [ ] Deploy on Base Sepolia; pay for every tool end-to-end with an x402 MCP client and faucet USDC
- [x] Live-check SEC, OFAC and GLEIF responses; set a real SEC_USER_AGENT; add a custom domain

## Days 6-10: Mainnet
- [x] Base mainnet vars and CDP API key secrets (see README); per-request CDP auth is built
- [x] Payment path checked without paying (6 Dec): live 402 challenge asks for 0.02 USDC on Base (eip155:8453) to the receiving wallet; wallet is a plain address, not USDC-blacklisted; USDC EIP-712 domain matches; CDP facilitator auth reaches /verify
- [ ] Make the first real $0.02 payment yourself and confirm it on BaseScan
- [ ] Bazaar discovery: metadata is declared; listing happens after the first settled payment

## Days 11-15: Listings
- [x] Official MCP Registry (io.github.7eeeshan/counterparty-mcp)
- [x] Glama: listed, claimed, Docker build passing, release 0.1.0
- [x] Public GitHub repo with MIT license
- [ ] awesome-mcp-servers PR punkpeye/awesome-mcp-servers#21947 (open)
- [ ] mcp.so request chatmcp/mcpso#9041 (open)
- [ ] MCPize, MCP-Hive (need owner sign-in)
- PulseMCP: submissions paused; it imports from the Official MCP Registry. Smithery: no longer takes submissions.
- [ ] dev.to build write-up

## Days 16-25: Direct sales
- [ ] 30-50 messages to agent builders in AP automation, procurement and fintech, with free credits
- [ ] Show HN, r/mcp, Product Hunt
- [ ] Weekly Analytics Engine review: payment_required to paid conversion, calls per payer, errors

## Days 26-30: Decide
- [ ] Fewer than 3 outside payers: change niche or pricing before adding features
- [ ] 10 or more: add UK Companies House and EU VAT, then insider and 13F signals, then Stripe MPP
