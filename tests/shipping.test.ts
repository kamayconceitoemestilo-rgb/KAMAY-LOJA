import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoCatalog } from '../src/data/demo-catalog';
import {
  ShippingError, fetchShippingOptions, formatCep, isStale, isValidCep, mapShippingOptions,
  parsePriceToCents, parseStoredShipping, pickRepresentativeVariantId, pickVariantFromApiProducts,
} from '../src/services/shipping';

test('CEP: máscara e validação', () => {
  assert.equal(formatCep('01310100'), '01310-100');
  assert.equal(formatCep('01310'), '01310');
  assert.equal(formatCep('0131'), '0131');
  assert.equal(formatCep('cep 01310-100!'), '01310-100');
  assert.equal(formatCep('01310100999'), '01310-100');
  assert.ok(isValidCep('01310-100'));
  assert.ok(!isValidCep('01310-10'));
  assert.ok(!isValidCep('00000-000'));
  assert.ok(!isValidCep(''));
});

test('preço da API vira centavos', () => {
  assert.equal(parsePriceToCents('16.70'), 1670);
  assert.equal(parsePriceToCents('75.69'), 7569);
  assert.equal(parsePriceToCents('0'), 0);
  assert.equal(parsePriceToCents('10.5'), 1050);
  assert.equal(parsePriceToCents('abc'), null);
  assert.equal(parsePriceToCents('-1.00'), null);
  assert.equal(parsePriceToCents(undefined), null);
});

test('mapeamento da resposta real de shipping-options', () => {
  const options = mapShippingOptions({
    shipping_options: [
      { code: 'sedex', name: 'SEDEX Promocional', price: '75.69', date: 'Chega entre 04/01 e 04/01', days_until: { working_start: 2, working_end: 2 } },
      { code: 'jadlog', name: 'Nuvem Envio', detail: 'Jadlog Econômico', price: '16.70', date: 'Chega entre 12/01 e 12/01' },
      { code: 'quebrada', name: '', price: '10.00' },
      { code: 'sem-preco', name: 'X' },
      'lixo',
    ],
  });
  assert.equal(options.length, 2);
  assert.deepEqual(options[0], { code: 'jadlog', name: 'Nuvem Envio', detail: 'Jadlog Econômico', priceCents: 1670, etaText: 'Chega entre 12/01 e 12/01' });
  assert.equal(options[1].priceCents, 7569);
  // sem campo date, o prazo vem de days_until
  const [semDate] = mapShippingOptions({ shipping_options: [{ name: 'PAC', price: '0', days_until: { working_start: 3, working_end: 5 } }] });
  assert.equal(semDate.priceCents, 0);
  assert.match(semDate.etaText!, /3 a 5 dias úteis/);
  assert.deepEqual(mapShippingOptions(null), []);
  assert.deepEqual(mapShippingOptions({}), []);
});

test('persistência: parse válido, corrompido e antigo', () => {
  const now = Date.now();
  const saved = parseStoredShipping(JSON.stringify({
    cep: '01310100', resultCep: '01310100', calculatedAt: now,
    options: [{ code: 'a', name: 'Nuvem Envio', priceCents: 1670, etaText: 'Chega entre 12/01 e 12/01' }],
  }));
  assert.equal(saved?.cep, '01310100');
  assert.equal(saved?.options[0].priceCents, 1670);
  assert.equal(isStale(saved, now), false);
  assert.equal(isStale(saved, now + 25 * 60 * 60 * 1000), true, 'antigo é sinalizado, não apagado');
  assert.equal(saved?.options.length, 1);

  // só o CEP digitado, sem cálculo ainda
  const draft = parseStoredShipping({ cep: '20040020', options: [], calculatedAt: null });
  assert.equal(draft?.cep, '20040020');
  assert.deepEqual(draft?.options, []);

  assert.equal(parseStoredShipping('{quebrado'), null);
  assert.equal(parseStoredShipping(null), null);
  assert.equal(parseStoredShipping('[]'), null);
  assert.equal(parseStoredShipping({ cep: '', options: [] }), null);
  // opção corrompida é descartada sem derrubar o resto
  const partial = parseStoredShipping({ cep: '01310100', resultCep: '01310100', calculatedAt: now, options: [{ name: 'Ok', priceCents: 100 }, { name: 3 }, null] });
  assert.equal(partial?.options.length, 1);
});

test('variante representativa: demo não tem ID numérico, catálogo real tem', () => {
  assert.equal(pickRepresentativeVariantId(demoCatalog.products), null);
  const real = structuredClone(demoCatalog.products);
  real[0].variants[0].id = '1654109675';
  assert.equal(pickRepresentativeVariantId(real), 1654109675);
  assert.equal(pickVariantFromApiProducts({
    data: [{ variants: [{ id: 1, visible: true, stock: 0 }, { id: 2, visible: true, stock: 10 }] }],
  }), 2, 'prefere variante em estoque');
  assert.equal(pickVariantFromApiProducts({ data: [] }), null);
});

test('fetchShippingOptions: no demo busca variante real e calcula de verdade', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.includes('/products')) {
      return new Response(JSON.stringify({ data: [{ variants: [{ id: 1654109675, visible: true, stock: 10 }] }] }), { status: 200 });
    }
    return new Response(JSON.stringify({
      shipping_options: [{ code: 'jadlog', name: 'Nuvem Envio', detail: 'Jadlog Econômico', price: '16.70', date: 'Chega entre 12/01 e 12/01' }],
    }), { status: 200 });
  };
  const options = await fetchShippingOptions('01310-100', { variantId: null, fetchFn });
  assert.equal(options[0].priceCents, 1670);
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /\/stores\/8543835\/shipping-options$/);
  assert.deepEqual(JSON.parse(String(calls[1].init?.body)), { zip_code: '01310100', variant_id: 1654109675, quantity: 1 });
  assert.ok(!JSON.stringify(calls).match(/token|authorization/i), 'nenhum token vai ao navegador');
});

test('fetchShippingOptions: erros viram mensagens claras', async () => {
  const status = (code: number) => async () => new Response('{}', { status: code });
  await assert.rejects(fetchShippingOptions('01310100', { variantId: 1, fetchFn: status(422) }),
    (e: unknown) => e instanceof ShippingError && e.kind === 'invalid-cep');
  await assert.rejects(fetchShippingOptions('01310100', { variantId: 1, fetchFn: status(429) }),
    (e: unknown) => e instanceof ShippingError && e.kind === 'rate-limit');
  await assert.rejects(fetchShippingOptions('01310100', { variantId: 1, fetchFn: status(503) }),
    (e: unknown) => e instanceof ShippingError && e.kind === 'unavailable');
  await assert.rejects(fetchShippingOptions('01310100', { variantId: 1, fetchFn: async () => { throw new Error('off'); } }),
    (e: unknown) => e instanceof ShippingError && e.kind === 'network');
  await assert.rejects(fetchShippingOptions('123', { variantId: 1, fetchFn: status(200) }),
    (e: unknown) => e instanceof ShippingError && e.kind === 'invalid-cep');
  const empty = async () => new Response(JSON.stringify({ shipping_options: [] }), { status: 200 });
  await assert.rejects(fetchShippingOptions('01310100', { variantId: 1, fetchFn: empty }),
    (e: unknown) => e instanceof ShippingError && e.kind === 'no-options');
});
