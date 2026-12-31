import type { Product } from '../domain/types';

/**
 * Cálculo de frete pela Storefront API pública da Nuvemshop.
 * O ID da loja é um identificador público (não é segredo). Nenhum token
 * é usado aqui: o token da Nuvemshop é só do servidor e nunca vai ao navegador.
 * Referência: docs/storefront-api.openapi.json (operação Shipping options).
 */
export const SHIPPING_STORE_ID = '8543835';
export const SHIPPING_API_BASE = 'https://storefront-api.tiendanube.com/2026-11';
export const SHIPPING_STORAGE_KEY = 'kamay:frete:v1';
/** Depois disso o resultado continua exibido, mas marcado como antigo. */
export const SHIPPING_STALE_MS = 24 * 60 * 60 * 1000;

export interface ShippingOption {
  code: string;
  name: string;
  detail?: string;
  /** Em centavos. */
  priceCents: number;
  /** Prazo em texto pronto para exibir (ex.: "Chega entre 12/01 e 12/01"). */
  etaText?: string;
}

export interface StoredShipping {
  /** CEP digitado pelo cliente (só dígitos), guardado mesmo antes de calcular. */
  cep: string;
  /** CEP ao qual as opções abaixo pertencem (pode diferir do digitado). */
  resultCep?: string;
  options: ShippingOption[];
  /** Epoch ms do cálculo; null quando só há o CEP digitado. */
  calculatedAt: number | null;
}

export type ShippingErrorKind = 'invalid-cep' | 'no-options' | 'rate-limit' | 'unavailable' | 'network' | 'unknown';

export class ShippingError extends Error {
  constructor(public kind: ShippingErrorKind, message: string) {
    super(message);
    this.name = 'ShippingError';
  }
}

export const onlyDigits = (value: string) => value.replace(/\D/g, '').slice(0, 8);

/** Máscara 00000-000 aplicada enquanto digita. */
export function formatCep(value: string): string {
  const digits = onlyDigits(value);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

export function isValidCep(value: string): boolean {
  const digits = onlyDigits(value);
  return digits.length === 8 && !/^(\d)\1{7}$/.test(digits);
}

/** "16.70" -> 1670; "0" -> 0; inválido -> null. */
export function parsePriceToCents(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.round(value * 100);
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/\s/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [reais, cents = ''] = normalized.split('.');
  return Number(reais) * 100 + Number(cents.padEnd(2, '0'));
}

function etaFrom(raw: Record<string, unknown>): string | undefined {
  if (typeof raw.date === 'string' && raw.date.trim()) return raw.date.trim();
  const days = raw.days_until as Record<string, unknown> | undefined;
  const start = days?.working_start ?? days?.start;
  const end = days?.working_end ?? days?.end;
  if (typeof start === 'number' && typeof end === 'number') {
    if (start === end) return start === 1 ? 'Chega em 1 dia útil' : `Chega em ${start} dias úteis`;
    return `Chega em ${start} a ${end} dias úteis`;
  }
  return undefined;
}

/** Converte a resposta da API em opções exibíveis; entradas inválidas são descartadas. */
export function mapShippingOptions(payload: unknown): ShippingOption[] {
  const list = (payload as { shipping_options?: unknown })?.shipping_options;
  if (!Array.isArray(list)) return [];
  const options: ShippingOption[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const priceCents = parsePriceToCents(raw.price);
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name || priceCents === null) continue;
    options.push({
      code: typeof raw.code === 'string' && raw.code ? raw.code : name,
      name,
      detail: typeof raw.detail === 'string' && raw.detail.trim() ? raw.detail.trim() : undefined,
      priceCents,
      etaText: etaFrom(raw),
    });
  }
  return options.sort((a, b) => a.priceCents - b.priceCents);
}

function parseOption(raw: unknown): ShippingOption | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== 'string' || !o.name.trim()) return null;
  if (typeof o.priceCents !== 'number' || !Number.isFinite(o.priceCents) || o.priceCents < 0) return null;
  return {
    code: typeof o.code === 'string' && o.code ? o.code : o.name,
    name: o.name,
    detail: typeof o.detail === 'string' && o.detail ? o.detail : undefined,
    priceCents: Math.round(o.priceCents),
    etaText: typeof o.etaText === 'string' && o.etaText ? o.etaText : undefined,
  };
}

/**
 * Lê o que foi guardado no navegador. Dado corrompido/inválido vira null
 * (nunca quebra a página); resultado antigo é mantido e sinalizado via isStale.
 */
