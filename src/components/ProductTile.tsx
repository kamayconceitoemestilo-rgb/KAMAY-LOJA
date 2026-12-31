import type { Product } from '../domain/types';
import { asset } from '../lib/asset';
import { comparePriceOf, formatPrice, imageFor, isAvailable, priceOf, primaryImage } from '../lib/catalog';
import { Link } from '../lib/router';
import { useStore } from '../store/StoreContext';
import { Icon } from './ui';

export function ProductTile({ product }: { product: Product }) {
  const { favorites, toggleFavorite } = useStore();
  const color = product.colors[0].id;
  const front = imageFor(product, 'front', color);
  const back = imageFor(product, 'back', color);
  const primary = primaryImage(product, color); // sem foto da frente, a principal é a das costas
  const price = priceOf(product);
  const compare = comparePriceOf(product);
  const parcelas = product.installments?.count;
  const fav = favorites.includes(product.id);
  return (
    <article className="tile">
      <Link to={`/produto/${product.handle}`} className="tile-media" data-flip={front && back ? '' : undefined}>
        {primary
          ? <img src={asset(primary.url)} alt={primary.alt} loading="lazy" width={600} height={700}
              onError={e => { e.currentTarget.style.opacity = '0'; }} />
          : <span className="tile-placeholder">Foto em breve</span>}
        {front && back && <img className="tile-back" src={asset(back.url)} alt="" loading="lazy" width={600} height={700}
          onError={e => { e.currentTarget.style.display = 'none'; }} />}
      </Link>
      <button className="fav" type="button" aria-pressed={fav} aria-label={`Favoritar ${product.name}`} onClick={() => toggleFavorite(product.id)}>
        <Icon name="heart" filled={fav} />
      </button>
      <h3><Link to={`/produto/${product.handle}`}>{product.name}</Link></h3>
      <p>{isAvailable(product)
        ? <>{compare && <><span className="price-from">de {formatPrice(compare)}</span> por </>}{formatPrice(price)}</>
        : 'Esgotado'}</p>
      {isAvailable(product) && parcelas && parcelas > 1 && (
        <p className="tile-parcelas">ou {parcelas}x de {formatPrice(Math.round(price / parcelas))} sem juros</p>
      )}
    </article>
  );
}
