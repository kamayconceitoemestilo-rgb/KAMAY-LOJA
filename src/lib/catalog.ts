import type { Catalog, Collection, Product, Variant, View } from '../domain/types';

export type Sort = 'novidades' | 'menor-preco' | 'maior-preco';
export interface Filters { q?: string; category?: string; size?: string; maxPrice?: number; sort?: Sort }

export const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const priceOf = (p: Product) => (p.variants.length ? Math.min(...p.variants.map(v => v.price)) : 0);

/** Preço regular riscado ("de R$ X") da variante mais barata, quando há promoção. */
export const comparePriceOf = (p: Product): number | undefined =>
  p.variants.find(v => v.price === priceOf(p))?.compareAtPrice;
export const isAvailable = (p: Product) => p.variants.some(v => v.available);

export const formatPrice = (cents: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100).replace(/ /g, ' ');

export function filterProducts(products: Product[], f: Filters): Product[] {
  const terms = normalize(f.q ?? '').split(/\s+/).filter(Boolean);
  const out = products.filter(p => {
    if (f.category && !p.categories.includes(f.category)) return false;
    if (f.size && !p.variants.some(v => v.size === f.size && v.available)) return false;
    if (f.maxPrice && priceOf(p) > f.maxPrice) return false;
    const haystack = normalize([p.name, p.description, ...p.categories, ...p.collections, p.fit].join(' '));
    return terms.every(t => haystack.includes(t));
  });
  const sort = f.sort ?? 'novidades';
  return out.sort((a, b) =>
    sort === 'menor-preco' ? priceOf(a) - priceOf(b)
    : sort === 'maior-preco' ? priceOf(b) - priceOf(a)
    : b.createdAt.localeCompare(a.createdAt));
}

export function productsIn(catalog: Catalog, c: Collection): Product[] {
  const rule = c.rule;
  if (rule.type === 'newest') return filterProducts(catalog.products, { sort: 'novidades' }).slice(0, rule.limit);
  if (rule.type === 'bestsellers')
    return catalog.products.filter(p => p.salesRank !== undefined)
      .sort((a, b) => a.salesRank! - b.salesRank!).slice(0, rule.limit);
  return catalog.products.filter(p => p.collections.includes(c.slug));
}

export function relatedProducts(products: Product[], p: Product, limit = 4): Product[] {
  const score = (o: Product) =>
    o.collections.filter(c => p.collections.includes(c)).length * 3 +
    o.categories.filter(c => p.categories.includes(c)).length;
  return products.filter(o => o.id !== p.id).sort((a, b) => score(b) - score(a)).slice(0, limit);
}

/** Nunca devolve imagem de outro lado: sem foto das costas, não há costas. */
export const imageFor = (p: Product, view: View, colorId: string) =>
  p.images.find(i => i.view === view && i.colorId === colorId);

/** Foto principal da cor: frente, se houver; senão a que existir (ex.: só costas, quando a
 * estampa é nas costas) — a vista continua sendo a real, nada é reetiquetado. */
export const primaryImage = (p: Product, colorId: string) =>
  imageFor(p, 'front', colorId) ?? p.images.find(i => i.colorId === colorId) ?? p.images[0];

export const findVariant = (p: Product, colorId: string, size: string): Variant | undefined =>
  p.variants.find(v => v.colorId === colorId && v.size === size);
