import { useEffect, useRef, useState } from 'react';
import { asset } from '../lib/asset';
import type { ProductImage } from '../domain/types';
import { createGarment, type GarmentHandle } from '../three/garmentRenderer';

/** front pode faltar (peça só com foto das costas): mostra as costas, sem giro inventado. */
interface Props { front?: ProductImage; back?: ProductImage; side: 'front' | 'back'; zoom?: number; onSideChange?(s: 'front' | 'back'): void }

/**
 * Peça girável. Usa WebGL quando possível; senão, vira entre as imagens com CSS.
 * Sem imagem das costas, o giro é limitado: nada é inventado.
 */
export function Garment3D({ front, back, side, zoom = 1, onSideChange }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<GarmentHandle | null>(null);
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const [state, setState] = useState<'loading' | '3d' | 'flat'>('loading');

  useEffect(() => {
    if (!front?.cutout) { setState('flat'); return; }
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.current!.appendChild(canvas);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const lowPower = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4;
    handle.current = createGarment(canvas, { animate: !reduced, lowPower, onLost: () => setState('flat') });
    if (!handle.current) setState('flat');
    return () => { handle.current?.destroy(); handle.current = null; canvas.remove(); };
  }, [front?.cutout]);

  useEffect(() => {
    const h = handle.current;
    if (!h || !front) return;
    let alive = true;
    h.setImages(asset(front.url), back?.cutout ? asset(back.url) : undefined)
      .then(() => alive && setState('3d'))
      .catch(() => alive && setState('flat'));
    return () => { alive = false; };
  }, [front?.url, back?.url, back?.cutout]);

  // Vai para o lado pedido pelo caminho mais curto.
  useEffect(() => {
    const h = handle.current;
    if (!h || !front) return;
    const target = side === 'back' && back ? Math.PI : 0;
    const turns = Math.round((h.getYaw() - target) / (Math.PI * 2));
    h.setYaw(target + turns * Math.PI * 2);
  }, [side, back, state]);

  useEffect(() => { handle.current?.setZoom(zoom); }, [zoom, state]);

  const release = () => {
    const h = handle.current;
    if (!drag.current || !h) return;
    drag.current = null;
    const showingBack = !!back && Math.cos(h.getYaw()) < 0;
    const target = showingBack ? Math.PI : 0;
    h.setYaw(target + Math.round((h.getYaw() - target) / (Math.PI * 2)) * Math.PI * 2);
    onSideChange?.(showingBack ? 'back' : 'front');
  };

  const shown = side === 'back' && back ? back : front ?? back;
  return (
    <div
      className="garment3d" data-state={state} role="img" aria-label={shown?.alt ?? ''} ref={host}
      onPointerDown={e => {
        if (!handle.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, yaw: handle.current.getYaw() };
      }}
      onPointerMove={e => {
        if (!drag.current || !handle.current) return;
        let yaw = drag.current.yaw + (e.clientX - drag.current.x) * 0.012;
        if (!back) yaw = Math.max(-0.55, Math.min(0.55, yaw));
        handle.current.setYaw(yaw);
      }}
      onPointerUp={release} onPointerCancel={release}
    >
      {state !== '3d' && (
        <div className="flip" data-side={side} style={{ scale: String(zoom) }}>
          {front && <img src={asset(front.url)} alt="" draggable={false} />}
          {back && <img className="flip-back" src={asset(back.url)} alt="" draggable={false} />}
        </div>
      )}
    </div>
  );
}
