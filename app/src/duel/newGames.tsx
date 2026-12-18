import {
  BOXES_H,
  BOXES_LINES,
  BOXES_N,
  COLOR_NAMES,
  COLORS_QUESTION_COUNT,
  COLORS_SWITCH_FROM,
  ODD_FLIP_FROM,
  ODD_MIX_FROM,
  ODD_ROUNDS,
  ODD_SMALL_FROM,
  ODD_SMALL_SCALE,
  TRON_DX,
  TRON_DY,
  TRON_H,
  TRON_ROUNDS_TO_WIN,
  TRON_W,
  GameId,
  type DuelRole,
  type OddGrid,
  type TronData,
  type TronDir,
  tronStepMs,
} from '@solarena/sdk';
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { MemoSymbol } from '../components/Icons';
import { INK, PLAYER_INKS } from '../lib/look';
import { CoinFlip } from './CoinFlip';
import { playing, pointFor, secondsLeft, turnText, type GameProps } from './games';

const COLOR_INKS = [INK.red, INK.blue, INK.yellow, INK.green];

export function ColorsGame({ duel, role, act, now }: GameProps<GameId.Colors>) {
  const d = duel.data;
  const q = d?.question;
  const lockedUntil = role && d ? (d.lockedUntil?.[role] ?? 0) : 0;
  const locked = lockedUntil > now;
  const live = playing(duel) && role !== null && !!q;
  const answer = (c: number) => {
    if (!live || locked || !d) return;
    act({ kind: 'color', choice: c, q: d.index });
  };
  const answerRef = useRef(answer);
  answerRef.current = answer;
  const orderRef = useRef<number[]>([0, 1, 2, 3]);
  orderRef.current = q?.order ?? [0, 1, 2, 3];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= 4 && !e.repeat) answerRef.current(orderRef.current[n - 1]!);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!d) return null;
  const left = playing(duel) ? secondsLeft(duel.deadline, now) : null;
  return (
    <div className="stroop">
      <div className="math-meta">
        Question {Math.min(d.index + 1, COLORS_QUESTION_COUNT)} / {COLORS_QUESTION_COUNT} {left !== null && <span className="timer-pill">{left} s</span>}
      </div>
      {q ? (
        <p className={`stroop-rule ${q.rule}`} key={`rule-${d.index}`}>
          {q.rule === 'word' ? (
            <>
              Clique le <b>MOT</b> écrit, pas l’encre
            </>
          ) : (
            <>
              Clique la couleur de l’<b>ENCRE</b>, pas le mot
            </>
          )}
        </p>
      ) : (
        <p className="stroop-rule">{d.index >= COLORS_SWITCH_FROM ? 'Attention : la consigne peut changer à chaque question' : 'Clique la couleur de l’encre, pas le mot'}</p>
      )}
      <div className={`stroop-word ${q ? '' : 'idle'}`} key={d.index} style={q ? { color: COLOR_INKS[q.ink] } : undefined}>
        {q ? COLOR_NAMES[q.word]!.toUpperCase() : '…'}
      </div>
      {role && (
        <div className={`stroop-buttons ${locked ? 'locked' : ''}`}>
          {(q?.order ?? [0, 1, 2, 3]).map((c, i, order) => (
            <button
              key={c}
              className={`stroop-btn ${q && d.index >= COLORS_SWITCH_FROM ? 'tinted' : ''}`}
              disabled={!live || locked}
              onClick={() => answer(c)}
              style={q && d.index >= COLORS_SWITCH_FROM ? { color: COLOR_INKS[order[(i + 1) % order.length]!] } : undefined}
            >
              <kbd>{i + 1}</kbd>
              <span className="stroop-label">{COLOR_NAMES[c]}</span>
            </button>
          ))}
        </div>
      )}
      {locked && <p className="warn center">Mauvaise couleur : bloqué {((lockedUntil - now) / 1000).toFixed(1).replace('.', ',')} s</p>}
      {d.last && (
        <p className="round-result">
          C’était{' '}
          <b className="ink-word" style={{ color: COLOR_INKS[d.last.answer] }}>
            {COLOR_NAMES[d.last.answer]}
          </b>{' '}
          ({d.last.rule === 'word' ? 'le mot' : 'l’encre'}) → {d.last.winner ? `point pour ${pointFor(d.last.winner, role)}` : 'personne'}
        </p>
      )}
    </div>
  );
}

