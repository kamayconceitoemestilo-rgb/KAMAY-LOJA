# KAMAY — conceito em estilo

Loja headless premium (React 19 + TypeScript + Tailwind 4 + WebGL próprio) com showroom em arara, conectada à Nuvemshop.

```
npm install
npm run build        # gera dist/ (páginas estáticas), dist-server/ e dist/preview.html
npm start            # http://localhost:4173  (site + POST /api/checkout)
npm test             # 30 testes (Nuvemshop simulada + nomes/categorias reais da loja, catálogo, sacola, frete, hash do catálogo)
npm run test:e2e     # navegador (requer build)
NUVEMSHOP_STORE_ID=8543835 npm run check:nuvemshop  # confere a loja real, sem token e sem criar pedido
npm run check:catalogo  # o catálogo mudou desde a última verificação? (hash em .catalog-hash)
```

Sem variáveis de ambiente o site roda em **modo demonstrativo** (mockups das 3 estampas; nada é cobrado).
Loja real (10 produtos, fotos e preços da Nuvemshop, **sem token**):
`COMMERCE_PROVIDER=nuvemshop NUVEMSHOP_STORE_ID=8543835 npm run build`. Detalhes em `docs/NUVEMSHOP.md`.

- `src/domain` tipos · `src/services/commerce` provedores (mock / Nuvemshop) · `src/components` + `src/pages` interface
- `src/data/*.config.ts`: categorias e vitrines editáveis · `public/art`: estampas · `public/logo`: logo oficial (imagem com fundo transparente, versões escura/clara, palavra e favicon — não depende de fonte cursiva)
- Home: abas Todos/Gospel/Geek/Otaku/Streetwear trocam a arara e a grade na mesma tela; oversized/tradicionais têm páginas próprias.
- Frete ao lado da arara: o cliente digita o CEP e vê valor/prazo (estimativa para 1 peça, valor final no checkout). Usa a Storefront API pública da Nuvemshop (`shipping-options`, sem token no navegador; no modo demonstrativo busca uma variante real da loja para calcular de verdade). CEP e resultado ficam guardados no navegador (`kamay:frete:v1`) e não resetam ao trocar de categoria nem ao recarregar; resultado com mais de 24h continua visível, marcado com a data e opção de recalcular.
- Produtos reais: categorias da loja são normalizadas (`gospel-5gngd`→Gospel, `streewear-*`→Streetwear, `OTAKU/GEEK`→Geek+Otaku), a modelagem vem do nome do produto e o preço mostra o "de/por" da promoção. Corpo em Obra (sem categoria temática) fica em Todos + página da modelagem.
- Fotos na Nuvemshop: nomeie `produto-cor-frente.jpg`, `-costas`, `-lado`, `-detalhe` (última palavra de vista vence; alt tem prioridade). Foto de estúdio com fundo liso ganha recorte automático no build (WebP transparente, giro 3D); foto já transparente marcada `-sem-fundo.png` é usada como está. Peça só com foto das costas (Kayo Spider) mostra as costas como principal, sem frente inventada.
- Token da Nuvemshop: **opcional** (catálogo/imagens/frete são públicos); se usado, somente variável de ambiente do servidor, pelo limite maior no checkout.
- Atualização automática: de hora em hora, o GitHub Actions (`.github/workflows/atualizar-catalogo.yml`) compara um hash do catálogo público da Nuvemshop e só republica o site na Netlify se algo mudou — produto novo entra na arara sozinho, sem ninguém fazer nada. Precisa do segredo `NETLIFY_BUILD_HOOK_URL` no GitHub (build hook criado na Netlify; URL secreta, nunca no chat/código). Produto novo: cadastre com categoria (aba certa) e fotos nomeadas com cor + frente/costas. Detalhes em `docs/NUVEMSHOP.md`.
- Acessibilidade: `<dialog>` nativo, foco visível, `prefers-reduced-motion`, rotas com HTML pré-renderizado.

## Publicação na Netlify

O projeto inclui `netlify.toml` e uma Function em `netlify/functions/checkout.mjs` para substituir o endpoint `/api/checkout` do servidor Node. A publicação usa `dist/` como pasta pública; o token da Nuvemshop, se configurado, fica exclusivamente no ambiente de build/função.

No painel da Netlify, conecte o repositório Git e configure:

- Build command: `npm run build`
- Publish directory: `dist`
- Environment variables: `COMMERCE_PROVIDER=nuvemshop`, `SITE_URL=https://usekamay.com.br`, `NUVEMSHOP_STORE_ID=8543835`, `NUVEMSHOP_API_BASE_URL=https://storefront-api.tiendanube.com` e `NUVEMSHOP_API_VERSION=2026-11`. `NUVEMSHOP_STOREFRONT_TOKEN` é opcional (recomendado pelo limite de checkout).
- Se configurar o token, disponibilize-o para **Builds e Functions** como segredo. Não o coloque em arquivos do repositório nem em variáveis `VITE_`/`PUBLIC_`.

A compilação consulta o catálogo real durante o build (API pública, sem token) e recorta o fundo das fotos. Depois da publicação, alterações de produtos na Nuvemshop entram sozinhas pela atualização automática de hora em hora (acima) — só configure o segredo `NETLIFY_BUILD_HOOK_URL` no GitHub uma vez. Antes de abrir vendas, faça um pedido-teste e confira o frete com um CEP real.
