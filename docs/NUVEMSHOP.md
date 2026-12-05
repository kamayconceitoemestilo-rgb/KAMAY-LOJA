# Ligar a loja KAMAY à Nuvemshop (Storefront API)

O site é "headless": a vitrine é nossa, e a Nuvemshop continua cuidando de produtos, estoque, frete, pagamento e pedidos.
O cliente monta a sacola no site; ao clicar em **Finalizar compra**, o servidor cria um carrinho na Nuvemshop e o cliente
é enviado ao **checkout oficial** (`checkout_url`). Nenhum pagamento passa pelo nosso código.

## O que a Storefront API usa (conferido em `docs/storefront-api.openapi.json`, versão 2026-11)

| Para quê | Chamada |
|---|---|
| Produtos (paginado, `fields=` obrigatório para vir variações/imagens) | `GET /products` |
| Categorias | `GET /categories` |
| Criar carrinho | `POST /carts` |
| Colocar item | `POST /carts/{id}/line-items` (um por vez, em sequência) |
| Checkout | `POST /carts/{id}/checkout` → `checkout_url` |

Prefixo: `https://storefront-api.tiendanube.com/2026-11/stores/{ID_DA_LOJA}` **ou** `https://SEU-DOMINIO/api/2026-11`.
A Nuvemshop avisou que os endereços vão migrar para o domínio da loja: por isso a base é configurável por variável de ambiente.

## Variáveis de ambiente (no servidor de hospedagem — nunca no código, nunca no chat)

| Variável | Exemplo |
|---|---|
| `COMMERCE_PROVIDER` | `nuvemshop` (sem isso o site mostra os produtos demonstrativos) |
| `NUVEMSHOP_STORE_ID` | `8543835` (KAMAY, confirmado em /api/2026-11/store) |
| `NUVEMSHOP_STOREFRONT_TOKEN` | o token recebido pelo link de uso único |
| `NUVEMSHOP_API_BASE_URL` | `https://storefront-api.tiendanube.com` |
| `NUVEMSHOP_API_VERSION` | `2026-11` |
| `NUVEMSHOP_STORE_DOMAIN` | `https://usekamay.com.br` (alternativa ao ID da loja) |
| `SITE_URL` | `https://usekamay.com.br` (gera canonical e sitemap) |

O token **só é lido pelo servidor** (`/api/checkout` e o build). A API recusa tokens usados em navegador (`browser_token_forbidden`),
então colocá-lo no código do site não funcionaria e ainda o exporia.

### Como achar o número da loja
Abra `https://usekamay.com.br/api/2026-11/store` (ou `…/{ID}` no endereço da API) e leia o campo de id. Se preferir, informe só `NUVEMSHOP_STORE_DOMAIN`.

## Passo a passo
1. Cadastre os produtos na Nuvemshop com as opções **Cor** e **Tamanho** (nesses nomes) e preços (tradicional 79,90 / oversized 99,90).
2. Categorias: crie `geek`, `gospel`, `otaku`, `oversized`, `tradicionais` (identificador/handle igual). Só as que existirem aparecem no menu.
   Vitrines extras (Kingdom Runner etc.): crie a categoria com o handle e a vitrine aparece sozinha.
3. Fotos: o site não sabe qual foto é qual; ele lê o **texto alternativo/nome do arquivo**: `costas`, `lado`/`lateral`, `detalhe`. Sem "costas" o botão Costas fica desativado (nada é inventado).
   Para a peça girar em 3D no showroom, a foto da frente precisa ser PNG/WebP com **fundo transparente**; fotos comuns aparecem normalmente, sem giro.
4. Defina as variáveis no servidor e rode `npm run check:nuvemshop` para conferir o que a loja devolve (não cria pedido).
5. `npm run build && npm start`.

## Atualização do catálogo
O catálogo é lido no **build** (rápido e bom para SEO). Depois de mudar produtos/preços/estoque na Nuvemshop, rode o build de novo
(na Vercel/Netlify: um *deploy hook* disparado por agenda ou manualmente). O preço e a disponibilidade finais são sempre os do checkout da Nuvemshop.

## Checkout e atribuição
O servidor repassa o cookie do comprador e o IP à API para a Nuvemshop atribuir o pedido. Se o checkout abrir em outro domínio, o cliente perde o login/carrinho dessa loja;
o ideal é o site e a loja compartilharem o mesmo domínio principal (a Nuvemshop está migrando os endpoints para o domínio da loja).
O servidor limita 10 inícios de checkout por minuto por IP.

## Ainda não verificado
Este projeto foi construído sem acesso de rede à sua loja: a integração foi validada contra o esquema OpenAPI e testes com uma API simulada,
**não contra a loja real**. Rode `npm run check:nuvemshop` e um pedido-teste antes de publicar.

## Hospedagem Netlify

O repositório contém `netlify.toml` e `netlify/functions/checkout.mjs`. A Function atende `POST /api/checkout` por rewrite e chama o mesmo `handleCheckout` usado pelo servidor Node local. Configure as variáveis de ambiente tanto para o build quanto para Functions; `NUVEMSHOP_STOREFRONT_TOKEN` deve ser marcado como segredo. `COMMERCE_PROVIDER=nuvemshop` faz o build buscar o catálogo real, portanto a primeira publicação exige token válido e conectividade com a Storefront API.
