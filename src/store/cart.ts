/** Sacola e favoritos. Lógica pura + persistência. A sacola vive no navegador; a Nuvemshop recebe só no checkout. */
import type { CartLine, Product, Variant } from '../domain/types';

export const MAX_PER_LINE = 10;

export function maxFor(v: Variant): number {
  if (!v.available) return 0;
  return Math.min(MAX_PER_LINE, v.stock ?? MAX_PER_LINE);
}

export function indexVariants(products: Product[]) {
  const map = new Map<string, { product: Product; variant: Variant }>();
  for (const product of products) for (const variant of product.variants) map.set(variant.id, { product, variant });
  return map;
}

export function addLine(lines: CartLine[], line: CartLine, max: number): CartLine[] {
  const current = lines.find(l => l.variantId === line.variantId);
  const quantity = Math.min(max, (current?.quantity ?? 0) + line.quantity);
  if (quantity <= 0) return lines;
  return current
    ? lines.map(l => (l === current ? { ...l, quantity } : l))
    : [...lines, { ...line, quantity }];
}

export function setQuantity(lines: CartLine[], variantId: string, quantity: number, max: number): CartLine[] {
  if (quantity <= 0) return lines.filter(l => l.variantId !== variantId);
  return lines.map(l => (l.variantId === variantId ? { ...l, quantity: Math.min(max, quantity) } : l));
}

export function subtotal(lines: CartLine[], index: ReturnType<typeof indexVariants>): number {
  return lines.reduce((sum, l) => sum + (index.get(l.variantId)?.variant.price ?? 0) * l.quantity, 0);
}

/** Descarta dados corrompidos ou de variantes que deixaram de existir. */
export function sanitize(raw: unknown, index: ReturnType<typeof indexVariants>): CartLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((l: any) => {
    const hit = typeof l?.variantId === 'string' ? index.get(l.variantId) : undefined;
    const quantity = Math.min(Math.floor(Number(l?.quantity)), hit ? maxFor(hit.variant) : 0);
    return hit && quantity > 0 ? [{ variantId: hit.variant.id, productId: hit.product.id, quantity }] : [];
  });
}
