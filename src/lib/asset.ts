/** Resolve o endereço de uma imagem. A pré-visualização em arquivo único injeta __ASSETS__. */
export const asset = (url: string): string =>
  (typeof window !== 'undefined' && (window as any).__ASSETS__?.[url]) || url;
