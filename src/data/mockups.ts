/**
 * Mockups DEMONSTRATIVOS em SVG. Não representam produtos reais da KAMAY.
 * Com a estampa real embutida (data URI), servem para ver a arte na camiseta.
 */
import type { Fit } from '../domain/types';

export interface Art { href: string; ratio: number }
export interface MockupOptions { fit: Fit; color: string; view: 'front' | 'back' | 'side' | 'detail'; label?: string; art?: Art }

const SHAPES: Record<Fit, { body: string; seams: string; hem: string }> = {
  tradicional: {
    body: 'M232 82 C196 92 160 104 138 116 C108 150 76 208 52 262 L134 304 C146 282 156 266 166 254 C170 366 166 500 158 632 C220 650 380 650 442 632 C434 500 430 366 434 254 C444 266 454 282 466 304 L548 262 C524 208 492 150 462 116 C440 104 404 92 368 82',
    seams: 'M166 254 C158 210 166 154 188 104 M434 254 C442 210 434 154 412 104 M60 248 L141 291 M540 248 L459 291',
    hem: 'M159 616 C220 634 380 634 441 616',
  },
  oversized: {
    body: 'M230 82 C186 92 138 108 106 128 C76 176 54 252 38 330 L132 358 C138 334 144 316 148 302 C150 420 146 540 140 646 C220 664 380 664 460 646 C454 540 450 420 452 302 C456 316 462 334 468 358 L562 330 C546 252 524 176 494 128 C462 108 414 92 370 82',
    seams: 'M148 302 C140 250 134 200 142 118 M452 302 C460 250 466 200 458 118 M42 314 L136 343 M558 314 L464 343',
    hem: 'M141 628 C220 646 380 646 459 628',
  },
};

const isLight = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150;
};

