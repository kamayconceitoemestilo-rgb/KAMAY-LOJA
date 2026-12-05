const WORDS = ['Conceito em estilo', 'Novidades', 'Vista sua identidade', 'Geek, gospel e otaku', 'Oversized e tradicionais'];

/** Faixa em movimento no pé da arara. Decorativa; duas cópias para o ciclo ser contínuo. */
export function Ticker() {
  return (
    <div className="ticker" aria-hidden="true">
      <div>
        {[0, 1].map(copy => <p key={copy}>{[...WORDS, ...WORDS].map((w, i) => <span key={i}>{w}</span>)}</p>)}
      </div>
    </div>
  );
}
