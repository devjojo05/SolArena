import { burst } from './Icons';

const INK = 'var(--ink)';
const CARD = 'var(--card)';
const PINK = 'var(--pink)';
const DEEP = 'var(--blue-deep)';
const BODY = 'M585 455C520 480 420 470 380 420C340 370 420 330 430 280C440 220 380 190 330 200C290 208 260 235 230 230';
const BOLT = 'M78 38 40 102h26l-12 50 46-72H72l12-42Z';
const XMARK = 'M-24-24 24 24M24-24-24 24';

function Sparkle({ x, y, r }: { x: number; y: number; r: number }) {
  return <path d={burst(x, y, r, r * 0.38, 4)} fill={CARD} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />;
}

export function HeroArt() {
  return (
    <svg viewBox="0 0 600 500" className="hero-art" aria-hidden>
      <defs>
        <pattern id="ht-s" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="7" r="1.7" fill="#fff" fillOpacity=".22" />
        </pattern>
        <pattern id="ht-l" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="7" r="3.4" fill="#fff" fillOpacity=".18" />
        </pattern>
        <clipPath id="sun-clip">
          <circle cx="330" cy="215" r="150" />
        </clipPath>
      </defs>

      <circle cx="330" cy="215" r="248" fill="url(#ht-s)" />
      <circle cx="330" cy="215" r="200" fill="url(#ht-l)" />
      <Sparkle x={190} y={52} r={13} />
      <Sparkle x={30} y={330} r={10} />

      <path d={BODY} transform="translate(16 18)" fill="none" stroke={DEEP} strokeWidth="54" strokeLinecap="round" />

      <circle cx="330" cy="215" r="150" fill="#f0a91c" />
      <circle cx="321" cy="206" r="137" fill="var(--yellow)" />
      <path d="M202 168A136 136 0 0 1 283 87" fill="none" stroke={CARD} strokeWidth="9" strokeLinecap="round" opacity=".85" />
      <g clipPath="url(#sun-clip)">
        <path d={BODY} transform="translate(16 18)" fill="none" stroke="#e0930e" strokeWidth="54" strokeLinecap="round" />
      </g>
      <circle cx="330" cy="215" r="150" fill="none" stroke={INK} strokeWidth="5" />

      <path d={BODY} fill="none" stroke={INK} strokeWidth="56" strokeLinecap="round" />
      <path d={BODY} fill="none" stroke="#d9408a" strokeWidth="46" strokeLinecap="round" />
      <path d={BODY} transform="translate(-4 -5)" fill="none" stroke={PINK} strokeWidth="38" strokeLinecap="round" />
      <path d={BODY} transform="translate(-4 -5)" fill="none" stroke="var(--yellow)" strokeWidth="10" strokeLinecap="round" strokeDasharray="0.1 34" />
      <path d={BODY} transform="translate(-12 -14)" fill="none" stroke={CARD} strokeWidth="6" strokeLinecap="round" strokeDasharray="60 26" opacity=".55" />

      <g>
        <ellipse cx="222" cy="226" rx="46" ry="37" fill="#d9408a" transform="rotate(-8 222 226)" />
        <ellipse cx="218" cy="221" rx="40" ry="32" fill={PINK} transform="rotate(-8 218 221)" />
        <path d="M188 212a34 28 -8 0 1 22-20" fill="none" stroke={CARD} strokeWidth="5" strokeLinecap="round" opacity=".6" />
        <ellipse cx="222" cy="226" rx="46" ry="37" fill="none" stroke={INK} strokeWidth="5" transform="rotate(-8 222 226)" />
        <circle cx="229" cy="238" r="7" fill="#ff8cc2" />
        <circle cx="206" cy="206" r="11.5" fill={CARD} stroke={INK} strokeWidth="4" />
        <circle cx="238" cy="200" r="10.5" fill={CARD} stroke={INK} strokeWidth="4" />
        <circle cx="202" cy="208" r="5.5" fill={INK} />
        <circle cx="234" cy="203" r="5" fill={INK} />
        <circle cx="200.5" cy="205.5" r="1.8" fill={CARD} />
        <circle cx="232.5" cy="200.5" r="1.6" fill={CARD} />
        <path d="M184 240q14 10 32 4" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        <path d="M182 238 152 240m0 0-14-10m14 10-13 12" fill="none" stroke={INK} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M182 238 152 240m0 0-14-10m14 10-13 12" fill="none" stroke="var(--red)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      <g className="float-a">
        <circle cx="110" cy="262" r="58" fill={DEEP} />
        <circle cx="100" cy="250" r="58" fill="#f0a91c" />
        <circle cx="93" cy="243" r="48" fill="var(--yellow)" />
        <path d="M58 228a44 44 0 0 1 26-30" fill="none" stroke={CARD} strokeWidth="7" strokeLinecap="round" opacity=".85" />
        <circle cx="100" cy="250" r="58" fill="none" stroke={INK} strokeWidth="5" />
        <circle cx="100" cy="250" r="41" fill="none" stroke={INK} strokeWidth="3" opacity=".45" />
        <text x="100" y="251" textAnchor="middle" dominantBaseline="central" className="coin-text" style={{ fontSize: 23 }}>
          AVAX
        </text>
      </g>

      <g className="float-b">
        <g transform="translate(513 96) rotate(14)">
          <path d={XMARK} fill="none" stroke={DEEP} strokeWidth="30" strokeLinecap="round" />
        </g>
        <g transform="translate(505 86) rotate(14)">
          <path d={XMARK} fill="none" stroke={INK} strokeWidth="30" strokeLinecap="round" />
          <path d={XMARK} fill="none" stroke={PINK} strokeWidth="18" strokeLinecap="round" />
        </g>
      </g>

      <circle cx="556" cy="312" r="22" fill="none" stroke={DEEP} strokeWidth="30" />
      <circle cx="548" cy="302" r="22" fill="none" stroke={INK} strokeWidth="30" />
      <circle cx="548" cy="302" r="22" fill="none" stroke={CARD} strokeWidth="18" />

      <g className="float-c">
        <path d={BOLT} transform="translate(8 10)" fill={DEEP} />
        <path d={BOLT} fill="var(--yellow)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      </g>

      <circle cx="78" cy="430" r="30" fill={DEEP} />
      <circle cx="70" cy="420" r="30" fill="var(--aqua)" stroke={INK} strokeWidth="5" />
      <circle cx="70" cy="420" r="18" fill="none" stroke={INK} strokeWidth="3" opacity=".45" />

      <Sparkle x={455} y={470} r={11} />
      <Sparkle x={575} y={190} r={9} />
    </svg>
  );
}
