import { hydrateRoot, createRoot } from 'react-dom/client';
import { App } from './App';
import type { Catalog } from './domain/types';

const catalog = JSON.parse(document.getElementById('catalog')!.textContent!) as Catalog;
const root = document.getElementById('root')!;
const w = window as unknown as { __MODE__?: 'hash' | 'history'; __PATH__?: string };
const mode = w.__MODE__ ?? 'history';
const path = mode === 'hash' ? (location.hash.slice(1).split('?')[0] || '/') : location.pathname;
const el = <App catalog={catalog} path={path} mode={mode} />;
if (mode === 'hash' || !root.firstElementChild) createRoot(root).render(el); else hydrateRoot(root, el);
