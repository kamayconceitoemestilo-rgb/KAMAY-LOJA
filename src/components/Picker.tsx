import type { Product } from '../domain/types';
import { findVariant } from '../lib/catalog';

export function ColorPicker({ product, value, onChange }: { product: Product; value: string; onChange(id: string): void }) {
  return (
    <fieldset className="picker">
      <legend>Cor: {product.colors.find(c => c.id === value)?.name}</legend>
      <div>
        {product.colors.map(c => (
          <button key={c.id} type="button" className="swatch" style={{ background: c.hex }}
            aria-label={c.name} aria-pressed={c.id === value} onClick={() => onChange(c.id)} />
        ))}
      </div>
    </fieldset>
  );
}

export function SizePicker({ product, color, value, onChange }: { product: Product; color: string; value: string; onChange(s: string): void }) {
  return (
    <fieldset className="picker">
      <legend>Tamanho{value ? `: ${value}` : ''}</legend>
      <div>
        {product.sizes.map(s => {
          const available = !!findVariant(product, color, s)?.available;
          return (
            <button key={s} type="button" className="size" disabled={!available} aria-pressed={s === value}
              aria-label={available ? s : `${s}, esgotado`} onClick={() => onChange(s)}>{s}</button>
          );
        })}
      </div>
    </fieldset>
  );
}
