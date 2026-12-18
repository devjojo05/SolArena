import { useEffect, useState } from 'react';
import { avax } from '../lib/format';
import { useGame } from '../lib/game';
import { useRoute } from '../lib/router';
import { Logo, NavIcon } from './Icons';
import { WalletButton } from './WalletPicker';

const NAV = [
  { to: '', label: 'Jeux', icon: 'games' as const, match: ['', 'snake'] },
  { to: 'duels', label: 'Défis', icon: 'duels' as const, match: ['duels', 'duel'] },
  { to: 'wallet', label: 'Portefeuille', icon: 'wallet' as const, match: ['wallet', 'history'] },
];

function Nav({ className }: { className: string }) {
  const [page = ''] = useRoute();
  return (
    <nav className={className}>
      {NAV.map((n) => (
        <a key={n.to} href={`#/${n.to}`} className={n.match.includes(page) ? 'active' : ''}>
          <NavIcon name={n.icon} />
          <span>{n.label}</span>
        </a>
      ))}
    </nav>
  );
}

export function Header() {
  const { status, hello, account, me, authState, signIn, identity, demo } = useGame();
  const mock = hello?.mode === 'mock';
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (status === 'open') {
      setDown(false);
      return;
    }
    const t = setTimeout(() => setDown(true), 2500);
    return () => clearTimeout(t);
  }, [status]);
  return (
    <>
      <header className="header">
        <div className="header-row">
          <a href="#/" className="brand">
            <Logo />
            <span className="wordmark">SolArena</span>
            {mock && <em className="demo-tag">démo</em>}
            {hello && !mock && hello.network !== 'avalanche' && <em className="demo-tag">{hello.network === 'fuji' ? 'test' : hello.network}</em>}
          </a>
          <Nav className="nav" />
          <div className="header-right">
            {account && me ? (
              <a href="#/wallet" className="balance" title="Ton solde disponible">
                <b>{avax(account.available, 3)}</b> AVAX
              </a>
            ) : identity && !me ? (
              authState === 'signing' ? (
                <span className="muted small">Signature…</span>
              ) : authState === 'no_sign' ? (
                <span className="muted small">Wallet incompatible</span>
              ) : (
                <button className="btn small" onClick={signIn} disabled={status !== 'open'}>
                  Se connecter
                </button>
              )
            ) : null}
            {mock && !identity && (
              <button className="btn small" onClick={demo.start}>
                Jouer en démo
              </button>
            )}
            {demo.active ? (
              <button className="btn small ghost" onClick={demo.stop} title="Quitter le compte démo">
                Quitter
              </button>
            ) : (
              <WalletButton />
            )}
          </div>
        </div>
      </header>
      {down && <div className="conn-banner">Connexion au serveur de jeu…</div>}
      <Nav className="tabbar" />
    </>
  );
}
