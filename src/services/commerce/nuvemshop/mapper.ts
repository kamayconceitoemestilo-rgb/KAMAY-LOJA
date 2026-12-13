/**
 * Converte as respostas da Storefront API (esquema 2026-11) para o modelo da loja.
 * Cada regra abaixo cita o campo do esquema em docs/storefront-api.openapi.json.
 */
import type { Color, Fit, Product, ProductImage, Variant, View } from '../../../domain/types';

export interface ApiImage { id: number; src: string; alt?: string }
export interface ApiVariant {
  id: number; image_id?: number | null; values?: string[]; price?: string | null; promotional_price?: string | null;
  stock?: number | null; stock_management?: boolean;
}
export interface ApiProduct {
  id: number; name: string; description?: string; handle: string; attributes?: string[]; variants?: ApiVariant[];
  images?: ApiImage[]; categories?: { id: number; name: string; handle: string }[]; created_at?: string;
}
export interface ApiCategory { id: number; name: string; handle: string; description?: string }

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const slug = (s: string) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'unico';

const ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", ordm: 'º', ordf: 'ª', ndash: '–', mdash: '—', hellip: '…', bull: '•',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', deg: '°', times: '×',
};
for (const [base, accents] of Object.entries({ a: 'áàâãäå', e: 'éèêë', i: 'íìîï', o: 'óòôõö', u: 'úùûü', c: 'ç', n: 'ñ' })) {
  const names = { a: ['acute', 'grave', 'circ', 'tilde', 'uml', 'ring'], e: ['acute', 'grave', 'circ', 'uml'], i: ['acute', 'grave', 'circ', 'uml'], o: ['acute', 'grave', 'circ', 'tilde', 'uml'], u: ['acute', 'grave', 'circ', 'uml'], c: ['cedil'], n: ['tilde'] }[base]!;
  [...accents].forEach((ch, k) => { ENTITIES[base + names[k]] = ch; ENTITIES[base.toUpperCase() + names[k]] = ch.toUpperCase(); });
}

/** A descrição da API é HTML; a interface mostra só texto (nunca injeta HTML da loja na página). Mantém parágrafos e listas. */
export function htmlToText(html: string | undefined): string {
  return (html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/(p|div|li|h[1-6]|ul|ol)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** "79.90" → 7990. Devolve null para preço ausente ou fora do formato (nunca adivinha). */
export function toCents(value: string | null | undefined): number | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec((value ?? '').trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0) : null;
}

const HEX: Record<string, string> = {
  preto: '#242620', branco: '#FFFFFF', 'off-white': '#ECEBE2', offwhite: '#ECEBE2', 'verde-oliva': '#596343',
  'verde-escuro': '#343D2E', areia: '#BFB299', bege: '#E6DFCB', grafite: '#55564F', cinza: '#8D8D85',
};
export const colorHex = (name: string) => HEX[slug(name)] ?? HEX[slug(name).replace(/-/g, '')] ?? '#B5B5AC';

const SIZE_ORDER = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG'];
const isColor = (n: string) => ['cor', 'color', 'colour'].includes(norm(n));
const isSize = (n: string) => ['tamanho', 'tam', 'size', 'talla', 'talle'].includes(norm(n));

/** A API não diz o que cada foto mostra. Convenção: palavras no texto alternativo ou no nome do arquivo. */
export function classifyImage(img: ApiImage): View {
  const text = norm(`${img.alt ?? ''} ${img.src.split('?')[0].split('/').pop() ?? ''}`);
  if (/\b(costas|verso|back|traseira)\b/.test(text)) return 'back';
  if (/\b(lado|lateral|side|perfil)\b/.test(text)) return 'side';
  if (/\b(detalhe|detail|estampa|close)\b/.test(text)) return 'detail';
  return 'front';
}

/** Foto sem vínculo com variação: tenta achar a cor pelo texto alternativo ou nome do arquivo (ex.: "camisa-preta.jpg"). */
function colorFromText(img: ApiImage, colors: Color[]): string | undefined {
  const text = ' ' + norm(`${img.alt ?? ''} ${img.src.split('?')[0].split('/').pop() ?? ''}`).replace(/[^a-z0-9]+/g, ' ') + ' ';
  const hits = colors.filter(c => {
    const words = norm(c.name).replace(/[^a-z0-9]+/g, ' ').trim();
    const stem = words.length >= 5 ? words.replace(/[oa]$/, '') : words;
    return text.includes(` ${stem}`);
  });
  return hits.length === 1 ? hits[0].id : undefined;
}

export function mapProduct(p: ApiProduct): Product | null {
  const attrs = p.attributes ?? [];
  const colorIx = attrs.findIndex(isColor), sizeIx = attrs.findIndex(isSize);
  const apiVariants = p.variants ?? [];
  if (!apiVariants.length) return null;

  const colors: Color[] = [];
  const variants: Variant[] = [];
  const colorOfImage = new Map<number, string>();

  for (const v of apiVariants) {
    const values = v.values ?? [];
    if (values.length !== attrs.length) return null; // formato inesperado: melhor omitir do que errar preço
    const colorName = colorIx >= 0 ? values[colorIx].trim() : 'Único';
    const size = sizeIx >= 0 ? values[sizeIx].trim().toUpperCase() : 'Único';
    const colorId = slug(colorName);
    if (!colors.some(c => c.id === colorId)) colors.push({ id: colorId, name: colorName, hex: colorHex(colorName) });
    if (v.image_id != null && !colorOfImage.has(v.image_id)) colorOfImage.set(v.image_id, colorId);

    // Preço pago: promocional, se houver; senão o regular. Sem preço, não se vende.
    const price = toCents(v.promotional_price) ?? toCents(v.price);
    const tracked = v.stock_management !== false;
    const stock = tracked ? Math.max(0, v.stock ?? 0) : null;
    variants.push({ id: String(v.id), colorId, size, price: price ?? 0, stock, available: price !== null && price > 0 && (stock === null || stock > 0) });
  }

  const sizes = [...new Set(variants.map(v => v.size))].sort((a, b) => {
    const ia = SIZE_ORDER.indexOf(a), ib = SIZE_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });

  const images: ProductImage[] = [];
  const all = p.images ?? [];
  // Cada foto pertence a uma cor se estiver ligada a uma variação ou se o texto/arquivo citar a cor.
  const owner = new Map<number, string>();
  for (const img of all) { const c = colorOfImage.get(img.id) ?? colorFromText(img, colors); if (c) owner.set(img.id, c); }
  for (const color of colors) {
    const own = all.filter(i => owner.get(i.id) === color.id);
    const shared = all.filter(i => !owner.has(i.id));
    // Sem foto própria da cor, usa as fotos gerais, marcadas como compartilhadas.
    const pool = own.length ? [...own, ...shared] : shared.length ? shared : all;
    pool.forEach((img, i) => {
      let view = classifyImage(img);
      if (i === 0 && !pool.some(x => classifyImage(x) === 'front')) view = 'front';
      images.push({ url: img.src, view, colorId: color.id, alt: img.alt || p.name, cutout: false, shared: !own.length || undefined });
    });
  }

  const handles = (p.categories ?? []).map(c => c.handle);
  const fit: Fit = handles.includes('oversized') ? 'oversized' : 'tradicional';
  return {
    id: String(p.id), handle: p.handle, name: p.name, description: htmlToText(p.description), categories: handles, collections: handles,
    fit, colors, sizes, variants, images, createdAt: p.created_at ?? '',
  };
}
