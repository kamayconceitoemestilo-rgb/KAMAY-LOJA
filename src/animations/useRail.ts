import { useEffect, type RefObject } from 'react';

/**
 * Física da arara: ao rolar ou arrastar, cada cabide balança como um pêndulo e amortece.
 * No toque usa a rolagem nativa; no mouse, arrasto.
 */
export function useRail(ref: RefObject<HTMLElement | null>, itemCount: number) {
  useEffect(() => {
    const rail = ref.current;
    if (!rail) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const items = () => rail.querySelectorAll<HTMLElement>('.hang');
    let angle = 0, velocity = 0, last = rail.scrollLeft, raf = 0;

    const tick = () => {
      const delta = rail.scrollLeft - last;
      last = rail.scrollLeft;
      velocity += delta * 0.025 - angle * 0.045;
      velocity *= 0.92;
      angle = Math.max(-11, Math.min(11, angle + velocity));
      items().forEach((el, i) => el.style.setProperty('--swing', `${(angle * (1 - (i % 3) * 0.13)).toFixed(2)}deg`));
      raf = Math.abs(angle) > 0.02 || Math.abs(velocity) > 0.02 || delta !== 0 ? requestAnimationFrame(tick) : 0;
    };
    // No toque não existe hover: a peça mais próxima do centro vira de frente.
    const mark = () => {
      if (!matchMedia('(hover: none)').matches) return;
      const mid = rail.getBoundingClientRect().left + rail.clientWidth / 2;
      let best: HTMLElement | null = null, dist = Infinity;
      items().forEach(el => { const r = el.getBoundingClientRect(); const d = Math.abs(r.left + r.width / 2 - mid); if (d < dist) { dist = d; best = el; } });
      items().forEach(el => el.toggleAttribute('data-center', el === best));
    };
    mark();
    const wake = () => { mark(); if (!raf && !reduced) raf = requestAnimationFrame(tick); };

    let start: { x: number; left: number } | null = null;
    let moved = false;
    const down = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      start = { x: e.clientX, left: rail.scrollLeft };
      moved = false;
    };
    const move = (e: PointerEvent) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (Math.abs(dx) > 6) { moved = true; rail.classList.add('dragging'); }
      if (moved) rail.scrollLeft = start.left - dx;
    };
    const up = () => { start = null; rail.classList.remove('dragging'); };
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } };

    rail.addEventListener('scroll', wake, { passive: true });
    rail.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    rail.addEventListener('click', click, true);
    return () => {
      cancelAnimationFrame(raf);
      rail.removeEventListener('scroll', wake);
      rail.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      rail.removeEventListener('click', click, true);
    };
  }, [ref, itemCount]);
}
