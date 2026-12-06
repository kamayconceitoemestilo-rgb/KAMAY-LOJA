/**
 * Remove o fundo liso de fotos de produto (só no build). Funciona quando o fundo é um tom uniforme (estúdio).
 * Se o fundo for irregular ou o resultado parecer errado, devolve null e a foto original é mantida.
 * O ideal continua sendo subir o PNG já com fundo transparente na Nuvemshop.
 */
export interface Raw { data: Uint8Array; width: number; height: number } // RGBA

const FLOOD = 10;          // diferença máxima de cor para contar como fundo
const STEP = 5;            // salto máximo entre vizinhos (bordas da peça barram o preenchimento)
const SHADOW_MIN = 8, SHADOW_MAX = 60, SHADOW_DEPTH = 70;

export function removeBackground(img: Raw): { raw: Raw; removed: number } | null {
  const { width: w, height: h } = img;
  const px = img.data;
  const n = w * h;
  const at = (i: number, c: number) => px[i * 4 + c];

  // cor do fundo = mediana da moldura da imagem
  const frame: number[] = [];
  for (let x = 0; x < w; x++) { frame.push(x, (h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { frame.push(y * w, y * w + w - 1); }
  const med = (c: number) => { const v = frame.map(i => at(i, c)).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bg = [med(0), med(1), med(2)];
  const dist = (i: number) => Math.max(Math.abs(at(i, 0) - bg[0]), Math.abs(at(i, 1) - bg[1]), Math.abs(at(i, 2) - bg[2]));
  // moldura precisa ser quase toda do mesmo tom, senão o fundo não é liso
  if (frame.filter(i => dist(i) <= 30).length / frame.length < 0.92) return null;

  const gone = new Uint8Array(n);
  const stepOk = (a: number, b: number) =>
    Math.max(Math.abs(at(a, 0) - at(b, 0)), Math.abs(at(a, 1) - at(b, 1)), Math.abs(at(a, 2) - at(b, 2))) <= STEP;
  const queue: number[] = [];
  for (const i of frame) if (dist(i) <= FLOOD && !gone[i]) { gone[i] = 1; queue.push(i); }
  const neighbours = (i: number) => {
    const x = i % w, out: number[] = [];
    if (x > 0) out.push(i - 1); if (x < w - 1) out.push(i + 1);
    if (i >= w) out.push(i - w); if (i < n - w) out.push(i + w);
    return out;
  };
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    for (const j of neighbours(i)) if (!gone[j] && dist(j) <= FLOOD && stepOk(i, j)) { gone[j] = 1; queue.push(j); }
  }

  // sombra suave sob a peça: cinza, mais escura que o fundo, encostada no que já foi removido
  const depth = new Uint16Array(n);
  let frontier = queue.slice();
  for (let d = 1; d <= SHADOW_DEPTH && frontier.length; d++) {
    const next: number[] = [];
    for (const i of frontier) for (const j of neighbours(i)) {
      if (gone[j]) continue;
      const dark = ((bg[0] + bg[1] + bg[2]) - (at(j, 0) + at(j, 1) + at(j, 2))) / 3;
      const grey = Math.max(at(j, 0), at(j, 1), at(j, 2)) - Math.min(at(j, 0), at(j, 1), at(j, 2)) <= 14;
      if (grey && dark >= SHADOW_MIN && dark <= SHADOW_MAX) { gone[j] = 1; depth[j] = d; next.push(j); }
    }
    frontier = next;
  }

  let removed = 0;
  for (let i = 0; i < n; i++) removed += gone[i];
  const ratio = removed / n;
  // peça deve ocupar uma parte razoável da foto; senão o resultado é suspeito
  if (ratio < 0.12 || ratio > 0.88) return null;

  const out = new Uint8Array(px);
  for (let i = 0; i < n; i++) {
    if (gone[i]) { out[i * 4 + 3] = 0; continue; }
    // borda suave: pixel da peça encostado no vazio fica meio transparente
    if (neighbours(i).some(j => gone[j])) out[i * 4 + 3] = 170;
  }
  return { raw: { data: out, width: w, height: h }, removed: ratio };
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
