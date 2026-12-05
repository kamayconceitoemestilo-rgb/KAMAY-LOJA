import { useState } from 'react';
import { asset } from '../lib/asset';
import { formatPrice, imageFor } from '../lib/catalog';
import { maxFor } from '../store/cart';
import { useStore } from '../store/StoreContext';
import { startCheckout } from '../services/checkoutClient';
import { Dialog, Icon } from './ui';

export function BagDrawer() {
  const { bagOpen, setBagOpen, lines, index, update, total, catalog } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function checkout() {
    setBusy(true); setError('');
    const result = await startCheckout({ lines: lines.map(l => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity })) }, catalog.demo);
    setBusy(false);
    if (result.ok) window.location.assign(result.url);
    else setError(result.reason);
  }

  return (
    <Dialog open={bagOpen} onClose={() => setBagOpen(false)} className="drawer" label="Sacola">
      <header><h2>Sacola</h2><button type="button" className="icon-btn" onClick={() => setBagOpen(false)} aria-label="Fechar sacola"><Icon name="close" /></button></header>
      {lines.length === 0 ? <p className="empty">Sua sacola está vazia.</p> : (
        <ul className="lines">
          {lines.map(l => {
            const hit = index.get(l.variantId);
            if (!hit) return null;
            const { product, variant } = hit;
            const img = imageFor(product, 'front', variant.colorId);
            return (
              <li key={l.variantId}>
                {img && <img src={asset(img.url)} alt="" width={64} height={75} />}
                <div>
                  <strong>{product.name}</strong>
                  <span>{product.colors.find(c => c.id === variant.colorId)?.name} · {variant.size}</span>
                  <span>{formatPrice(variant.price)}</span>
                  <div className="qty">
                    <button type="button" aria-label="Diminuir" onClick={() => update(l.variantId, l.quantity - 1)}>−</button>
                    <output aria-label="Quantidade">{l.quantity}</output>
                    <button type="button" aria-label="Aumentar" disabled={l.quantity >= maxFor(variant)} onClick={() => update(l.variantId, l.quantity + 1)}>+</button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <footer>
        <p className="sum"><span>Subtotal</span><strong>{formatPrice(total)}</strong></p>
        <p className="fine">Frete e pagamento são calculados no checkout seguro da Nuvemshop.</p>
        {catalog.demo && <p className="fine">Modo demonstração: o checkout real é ativado ao conectar a loja.</p>}
        <button type="button" className="btn" disabled={!lines.length || busy} onClick={checkout}>{busy ? 'Abrindo checkout…' : 'Finalizar compra'}</button>
        <p className="msg" role="alert">{error}</p>
      </footer>
    </Dialog>
  );
}
