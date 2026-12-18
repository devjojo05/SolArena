import { useEffect, useRef, useState } from 'react';
import { frenchError } from '../lib/errors';
import { short } from '../lib/format';
import { useToast } from '../lib/toast';
import { useWallet } from '../lib/wallet';

export function WalletPicker() {
  const w = useWallet();
  const toast = useToast();
  const { pickerOpen, closePicker } = w;

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closePicker();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickerOpen, closePicker]);

  if (!pickerOpen) return null;
  const here = `${location.host}${location.pathname}${location.hash}`;
  return (
    <div className="modal-back" onClick={closePicker}>
      <div className="modal card" role="dialog" aria-modal="true" aria-labelledby="wallet-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2 id="wallet-title">Connecte ton wallet</h2>
          <button className="icon-btn" onClick={closePicker} aria-label="Fermer">
            ×
          </button>
        </div>
        {w.wallets.length > 0 ? (
          <ul className="wallet-list">
            {w.wallets.map((x) => (
              <li key={x.info.uuid}>
                <button
                  className="wallet-item"
                  disabled={w.connecting}
                  onClick={() => void w.connect(x).catch((e) => toast('error', `Connexion refusée : ${frenchError(e)}`))}
                >
                  {x.info.icon ? <img src={x.info.icon} alt="" width={36} height={36} /> : <span className="wallet-fallback">{x.info.name.slice(0, 1)}</span>}
                  <span className="wallet-name">{x.info.name}</span>
                  <span aria-hidden>→</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="no-wallet">
            <p>Aucun wallet détecté dans ce navigateur. Installe-en un, puis recharge la page :</p>
            <div className="row center">
              <a className="btn" href="https://core.app/" target="_blank" rel="noreferrer">
                Core (Avalanche)
              </a>
              <a className="btn alt" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
                MetaMask
              </a>
            </div>
            <p className="muted small">
              Sur téléphone, ouvre le site dans le navigateur de ton app wallet, ou{' '}
              <a href={`https://metamask.app.link/dapp/${here}`}>ouvre-le dans MetaMask</a>.
            </p>
          </div>
        )}
        <p className="muted small">Ton wallet sert seulement à signer : le site ne voit jamais ta clé secrète.</p>
      </div>
    </div>
  );
}

export function WalletButton() {
  const w = useWallet();
  const toast = useToast();
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setMenu(false);
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [menu]);

  if (!w.address)
    return (
      <button className="btn small" onClick={w.openPicker} disabled={w.connecting}>
        {w.connecting ? 'Connexion…' : 'Connecter'}
      </button>
    );
  const addr = w.address;
  return (
    <div className="wallet-menu" ref={box}>
      <button className="btn small ghost" onClick={() => setMenu((m) => !m)} aria-expanded={menu} title={addr}>
        {w.current?.info.icon && <img src={w.current.info.icon} alt="" width={18} height={18} />}
        <span className="addr-long">{short(addr)}</span>
        <span className="addr-short">{addr.slice(0, 6)}</span>
      </button>
      {menu && (
        <div className="menu card" role="menu">
          <button
            role="menuitem"
            onClick={() => {
              void navigator.clipboard?.writeText(addr).then(() => toast('ok', 'Adresse copiée.'));
              setMenu(false);
            }}
          >
            Copier l'adresse
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setMenu(false);
              w.openPicker();
            }}
          >
            Changer de wallet
          </button>
          <button
            role="menuitem"
            onClick={() => {
              w.disconnect();
              setMenu(false);
            }}
          >
            Se déconnecter
          </button>
        </div>
      )}
    </div>
  );
}
