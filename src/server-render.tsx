import { renderToString } from 'react-dom/server';
import { App } from './App';
import type { Catalog } from './domain/types';
import { resolve } from './pages/pages';

export function render(path: string, catalog: Catalog) {
  const meta = resolve(path, catalog);
  return { html: renderToString(<App catalog={catalog} path={path} mode="history" />), title: meta.title, description: meta.description };
}
export { routes } from './pages/pages';
