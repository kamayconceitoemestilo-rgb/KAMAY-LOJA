/** Confere a ligação com a loja real, sem criar pedido: lê catálogo e mostra o que a loja devolveu.
 *  Uso: NUVEMSHOP_STORE_ID=8543835 npm run check:nuvemshop
 *  Token é opcional (catálogo/imagens/frete são públicos); se usado, só no ambiente, nunca em arquivo. */
import { configFromEnv, apiRoot } from '../src/services/commerce/nuvemshop/config';
import { createNuvemshopProvider } from '../src/services/commerce/nuvemshop/adapter';
import { comparePriceOf, formatPrice, priceOf } from '../src/lib/catalog';

const cfg = configFromEnv(process.env);
console.log('Rota base:', apiRoot(cfg), '| token:', cfg.token ? 'definido' : 'ausente (API pública, sem token)');
const cat = await createNuvemshopProvider(cfg).getCatalog();
console.log(`${cat.products.length} produtos | categorias do site encontradas: ${cat.categories.map(c => c.slug).join(', ') || 'nenhuma'}`);
for (const tab of ['gospel', 'geek', 'otaku', 'streetwear', 'oversized', 'tradicionais'])
  console.log(`  aba/página ${tab}: ${cat.products.filter(p => p.categories.includes(tab)).length} peças`);
for (const p of cat.products) {
  const sellable = p.variants.filter(v => v.available).length;
  const views = [...new Set(p.images.map(i => i.view))].join('/');
  const compare = comparePriceOf(p);
  const untracked = p.variants.some(v => v.stock === null) ? ' | ATENÇÃO: controle de estoque desligado' : '';
  console.log(`- ${p.name} [${p.fit}] ${compare ? `de ${formatPrice(compare)} por ` : ''}${formatPrice(priceOf(p))} | categorias: ${p.categories.join(', ')} | cores: ${p.colors.map(c => c.name).join(', ')} | tamanhos: ${p.sizes.join(' ')} | ${sellable}/${p.variants.length} variações à venda | imagens: ${views || 'nenhuma'}${untracked}`);
}
