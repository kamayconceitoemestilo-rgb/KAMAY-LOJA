// Netlify Function: mantém o token da Nuvemshop no ambiente do servidor.
import { handleCheckout } from '../../dist-server/checkout.mjs';

export default async (request) => {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { allow: 'POST' } });
  }

  try {
    const body = await request.text();
    const cookie = request.headers.get('cookie') ?? undefined;
    const forwarded = request.headers.get('x-nf-client-connection-ip')
      ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      ?? '';
    const result = await handleCheckout({ body, cookie, ip: forwarded });
    return new Response(result.body, {
      status: result.status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
      },
    });
  } catch (error) {
    console.error('[KAMAY] checkout function error:', error);
    return Response.json(
      { ok: false, reason: 'Não foi possível abrir o checkout. Tente novamente.' },
      { status: 500, headers: { 'cache-control': 'no-store' } },
    );
  }
};
