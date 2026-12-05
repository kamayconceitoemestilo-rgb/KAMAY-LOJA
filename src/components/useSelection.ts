import { useEffect, useState } from 'react';
import type { Product } from '../domain/types';
import { findVariant } from '../lib/catalog';
import { useStore } from '../store/StoreContext';

/** Estado de compra compartilhado entre o showroom e a página do produto. */
export function useSelection(product: Product) {
  const { add, setBagOpen } = useStore();
  const [color, setColor] = useState(product.colors[0].id);
  const [size, setSize] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => { setColor(product.colors[0].id); setSize(''); setMessage(''); }, [product.id]);

  const variant = size ? findVariant(product, color, size) : undefined;
  return {
    color, size, variant, message,
    setColor(id: string) {
      setColor(id); setMessage('');
      if (size && !findVariant(product, id, size)?.available) setSize('');
    },
    setSize(s: string) { setSize(s); setMessage(''); },
    buy() {
      if (!variant) { setMessage('Escolha um tamanho para continuar.'); return false; }
      if (!add(variant.id)) { setMessage('Você já tem na sacola todas as unidades disponíveis.'); return false; }
      setMessage('Adicionado à sacola.');
      setBagOpen(true);
      return true;
    },
  };
}
