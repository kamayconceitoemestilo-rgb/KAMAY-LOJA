import type { Collection } from '../domain/types';

/**
 * Vitrines da home. type "collection": produtos que estão na categoria da Nuvemshop com o mesmo slug (handle normalizado).
 * Para criar uma vitrine nova, crie a categoria na Nuvemshop e acrescente uma linha aqui.
 */
export const collectionConfig: Collection[] = [
  { slug: 'novidades', title: 'Novidades', blurb: 'As últimas peças a entrar na arara.', rule: { type: 'newest', limit: 6 } },
  { slug: 'kingdom-runner', title: 'Kingdom Runner', blurb: 'Para quem segue em movimento.', rule: { type: 'collection' } },
  { slug: 'faith-and-iron', title: 'Faith & Iron', blurb: 'Fé firme, peça pesada.', rule: { type: 'collection' } },
  { slug: 'pixel-purpose', title: 'Pixel Purpose', blurb: 'Cultura geek com intenção.', rule: { type: 'collection' } },
];
