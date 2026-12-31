# Ligar a loja KAMAY à Nuvemshop (Storefront API)

O site é "headless": a vitrine é nossa, e a Nuvemshop continua cuidando de produtos, estoque, frete, pagamento e pedidos.
O cliente monta a sacola no site; ao clicar em **Finalizar compra**, o servidor cria um carrinho na Nuvemshop e o cliente
é enviado ao **checkout oficial** (`checkout_url`). Nenhum pagamento passa pelo nosso código.

Verificado contra a loja real em 2026-12-31 (somente leitura): catálogo, imagens e cálculo de frete funcionam
pela API pública **sem token**. Ainda falta um pedido-teste de checkout antes de abrir vendas.

## O que a Storefront API usa (conferido em `docs/storefront-api.openapi.json`, versão 2026-11)

| Para quê | Chamada |
|---|---|
| Produtos (paginado, `fields=` obrigatório para vir variações/imagens) | `GET /products` |
| Categorias | `GET /categories` |
| Frete por CEP (painel ao lado da arara, direto do navegador) | `POST /shipping-options` |
| Criar carrinho | `POST /carts` |
| Colocar item | `POST /carts/{id}/line-items` (um por vez, em sequência) |
| Checkout | `POST /carts/{id}/checkout` → `checkout_url` |

Prefixo: `https://storefront-api.tiendanube.com/2026-11/stores/{ID_DA_LOJA}` **ou** `https://SEU-DOMINIO/api/2026-11`.
A Nuvemshop avisou que os endereços vão migrar para o domínio da loja: por isso a base é configurável por variável de ambiente.

## Variáveis de ambiente (no servidor de hospedagem — nunca no código, nunca no chat)

| Variável | Exemplo |
|---|---|
| `COMMERCE_PROVIDER` | `nuvemshop` (sem isso o site mostra os produtos demonstrativos) |
| `NUVEMSHOP_STORE_ID` | `8543835` (KAMAY, confirmado em /api/2026-11/store; é identificador público, não segredo) |
| `NUVEMSHOP_STOREFRONT_TOKEN` | **opcional** — ver abaixo |
| `NUVEMSHOP_API_BASE_URL` | `https://storefront-api.tiendanube.com` |
| `NUVEMSHOP_API_VERSION` | `2026-11` |
| `NUVEMSHOP_STORE_DOMAIN` | `https://usekamay.com.br` (alternativa ao ID da loja) |
| `SITE_URL` | `https://usekamay.com.br` (gera canonical e sitemap) |

**Token é opcional.** Catálogo, imagens e frete são públicos sem token. Em produção ele é recomendado só
pelo limite maior de chamadas no checkout. Se for usado, vive **somente** em variável de ambiente do
servidor/Netlify (builds e functions): a API recusa token vindo de navegador (`browser_token_forbidden`),
então colocá-lo no código do site não funcionaria e ainda o exporia.

### Como achar o número da loja
Abra `https://usekamay.com.br/api/2026-11/store` (ou `…/{ID}` no endereço da API) e leia o campo de id. Se preferir, informe só `NUVEMSHOP_STORE_DOMAIN`.

## Categorias reais da loja e mapeamento para as abas

A Nuvemshop gera handles com sufixo e a loja usa grafias próprias. O site normaliza isso em
`normalizeCategory` (`src/services/commerce/nuvemshop/mapper.ts`) — para mudar o mapeamento, é só ali:

| Categoria na loja | Handle real | Aba/página no site |
|---|---|---|
| GOSPEL | `gospel-5gngd` | Gospel |
| OTAKU / GEEK | `otaku-1d9lb` | Geek **e** Otaku (categoria combinada entra nas duas) |
| STREEWEAR (sem o t) | `streewear-1trrh` | Streetwear |
| OVERSIZED | `oversized-1wesp` | página Oversized |
| TRADICIONAIS | `tradicionais-1styj` | página Tradicionais |

Resultado com o catálogo atual (10 produtos = 5 estampas × 2 modelagens): Gospel 2 (Cristo vive),
Geek 2 e Otaku 2 (Sua Vida não é um jogo), Streetwear 4 (Kayo Astronaut + Kayo Spider),
Oversized 5, Tradicionais 5, Todos 10. O Corpo em Obra não tem categoria temática na loja, então
aparece só em Todos e na página da modelagem — sem tema inventado. Se um dia Geek e Otaku virarem
categorias separadas na loja, o site passa a respeitar a separação automaticamente.

A **modelagem** (oversized/tradicional) vem do nome/handle do produto, não da categoria — o Corpo em
Obra tradicional não tem categoria nenhuma na loja e mesmo assim cai certo.

## Fotos

As fotos vêm da Nuvemshop no build. Foto de estúdio com fundo liso ganha **recorte automático**
(`scripts/cutout.ts`): o fundo vira transparência (WebP leve) e a peça pode girar em 3D. Se o recorte
não parecer uma peça inteira, a foto original é mantida (fallback honesto). As imagens recortadas são
geradas a cada build em `dist/images/cutout/` — não precisam ir no ZIP nem no Git.

Padrão de nome de arquivo (ou texto alternativo) por produto e cor:

