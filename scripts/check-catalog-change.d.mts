/** Tipos do script de detecção de mudança do catálogo (implementação em .mjs, sem dependências). */
export declare function canonicalCatalog(products: unknown, categories: unknown): unknown;
export declare function catalogHash(products: unknown, categories: unknown): string;
export declare function apiRootFromEnv(env: Record<string, string | undefined>): string;
export declare function fetchCatalog(
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
): Promise<{ products: unknown[]; categories: unknown[] }>;
export declare function main(
  argv?: string[],
  env?: Record<string, string | undefined>,
  fetchImpl?: typeof fetch,
): Promise<{ changed: boolean; hash: string; products: number; categories: number }>;
