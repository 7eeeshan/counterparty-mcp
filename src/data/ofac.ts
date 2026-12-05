/**
 * OFAC SDN list screening using the U.S. Treasury's public files (public domain, no license fee).
 * Source: https://sanctionslist.ofac.treas.gov/Home/static/sdn.html
 *   SDN.CSV columns: ent_num, SDN_Name, SDN_Type, Program, Title, Call_Sign, Vess_type, Tonnage, GRT, Vess_flag, Vess_owner, Remarks
 *   ALT.CSV columns: ent_num, alt_num, alt_type, alt_name, alt_remarks
 * Files have no header row and use "-0-" for empty fields.
 *
 * The parsed index is kept in isolate memory and refreshed every 6 hours, so most calls do zero upstream I/O.
 */
import { cachedFetch, UpstreamError } from "./http";
import { nameScore, normalizeName } from "./match";

export const SDN_URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV";
export const ALT_URL = "https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ALT.CSV";
const REFRESH_MS = 6 * 3600 * 1000;

export interface SdnEntry {
  id: string;
  name: string;
  type: string; // "individual" | "vessel" | "aircraft" | "" (entity)
  programs: string[];
  remarks: string;
  aliases: string[];
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    if (row.some((f) => f.trim() !== "")) rows.push(row);
  }
  return rows;
}

const clean = (s: string | undefined) => (s && s.trim() !== "-0-" ? s.trim() : "");

export function buildIndex(sdnCsv: string, altCsv: string): SdnEntry[] {
  const byId = new Map<string, SdnEntry>();
  for (const r of parseCsv(sdnCsv)) {
    const id = clean(r[0]);
    if (!id || !/^\d+$/.test(id)) continue;
    byId.set(id, {
      id,
      name: clean(r[1]),
      type: clean(r[2]),
      programs: clean(r[3])
        .split(/[\]\[;]+/)
        .map((p) => p.trim())
        .filter(Boolean),
      remarks: clean(r[11]),
      aliases: [],
    });
  }
  for (const r of parseCsv(altCsv)) {
    const e = byId.get(clean(r[0]));
    const alt = clean(r[3]);
    if (e && alt) e.aliases.push(alt);
  }
  return [...byId.values()];
}

let cache: { at: number; entries: SdnEntry[]; normalized: { e: SdnEntry; names: string[] }[] } | null = null;

export async function loadSdn(fetchImpl: typeof fetch = fetch, now = Date.now()) {
  if (cache && now - cache.at < REFRESH_MS) return cache;
  const [s, a] = await Promise.all([
    cachedFetch(SDN_URL, { ttlSeconds: 21600 }, fetchImpl),
    cachedFetch(ALT_URL, { ttlSeconds: 21600 }, fetchImpl),
  ]);
  if (!s.ok) throw new UpstreamError("ofac_sdn", s.status);
  if (!a.ok) throw new UpstreamError("ofac_alt", a.status);
  const entries = buildIndex(await s.text(), await a.text());
  if (entries.length < 1000 && !(globalThis as any).__TEST__) {
    // Guard against truncated/garbled downloads silently producing "no match".
    throw new UpstreamError("ofac_sdn", 502, `SDN list looked truncated (${entries.length} rows)`);
  }
  cache = {
    at: now,
    entries,
    normalized: entries.map((e) => ({ e, names: [e.name, ...e.aliases] })),
  };
  return cache;
}

export function _resetSdnCache() {
  cache = null;
}

export interface SanctionsHit {
  sdn_id: string;
  matched_name: string;
  primary_name: string;
  score: number;
  type: string;
  programs: string[];
  remarks: string;
  source_url: string;
}

export async function screen(
  name: string,
  opts: { threshold?: number; type?: "entity" | "individual" | "any"; fetchImpl?: typeof fetch } = {},
) {
  const threshold = opts.threshold ?? 0.88;
  const idx = await loadSdn(opts.fetchImpl);
  const qn = normalizeName(name);
  const hits: SanctionsHit[] = [];
  for (const { e, names } of idx.normalized) {
    if (opts.type === "entity" && e.type !== "") continue;
    if (opts.type === "individual" && e.type !== "individual") continue;
    let best = 0;
    let bestName = "";
    for (const n of names) {
      const s = nameScore(qn, n);
      if (s > best) {
        best = s;
        bestName = n;
      }
    }
    if (best >= threshold) {
      hits.push({
        sdn_id: e.id,
        matched_name: bestName,
        primary_name: e.name,
        score: Math.round(best * 1000) / 1000,
        type: e.type || "entity",
        programs: e.programs,
        remarks: e.remarks.slice(0, 500),
        source_url: `https://sanctionssearch.ofac.treas.gov/Details.aspx?id=${e.id}`,
      });
    }
  }
  hits.sort((x, y) => y.score - x.score);
  return { list_size: idx.entries.length, list_loaded_at: new Date(idx.at).toISOString(), hits: hits.slice(0, 10) };
}
