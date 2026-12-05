import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNuvemshopProvider } from '../src/services/commerce/nuvemshop/adapter';
import { apiRoot, configFromEnv } from '../src/services/commerce/nuvemshop/config';
import { classifyImage, htmlToText, mapProduct, toCents } from '../src/services/commerce/nuvemshop/mapper';
import { handleCheckout } from '../src/services/checkoutServer';

const spec = JSON.parse(readFileSync(new URL('../docs/storefront-api.openapi.json', import.meta.url), 'utf8'));
const cfg = { baseUrl: 'https://storefront-api.tiendanube.com', version: '2026-11', storeId: '123', storeDomain: '', token: 'SEGREDO-TESTE' };
const noWait = async () => {};

interface Call { method: string; url: URL; headers: Record<string, string>; body?: string }
function fake(handler: (c: Call) => { status?: number; json?: unknown; headers?: Record<string, string> }) {
  const calls: Call[] = [];
  const f = (async (input: URL | string, init: RequestInit = {}) => {
    const c: Call = { method: init.method ?? 'GET', url: new URL(String(input)), headers: init.headers as Record<string, string>, body: init.body as string | undefined };
    calls.push(c);
    const r = handler(c);
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json', ...r.headers } });
  }) as typeof fetch;
  return { f, calls };
}

const product = {
  id: 1, name: 'Garagem Oversized', handle: 'garagem-oversized', description: '<p>Camiseta &amp; estampa</p><script>x()</script>',
  attributes: ['Cor', 'Tamanho'], created_at: '2026-12-01T00:00:00Z',
  categories: [{ id: 9, name: 'Oversized', handle: 'oversized' }],
  images: [{ id: 10, src: 'https://cdn/x/frente.jpg', alt: '' }, { id: 11, src: 'https://cdn/x/costas.jpg', alt: 'Costas' }],
  variants: [
    { id: 100, image_id: 10, values: ['Preto', 'M'], price: '99.90', promotional_price: null, stock: 3, stock_management: true },
    { id: 101, image_id: 10, values: ['Preto', 'G'], price: '99.90', promotional_price: '89.90', stock: 0, stock_management: true },
    { id: 102, values: ['Off-white', 'M'], price: '99.90', stock: null, stock_management: false },
  ],
};

test('caminhos usados existem no OpenAPI do lojista', () => {
  for (const p of ['/2026-11/stores/{store_id}/products', '/2026-11/stores/{store_id}/categories', '/2026-11/stores/{store_id}/carts',
    '/2026-11/stores/{store_id}/carts/{cart_id}/line-items', '/2026-11/stores/{store_id}/carts/{cart_id}/checkout'])
    assert.ok(spec.paths[p], p);
  assert.ok(spec.paths['/2026-11/stores/{store_id}/carts'].post);
});

test('config: base configurável e dois formatos de rota', () => {
  assert.equal(apiRoot(cfg), 'https://storefront-api.tiendanube.com/2026-11/stores/123');
  assert.equal(apiRoot({ ...cfg, storeId: '', storeDomain: 'https://usekamay.com.br' }), 'https://usekamay.com.br/api/2026-11');
  assert.throws(() => apiRoot({ ...cfg, storeId: '', storeDomain: '' }));
  assert.throws(() => apiRoot({ ...cfg, storeId: '1/../2' }));
  assert.equal(configFromEnv({ NUVEMSHOP_API_BASE_URL: 'https://x.test/' }).baseUrl, 'https://x.test');
});

test('mapper: preços, estoque, cores, imagens e descrição', () => {
  assert.equal(toCents('79.90'), 7990); assert.equal(toCents('100'), 10000); assert.equal(toCents('abc'), null); assert.equal(toCents(null), null);
  assert.equal(htmlToText('<p>a &amp; b</p><script>x()</script>'), 'a & b');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/costas.jpg' }), 'back');
  const p = mapProduct(product)!;
  assert.equal(p.description, 'Camiseta & estampa');
  assert.equal(p.fit, 'oversized');
  assert.deepEqual(p.sizes, ['M', 'G']);
  assert.deepEqual(p.colors.map(c => c.id), ['preto', 'off-white']);
  const v = (id: string) => p.variants.find(x => x.id === id)!;
  assert.equal(v('100').price, 9990); assert.equal(v('100').available, true);
  assert.equal(v('101').price, 8990, 'promocional é o que o cliente paga'); assert.equal(v('101').available, false, 'sem estoque');
  assert.equal(v('102').stock, null); assert.equal(v('102').available, true, 'estoque não controlado = disponível');
  assert.ok(p.images.some(i => i.view === 'back' && i.colorId === 'preto'));
  assert.ok(p.images.every(i => !i.cutout));
  assert.equal(mapProduct({ ...product, attributes: ['Cor'] }), null, 'formato inesperado é omitido, não adivinhado');
});

test('catálogo: pagina, pede campos e só mantém categorias que existem na loja', async () => {
  const { f, calls } = fake(c => {
    if (c.url.pathname.endsWith('/products')) {
      const page = Number(c.url.searchParams.get('page'));
      return { json: { data: [{ ...product, id: page, handle: `p${page}` }], pagination: { page, total_pages: 2 } } };
    }
    return { json: { data: [{ id: 1, name: 'Geek', handle: 'geek' }, { id: 2, name: 'Outra', handle: 'outra' }], pagination: { page: 1, total_pages: 1 } } };
  });
  const cat = await createNuvemshopProvider(cfg, f, noWait).getCatalog();
  assert.equal(cat.demo, false);
  assert.equal(cat.products.length, 2);
  assert.deepEqual(cat.categories.map(c => c.slug), ['geek']);
  const prod = calls.filter(c => c.url.pathname.endsWith('/products'));
  assert.equal(prod.length, 2);
  assert.ok(prod[0].url.searchParams.get('fields')!.includes('variants'));
  assert.equal(prod[0].url.searchParams.get('per_page'), '200');
});

