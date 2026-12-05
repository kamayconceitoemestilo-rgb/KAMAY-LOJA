import { useEffect, useRef, type ReactNode } from 'react';

const PATHS = {
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm5 12 4.5 4.5',
  account: 'M12 4a3.8 3.8 0 1 1 0 7.6A3.8 3.8 0 0 1 12 4ZM4.5 20.5c.8-4 3.8-6 7.5-6s6.7 2 7.5 6',
  bag: 'M5 8h14l-1 12.5H6L5 8Zm4 0V6.5a3 3 0 0 1 6 0V8',
  heart: 'M12 20S3.500 15 3.500 9.200C3.500 6.500 5.600 4.500 8 4.500c1.700 0 3.200 1 4 2.400.8-1.400 2.300-2.400 4-2.400 2.400 0 4.500 2 4.500 4.700C20.500 15 12 20 12 20Z',
  menu: 'M3 7h18M3 12h18M3 17h12',
  close: 'M5 5l14 14M19 5 5 19',
  left: 'M15 4l-8 8 8 8',
  right: 'M9 4l8 8-8 8',
} as const;

export const Icon = ({ name, filled }: { name: keyof typeof PATHS; filled?: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);

/** <dialog> nativo: foco preso, Esc e leitores de tela por conta do navegador. */
export function Dialog({ open, onClose, className, label, children }: { open: boolean; onClose(): void; className?: string; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) { d.showModal(); document.documentElement.classList.add('locked'); }
    if (!open && d.open) d.close();
    if (!open) return;
    return () => { document.documentElement.classList.remove('locked'); };
  }, [open]);
  return (
    <dialog ref={ref} className={className} aria-label={label} onClose={onClose}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      {open && children}
    </dialog>
  );
}

/** Cabide de madeira com gancho de metal. "side": visto de perfil, na arara. */
export function Hanger({ side }: { side?: boolean }) {
  return (
    <svg className="hanger" viewBox="0 0 200 74" aria-hidden="true">
      <path d="M100 38V25c0-6 11-6 11-14a10 10 0 0 0-20 1" fill="none" stroke="#8d9092" strokeWidth="3" strokeLinecap="round" />
      {side
        ? <path d="M94 38h12l4 30H90Z" fill="#8a4f2c" />
        : <path d="M88 36q12-7 24 0l54 25q8 5 4 11-3 4-11 1L100 52 41 73q-8 3-11-1-4-6 4-11Z" fill="#8a4f2c" />}
    </svg>
  );
}
