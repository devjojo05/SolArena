import {
  AIM_HITS_TO_WIN,
  AIM_MIN_SHOT_MS,
  C4_COLS,
  C4_ROWS,
  GameId,
  MATH_QUESTION_COUNT,
  PADDLE_BALL_RADIUS,
  PADDLE_FIELD_HEIGHT,
  PADDLE_FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_LEFT_FACE,
  PADDLE_RIGHT_FACE,
  PADDLE_WIDTH,
  REACTION_DECOY_FROM,
  RPS_NAMES,
  RPS_ROUNDS_TO_WIN,
  TYPING_MAX_TEXT,
  aimHit,
  c4Index,
  clampPaddleY,
  connect4LandingRow,
  connect4WinningCells,
  mathLevel,
  tttWinningLine,
  typingProgress,
  type DuelAction,
  type DuelGame,
  type DuelRole,
  type DuelStateOf,
  type PerRole,
  type ReactionData,
  type RpsChoice,
} from '@solarena/sdk';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type PointerEvent as RPointerEvent,
} from 'react';
import { Mark, MemoSymbol, RpsIcon } from '../components/Icons';
import { INK } from '../lib/look';
import { CoinFlip } from './CoinFlip';

export interface GameProps<G extends DuelGame> {
  duel: DuelStateOf<G>;
  role: DuelRole | null;
  act: (a: DuelAction) => void;
  now: number;
}

export const other = (r: DuelRole): DuelRole => (r === 'creator' ? 'opponent' : 'creator');
export const playing = (d: { status: string }) => d.status === 'playing';
export const who = (winner: DuelRole | null | undefined, role: DuelRole | null) =>
  winner == null ? 'Personne' : role === null ? (winner === 'creator' ? 'Créateur' : 'Adversaire') : winner === role ? 'Toi' : 'Ton adversaire';
export const pointFor = (winner: DuelRole, role: DuelRole | null) =>
  role === null ? (winner === 'creator' ? 'le créateur' : 'l’adversaire') : winner === role ? 'toi' : 'ton adversaire';
export const nameOf = (r: DuelRole, role: DuelRole | null) => (role === null ? (r === 'creator' ? 'Créateur' : 'Adversaire') : r === role ? 'Toi' : 'Adversaire');
export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
export const secondsLeft = (deadline: number | null, now: number) => (deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : null);

export function turnText(duel: { status: string }, d: { phase: 'coin' | 'play'; turn: DuelRole }, role: DuelRole | null, mine = 'À toi de jouer'): string {
  if (!playing(duel)) return '';
  if (d.phase === 'coin') return 'Pile ou face…';
  if (!role) return `Tour : ${d.turn === 'creator' ? 'créateur' : 'adversaire'}`;
  return d.turn === role ? mine : 'Tour de ton adversaire';
}

const startedBy = (d: { phase: 'coin' | 'play'; first: DuelRole }, role: DuelRole | null) =>
  d.phase === 'coin' || role === null ? '' : d.first === role ? ' · tu as commencé' : ' · ton adversaire a commencé';

const fmtMs = (v: number | null | undefined) => (v == null ? 'pas de clic' : `${v} ms`);

function reactionTitle(d: ReactionData, role: DuelRole | null): string {
  const w = d.lastWinner ?? null;
  const loser = w ? other(w) : null;
  switch (d.lastReason) {
    case 'false_start':
      return role ? (loser === role ? 'Faux départ ! Tu as cliqué trop tôt' : 'Faux départ de ton adversaire') : `Faux départ : point pour ${w ? pointFor(w, role) : 'personne'}`;
    case 'decoy':
      return role ? (loser === role ? 'Piégé ! Le bleu n’était pas le signal' : 'Ton adversaire est tombé dans le piège') : `Piège : point pour ${w ? pointFor(w, role) : 'personne'}`;
    case 'too_fast':
      return role ? (loser === role ? 'Trop rapide : anticipation' : 'Anticipation de ton adversaire') : `Anticipation : point pour ${w ? pointFor(w, role) : 'personne'}`;
    case 'timeout':
      return 'Personne n’a cliqué : manche rejouée';
    case 'tie':
      return 'Égalité parfaite : manche rejouée';
    default:
      return role ? (w === role ? 'Manche gagnée !' : 'Manche perdue') : `Manche pour ${w ? pointFor(w, role) : 'personne'}`;
  }
}