- `produto-cor-frente.jpg` → frente · `produto-cor-costas.jpg` → costas · `-lado` → lateral · `-detalhe` → detalhe da estampa
- O texto alternativo tem prioridade sobre o nome do arquivo. Dentro de cada um, a **última** palavra de
  vista vence: `game-over-costas-off-white-frente-...jpg` é foto da **frente** (a estampa se chama
  "costas"). Erros conhecidos são aceitos: `fente` = frente, `offwite`/`offwhite` = off-white.
- Acentos, maiúsculas e `-`/`_` não importam. Foto sem palavra de vista é tratada como frente.
- Peça só com foto das costas (ex.: Kayo Spider, estampa nas costas): a foto das costas é a principal
  na arara/grade/detalhe, o botão Frente fica desativado com aviso — frente nunca é inventada.
  Idem sem foto de costas: botão Costas desativado.
- Vincule a foto à variação da cor na Nuvemshop, ou cite a cor no nome/alt (`preta`, `branco`,
  `off-white`); sem isso, a mesma foto é mostrada para todas as cores com aviso de foto ilustrativa.
- Foto já com fundo transparente (PNG/WebP marcada `sem-fundo`/`transparente`/`recorte`/`cutout` no
  nome) é usada como está, sem recorte automático — é o ideal para fotos futuras.

## Preços, estoque e variações

Preço pago = promocional quando houver (oversized de R$ 109,90 por R$ 99,00; tradicional de R$ 89,90
por R$ 79,90), com o "de" riscado vindo de `compare_at_price`. Cores Branco/Off-white/Preto, tamanhos
P/M/G/GG e estoque vêm das variações reais (IDs numéricos — frete, sacola e checkout usam a variante
real). Atenção: a **Camiseta Tradicional Kayo Astronaut está com o controle de estoque desligado** na
loja (vende sem limite); ligue o controle na Nuvemshop se não for intencional. Parcelamento não vem
pela API, então o site real não mostra parcelas (só o modo demonstrativo mostra 2x).

## Conferir e rebuildar

```
NUVEMSHOP_STORE_ID=8543835 npm run check:nuvemshop   # lê a loja e mostra abas/preços/vistas (não cria pedido)
COMMERCE_PROVIDER=nuvemshop NUVEMSHOP_STORE_ID=8543835 npm run build
```

O catálogo é lido no **build** (rápido e bom para SEO). O preço e a disponibilidade finais são sempre
os do checkout da Nuvemshop.

### Atualização automática (produto novo entra sozinho)

Produto novo, preço, estoque ou foto alterados na Nuvemshop entram no site **sem ninguém fazer nada**:
o workflow `.github/workflows/atualizar-catalogo.yml` roda de hora em hora, calcula um hash do
catálogo público (`scripts/check-catalog-change.mjs`, somente leitura, sem token) e só dispara um
novo deploy na Netlify (build hook) se algo que afeta o site mudou — produto, preço/promoção,
estoque, foto, categoria. Sem mudança, nenhum deploy é disparado. Também dá para disparar na mão
em *Actions > Atualizar catálogo da Nuvemshop > Run workflow*, com a opção de forçar a republicação.

Passo único na publicação: criar o build hook na Netlify (*Site configuration > Build & deploy >
Build hooks*, branch de produção) e guardar a URL como segredo `NETLIFY_BUILD_HOOK_URL` no GitHub
(*Settings > Secrets and variables > Actions*). A URL do hook é secreta — nunca no chat nem no
código. Sem o segredo, o workflow só avisa no resumo da execução e não republica; depois de
configurar, rode o workflow manual com **forcar** uma vez para sincronizar.

Para o produto novo cair na aba certa da arara, cadastre-o na Nuvemshop já com **categoria**
(Gospel, Streetwear, Otaku/Geek...) e fotos nomeadas com **cor e frente/costas** no nome do arquivo
ou no texto alternativo (ver "Fotos" acima). Sem categoria temática, ele aparece em Todos e na
página da modelagem.

## Checkout e atribuição
O servidor repassa o cookie do comprador e o IP à API para a Nuvemshop atribuir o pedido. Se o checkout abrir em outro domínio, o cliente perde o login/carrinho dessa loja;
o ideal é o site e a loja compartilharem o mesmo domínio principal (a Nuvemshop está migrando os endpoints para o domínio da loja).
O servidor limita 10 inícios de checkout por minuto por IP.

## Hospedagem Netlify

O repositório contém `netlify.toml` e `netlify/functions/checkout.mjs`. A Function atende `POST /api/checkout` por rewrite e chama o mesmo `handleCheckout` usado pelo servidor Node local. Configure as variáveis de ambiente tanto para o build quanto para Functions:
`COMMERCE_PROVIDER=nuvemshop`, `SITE_URL=https://usekamay.com.br`, `NUVEMSHOP_STORE_ID=8543835`,
`NUVEMSHOP_API_BASE_URL=https://storefront-api.tiendanube.com`, `NUVEMSHOP_API_VERSION=2026-11` e,
opcionalmente, `NUVEMSHOP_STOREFRONT_TOKEN` marcado como segredo (recomendado pelo limite de checkout).
A publicação **não** exige token: o build busca o catálogo real pela API pública. Antes de abrir vendas,
faça um pedido-teste completo e confira o cálculo de frete com um CEP real no site publicado.
