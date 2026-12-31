import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createNuvemshopProvider } from '../src/services/commerce/nuvemshop/adapter';
import { apiRoot, configFromEnv } from '../src/services/commerce/nuvemshop/config';
import { classifyImage, htmlToText, isCutout, mapProduct, normalizeCategory, toCents } from '../src/services/commerce/nuvemshop/mapper';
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
  assert.equal(htmlToText('<p>200 g/m&sup2;, algod&atilde;o</p>'), '200 g/m², algodão');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/costas.jpg' }), 'back');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/camiseta-preta_frente.png' }), 'front');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/foto.PNG', alt: 'COSTAS da peça' }), 'back');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/peca_lado.jpg' }), 'side');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/peca-detalhe-estampa.jpg' }), 'detail');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/IMG_1234.jpg' }), 'front', 'sem marcação = frente, nunca costas inventadas');
  assert.equal(isCutout({ id: 1, src: 'https://c/x/preta-frente-sem-fundo.png' }), true);
  assert.equal(isCutout({ id: 1, src: 'https://c/x/preta-frente.jpg', alt: 'sem fundo' }), false, 'JPG não tem transparência');
  assert.equal(isCutout({ id: 1, src: 'https://c/x/preta-frente.png' }), false, 'PNG sem marcação não é recorte');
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

// Nomes reais das 36 fotos da loja (2026-12-31), com a vista conferida de cada uma.
// Armadilhas reais: "game-over-costas-...-frente" é frente (última palavra vence),
// "fente" é frente, "branca-offwhite" sem palavra de vista é frente, Spider é só costas.
const REAL_PHOTOS: [string, string][] = [
  ['game-over-preto-frente-3f3e1b5ac1b4bc406517971737583398-1024-1024.png', 'front'],
  ['game-over-costas-preta-costas-4376d7fbd1fbd4a28f17971737586011-1024-1024.png', 'back'],
  ['game-over-costas-off-white-frente-11cac66f5facf7d26517971737577916-1024-1024.jpg', 'front'],
  ['game-over-costas-off-white-costas-4a6d345741991df2c617971737579478-1024-1024.jpg', 'back'],
  ['game-over-costas-branca-fente-b9de26d91441a6fa7617971737587733-1024-1024.png', 'front'],
  ['game-over-costas-branca-costas-9b45a86ddbf88cc00d17971737587023-1024-1024.png', 'back'],
  ['camiseta-corpo-em-obra-branca-frente-dde247bc809a324f8617971737358273-1024-1024.png', 'front'],
  ['camiseta-corpo-em-obra-preta-frente-af1c3b142d17528c0e17971737356225-1024-1024.jpg', 'front'],
  ['camiseta-corpo-em-obra-off-white-frente-c64d2d21985e72c32517971737353707-1024-1024.jpg', 'front'],
  ['camiseta-cristo-vive-preta-frente-874c3d5cdd48739c9417971751711080-1024-1024.jpg', 'front'],
  ['camiseta-cristo-vive-branca-offwhite-6387081296fd6e4c8f17971751711902-1024-1024.jpg', 'front'],
  ['camiseta-cristo-vive-branca-frente-df9d338ec76a99f52317971751708535-1024-1024.jpg', 'front'],
  ['camiseta-kayo01-preta-frente-b275135f83547eb4c817971757800391-1024-1024.jpg', 'front'],
  ['camiseta-kayo01-off-white-frente-3ce755a22e8ba0f24417971757799957-1024-1024.jpg', 'front'],
  ['camiseta-kaio01-branca-frente-2e8806f585761a10ad17971757801989-1024-1024.jpg', 'front'],
  ['camiseta-kayo02-preta-costas-9357c36b7a68b1287817971768821224-1024-1024.jpg', 'back'],
  ['camiseta-kayo02-offwite-costas-08c4f2c7a1174c610817971768822876-1024-1024.jpg', 'back'],
  ['camiseta-kayo02-branca-costas-24d57e5da7295b268517971768822418-1024-1024.jpg', 'back'],
  ['camiseta-corpo-em-obra-preta-frente-b3311ca7d2e5e5eaed17971782007632-1024-1024.jpg', 'front'],
  ['camiseta-corpo-em-obra-off-white-frente-a91d681d3eea7fffe317971782008457-1024-1024.jpg', 'front'],
  ['camiseta-corpo-em-obra-branca-frente-82920d069bbe7e760317971782007867-1024-1024.png', 'front'],
  ['game-over-preto-frente-0c3ff5e1aaeb42c1d817971779138735-1024-1024.png', 'front'],
  ['game-over-costas-preta-costas-a805d87b56a7bd0c3e17971779135055-1024-1024.png', 'back'],
  ['game-over-costas-off-white-frente-e7b2ff9164f4d2134817971779130702-1024-1024.jpg', 'front'],
  ['game-over-costas-off-white-costas-a8131be7bb77c41afb17971779132996-1024-1024.jpg', 'back'],
  ['game-over-costas-branca-fente-64ca6444d958598dcd17971779135757-1024-1024.png', 'front'],
  ['game-over-costas-branca-costas-d1e356d21e8be145c717971779131413-1024-1024.png', 'back'],
  ['camiseta-kayo01-preta-frente-bc1ae465af69f25cee17971777630177-1024-1024.jpg', 'front'],
  ['camiseta-kayo01-off-white-frente-dac9a1ee29bc8e825517971777636557-1024-1024.jpg', 'front'],
  ['camiseta-kaio01-branca-frente-0d7b00af6a16ca691617971777630455-1024-1024.jpg', 'front'],
  ['camiseta-cristo-vive-preta-frente-1b34dbd0f065bb7a7117971776628571-1024-1024.jpg', 'front'],
  ['camiseta-cristo-vive-branca-offwhite-45150f5571468d70c217971776626453-1024-1024.jpg', 'front'],
  ['camiseta-cristo-vive-branca-frente-c2281dbbe9a098864517971776632013-1024-1024.jpg', 'front'],
  ['camiseta-kayo02-preta-costas-723089f79b82863cb517971774574351-1024-1024.jpg', 'back'],
  ['camiseta-kayo02-offwite-costas-bc0d4d75b91c33f22517971774574056-1024-1024.jpg', 'back'],
  ['camiseta-kayo02-branca-costas-9a7a3cf70a1048525417971774576544-1024-1024.jpg', 'back'],
];