export function OddOneGame({ duel, role, act, now }: GameProps<GameId.OddOne>) {
  const d = duel.data;
  const lastGrid = useRef<OddGrid | null>(null);
  if (!d) return null;
  if (d.grid) lastGrid.current = d.grid;
  const g = d.grid ?? (d.last ? lastGrid.current : null);
  const between = !d.grid;
  const lockedUntil = role ? (d.lockedUntil?.[role] ?? 0) : 0;
  const locked = !between && lockedUntil > now;
  const live = playing(duel) && role !== null && !between;
  const misses = role && d.misses ? d.misses[role] : [];
  const left = playing(duel) && !between ? secondsLeft(duel.deadline, now) : null;
  return (
    <div className="board-wrap">
      <div className="turn-line">
        Grille {Math.min(d.round + (between && d.last ? 0 : 1), ODD_ROUNDS)} / {ODD_ROUNDS} {left !== null && <span className="timer-pill">{left} s</span>}
      </div>
      <div className={`odd-grid ${locked ? 'locked' : ''} ${between ? 'between' : ''}`} style={{ '--n': g?.size ?? 5 } as CSSProperties}>
        {g ? (
          Array.from({ length: g.size * g.size }, (_, i) => {
            const isOdd = i === g.cell;
            return (
              <button
                key={`${d.round}-${i}`}
                className={`odd-cell ${misses.includes(i) ? 'miss' : ''} ${between && isOdd ? 'found' : ''} ${isOdd && g.flip ? 'flip' : ''} ${isOdd && g.small ? 'small' : ''}`}
                style={isOdd && g.small ? ({ '--odd-scale': ODD_SMALL_SCALE } as CSSProperties) : undefined}
                disabled={!live || locked || misses.includes(i)}
                onClick={() => act({ kind: 'odd', cell: i, round: d.round })}
                aria-label={`Case ${i + 1}`}
              >
                <MemoSymbol v={isOdd ? g.odd : g.base} ink={PLAYER_INKS[g.inks ? g.inks[i]! : g.ink]} />
              </button>
            );
          })
        ) : (
          <div className="odd-wait">Prêt ?</div>
        )}
      </div>
      <p className="muted small center">
        {between && d.last
          ? d.last.winner
            ? `Intrus trouvé : point pour ${pointFor(d.last.winner, role)}`
            : 'Personne n’a trouvé l’intrus'
          : locked
            ? 'Raté : bloqué une seconde'
            : d.round >= ODD_SMALL_FROM
              ? 'L’intrus peut être une autre forme, la même à l’envers ou la même en plus petit.'
              : d.round >= ODD_FLIP_FROM
                ? 'Attention : l’intrus peut aussi être le même symbole, mais à l’envers.'
                : d.round >= ODD_MIX_FROM
                  ? 'Les couleurs ne comptent plus : seule la forme compte.'
                  : 'Un seul symbole est différent des autres : clique-le le premier.'}
      </p>
    </div>
  );
}

const BS = 64;
const BM = 22;
const BVB = BM * 2 + BOXES_N * BS;

function lineGeom(l: number) {
  if (l < BOXES_H) {
    const r = Math.floor(l / BOXES_N);
    const c = l % BOXES_N;
    return { x1: BM + c * BS, y1: BM + r * BS, x2: BM + (c + 1) * BS, y2: BM + r * BS };
  }
  const k = l - BOXES_H;
  const r = Math.floor(k / (BOXES_N + 1));
  const c = k % (BOXES_N + 1);
  return { x1: BM + c * BS, y1: BM + r * BS, x2: BM + c * BS, y2: BM + (r + 1) * BS };
}

