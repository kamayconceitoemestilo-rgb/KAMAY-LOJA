import { useMemo, useState } from 'react';
import type { Catalog, Product } from '../domain/types';
import { asset } from '../lib/asset';
import { filterProducts, findVariant, formatPrice, imageFor, isAvailable, priceOf, productsIn, relatedProducts, type Sort } from '../lib/catalog';
import { Link, useRouter } from '../lib/router';
import { useReveal } from '../animations/useReveal';
import { useStore } from '../store/StoreContext';
import { ColorPicker, SizePicker } from '../components/Picker';
import { ProductTile } from '../components/ProductTile';
import { Showroom } from '../components/Showroom';
import { useSelection } from '../components/useSelection';
import { Garment3D } from '../components/Garment3D';
import { Icon } from '../components/ui';

const Grid = ({ items }: { items: Product[] }) =>
  items.length ? <div className="grid">{items.map(p => <ProductTile key={p.id} product={p} />)}</div> : <p className="empty">Nenhuma peça encontrada.</p>;

export function Home() {
  const { catalog } = useStore();
  useReveal('home');
  const rack = useMemo(() => [...catalog.products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12), [catalog]);
  return (
    <>
      <section className="hero">
        <p className="eyebrow">conceito em estilo</p>
        <h1>Vista sua identidade.</h1>
        <p>Geek, gospel e otaku em modelagem tradicional e oversized.</p>
        <Link to="/loja" className="btn">Ver a loja</Link>
      </section>
      <Showroom products={rack} title="Showroom KAMAY" />
      {catalog.collections.map(c => {
        const items = productsIn(catalog, c);
        return items.length ? (
          <section key={c.slug} className="band" data-reveal>
            <div className="band-head"><h2>{c.title}</h2><Link to={`/colecao/${c.slug}`}>Ver tudo →</Link></div>
            <p>{c.blurb}</p><Grid items={items} />
          </section>
        ) : null;
      })}
      <section className="band cats" data-reveal>
        <h2>Categorias</h2>
        <ul>{catalog.categories.map(c => (
          <li key={c.slug}><Link to={`/categoria/${c.slug}`}>
            {c.image && <img src={asset(c.image)} alt="" loading="lazy" width={300} height={450} />}
            <strong>{c.name}</strong><span>{c.blurb}</span>
          </Link></li>
        ))}</ul>
      </section>
    </>
  );
}

export function Shop({ category, title, blurb, fixed }: { category?: string; title?: string; blurb?: string; fixed?: Product[] }) {
  const { catalog } = useStore();
  const { search, navigate, path } = useRouter();
  const params = new URLSearchParams(search);
  const q = params.get('q') ?? '';
  const sort = (params.get('ordem') as Sort) || 'novidades';
  const size = params.get('tamanho') ?? '';
  const set = (k: string, v: string) => {
    const p = new URLSearchParams(search);
    if (v) p.set(k, v); else p.delete(k);
    const s = p.toString();
    navigate(path + (s ? `?${s}` : ''), true);
  };
  const base = fixed ?? catalog.products;
  const items = filterProducts(base, { q, category, size: size || undefined, sort });
  const sizes = [...new Set(catalog.products.flatMap(p => p.sizes))];
  return (
    <section className="band shop">
      <h1>{title ?? (q ? `Busca: ${q}` : 'Loja')}</h1>
      {blurb && <p>{blurb}</p>}
      <div className="filters">
        <label>Ordenar <select value={sort} onChange={e => set('ordem', e.target.value)}>
          <option value="novidades">Novidades</option><option value="menor-preco">Menor preço</option><option value="maior-preco">Maior preço</option>
        </select></label>
        <label>Tamanho <select value={size} onChange={e => set('tamanho', e.target.value)}>
          <option value="">Todos</option>{sizes.map(s => <option key={s}>{s}</option>)}
        </select></label>
        <span>{items.length} {items.length === 1 ? 'peça' : 'peças'}</span>
      </div>
      <Grid items={items} />
    </section>
  );
}

