// Teste de ponta a ponta (Chromium). Pré-requisito: npm run build. Sobe o próprio servidor.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const PORT = 4199;
const srv = spawn('node', ['server/serve.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 1200));
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const errors = [];
try {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 820 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  const url = path => `http://localhost:${PORT}${path}`;

  await p.goto(url('/'));
  assert.equal(await p.locator('.hang').count(), 6);
  // logo oficial (imagem, não fonte cursiva): header, manifesto e rodapé
  const logoHead = p.locator('header .logo img');
  assert.equal(await logoHead.getAttribute('alt'), 'Kamay — Conceito em estilo');
  assert.match(await logoHead.getAttribute('src'), /kamay-logo-escura\.svg/, 'header usa a logo completa (Kamay + Conceito em estilo juntos)');
  assert.ok(await logoHead.evaluate(el => el.complete && el.naturalWidth > 0), 'logo do header carregou');
  assert.equal(await p.locator('.hero .eyebrow').count(), 0, 'hero sem "conceito em estilo" solto, separado da logo');
  assert.match(await p.locator('.manifesto-logo').getAttribute('src'), /kamay-logo-escura\.svg/);
  assert.match(await p.locator('.foot-logo').getAttribute('src'), /kamay-logo-clara\.svg/);
  assert.equal((await fetch(url('/logo/favicon.svg'))).status, 200);
  // arara -> peça em foco -> tamanho obrigatório -> sacola
  await p.locator('.hang button').first().click();
  const dlg = p.locator('dialog.focus-dialog');
  await dlg.waitFor();
  await dlg.getByRole('button', { name: 'Adicionar à sacola' }).click();
  assert.match(await dlg.locator('.msg').innerText(), /tamanho/i);
  await dlg.getByRole('button', { name: 'M', exact: true }).click();
  await dlg.getByRole('button', { name: 'Adicionar à sacola' }).click();
  const drawer = p.locator('dialog.drawer');
  await drawer.waitFor();
  assert.ok((await drawer.innerText()).includes('R$'));
  // costas desativadas: não há imagem das costas
  await dlg.waitFor({ state: 'hidden' }); // a sacola substitui a peça em foco
  await p.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  // checkout em modo demo: mensagem honesta, nada é criado
  await p.getByRole('button', { name: /Sacola/ }).click();
  await drawer.getByRole('button', { name: 'Finalizar compra' }).click();
  await p.locator('.drawer [role=alert]').filter({ hasText: 'demonstrativa' }).waitFor();
  await p.keyboard.press('Escape');

  // página de produto, busca e SEO estático
  await p.goto(url('/produto/jesus-salvador-oversized'));
  assert.match(await p.locator('.price').first().innerText(), /99,90/);
  await p.getByRole('button', { name: 'Costas' }).isDisabled().then(d => assert.ok(d));
  await p.goto(url('/loja?q=garagem'));
  assert.equal(await p.locator('.tile').count(), 2);
  const html = await (await fetch(url('/produto/garagem-tradicional'))).text();
  assert.match(html, /<title>Garagem Tradicional/); assert.match(html, /79,90/);
  assert.equal((await fetch(url('/nao-existe'))).status, 404);

  // frete: painel ao lado da arara; CEP/resultado guardados não resetam ao trocar de categoria
  const f = await b.newContext({ viewport: { width: 1280, height: 820 } });
  await f.addInitScript(() => localStorage.setItem('kamay:frete:v1', JSON.stringify({
    cep: '01310100', resultCep: '01310100', calculatedAt: Date.now(),
    options: [{ code: 'jadlog', name: 'Nuvem Envio', detail: 'Jadlog Econômico', priceCents: 1670, etaText: 'Chega entre 12/01 e 12/01' }],
  })));
  const fp = await f.newPage();
  fp.on('pageerror', e => errors.push(String(e)));
  await fp.goto(url('/'));
  assert.equal(await fp.locator('#frete-cep').inputValue(), '01310-100');
  assert.match(await fp.locator('.frete-resultado').innerText(), /16,70/);
  await fp.getByRole('tab', { name: 'Gospel' }).click();
  assert.equal(await fp.locator('#frete-cep').inputValue(), '01310-100', 'CEP não reseta ao trocar de arara');
  assert.match(await fp.locator('.frete-resultado').innerText(), /Jadlog/);
  await fp.getByRole('tab', { name: 'Otaku' }).click();
  assert.match(await fp.locator('.frete-resultado').innerText(), /16,70/, 'resultado persiste mesmo em categoria vazia');
  await fp.reload();
  assert.equal(await fp.locator('#frete-cep').inputValue(), '01310-100', 'CEP persiste ao recarregar');
  await f.close();

  // mobile: sem rolagem horizontal
  const m = await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const mp = await m.newPage();
  await mp.goto(url('/'));
  assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rolagem horizontal no celular');
  await mp.goto(url('/produto/garagem-oversized'));
  assert.ok(await mp.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('e2e ok');
} finally { await b.close(); srv.kill(); }
