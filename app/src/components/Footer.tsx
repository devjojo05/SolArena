import { GITHUB_URL } from '../lib/config';
import { GithubIcon, Logo } from './Icons';

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-row">
        <a href="#/" className="brand">
          <Logo />
          <span className="wordmark">SolArena</span>
        </a>
        <p className="footer-links">
          <a href="#/about">Comment ça marche</a>
          <a href="#/history">Historique</a>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            <GithubIcon /> Code source
          </a>
        </p>
      </div>
      <p className="wrap footer-fine">Que des jeux d'adresse, pas de casino. Réservé aux 18 ans et plus. Ne mise que ce que tu peux perdre.</p>
    </footer>
  );
}
