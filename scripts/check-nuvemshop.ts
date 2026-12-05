/** Confere a ligação com a loja real, sem criar pedido: lê catálogo e mostra o que a loja devolveu.
 *  Uso (token só no ambiente, nunca em arquivo versionado):  NUVEMSHOP_STORE_ID=... NUVEMSHOP_STOREFRONT_TOKEN=... npm run check:nuvemshop */
import { configFromEnv, apiRoot } from '../src/services/commerce/nuvemshop/config';
import { createNuvemshopProvider } from '../src/services/commerce/nuvemshop/adapter';
import { formatPrice } from '../src/lib/catalog';

const cfg = configFromEnv(process.env);
console.log('Rota base:', apiRoot(cfg), '| token:', cfg.token ? 'definido' : 'ausente (limite público)');
const cat = await createNuvemshopProvider(cfg).getCatalog();
console.log(`${cat.products.length} produtos | categorias da marca encontradas: ${cat.categories.map(c => c.slug).join(', ') || 'nenhuma'}`);
for (const p of cat.products) {
  const sellable = p.variants.filter(v => v.available).length;
  const views = [...new Set(p.images.map(i => i.view))].join('/');
  console.log(`- ${p.name} [${p.handle}] ${formatPrice(Math.min(...p.variants.map(v => v.price)))} | cores: ${p.colors.map(c => c.name).join(', ')} | tamanhos: ${p.sizes.join(' ')} | ${sellable}/${p.variants.length} variações à venda | imagens: ${views || 'nenhuma'}`);
}
