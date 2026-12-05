import { useEffect } from 'react';
import type { Catalog } from './domain/types';
import { Layout } from './components/Layout';
import { resolve } from './pages/pages';
import { RouterProvider, useRouter, type Mode } from './lib/router';
import { StoreProvider } from './store/StoreContext';

function Routes({ catalog }: { catalog: Catalog }) {
  const { path } = useRouter();
  const page = resolve(path, catalog);
  useEffect(() => { document.title = page.title; }, [page.title]);
  return <Layout>{page.node()}</Layout>;
}

export function App({ catalog, path, mode }: { catalog: Catalog; path: string; mode: Mode }) {
  return <RouterProvider initialPath={path} mode={mode}><StoreProvider catalog={catalog}><Routes catalog={catalog} /></StoreProvider></RouterProvider>;
}
