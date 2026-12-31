/**
 * Adaptador Nuvemshop (Storefront API, versão do esquema em docs/storefront-api.openapi.json).
 * Roda SÓ no servidor ou no build: o token nunca vai ao navegador (a API recusa token vindo de navegador).
 *
 * Catálogo: GET /products e /categories, paginados. Checkout: POST /carts, POST /carts/{id}/line-items (um por vez),
 * POST /carts/{id}/checkout. A sacola do cliente fica no navegador; o carrinho da Nuvemshop só é criado ao finalizar.
 *
 * Token é OPCIONAL: catálogo, imagens e frete funcionam pela API pública sem token (verificado contra a
 * loja real em 2026-12-31). Em produção ele é recomendado só pelo limite maior no checkout — e, se usado,
 * vive apenas em variável de ambiente do servidor/Netlify, nunca no navegador nem no código.
 */
import { isIP } from 'node:net';
import type { Catalog, CheckoutRequest, CheckoutResult } from '../../../domain/types';
import { categoryConfig } from '../../../data/categories.config';
import { collectionConfig } from '../../../data/collections.config';
import type { CheckoutContext, CommerceProvider } from '../CommerceProvider';
import { createClient, StorefrontError, type Fetch } from './client';
import type { NuvemshopConfig } from './config';
import { mapProduct, normalizeCategory, type ApiCategory, type ApiProduct } from './mapper';

interface Page<T> { data: T[]; pagination: { page: number; total_pages: number } }
interface CartResponse { cart: { id: string } }

const PRODUCT_FIELDS = 'id,name,description,handle,attributes,variants,images,categories,created_at';
const MAX_LINES = 30;
const MAX_QTY = 10;
const ID = /^\d{1,18}$/;

export function friendlyReason(e: unknown): string {
  if (e instanceof StorefrontError) {
    if (e.code === 'product_not_found') return 'Uma das peças deixou de estar disponível. Atualize a sacola e tente de novo.';
    if (e.code === 'price_unavailable' || e.code === 'kit_not_supported') return 'Uma das peças não pode ser comprada agora. Remova-a da sacola e tente de novo.';
    if (e.status === 409) return 'Há um pagamento em andamento para esta sacola. Conclua-o ou aguarde alguns minutos.';
    if (e.status === 429) return 'Muitas pessoas comprando agora. Tente de novo em alguns segundos.';
  }
  return 'Não foi possível abrir o checkout. Sua sacola está salva; tente novamente em instantes.';
}

export function createNuvemshopProvider(config: NuvemshopConfig, fetchImpl: Fetch = fetch, wait?: (ms: number) => Promise<void>): CommerceProvider {
  const api = () => createClient(config, fetchImpl, wait);

  async function all<T>(path: string, query: Record<string, string | number>): Promise<T[]> {
    const client = api(), out: T[] = [];
    for (let page = 1; page <= 50; page++) {
      const res = await client.get<Page<T>>(path, { ...query, page, per_page: 200 });
      out.push(...res.data);
      if (page >= res.pagination.total_pages) break;
    }
    return out;
  }

  return {
    name: 'nuvemshop',

    async getCatalog(): Promise<Catalog> {
      const [rawProducts, rawCategories] = await Promise.all([
        all<ApiProduct>('/products', { fields: PRODUCT_FIELDS }),
        all<ApiCategory>('/categories', { fields: 'id,name,handle,description' }),
      ]);
      const products = rawProducts.flatMap(p => {
        const mapped = mapProduct(p);
        if (!mapped) console.warn(`[nuvemshop] produto "${p.handle}" omitido: opções (cor/tamanho) em formato inesperado ou sem variações.`);
        return mapped ? [mapped] : [];
      });
      // Handles da loja vêm com sufixo ("gospel-5gngd") e grafias próprias ("STREEWEAR",
      // "OTAKU / GEEK"): normaliza antes de comparar com os slugs do site.
      const existing = new Set(rawCategories.flatMap(normalizeCategory));
      return {
        demo: false,
        products,
        // Só as categorias editoriais que existem na loja; imagens são resolvidas no build.
        categories: categoryConfig.filter(c => existing.has(c.slug)).map(c => ({ ...c, image: '' })),
        collections: collectionConfig.filter(c => c.rule.type !== 'collection' || existing.has(c.slug)),
      };
    },

    async createCheckout(request: CheckoutRequest, context: CheckoutContext = {}): Promise<CheckoutResult> {
      const lines = request?.lines;
      if (!Array.isArray(lines) || !lines.length || lines.length > MAX_LINES
        || lines.some(l => !ID.test(String(l?.productId)) || !ID.test(String(l?.variantId)) || !Number.isInteger(l?.quantity) || l.quantity < 1 || l.quantity > MAX_QTY))
        return { ok: false, reason: 'Sacola inválida. Atualize a página e tente de novo.' };

      try {
        const client = api();
        const { cart } = await client.post<CartResponse>('/carts');
        const base = `/carts/${encodeURIComponent(cart.id)}`;
        // A API aplica as escritas de um carrinho uma a uma: enviamos em sequência, nunca em paralelo.
        for (const l of lines)
          await client.post(`${base}/line-items`, `{"product_id":${l.productId},"variant_id":${l.variantId},"quantity":${l.quantity}}`);

        const headers: Record<string, string> = {};
        if (context.cookie) headers.cookie = context.cookie;
        if (config.token && context.buyerIp && isIP(context.buyerIp)) headers['x-linkedstore-buyer-ip'] = context.buyerIp;
        const { checkout_url } = await client.post<{ checkout_url: string }>(`${base}/checkout`, undefined, headers);

        const url = new URL(checkout_url);
        if (url.protocol !== 'https:') throw new Error('checkout_url não é https');
        return { ok: true, url: url.href };
      } catch (e) {
        console.error('[nuvemshop] checkout falhou:', e instanceof StorefrontError ? `${e.status} ${e.code}` : (e as Error).message);
        return { ok: false, reason: friendlyReason(e) };
      }
    },
  };
}
