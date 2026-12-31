/**
 * Remove o fundo liso de fotos de produto (só no build). Funciona quando o fundo é um tom uniforme (estúdio).
 * Se o fundo for irregular ou o resultado parecer errado, devolve null e a foto original é mantida.
 * O ideal continua sendo subir o PNG já com fundo transparente na Nuvemshop.
 *
 * Qualidade da borda (reclamação do Kamay em 2026-12-31: halo/franja em volta da peça
 * sobre o fundo escuro da arara). Causas corrigidas aqui:
 * 1. A sombra do flat-lay (cinza neutro, mais escura que o fundo) era classificada como
 *    peça e virava um contorno claro-acinzentado. Agora sombra é detectada (todos os
 *    canais abaixo do fundo, em quantidade parecida, sem o tom quente do tecido
 *    off-white) e removida — sem comer peça preta, que é muito mais escura que a sombra.
 * 2. O plano de fundo era puxado para baixo pela sombra na moldura da foto, então fundo
 *    claro perto da peça parecia "peça". O ajuste agora ignora resíduos escuros.
 * 3. Peça branca sobre fundo claro tem trechos quase iguais ao fundo: limiar único ou
 *    abre buraco na manga ou inclui o fundo. Usa histerese (núcleo forte cresce para
 *    pixels fracos conectados) + preenchimento de entalhes só onde o pixel parece tecido.
 * 4. A máscara é contraída ~2px (remove a transição tecido/fundo), o contorno é
 *    suavizado (gaussiana + limiar, sem serrilhado de JPEG) e o alpha tem rampa suave.
 * 5. Pixel transparente não guarda mais a cor do fundo: a cor da borda é estendida
 *    alguns pixels para fora (color bleeding) e o resto é preto. Sem isso, o
 *    redimensionamento (sharp/navegador) e o WebP com perdas vazam o cinza do fundo
 *    para dentro da borda — o halo clássico de "adesivo mal recortado".
 */
export interface Raw { data: Uint8Array; width: number; height: number } // RGBA

const WHITE = 245;         // acima disso, em todos os canais, é a margem branca em volta da foto
const WEAK = 10;           // diferença máxima (por canal) p/ pixel fraco ainda poder ser peça
const CORE = 18;           // diferença p/ pixel ser núcleo certo da peça

/** Ajusta um plano (a + b·x + c·y) por canal aos pixels da moldura: fundo de estúdio costuma ser um degradê suave. */
function fitPlane(samples: { x: number; y: number; v: number }[]): (x: number, y: number) => number {
  let coef = [0, 0, 0];
  let use = samples;
  for (let round = 0; round < 3; round++) {
    // equações normais 3×3
    const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], B = [0, 0, 0];
    for (const s of use) { const r = [1, s.x, s.y]; for (let i = 0; i < 3; i++) { B[i] += r[i] * s.v; for (let j = 0; j < 3; j++) A[i][j] += r[i] * r[j]; } }
    const det = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d = det(A);
    if (Math.abs(d) < 1e-6) { coef = [B[0] / Math.max(1, use.length), 0, 0]; break; }
    coef = [0, 1, 2].map(k => det(A.map((row, i) => row.map((val, j) => (j === k ? B[i] : val)))) / d);
    const f = (x: number, y: number) => coef[0] + coef[1] * x + coef[2] * y;
    // Assimétrico: resíduo escuro na moldura é sombra da peça, não fundo — ignorar,
    // senão o fundo estimado fica escuro demais e o fundo claro vizinho vira "peça".
    use = samples.filter(s => { const r = s.v - f(s.x, s.y); return r >= -6 && r <= 14; });
    if (use.length < samples.length * 0.5) break;
  }
  return (x, y) => coef[0] + coef[1] * x + coef[2] * y;
}

export function removeBackground(input: Raw): { raw: Raw; removed: number } | null {
  return attempt(input, WEAK, true);
}

