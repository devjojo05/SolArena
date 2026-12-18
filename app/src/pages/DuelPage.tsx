import {
  DUEL_RECONNECT_MS,
  GameId,
  duelRoleOf,
  gameInfo,
  winPayout,
  type DuelAction,
  type DuelRole,
  type DuelStateMessage,
} from '@solarena/sdk';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { GameBadge } from '../components/Icons';
import { newObserved, observe, verifyDuel } from '../duel/fairness';
import {
  AimGame,
  Connect4Game,
  MathGame,
  MemoryGame,
  PaddleGame,
  ReactionGame,
  RpsGame,
  TicTacToeGame,
  TypingGame,
} from '../duel/games';
import { BoxesGame, ColorsGame, OddOneGame, TronGame } from '../duel/newGames';
import { randomSeed, short, avax } from '../lib/format';
import { inkOf } from '../lib/look';
import { useGame, useNow, useServer } from '../lib/game';
import { absoluteLink, navigate } from '../lib/router';
import { useToast } from '../lib/toast';

function scoreOf(d: DuelStateMessage): { creator: number; opponent: number } | null {
  if (!d.data) return null;
  if ('score' in d.data && d.data.score) return d.data.score;
  if (d.game === GameId.Typing) return d.data.progress;
  return null;
}

function Player({ pubkey, label, me, score, away, now, side }: { pubkey: string | null; label: string; me: boolean; score: number | null; away: number | null | undefined; now: number; side: 'p1' | 'p2' }) {
  const awayLeft = away ? Math.max(0, Math.ceil(((away > now ? away : away + DUEL_RECONNECT_MS) - now) / 1000)) : 0;
  return (
    <div className={`duel-player ${side} ${me ? 'me' : ''}`}>
      <span className="avatar" style={pubkey ? { background: inkOf(pubkey) } : undefined} />
      <div>
        <div className="pname">{pubkey ? (me ? 'Toi' : short(pubkey)) : 'En attente…'}</div>
        <div className="muted small">{label}</div>
        {away ? <div className="warn small">Déconnecté · {awayLeft} s pour revenir</div> : null}
      </div>
      {score !== null && <div className="pscore">{score}</div>}
    </div>
  );
}

