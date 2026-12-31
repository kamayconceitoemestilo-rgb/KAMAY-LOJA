/** Modelo de domínio da loja. A interface só conhece estes tipos; cada plataforma tem um adaptador. */
export type CategorySlug = string;
export type Size = string;
export type Fit = 'tradicional' | 'oversized';
/** 'side' é a peça vista de lado, como fica na arara (opcional). */
export type View = 'front' | 'back' | 'side' | 'detail';

export interface ProductImage {
  url: string;
  view: View;
  colorId: string;
  alt: string;
  /** PNG/SVG com fundo transparente: habilita a peça em 3D. */
  cutout: boolean;
  /** Mockup demonstrativo, não é foto do produto real. */
  demo?: boolean;
  /** A foto não está ligada a esta cor: é a mesma foto mostrada para todas as cores. */
  shared?: boolean;
}

export interface Color { id: string; name: string; hex: string }

export interface Variant {
  id: string;
  colorId: string;
  size: Size;
  /** Em centavos, para evitar erros de arredondamento. É o preço pago (promocional, se houver). */
  price: number;
  /** Preço regular riscado ("de R$ X"), em centavos, quando maior que o preço pago. */
  compareAtPrice?: number;
  available: boolean;
  /** null quando a plataforma não controla a quantidade (estoque ilimitado). */
  stock: number | null;
}

export interface Product {
  id: string;
  handle: string;
  name: string;
  description: string;
  categories: CategorySlug[];
  collections: string[];
  fit: Fit;
  colors: Color[];
  sizes: Size[];
  variants: Variant[];
  images: ProductImage[];
  createdAt: string;
  salesRank?: number;
  installments?: { count: number };
}

export interface Category { slug: CategorySlug; name: string; blurb: string; image: string }

export interface Collection {
  slug: string;
  title: string;
  blurb: string;
  rule: { type: 'collection' } | { type: 'newest'; limit: number } | { type: 'bestsellers'; limit: number };
}

export interface Catalog { products: Product[]; categories: Category[]; collections: Collection[]; demo: boolean }

export interface CartLine { variantId: string; productId: string; quantity: number }

export interface CheckoutRequest { lines: { productId: string; variantId: string; quantity: number }[] }
export type CheckoutResult = { ok: true; url: string } | { ok: false; reason: string };