export function BoxesGame({ duel, role, act }: GameProps<GameId.Boxes>) {
  const d = duel.data;
  const [hover, setHover] = useState<number | null>(null);
  if (!d) return null;
  const coin = d.phase === 'coin';
  const myTurn = playing(duel) && !coin && role !== null && d.turn === role;
  const myMark = role === 'opponent' ? 2 : 1;
  return (
    <div className="board-wrap">
      <div className="turn-line">{turnText(duel, d, role, 'À toi : trace un trait')}</div>
      <div className="board-stage">
        <svg className={`boxes ${myTurn ? 'mine' : ''}`} viewBox={`0 0 ${BVB} ${BVB}`} onPointerLeave={() => setHover(null)}>
          {d.boxes.map((v, b) => {
            if (!v) return null;
            const x = BM + (b % BOXES_N) * BS;
            const y = BM + Math.floor(b / BOXES_N) * BS;
            return (
              <g key={b} className={`box-won p${v}`}>
                <rect x={x + 5} y={y + 5} width={BS - 10} height={BS - 10} rx="7" />
                {v === 1 ? (
                  <path d={`M${x + 22} ${y + 22}l20 20m0-20-20 20`} className="box-mark" />
                ) : (
                  <circle cx={x + BS / 2} cy={y + BS / 2} r="11" className="box-mark" />
                )}
              </g>
            );
          })}
          {Array.from({ length: BOXES_LINES }, (_, l) => {
            const g = lineGeom(l);
            const v = d.lines[l];
            if (v) return <line key={l} {...g} className={`box-line p${v} ${d.lastLine === l ? 'last' : ''}`} />;
            return (
              <g key={l}>
                {myTurn && hover === l && <line {...g} className={`box-line ghost p${myMark}`} />}
                <line
                  {...g}
                  className={`box-hit ${myTurn ? 'on' : ''}`}
                  onPointerEnter={() => setHover(l)}
                  onClick={() => myTurn && act({ kind: 'line', line: l })}
                />
              </g>
            );
          })}
          {Array.from({ length: (BOXES_N + 1) * (BOXES_N + 1) }, (_, i) => (
            <circle key={i} cx={BM + (i % (BOXES_N + 1)) * BS} cy={BM + Math.floor(i / (BOXES_N + 1)) * BS} r="6.5" className="box-dot" />
          ))}
        </svg>
        {coin && playing(duel) && <CoinFlip first={d.first} role={role} />}
      </div>
      <p className="muted small center">
        {role ? `Tes traits : ${role === 'creator' ? 'roses' : 'bleus'}. Fermer une case la gagne et fait rejouer.` : 'Mode spectateur'}
      </p>
    </div>
  );
}

const TRON_KEYS: Record<string, TronDir> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 };
const ROLES = ['creator', 'opponent'] as const;

function tronResult(d: TronData, role: DuelRole | null): string {
  const w = d.lastWinner ?? null;
  if (!w) return d.crashed?.creator && d.crashed.opponent ? 'Les deux motos ont percuté : égalité' : 'Égalité';
  if (!role) return `Manche pour ${pointFor(w, role)}`;
  return w === role ? 'Manche gagnée : sa moto s’est écrasée !' : 'Ta moto s’est écrasée';
}

