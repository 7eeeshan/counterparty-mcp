// Writes discovery files to ./public from the same code the Worker serves.
// Usage: npm run gen:docs -- https://your-domain eip155:8453
import { writeFileSync, mkdirSync } from "node:fs";
import { llmsFullTxt, llmsTxt, pricingJson, registryServerJson } from "../src/discovery";

const base = process.argv[2] ?? "https://counterparty-mcp.example.workers.dev";
const network = process.argv[3] ?? "eip155:8453";
mkdirSync("public", { recursive: true });
writeFileSync("public/llms.txt", llmsTxt(base, network));
writeFileSync("public/llms-full.txt", llmsFullTxt(base, network));
writeFileSync("public/pricing.json", JSON.stringify(pricingJson(base, network), null, 2) + "\n");
writeFileSync("server.json", JSON.stringify(registryServerJson(base), null, 2) + "\n");
console.log(`wrote public/llms.txt, public/llms-full.txt, public/pricing.json, server.json for ${base} on ${network}`);
