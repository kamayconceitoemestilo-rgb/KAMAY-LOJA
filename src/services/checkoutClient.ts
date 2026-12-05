import type { CheckoutRequest, CheckoutResult } from '../domain/types';

export const DEMO_REASON = 'Esta é uma loja demonstrativa: o checkout da Nuvemshop ainda não está conectado. Nenhum pedido foi criado e nada foi cobrado.';

/** No navegador: em modo demo responde localmente; com loja real chama o servidor próprio, que guarda o token. */
export async function startCheckout(request: CheckoutRequest, demo: boolean): Promise<CheckoutResult> {
  if (demo) return { ok: false, reason: DEMO_REASON };
  try {
    const res = await fetch('/api/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) });
    const body = await res.json().catch(() => null) as CheckoutResult | null;
    if (body && typeof body.ok === 'boolean') return body;
    return { ok: false, reason: 'Não foi possível abrir o checkout. Sua sacola está salva; tente novamente em instantes.' };
  } catch {
    return { ok: false, reason: 'Sem conexão com a loja. Verifique a internet e tente novamente.' };
  }
}
