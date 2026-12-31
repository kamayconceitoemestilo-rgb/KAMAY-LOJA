import { useEffect, useMemo, useRef, useState } from 'react';
import type { Product } from '../domain/types';
import { formatPrice } from '../lib/catalog';
import {
  SHIPPING_STORAGE_KEY, ShippingError, fetchShippingOptions, formatCep, isStale, isValidCep,
  onlyDigits, parseStoredShipping, pickRepresentativeVariantId, type StoredShipping,
} from '../services/shipping';

/**
 * Painel de frete ao lado da arara. O estado vive aqui (fora do Showroom,
 * que remonta ao trocar de categoria) e é guardado no navegador: trocar
 * de arara/categoria ou recarregar a página não apaga CEP nem resultado.
 */
export function ShippingPanel({ products }: { products: Product[] }) {
  const [stored, setStored] = useState<StoredShipping | null>(null);
  const [cep, setCep] = useState('');
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const variantId = useMemo(() => pickRepresentativeVariantId(products), [products]);

  // Lê o guardado só depois da hidratação e acompanha outras abas.
  useEffect(() => {
    const load = (syncInput = false) => {
      let saved: StoredShipping | null = null;
      try { saved = parseStoredShipping(localStorage.getItem(SHIPPING_STORAGE_KEY)); } catch { /* modo privado */ }
      setStored(saved);
      setCep(current => (syncInput || !current ? (saved?.cep ?? '') : current));
      setReady(true);
    };
    load();
    const onStorage = () => load(true);
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const persist = (next: StoredShipping | null) => {
    setStored(next);
    try {
      if (next) localStorage.setItem(SHIPPING_STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(SHIPPING_STORAGE_KEY);
    } catch { /* modo privado: o estado continua na tela */ }
  };

  const onCepChange = (value: string) => {
    const digits = onlyDigits(value);
    setCep(digits);
    setError('');
    // Guarda o que foi preenchido sem apagar o último resultado calculado.
    if (ready) {
      persist(digits || stored?.options.length
        ? { cep: digits, resultCep: stored?.resultCep, options: stored?.options ?? [], calculatedAt: stored?.calculatedAt ?? null }
        : null);
    }
  };

  const calculate = async (target = cep) => {
    if (!isValidCep(target)) {
      setError('Digite um CEP válido com 8 números.');
      inputRef.current?.focus();
      return;
    }
    setLoading(true);
    setError('');
    try {
      const options = await fetchShippingOptions(target, { variantId });
      setCep(onlyDigits(target));
      persist({ cep: onlyDigits(target), resultCep: onlyDigits(target), options, calculatedAt: Date.now() });
    } catch (err) {
      setError(err instanceof ShippingError ? err.message : 'Não foi possível calcular o frete agora. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const clear = () => {
    setCep('');
    setError('');
    persist(null);
    inputRef.current?.focus();
  };

  const changeCep = () => {
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  const options = stored?.options ?? [];
  const resultCep = stored?.resultCep;
  const stale = isStale(stored);
  const calculatedLabel = stored?.calculatedAt
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(stored.calculatedAt)
    : '';

  return (
    <aside className="frete" aria-label="Calcular frete">
      <div className="frete-card">
        <p className="eyebrow">Entrega</p>
        <h2>Calcule o frete</h2>
        <p className="frete-intro">Informe seu CEP e veja valor e prazo sem sair da arara.</p>

        <form
          className="frete-form"
          onSubmit={e => { e.preventDefault(); void calculate(); }}
        >
          <label htmlFor="frete-cep">Seu CEP</label>
          <div className="frete-row">
            <input
              ref={inputRef}
              id="frete-cep"
              name="cep"
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="00000-000"
              value={formatCep(cep)}
              aria-invalid={!!error}
              aria-describedby={error ? 'frete-erro' : 'frete-ajuda'}
              onChange={e => onCepChange(e.target.value)}
            />
            <button type="submit" className="btn frete-btn" disabled={loading}>
              {loading ? 'Calculando…' : 'Calcular'}
            </button>
          </div>
          <p id="frete-ajuda" className="fine">Estimativa para 1 peça; o valor final é confirmado no checkout.</p>
        </form>

        <div aria-live="polite">
          {error && <p id="frete-erro" className="frete-erro" role="alert">{error}</p>}
          {loading && <p className="fine">Buscando opções de entrega……</p>}

          {!loading && options.length > 0 && resultCep && (
            <div className="frete-resultado">
              <p className="frete-para">Entrega para <strong>{formatCep(resultCep)}</strong></p>
              <ul className="frete-opcoes">
                {options.map(option => (
                  <li key={option.code}>
                    <div>
                      <strong>{option.name}</strong>
                      {option.detail && <span>{option.detail}</span>}
                      {option.etaText && <span>{option.etaText}</span>}
                    </div>
                    <strong className="frete-preco">{option.priceCents === 0 ? 'Grátis' : formatPrice(option.priceCents)}</strong>
                  </li>
                ))}
              </ul>
              {calculatedLabel && (
                <p className="fine">
                  Calculado em {calculatedLabel}.{stale ? ' Já faz um tempo — recalcule para confirmar valor e prazo.' : ''}
                </p>
              )}
              <div className="frete-acoes">
                <button type="button" className="link-btn" onClick={changeCep}>Trocar CEP</button>
                <button type="button" className="link-btn" disabled={loading} onClick={() => void calculate(resultCep ?? cep)}>Recalcular</button>
                <button type="button" className="link-btn" onClick={clear}>Limpar</button>
              </div>
            </div>
          )}

          {!loading && !error && options.length === 0 && (
            <p className="fine frete-vazio">O CEP e o resultado ficam guardados aqui, mesmo trocando de categoria.</p>
          )}
        </div>
      </div>
    </aside>
  );
}
