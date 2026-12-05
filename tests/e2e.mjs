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
