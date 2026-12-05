# KAMAY — conceito em estilo

Loja headless premium (React 19 + TypeScript + Tailwind 4 + WebGL próprio) com showroom em arara, conectada à Nuvemshop.

```
npm install
npm run build        # gera dist/ (páginas estáticas), dist-server/ e dist/preview.html
npm start            # http://localhost:4173  (site + POST /api/checkout)
npm test             # 13 testes (integração Nuvemshop simulada, catálogo, sacola)
npm run test:e2e     # navegador (requer build)
npm run check:nuvemshop
```

Sem variáveis de ambiente o site roda em **modo demonstrativo** (mockups das 3 estampas; nada é cobrado). Para a loja real veja `docs/NUVEMSHOP.md` e `.env.example`.

- `src/domain` tipos · `src/services/commerce` provedores (mock / Nuvemshop) · `src/components` + `src/pages` interface
- `src/data/*.config.ts`: categorias e vitrines editáveis · `public/art`: estampas
- Token da Nuvemshop: **somente** variável de ambiente do servidor.
- Acessibilidade: `<dialog>` nativo, foco visível, `prefers-reduced-motion`, rotas com HTML pré-renderizado.

## Publicação na Netlify

O projeto inclui `netlify.toml` e uma Function em `netlify/functions/checkout.mjs` para substituir o endpoint `/api/checkout` do servidor Node. A publicação usa `dist/` como pasta pública e mantém o token da Nuvemshop exclusivamente no ambiente de build/função.

No painel da Netlify, conecte o repositório Git e configure:

- Build command: `npm run build`
- Publish directory: `dist`
- Environment variables: `COMMERCE_PROVIDER=nuvemshop`, `SITE_URL=https://usekamay.com.br`, `NUVEMSHOP_STORE_ID=8543835`, `NUVEMSHOP_STOREFRONT_TOKEN` (token secreto), `NUVEMSHOP_API_BASE_URL=https://storefront-api.tiendanube.com` e `NUVEMSHOP_API_VERSION=2026-11`.
- Disponibilize o token para **Builds e Functions**. Não o coloque em arquivos do repositório nem em variáveis `VITE_`/`PUBLIC_`.

A primeira compilação consulta o catálogo real durante o build. Depois de alterar produtos na Nuvemshop, faça um novo deploy para atualizar o catálogo estático. Antes de abrir vendas, valide o checkout em ambiente de teste.
