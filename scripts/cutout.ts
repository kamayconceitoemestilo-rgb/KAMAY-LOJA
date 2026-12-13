/**
 * Remove o fundo liso de fotos de produto (só no build). Funciona quando o fundo é um tom uniforme (estúdio).
 * Se o fundo for irregular ou o resultado parecer errado, devolve null e a foto original é mantida.
 * O ideal continua sendo subir o PNG já com fundo transparente na Nuvemshop.
 */
export interface Raw { data: Uint8Array; width: number; height: number } // RGBA

const T = 8;               // diferença máxima (por canal) entre o pixel e o fundo estimado para ainda ser fundo
const WHITE = 245;         // acima disso, em todos os canais, é a margem branca em volta da foto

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
    use = samples.filter(s => Math.abs(s.v - f(s.x, s.y)) <= 12); // descarta o que não é fundo (ex.: ponta de manga)
    if (use.length < samples.length * 0.5) break;
  }
  return (x, y) => coef[0] + coef[1] * x + coef[2] * y;
}

export function removeBackground(input: Raw): { raw: Raw; removed: number } | null {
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
  const isPiece = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const d = Math.max(Math.abs(px[i * 4] - planes[0](x, y)), Math.abs(px[i * 4 + 1] - planes[1](x, y)), Math.abs(px[i * 4 + 2] - planes[2](x, y)));
    if (d > T) isPiece[i] = 1;
  }

  // 3) Maior região conectada = a peça (descarta manchas soltas).
  const label = new Int32Array(n).fill(-1);
  let best = -1, bestSize = 0, count = 0;
  const stack: number[] = [];
  for (let s = 0; s < n; s++) {
    if (!isPiece[s] || label[s] >= 0) continue;
    let size = 0; stack.push(s); label[s] = count;
    while (stack.length) {
      const i = stack.pop()!; size++;
      const x = i % w;
      if (x > 0 && isPiece[i - 1] && label[i - 1] < 0) { label[i - 1] = count; stack.push(i - 1); }
      if (x < w - 1 && isPiece[i + 1] && label[i + 1] < 0) { label[i + 1] = count; stack.push(i + 1); }
      if (i >= w && isPiece[i - w] && label[i - w] < 0) { label[i - w] = count; stack.push(i - w); }
      if (i < n - w && isPiece[i + w] && label[i + w] < 0) { label[i + w] = count; stack.push(i + w); }
    }
    if (size > bestSize) { bestSize = size; best = count; }
    count++;
  }
  if (best < 0) return null;
  let mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = label[i] === best ? 1 : 0;

  // 4) Fecha buracos: o que o fundo (a partir das bordas) não alcança pertence à peça.
  const outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const x = i % w, y = (i / w) | 0; if (!mask[i] && (x === 0 || y === 0 || x === w - 1 || y === h - 1)) { outside[i] = 1; stack.push(i); } }
  while (stack.length) {
    const i = stack.pop()!, x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < n - w ? i + w : -1])
      if (j >= 0 && !mask[j] && !outside[j]) { outside[j] = 1; stack.push(j); }
  }
  for (let i = 0; i < n; i++) mask[i] = outside[i] ? 0 : 1;

  // 5) Contorno suave: média numa janela 5×5 vira a transparência da borda.
  const R = 2;
  const alpha = new Uint8Array(n);
  const sat = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += mask[y * w + x]; sat[(y + 1) * (w + 1) + x + 1] = sat[y * (w + 1) + x + 1] + row; } }
  let kept = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xa = Math.max(0, x - R), xb = Math.min(w, x + R + 1), ya = Math.max(0, y - R), yb = Math.min(h, y + R + 1);
    const cnt = sat[yb * (w + 1) + xb] - sat[ya * (w + 1) + xb] - sat[yb * (w + 1) + xa] + sat[ya * (w + 1) + xa];
    const f = cnt / ((xb - xa) * (yb - ya));
    const a = mask[y * w + x] ? Math.min(255, Math.round(f * 255 * 1.6)) : Math.max(0, Math.round((f - 0.5) * 255 * 2));
    alpha[y * w + x] = a; if (a > 127) kept++;
  }

  // 6) Conferência: se o resultado não parece uma peça inteira, não mexe na foto.
  const ratio = kept / n;
  let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
  for (let i = 0; i < n; i++) if (mask[i]) { const x = i % w, y = (i / w) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
  const boxFill = bestSize / ((bx1 - bx0 + 1) * (by1 - by0 + 1));
  const touches = [bx0 <= 1, by0 <= 1, bx1 >= w - 2, by1 >= h - 2].filter(Boolean).length;
  if (process.env.CUT_DEBUG) console.log({ ratio, boxFill, touches, w, h, bx0, by0, bx1, by1 });
  if (ratio < 0.08 || ratio > 0.8 || boxFill < 0.3 || touches >= 2) return null;

  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n * 4; i++) out[i] = px[i];
  for (let i = 0; i < n; i++) out[i * 4 + 3] = alpha[i];
  return { raw: { data: out, width: w, height: h }, removed: 1 - ratio };
}

/** Baixa, recorta e devolve PNG. Qualquer falha devolve null (mantém a foto original). */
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
    return await sharp(Buffer.from(done.raw.data), { raw: { width: info.width, height: info.height, channels: 4 } }).trim()
      // moldura 6:7, a mesma das imagens da arara e do 3D, com a peça centralizada
      .resize({ width: 820, height: 960, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .extend({ top: 22, bottom: 22, left: 20, right: 20, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9 }).toBuffer();
  } catch (e) {
    console.warn(`[kamay] recorte de fundo ignorado (${(e as Error).message})`);
    return null;
  }
}
