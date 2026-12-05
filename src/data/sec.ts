/**
 * SEC EDGAR public APIs (free, no API key). Docs:
 * https://www.sec.gov/search-filings/edgar-application-programming-interfaces
 * SEC requires a descriptive User-Agent with contact info and fair-access request rates;
 * set SEC_USER_AGENT in wrangler.jsonc. Responses are edge-cached to stay well under limits.
 */
import { cachedFetch, UpstreamError } from "./http";
import { nameScore } from "./match";

export const TICKERS_URL = "https://www.sec.gov/files/company_tickers.json";
export const submissionsUrl = (cik: string) => `https://data.sec.gov/submissions/CIK${cik}.json`;
export const factsUrl = (cik: string) => `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`;

export const padCik = (cik: string | number) => String(cik).replace(/\D/g, "").padStart(10, "0");

export interface SecDeps {
  userAgent: string;
  fetchImpl?: typeof fetch;
}

async function getJson<T>(url: string, ttl: number, deps: SecDeps): Promise<T> {
  const res = await cachedFetch(url, { ttlSeconds: ttl, headers: { "user-agent": deps.userAgent, accept: "application/json" } }, deps.fetchImpl);
  if (res.status === 404) throw new UpstreamError("sec", 404, "No SEC record for that CIK");
  if (!res.ok) throw new UpstreamError("sec", res.status);
  return (await res.json()) as T;
}

interface TickerRow {
  cik_str: number;
  ticker: string;
  title: string;
}
let tickerCache: { at: number; rows: TickerRow[] } | null = null;

export async function loadTickers(deps: SecDeps, now = Date.now()) {
  if (tickerCache && now - tickerCache.at < 24 * 3600 * 1000) return tickerCache.rows;
  const data = await getJson<Record<string, TickerRow>>(TICKERS_URL, 86400, deps);
  tickerCache = { at: now, rows: Object.values(data) };
  return tickerCache.rows;
}
export function _resetTickerCache() {
  tickerCache = null;
}

export interface CompanyCandidate {
  cik: string;
  ticker: string;
  name: string;
  score: number;
}

export async function resolveCompany(query: string, deps: SecDeps, limit = 5): Promise<CompanyCandidate[]> {
  const rows = await loadTickers(deps);
  const q = query.trim();
  if (/^\d{1,10}$/.test(q)) {
    const cik = Number(q);
    return rows.filter((r) => r.cik_str === cik).slice(0, 1).map((r) => ({ cik: padCik(r.cik_str), ticker: r.ticker, name: r.title, score: 1 }));
  }
  const upper = q.toUpperCase();
  const exactTicker = rows.find((r) => r.ticker.toUpperCase() === upper);
  const scored = rows
    .map((r) => ({ r, s: nameScore(q, r.title) }))
    .filter((x) => x.s >= 0.8)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map(({ r, s }) => ({ cik: padCik(r.cik_str), ticker: r.ticker, name: r.title, score: Math.round(s * 1000) / 1000 }));
  if (exactTicker) {
    const c = { cik: padCik(exactTicker.cik_str), ticker: exactTicker.ticker, name: exactTicker.title, score: 1 };
    return [c, ...scored.filter((x) => x.cik !== c.cik)].slice(0, limit);
  }
  // One CIK can have several tickers (share classes); keep the first per CIK.
  const seen = new Set<string>();
  return scored.filter((c) => (seen.has(c.cik) ? false : (seen.add(c.cik), true)));
}

/** Plain-English labels for 8-K item numbers (Form 8-K General Instructions). */
export const EIGHT_K_ITEMS: Record<string, string> = {
  "1.01": "Entry into a material definitive agreement",
  "1.02": "Termination of a material definitive agreement",
  "1.03": "Bankruptcy or receivership",
  "1.05": "Material cybersecurity incident",
  "2.01": "Completion of acquisition or disposition of assets",
  "2.02": "Results of operations and financial condition",
  "2.03": "Creation of a direct financial obligation",
  "2.04": "Triggering events that accelerate a financial obligation",
  "2.05": "Costs associated with exit or disposal activities",
  "2.06": "Material impairments",
  "3.01": "Notice of delisting or failure to satisfy a listing rule",
  "3.02": "Unregistered sales of equity securities",
  "3.03": "Material modification to rights of security holders",
  "4.01": "Changes in registrant's certifying accountant",
  "4.02": "Non-reliance on previously issued financial statements",
  "5.01": "Changes in control of registrant",
  "5.02": "Departure/appointment of directors or officers",
  "5.03": "Amendments to articles or bylaws; change in fiscal year",
  "5.07": "Submission of matters to a vote of security holders",
  "7.01": "Regulation FD disclosure",
  "8.01": "Other events",
  "9.01": "Financial statements and exhibits",
};

/** 8-K items that a counterparty-risk reviewer would want flagged. */
export const RED_FLAG_ITEMS = new Set(["1.03", "1.05", "2.04", "2.06", "3.01", "4.01", "4.02", "5.01"]);