function attempt(input: Raw, weakThreshold: number, allowRetry: boolean): { raw: Raw; removed: number } | null {
  let { width: w, height: h } = input;
  let px = input.data;

  // 1) Margem branca em volta da foto (comum em mockups): recorta no retângulo da foto.
  const nonWhite = (i: number) => px[i * 4] < WHITE || px[i * 4 + 1] < WHITE || px[i * 4 + 2] < WHITE;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (nonWhite(y * w + x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const inset = 2;
  x0 += inset; y0 += inset; x1 -= inset; y1 -= inset;
  if (x1 - x0 < 40 || y1 - y0 < 40) return null;
  if (x0 > 2 || y0 > 2 || x1 < w - 3 || y1 < h - 3) {
    const nw = x1 - x0 + 1, nh = y1 - y0 + 1, next = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) next.set(px.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x0 + nw) * 4), y * nw * 4);
    px = next; w = nw; h = nh;
  }
  const n = w * h;

  // 2) Fundo estimado por canal a partir da moldura da foto.
  const ring = 4;
  const planes = [0, 1, 2].map(c => {
    const samples: { x: number; y: number; v: number }[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < ring || y < ring || x >= w - ring || y >= h - ring) samples.push({ x, y, v: px[(y * w + x) * 4 + c] });
    return fitPlane(samples);
  });

  // 3) Classificação com histerese e remoção de sombra do flat-lay.
  // Sombra: todos os canais abaixo do fundo, em quantidade parecida (cinza neutro),
  // não tão escura quanto tecido preto e sem o calor (R−B) do tecido off-white.
  const dmax = new Float32Array(n);
  const shadow = new Uint8Array(n);
  const weak = new Uint8Array(n);
  const core = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const bg = [planes[0](x, y), planes[1](x, y), planes[2](x, y)];
    const diff = [px[i * 4] - bg[0], px[i * 4 + 1] - bg[1], px[i * 4 + 2] - bg[2]];
    const d = Math.max(Math.abs(diff[0]), Math.abs(diff[1]), Math.abs(diff[2]));
    dmax[i] = d;
    const mx = Math.max(...diff), mn = Math.min(...diff), mean = (diff[0] + diff[1] + diff[2]) / 3;
    const chroma = (px[i * 4] - px[i * 4 + 2]) - (bg[0] - bg[2]);
    if (mx < -6 && mx - mn < 14 && mean > -110 && chroma < 8) shadow[i] = 1;
    if (d > weakThreshold && !shadow[i]) weak[i] = 1;
    if (d > CORE && !shadow[i]) core[i] = 1;
  }

  // Regiões fracas só viram peça se contêm núcleo forte suficiente (manga branca
  // desconectada do corpo continua; mancha de fundo sem núcleo, não).
  const label = new Int32Array(n).fill(-1);
  const coreSize: number[] = [];
  const stack: number[] = [];
  const neighbors = (i: number) => {
    const x = i % w;
    return [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < n - w ? i + w : -1];
  };
  for (let s = 0; s < n; s++) {
    if (!weak[s] || label[s] >= 0) continue;
    const id = coreSize.length;
    let size = 0;
    stack.push(s); label[s] = id;
    while (stack.length) {
      const i = stack.pop()!;
      if (core[i]) size++;
      for (const j of neighbors(i)) if (j >= 0 && weak[j] && label[j] < 0) { label[j] = id; stack.push(j); }
    }
    coreSize.push(size);
  }
  const thresh = Math.max(300, n * 0.001);
  let mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = label[i] >= 0 && coreSize[label[i]] >= thresh ? 1 : 0;
  if (!mask.some(v => v)) return null;

  // Morfologia via imagem integral (janela quadrada de raio R).
  const morph = (src: Uint8Array, dilate: boolean, R: number) => {
    const sat = new Int32Array((w + 1) * (h + 1)), out = new Uint8Array(n);
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += src[y * w + x]; sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const xa = Math.max(0, x - R), xb = Math.min(w, x + R + 1), ya = Math.max(0, y - R), yb = Math.min(h, y + R + 1);
      const cnt = sat[yb * (w + 1) + xb] - sat[ya * (w + 1) + xb] - sat[yb * (w + 1) + xa] + sat[ya * (w + 1) + xa];
      out[y * w + x] = dilate ? (cnt > 0 ? 1 : 0) : (cnt === (xb - xa) * (yb - ya) ? 1 : 0);
    }
    return out;
  };
  const closing = (src: Uint8Array, R: number) => morph(morph(src, true, R), false, R);
  const opening = (src: Uint8Array, R: number) => morph(morph(src, false, R), true, R);
  const fillHoles = (src: Uint8Array) => {
    const outside = new Uint8Array(n);
    for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if (!src[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) { outside[i] = 1; stack.push(i); } }
    while (stack.length) {
      const i = stack.pop()!;
      for (const j of neighbors(i)) if (j >= 0 && !src[j] && !outside[j]) { outside[j] = 1; stack.push(j); }
    }
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = outside[i] ? 0 : 1;
    return out;
  };

  // 4) Entalhes de tecido claro (ex.: manga branca quase igual ao fundo): fechamento
  // largo, mas só aceita o pixel acrescentado se ele parecer tecido — fundo de verdade
  // (axila) e sombra continuam fora.
  const closedWide = closing(mask, 7);
  for (let i = 0; i < n; i++) if (closedWide[i] && dmax[i] > 3 && !shadow[i]) mask[i] = 1;
  // Fechamento menor sela canais estreitos; abertura tira pontas/ruído da borda.
  mask = fillHoles(closing(mask, 4));
  mask = fillHoles(opening(mask, 2));

  // 5) Contorno suave: gaussiana + limiar tira o serrilhado do ruído JPEG.
  const blur = (src: Float32Array, sigma: number) => {
    const R = Math.max(1, Math.round(sigma * 3));
    const kernel: number[] = [];
    let sum = 0;
    for (let k = -R; k <= R; k++) { const v = Math.exp(-(k * k) / (2 * sigma * sigma)); kernel.push(v); sum += v; }
    for (let k = 0; k < kernel.length; k++) kernel[k] /= sum;
    const tmp = new Float32Array(n), out = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -R; k <= R; k++) acc += kernel[k + R] * src[y * w + Math.min(w - 1, Math.max(0, x + k))];
      tmp[y * w + x] = acc;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = -R; k <= R; k++) acc += kernel[k + R] * tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x];
      out[y * w + x] = acc;
    }
    return out;
  };
  const smooth = blur(Float32Array.from(mask), 1.1);
  for (let i = 0; i < n; i++) mask[i] = smooth[i] > 0.5 ? 1 : 0;
  mask = fillHoles(mask);

  // 6) Contração da máscara: remove a faixa de transição tecido/fundo (anti-aliasing
  // misturado com o cinza do estúdio) — é ela que vira franja clara no fundo escuro.
  const erodeSteps = Math.min(w, h) >= 600 ? 2 : 1;
  for (let step = 0; step < erodeSteps; step++) {
    const next = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (!mask[i]) continue;
      const x = i % w;
      if (x > 0 && x < w - 1 && i >= w && i < n - w && mask[i - 1] && mask[i + 1] && mask[i - w] && mask[i + w]) next[i] = 1;
    }
    mask = next;
  }

  // 6b) Reconecta fragmento grande separado por uma faixa estreita de sombra de
  // costura (visto na manga da Cristo vive branca: a manga flutuava destacada do
  // corpo). Busca o caminho mais curto do corpo ao fragmento e desenha uma ponte
  // com a cor original da foto ali — na costura, isso lê como dobra do tecido.
  {
    const comp = new Int32Array(n).fill(-1);
    const sizes: number[] = [];
    for (let s = 0; s < n; s++) {
      if (!mask[s] || comp[s] >= 0) continue;
      const id = sizes.length;
      let size = 0;
      stack.push(s); comp[s] = id;
      while (stack.length) {
        const i = stack.pop()!; size++;
        for (const j of neighbors(i)) if (j >= 0 && mask[j] && comp[j] < 0) { comp[j] = id; stack.push(j); }
      }
      sizes.push(size);
    }
    const main = sizes.indexOf(Math.max(...sizes));
    const fragments = new Set(sizes.map((s, id) => (id !== main && s >= thresh ? id : -1)).filter(id => id >= 0));
    if (fragments.size && allowRetry) {
      // Peça branca quase igual ao fundo (Cristo vive branca): com o limiar normal a
      // manga se destaca do corpo. Recalcula com limiar fraco menor só nesta foto;
      // nas demais ele traria serrilhado, por isso não é o padrão.
      const retry = attempt(input, 6, false);
      if (retry) return retry;
    }
    if (fragments.size) {
      // BFS a partir do corpo, guardando o caminho, até tocar um fragmento.
      const parent = new Int32Array(n).fill(-2);
      const queue: number[] = [];
      for (let i = 0; i < n; i++) if (comp[i] === main) { parent[i] = -1; queue.push(i); }
      const reached = new Set<number>();
      for (let head = 0; head < queue.length && reached.size < fragments.size; head++) {
        const i = queue[head];
        for (const j of neighbors(i)) {
          if (j < 0 || parent[j] !== -2) continue;
          parent[j] = i;
          if (comp[j] >= 0 && fragments.has(comp[j])) {
            // caminho de volta ao corpo: carimba um disco ao longo dele
            let steps = 0;
            for (let p = j; p >= 0; p = parent[p]) steps++;
            if (steps <= 40) {
              const R = Math.max(4, Math.round(steps / 3));
              for (let p = j; p >= 0; p = parent[p]) {
                const px0 = p % w, py0 = (p / w) | 0;
                for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
                  if (dx * dx + dy * dy > R * R) continue;
                  const xx = px0 + dx, yy = py0 + dy;
                  if (xx >= 0 && xx < w && yy >= 0 && yy < h) mask[yy * w + xx] = 1;
                }
              }
            }
            reached.add(comp[j]);
          }
          queue.push(j);
        }
      }
    }
  }

  // 7) Alpha com rampa gaussiana curta (~2px): borda de tecido, sem degrau nem halo.
  const ramp = blur(Float32Array.from(mask), 0.9);
  const alpha = new Uint8Array(n);
  let kept = 0, maskArea = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.min(1, Math.max(0, (ramp[i] - 0.18) / 0.64));
    alpha[i] = Math.round(a * 255);
    if (alpha[i] > 127) kept++;
    if (mask[i]) maskArea++;
  }

  // 8) Conferência: se o resultado não parece uma peça inteira, não mexe na foto.
  const ratio = kept / n;
  let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
  for (let i = 0; i < n; i++) if (mask[i]) { const x = i % w, y = (i / w) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  const boxFill = maskArea / Math.max(1, (bx1 - bx0 + 1) * (by1 - by0 + 1));
  const touches = [bx0 <= 1, by0 <= 1, bx1 >= w - 2, by1 >= h - 2].filter(Boolean).length;
  if (process.env.CUT_DEBUG) console.log({ ratio, boxFill, touches, w, h, bx0, by0, bx1, by1 });
  if (ratio < 0.08 || ratio > 0.8 || boxFill < 0.3 || touches >= 2) return null;

  // 9) Cor da borda estendida para fora (color bleeding) e resto preto: pixel
  // transparente com a cor cinza do fundo vaza para a borda ao redimensionar/encodar.
  const out = new Uint8Array(n * 4);
  const dist = new Int16Array(n).fill(-1);
  const queue: number[] = [];
  for (let i = 0; i < n; i++) if (alpha[i] > 0) {
    out[i * 4] = px[i * 4]; out[i * 4 + 1] = px[i * 4 + 1]; out[i * 4 + 2] = px[i * 4 + 2];
    dist[i] = 0; queue.push(i);
  }
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    if (dist[i] >= 8) continue;
    for (const j of neighbors(i)) {
      if (j < 0 || dist[j] >= 0) continue;
      dist[j] = dist[i] + 1;
      out[j * 4] = out[i * 4]; out[j * 4 + 1] = out[i * 4 + 1]; out[j * 4 + 2] = out[i * 4 + 2];
      queue.push(j);
    }
  }
  for (let i = 0; i < n; i++) out[i * 4 + 3] = alpha[i];
  return { raw: { data: out, width: w, height: h }, removed: 1 - ratio };
}

