/** Build: CSS (Tailwind), cliente (esbuild), páginas estáticas, servidor de checkout e pré-visualização em arquivo único. */
import { build } from 'esbuild';
import { compile } from 'tailwindcss';
import { mkdirSync, readFileSync, rmSync, writeFileSync, cpSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import type { Catalog } from '../src/domain/types';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'dist');
const write = (file: string, data: string | Buffer) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data); };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

async function css(): Promise<string> {
  const src = readFileSync(join(root, 'src/styles.css'), 'utf8');
  const c = await compile(src, {
    base: join(root, 'src'),
    async loadStylesheet(id, base) {
      const file = id.startsWith('tailwindcss') ? join(root, 'node_modules', id.endsWith('.css') ? id : `${id}/index.css`) : resolve(base, id);
      return { path: file, base: dirname(file), content: readFileSync(file, 'utf8') };
    },
  });
  return c.build([]);
}

/** Catálogo: da Nuvemshop (COMMERCE_PROVIDER=nuvemshop) ou demonstrativo. */
const providerName = (v: string | undefined) => (v ?? '').trim().replace(/^["']|["']$/g, '').trim().toLowerCase();

/** Fotos de estúdio com fundo liso viram WebP transparente (a peça aparece sem o quadrado branco). Falhou? Mantém a original. */
async function cutAll(catalog: Catalog, assets: Record<string, string | Buffer>) {
  if ((process.env.KAMAY_CUTOUT ?? '').trim().toLowerCase() === 'off') { console.log('[kamay] recorte de fundo desligado (KAMAY_CUTOUT=off)'); return; }
  // Import protegido: se o recorte falhar por qualquer motivo, o site é publicado com as fotos originais.
  let cutoutFromUrl: (url: string) => Promise<Buffer | null>;
  try { ({ cutoutFromUrl } = await import('./cutout')); }
  catch (e) { console.warn(`[kamay] recorte de fundo desativado: ${(e as Error).message.split('\n')[0]}`); return; }
  const urls = [...new Set(catalog.products.flatMap(p => p.images.filter(i => i.view !== 'detail' && !i.cutout).map(i => i.url)))];
  const made = new Map<string, string>();
  let next = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (next < urls.length) {
      const url = urls[next++];
      const png = await cutoutFromUrl(url);
      if (png) { const local = `/images/cutout/${createHash('sha1').update(url).digest('hex').slice(0, 12)}.webp`; assets[local] = png; made.set(url, local); }
    }
  }));
  for (const p of catalog.products) for (const i of p.images) { const local = made.get(i.url); if (local) { i.url = local; i.cutout = true; } }
  console.log(`[kamay] fundo removido de ${made.size} de ${urls.length} fotos`);
}