function eventStamp(e: { timeStamp: number }): number {
  const now = performance.now();
  return e.timeStamp > 0 && e.timeStamp <= now && now - e.timeStamp < 1000 ? e.timeStamp : now;
}

export function ReactionGame({ duel, role, act }: GameProps<GameId.Reaction>) {
  const d = duel.data;
  const sent = useRef('');
  const goSeen = useRef<{ key: string; t: number } | null>(null);
  const [mine, setMine] = useState<{ key: string; ms: number | null } | null>(null);
  const key = d ? `${d.round}-${d.phase}` : '';
  useLayoutEffect(() => {
    if (d?.phase === 'go') goSeen.current = { key, t: performance.now() };
  }, [key, d?.phase]);
  const live = playing(duel) && role !== null && d !== null && d.phase !== 'result';
  const click = (stamp: number) => {
    if (!live || !d || sent.current === key) return;
    sent.current = key;
    const seen = goSeen.current;
    if (d.phase === 'go' && seen && seen.key === key) {
      const ms = Math.max(0, Math.round(stamp - seen.t));
      setMine({ key, ms });
      act({ kind: 'click', ms });
    } else {
      setMine({ key, ms: null });
      act({ kind: 'click' });
    }
  };
  const clickRef = useRef(click);
  clickRef.current = click;
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
        e.preventDefault();
        clickRef.current(eventStamp(e));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!d) return null;
  const clicked = sent.current === key;
  let text = 'Attends…';
  let cls = 'wait';
  let sub: ReactNode = clicked ? 'Trop tôt… attends le GO' : d.round >= REACTION_DECOY_FROM ? 'Seul le vert compte : gare aux pièges !' : 'Ne clique pas avant le vert !';
  if (d.phase === 'fake') {
    text = 'PIÈGE !';
    cls = 'fake';
    sub = clicked ? 'Raté : c’était un piège' : 'Pas encore : attends le vert';
  } else if (d.phase === 'go') {
    text = 'GO !';
    cls = 'go';
    sub = clicked ? (mine?.key === key && mine.ms !== null ? `Ton temps : ${mine.ms} ms` : 'Clic envoyé') : 'Touche n’importe où';
  } else if (d.phase === 'result') {
    cls = 'result';
    text = reactionTitle(d, role);
    sub = `Manche ${d.round} · premier à 3`;
  }
  return (
    <div className={`reaction ${cls}`} onPointerDown={(e) => click(eventStamp(e))} role="button" tabIndex={0}>
      <div className="reaction-text">{text}</div>
      {d.phase === 'result' && d.times && (
        <div className="rt-row">
          {(['creator', 'opponent'] as const).map((r) => (
            <span key={r} className={`rt ${r === 'creator' ? 'p1' : 'p2'} ${d.lastWinner === r ? 'win' : ''}`}>
              <small>{nameOf(r, role)}</small>
              <b>{fmtMs(d.times![r])}</b>
            </span>
          ))}
        </div>
      )}
      <div className="reaction-sub">{sub}</div>
    </div>
  );
}

function revealText(c: PerRole<RpsChoice | null> | null, w: DuelRole | null | undefined, role: DuelRole | null): string {
  if (!c) return '';
  if (c.creator === null && c.opponent === null) return 'Personne n’a choisi : manche rejouée';
  if (!w) return 'Égalité : manche rejouée';
  const wc = c[w];
  const lc = c[other(w)];
  if (wc === null || lc === null) return `Pas de choix : point pour ${pointFor(w, role)}`;
  return `${RPS_NAMES[wc]} bat ${RPS_NAMES[lc]} : point pour ${pointFor(w, role)}`;
}

function RpsCard({ label, state, c, win, lose, reveal }: { label: string; state: 'face' | 'back' | 'empty' | 'none'; c?: RpsChoice; win?: boolean; lose?: boolean; reveal?: boolean }) {
  return (
    <div className="rps-slot">
      <span className="rps-label">{label}</span>
      <div className={`rps-card ${state}${win ? ' win' : ''}${lose ? ' lose' : ''}${reveal ? ' reveal' : ''}`}>
        {state === 'face' && c !== undefined && (
          <>
            <RpsIcon choice={c} />
            <b>{RPS_NAMES[c]}</b>
          </>
        )}
        {state === 'empty' && <span className="rps-dots">…</span>}
        {state === 'none' && <span>Aucun choix</span>}
        {win && <span className="rps-plus">+1</span>}
      </div>
    </div>
  );
}

