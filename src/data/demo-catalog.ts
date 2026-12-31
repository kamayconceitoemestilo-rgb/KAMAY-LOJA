/**
 * CATÁLOGO DEMONSTRATIVO — usado só enquanto COMMERCE_PROVIDER=mock.
 * Estampas, cores e preços vêm do briefing do lojista; nomes, estoque e tamanhos são provisórios.
 * Em produção tudo isso vem da Nuvemshop.
 */
import { readFileSync } from 'node:fs';
import type { Catalog, Color, Fit, Product, ProductImage } from '../domain/types';
import { categoryConfig } from './categories.config';
import { collectionConfig } from './collections.config';
import { categorySvg, garmentSvg, type Art } from './mockups';
import { photos } from './photos';

const C: Record<string, Color> = {
  preto: { id: 'preto', name: 'Preto', hex: '#242620' },
  branco: { id: 'branco', name: 'Branco', hex: '#FFFFFF' },
  off: { id: 'off', name: 'Off-white', hex: '#ECEBE2' },
};

const PRICE: Record<Fit, number> = { tradicional: 7990, oversized: 9990 };
const SIZES = ['P', 'M', 'G', 'GG'];

interface Stamp { slug: string; name: string; file: string; categories: string[]; text: string; defaultColor: string }
const STAMPS: Stamp[] = [
  { slug: 'jesus-salvador', name: 'Jesus Salvador', file: 'jesus-salvador.png', categories: ['gospel', 'streetwear'], defaultColor: 'off', text: 'Estampa tipográfica em vermelho-escuro: JESUS, com SALVADOR em letras espaçadas.' },
  { slug: 'garagem', name: 'Garagem', file: 'garagem.png', categories: ['geek', 'streetwear'], defaultColor: 'branco', text: 'Estampa ilustrada com cinco carros empilhados.' },
  { slug: 'corpo-em-obra', name: 'Corpo em Obra', file: 'corpo-em-obra.png', categories: ['streetwear'], defaultColor: 'preto', text: 'Estampa branca: "Corpo em obra. Sem previsão de entrega", com capacete e halter.' },
];

const MAT: Record<string, { href: string; ratio: number }> = {};
export function art(file: string): Art {
  if (!MAT[file]) {
    const buf = readFileSync(new URL(`../../public/art/${file}`, import.meta.url));
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
    MAT[file] = { href: `data:image/png;base64,${buf.toString('base64')}`, ratio: w / h };
  }
  return MAT[file];
}

export const imagePath = (handle: string, colorId: string, view: string) => `/images/mock/${handle}-${colorId}-${view}.svg`;

const FITS: Fit[] = ['tradicional', 'oversized'];
const SEEDS = STAMPS.flatMap((s, i) => FITS.map((fit, j) => ({ stamp: s, fit, date: `2026-12-0${1 + i}T1${j}:00:00Z` })));

function toProduct({ stamp, fit, date }: (typeof SEEDS)[number]): Product {
  const handle = `${stamp.slug}-${fit}`;
  const colors = [C[stamp.defaultColor], ...Object.values(C).filter(c => c.id !== stamp.defaultColor)];
  // Só frente, lateral e detalhe: não há arte das costas, então não se inventa imagem delas.
  const images: ProductImage[] = colors.flatMap(c => (['front', 'side', 'detail'] as const).flatMap(view => {
    const photo = photos[`${handle}:${c.id}:${view}`];
    const where = { front: 'frente', side: 'lateral', detail: 'detalhe da estampa' }[view];
    return [{
      url: photo ?? imagePath(handle, c.id, view), view, colorId: c.id, demo: !photo,
      cutout: view !== 'detail',
      alt: `${photo ? '' : 'Mockup demonstrativo de '}${stamp.name} ${fit}, ${c.name}, ${where}`,
    }];
  }));
  return {
    id: handle, handle, name: `${stamp.name} ${fit === 'oversized' ? 'Oversized' : 'Tradicional'}`,
    description: `${stamp.text} Modelagem ${fit}. Descrição, composição do tecido e medidas reais serão cadastradas na Nuvemshop.`,
    categories: [...stamp.categories, fit === 'oversized' ? 'oversized' : 'tradicionais'], installments: { count: 2 },
    collections: [], fit, colors, sizes: SIZES, images, createdAt: date,
    variants: colors.flatMap(c => SIZES.map(size => ({
      id: `${handle}:${c.id}:${size}`, colorId: c.id, size, price: PRICE[fit], stock: 10, available: true,
    }))),
  };
}

export const demoCatalog: Catalog = {
  demo: true,
  products: SEEDS.map(toProduct),
  categories: categoryConfig.map(c => ({ ...c, image: photos[`categoria:${c.slug}`] ?? `/images/mock/cat-${c.slug}.svg` })),
  collections: collectionConfig.filter(c => c.rule.type === 'newest'),
};

/** Gera os arquivos SVG referenciados acima (chamado pelo build). */
export function demoAssets(): Record<string, string> {
  const files: Record<string, string> = {};
  for (const seed of SEEDS) {
    const p = toProduct(seed);
    for (const img of p.images.filter(i => i.demo)) {
      const color = p.colors.find(c => c.id === img.colorId)!;
      files[img.url] = garmentSvg({ fit: seed.fit, color: color.hex, view: img.view, art: art(seed.stamp.file) });
    }
  }
  const cats: [string, string, string, Fit, number, string?][] = [
    ['geek', '#2f322b', '#ECEBE2', 'tradicional', -3, 'garagem.png'], ['gospel', '#596343', '#ECEBE2', 'oversized', 2, 'jesus-salvador.png'],
    ['otaku', '#8d8b80', '#343D2E', 'oversized', -2], ['streetwear', '#242620', '#ECEBE2', 'oversized', -3, 'corpo-em-obra.png'],
    ['oversized', '#d9d7cb', '#242620', 'oversized', 3, 'garagem.png'],
    ['tradicionais', '#343D2E', '#BFB299', 'tradicional', -1],
  ];
  for (const [slug, wall, shirt, fit, tilt, file] of cats) files[`/images/mock/cat-${slug}.svg`] = categorySvg(wall, shirt, fit, tilt, file ? art(file) : undefined);
  return files;
}