test('classificação de vista: as 36 fotos reais da loja', () => {
  assert.equal(REAL_PHOTOS.length, 36);
  for (const [name, view] of REAL_PHOTOS)
    assert.equal(classifyImage({ id: 1, src: `https://cdn.example/${name}`, alt: '' }), view, name);
  // texto alternativo tem prioridade sobre o nome do arquivo
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/peca-frente.jpg', alt: 'Costas da peça' }), 'back');
  assert.equal(classifyImage({ id: 1, src: 'https://c/x/peca-costas.jpg', alt: 'frente' }), 'front');
});

const realVariant = (id: number, color: string, size: string, image_id?: number) => ({
  id, image_id, values: [color, size], price: '109.90', compare_at_price: '109.90',
  promotional_price: '99.00', stock: 10, stock_management: true,
});
const realProduct = (over: Record<string, unknown>) => ({
  id: 385900111, name: 'Camiseta Oversized Sua Vida não é um jogo.', handle: 'camiseta-oversized-preta-sua-vida-nao-e-um-jogo-y0h0h',
  description: '<p>x</p>', attributes: ['Cor', 'Tamanho'], created_at: '2026-12-04T00:00:00Z',
  categories: [{ id: 42373866, name: 'OVERSIZED', handle: 'oversized-1wesp' }, { id: 42790841, name: 'OTAKU / GEEK', handle: 'otaku-1d9lb' }],
  images: [{ id: 11, src: 'https://c/x/game-over-costas-off-white-frente-abc-1024-1024.jpg', alt: '' },
           { id: 12, src: 'https://c/x/game-over-costas-off-white-costas-abc-1024-1024.jpg', alt: '' }],
  variants: [realVariant(1654109675, 'Off-white', 'P', 11), realVariant(1654109676, 'Off-white', 'M', 11)],
  ...over,
});

