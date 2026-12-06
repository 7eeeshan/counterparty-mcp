# Dockerfile for Glama's automated checks (paste into the server's admin page on Glama).
# Counterparty MCP is a remote Streamable-HTTP server, so this image just bridges stdio
# to the live endpoint with mcp-remote. tools/list and the free resolve_company tool work
# without payment; paid tools return an x402 payment challenge.
FROM node:22-alpine
RUN npm install -g mcp-remote@latest
ENTRYPOINT ["mcp-remote", "https://counterparty-mcp.7eeshan.workers.dev/mcp", "--transport", "http-only"]