function cartApi(extra?: (c: Call) => ReturnType<Parameters<typeof fake>[0]> | void) {
  let busy = false;
  return fake(c => {
    const e = extra?.(c); if (e) return e;
    if (c.url.pathname.endsWith('/carts')) return { json: { cart: { id: 'abc' } } };
    if (c.url.pathname.endsWith('/line-items')) { assert.equal(busy, false); return { json: {} }; }
    if (c.url.pathname.endsWith('/checkout')) return { json: { checkout_url: 'https://loja.example/checkout/v3/abc' } };
    return { status: 404, json: { error: { code: 'x', message: 'x' } } };
  });
}

test('checkout: cria carrinho, adiciona itens em sequência, repassa Cookie e IP, token só no servidor', async () => {
  const { f, calls } = cartApi();
  const r = await createNuvemshopProvider(cfg, f, noWait).createCheckout(
    { lines: [{ productId: '1', variantId: '100', quantity: 2 }, { productId: '1', variantId: '102', quantity: 1 }] },
    { cookie: 'a=b', buyerIp: '203.0.113.9' });
  assert.deepEqual(r, { ok: true, url: 'https://loja.example/checkout/v3/abc' });
  assert.deepEqual(calls.map(c => `${c.method} ${c.url.pathname.split('/stores/123')[1]}`),
    ['POST /carts', 'POST /carts/abc/line-items', 'POST /carts/abc/line-items', 'POST /carts/abc/checkout']);
  assert.equal(calls[1].body, '{"product_id":1,"variant_id":100,"quantity":2}');
  assert.equal(calls[3].headers.cookie, 'a=b');
  assert.equal(calls[3].headers['x-linkedstore-buyer-ip'], '203.0.113.9');
  assert.ok(calls.every(c => c.headers.authorization === 'Bearer SEGREDO-TESTE'));
});

test('checkout: sem token não envia Authorization nem IP; IP inválido é ignorado', async () => {
  const { f, calls } = cartApi();
  await createNuvemshopProvider({ ...cfg, token: '' }, f, noWait).createCheckout({ lines: [{ productId: '1', variantId: '100', quantity: 1 }] }, { buyerIp: '203.0.113.9' });
  assert.ok(calls.every(c => !c.headers.authorization && !c.headers['x-linkedstore-buyer-ip']));
  const b = cartApi();
  await createNuvemshopProvider(cfg, b.f, noWait).createCheckout({ lines: [{ productId: '1', variantId: '100', quantity: 1 }] }, { buyerIp: 'não-é-ip' });
  assert.equal(b.calls.at(-1)!.headers['x-linkedstore-buyer-ip'], undefined);
});

test('checkout: tenta de novo em 429 respeitando Retry-After', async () => {
  let n = 0; const waits: number[] = [];
  const { f } = cartApi(c => { if (c.url.pathname.endsWith('/line-items') && n++ === 0) return { status: 429, headers: { 'retry-after': '2' }, json: { error: { code: 'cart_conflict', message: 'x' } } }; });
  const r = await createNuvemshopProvider(cfg, f, async ms => { waits.push(ms); }).createCheckout({ lines: [{ productId: '1', variantId: '100', quantity: 1 }] });
  assert.equal(r.ok, true); assert.deepEqual(waits, [2000]);
});

test('checkout: erros viram mensagem amigável, sem vazar detalhes', async () => {
  const { f } = cartApi(c => { if (c.url.pathname.endsWith('/checkout')) return { status: 409, json: { error: { code: 'cart_locked', message: 'interno SEGREDO' } } }; });
  const r = await createNuvemshopProvider(cfg, f, noWait).createCheckout({ lines: [{ productId: '1', variantId: '100', quantity: 1 }] });
  assert.equal(r.ok, false);
  assert.ok(!JSON.stringify(r).includes('SEGREDO'));
  const bad = cartApi(c => { if (c.url.pathname.endsWith('/checkout')) return { json: { checkout_url: 'http://inseguro.example/x' } }; });
  assert.equal((await createNuvemshopProvider(cfg, bad.f, noWait).createCheckout({ lines: [{ productId: '1', variantId: '100', quantity: 1 }] })).ok, false);
});

test('checkout: valida a sacola antes de chamar a API', async () => {
  const { f, calls } = cartApi();
  const p = createNuvemshopProvider(cfg, f, noWait);
  for (const lines of [[], [{ productId: '1', variantId: '100', quantity: 0 }], [{ productId: 'x', variantId: '100', quantity: 1 }], [{ productId: '1', variantId: '100', quantity: 11 }], [{ productId: '1', variantId: '1,"quantity":99', quantity: 1 }]])
    assert.equal((await p.createCheckout({ lines } as never)).ok, false);
  assert.equal(calls.length, 0);
});

test('servidor: limites e corpo inválido', async () => {
  assert.equal((await handleCheckout({ body: 'x'.repeat(20000), ip: '1.1.1.1' })).status, 413);
  assert.equal((await handleCheckout({ body: '{nope', ip: '1.1.1.2' })).status, 400);
  const mock = { name: 'm', getCatalog: async () => ({}) as never, createCheckout: async () => ({ ok: true as const, url: 'https://x.test/c' }) };
  assert.equal((await handleCheckout({ body: '{"lines":[]}', ip: '1.1.1.3' }, mock)).status, 200);
  let last = 0; for (let i = 0; i < 12; i++) last = (await handleCheckout({ body: '{}', ip: '9.9.9.9' }, mock)).status;
  assert.equal(last, 429);
});