export function RpsGame({ duel, role, act, now }: GameProps<GameId.Rps>) {
  const d = duel.data;
  const [picked, setPicked] = useState<{ round: number; c: RpsChoice } | null>(null);
  if (!d) return null;
  const me: DuelRole = role ?? 'creator';
  const them = other(me);
  const reveal = d.phase === 'reveal' && d.lastChoices ? d.lastChoices : null;
  const left = playing(duel) && d.phase === 'pick' ? secondsLeft(duel.deadline, now) : null;
  const myPick = role && picked && picked.round === d.round ? picked.c : null;
  const canPlay = playing(duel) && role !== null && d.phase === 'pick' && !d.played[role];
  const slot = (r: DuelRole) => {
    const label = nameOf(r, role);
    if (reveal) {
      const c = reveal[r];
      if (c === null) return <RpsCard label={label} state="none" lose={d.lastWinner === other(r)} />;
      return <RpsCard label={label} state="face" c={c} win={d.lastWinner === r} lose={d.lastWinner === other(r)} reveal={r !== me || role === null} />;
    }
    if (r === me && myPick !== null) return <RpsCard label={label} state="face" c={myPick} />;
    if (d.played[r]) return <RpsCard label={label} state="back" />;
    return <RpsCard label={label} state="empty" />;
  };
  const status = reveal
    ? revealText(reveal, d.lastWinner, role)
    : !playing(duel)
      ? ''
      : role
        ? d.played[role]
          ? 'Choix envoyé, ton adversaire réfléchit…'
          : 'Fais ton choix !'
        : 'Les joueurs choisissent…';
  return (
    <div className="rps">
      <div className={`rps-status ${reveal ? 'reveal' : ''}`}>
        {status}
        {left !== null && <span className="timer-pill">{left} s</span>}
      </div>
      <div className="rps-table" key={`${d.round}-${d.phase}`}>
        {slot(me)}
        <span className="rps-vs">VS</span>
        {slot(them)}
      </div>
      {role && (
        <div className="rps-buttons">
          {RPS_NAMES.map((n, i) => (
            <button
              key={n}
              className={`rps-btn ${myPick === i ? 'chosen' : ''}`}
              disabled={!canPlay}
              onClick={() => {
                setPicked({ round: d.round, c: i as RpsChoice });
                act({ kind: 'rps', choice: i as RpsChoice });
              }}
            >
              <RpsIcon choice={i} />
              <span>{n}</span>
            </button>
          ))}
        </div>
      )}
      <p className="muted small center">Premier à {RPS_ROUNDS_TO_WIN} points · égalité = manche rejouée</p>
    </div>
  );
}

export function TicTacToeGame({ duel, role, act }: GameProps<GameId.TicTacToe>) {
  const d = duel.data;
  if (!d) return null;
  const coin = d.phase === 'coin';
  const myTurn = playing(duel) && !coin && role !== null && d.turn === role;
  const line = tttWinningLine(d.board);
  return (
    <div className="board-wrap">
      <div className="turn-line">{turnText(duel, d, role)}</div>
      <div className="board-stage">
        <div className="ttt">
          {d.board.map((v, i) => (
            <button
              key={i}
              className={`ttt-cell ${v === 1 ? 'x' : v === 2 ? 'o' : ''} ${line?.includes(i) ? 'win' : ''} ${d.lastMove === i ? 'last' : ''}`}
              disabled={!myTurn || v !== 0}
              onClick={() => act({ kind: 'ttt', cell: i })}
              aria-label={`Case ${i + 1}`}
            >
              {v ? <Mark v={v} /> : null}
            </button>
          ))}
        </div>
        {coin && playing(duel) && <CoinFlip first={d.first} role={role} />}
      </div>
      {role && (
        <p className="muted small center">
          Tu joues {role === 'creator' ? 'les croix roses' : 'les ronds bleus'}
          {startedBy(d, role)}
        </p>
      )}
    </div>
  );
}

