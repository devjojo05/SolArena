import { ARENA_RUNTIME_HASH, EXIT_DELAY_SECS, TREASURY, treasuryIsSet } from '@solarena/sdk';
import { GITHUB_URL, NETWORK, chainOf, explorerUrl } from '../lib/config';
import { useGame } from '../lib/game';

function Addr({ label, value, network, empty = 'serveur non connecté' }: { label: string; value: string | undefined; network?: string; empty?: string }) {
  const href = value ? explorerUrl('address', value, network) : null;
  return (
    <>
      <dt>{label}</dt>
      <dd>
        {value && href ? (
          <a className="mono break" href={href} target="_blank" rel="noreferrer">
            {value}
          </a>
        ) : value ? (
          <span className="mono break">{value}</span>
        ) : (
          <span className="muted">{empty}</span>
        )}
      </dd>
    </>
  );
}

export function About() {
  const { hello } = useGame();
  const network = hello?.mode === 'evm' ? hello.network : NETWORK.name;
  const evm = hello?.mode === 'evm';
  const demoOnly = hello?.mode === 'mock' ? 'aucun en mode démo' : undefined;
  const fee = (hello?.feeBps ?? 200) / 100;
  return (
    <main className="page narrow about">
      <h1>Comment ça marche</h1>
      <p className="lead">
        Les jeux tournent sur le site. Avalanche ne sert qu'à l'argent : un petit smart contract (le « coffre ») garde les mises.
      </p>

      <div className="grid2">
        <section className="card">
          <h2>Sur la blockchain</h2>
          <ul>
            <li>Tes dépôts, dans ta « place » du coffre.</li>
            <li>Chaque victoire : la mise du perdant passe au gagnant, {fee} % vont à la trésorerie.</li>
            <li>Les retraits, payés par le contrat directement dans ton wallet.</li>
            <li>La sortie d'urgence ({EXIT_DELAY_SECS} s) si le site ne répond plus.</li>
          </ul>
        </section>
        <section className="card">
          <h2>Sur le site</h2>
          <ul>
            <li>Les parties elles-mêmes (règles, chronos, coups, serpents).</li>
            <li>Le serveur de jeu décide qui a gagné et l'enregistre sur Avalanche.</li>
            <li>Ton solde « en jeu » est bloqué pendant les parties.</li>
          </ul>
        </section>
      </div>

      <section className="card">
        <h2>Ce que le serveur ne peut pas faire</h2>
        <ul>
          <li>Envoyer l'argent vers lui-même ou vers une autre adresse : le contrat ne paie que la place gagnante, ton wallet, ou la trésorerie fixe.</li>
          <li>Changer les frais ({fee} %) ou l'adresse de la trésorerie : elles sont écrites en dur dans le contrat.</li>
          <li>Bloquer ton argent : si le site tombe, tu le récupères seul depuis la page Portefeuille.</li>
          <li>Jouer dans son propre coffre.</li>
          <li>Remplacer le contrat : il n'est pas modifiable, et le site vérifie son empreinte avant chaque dépôt.</li>
        </ul>
        <h2>Ce qu'il faut croire</h2>
        <p>
          C'est le serveur qui arbitre les parties. Le contenu aléatoire (délais, questions, cibles, grilles) est tiré à partir d'une graine dont
          l'empreinte est publiée avant la partie, mélangée aux graines des joueurs. Après la partie, le site recalcule tout avec le code
          open source et affiche « Vérifié ✓ ».
        </p>
        <p>
          <b>Pas de casino : que des jeux d'adresse.</b> Aucun jeu de pur hasard. Réservé aux 18 ans et plus.
        </p>
      </section>

      <section className="card">
        <h2>Adresses</h2>
        <dl className="kv addr">
          <Addr label="Coffre (smart contract)" value={evm ? hello.vault : undefined} network={network} empty={demoOnly} />
          <Addr label="Arbitre (serveur)" value={evm ? hello.referee : undefined} network={network} empty={demoOnly} />
          <Addr label="Trésorerie (2 %)" value={hello?.treasury ?? (treasuryIsSet() ? TREASURY : undefined)} network={network} empty="pas encore choisie" />
          <dt>Réseau</dt>
          <dd>{hello ? (hello.mode === 'mock' ? 'démo locale (faux AVAX)' : chainOf(hello.network).info.label) : '…'}</dd>
          <dt>Empreinte du code</dt>
          <dd className="mono break small">{ARENA_RUNTIME_HASH}</dd>
          <dt>Code source</dt>
          <dd>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              {GITHUB_URL}
            </a>
          </dd>
        </dl>
      </section>
    </main>
  );
}
