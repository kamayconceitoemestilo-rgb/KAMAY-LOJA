#!/usr/bin/env node
/**
 * Detecta mudança no catálogo da Nuvemshop para republicar o site só quando precisa.
 *
 * Uso: node scripts/check-catalog-change.mjs [--hash-file .catalog-hash]
 *
 * Lê produtos e categorias pela Storefront API pública (sem token, somente leitura),
 * calcula um hash SHA-256 só dos campos que afetam o site e compara com o hash da
 * verificação anterior, guardado em arquivo (padrão: .catalog-hash; troque com
 * --hash-file ou CATALOG_HASH_FILE). Escreve `changed=true|false` (mais `hash`,
 * `products` e `categories`) em $GITHUB_OUTPUT quando rodando no GitHub Actions.
 *
 * Se a API falhar, sai com erro SEM apagar nem trocar o hash anterior — assim a
 * próxima verificação tenta de novo e nenhum deploy é disparado à toa.
 *
 * Variáveis (mesmos nomes/defaults do projeto): NUVEMSHOP_API_BASE_URL,
 * NUVEMSHOP_API_VERSION, NUVEMSHOP_STORE_ID (padrão: 8543835, a loja KAMAY) ou
 * NUVEMSHOP_STORE_DOMAIN como alternativa ao número da loja.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PRODUCT_FIELDS =
  'id,name,description,handle,published,visibility,attributes,variants,images,categories,created_at';
const CATEGORY_FIELDS = 'id,name,handle';

/** Texto como o site usa: aparado; ausente vira null (ausente e vazio são a mesma coisa aqui). */
const text = v => {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  return s === '' ? null : s;
};

/** Número decimal estável: "99.00", "99.0" e 99 são o mesmo preço — não podem mudar o hash. */
const decimal = v => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? String(n) : text(v);
};

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : v == null ? null : decimal(v));
const bool = v => (typeof v === 'boolean' ? v : null);
const byId = (a, b) => (a.id ?? 0) - (b.id ?? 0) || String(a.handle ?? '').localeCompare(String(b.handle ?? ''));

function canonicalCategory(c) {
  return { id: c?.id ?? null, name: text(c?.name), handle: text(c?.handle) };
}

function canonicalVariant(v) {
  return {
    id: v?.id ?? null,
    position: num(v?.position),
    visible: bool(v?.visible),
    values: Array.isArray(v?.values) ? v.values.map(text) : [],
    image_id: v?.image_id ?? null,
    price: decimal(v?.price),
    promotional_price: decimal(v?.promotional_price),
    compare_at_price: decimal(v?.compare_at_price),
    stock: num(v?.stock),
    stock_management: bool(v?.stock_management),
    weight: decimal(v?.weight),
    width: decimal(v?.width),
    height: decimal(v?.height),
    depth: decimal(v?.depth),
  };
}

function canonicalProduct(p) {
  return {
    id: p?.id ?? null,
    name: text(p?.name),
    handle: text(p?.handle),
    description: text(p?.description),
    published: bool(p?.published),
    visibility: text(p?.visibility),
    attributes: Array.isArray(p?.attributes) ? p.attributes.map(text) : [],
    created_at: text(p?.created_at),
    categories: (Array.isArray(p?.categories) ? p.categories : []).map(canonicalCategory).sort(byId),
    // A ordem das fotos importa (a primeira é a principal): posição entra no hash.
    images: (Array.isArray(p?.images) ? p.images : []).map((img, position) => ({
      id: img?.id ?? null,
      position,
      src: text(img?.src),
      alt: text(img?.alt),
    })),
    variants: (Array.isArray(p?.variants) ? p.variants : []).map(canonicalVariant).sort(byId),
  };
}

/**
 * Forma canônica do catálogo: só o que muda o site, em ordem determinística.
 * Campos voláteis ou que o site não usa (updated_at, SEO, tags, custom_fields,
 * inventory_levels, sku...) ficam de fora — mexer neles não republica o site.
 */
export function canonicalCatalog(products, categories) {
  return {
    products: (Array.isArray(products) ? products : []).map(canonicalProduct).sort(byId),
    categories: (Array.isArray(categories) ? categories : []).map(canonicalCategory).sort(byId),
  };
}

export function catalogHash(products, categories) {
  return createHash('sha256').update(JSON.stringify(canonicalCatalog(products, categories))).digest('hex');
}