export function Connect4Game({ duel, role, act }: GameProps<GameId.Connect4>) {
  const d = duel.data;
  const [hover, setHover] = useState<number | null>(null);
  if (!d) return null;
  const coin = d.phase === 'coin';
  const myTurn = playing(duel) && !coin && role !== null && d.turn === role;
  const win = connect4WinningCells(d.board);
  const lastIdx = d.lastMove ? c4Index(d.lastMove.row, d.lastMove.col) : -1;
  return (
    <div className="board-wrap">
      <div className="turn-line">{turnText(duel, d, role)}</div>
      <div className="board-stage">
      <div className="c4" onPointerLeave={() => setHover(null)}>
        {Array.from({ length: C4_COLS }, (_, col) => {
          const full = connect4LandingRow(d.board, col) < 0;
          return (
            <button
              key={col}
              className={`c4-col ${hover === col && myTurn && !full ? 'hover' : ''}`}
              disabled={!myTurn || full}
              onPointerEnter={() => setHover(col)}
              onClick={() => act({ kind: 'c4', col })}
              aria-label={`Colonne ${col + 1}`}
            >
              {Array.from({ length: C4_ROWS }, (_, row) => {
                const i = c4Index(row, col);
                const v = d.board[i];
                return (
                  <span
                    key={row}
                    className={`c4-cell ${v === 1 ? 'p1' : v === 2 ? 'p2' : ''} ${i === lastIdx ? 'drop' : ''} ${win?.includes(i) ? 'win' : ''}`}
                    style={i === lastIdx ? ({ '--rows': row + 1 } as CSSProperties) : undefined}
                  />
                );
              })}
            </button>
          );
        })}
      </div>
        {coin && playing(duel) && <CoinFlip first={d.first} role={role} />}
      </div>
      {role && (
        <p className="muted small center">
          Tes jetons : {role === 'creator' ? 'roses' : 'jaunes'}
          {startedBy(d, role)}
        </p>
      )}
    </div>
  );
}

interface PaddleSnap {
  ball: { x: number; y: number; vx: number; vy: number };
  paddles: { creator: number; opponent: number };
  t: number;
}

const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