export function parseStoredShipping(raw: unknown): StoredShipping | null {
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { return null; }
  }
  if (!value || typeof value !== 'object') return null;
  const o = value as Record<string, unknown>;
  const cep = typeof o.cep === 'string' ? onlyDigits(o.cep) : '';
  if (!cep) return null;
  const options = Array.isArray(o.options)
    ? o.options.map(parseOption).filter((x): x is ShippingOption => x !== null)
    : [];
  const calculatedAt = typeof o.calculatedAt === 'number' && Number.isFinite(o.calculatedAt) && o.calculatedAt > 0
    ? o.calculatedAt
    : null;
  const resultCep = typeof o.resultCep === 'string' && isValidCep(o.resultCep)
    ? onlyDigits(o.resultCep)
    : (options.length && isValidCep(cep) ? cep : undefined);
  return { cep, resultCep, options: resultCep ? options : [], calculatedAt: resultCep ? calculatedAt : null };
}

export const isStale = (stored: StoredShipping | null, now = Date.now()): boolean =>
  !!stored?.calculatedAt && now - stored.calculatedAt > SHIPPING_STALE_MS;

const numericVariantId = (id: string): number | null => {
  if (!/^\d+$/.test(id)) return null;
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/**
 * Peça representativa para estimar o frete de 1 peça: primeira variante
 * numérica em estoque do catálogo. No modo demonstrativo os IDs são
 * textuais e isto devolve null (aí buscamos uma variante real na API).
 */
export function pickRepresentativeVariantId(products: Product[]): number | null {
  for (const product of products) {
    for (const variant of product.variants) {
      const id = numericVariantId(variant.id);
      if (id && variant.available) return id;
    }
  }
  for (const product of products) {
    for (const variant of product.variants) {
      const id = numericVariantId(variant.id);
      if (id) return id;
    }
  }
  return null;
}

/** Extrai uma variante real (em estoque, se possível) da resposta pública de produtos. */
export function pickVariantFromApiProducts(payload: unknown): number | null {
  const data = (payload as { data?: unknown })?.data;
  if (!Array.isArray(data)) return null;
  let fallback: number | null = null;
  for (const product of data) {
    const variants = (product as { variants?: unknown })?.variants;
    if (!Array.isArray(variants)) continue;
    for (const variant of variants) {
      if (!variant || typeof variant !== 'object') continue;
      const v = variant as Record<string, unknown>;
      const id = typeof v.id === 'number' && v.id > 0 ? v.id : null;
      if (!id || v.visible === false) continue;
      fallback ??= id;
      const stock = typeof v.stock === 'number' ? v.stock : null;
      if (stock === null || stock > 0) return id;
    }
  }
  return fallback;
}

type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

async function fetchRealVariantId(fetchFn: FetchFn): Promise<number> {
  let response: Response;
  try {
    response = await fetchFn(
      `${SHIPPING_API_BASE}/stores/${SHIPPING_STORE_ID}/products?per_page=5&fields=id,name,variants`,
      { headers: { Accept: 'application/json' } },
    );
  } catch {
    throw new ShippingError('network', 'Não foi possível falar com a loja agora. Confira sua conexão e tente de novo.');
  }
  if (!response.ok) throw errorForStatus(response.status);
  const variantId = pickVariantFromApiProducts(await response.json().catch(() => null));
  if (!variantId) throw new ShippingError('unavailable', 'Não encontramos uma peça disponível para estimar o frete agora.');
  return variantId;
}

function errorForStatus(status: number): ShippingError {
  if (status === 422) return new ShippingError('invalid-cep', 'Esse CEP não foi reconhecido. Confira os números e tente de novo.');
  if (status === 429) return new ShippingError('rate-limit', 'Muitos cálculos seguidos. Aguarde um instante e tente novamente.');
  if (status === 503 || status === 404) return new ShippingError('unavailable', 'O cálculo de frete está indisponível no momento. Você ainda pode ver o frete no checkout.');
  return new ShippingError('unknown', 'Não foi possível calcular o frete agora. Tente novamente em instantes.');
}

/**
 * Calcula o frete de 1 peça para o CEP informado.
 * Sem variantId numérico (modo demonstrativo), busca uma variante real
 * pela API pública — o valor exibido é sempre o da loja, nunca inventado.
 */
export async function fetchShippingOptions(
  cep: string,
  opts: { variantId?: number | null; fetchFn?: FetchFn } = {},
): Promise<ShippingOption[]> {
  if (!isValidCep(cep)) throw new ShippingError('invalid-cep', 'Digite um CEP válido com 8 números.');
  const fetchFn = opts.fetchFn ?? fetch;
  const variantId = opts.variantId ?? (await fetchRealVariantId(fetchFn));
  let response: Response;
  try {
    response = await fetchFn(`${SHIPPING_API_BASE}/stores/${SHIPPING_STORE_ID}/shipping-options`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ zip_code: onlyDigits(cep), variant_id: variantId, quantity: 1 }),
    });
  } catch {
    throw new ShippingError('network', 'Não foi possível falar com a loja agora. Confira sua conexão e tente de novo.');
  }
  if (!response.ok) throw errorForStatus(response.status);
  const options = mapShippingOptions(await response.json().catch(() => null));
  if (!options.length) {
    throw new ShippingError('no-options', 'Nenhuma opção de entrega foi encontrada para esse CEP. Confira o CEP ou veja o frete no checkout.');
  }
  return options;
}
