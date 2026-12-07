/**
 * GLEIF LEI API (free, no key, CC0 data). Docs: https://www.gleif.org/en/lei-data/gleif-api
 */
import { cachedFetch, UpstreamError } from "./http";
import { nameScore } from "./match";

const BASE = "https://api.gleif.org/api/v1";

interface LeiRecord {
  id: string;
  attributes: {
    lei: string;
    entity: {
      legalName: { name: string };
      otherNames?: { name: string }[];
      jurisdiction?: string;
      status?: string;
      legalForm?: { id?: string; other?: string | null };
      legalAddress?: { addressLines?: string[]; city?: string; region?: string; country?: string; postalCode?: string };
      headquartersAddress?: { city?: string; country?: string };
      registeredAs?: string | null;
    };
    registration: { status?: string; initialRegistrationDate?: string; lastUpdateDate?: string; nextRenewalDate?: string };
  };
}

async function get(url: string, fetchImpl?: typeof fetch): Promise<any | null> {
  const res = await cachedFetch(url, { ttlSeconds: 86400, headers: { accept: "application/vnd.api+json" } }, fetchImpl);
  if (res.status === 404) return null;
  if (!res.ok) throw new UpstreamError("gleif", res.status);
  return res.json();
}

function shape(r: LeiRecord) {
  const e = r.attributes.entity;
  const reg = r.attributes.registration;
  return {
    lei: r.attributes.lei ?? r.id,
    legal_name: e.legalName?.name,
    other_names: (e.otherNames ?? []).map((n) => n.name),
    jurisdiction: e.jurisdiction ?? null,
    entity_status: e.status ?? null,
    registered_as: e.registeredAs ?? null,
    legal_address: e.legalAddress ?? null,
    headquarters_country: e.headquartersAddress?.country ?? null,
    registration_status: reg.status ?? null,
    last_updated: reg.lastUpdateDate ?? null,
    next_renewal: reg.nextRenewalDate ?? null,
    lapsed: reg.status === "LAPSED",
    source: `https://search.gleif.org/#/record/${r.attributes.lei ?? r.id}`,
  };
}

export async function leiByCode(lei: string, fetchImpl?: typeof fetch) {
  const d = await get(`${BASE}/lei-records/${encodeURIComponent(lei.toUpperCase())}`, fetchImpl);
  return d?.data ? shape(d.data as LeiRecord) : null;
}

export async function leiSearch(name: string, fetchImpl?: typeof fetch, limit = 5) {
  // filter[fulltext] alone can miss the exact entity (e.g. "Apple Inc" never returns Apple Inc.),
  // so also query the legal/other-name index and merge, de-duplicated by LEI.
  const q = encodeURIComponent(name);
  const [byName, byText] = await Promise.all([
    get(`${BASE}/lei-records?filter[entity.names]=${q}&page[size]=20`, fetchImpl).catch(() => null),
    get(`${BASE}/lei-records?filter[fulltext]=${q}&page[size]=20`, fetchImpl),
  ]);
  const seen = new Set<string>();
  const rows: LeiRecord[] = [...(byName?.data ?? []), ...(byText?.data ?? [])].filter((r: LeiRecord) =>
    seen.has(r.id) ? false : (seen.add(r.id), true),
  );
  return rows
    .map((r) => ({ ...shape(r), match_score: Math.round(nameScore(name, r.attributes.entity.legalName.name) * 1000) / 1000 }))
    .sort((a, b) => b.match_score - a.match_score)
    .slice(0, limit);
}

export async function parents(lei: string, fetchImpl?: typeof fetch) {
  const [direct, ultimate] = await Promise.all([
    get(`${BASE}/lei-records/${lei}/direct-parent`, fetchImpl).catch(() => null),
    get(`${BASE}/lei-records/${lei}/ultimate-parent`, fetchImpl).catch(() => null),
  ]);
  return {
    direct_parent: direct?.data ? shape(direct.data) : null,
    ultimate_parent: ultimate?.data ? shape(ultimate.data) : null,
  };
}