export function PaddleGame({ duel, role, act }: GameProps<GameId.Paddle>) {
  const d = duel.data;
  const canvas = useRef<HTMLCanvasElement>(null);
  const snap = useRef<PaddleSnap | null>(null);
  const shown = useRef({ creator: 0.5, opponent: 0.5 });
  const target = useRef<number | null>(null);
  const lastSent = useRef(0);
  const live = playing(duel) && role !== null;
  const [locked, setLocked] = useState(false);
  const liveRef = useRef(live);
  liveRef.current = live;
  const actRef = useRef(act);
  actRef.current = act;

  useEffect(() => {
    const push = (y: number) => {
      target.current = y;
      const t = performance.now();
      if (t - lastSent.current >= 17) {
        lastSent.current = t;
        actRef.current({ kind: 'paddle', y });
      }
    };
    const onPointer = (e: PointerEvent) => {
      const c = canvas.current;
      if (!c || !liveRef.current || document.pointerLockElement === c) return;
      const rect = c.getBoundingClientRect();
      push(clamp01((e.clientY - rect.top) / rect.height));
    };
    const onMouse = (e: MouseEvent) => {
      const c = canvas.current;
      if (!c || !liveRef.current || document.pointerLockElement !== c) return;
      const rect = c.getBoundingClientRect();
      push(clamp01((target.current ?? 0.5) + e.movementY / rect.height));
    };
    const onLock = () => setLocked(document.pointerLockElement === canvas.current && canvas.current !== null);
    window.addEventListener('pointermove', onPointer);
    window.addEventListener('mousemove', onMouse);
    document.addEventListener('pointerlockchange', onLock);
    return () => {
      window.removeEventListener('pointermove', onPointer);
      window.removeEventListener('mousemove', onMouse);
      document.removeEventListener('pointerlockchange', onLock);
      if (canvas.current && document.pointerLockElement === canvas.current) document.exitPointerLock();
    };
  }, []);

  useEffect(() => {
    if (!live && canvas.current && document.pointerLockElement === canvas.current) document.exitPointerLock();
  }, [live]);

  useEffect(() => {
    if (d) snap.current = { ball: d.ball, paddles: d.paddles, t: performance.now() };
  }, [d]);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      const s = snap.current;
      if (!c || !s) return;
      const rect = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext('2d')!;
      const k = w / PADDLE_FIELD_WIDTH;
      const dt = Math.min(0.1, (performance.now() - s.t) / 1000);
      let bx = s.ball.x + s.ball.vx * dt;
      let by = s.ball.y + s.ball.vy * dt;
      const R = PADDLE_BALL_RADIUS;
      if (by < R) by = 2 * R - by;
      if (by > PADDLE_FIELD_HEIGHT - R) by = 2 * (PADDLE_FIELD_HEIGHT - R) - by;
      bx = Math.max(-0.05, Math.min(PADDLE_FIELD_WIDTH + 0.05, bx));
      for (const r of ['creator', 'opponent'] as const) {
        const goal = r === role && target.current !== null ? clampPaddleY(target.current) : s.paddles[r];
        shown.current[r] += (goal - shown.current[r]) * 0.35;
      }
      ctx.fillStyle = INK.card;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = INK.ink;
      ctx.globalAlpha = 0.35;
      ctx.setLineDash([8 * dpr, 10 * dpr]);
      ctx.lineWidth = 3 * dpr;
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2.5 * dpr;
      const paddle = (x: number, y: number, color: string) => {
        const px = x * k;
        const py = (y - PADDLE_HEIGHT / 2) * k;
        const pw = PADDLE_WIDTH * k;
        const ph = PADDLE_HEIGHT * k;
        ctx.fillStyle = INK.ink;
        ctx.beginPath();
        ctx.roundRect(px + 3 * dpr, py + 4 * dpr, pw, ph, pw / 2);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, pw / 2);
        ctx.fill();
        ctx.stroke();
      };
      paddle(PADDLE_LEFT_FACE - PADDLE_WIDTH, shown.current.creator, INK.pink);
      paddle(PADDLE_RIGHT_FACE, shown.current.opponent, INK.blue);
      ctx.fillStyle = 'rgba(26,24,32,.25)';
      ctx.beginPath();
      ctx.arc(bx * k + 3 * dpr, by * k + 4 * dpr, R * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK.yellow;
      ctx.beginPath();
      ctx.arc(bx * k, by * k, R * k, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [role]);

  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!live) return;
    const c = e.currentTarget;
    const rect = c.getBoundingClientRect();
    target.current = clamp01((e.clientY - rect.top) / rect.height);
    if (e.pointerType === 'mouse' && document.pointerLockElement !== c && typeof c.requestPointerLock === 'function') {
      try {
        const p = c.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {}
    }
  };

  if (!d) return null;
  const serving = d.serveAt && d.serveAt > Date.now();
  return (
    <div className="paddle-wrap">
      <div className="paddle-score">
        <span className="p1">{d.score.creator}</span>
        <span className="muted">premier à 5</span>
        <span className="p2">{d.score.opponent}</span>
      </div>
      <div className={`paddle-stage ${locked ? 'locked' : ''}`}>
        <canvas ref={canvas} className="paddle-canvas" onPointerDown={onDown} style={{ aspectRatio: `${PADDLE_FIELD_WIDTH} / 1` }} />
        {live && !locked && <span className="paddle-lock-hint">Clique sur le terrain pour y bloquer la souris</span>}
      </div>
      <p className="muted small center">
        {role ? `Ta raquette : ${role === 'creator' ? 'rose, à gauche' : 'bleue, à droite'}. ` : 'Mode spectateur'}
        {role &&
          (locked
            ? 'Souris bloquée dans le terrain · Échap pour la libérer.'
            : TOUCH
              ? 'Glisse le doigt sur le terrain pour la déplacer.'
              : 'Elle suit ta souris même hors du terrain.')}
        {serving ? ' · Service…' : ''}
      </p>
    </div>
  );
}