export function ProductPage({ product }: { product: Product }) {
  const sel = useSelection(product);
  const { catalog, favorites, toggleFavorite } = useStore();
  const [view, setView] = useState<'front' | 'back'>('front');
  const front = imageFor(product, 'front', sel.color) ?? product.images[0];
  const back = imageFor(product, 'back', sel.color);
  const detail = imageFor(product, 'detail', sel.color);
  const fav = favorites.includes(product.id);
  const related = relatedProducts(catalog.products, product);
  const price = sel.variant?.price ?? priceOf(product);
  return (
    <>
      <nav className="crumbs" aria-label="Você está em"><Link to="/">Início</Link> / <Link to="/loja">Loja</Link> / {product.name}</nav>
      <section className="pdp">
        <div className="pdp-media">
          <Garment3D front={front} back={back} side={view} onSideChange={setView} />
          <div className="seg" role="group" aria-label="Lado da peça">
            <button type="button" aria-pressed={view === 'front'} onClick={() => setView('front')}>Frente</button>
            <button type="button" aria-pressed={view === 'back'} disabled={!back} onClick={() => setView('back')}>Costas</button>
          </div>
          {front.demo && <p className="demo-note">Imagem demonstrativa, não é a foto do produto.</p>}
          {front.shared && product.colors.length > 1 && <p className="demo-note">Foto ilustrativa: ainda não há foto desta cor.</p>}
          {detail && <img className="detail" src={asset(detail.url)} alt={detail.alt} loading="lazy" />}
        </div>
        <div className="pdp-info">
          <h1>{product.name}</h1>
          <p className="price">{isAvailable(product) ? formatPrice(price) : 'Esgotado'}</p>
          <p>{product.description}</p>
          <ColorPicker product={product} value={sel.color} onChange={sel.setColor} />
          <SizePicker product={product} color={sel.color} value={sel.size} onChange={sel.setSize} />
          <div className="actions">
            <button type="button" className="btn" onClick={() => sel.buy()}>Adicionar à sacola</button>
            <button type="button" className="icon-btn" aria-pressed={fav} aria-label="Favoritar" onClick={() => toggleFavorite(product.id)}><Icon name="heart" filled={fav} /></button>
          </div>
          <p className="msg" role="status">{sel.message}</p>
          <p className="fine">Modelagem {product.fit}. Tabela de medidas e composição conforme cadastro na loja.</p>
        </div>
      </section>
      {related.length > 0 && <section className="band"><h2>Combina com</h2><Grid items={related} /></section>}
    </>
  );
}

export function Favorites() {
  const { catalog, favorites } = useStore();
  return <section className="band shop"><h1>Favoritos</h1>
    <Grid items={catalog.products.filter(p => favorites.includes(p.id))} />
  </section>;
}

export function NotFound() {
  return <section className="band"><h1>Página não encontrada</h1><p><Link to="/" className="btn">Voltar ao início</Link></p></section>;
}

/** Resolve a rota para página e metadados (usado no cliente e na geração estática). */
export function resolve(path: string, catalog: Catalog): { title: string; description: string; node: () => React.ReactNode } {
  const brand = 'KAMAY — conceito em estilo';
  const seg = path.split('/').filter(Boolean);
  if (seg.length === 0) return { title: brand, description: 'Camisetas geek, gospel e otaku, tradicionais e oversized.', node: () => <Home /> };
  if (seg[0] === 'loja' && seg.length === 1) return { title: `Loja | ${brand}`, description: 'Todas as peças KAMAY.', node: () => <Shop /> };
  if (seg[0] === 'favoritos') return { title: `Favoritos | ${brand}`, description: 'Suas peças favoritas.', node: () => <Favorites /> };
  if (seg[0] === 'categoria' && seg[1]) {
    const c = catalog.categories.find(x => x.slug === seg[1]);
    if (c) return { title: `${c.name} | ${brand}`, description: c.blurb, node: () => <Shop key={c.slug} category={c.slug} title={c.name} blurb={c.blurb} /> };
  }
  if (seg[0] === 'colecao' && seg[1]) {
    const c = catalog.collections.find(x => x.slug === seg[1]);
    if (c) return { title: `${c.title} | ${brand}`, description: c.blurb, node: () => <Shop key={c.slug} title={c.title} blurb={c.blurb} fixed={productsIn(catalog, c)} /> };
  }
  if (seg[0] === 'produto' && seg[1]) {
    const p = catalog.products.find(x => x.handle === seg[1]);
    if (p) return { title: `${p.name} | ${brand}`, description: p.description.slice(0, 150), node: () => <ProductPage key={p.id} product={p} /> };
  }
  return { title: `Não encontrada | ${brand}`, description: '', node: () => <NotFound /> };
}

export function routes(catalog: Catalog): string[] {
  return ['/', '/loja', '/favoritos',
    ...catalog.categories.map(c => `/categoria/${c.slug}`),
    ...catalog.collections.map(c => `/colecao/${c.slug}`),
    ...catalog.products.map(p => `/produto/${p.handle}`)];
}
