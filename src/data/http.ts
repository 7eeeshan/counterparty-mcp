/** Fetch with Cloudflare edge caching + timeout. Upstream data is public, so caching is safe. */
export async function cachedFetch(
  url: string,
  init: RequestInit & { ttlSeconds: number; timeoutMs?: number },
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const { ttlSeconds, timeoutMs, ...rest } = init;
  const res = await fetchImpl(url, {
    ...rest,
    signal: AbortSignal.timeout(timeoutMs ?? 20_000),
    // Cloudflare-specific: cache at the edge. Ignored outside Workers.
    cf: { cacheTtl: ttlSeconds, cacheEverything: true },
  } as RequestInit);
  return res;
}

export class UpstreamError extends Error {
  constructor(public source: string, public status: number, msg?: string) {
    super(msg ?? `${source} returned HTTP ${status}`);
  }
}