export function TronGame({ duel, role, act, now }: GameProps<GameId.Tron>) {
  const d = duel.data;
  const canvas = useRef<HTMLCanvasElement>(null);
  const snap = useRef<{ d: TronData; t: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const live = playing(duel) && role !== null && d !== null && d.phase !== 'result';
  const liveRef = useRef(live);
  liveRef.current = live;
  const actRef = useRef(act);
  actRef.current = act;
  const turn = (dir: TronDir) => {
    if (liveRef.current) actRef.current({ kind: 'dir', dir });
  };

  useEffect(() => {
    if (d) snap.current = { d, t: performance.now() };
  }, [d]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dir = TRON_KEYS[e.code];
      if (dir === undefined || !liveRef.current) return;
      e.preventDefault();
      if (!e.repeat) actRef.current({ kind: 'dir', dir });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
      const k = w / TRON_W;
      ctx.clearRect(0, 0, w, h);
      const f = s.d.phase === 'run' ? Math.min(1, (performance.now() - s.t) / tronStepMs(s.d.tick)) : 0;
      for (const r of ROLES) {
        const color = r === 'creator' ? INK.pink : INK.blue;
        const crashed = s.d.crashed?.[r] ?? false;
        const pts = s.d.paths[r].map(([x, y]) => [(x + 0.5) * k, (y + 0.5) * k] as [number, number]);
        if (!pts.length) continue;
        if (f > 0 && !crashed) {
          const dir = s.d.dirs[r];
          const last = pts[pts.length - 1]!;
          pts.push([last[0] + TRON_DX[dir] * f * k, last[1] + TRON_DY[dir] * f * k]);
        }
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        const stroke = (width: number, style: string) => {
          ctx.strokeStyle = style;
          ctx.lineWidth = width;
          ctx.beginPath();
          ctx.moveTo(pts[0]![0], pts[0]![1]);
          for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
          ctx.stroke();
        };
        if (pts.length > 1) {
          stroke(k * 0.62 + 3 * dpr, INK.ink);
          stroke(k * 0.62, color);
        }
        const [hx, hy] = pts[pts.length - 1]!;
        const size = k * 1.15;
        ctx.fillStyle = INK.ink;
        ctx.beginPath();
        ctx.roundRect(hx - size / 2 + 2 * dpr, hy - size / 2 + 3 * dpr, size, size, size / 4);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.strokeStyle = INK.ink;
        ctx.lineWidth = 2.5 * dpr;
        ctx.beginPath();
        ctx.roundRect(hx - size / 2, hy - size / 2, size, size, size / 4);
        ctx.fill();
        ctx.stroke();
        if (crashed) {
          ctx.fillStyle = INK.yellow;
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const a = (i * Math.PI) / 8;
            const rad = (i % 2 ? 0.9 : 2.1) * k;
            ctx.lineTo(hx + Math.cos(a) * rad, hy + Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (!d) return null;
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const s = swipe.current;
    if (!s || e.pointerType === 'mouse') return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.hypot(dx, dy) < 24) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const count = d.phase === 'countdown' && playing(duel) ? secondsLeft(duel.deadline, now) : null;
  return (
    <div className="tron-wrap">
      <div className="paddle-score">
        <span className="p1">{d.score.creator}</span>
        <span className="muted">premier à {TRON_ROUNDS_TO_WIN}</span>
        <span className="p2">{d.score.opponent}</span>
      </div>
      <div className="tron-stage">
        <canvas
          ref={canvas}
          className="tron-canvas"
          style={{ aspectRatio: `${TRON_W} / ${TRON_H}` }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={() => (swipe.current = null)}
          onPointerCancel={() => (swipe.current = null)}
        />
        {d.phase === 'countdown' && playing(duel) && (
          <div className="tron-overlay">
            <b>{count || 1}</b>
            <span>{role ? `Ta moto : ${role === 'creator' ? 'rose, à gauche' : 'bleue, à droite'}` : `Manche ${d.round + 1}`}</span>
          </div>
        )}
        {d.phase === 'result' && (
          <div className="tron-overlay result">
            <span>{tronResult(d, role)}</span>
          </div>
        )}
      </div>
      {role && (
        <div className="dpad" aria-label="Direction">
          <button className="dpad-up" onPointerDown={() => turn(0)} aria-label="Haut">
            ▲
          </button>
          <button className="dpad-left" onPointerDown={() => turn(3)} aria-label="Gauche">
            ◀
          </button>
          <button className="dpad-down" onPointerDown={() => turn(2)} aria-label="Bas">
            ▼
          </button>
          <button className="dpad-right" onPointerDown={() => turn(1)} aria-label="Droite">
            ▶
          </button>
        </div>
      )}
      <p className="muted small center">
        {role ? 'Dirige ta moto avec les flèches, ZQSD ou WASD (sur mobile : glisse le doigt ou les boutons). Les motos accélèrent pendant la manche.' : 'Mode spectateur'}
      </p>
    </div>
  );
}
