import { DUEL_GAMES, gameInfo, avaxToUnits, winPayout, type DuelGame } from '@solarena/sdk';
import { HeroArt } from '../components/HeroArt';
import { GameIcon, StepIcon } from '../components/Icons';
import { avax } from '../lib/format';
import { useGame } from '../lib/game';
import { LOOK, gameVars } from '../lib/look';

const EXAMPLE = winPayout(avaxToUnits('0.5'));

const STEPS = [
  { icon: 'in' as const, title: 'Dépose', text: 'Tes AVAX vont dans le coffre du site, un smart contract Avalanche.' },
  { icon: 'play' as const, title: 'Joue', text: "Affronte d'autres joueurs, sans rien signer pendant la partie." },
  { icon: 'out' as const, title: 'Retire', text: 'Quand tu veux : le contrat renvoie tes AVAX dans ton wallet.' },
];

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

export function Home() {
  const { lobby, hello, me, demo, identity } = useGame();
  const fee = (hello?.feeBps ?? 200) / 100;
  const openFor = (id: DuelGame) => (lobby?.challenges ?? []).filter((c) => c.game === id && c.creator !== me).length;
  return (
    <main className="home">
      <section className="band hero">
        <div className="wrap hero-grid">
          <div className="hero-text">
            <h1>Mini-jeux d'adresse en duel, avec mise en AVAX</h1>
            <p className="lead">
              Snake Arena jusqu'à 30 joueurs et {DUEL_GAMES.length} duels en 1 contre 1. Le meilleur prend la mise de l'autre. Pas de hasard, pas de casino.
            </p>
            <div className="hero-cta">
              <a className="btn big" href="#/snake">
                Jouer à Snake Arena
              </a>
              {hello?.mode === 'mock' && !identity ? (
                <button className="btn big alt" onClick={demo.start}>
                  Essayer en démo
                </button>
              ) : (
                <a className="btn big alt" href="#/duels">
                  Voir les défis
                </a>
              )}
            </div>
            <p className="live">
              <span className="pulse" />
              {plural(lobby?.online ?? 0, 'joueur')} en ligne · {plural(lobby?.snakePlayers ?? 0, 'serpent')} dans l'arène
            </p>
          </div>
          <HeroArt />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <h2>Duels en 1 contre 1</h2>
            <a href="#/duels">Tous les défis</a>
          </div>
          <div className="tiles">
            {DUEL_GAMES.map((g) => {
              const info = gameInfo(g);
              const n = openFor(g);
              return (
                <a key={g} className={info.realtime ? 'tile wide' : 'tile'} style={gameVars(g)} href={`#/duels/${info.slug}`}>
                  <span className="tile-art">
                    <GameIcon game={g} />
                  </span>
                  <span className="tile-body">
                    <b>{info.name}</b>
                    <span>{info.realtime ? info.description : LOOK[g].tagline}</span>
                    {info.realtime && <span className="tile-tag">Temps réel</span>}
                    {n > 0 && <span className="tile-meta">{plural(n, 'défi')} ouvert{n > 1 ? 's' : ''}</span>}
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      </section>

      <section className="band how">
        <div className="wrap">
          <h2>Comment ça marche</h2>
          <div className="steps">
            {STEPS.map((s) => (
              <div className="step" key={s.icon}>
                <StepIcon name={s.icon} />
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </div>
          <div className="split">
            <p>
              <b>Exemple :</b> vous misez 0,5 AVAX chacun et tu gagnes. Tu récupères ta mise et tu prends celle de l'autre, moins {fee} %.
            </p>
            <div className="split-bar" role="img" aria-label={`${avax(EXAMPLE.winnerGets)} AVAX pour toi, ${avax(EXAMPLE.fee)} AVAX de frais`}>
              <span style={{ flexGrow: 100 - fee }}>+{avax(EXAMPLE.winnerGets)} AVAX pour toi</span>
              <span style={{ flexGrow: fee }} />
            </div>
            <p className="split-legend">
              <span>Aucun frais sur les dépôts ni les retraits.</span>
              <span>{avax(EXAMPLE.fee)} AVAX de frais</span>
            </p>
            <p className="small">
              <a href="#/about">Tout savoir sur le coffre et les frais</a>
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