interface Submissions {
  cik: string;
  name: string;
  tickers: string[];
  exchanges: string[];
  sic: string;
  sicDescription: string;
  stateOfIncorporation: string;
  fiscalYearEnd: string;
  entityType?: string;
  formerNames?: { name: string; from: string; to: string }[];
  addresses?: Record<string, { city?: string; stateOrCountry?: string; street1?: string }>;
  filings: {
    recent: {
      accessionNumber: string[];
      filingDate: string[];
      form: string[];
      primaryDocument: string[];
      items: string[];
    };
  };
}

export async function filings(cik: string, deps: SecDeps, opts: { limit?: number; forms?: string[] } = {}) {
  const c = padCik(cik);
  const s = await getJson<Submissions>(submissionsUrl(c), 3600, deps);
  const r = s.filings.recent;
  const out: any[] = [];
  const forms = opts.forms?.map((f) => f.toUpperCase());
  for (let i = 0; i < r.form.length && out.length < (opts.limit ?? 20); i++) {
    const form = r.form[i]!;
    if (forms && !forms.includes(form.toUpperCase())) continue;
    const acc = r.accessionNumber[i]!;
    const items = (r.items[i] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    out.push({
      form,
      filed: r.filingDate[i],
      accession: acc,
      url: `https://www.sec.gov/Archives/edgar/data/${Number(c)}/${acc.replace(/-/g, "")}/${r.primaryDocument[i]}`,
      ...(items.length ? { items: items.map((it) => ({ item: it, label: EIGHT_K_ITEMS[it] ?? "Other", red_flag: RED_FLAG_ITEMS.has(it) })) } : {}),
    });
  }
  const lastPeriodic = r.form.findIndex((f) => f === "10-K" || f === "10-Q" || f === "20-F" || f === "40-F");
  const lateNotices = r.form.filter((f) => f.startsWith("NT ")).length;
  return {
    company: {
      cik: c,
      name: s.name,
      tickers: s.tickers,
      exchanges: s.exchanges,
      sic: s.sic,
      industry: s.sicDescription,
      state_of_incorporation: s.stateOfIncorporation,
      fiscal_year_end: s.fiscalYearEnd,
      business_address: s.addresses?.business ?? null,
      former_names: (s.formerNames ?? []).map((f) => f.name),
    },
    last_periodic_report: lastPeriodic >= 0 ? { form: r.form[lastPeriodic], filed: r.filingDate[lastPeriodic] } : null,
    late_filing_notices_in_recent: lateNotices,
    filings: out,
    source: submissionsUrl(c),
  };
}

const CONCEPTS: Record<string, string[]> = {
  revenue: ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"],
  net_income: ["NetIncomeLoss", "ProfitLoss"],
  operating_income: ["OperatingIncomeLoss"],
  total_assets: ["Assets"],
  total_liabilities: ["Liabilities"],
  stockholders_equity: ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
  cash: ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"],
  current_assets: ["AssetsCurrent"],
  current_liabilities: ["LiabilitiesCurrent"],
  long_term_debt: ["LongTermDebtNoncurrent", "LongTermDebt"],
  operating_cash_flow: ["NetCashProvidedByUsedInOperatingActivities"],
};

interface FactPoint {
  end: string;
  val: number;
  fy?: number;
  fp?: string;
  form?: string;
  filed?: string;
  frame?: string;
}

export async function financialSnapshot(cik: string, deps: SecDeps) {
  const c = padCik(cik);
  const data = await getJson<{ entityName: string; facts: Record<string, Record<string, { units: Record<string, FactPoint[]> }>> }>(
    factsUrl(c),
    21600,
    deps,
  );
  const gaap = data.facts["us-gaap"] ?? {};
  const metrics: Record<string, { value: number; period_end: string; fiscal_year?: number; form?: string; concept: string } | null> = {};
  for (const [key, concepts] of Object.entries(CONCEPTS)) {
    let best: (FactPoint & { concept: string }) | null = null;
    for (const concept of concepts) {
      const pts = gaap[concept]?.units?.USD ?? [];
      for (const p of pts) {
        if (p.form !== "10-K" && p.form !== "20-F" && p.form !== "40-F") continue;
        if (p.fp && p.fp !== "FY") continue;
        if (!best || p.end > best.end || (p.end === best.end && (p.filed ?? "") > (best.filed ?? ""))) best = { ...p, concept };
      }
    }
    metrics[key] = best ? { value: best.val, period_end: best.end, fiscal_year: best.fy, form: best.form, concept: best.concept } : null;
  }
  const v = (k: string) => metrics[k]?.value;
  const ratio = (a?: number, b?: number) => (a !== undefined && b !== undefined && b !== 0 ? Math.round((a / b) * 100) / 100 : null);
  return {
    company: { cik: c, name: data.entityName },
    annual_metrics_usd: metrics,
    ratios: {
      current_ratio: ratio(v("current_assets"), v("current_liabilities")),
      liabilities_to_assets: ratio(v("total_liabilities"), v("total_assets")),
      net_margin: ratio(v("net_income"), v("revenue")),
    },
    note: "Latest annual (FY) values as tagged in XBRL. Concepts vary by filer; null means not reported under the mapped tags.",
    source: factsUrl(c),
  };
}
