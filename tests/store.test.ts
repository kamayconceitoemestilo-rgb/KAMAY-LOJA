import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoCatalog } from '../src/data/demo-catalog';
import { filterProducts, formatPrice, imageFor, priceOf } from '../src/lib/catalog';
import { addLine, indexVariants, sanitize, subtotal } from '../src/store/cart';

test('catálogo demonstrativo: 3 estampas × 2 modelagens, 3 cores, preços do lojista', () => {
  assert.equal(demoCatalog.products.length, 6);
  for (const p of demoCatalog.products) {
    assert.deepEqual([...p.colors.map(c => c.id)].sort(), ['branco', 'off', 'preto'], '3 cores; a primeira é a cor de vitrine da estampa');
    assert.equal(priceOf(p), p.fit === 'oversized' ? 9990 : 7990);
    assert.equal(imageFor(p, 'back', 'preto'), undefined, 'não inventa costas');
    assert.ok(p.images.every(i => i.demo));
  }
  assert.match(formatPrice(7990), /79,90/);
});

test('busca e ordenação', () => {
  const p = demoCatalog.products;
  assert.equal(filterProducts(p, { q: 'jesus' }).length, 2);
  assert.equal(filterProducts(p, { category: 'oversized' }).length, 3);
  assert.equal(filterProducts(p, { sort: 'menor-preco' })[0].fit, 'tradicional');
});

test('sacola: limites, soma e limpeza de dados antigos', () => {
  const idx = indexVariants(demoCatalog.products);
  const v = demoCatalog.products[0].variants[0];
  let lines = addLine([], { variantId: v.id, productId: v.id.split(':')[0], quantity: 1 }, 10);
  lines = addLine(lines, { variantId: v.id, productId: v.id.split(':')[0], quantity: 20 }, 10);
  assert.equal(lines[0].quantity, 10);
  assert.equal(subtotal(lines, idx), v.price * 10);
  assert.deepEqual(sanitize([{ variantId: 'nao-existe', productId: 'x', quantity: 1 }, 'lixo'], idx), []);
});
