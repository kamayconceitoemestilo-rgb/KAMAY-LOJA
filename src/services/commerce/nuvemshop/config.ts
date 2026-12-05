/** Configuração da Storefront API. Tudo vem do ambiente: nada de endereço ou credencial escrito no código. */
export interface NuvemshopConfig {
  /** Ex.: https://storefront-api.tiendanube.com (a Nuvemshop vai migrar para o domínio da loja: troque só aqui). */
  baseUrl: string;
  /** Ex.: 2026-11 */
  version: string;
  /** Número da loja. Se vazio, usa storeDomain. */
  storeId: string;
  /** Domínio da loja, usado quando não há storeId. Ex.: https://usekamay.com.br */
  storeDomain: string;
  /** Token de servidor. Opcional (sem ele vale o limite público), mas nunca vai ao navegador. */
  token: string;
}

export function configFromEnv(env: Record<string, string | undefined>): NuvemshopConfig {
  return {
    baseUrl: (env.NUVEMSHOP_API_BASE_URL || 'https://storefront-api.tiendanube.com').replace(/\/+$/, ''),
    version: env.NUVEMSHOP_API_VERSION || '2026-11',
    storeId: (env.NUVEMSHOP_STORE_ID || '').trim(),
    storeDomain: (env.NUVEMSHOP_STORE_DOMAIN || '').replace(/\/+$/, ''),
    token: (env.NUVEMSHOP_STOREFRONT_TOKEN || '').trim(),
  };
}

/** Prefixo comum de todas as chamadas. Dois formatos aceitos pela API: por número da loja, ou pelo domínio da loja. */
export function apiRoot(c: NuvemshopConfig): string {
  if (c.storeId) {
    if (!/^\d+$/.test(c.storeId)) throw new Error('NUVEMSHOP_STORE_ID deve conter só números.');
    return `${c.baseUrl}/${c.version}/stores/${c.storeId}`;
  }
  if (c.storeDomain) return `${c.storeDomain}/api/${c.version}`;
  throw new Error('Defina NUVEMSHOP_STORE_ID (ou NUVEMSHOP_STORE_DOMAIN).');
}
