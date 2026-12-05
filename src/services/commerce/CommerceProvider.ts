import type { Catalog, CheckoutRequest, CheckoutResult } from '../../domain/types';

/** Contrato que qualquer plataforma precisa cumprir. A interface não importa nada específico de plataforma. */
export interface CheckoutContext {
  /** Cabeçalho Cookie do comprador, repassado para a Nuvemshop atribuir o pedido. */
  cookie?: string;
  /** IP do comprador, visto pelo servidor. */
  buyerIp?: string;
}

export interface CommerceProvider {
  readonly name: string;
  getCatalog(): Promise<Catalog>;
  /** Devolve a URL do checkout oficial. Nunca processa pagamento. */
  createCheckout(request: CheckoutRequest, context?: CheckoutContext): Promise<CheckoutResult>;
}