/** Baixa, recorta e devolve WebP com transparência (bem mais leve que PNG). Qualquer falha devolve null (mantém a foto original). */
export async function cutoutFromUrl(url: string): Promise<Buffer | null> {
  try {
    if (!/^https:\/\//.test(url)) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > 15_000_000) return null;
    return await cutoutFromBuffer(Buffer.from(await res.arrayBuffer()));
  } catch (e) {
    console.warn(`[kamay] recorte de fundo ignorado (${(e as Error).message})`);
    return null;
  }
}

export async function cutoutFromBuffer(input: Buffer): Promise<Buffer | null> {
  try {
    const { default: sharp } = await import('sharp');
    const { data, info } = await sharp(input)
      .resize({ width: 1024, withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const done = removeBackground({ data, width: info.width, height: info.height });
    if (!done) return null;
    // done.raw pode ser menor que a foto (margem branca recortada): usar as dimensões dele.
    return await sharp(Buffer.from(done.raw.data), { raw: { width: done.raw.width, height: done.raw.height, channels: 4 } }).trim()
      // moldura 6:7, a mesma das imagens da arara e do 3D, com a peça centralizada
      .resize({ width: 820, height: 960, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .extend({ top: 22, bottom: 22, left: 20, right: 20, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      // qualidade alta no alpha: WebP com perdas também cria franja em volta da borda
      .webp({ quality: 93, alphaQuality: 100, effort: 5 }).toBuffer();
  } catch (e) {
    console.warn(`[kamay] recorte de fundo ignorado (${(e as Error).message})`);
    return null;
  }
}