export function DuelPage({ id }: { id: string }) {
  const { me, status, send, account, identity } = useGame();
  const toast = useToast();
  const now = useNow(200);
  const [duel, setDuel] = useState<DuelStateMessage | null>(null);
  const [missing, setMissing] = useState(false);
  const [seed, setSeed] = useState(randomSeed);
  const obs = useRef(newObserved());

  useServer('duel_state', (m) => {
    if (m.id !== id) return;
    observe(obs.current, m);
    setDuel(m);
    setMissing(false);
  });
  useServer('error', () => {
    if (!duel) setMissing(true);
  });

  useEffect(() => {
    if (status === 'open') send({ t: 'duel_watch', id });
  }, [status, me, id, send]);

  useEffect(() => {
    const next = duel?.rematch?.nextId;
    if (next && next !== id) navigate(`/duel/${next}`);
  }, [duel?.rematch?.nextId, id]);

  const role = duel ? duelRoleOf(duel, me) : null;
  const fair = useMemo(() => (duel?.status === 'finished' ? verifyDuel(duel, obs.current) : null), [duel]);
  const active = role !== null && duel?.status === 'playing';
  const area = useRef<HTMLElement>(null);
  useEffect(() => {
    document.body.classList.toggle('in-duel', active);
    const el = area.current;
    if (active && el && window.matchMedia('(max-width: 760px)').matches) {
      const r = el.getBoundingClientRect();
      const top = Math.max(0, Math.min(r.bottom - window.innerHeight + 12, r.top - 72));
      if (top > 0) window.scrollBy({ top, behavior: 'smooth' });
    }
    return () => document.body.classList.remove('in-duel');
  }, [active]);

  if (!duel) {
    return (
      <main className="page narrow center">
        <h1>Duel</h1>
        <p className="muted">{missing ? 'Ce duel est introuvable ou terminé depuis longtemps.' : 'Chargement du duel…'}</p>
        <a className="btn" href="#/duels">
          Retour aux duels
        </a>
      </main>
    );
  }

  const info = gameInfo(duel.game);
  const act = (a: DuelAction) => {
    if (role && duel.status === 'playing') send({ t: 'duel_action', id: duel.id, action: a });
  };
  const score = scoreOf(duel);
  const left = duel.deadline && duel.status === 'playing' ? Math.max(0, Math.ceil((duel.deadline - now) / 1000)) : null;

  let body: ReactNode = null;
  const props = { role, act, now };
  switch (duel.game) {
    case GameId.Reaction:
      body = <ReactionGame duel={duel} {...props} />;
      break;
    case GameId.Rps:
      body = <RpsGame duel={duel} {...props} />;
      break;
    case GameId.TicTacToe:
      body = <TicTacToeGame duel={duel} {...props} />;
      break;
    case GameId.Connect4:
      body = <Connect4Game duel={duel} {...props} />;
      break;
    case GameId.Paddle:
      body = <PaddleGame duel={duel} {...props} />;
      break;
    case GameId.Typing:
      body = <TypingGame duel={duel} {...props} />;
      break;
    case GameId.Math:
      body = <MathGame duel={duel} {...props} />;
      break;
    case GameId.Memory:
      body = <MemoryGame duel={duel} {...props} />;
      break;
    case GameId.Aim:
      body = <AimGame duel={duel} {...props} />;
      break;
    case GameId.Colors:
      body = <ColorsGame duel={duel} {...props} />;
      break;
    case GameId.OddOne:
      body = <OddOneGame duel={duel} {...props} />;
      break;
    case GameId.Boxes:
      body = <BoxesGame duel={duel} {...props} />;
      break;
    case GameId.Tron:
      body = <TronGame duel={duel} {...props} />;
      break;
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(absoluteLink(`/duel/${id}`));
      toast('ok', 'Lien copié.');
    } catch {
      toast('info', absoluteLink(`/duel/${id}`));
    }
  }

  function join() {
    if (!me) {
      toast('error', identity ? 'Signe le message de connexion pour jouer.' : "Connecte d'abord ton wallet.");
      return;
    }
    if (account && BigInt(duel!.stake) > BigInt(account.available)) {
      toast('error', 'Solde disponible insuffisant : dépose des AVAX dans le portefeuille.');
      return;
    }
    send({ t: 'duel_join', id, clientSeed: seed });
  }

  const payout = winPayout(BigInt(duel.stake));
  const rematchBy: DuelRole | null = duel.rematch?.offeredBy ?? null;

  return (
    <main className="page duel-page">
      <div className="duel-head">
        <div className="duel-title">
          <GameBadge game={duel.game} />
          <div>
            <h1>{info.name}</h1>
            <div className="muted small">
              Mise {avax(duel.stake)} AVAX chacun · gain {avax(payout.winnerGets)} AVAX {duel.private && <span className="badge">privé</span>}
              {!role && duel.status === 'playing' && <span className="badge">spectateur</span>}
            </div>
          </div>
        </div>
        {left !== null && <div className={`timer ${left <= 5 ? 'hot' : ''}`}>{left} s</div>}
      </div>
      <div className="duel-players">
        <Player pubkey={duel.creator} label="Créateur" me={role === 'creator'} score={score?.creator ?? null} away={duel.away?.creator} now={now} side="p1" />
        <span className="vs">VS</span>
        <Player pubkey={duel.opponent} label="Adversaire" me={role === 'opponent'} score={score?.opponent ?? null} away={duel.away?.opponent} now={now} side="p2" />
      </div>

      {duel.status === 'open' && (
        <section className="card center">
          {role === 'creator' ? (
            <>
              <h2>En attente d'un adversaire…</h2>
              <div className="spinner" />
              <p className="muted">{duel.private ? 'Défi privé : envoie le lien à ton adversaire.' : 'Ton défi est visible dans le salon.'}</p>
              <div className="row center">
                <button className="btn" onClick={copyLink}>
                  Copier le lien
                </button>
                <button
                  className="btn warn"
                  onClick={() => {
                    send({ t: 'duel_cancel', id });
                  }}
                >
                  Annuler le défi
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>Défi ouvert</h2>
              <p>
                {info.description}
                <br />
                Si tu gagnes : <b className="pos">+{avax(payout.winnerGets, 6)} AVAX</b> (frais 2 % : {avax(payout.fee, 6)}) · si tu perds :{' '}
                <b className="neg">-{avax(duel.stake)} AVAX</b>
              </p>
              <button className="btn big" onClick={join}>
                Rejoindre pour {avax(duel.stake)} AVAX
              </button>
              <details className="fair">
                <summary>Équité</summary>
                <p className="small muted">Empreinte de la graine du serveur : <span className="mono break">{duel.serverSeedHash}</span></p>
                <input className="input mono" maxLength={64} value={seed} onChange={(e) => setSeed(e.target.value)} aria-label="Ta graine" />
              </details>
            </>
          )}
        </section>
      )}

      {duel.status === 'cancelled' && (
        <section className="card center">
          <h2>Défi annulé</h2>
          <p className="muted">Les mises ont été débloquées.</p>
          <a className="btn" href="#/duels">
            Retour aux duels
          </a>
        </section>
      )}

      {(duel.status === 'playing' || duel.status === 'finished') && <section className={`game-area ${duel.status}`} ref={area}>
          {body}
        </section>}

      {duel.status === 'finished' && duel.result && (
        <section className="card result">
          {(() => {
            const r = duel.result!;
            const winnerGets = BigInt(r.amount) - BigInt(r.fee);
            if (r.winner === null) return <h2 className="draw">Égalité : les mises sont rendues</h2>;
            if (role === null)
              return (
                <h2>
                  Victoire de {r.winner === duel.creator ? 'Créateur' : 'Adversaire'} ({short(r.winner)}) : +{avax(winnerGets)} AVAX
                </h2>
              );
            return r.winner === me ? (
              <h2 className="pos">
                Victoire ! +{avax(winnerGets)} AVAX <small className="muted">(frais {avax(r.fee)} AVAX)</small>
              </h2>
            ) : (
              <h2 className="neg">Défaite : -{avax(r.amount)} AVAX</h2>
            );
          })()}
          {duel.result.detail && <p className="muted">{duel.result.detail}</p>}
          <div className="row center">
            {role && (
              <button className="btn" disabled={rematchBy === role} onClick={() => send({ t: 'duel_rematch', id })}>
                {rematchBy && rematchBy !== role ? 'Accepter la revanche' : rematchBy === role ? 'Revanche proposée…' : 'Revanche'}
              </button>
            )}
            <a className="btn ghost" href="#/duels">
              Autre duel
            </a>
          </div>
          {fair && (
            <details className="fair" open>
              <summary>
                Équité :{' '}
                {fair.hashOk && fair.contentOk !== false ? <b className="pos">Vérifié ✓</b> : <b className="neg">Échec de vérification ✗</b>}
              </summary>
              <ul className="small">
                <li>
                  sha256(graine serveur) = empreinte publiée avant la partie : {fair.hashOk ? '✓' : '✗'}
                </li>
                {fair.contentOk !== null && <li>Contenu de la partie recalculé avec le code du SDK : {fair.contentOk ? 'identique ✓' : 'différent ✗'}</li>}
                {fair.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
                <li className="mono break">Graine serveur : {duel.result.serverSeed}</li>
                <li className="mono break">
                  Graines joueurs : « {duel.result.creatorSeed} » / « {duel.result.opponentSeed} »
                </li>
              </ul>
            </details>
          )}
        </section>
      )}
    </main>
  );
}
