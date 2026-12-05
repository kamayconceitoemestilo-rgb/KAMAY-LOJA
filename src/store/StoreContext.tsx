import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CartLine, Catalog } from '../domain/types';
import { addLine, indexVariants, maxFor, sanitize, setQuantity, subtotal } from './cart';

const CART_KEY = 'kamay:sacola:v1';
const FAV_KEY = 'kamay:favoritos:v1';

const read = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* modo privado */ } };

interface Store {
  catalog: Catalog;
  index: ReturnType<typeof indexVariants>;
  lines: CartLine[];
  count: number;
  total: number;
  favorites: string[];
  bagOpen: boolean;
  setBagOpen(open: boolean): void;
  add(variantId: string, quantity?: number): boolean;
  update(variantId: string, quantity: number): void;
  toggleFavorite(productId: string): void;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ catalog, children }: { catalog: Catalog; children: ReactNode }) {
  const index = useMemo(() => indexVariants(catalog.products), [catalog]);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);

  // Lê o armazenamento só depois da hidratação, e acompanha outras abas.
  useEffect(() => {
    const load = () => {
      setLines(sanitize(read(CART_KEY), index));
      const fav = read(FAV_KEY);
      setFavorites(Array.isArray(fav) ? fav.filter((x): x is string => typeof x === 'string') : []);
      setReady(true);
    };
    load();
    window.addEventListener('storage', load);
    return () => window.removeEventListener('storage', load);
  }, [index]);

  useEffect(() => { if (ready) write(CART_KEY, lines); }, [lines, ready]);
  useEffect(() => { if (ready) write(FAV_KEY, favorites); }, [favorites, ready]);

  const add = useCallback((variantId: string, quantity = 1) => {
    const hit = index.get(variantId);
    if (!hit) return false;
    const max = maxFor(hit.variant);
    const have = lines.find(l => l.variantId === variantId)?.quantity ?? 0;
    if (have >= max) return false;
    setLines(ls => addLine(ls, { variantId, productId: hit.product.id, quantity }, max));
    return true;
  }, [index, lines]);

  const update = useCallback((variantId: string, quantity: number) => {
    const hit = index.get(variantId);
    setLines(ls => setQuantity(ls, variantId, quantity, hit ? maxFor(hit.variant) : 0));
  }, [index]);

  const toggleFavorite = useCallback((id: string) =>
    setFavorites(f => (f.includes(id) ? f.filter(x => x !== id) : [...f, id])), []);

  const value: Store = {
    catalog, index, lines, favorites, bagOpen, setBagOpen, add, update, toggleFavorite,
    count: lines.reduce((n, l) => n + l.quantity, 0),
    total: subtotal(lines, index),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
