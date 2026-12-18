import { GameId, MEMORY_TWIN_FROM } from '@solarena/sdk';
import type { ReactNode } from 'react';
import { gameVars } from '../lib/look';

const C = {
  ink: 'var(--ink)',
  card: 'var(--card)',
  paper2: 'var(--paper2)',
  pink: 'var(--pink)',
  blue: 'var(--blue)',
  lightblue: 'var(--lightblue)',
  yellow: 'var(--yellow)',
  green: 'var(--green)',
  orange: 'var(--orange)',
  violet: 'var(--violet)',
  aqua: 'var(--aqua)',
  red: 'var(--red)',
  gold: '#f0a91c',
  stone: '#cbc3b4',
  stoneShade: '#aaa192',
  steel: '#dedae8',
};

const O = { stroke: C.ink, strokeWidth: 3, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

function Stroke({ d, color, w }: { d: string; color: string; w: number }) {
  return (
    <>
      <path d={d} fill="none" stroke={C.ink} strokeWidth={w + 6} strokeLinecap="round" strokeLinejoin="round" />
      <path d={d} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

function Ring({ cx, cy, r, color, w }: { cx: number; cy: number; r: number; color: string; w: number }) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.ink} strokeWidth={w + 6} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={w} />
    </>
  );
}

export function Coin({ cx, cy, r, sw = 3 }: { cx: number; cy: number; r: number; sw?: number }) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill={C.gold} />
      <circle cx={cx - r * 0.12} cy={cy - r * 0.12} r={r * 0.82} fill={C.yellow} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.ink} strokeWidth={sw} />
      <circle cx={cx} cy={cy} r={r * 0.6} fill="none" stroke={C.ink} strokeWidth={sw * 0.6} opacity=".5" />
    </>
  );
}

