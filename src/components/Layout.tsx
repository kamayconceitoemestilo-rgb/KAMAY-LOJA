import { useState, type ReactNode } from 'react';
import { Link, useRouter } from '../lib/router';
import { asset } from '../lib/asset';
import { useStore } from '../store/StoreContext';
import { BagDrawer } from './BagDrawer';
import { Dialog, Icon } from './ui';

export function Layout({ children }: { children: ReactNode }) {
  const { count, setBagOpen, catalog, favorites } = useStore();
  const { navigate } = useRouter();
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState('');
  const main = ['gospel', 'geek', 'otaku', 'streetwear'];
  const nav = [{ to: '/loja', label: 'Loja' },
    ...catalog.categories.filter(c => main.includes(c.slug)).map(c => ({ to: `/categoria/${c.slug}`, label: c.name }))];

  const submit = (e: React.FormEvent) => { e.preventDefault(); setMenu(false); navigate(q.trim() ? `/loja?q=${encodeURIComponent(q.trim())}` : '/loja'); };

  return (
    <>
      <a className="skip" href="#conteudo">Pular para o conteúdo</a>
      {catalog.demo && <p className="demo-bar">Pré-visualização com produtos demonstrativos. Os produtos reais virão da Nuvemshop.</p>}
      <header className="site-head">
        <button type="button" className="icon-btn menu-btn" aria-label="Menu" onClick={() => setMenu(true)}><Icon name="menu" /></button>
        <Link to="/" className="logo"><img src={asset('/logo/kamay-logo-escura.svg')} alt="Kamay — Conceito em estilo" width={640} height={284} fetchPriority="high" /></Link>
        <nav aria-label="Principal" className="nav">{nav.map(n => <Link key={n.to} to={n.to}>{n.label}</Link>)}</nav>
        <form role="search" onSubmit={submit} className="search">
          <label className="sr" htmlFor="q">Buscar</label>
          <input id="q" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar" />
          <button type="submit" className="icon-btn" aria-label="Buscar"><Icon name="search" /></button>
        </form>
        <Link to="/favoritos" className="icon-btn" aria-label={`Favoritos (${favorites.length})`}><Icon name="heart" /></Link>
        <button type="button" className="icon-btn bag-btn" aria-label={`Sacola, ${count} itens`} onClick={() => setBagOpen(true)}>
          <Icon name="bag" />{count > 0 && <span className="badge">{count}</span>}
        </button>
      </header>
      <Dialog open={menu} onClose={() => setMenu(false)} className="menu" label="Menu">
        <button type="button" className="icon-btn" onClick={() => setMenu(false)} aria-label="Fechar menu"><Icon name="close" /></button>
        <nav aria-label="Menu móvel">{nav.map(n => <Link key={n.to} to={n.to} onClick={() => setMenu(false)}>{n.label}</Link>)}
          <Link to="/favoritos" onClick={() => setMenu(false)}>Favoritos</Link></nav>
      </Dialog>
      <main id="conteudo">{children}</main>
      <footer className="site-foot">
        <img className="foot-logo" src={asset('/logo/kamay-logo-clara.svg')} alt="Kamay — Conceito em estilo" width={640} height={284} loading="lazy" />
        <p>Não siga padrões, crie os seus.</p>
        <p><a href="https://www.instagram.com/kamayconceitoemestilo" target="_blank" rel="noreferrer">@kamayconceitoemestilo</a> · www.usekamay.com.br</p>
        <p>Pagamento e entrega pelo checkout seguro da Nuvemshop.</p>
      </footer>
      <BagDrawer />
    </>
  );
}
