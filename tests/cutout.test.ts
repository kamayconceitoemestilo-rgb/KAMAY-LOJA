import { test } from 'node:test';
import assert from 'node:assert/strict';
import { removeBackground, type Raw } from '../scripts/cutout';

/** Foto sintética de flat-lay: fundo cinza em degradê, peça off-white, sombra neutra embaixo. */
function flatLay(): Raw {
  const w = 400, h = 400, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const bg = 218 + Math.round((y / h) * 10);
    let [r, g, b] = [bg, bg, bg];
    // sombra do flat-lay: cinza neutro mais escuro, deslocada para baixo da peça
    if (x >= 105 && x < 305 && y >= 300 && y < 345) [r, g, b] = [182, 182, 182];
    // peça off-white (tom quente)
    if (x >= 100 && x < 300 && y >= 70 && y < 320) [r, g, b] = [240, 232, 214];
    // estampa escura no meio
    if (x >= 160 && x < 240 && y >= 140 && y < 220) [r, g, b] = [30, 30, 30];
    data.set([r, g, b, 255], i);
  }
  return { data, width: w, height: h };
}

test('recorte remove a sombra do flat-lay e mantém a peça', () => {
  const done = removeBackground(flatLay());
  assert.ok(done, 'recorte deveria funcionar numa foto de estúdio');
  const { data, width } = done.raw;
  const alphaAt = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  assert.equal(alphaAt(200, 180), 255, 'estampa mantida');
  assert.equal(alphaAt(130, 100), 255, 'tecido mantido');
  assert.ok(alphaAt(200, 335) < 30, 'sombra abaixo da peça removida (era o halo reclamado)');
  assert.ok(alphaAt(20, 20) < 30, 'fundo removido');
});

test('pixel transparente não guarda a cor cinza do fundo (sem halo ao redimensionar)', () => {
  const done = removeBackground(flatLay());
  assert.ok(done);
  const { data } = done.raw;
  // canto transparente: RGB preto, nunca o cinza ~220 do fundo
  assert.deepEqual([...data.subarray(0, 3)], [0, 0, 0]);
  let lightTransparent = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0 && data[i] > 200 && Math.abs(data[i] - data[i + 2]) < 8) lightTransparent++;
  }
  assert.equal(lightTransparent, 0, 'nenhum pixel transparente com cor de fundo clara neutra');
});
