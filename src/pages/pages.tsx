import { useEffect, useMemo, useState } from 'react';
import type { Catalog, Product } from '../domain/types';
import { asset } from '../lib/asset';
import { comparePriceOf, filterProducts, findVariant, formatPrice, imageFor, isAvailable, priceOf, primaryImage, productsIn, relatedProducts, type Sort } from '../lib/catalog';
import { Link, useRouter } from '../lib/router';
import { useReveal } from '../animations/useReveal';
import { useStore } from '../store/StoreContext';
import { ColorPicker, SizePicker } from '../components/Picker';
import { ProductTile } from '../components/ProductTile';
import { Showroom } from '../components/Showroom';
import { ShippingPanel } from '../components/ShippingPanel';
import { useSelection } from '../components/useSelection';
import { Garment3D } from '../components/Garment3D';
import { Icon } from '../components/ui';

const Grid = ({ items }: { items: Product[] }) =>
  items.length ? <div className="grid">{items.map(p => <ProductTile key={p.id} product={p} />)}</div> : <p className="empty">Nenhuma peça encontrada.</p>;

/** Abas principais da home: clicar troca a arara E a grade, na mesma tela. */
const HOME_TABS = [
  { slug: 'todos', name: 'Todos', blurb: 'Todas as peças da arara.' },
  { slug: 'gospel', name: 'Gospel', blurb: 'Fé que se veste sem precisar explicar.' },
  { slug: 'geek', name: 'Geek', blurb: 'Para quem cresceu entre telas e mundos inventados.' },
  { slug: 'otaku', name: 'Otaku', blurb: 'Referências que só quem assistiu reconhece.' },
  { slug: 'streetwear', name: 'Streetwear', blurb: 'Rua, atitude e identidade: o corte que fala por você.' },
];

export function Home() {
  const { catalog } = useStore();
  useReveal('home');
  const [tab, setTab] = useState('todos');
  const active = HOME_TABS.find(t => t.slug === tab) ?? HOME_TABS[0];
  const items = useMemo(() => {
    const all = [...catalog.products].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return tab === 'todos' ? all : all.filter(p => p.categories.includes(tab));
  }, [catalog, tab]);
  return (
    <>
      <section className="hero">
        <h1>Não siga padrões, <em>crie os seus.</em></h1>
        <p>Streetwear com identidade: gospel, geek e otaku em modelagem tradicional e oversized. Arraste a arara, toque numa peça e veja de perto.</p>
        <a href="#arara" className="btn">Ver a arara</a>
      </section>

      <div id="arara" className="cat-tabs" role="tablist" aria-label="Categorias">
        {HOME_TABS.map(t => (
          <button key={t.slug} type="button" role="tab" aria-selected={tab === t.slug}
            className="cat-tab" data-active={tab === t.slug ? '' : undefined} onClick={() => setTab(t.slug)}>
            {t.name}
          </button>
        ))}
      </div>

      {/* O painel de frete fica FORA do subtree com key={tab}: trocar de
          categoria remonta a arara, mas nunca apaga CEP/resultado do frete. */}
      <div className="arara-layout">
        <div className="arara-main">
          {items.length ? (
            <Showroom key={tab} products={items.slice(0, 12)} title={tab === 'todos' ? 'Showroom KAMAY' : `Arara ${active.name}`} />
          ) : (
            <section className="band empty-cat" aria-label={`Categoria ${active.name}`}>
              <h2>{active.name} está a caminho</h2>
              <p>Ainda não há peças {active.name.toLowerCase()} na arara. Estamos preparando essa coleção — enquanto isso, veja o que já está pendurado.</p>
              <button type="button" className="btn" onClick={() => setTab('todos')}>Ver todas as peças</button>
            </section>
          )}
        </div>
        <ShippingPanel products={catalog.products} />
      </div>

      {items.length > 0 && (
        <section className="band" aria-label={`Produtos ${active.name}`}>
          <div className="band-head"><h2>{active.name}</h2><span className="fine">{items.length} {items.length === 1 ? 'peça' : 'peças'}</span></div>
          <p>{active.blurb}</p>
          <Grid key={tab} items={items} />
        </section>
      )}

      <section className="band manifesto" data-reveal>
        <img className="manifesto-logo" src={asset('/logo/kamay-logo-escura.svg')} alt="Kamay — Conceito em estilo" width={640} height={284} loading="lazy" />
        <h2>Vista sua identidade</h2>
        <p>A KAMAY nasceu para quem não cabe num padrão só: fé, cultura geek, anime e rua na mesma peça, com conceito em cada detalhe — da estampa à tag.</p>
        <p className="pillars"><span>Gospel</span><span>Geek</span><span>Otaku</span><span>Streetwear</span></p>
        <p className="manifesto-links">
          <a className="btn" href="https://www.instagram.com/kamayconceitoemestilo" target="_blank" rel="noreferrer">@kamayconceitoemestilo</a>{' '}
          <Link to="/categoria/oversized" className="link-btn">Ver oversized</Link>{' · '}
          <Link to="/categoria/tradicionais" className="link-btn">Ver tradicionais</Link>
        </p>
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
  const [view, setView] = useState<'front' | 'back'>(() => imageFor(product, 'front', product.colors[0].id) ? 'front' : 'back');
  const front = imageFor(product, 'front', sel.color);
  const back = imageFor(product, 'back', sel.color);
  const primary = primaryImage(product, sel.color);
  useEffect(() => {
    if (view === 'front' && !front && back) setView('back');
    if (view === 'back' && !back && front) setView('front');
  }, [view, front, back]);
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
            <button type="button" aria-pressed={view === 'front'} disabled={!front} onClick={() => setView('front')}
              title={front ? undefined : 'Foto da frente ainda não cadastrada'}>Frente</button>
            <button type="button" aria-pressed={view === 'back'} disabled={!back} onClick={() => setView('back')}>Costas</button>
          </div>
          {primary?.demo && <p className="demo-note">Imagem demonstrativa, não é a foto do produto.</p>}
          {primary?.shared && product.colors.length > 1 && <p className="demo-note">Foto ilustrativa: ainda não há foto desta cor.</p>}
          {!front && back && <p className="demo-note">Estampa nas costas — foto da frente ainda não cadastrada.</p>}
          {detail && <img className="detail" src={asset(detail.url)} alt={detail.alt} loading="lazy" />}
        </div>
        <div className="pdp-info">
          <h1>{product.name}</h1>
          <p className="price">{isAvailable(product)
            ? <>{comparePriceOf(product) && <><span className="price-from">de {formatPrice(comparePriceOf(product)!)}</span> por </>}{formatPrice(price)}</>
            : 'Esgotado'}</p>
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