export function burst(cx: number, cy: number, R: number, r: number, n = 5): string {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const k = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * k).toFixed(2)} ${(cy + Math.sin(a) * k).toFixed(2)}`;
  }
  return `${d}Z`;
}

export function Logo() {
  return (
    <svg viewBox="0 0 64 64" className="logo" aria-hidden>
      <circle cx="32" cy="32" r="28" fill={C.gold} />
      <circle cx="29.5" cy="29.5" r="24.5" fill={C.yellow} />
      <path d="M13 26a20 20 0 0 1 10-12" fill="none" stroke={C.card} strokeWidth="3" strokeLinecap="round" opacity=".85" />
      <circle cx="32" cy="32" r="28" fill="none" stroke={C.ink} strokeWidth="3.5" />
      <Stroke d="M17 45c5 7 19 6 17-6s9-16 15-12" color={C.pink} w={6} />
      <circle cx="48" cy="26" r="6.5" fill={C.pink} stroke={C.ink} strokeWidth="3" />
      <circle cx="49" cy="24.5" r="1.9" fill={C.ink} />
    </svg>
  );
}

export function GithubIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38v-1.33c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.05-.49.05-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

const C4_DEMO = ['', '', '', '', '', 'p', 'y', '', 'p', 'y', 'p', 'y'];

export function GameIcon({ game, className }: { game: GameId; className?: string }) {
  let body: ReactNode;
  switch (game) {
    case GameId.Snake:
      body = (
        <>
          <circle cx="20" cy="17" r="4.5" fill={C.blue} {...O} strokeWidth={2.5} />
          <circle cx="32" cy="10" r="3" fill={C.card} {...O} strokeWidth={2} />
          <Stroke d="M9 50C12 41 21 38 27 44S44 51 46 36" color={C.pink} w={8} />
          <path d="M9 50C12 41 21 38 27 44S44 51 46 36" fill="none" stroke={C.yellow} strokeWidth="2.6" strokeLinecap="round" strokeDasharray="0.1 7" />
          <ellipse cx="46" cy="28" rx="9.5" ry="8.5" fill={C.pink} {...O} />
          <circle cx="42.5" cy="26" r="2.7" fill={C.card} stroke={C.ink} strokeWidth="1.6" />
          <circle cx="49.5" cy="26" r="2.7" fill={C.card} stroke={C.ink} strokeWidth="1.6" />
          <circle cx="43" cy="25.4" r="1.2" fill={C.ink} />
          <circle cx="50" cy="25.4" r="1.2" fill={C.ink} />
          <path d="M46 19.5V14m0 0-2.6-2.6M46 14l2.6-2.6" fill="none" stroke={C.red} strokeWidth="2" strokeLinecap="round" />
        </>
      );
      break;
    case GameId.Reaction:
      body = (
        <>
          <rect x="27" y="6" width="10" height="6" rx="2" fill={C.card} {...O} strokeWidth={2.5} />
          <rect x="44" y="11" width="7" height="5" rx="1.5" fill={C.card} {...O} strokeWidth={2.5} transform="rotate(45 47.5 13.5)" />
          <circle cx="32" cy="36" r="20" fill={C.card} {...O} />
          <circle cx="32" cy="36" r="15" fill="none" stroke={C.ink} strokeWidth="2.2" strokeDasharray="0.5 7.35" strokeLinecap="round" />
          <path d="M35 21 24 39h7.5l-3 12 12-18H33Z" fill={C.yellow} {...O} strokeWidth={2.5} />
        </>
      );
      break;
    case GameId.Rps:
      body = (
        <>
          <g transform="rotate(-8 31 18)">
            <rect x="20" y="5" width="22" height="27" rx="2" fill={C.card} {...O} strokeWidth={2.5} />
            <path d="M24.5 13h13M24.5 19h13M24.5 25h9" stroke={C.blue} strokeWidth="2" strokeLinecap="round" />
          </g>
          <path d="M5 52l3-9 8-5 9 3 3 9-5 7H10Z" fill={C.stone} />
          <path d="M16 45.5 25 41l3 9-5 7h-7Z" fill={C.stoneShade} />
          <path d="M5 52l3-9 8-5 9 3 3 9-5 7H10Z" fill="none" {...O} strokeWidth={2.5} />
          <Stroke d="M51 51 40 30" color={C.steel} w={2.6} />
          <Stroke d="M43 51 54 30" color={C.steel} w={2.6} />
          <circle cx="41.5" cy="54.5" r="3.8" fill="none" stroke={C.ink} strokeWidth="5.6" />
          <circle cx="41.5" cy="54.5" r="3.8" fill="none" stroke={C.pink} strokeWidth="2.2" />
          <circle cx="52.5" cy="54.5" r="3.8" fill="none" stroke={C.ink} strokeWidth="5.6" />
          <circle cx="52.5" cy="54.5" r="3.8" fill="none" stroke={C.pink} strokeWidth="2.2" />
          <circle cx="47" cy="43.4" r="2" fill={C.yellow} stroke={C.ink} strokeWidth="1.5" />
        </>
      );
      break;
    case GameId.TicTacToe:
      body = (
        <>
          <path d="M25 9v46M39 9v46M9 25h46M9 39h46" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
          <Stroke d="m12.5 12.5 7 7m0-7-7 7" color={C.pink} w={3.4} />
          <Ring cx={32} cy={32} r={4.4} color={C.blue} w={3.2} />
          <Stroke d="m44.5 44.5 7 7m0-7-7 7" color={C.pink} w={3.4} />
          <Ring cx={48} cy={16} r={4.4} color={C.blue} w={3.2} />
        </>
      );
      break;
    case GameId.Connect4:
      body = (
        <>
          <circle cx="37.5" cy="9.5" r="5.2" fill={C.yellow} {...O} strokeWidth={2.5} />
          <rect x="7" y="18" width="50" height="38" rx="6" fill={C.blue} {...O} />
          {C4_DEMO.map((v, i) => (
            <circle
              key={i}
              cx={16 + (i % 4) * 10.7}
              cy={27.5 + Math.floor(i / 4) * 10}
              r="3.7"
              fill={v === 'p' ? C.pink : v === 'y' ? C.yellow : C.card}
              stroke={C.ink}
              strokeWidth="1.8"
            />
          ))}
        </>
      );
      break;
    case GameId.Paddle:
      body = (
        <>
          <path d="M32 7v50" stroke={C.ink} strokeWidth="2.5" strokeDasharray="4 5" strokeLinecap="round" />
          <rect x="8" y="12" width="7.5" height="21" rx="3.75" fill={C.card} {...O} strokeWidth={2.6} />
          <rect x="48.5" y="31" width="7.5" height="21" rx="3.75" fill={C.card} {...O} strokeWidth={2.6} />
          <path d="m21 33 7-2.6M23 39.5l7-2.6" stroke={C.ink} strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="37" cy="27" r="5.5" fill={C.yellow} {...O} strokeWidth={2.6} />
        </>
      );
      break;
    case GameId.Typing:
      body = (
        <>
          <path d="M48 3 41 13h5l-3 8 9-11h-5Z" fill={C.yellow} {...O} strokeWidth={2.2} />
          <rect x="6" y="22" width="52" height="30" rx="5" fill={C.card} {...O} />
          {[12, 20.5, 29, 37.5, 46].map((x, i) => (
            <rect key={x} x={x} y="27" width="6" height="6" rx="1.5" fill={i === 2 ? C.pink : 'none'} stroke={C.ink} strokeWidth="2" />
          ))}
          {[16.25, 24.75, 33.25, 41.75].map((x) => (
            <rect key={x} x={x} y="35.5" width="6" height="6" rx="1.5" fill="none" stroke={C.ink} strokeWidth="2" />
          ))}
          <rect x="19" y="44" width="26" height="4" rx="2" fill="none" stroke={C.ink} strokeWidth="2" />
        </>
      );
      break;
    case GameId.Math:
      body = (
        <>
          <Stroke d="M19 11v16m-8-8h16" color={C.yellow} w={4} />
          <Stroke d="m39.5 13.5 11 11m0-11-11 11" color={C.pink} w={4} />
          <Stroke d="M11 45h16" color={C.card} w={4} />
          <Stroke d="M38 41h14M38 49h14" color={C.lightblue} w={4} />
        </>
      );
      break;
    case GameId.Memory:
      body = (
        <>
          <g transform="rotate(-10 20 31)">
            <rect x="7" y="13" width="26" height="36" rx="4" fill={C.blue} {...O} />
            <rect x="11.5" y="17.5" width="17" height="27" rx="2" fill="none" stroke={C.card} strokeWidth="1.8" />
            <path d="m20 24 5 7-5 7-5-7Z" fill={C.card} />
          </g>
          <g transform="rotate(9 44 33)">
            <rect x="31" y="15" width="26" height="36" rx="4" fill={C.card} {...O} />
            <path d={burst(44, 33.5, 9, 4)} fill={C.yellow} stroke={C.ink} strokeWidth="2.2" strokeLinejoin="round" />
          </g>
        </>
      );
      break;
    case GameId.Colors:
      body = (
        <>
          <circle cx="24" cy="25" r="14" fill={C.yellow} {...O} />
          <circle cx="40" cy="25" r="14" fill={C.blue} {...O} style={{ mixBlendMode: 'multiply' }} />
          <circle cx="32" cy="39" r="14" fill={C.card} {...O} style={{ mixBlendMode: 'multiply' }} />
          <path d="M44 48c0 4 3 7 6 7s6-3 6-7c0-5-6-11-6-11s-6 6-6 11Z" fill={C.pink} {...O} strokeWidth={2.5} />
        </>
      );
      break;
    case GameId.OddOne:
      body = (
        <>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) =>
            i === 5 ? (
              <path key={i} d={burst(48, 32, 9, 4.2)} fill={C.pink} {...O} strokeWidth={2.4} />
            ) : (
              <circle key={i} cx={16 + (i % 3) * 16} cy={16 + Math.floor(i / 3) * 16} r="5.6" fill={C.blue} stroke={C.ink} strokeWidth="2.4" />
            ),
          )}
        </>
      );
      break;
    case GameId.Boxes:
      body = (
        <>
          <rect x="12" y="12" width="20" height="20" fill={C.pink} opacity=".55" />
          <Stroke d="m17 17 10 10m0-10L17 27" color={C.pink} w={2.4} />
          <path d="M12 12h20M12 12v20M32 12v20M12 32h20" stroke={C.pink} strokeWidth="3.4" strokeLinecap="round" />
          <path d="M32 32h20M52 12v20M32 52h20" stroke={C.blue} strokeWidth="3.4" strokeLinecap="round" />
          {[12, 32, 52].flatMap((y) => [12, 32, 52].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.6" fill={C.ink} />))}
        </>
      );
      break;
    case GameId.Tron:
      body = (
        <>
          <Stroke d="M6 44h20V18h18" color={C.pink} w={4} />
          <Stroke d="M58 26H40v26H22" color={C.yellow} w={4} />
          <rect x="41" y="13.5" width="9" height="9" rx="2" fill={C.pink} {...O} strokeWidth={2.5} />
          <rect x="15" y="47.5" width="9" height="9" rx="2" fill={C.yellow} {...O} strokeWidth={2.5} />
        </>
      );
      break;
    case GameId.Aim:
      body = (
        <>
          <circle cx="29" cy="35" r="22" fill={C.card} />
          <circle cx="29" cy="35" r="16" fill={C.pink} stroke={C.ink} strokeWidth="2" />
          <circle cx="29" cy="35" r="10" fill={C.card} stroke={C.ink} strokeWidth="2" />
          <circle cx="29" cy="35" r="4.5" fill={C.yellow} stroke={C.ink} strokeWidth="2" />
          <path d="M48.2 15.8 53 11l3.5 3.5-4.8 4.8ZM48.2 15.8 53 11l-3.5-3.5-4.8 4.8Z" fill={C.pink} stroke={C.ink} strokeWidth="1.5" strokeLinejoin="round" />
          <Stroke d="M30 34 53 11" color={C.yellow} w={2.6} />
        </>
      );
      break;
  }
  return (
    <svg viewBox="0 0 64 64" className={className ?? 'game-icon'} aria-hidden>
      {body}
    </svg>
  );
}

export function GameBadge({ game, className }: { game: GameId; className?: string }) {
  return (
    <span className={className ? `gb ${className}` : 'gb'} style={gameVars(game)}>
      <GameIcon game={game} />
    </span>
  );
}

export function NavIcon({ name }: { name: 'games' | 'duels' | 'wallet' }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
      {name === 'games' && (
        <>
          <rect x="3" y="3" width="7.5" height="7.5" rx="2" {...p} />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="3.75" {...p} />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="3.75" {...p} />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" {...p} />
        </>
      )}
      {name === 'duels' && (
        <>
          <path d="M4 4l9 9M4 4h4M4 4v4M13 13l-2.5 2.5M13 13l2 2M15 15l2.5 2.5-2 2-2.5-2.5" {...p} />
          <path d="M20 4l-9 9M20 4h-4M20 4v4M11 13l2.5 2.5M9 15l-2.5 2.5 2 2 2.5-2.5" {...p} />
        </>
      )}
      {name === 'wallet' && (
        <>
          <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" {...p} />
          <rect x="4" y="8" width="17" height="11" rx="2.5" {...p} />
          <circle cx="16.5" cy="13.5" r="1.3" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

export function RpsIcon({ choice }: { choice: number }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden>
      <ellipse cx="32" cy="59" rx="21" ry="3.5" fill={C.ink} opacity=".14" />
      {choice === 0 && (
        <>
          <path d="M8 44 14 26l16-10 16 4 10 16-6 16-28 2Z" fill={C.stone} />
          <path d="M30 34 46 20l10 16-6 16-16 1Z" fill={C.stoneShade} />
          <path d="m14 26 16 8 16-14M30 34l4 19" fill="none" stroke={C.ink} strokeWidth="2" strokeLinejoin="round" />
          <path d="m18 27 10-7" stroke={C.card} strokeWidth="2.6" strokeLinecap="round" opacity=".85" />
          <path d="M8 44 14 26l16-10 16 4 10 16-6 16-28 2Z" fill="none" {...O} />
        </>
      )}
      {choice === 1 && (
        <g transform="rotate(-6 32 32)">
          <path d="M15 7h26l9 9v40H15Z" fill={C.card} {...O} />
          <path d="M41 7v9h9" fill={C.paper2} {...O} strokeWidth={2.5} />
          <path d="M20 9v45" stroke={C.pink} strokeWidth="1.6" />
          <path d="M24 24h20M24 31h20M24 38h20M24 45h12" stroke={C.blue} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}
      {choice === 2 && (
        <>
          <Stroke d="M27 46 47 8" color={C.steel} w={4.2} />
          <Stroke d="M37 46 17 8" color={C.steel} w={4.2} />
          <Ring cx={22} cy={52} r={5.2} color={C.pink} w={3} />
          <Ring cx={42} cy={52} r={5.2} color={C.pink} w={3} />
          <circle cx="32" cy="36.5" r="3" fill={C.yellow} stroke={C.ink} strokeWidth="2" />
        </>
      )}
    </svg>
  );
}

export function Mark({ v }: { v: number }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden>
      {v === 1 ? <Stroke d="M10 10 30 30M30 10 10 30" color={C.pink} w={5.5} /> : <Ring cx={20} cy={20} r={10.5} color={C.blue} w={5.5} />}
    </svg>
  );
}

const MEMO_INKS = [C.yellow, C.pink, C.blue, C.green, C.orange, C.violet, C.aqua, C.red];
const MEMO_TWIN_INKS = [C.blue, C.violet, C.yellow, C.yellow];

export function MemoSymbol({ v, ink }: { v: number; ink?: string }) {
  const i = v % 8;
  const fill = ink ?? (v >= MEMORY_TWIN_FROM ? MEMO_TWIN_INKS[i % MEMO_TWIN_INKS.length] : MEMO_INKS[i]);
  const f = { fill, stroke: C.ink, strokeWidth: 2.4, strokeLinejoin: 'round' as const };
  const shapes = [
    <path d={burst(20, 21.5, 15, 6.5)} {...f} />,
    <path d="M20 33C8 25 6 17 10 12s9-3 10 1c1-4 6-6 10-1s2 13-10 21Z" {...f} />,
    <path d="M20 5l12 15-12 15L8 20Z" {...f} />,
    <circle cx="20" cy="20" r="12.5" {...f} />,
    <path d="M20 7l13.5 25H6.5Z" {...f} />,
    <rect x="8.5" y="8.5" width="23" height="23" rx="3" {...f} />,
    <path d="M16 7h8v9h9v8h-9v9h-8v-9H7v-8h9Z" {...f} />,
    <path d="M23 4 10.5 22H19l-3 14 13.5-19H21Z" {...f} />,
  ];
  return (
    <svg viewBox="0 0 40 40" aria-hidden>
      {shapes[i]}
    </svg>
  );
}

export function StepIcon({ name }: { name: 'in' | 'play' | 'out' }) {
  return (
    <svg viewBox="0 0 64 64" className="step-icon" aria-hidden>
      {name === 'in' && (
        <>
          <rect x="8" y="27" width="48" height="30" rx="6" fill={C.blue} {...O} />
          <rect x="21" y="32" width="22" height="4.5" rx="2.25" fill={C.ink} />
          <circle cx="47" cy="47" r="4.2" fill={C.card} {...O} strokeWidth={2} />
          <Coin cx={32} cy={16} r={10} sw={2.8} />
        </>
      )}
      {name === 'play' && (
        <>
          <circle cx="19" cy="39" r="13" fill={C.pink} {...O} />
          <circle cx="45" cy="39" r="13" fill={C.blue} {...O} />
          <path d={burst(32, 18, 12, 5.5, 7)} fill={C.yellow} {...O} strokeWidth={2.5} />
        </>
      )}
      {name === 'out' && (
        <>
          <rect x="6" y="26" width="46" height="31" rx="7" fill={C.pink} {...O} />
          <rect x="36" y="34" width="22" height="15" rx="5" fill={C.card} {...O} />
          <circle cx="43" cy="41.5" r="2.6" fill={C.ink} />
          <Coin cx={24} cy={15} r={10} sw={2.8} />
        </>
      )}
    </svg>
  );
}

export function MoneyIcon({ dir }: { dir: 'in' | 'out' }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden>
      <Coin cx={20} cy={27} r={9} sw={2.4} />
      <Stroke d={dir === 'in' ? 'M20 4v10m-4.5-4.5 4.5 4.5 4.5-4.5' : 'M20 14V4m-4.5 4.5L20 4l4.5 4.5'} color={C.card} w={2.2} />
    </svg>
  );
}
