import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiRootFromEnv, catalogHash } from '../scripts/check-catalog-change.mjs';

const gospel = { id: 42790835, name: 'GOSPEL', handle: 'gospel-5gngd' };
const streetwear = { id: 42790804, name: 'STREEWEAR', handle: 'streewear-1trrh' };

function variant(id: number, extra: Record<string, unknown> = {}) {
  return {
    id, position: id, visible: true, values: ['Preto', 'M'], image_id: 10,
    price: '109.90', promotional_price: '99.00', compare_at_price: '109.90',
    stock: 10, stock_management: true, weight: '0.200', width: '20', height: '3', depth: '30',
    ...extra,
  };
}

function product(id: number, extra: Record<string, unknown> = {}) {
  return {
    id, name: `Camiseta ${id}`, handle: `camiseta-${id}`, description: '<p>Descrição</p>',
    published: true, visibility: 'visible', attributes: ['Cor', 'Tamanho'],
    created_at: '2026-12-01T00:00:00Z',
    categories: [gospel, streetwear],
    images: [
      { id: 10, src: 'https://cdn/x/camiseta-preta-frente.jpg', alt: '' },
      { id: 11, src: 'https://cdn/x/camiseta-preta-costas.jpg', alt: 'Costas' },
    ],
    variants: [variant(100), variant(101, { values: ['Preto', 'G'] })],
    ...extra,
  };
}

const catalog = () => ({ products: [product(1), product(2)], categories: [gospel, streetwear] });
const hashOf = (c: ReturnType<typeof catalog>) => catalogHash(c.products, c.categories);

test('hash do catálogo: ordem diferente de produtos/categorias/variações = mesmo hash', () => {
  const a = catalog();
  const b = catalog();
  b.products.reverse();
  b.categories.reverse();
  for (const p of b.products) {
    p.categories = [...p.categories].reverse();
    p.variants = [...p.variants].reverse();
  }
  assert.equal(hashOf(b), hashOf(a));
  assert.match(hashOf(a), /^[a-f0-9]{64}$/);
});

test('hash do catálogo: preço, estoque, foto, categoria e produto novo mudam o hash', () => {
  const base = hashOf(catalog());
  const mutations: [string, (c: ReturnType<typeof catalog>) => void][] = [
    ['preço promocional', c => { c.products[0].variants[0].promotional_price = '89.00'; }],
    ['estoque', c => { c.products[0].variants[0].stock = 9; }],
    ['controle de estoque', c => { c.products[0].variants[0].stock_management = false; }],
    ['foto nova (src)', c => { c.products[0].images[0].src = 'https://cdn/x/camiseta-preta-frente-nova.jpg'; }],
    ['ordem das fotos', c => { c.products[0].images.reverse(); }],
    ['categoria do produto', c => { c.products[0].categories = [gospel]; }],
    ['produto novo', c => { c.products.push(product(3)); }],
    ['produto despublicado', c => { c.products[0].published = false; }],
    ['categoria renomeada', c => { c.categories[0] = { ...gospel, name: 'GOSPEL NOVO' }; }],
  ];
  for (const [label, mutate] of mutations) {
    const c = catalog();
    mutate(c);
    assert.notEqual(hashOf(c), base, label);
  }
});

test('hash do catálogo: campo volátil ou que o site não usa não muda o hash', () => {
  const base = hashOf(catalog());
  const c = catalog() as ReturnType<typeof catalog> & { products: Record<string, unknown>[] };
  c.products[0].updated_at = '2026-12-31T23:59:59Z';
  c.products[0].seo_title = 'Outro título de SEO';
  c.products[0].tags = ['promo'];
  c.products[0].custom_fields = [{ name: 'x', value: 'y' }];
  (c.products[0].variants as Record<string, unknown>[])[0].inventory_levels = [{ location_id: 1, stock: 999 }];
  (c.products[0].variants as Record<string, unknown>[])[0].sku = 'NOVO-SKU';
  (c.products[0].variants as Record<string, unknown>[])[0].updated_at = '2026-12-31T23:59:59Z';
  // Mesmo preço/peso escritos de outro jeito também não são mudança.
  c.products[0].variants[0].promotional_price = '99.0';
  c.products[0].variants[0].weight = '0.2';
  assert.equal(hashOf(c), base);
});

test('verificação do catálogo: rota da API com defaults da KAMAY e alternativas por ambiente', () => {
  assert.equal(apiRootFromEnv({}), 'https://storefront-api.tiendanube.com/2026-11/stores/8543835');
  assert.equal(
    apiRootFromEnv({ NUVEMSHOP_API_BASE_URL: 'https://x.test/', NUVEMSHOP_API_VERSION: '2027-01', NUVEMSHOP_STORE_ID: '42' }),
    'https://x.test/2027-01/stores/42',
  );
  assert.equal(
    apiRootFromEnv({ NUVEMSHOP_STORE_ID: '', NUVEMSHOP_STORE_DOMAIN: 'https://usekamay.com.br/' }),
    'https://usekamay.com.br/api/2026-11',
  );
  assert.throws(() => apiRootFromEnv({ NUVEMSHOP_STORE_ID: '1/../2' }));
});
