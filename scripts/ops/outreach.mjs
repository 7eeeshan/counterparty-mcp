// Outreach agent: checks every directory listing request / PR for state changes and new human replies.
// Uses the GitHub API (GITHUB_TOKEN in Actions, or GH_TOKEN locally).
import fs from "node:fs";
const TRACKED = [
  ["awesome-mcp-servers", "punkpeye/awesome-mcp-servers", 21947],
  ["mcp.so", "chatmcp/mcpso", 9041],
  ["ATXP", "atxp-dev/atxp", 17],
  ["Gatefare", "gatefareio/mcp-server", 9],
  ["gold-402", "Haustorium12/gold-402", 581],
  ["awesome-agentic-commerce", "Merit-Systems/awesome-agentic-commerce", 972],
  ["x402-proxy", "cascade-protocol/x402-proxy", 22],
  ["MCPay", "microchipgnu/mcpay", 60],
  ["AgenticCommerce", "kmatthewsio/AgenticCommerce", 1],
];
const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
const gh = async (p) => {
  const r = await fetch(`https://api.github.com/${p}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "counterparty-mcp-ops", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return r.json();
};
const isBot = (c) => c.user?.type === "Bot" || /\[bot\]$/.test(c.user?.login ?? "");
const rows = [];
for (const [label, repo, n] of TRACKED) {
  try {
    const it = await gh(`repos/${repo}/issues/${n}`);
    const comments = await gh(`repos/${repo}/issues/${n}/comments?per_page=100`);
    const humans = comments.filter((c) => !isBot(c) && c.user?.login !== it.user?.login);
    const bots = comments.filter(isBot);
    let state = it.state;
    if (it.pull_request) {
      const pr = await gh(`repos/${repo}/pulls/${n}`);
      state = pr.merged ? "merged" : pr.state;
    }
    const last = humans.at(-1) ?? bots.at(-1);
    // Third-party comment text is untrusted: show only a sanitized author and a link, never the body.
    const latest = last ? `\`${String(last.user.login).replace(/[^A-Za-z0-9_.\[\]-]/g, "")}\` [comment](${last.html_url})` : "";
    rows.push({ label, url: it.html_url, state, humans: humans.length, bots: bots.length, latest });
  } catch (e) {
    rows.push({ label, url: `https://github.com/${repo}/issues/${n}`, state: "error", humans: 0, bots: 0, latest: String(e.message) });
  }
}
const needs = rows.filter((r) => r.humans > 0 || r.state !== "open");
const md = [
  `### Outreach: ${rows.filter((r) => r.state === "merged").length} merged, ${needs.length} need a look, ${rows.length} tracked`,
  "",
  "| Directory | State | Human replies | Bot checks | Latest comment |",
  "|---|---|---|---|---|",
  ...rows.map((r) => `| [${r.label}](${r.url}) | ${r.state} | ${r.humans} | ${r.bots} | ${r.latest.replace(/\|/g, "/")} |`),
].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
fs.writeFileSync(process.env.OUT ?? "outreach.md", md + "\n");
console.log(md);
