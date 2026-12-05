import { createContext, useCallback, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';
import { flushSync } from 'react-dom';

export type Mode = 'history' | 'hash';
interface Loc { path: string; search: string }
interface Router extends Loc { mode: Mode; navigate(to: string, replace?: boolean): void; href(to: string): string }

const Ctx = createContext<Router | null>(null);
export const useRouter = () => useContext(Ctx)!;

const split = (to: string): Loc => {
  const [path, search = ''] = to.split('?');
  return { path: (path.replace(/\/+$/, '') || '/'), search };
};
const current = (mode: Mode): Loc =>
  mode === 'hash' ? split(location.hash.slice(1) || '/') : split(location.pathname + location.search);

export function RouterProvider({ initialPath, mode, children }: { initialPath: string; mode: Mode; children: ReactNode }) {
  const [loc, setLoc] = useState<Loc>(() => (mode === 'hash' && typeof window !== 'undefined' ? current(mode) : split(initialPath)));

  useEffect(() => {
    setLoc(current(mode)); // aplica a query depois da hidratação
    const onChange = () => setLoc(current(mode));
    window.addEventListener('popstate', onChange);
    return () => window.removeEventListener('popstate', onChange);
  }, [mode]);

  const href = useCallback((to: string) => (mode === 'hash' ? `#${to}` : to), [mode]);

  const navigate = useCallback((to: string, replace = false) => {
    const next = split(to);
    const samePage = next.path === current(mode).path;
    const apply = () => {
      history[replace ? 'replaceState' : 'pushState'](null, '', href(to));
      setLoc(next);
    };
    if (samePage) return apply();
    const run = () => { flushSync(apply); window.scrollTo({ top: 0, behavior: 'instant' }); };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) doc.startViewTransition(run);
    else run();
  }, [href, mode]);

  return <Ctx.Provider value={{ ...loc, mode, navigate, href }}>{children}</Ctx.Provider>;
}

export function Link({ to, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const { navigate, href } = useRouter();
  return (
    <a {...rest} href={href(to)} onClick={e => {
      onClick?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      navigate(to);
    }} />
  );
}
