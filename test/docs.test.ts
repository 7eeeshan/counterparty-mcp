import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRICES } from "../src/pricing";

describe("docs/EXAMPLES.md", () => {
  const doc = readFileSync("docs/EXAMPLES.md", "utf8");

  it("lists every tool with its current price", () => {
    for (const [tool, p] of Object.entries(PRICES)) {
      const price = p.usd === 0 ? "free" : p.usd.toFixed(2);
      expect(doc).toMatch(new RegExp(`\\| ${tool} \\| ${price} \\|`));
    }
  });

  it("quotes the right atomic amount for counterparty_brief", () => {
    expect(doc).toContain(`amount "${PRICES.counterparty_brief.usd * 1_000_000}"`);
  });
});
