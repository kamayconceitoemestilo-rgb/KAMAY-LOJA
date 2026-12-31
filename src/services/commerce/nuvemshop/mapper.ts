/**
 * Converte as respostas da Storefront API (esquema 2026-11) para o modelo da loja.
 * Cada regra abaixo cita o campo do esquema em docs/storefront-api.openapi.json.
 */
import type { Color, Fit, Product, ProductImage, Variant, View } from '../../../domain/types';

export interface ApiImage { id: number; src: string; alt?: string }
export interface ApiVariant {
  id: number; image_id?: number | null; values?: string[]; price?: string | null; promotional_price?: string | null;
  compare_at_price?: string | null; stock?: number | null; stock_management?: boolean;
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
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', reg: '®', deg: '°', times: '×', sup1: '¹', sup2: '²', sup3: '³', micro: 'µ', middot: '·', bull2: '•',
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
    .replace(/&([a-z][a-z0-9]*);/gi, (m, name) => ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? m)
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

const words = (s: string) => norm(s).replace(/[^a-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
const fileName = (img: ApiImage) => img.src.split('?')[0].split('/').pop() ?? '';
const imgText = (img: ApiImage) => ' ' + words(`${img.alt ?? ''} ${fileName(img)}`).join(' ') + ' ';

/** Palavras de vista reconhecidas (inclui o erro de digitação real "fente" = frente). */
const VIEW_WORDS: Record<string, View> = {
  frente: 'front', fente: 'front', front: 'front',
  costas: 'back', verso: 'back', back: 'back', traseira: 'back', tras: 'back', detras: 'back',
  lado: 'side', lateral: 'side', side: 'side', perfil: 'side',
  detalhe: 'detail', detail: 'detail', estampa: 'detail', close: 'detail', zoom: 'detail', macro: 'detail', tecido: 'detail',
};

/** A API não diz o que cada foto mostra. Convenção: palavras no texto alternativo ou no nome do arquivo
 * (ex.: "camiseta-preta_frente.png"). Acentos, caixa e separadores (-, _, .) são ignorados.
 * O texto alternativo tem prioridade sobre o nome do arquivo; dentro de cada um, a ÚLTIMA palavra de
 * vista vence — na loja real há nomes como "game-over-costas-off-white-frente-...jpg" (a estampa se
 * chama "costas", mas a foto é da frente) e "...-costas-...-costas-...jpg" (foto das costas).
 * Sem palavra reconhecida, a foto é tratada como frente — nunca se inventa costas. */
export function classifyImage(img: ApiImage): View {
  for (const text of [img.alt ?? '', fileName(img)]) {
    const hits = words(text).filter(w => VIEW_WORDS[w]);
    if (hits.length) return VIEW_WORDS[hits[hits.length - 1]];
  }
  return 'front';
}

/**
 * Normaliza a categoria da loja para os slugs do site. A Nuvemshop gera handles com sufixo
 * (ex.: "gospel-5gngd", "oversized-1wesp") e a loja real tem "STREEWEAR" (sem o t) e uma
 * categoria combinada "OTAKU / GEEK", que entra nas duas abas (Geek e Otaku).
 * Para mudar o mapeamento, ajuste esta tabela — é o único lugar.
 */
const CATEGORY_ROOTS: Record<string, string[]> = {
  gospel: ['gospel'],
  geek: ['geek'],
  otaku: ['otaku'],
  streetwear: ['streetwear'],
  streewear: ['streetwear'], // grafia atual da categoria na loja
  oversized: ['oversized'],
  tradicionais: ['tradicionais'],
  tradicional: ['tradicionais'],
};

export function normalizeCategory(cat: { handle: string; name?: string }): string[] {
  const handle = norm(cat.handle);
  const nameWords = words(cat.name ?? '');
  // Categoria combinada "OTAKU / GEEK": a peça aparece nas duas abas.
  if (nameWords.includes('otaku') && nameWords.includes('geek')) return ['geek', 'otaku'];
  for (const [root, slugs] of Object.entries(CATEGORY_ROOTS))
    if (handle === root || handle.startsWith(root + '-')) return slugs;
  return [handle]; // categoria desconhecida (ex.: vitrine nova) passa como está
}

/** Modelagem pelo nome/handle do produto (a categoria nem sempre existe: o Corpo em Obra
 * tradicional não tem categoria nenhuma na loja). Categoria de modelagem é só reserva. */
export function fitOf(p: ApiProduct, categories: string[]): Fit {
  const text = words(`${p.name} ${p.handle}`);
  if (text.includes('oversized')) return 'oversized';
  if (text.includes('tradicional') || text.includes('tradicionais')) return 'tradicional';
  return categories.includes('oversized') ? 'oversized' : 'tradicional';
}

/** Recorte com fundo transparente (habilita o giro 3D): PNG/WebP marcado como
 * "transparente", "sem-fundo", "recorte" ou "cutout" no nome/alt. Foto comum nunca é tratada como recorte. */
export function isCutout(img: ApiImage): boolean {
  const file = (img.src.split('?')[0].split('/').pop() ?? '').toLowerCase();
  return /\.(png|webp)$/.test(file) && / (transparente|sem fundo|recorte|cutout) /.test(imgText(img));
}

/** Foto sem vínculo com variação: tenta achar a cor pelo texto alternativo ou nome do arquivo
 * (ex.: "camisa-preta.jpg"). Aceita flexão (branco/branca, preto/preta) e as grafias reais da loja
 * para off-white: "off-white", "offwhite" e o erro "offwite". */
function colorFromText(img: ApiImage, colors: Color[]): string | undefined {
  const tokens = words(`${img.alt ?? ''} ${fileName(img)}`);
  const text = ' ' + tokens.join(' ') + ' ';
  const offWhite = colors.find(c => slug(c.name) === 'off-white');
  // "offwhite"/"offwite" é sinal específico: vence um "branca" genérico no mesmo nome
  // (ex.: "camiseta-cristo-vive-branca-offwhite-...jpg" é a foto off-white).
  if (offWhite && tokens.some(t => t === 'offwhite' || t === 'offwite')) return offWhite.id;
  const hits = colors.filter(c => {
    const name = words(c.name).join(' ');
    const stem = name.length >= 5 ? name.replace(/[oa]$/, '') : name;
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
    // O "de" riscado vem de compare_at_price (ou do regular, quando há promoção).
    const price = toCents(v.promotional_price) ?? toCents(v.price);
    const compare = toCents(v.compare_at_price) ?? (toCents(v.promotional_price) !== null ? toCents(v.price) : null);
    const tracked = v.stock_management !== false;
    const stock = tracked ? Math.max(0, v.stock ?? 0) : null;
    variants.push({
      id: String(v.id), colorId, size, price: price ?? 0, stock,
      compareAtPrice: price !== null && compare !== null && compare > price ? compare : undefined,
      available: price !== null && price > 0 && (stock === null || stock > 0),
    });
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
    // A vista é a classificada, sem reetiquetar: peça só com foto das costas (ex.: Kayo Spider,
    // estampa nas costas) continua "costas" — a interface usa essa foto como principal e avisa
    // que não há foto da frente, em vez de inventar uma.
    const VIEW_LABEL: Record<View, string> = { front: 'frente', back: 'costas', side: 'lateral', detail: 'detalhe da estampa' };
    pool.forEach(img => {
      const view = classifyImage(img);
      images.push({
        url: img.src, view, colorId: color.id, cutout: isCutout(img),
        alt: img.alt?.trim() || `${p.name} — ${color.name}, ${VIEW_LABEL[view]}`,
        shared: !owner.has(img.id) || undefined,
      });
    });
  }

  const categories = [...new Set((p.categories ?? []).flatMap(normalizeCategory))];
  const fit = fitOf(p, categories);
  // A página da modelagem lista pela categoria: garante o slug mesmo se a loja não categorizou.
  const fitSlug = fit === 'oversized' ? 'oversized' : 'tradicionais';
  if (!categories.includes(fitSlug)) categories.push(fitSlug);
  return {
    id: String(p.id), handle: p.handle, name: p.name, description: htmlToText(p.description), categories, collections: categories,
    fit, colors, sizes, variants, images, createdAt: p.created_at ?? '',
  };
}