export function TypingGame({ duel, role, act }: GameProps<GameId.Typing>) {
  const d = duel.data;
  const [text, setText] = useState('');
  if (!d) return null;
  const sentence = d.sentence;
  const ok = typingProgress(sentence, text);
  const live = playing(duel) && role !== null;
  const bar = (r: DuelRole) => Math.round(((d.progress[r] ?? 0) / Math.max(1, sentence.length)) * 100);
  return (
    <div className="typing">
      <p className="sentence" aria-label={sentence}>
        <span className="ok">{sentence.slice(0, ok)}</span>
        {text.length > ok && <span className="bad">{sentence.slice(ok, Math.min(sentence.length, text.length)) || ' '}</span>}
        <span className="caret" />
        <span className="rest">{sentence.slice(Math.max(ok, Math.min(sentence.length, text.length)))}</span>
      </p>
      <div className="bars">
        {(['creator', 'opponent'] as const).map((r) => (
          <div key={r} className="bar-row">
            <span className="bar-label">{role === r ? 'Toi' : role ? 'Adversaire' : r === 'creator' ? 'Créateur' : 'Adversaire'}</span>
            <div className={`bar ${r === 'creator' ? 'p1' : 'p2'}`}>
              <div style={{ width: `${bar(r)}%` }} />
            </div>
            <span className="bar-pct">{bar(r)} %</span>
          </div>
        ))}
      </div>
      {role && (
        <textarea
          className="input typing-input"
          value={text}
          disabled={!live}
          placeholder="Tape la phrase ici…"
          autoFocus
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={TYPING_MAX_TEXT}
          onPaste={(e) => e.preventDefault()}
          onDrop={(e) => e.preventDefault()}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          onChange={(e) => {
            const v = e.target.value.replace(/\n/g, '').slice(0, TYPING_MAX_TEXT);
            setText(v);
            act({ kind: 'type', text: v });
          }}
        />
      )}
      {role && text.length > ok && <p className="neg small">Erreur de frappe : corrige avant de continuer.</p>}
    </div>
  );
}

export function MathGame({ duel, role, act, now }: GameProps<GameId.Math>) {
  const d = duel.data;
  const [val, setVal] = useState('');
  const idx = d?.index;
  useEffect(() => setVal(''), [idx]);
  if (!d) return null;
  const lockedUntil = role ? (d.lockedUntil?.[role] ?? 0) : 0;
  const locked = lockedUntil > now;
  const live = playing(duel) && role !== null;
  const left = duel.deadline ? Math.max(0, Math.ceil((duel.deadline - now) / 1000)) : null;
  const submit = () => {
    const n = Number(val.trim());
    if (!val.trim() || !Number.isSafeInteger(n) || locked) return;
    act({ kind: 'math', answer: n });
    setVal('');
  };
  return (
    <div className="math">
      <div className="math-meta">
        Question {Math.min(d.index + 1, MATH_QUESTION_COUNT)} / {MATH_QUESTION_COUNT}
        <span className="level-pill">Niveau {mathLevel(Math.min(d.index, MATH_QUESTION_COUNT - 1)) + 1}</span>
        {left !== null && playing(duel) && <span className="timer-pill">{left} s</span>}
      </div>
      <div className={`math-q ${d.question.length > 11 ? 'long' : ''}`}>{d.question ? `${d.question} = ?` : '…'}</div>
      {role && (
        <div className={`row center ${locked ? 'locked' : ''}`}>
          <input
            className="input math-input"
            inputMode="numeric"
            value={val}
            disabled={!live}
            autoFocus
            onChange={(e) => setVal(e.target.value.replace(/[^\d-]/g, '').slice(0, 7))}
            onKeyDown={(e: KeyboardEvent) => e.key === 'Enter' && submit()}
            aria-label="Ta réponse"
          />
          <button className="btn" disabled={!live || locked} onClick={submit}>
            Valider
          </button>
        </div>
      )}
      {locked && <p className="warn center">Mauvaise réponse : bloqué {((lockedUntil - now) / 1000).toFixed(1).replace('.', ',')} s</p>}
      {d.last && (
        <p className="round-result">
          {d.last.question} = <b>{d.last.answer}</b> → {d.last.winner ? `point pour ${who(d.last.winner, role)}` : 'personne'}
        </p>
      )}
    </div>
  );
}