export function apiRootFromEnv(env) {
  const baseUrl = (env.NUVEMSHOP_API_BASE_URL || 'https://storefront-api.tiendanube.com').replace(/\/+$/, '');
  const version = env.NUVEMSHOP_API_VERSION || '2026-11';
  // Sem a variável, vale a loja KAMAY; vazia de propósito = usar o domínio da loja.
  const storeId = (env.NUVEMSHOP_STORE_ID ?? '8543835').trim();
  const storeDomain = (env.NUVEMSHOP_STORE_DOMAIN || '').replace(/\/+$/, '');
  if (storeId) {
    if (!/^\d+$/.test(storeId)) throw new Error('NUVEMSHOP_STORE_ID deve conter só números.');
    return `${baseUrl}/${version}/stores/${storeId}`;
  }
  if (storeDomain) return `${storeDomain}/api/${version}`;
  throw new Error('Defina NUVEMSHOP_STORE_ID (ou NUVEMSHOP_STORE_DOMAIN).');
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getPage(root, path, query, fetchImpl) {
  const url = new URL(root + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  for (let attempt = 0; ; attempt++) {
    // Sem Authorization de propósito: catálogo é público e este script nunca usa token.
    const res = await fetchImpl(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      const json = await res.json();
      if (!Array.isArray(json?.data)) throw new Error(`Resposta inesperada da API em ${path} (sem lista de itens).`);
      return json;
    }
    if (res.status === 429 && attempt < 2) {
      await sleep(Math.min(Number(res.headers.get('retry-after')) || 1, 5) * 1000);
      continue;
    }
    throw new Error(`Storefront API respondeu ${res.status} em ${path}.`);
  }
}

async function fetchAll(root, path, fields, fetchImpl) {
  const out = [];
  for (let page = 1; page <= 50; page++) {
    const res = await getPage(root, path, { fields, page, per_page: 200 }, fetchImpl);
    out.push(...res.data);
    if (page >= (res.pagination?.total_pages ?? 1)) break;
  }
  return out;
}

export async function fetchCatalog(env = process.env, fetchImpl = fetch) {
  const root = apiRootFromEnv(env);
  const [products, categories] = await Promise.all([
    fetchAll(root, '/products', PRODUCT_FIELDS, fetchImpl),
    fetchAll(root, '/categories', CATEGORY_FIELDS, fetchImpl),
  ]);
  return { products, categories };
}

function hashFileFrom(argv, env) {
  const flag = argv.find(a => a.startsWith('--hash-file='));
  if (flag) return flag.slice('--hash-file='.length);
  const ix = argv.indexOf('--hash-file');
  if (ix >= 0 && argv[ix + 1]) return argv[ix + 1];
  return env.CATALOG_HASH_FILE || '.catalog-hash';
}

function readPreviousHash(file) {
  if (!existsSync(file)) return null;
  const saved = readFileSync(file, 'utf8').trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(saved) ? saved : null;
}

function writeHash(file, hash) {
  writeFileSync(`${file}.tmp`, `${hash}\n`);
  renameSync(`${file}.tmp`, file);
}

export async function main(argv = process.argv.slice(2), env = process.env, fetchImpl = fetch) {
  const hashFile = hashFileFrom(argv, env);
  const { products, categories } = await fetchCatalog(env, fetchImpl);
  const hash = catalogHash(products, categories);
  const previous = readPreviousHash(hashFile);
  const changed = previous !== hash;

  writeHash(hashFile, hash);
  if (env.GITHUB_OUTPUT) {
    appendFileSync(
      env.GITHUB_OUTPUT,
      `changed=${changed}\nhash=${hash}\nproducts=${products.length}\ncategories=${categories.length}\n`,
    );
  }
  console.log(
    changed
      ? previous
        ? `Catálogo mudou (${products.length} produtos, ${categories.length} categorias) — republicar o site.`
        : `Primeira verificação (${products.length} produtos, ${categories.length} categorias) — republicar o site para sincronizar.`
      : `Catálogo sem mudança (${products.length} produtos, ${categories.length} categorias) — nada a republicar.`,
  );
  console.log(`Hash do catálogo: ${hash}`);
  return { changed, hash, products: products.length, categories: categories.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err => {
    console.error(`Não consegui verificar o catálogo: ${err?.message ?? err}`);
    console.error('Hash anterior mantido; nenhum deploy será disparado. A próxima verificação tenta de novo.');
    process.exitCode = 1;
  });
}
