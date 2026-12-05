/** Ponto de entrada do servidor para /api/checkout. Empacotado em dist-server/checkout.mjs pelo build. */
import { mockProvider } from './commerce/mockProvider';
import { configFromEnv } from './commerce/nuvemshop/config';
import { createNuvemshopProvider } from './commerce/nuvemshop/adapter';
import type { CommerceProvider } from './commerce/CommerceProvider';

const hits = new Map<string, number[]>();
/** Proteção simples contra abuso: 10 inícios de checkout por minuto por IP (cada um gasta várias chamadas da cota da loja). */
export function allow(ip: string, now = Date.now()): boolean {
  const recent = (hits.get(ip) ?? []).filter(t => now - t < 60_000);
  recent.push(now); hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length <= 10;
}

export async function handleCheckout(input: { body: string; cookie?: string; ip?: string }, provider?: CommerceProvider) {
  const json = (status: number, body: object) => ({ status, body: JSON.stringify(body) });
  if (input.body.length > 16_384) return json(413, { ok: false, reason: 'Pedido grande demais.' });
  if (!allow(input.ip ?? 'desconhecido')) return json(429, { ok: false, reason: 'Muitas tentativas. Aguarde um minuto.' });
  let parsed: unknown;
  try { parsed = JSON.parse(input.body); } catch { return json(400, { ok: false, reason: 'Pedido inválido.' }); }

  const p = provider ?? ((process.env.COMMERCE_PROVIDER ?? '').trim().replace(/^["']|["']$/g, '').trim().toLowerCase() === 'nuvemshop' ? createNuvemshopProvider(configFromEnv(process.env)) : mockProvider);
  const result = await p.createCheckout(parsed as never, { cookie: input.cookie, buyerIp: input.ip });
  return json(result.ok ? 200 : 502, result);
}