export function MemoryGame({ duel, role, act }: GameProps<GameId.Memory>) {
  const d = duel.data;
  if (!d) return null;
  const coin = d.phase === 'coin';
  const myTurn = playing(duel) && !coin && role !== null && d.turn === role;
  return (
    <div className="board-wrap">
      <div className="turn-line">
        {turnText(duel, d, role, 'À toi : retourne 2 cartes')}
        {d.timeouts && role && d.timeouts[role] > 0 && <span className="warn small"> · temps dépassé {d.timeouts[role]}/3</span>}
      </div>
      <div className="board-stage">
      <div className="memory">
        {d.cards.map((v, i) => {
          const up = v !== null;
          const owner = d.matchedBy[i];
          return (
            <button
              key={i}
              className={`memo-card ${up ? 'up' : ''} ${owner === 1 ? 'm1' : owner === 2 ? 'm2' : ''}`}
              disabled={!myTurn || up || d.flipped.length >= 2}
              onClick={() => act({ kind: 'flip', card: i })}
              aria-label={`Carte ${i + 1}`}
            >
              <span className="memo-inner">
                <span className="memo-back" />
                <span className="memo-face">{v !== null && <MemoSymbol v={v} />}</span>
              </span>
            </button>
          );
        })}
      </div>
        {coin && playing(duel) && <CoinFlip first={d.first} role={role} />}
      </div>
      {role && (
        <p className="muted small center">
          Tes paires : {role === 'creator' ? 'roses' : 'bleues'}
          {startedBy(d, role)}
        </p>
      )}
    </div>
  );
}

export function AimGame({ duel, role, act, now }: GameProps<GameId.Aim>) {
  const d = duel.data;
  const local = useRef({ idx: 0, at: -Infinity, shot: -Infinity });
  const shotId = useRef(0);
  const [shots, setShots] = useState<{ x: number; y: number; hit: boolean; id: number }[]>([]);
  if (!d) return null;
  const live = playing(duel) && role !== null && d.started;
  let target: { x: number; y: number; r: number } | null = null;
  if (role && d.targets) {
    const server = d.index[role];
    const L = local.current;
    if (server > L.idx || (server < L.idx && performance.now() - L.at > 700)) L.idx = server;
    target = d.targets[role][L.idx - server] ?? null;
  }
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!live || !target) return;
    const t = performance.now();
    const L = local.current;
    if (t - L.shot < AIM_MIN_SHOT_MS) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = clamp01((e.clientX - rect.left) / rect.width);
    const y = clamp01((e.clientY - rect.top) / rect.height);
    act({ kind: 'aim', x, y, target: L.idx });
    L.idx++;
    L.at = t;
    L.shot = t;
    const id = ++shotId.current;
    const hit = aimHit(target, x, y);
    setShots((s) => [...s.slice(-6), { x, y, hit, id }]);
  };
  const countdown = !d.started && playing(duel) ? secondsLeft(duel.deadline, now) : null;
  const style = (t: { x: number; y: number; r: number }): CSSProperties => ({ left: `${t.x * 100}%`, top: `${t.y * 100}%`, width: `${t.r * 200}%`, height: `${t.r * 200}%` });
  return (
    <div className="board-wrap">
      <div className="race">
        {(['creator', 'opponent'] as const).map((r) => (
          <div key={r} className={`race-row ${r === 'creator' ? 'p1' : 'p2'}`}>
            <span className="race-name">{nameOf(r, role)}</span>
            <div className="race-bar">
              <div style={{ width: `${Math.min(100, (d.score[r] / AIM_HITS_TO_WIN) * 100)}%` }} />
            </div>
            <span className="race-num">
              {d.score[r]}/{AIM_HITS_TO_WIN}
            </span>
          </div>
        ))}
      </div>
      <div className={`aim ${live ? 'live' : ''}`} onPointerDown={onDown}>
        {role && target && <div key={local.current.idx} className="aim-target" style={style(target)} />}
        {!role &&
          d.targets &&
          (['creator', 'opponent'] as const).map((r) => {
            const t = d.targets![r][0];
            return t ? <div key={`${r}${d.index[r]}`} className={`aim-target ghost ${r === 'creator' ? 'p1' : 'p2'}`} style={style(t)} /> : null;
          })}
        {!d.started && playing(duel) && (
          <div className="aim-wait">
            <b>{countdown || 1}</b>
            <span>Prêt ? Touche les cibles le plus vite possible</span>
          </div>
        )}
        {shots.map((s) => (
          <span key={s.id} className={`aim-shot ${s.hit ? 'hit' : 'miss'}`} style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%` }} />
        ))}
      </div>
      <p className="muted small center">Raté ou touché, une nouvelle cible apparaît aussitôt, un peu plus petite à chaque tir. Le premier à {AIM_HITS_TO_WIN} cibles touchées gagne.</p>
    </div>
  );
}
