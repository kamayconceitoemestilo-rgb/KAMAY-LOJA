import type { Product } from '../domain/types';
import { asset } from '../lib/asset';
import { formatPrice, imageFor, isAvailable, priceOf } from '../lib/catalog';
import { Link } from '../lib/router';
import { useStore } from '../store/StoreContext';
import { Icon } from './ui';

export function ProductTile({ product }: { product: Product }) {
  const { favorites, toggleFavorite } = useStore();
  const color = product.colors[0].id;
  const front = imageFor(product, 'front', color);
  const back = imageFor(product, 'back', color);
  const fav = favorites.includes(product.id);
  return (
    <article className="tile">
      <Link to={`/produto/${product.handle}`} className="tile-media" data-flip={back ? '' : undefined}>
        {front && <img src={asset(front.url)} alt={front.alt} loading="lazy" width={600} height={700} />}
        {back && <img className="tile-back" src={asset(back.url)} alt="" loading="lazy" width={600} height={700} />}
      </Link>
      <button className="fav" type="button" aria-pressed={fav} aria-label={`Favoritar ${product.name}`} onClick={() => toggleFavorite(product.id)}>
        <Icon name="heart" filled={fav} />
      </button>
      <h3><Link to={`/produto/${product.handle}`}>{product.name}</Link></h3>
      <p>{isAvailable(product) ? formatPrice(priceOf(product)) : 'Esgotado'}</p>
    </article>
  );
}