test('categorias reais da loja: sufixo, STREEWEAR e OTAKU/GEEK combinada', () => {
  assert.deepEqual(normalizeCategory({ handle: 'gospel-5gngd', name: 'GOSPEL' }), ['gospel']);
  assert.deepEqual(normalizeCategory({ handle: 'streewear-1trrh', name: 'STREEWEAR' }), ['streetwear']);
  assert.deepEqual(normalizeCategory({ handle: 'oversized-1wesp', name: 'OVERSIZED' }), ['oversized']);
  assert.deepEqual(normalizeCategory({ handle: 'tradicionais-1styj', name: 'TRADICIONAIS' }), ['tradicionais']);
  assert.deepEqual(normalizeCategory({ handle: 'otaku-1d9lb', name: 'OTAKU / GEEK' }), ['geek', 'otaku']);
  assert.deepEqual(normalizeCategory({ handle: 'kingdom-runner', name: 'Kingdom Runner' }), ['kingdom-runner']);
  const suaVida = mapProduct(realProduct({}))!;
  assert.deepEqual([...suaVida.categories].sort(), ['geek', 'otaku', 'oversized'], 'Sua Vida entra em Geek E Otaku');
  assert.equal(suaVida.fit, 'oversized');
  assert.equal(suaVida.variants[0].price, 9900);
  assert.equal(suaVida.variants[0].compareAtPrice, 10990, 'de R$ 109,90 por R$ 99,00');
  assert.deepEqual(suaVida.images.map(i => i.view), ['front', 'back']);
  assert.match(suaVida.images[1].alt, /costas/);
});

test('mapeamento real: gospel, streetwear, corpo sem categoria e spider só costas', () => {
  const cristo = mapProduct(realProduct({
    name: 'Camiseta oversized Cristo vive', handle: 'camiseta-oversized-cristo-vive-pauh3',
    categories: [{ id: 1, name: 'OVERSIZED', handle: 'oversized-1wesp' }, { id: 2, name: 'GOSPEL', handle: 'gospel-5gngd' }],
  }))!;
  assert.ok(cristo.categories.includes('gospel'));
  const kayo = mapProduct(realProduct({
    name: 'Camiseta Oversized Kayo Astronaut', handle: 'camiseta-oversized-kayo-astronaut-7iamm',
    categories: [{ id: 1, name: 'STREEWEAR', handle: 'streewear-1trrh' }, { id: 2, name: 'OVERSIZED', handle: 'oversized-1wesp' }],
  }))!;
  assert.ok(kayo.categories.includes('streetwear'));
  // Corpo em Obra tradicional: nenhuma categoria na loja; fit vem do nome e a página
  // de modelagem (tradicionais) precisa listar a peça. Sem tema inventado.
  const corpo = mapProduct(realProduct({
    name: 'Camiseta Tradicional Corpo em Obra', handle: 'camiseta-tradicional-corpo-em-obra-100ii', categories: [],
  }))!;
  assert.equal(corpo.fit, 'tradicional');
  assert.deepEqual(corpo.categories, ['tradicionais']);
  // Kayo Spider: só foto das costas — continua costas, frente não é inventada.
  const spider = mapProduct(realProduct({
    name: 'Camiseta Oversized Kayo Spider', handle: 'camiseta-oversized-kayo-spider-1e5uv',
    categories: [{ id: 1, name: 'STREEWEAR', handle: 'streewear-1trrh' }, { id: 2, name: 'OVERSIZED', handle: 'oversized-1wesp' }],
    images: [{ id: 21, src: 'https://c/x/camiseta-kayo02-offwite-costas-abc-1024-1024.jpg', alt: '' }],
    variants: [realVariant(1, 'Off-white', 'P', 21)],
  }))!;
  assert.deepEqual(spider.images.map(i => i.view), ['back']);
  assert.equal(spider.images[0].colorId, 'off-white', 'offwite reconhecido como off-white');
  assert.match(spider.images[0].alt, /costas/);
});

test('catálogo real: as 6 categorias do site existem a partir dos handles da loja', async () => {
  const storeCats = [
    { id: 42790804, name: 'STREEWEAR', handle: 'streewear-1trrh' },
    { id: 42373863, name: 'TRADICIONAIS', handle: 'tradicionais-1styj' },
    { id: 42373866, name: 'OVERSIZED', handle: 'oversized-1wesp' },
    { id: 42790835, name: 'GOSPEL', handle: 'gospel-5gngd' },
    { id: 42790841, name: 'OTAKU / GEEK', handle: 'otaku-1d9lb' },
  ];
  const { f } = fake(c => c.url.pathname.endsWith('/products')
    ? { json: { data: [realProduct({})], pagination: { page: 1, total_pages: 1 } } }
    : { json: { data: storeCats, pagination: { page: 1, total_pages: 1 } } });
  const cat = await createNuvemshopProvider({ ...cfg, token: '' }, f, noWait).getCatalog();
  assert.deepEqual(cat.categories.map(c => c.slug), ['gospel', 'geek', 'otaku', 'streetwear', 'oversized', 'tradicionais']);
  assert.equal(cat.products.length, 1);
});
