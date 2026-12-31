import { useEffect, useRef, useState } from 'react';
import type { Product } from '../domain/types';
import { asset } from '../lib/asset';
import { comparePriceOf, findVariant, formatPrice, imageFor, isAvailable, priceOf, primaryImage } from '../lib/catalog';
import { Link } from '../lib/router';
import { useStore } from '../store/StoreContext';
import { useRail } from '../animations/useRail';
import { ColorPicker, SizePicker } from './Picker';
import { Garment3D } from './Garment3D';
import { Dialog, Hanger, Icon } from './ui';
import { Ticker } from './Ticker';
import { useSelection } from './useSelection';

/** Peça na arara: de lado; vira de frente quando o mouse chega perto (ou quando está no centro, no toque). */
function Hung({ product, index, onOpen }: { product: Product; index: number; onOpen(): void }) {
  const color = product.colors[0].id;
  // Sem lateral/frente cadastradas, usa a foto que existir (ex.: só costas) — a peça nunca some da arara.
  const primary = primaryImage(product, color);
  const side = imageFor(product, 'side', color) ?? primary;
  const front = primary;
  return (
    <li className="hang" style={{ ['--i' as string]: index }}>
      <button type="button" onClick={onOpen} aria-label={`Ver ${product.name}`}>
        <Hanger side />
        <span className="hang-body">
          {side && <img className="hang-side" src={asset(side.url)} alt="" loading="lazy" draggable={false} />}
          {front && <img className="hang-front" src={asset(front.url)} alt="" loading="lazy" draggable={false} />}
        </span>
        <span className="hang-name">{product.name}</span>
        <span className="hang-price">{isAvailable(product) ? formatPrice(priceOf(product)) : 'Esgotado'}</span>
      </button>
    </li>
  );
}

function Focus({ product, onClose }: { product: Product; onClose(): void }) {
  const sel = useSelection(product);
  const { favorites, toggleFavorite } = useStore();
  const [side, setSide] = useState<'front' | 'back'>(() => imageFor(product, 'front', product.colors[0].id) ? 'front' : 'back');
  const [zoom, setZoom] = useState(1);
  const [wipe, setWipe] = useState(0);
  const [stock, setStock] = useState(false);
  const front = imageFor(product, 'front', sel.color);
  const back = imageFor(product, 'back', sel.color);
  const primary = primaryImage(product, sel.color);
  const compare = comparePriceOf(product);
  const fav = favorites.includes(product.id);

  useEffect(() => { setSide(imageFor(product, 'front', product.colors[0].id) ? 'front' : 'back'); setStock(false); }, [product.id]); // eslint-disable-line
  // Lado selecionado sem foto (ex.: trocou de cor): volta para o lado que existe.
  useEffect(() => {
    if (side === 'front' && !front && back) setSide('back');
    if (side === 'back' && !back && front) setSide('front');
  }, [side, front, back]);

  return (
    <div className="focus">
      <button className="focus-close" type="button" onClick={onClose} aria-label="Fechar"><Icon name="close" /></button>
      <div className="focus-stage" key={wipe} data-wipe={wipe ? '' : undefined}>
        <Garment3D front={front} back={back} side={side} zoom={zoom} onSideChange={setSide} />
        <div className="focus-tools">
          <button type="button" aria-label="Aproximar" onClick={() => setZoom(z => Math.min(1.6, +(z + 0.2).toFixed(1)))}>+</button>
          <button type="button" aria-label="Afastar" onClick={() => setZoom(z => Math.max(0.8, +(z - 0.2).toFixed(1)))}>−</button>
        </div>
        {primary?.demo && <p className="demo-note">Imagem demonstrativa</p>}
        {primary?.shared && product.colors.length > 1 && <p className="demo-note">Foto ilustrativa: ainda não há foto desta cor</p>}
        {!front && back && <p className="demo-note">Estampa nas costas — foto da frente ainda não cadastrada</p>}
      </div>
      <div className="focus-info">
        <div className="seg" role="group" aria-label="Lado da peça">
          <button type="button" aria-pressed={side === 'front'} disabled={!front} onClick={() => setSide('front')}
            title={front ? undefined : 'Foto da frente ainda não cadastrada'}>Frente</button>
          <button type="button" aria-pressed={side === 'back'} disabled={!back} onClick={() => setSide('back')}
            title={back ? undefined : 'Foto das costas ainda não cadastrada'}>Costas</button>
        </div>
        <h2>{product.name}</h2>
        <p className="price">{isAvailable(product)
          ? <>{compare && <><span className="price-from">de {formatPrice(compare)}</span> por </>}{formatPrice(priceOf(product))}</>
          : 'Esgotado'}</p>
        <div className="tags" role="group" aria-label="Cores">
          {product.colors.map((c, i) => (
            <button key={c.id} type="button" className="tag" style={{ ['--i' as string]: i }} aria-pressed={c.id === sel.color}
              onClick={() => { if (c.id !== sel.color) { sel.setColor(c.id); setWipe(w => w + 1); } }}>
              <span className="dot" style={{ background: c.hex }} />{c.name}
            </button>
          ))}
        </div>
        <SizePicker product={product} color={sel.color} value={sel.size} onChange={sel.setSize} />
        <div className="actions">
          <button type="button" className="btn" onClick={() => { if (sel.buy()) onClose(); }}>Adicionar à sacola</button>
          <button type="button" className="icon-btn" aria-pressed={fav} aria-label="Favoritar" onClick={() => toggleFavorite(product.id)}><Icon name="heart" filled={fav} /></button>
        </div>
        <p className="msg" role="status">{sel.message}</p>
        <button type="button" className="link-btn" aria-expanded={stock} onClick={() => setStock(s => !s)}>Ver disponibilidade</button>
        {stock && (
          <ul className="stock">
            {product.colors.map(c => (
              <li key={c.id}><strong>{c.name}</strong> {product.sizes.map(s => {
                const v = findVariant(product, c.id, s);
                return <span key={s} data-off={!v?.available ? '' : undefined}>{s}{v?.available ? '' : ' (esgotado)'}</span>;
              })}</li>
            ))}
          </ul>
        )}
        <Link className="more" to={`/produto/${product.handle}`} onClick={onClose}>Ver página completa →</Link>
      </div>
    </div>
  );
}

export function Showroom({ products, title = 'Showroom' }: { products: Product[]; title?: string }) {
  const rail = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState<string | null>(null);
  useRail(rail, products.length);
  const product = products.find(p => p.id === open);
  return (
    <section className="showroom" aria-label={title}>
      <div className="showroom-head">
        <h2>{title}</h2>
        <p>Arraste a arara. Toque numa peça para ver de frente.</p>
      </div>
      <div className="rack">
        <ul ref={rail} className="rail">
          {products.map((p, i) => <Hung key={p.id} product={p} index={i} onOpen={() => setOpen(p.id)} />)}
        </ul>
        <div className="bar" aria-hidden="true" />
      </div>
      <Ticker />
      <Dialog open={!!product} onClose={() => setOpen(null)} className="focus-dialog" label={product?.name ?? 'Peça'}>
        {product && <Focus product={product} onClose={() => setOpen(null)} />}
      </Dialog>
    </section>
  );
}
