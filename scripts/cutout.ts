a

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
