import { DUEL_GAMES, gameBySlug, gameInfo, avaxToUnits, winPayout, type DuelGame } from '@solarena/sdk';
import { useEffect, useMemo, useRef, useState } from 'react';
import { GameBadge, GameIcon } from '../components/Icons';
import { StakePicker } from '../components/StakePicker';
import { randomSeed, short, avax, timeAgo } from '../lib/format';
import { useGame, useNow, useServer } from '../lib/game';
import { gameVars } from '../lib/look';
import { absoluteLink, navigate } from '../lib/router';
import { useToast } from '../lib/toast';

const STAKES = ['0.01', '0.05', '0.1', '0.5', '1'];

export function Lobby({ slug }: { slug?: string }) {
  const { lobby, me, account, send, myDuels, identity } = useGame();
  const toast = useToast();
  useNow(5000);
  const initial = slug ? gameBySlug(slug) : undefined;
  const [game, setGame] = useState<DuelGame>(initial && initial.id !== 0 ? (initial.id as DuelGame) : DUEL_GAMES[0]!);
  const [stake, setStake] = useState('0.05');
  const [seed, setSeed] = useState(randomSeed);
  const pending = useRef(false);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    strip.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [game]);

  const units = useMemo(() => {
    try {
      const v = avaxToUnits(stake);
      return v > 0n ? v : null;
    } catch {
      return null;
    }
  }, [stake]);
  const payout = units ? winPayout(units) : null;

  useServer('duel_state', (m) => {
    if (pending.current && m.creator === me && m.status === 'open') {
      pending.current = false;
      navigate(`/duel/${m.id}`);
    }
  });
  useServer('error', () => {
    pending.current = false;
  });

  const open = (lobby?.challenges ?? []).filter((c) => c.creator !== me);
  const sorted = [...open].sort((a, b) => (a.game === game ? 0 : 1) - (b.game === game ? 0 : 1) || b.createdAt - a.createdAt);
  const mine = Object.values(myDuels).sort((a, b) => (a.status === b.status ? 0 : a.status === 'playing' ? -1 : 1));
  const info = gameInfo(game);

  function canPlay(amount: bigint | null): amount is bigint {
    if (!me) {
      toast('error', identity ? 'Signe le message de connexion pour jouer.' : "Connecte d'abord ton wallet (ou joue en démo).");
      return false;
    }
    if (!amount) {
      toast('error', 'Mise invalide.');
      return false;
    }
    if (account && amount > BigInt(account.available)) {
      toast('error', 'Solde insuffisant : dépose des AVAX dans ton portefeuille.');
      return false;
    }
    return true;
  }

  function join(id: string, s: string) {
    if (!canPlay(BigInt(s))) return;
    send({ t: 'duel_join', id, clientSeed: randomSeed() });
    navigate(`/duel/${id}`);
  }

  function create(priv: boolean) {
    if (!canPlay(units)) return;
    pending.current = true;
    if (send({ t: 'duel_create', game, stake: units.toString(), clientSeed: seed, private: priv })) setSeed(randomSeed());
  }

  function quickPlay() {
    const match = units ? open.find((c) => c.game === game && c.stake === units.toString()) : undefined;
    if (match) join(match.id, match.stake);
    else create(false);
  }

  async function copyLink(id: string) {
    try {
      await navigator.clipboard.writeText(absoluteLink(`/duel/${id}`));
      toast('ok', 'Lien copié : envoie-le à ton adversaire.');
    } catch {
      toast('error', absoluteLink(`/duel/${id}`));
    }
  }

  return (
    <main className="page">
      <div className="game-strip" role="tablist" aria-label="Choisis un jeu" ref={strip}>
        {DUEL_GAMES.map((g) => (
          <button
            key={g}
            role="tab"
            aria-selected={game === g}
            className={game === g ? 'strip-item active' : 'strip-item'}
            style={gameVars(g)}
            onClick={() => {
              setGame(g);
              window.history.replaceState(null, '', `#/duels/${gameInfo(g).slug}`);
            }}
          >
            <GameBadge game={g} />
            <span>{gameInfo(g).name}</span>
          </button>
        ))}
      </div>

      <div className="lobby">
        <section className="card play-card" style={gameVars(game)}>
          <div className="play-head">
            <GameIcon game={game} />
            <div>
              <h1>{info.name}</h1>
              <p>{info.description}</p>
            </div>
          </div>
          <div className="play-body">

          <label className="label">Ta mise</label>
          <StakePicker value={stake} onChange={setStake} options={STAKES} />
          {payout && units && (
            <p className="preview">
              Tu gagnes <b className="pos">+{avax(payout.winnerGets, 6)} AVAX</b> ou tu perds <b className="neg">{avax(units, 6)} AVAX</b>
            </p>
          )}

          <button className="btn big full" onClick={quickPlay} disabled={!units}>
            Trouver un adversaire
          </button>
          <button className="btn alt full" onClick={() => create(true)} disabled={!units}>
            Défier un ami avec un lien
          </button>
          {!me && <p className="muted small center">Connecte ton wallet pour jouer. Tu peux regarder les parties sans compte.</p>}

          <details className="fair">
            <summary>Équité de la partie</summary>
            <p className="small muted">
              Le contenu de la partie (délais, questions, cibles…) dépend de la graine secrète du serveur, dont l'empreinte est publiée avant
              la partie, et de ta graine. Tu peux choisir ta graine :
            </p>
            <input className="input mono" maxLength={64} value={seed} onChange={(e) => setSeed(e.target.value)} aria-label="Ta graine" />
          </details>
          </div>
        </section>

        <section className="lobby-lists">
          {mine.length > 0 && (
            <div className="card">
              <h2>Mes défis</h2>
              <ul className="challenge-list">
                {mine.map((d) => (
                  <li key={d.id}>
                    <GameBadge game={d.game} />
                    <div className="grow">
                      <b>{gameInfo(d.game).name}</b> {d.private && <span className="badge">privé</span>}
                      <div className="muted small">{d.status === 'open' ? 'En attente d’un adversaire' : 'Partie en cours'}</div>
                    </div>
                    <span className="stake-tag">{avax(d.stake)} AVAX</span>
                    {d.status === 'open' && (
                      <>
                        <button className="btn small ghost" onClick={() => copyLink(d.id)}>
                          Lien
                        </button>
                        <button className="btn small ghost" onClick={() => send({ t: 'duel_cancel', id: d.id })}>
                          Annuler
                        </button>
                      </>
                    )}
                    <a className="btn small" href={`#/duel/${d.id}`}>
                      Ouvrir
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="card">
            <h2>Défis ouverts</h2>
            {sorted.length === 0 ? (
              <p className="muted empty">Aucun défi pour le moment. Clique sur « Trouver un adversaire » pour créer le premier.</p>
            ) : (
              <ul className="challenge-list">
                {sorted.map((c) => (
                  <li key={c.id}>
                    <GameBadge game={c.game} />
                    <a className="grow plain" href={`#/duel/${c.id}`} title="Regarder la partie">
                      <b>{gameInfo(c.game).name}</b>
                      <span className="muted small">
                        {short(c.creator)}
                        <span className="hide-mobile"> · {timeAgo(c.createdAt)}</span>
                      </span>
                    </a>
                    <span className="stake-tag">{avax(c.stake)} AVAX</span>
                    <button className="btn small" onClick={() => join(c.id, c.stake)}>
                      Jouer
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
