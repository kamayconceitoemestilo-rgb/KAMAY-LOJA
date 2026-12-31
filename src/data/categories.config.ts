/** Categorias editoriais da marca. Com a Nuvemshop, só aparecem as que existem na loja
 * (handles reais são normalizados em normalizeCategory: gospel-5gngd→gospel, streewear-*→streetwear, OTAKU/GEEK→geek+otaku).
 * As quatro primeiras são as abas principais da home; oversized/tradicionais são modelagens (páginas próprias). */
export const categoryConfig = [
  { slug: 'gospel', name: 'Gospel', blurb: 'Fé que se veste sem precisar explicar.' },
  { slug: 'geek', name: 'Geek', blurb: 'Para quem cresceu entre telas e mundos inventados.' },
  { slug: 'otaku', name: 'Otaku', blurb: 'Referências que só quem assistiu reconhece.' },
  { slug: 'streetwear', name: 'Streetwear', blurb: 'Rua, atitude e identidade: o corte que fala por você.' },
  { slug: 'oversized', name: 'Oversized', blurb: 'Ombro caído, caimento amplo.' },
  { slug: 'tradicionais', name: 'Tradicionais', blurb: 'O corte de sempre, no lugar certo.' },
];
