import { apiRoot, type NuvemshopConfig } from './config';

export class StorefrontError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly retryAfter = 0) {
    super(`Storefront API ${status} ${code}: ${message}`);
    this.name = 'StorefrontError';
  }
}

export type Fetch = typeof fetch;
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** Cliente fino. Envia o token apenas daqui (servidor); repete leituras limitadas por taxa. */
export function createClient(config: NuvemshopConfig, fetchImpl: Fetch = fetch, wait: (ms: number) => Promise<void> = sleep) {
  const root = apiRoot(config);

  async function request<T>(method: string, path: string, opts: { query?: Record<string, string | number>; body?: string; headers?: Record<string, string>; retries?: number } = {}): Promise<T> {
    const url = new URL(root + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { accept: 'application/json', ...opts.headers };
    if (config.token) headers.authorization = `Bearer ${config.token}`;
    if (opts.body !== undefined) headers['content-type'] = 'application/json';

    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(url, { method, headers, body: opts.body, signal: AbortSignal.timeout(10_000) });
      if (res.ok) return (await res.json()) as T;
      const err = ((await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null)?.error;
      const retryAfter = Math.min(Number(res.headers.get('retry-after')) || 1, 5);
      if (res.status === 429 && attempt < (opts.retries ?? 2)) { await wait(retryAfter * 1000); continue; }
      throw new StorefrontError(res.status, err?.code ?? 'unknown', err?.message ?? res.statusText, retryAfter);
    }
  }

  return {
    get: <T>(path: string, query?: Record<string, string | number>) => request<T>('GET', path, { query }),
    post: <T>(path: string, body?: string, headers?: Record<string, string>) => request<T>('POST', path, { body: body ?? '{}', headers }),
  };
}
export type Client = ReturnType<typeof createClient>;