async function loadCatalog(): Promise<{ catalog: Catalog; assets: Record<string, string | Buffer> }> {
  const present = ['COMMERCE_PROVIDER', 'NUVEMSHOP_STORE_ID', 'NUVEMSHOP_STOREFRONT_TOKEN', 'NUVEMSHOP_API_BASE_URL', 'NUVEMSHOP_API_VERSION', 'SITE_URL']
    .map(k => `${k}=${process.env[k] ? 'definida' : 'AUSENTE'}`).join(' | ');
  console.log(`[kamay] variáveis no build: ${present}`);
  console.log(`[kamay] COMMERCE_PROVIDER lido como: "${providerName(process.env.COMMERCE_PROVIDER)}" (precisa ser "nuvemshop")`);
  if (providerName(process.env.COMMERCE_PROVIDER) === 'nuvemshop') {
    const { configFromEnv } = await import('../src/services/commerce/nuvemshop/config');
    const { createNuvemshopProvider } = await import('../src/services/commerce/nuvemshop/adapter');
    const catalog = await createNuvemshopProvider(configFromEnv(process.env)).getCatalog();
    // Categorias sem imagem recebem um placeholder neutro (sem inventar foto).
    const assets: Record<string, string | Buffer> = {};
    await cutAll(catalog, assets);
    for (const c of catalog.categories) if (!c.image) {
      c.image = `/images/placeholder-${c.slug}.svg`;
      assets[c.image] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><rect width="600" height="900" fill="#343D2E"/><text x="300" y="450" fill="#ECEBE2" font-family="sans-serif" font-size="48" text-anchor="middle">${esc(c.name.toUpperCase())}</text></svg>`;
    }
    return { catalog, assets };
  }
  const { demoCatalog, demoAssets } = await import('../src/data/demo-catalog');
  return { catalog: demoCatalog, assets: demoAssets() };
}

async function bundle(entry: string, opts: Record<string, unknown> = {}) {
  const r = await build({ entryPoints: [join(root, entry)], bundle: true, write: false, jsx: 'automatic', minify: true, legalComments: 'none',
    define: { 'process.env.NODE_ENV': '"production"' }, ...opts });
  return r.outputFiles[0].text;
}

async function main() {
  rmSync(out, { recursive: true, force: true });
  const [styles, clientJs, { catalog, assets }] = await Promise.all([css(), bundle('src/client.tsx', { format: 'iife', target: 'es2022' }), loadCatalog()]);
  // o catálogo vai embutido em JSON; "<" escapado para não fechar a tag <script>
  const catalogJson = JSON.stringify(catalog).replace(/</g, '\\u003c');
  const siteUrl = (process.env.SITE_URL || '').replace(/\/+$/, '');

  cpSync(join(root, 'public'), out, { recursive: true });
  for (const [url, svg] of Object.entries(assets)) write(join(out, url), svg);
  write(join(out, 'assets/app.css'), styles);
  write(join(out, 'assets/app.js'), clientJs);

  // Servidor de renderização (só durante o build)
  const ssr = join(root, 'node_modules/.cache/ssr.mjs');
  write(ssr, await bundle('src/server-render.tsx', { format: 'esm', platform: 'node', minify: false, external: ['node:*'], banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" } }));
  const { render, routes } = await import(pathToFileURL(ssr).href + `?t=${Date.now()}`) as typeof import('../src/server-render');

  const page = (html: string, title: string, description: string, path: string) => `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:type" content="website">${siteUrl ? `<link rel="canonical" href="${siteUrl}${path === '/' ? '' : path}">` : ''}
<meta name="theme-color" content="#343D2E"><link rel="icon" type="image/svg+xml" href="/logo/favicon.svg"><link rel="preload" href="/fonts/montserrat.woff" as="font" type="font/woff" crossorigin>
<link rel="stylesheet" href="/assets/app.css"></head>
<body><div id="root">${html}</div><script id="catalog" type="application/json">${catalogJson}</script><script src="/assets/app.js" defer></script></body></html>`;

  const all = routes(catalog);
  for (const path of all) {
    const r = render(path, catalog);
    write(join(out, path === '/' ? 'index.html' : `${path.slice(1)}/index.html`), page(r.html, r.title, r.description, path));
  }
  const nf = render('/404', catalog);
  write(join(out, '404.html'), page(nf.html, nf.title, nf.description, '/404'));
  if (siteUrl) {
    write(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${all.map(p => `<url><loc>${siteUrl}${p === '/' ? '' : p}</loc></url>`).join('')}</urlset>`);
    write(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`);
  }

  // Servidor do checkout (guarda o token; nunca vai ao navegador)
  write(join(root, 'dist-server/checkout.mjs'), await bundle('src/services/checkoutServer.ts', { format: 'esm', platform: 'node', external: ['node:*'] }));

  // Pré-visualização em arquivo único (rotas por #hash, imagens embutidas)
  const map: Record<string, string> = {};
  const mime: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
  const refs = new Set<string>(['/logo/kamay-logo-escura.svg', '/logo/kamay-logo-clara.svg', '/logo/favicon.svg']);
  for (const p of catalog.products) p.images.forEach(i => refs.add(i.url));
  catalog.categories.forEach(c => c.image && refs.add(c.image));
  for (const url of refs) {
    const f = join(out, url);
    if (url.startsWith('/') && existsSync(f)) map[url] = `data:${mime[url.split('.').pop()!] ?? 'application/octet-stream'};base64,${readFileSync(f).toString('base64')}`;
  }
  const font = (f: string) => `data:font/woff;base64,${readFileSync(join(root, 'public/fonts', f)).toString('base64')}`;
  const inlineCss = styles.replace('/fonts/montserrat.woff', font('montserrat.woff')).replace('/fonts/dmsans.woff', font('dmsans.woff'));
  write(join(out, 'preview.html'), `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>KAMAY — pré-visualização</title><link rel="icon" type="image/svg+xml" href="${map['/logo/favicon.svg'] ?? ''}"><style>${inlineCss}</style></head>
<body><div id="root"></div><script id="catalog" type="application/json">${catalogJson}</script>
<script>window.__MODE__='hash';window.__ASSETS__=${JSON.stringify(map).replace(/</g, '\\u003c')};</script><script>${clientJs.replace(/<\/script/g, '<\\/script')}</script></body></html>`);
  console.log(`build ok: ${all.length + 1} páginas, ${catalog.products.length} produtos (${catalog.demo ? 'demonstrativo' : 'Nuvemshop'})`);
}
main().catch(e => { console.error(e); process.exit(1); });