/** Peça pendurada de perfil, como fica na arara. */
function sideSvg(fit: Fit, color: string): string {
  const over = fit === 'oversized';
  const body = 'M66 82 C82 76 100 80 108 96 C122 160 112 300 116 430 C120 520 114 590 118 628 C96 646 58 640 36 632 C42 520 28 400 34 300 C38 210 30 130 52 94 Z';
  const end = over ? 352 : 292;
  const sleeve = `M64 96 C92 92 112 120 114 160 L${over ? 120 : 108} ${end} C92 ${end + 14} 62 ${end + 12} 44 ${end - 4} C46 220 36 130 64 96 Z`;
  const edge = isLight(color) ? '#8d8d82' : '#000';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 700" width="225" height="1050">
<defs><linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".38"/><stop offset=".45" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>
<path d="${body}" fill="${color}"/><path d="${body}" fill="url(#s)"/><path d="${body}" fill="none" stroke="${edge}" stroke-opacity=".25" stroke-width="2"/>
<path d="M58 140 C74 280 50 440 66 626 M96 360 C86 450 104 540 92 632" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="3"/>
<path d="${sleeve}" fill="${color}"/><path d="${sleeve}" fill="url(#s)"/><path d="${sleeve}" fill="none" stroke="${edge}" stroke-opacity=".35" stroke-width="2"/>
</svg>`;
}

export function garmentSvg({ fit, color, view, label, art }: MockupOptions): string {
  if (view === 'side') return sideSvg(fit, color);
  const shape = SHAPES[fit];
  const back = view === 'back';
  const light = isLight(color);
  const line = light ? '#242620' : '#ffffff';
  const gold = light ? '#8a7138' : '#c9ae72';
  const neck = back ? 'C340 108 260 108 232 82' : 'C352 146 248 146 232 82';
  const path = `${shape.body} ${neck} Z`;
  const collar = back ? 'M232 82 C260 108 340 108 368 82' : 'M232 82 C248 146 352 146 368 82';
  const edge = light ? '#8d8d82' : '#000';
  const viewBox = view === 'detail' ? '195 165 210 210' : '0 0 600 700';
  const [w, h] = view === 'detail' ? [900, 900] : [900, 1050];

  // Estampa: cabe numa área do peito, centralizada, sem distorcer.
  let print = '';
  if (art && !back) {
    const box = { w: 176, h: 210 };
    const pw = Math.min(box.w, box.h * art.ratio), ph = pw / art.ratio;
    print = `<image href="${art.href}" x="${300 - pw / 2}" y="${178 + (box.h - ph) / 2}" width="${pw}" height="${ph}" preserveAspectRatio="xMidYMid meet"/>`;
  } else if (label) {
    // Mockup sem arte: área tracejada com o nome (maiúsculas ANTES de escapar: "&AMP;" não é entidade XML).
    const safe = label.toUpperCase().replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const a = back ? { x: 212, y: 196, w: 176, h: 220 } : { x: 234, y: 214, w: 132, h: 132 };
    const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
    print = `<g font-family="Helvetica, Arial, sans-serif" text-anchor="middle">
<rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="none" stroke="${gold}" stroke-width="1.2" stroke-dasharray="6 5"/>
<text x="${cx}" y="${cy - 14}" font-size="${back ? 17 : 13}" font-weight="700" letter-spacing="2" fill="${line}">${safe}</text>
<text x="${cx}" y="${cy + 8}" font-size="10" letter-spacing="1.5" fill="${gold}">${back ? 'ARTE DAS COSTAS' : 'ARTE DA FRENTE'}</text>
<text x="${cx}" y="${cy + 24}" font-size="8" letter-spacing="1" fill="${line}" opacity=".7">demonstrativo</text></g>`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${viewBox}" width="${w}" height="${h}">
<defs>
<clipPath id="c"><path d="${path}"/></clipPath>
<filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="9"/></filter>
<linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".34"/><stop offset=".24" stop-color="#000" stop-opacity=".02"/><stop offset=".45" stop-color="#fff" stop-opacity=".09"/><stop offset=".76" stop-color="#000" stop-opacity=".03"/><stop offset="1" stop-color="#000" stop-opacity=".36"/></linearGradient>
<pattern id="k" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0V3" stroke="${line}" stroke-opacity=".06" stroke-width="1"/></pattern>
</defs>
${back ? '' : `<path d="M232 82 C260 106 340 106 368 82 C352 146 248 146 232 82Z" fill="${color}"/><path d="M232 82 C260 106 340 106 368 82 C352 146 248 146 232 82Z" fill="#000" opacity=".42"/>`}
<path d="${path}" fill="${color}"/>
<g clip-path="url(#c)">
<rect width="600" height="700" fill="url(#s)"/>
<rect width="600" height="700" fill="url(#k)"/>
<g filter="url(#b)" fill="none" stroke-linecap="round">
<path d="M170 262 C214 330 196 430 232 520" stroke="#000" stroke-opacity=".2" stroke-width="15"/>
<path d="M430 256 C396 340 420 450 382 560" stroke="#000" stroke-opacity=".18" stroke-width="13"/>
<path d="M188 280 C230 350 215 440 250 540" stroke="#fff" stroke-opacity=".11" stroke-width="11"/>
<path d="M262 650 C282 560 266 500 292 440" stroke="#000" stroke-opacity=".12" stroke-width="16"/>
<path d="M352 650 C338 580 358 540 340 480" stroke="#fff" stroke-opacity=".09" stroke-width="12"/>
<path d="M150 250 L96 290 M450 250 L504 290" stroke="#000" stroke-opacity=".26" stroke-width="16"/>
</g>
<path d="${shape.seams}" fill="none" stroke="#000" stroke-opacity=".28" stroke-width="2"/>
<path d="${shape.hem}" fill="none" stroke="${line}" stroke-opacity=".28" stroke-width="1.4" stroke-dasharray="5 3"/>
</g>
<path d="${path}" fill="none" stroke="${edge}" stroke-opacity=".22" stroke-width="2"/>
<path d="${collar}" fill="none" stroke="${color}" stroke-width="15" stroke-linecap="round"/>
<path d="${collar}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="15" stroke-linecap="round" stroke-dasharray="1.5 3"/>
${print}
</svg>`;
}

/** Imagem de categoria: composição de estúdio, até chegarem as fotos. */
export function categorySvg(wall: string, shirt: string, fit: Fit, tilt: number, art?: Art): string {
  const inner = garmentSvg({ fit, color: shirt, view: 'front', art })
    .replace(/^<svg[^>]*>/, `<svg x="40" y="150" width="520" height="607" viewBox="0 0 600 700">`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900" width="600" height="900">
<defs><radialGradient id="l" cx="50%" cy="28%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs>
<rect width="600" height="900" fill="${wall}"/><rect width="600" height="900" fill="url(#l)"/>
<path d="M0 150H600" stroke="#B69A5B" stroke-width="5"/>
<g transform="rotate(${tilt} 300 170)">${inner}</g>
</svg>`;
}
