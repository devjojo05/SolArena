import { SNAKE_LEAVE_MS, avaxToUnits, type Addr, type ServerMessageOf, type SnakeView } from '@solarena/sdk';
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { short, avax } from '../lib/format';
import { INK, PLAYER_INKS, inkOf } from '../lib/look';
import { useGame, useServer } from '../lib/game';
import { useToast } from '../lib/toast';
import { StakePicker } from '../components/StakePicker';

type SnakeState = ServerMessageOf<'snake_state'>;
interface Snap {
  t: number;
  tick: number;
  you: number | null;
  radius: number;
  snakes: Map<number, SnakeView>;
  food: [number, number, number][];
}

const OUTSIDE = '#e2d9c6';

function makeDots(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  const o = document.createElement('canvas');
  o.width = 64;
  o.height = 64;
  const oc = o.getContext('2d');
  if (!oc) return null;
  oc.fillStyle = 'rgba(47,84,230,.3)';
  oc.beginPath();
  oc.arc(32, 32, 2.6, 0, Math.PI * 2);
  oc.fill();
  return ctx.createPattern(o, 'repeat');
}

const STAKES = ['0.01', '0.05', '0.1', '0.25', '0.5'];

function spacing(pts: [number, number][]): number {
  if (pts.length < 2) return 0;
  let sum = 0;
  const n = Math.min(pts.length - 1, 8);
  for (let i = 0; i < n; i++) sum += Math.hypot(pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]);
  return sum / n;
}

function thickness(s: SnakeView, radius: number): number {
  const base = radius / 220;
  return base * (1 + Math.min(2.5, Math.sqrt(Math.max(1, s.len)) / 12));
}

function lerpPts(a: [number, number][] | undefined, b: [number, number][], k: number): [number, number][] {
  if (!a || a.length === 0) return b;
  return b.map((p, i) => {
    const q = a[Math.min(i, a.length - 1)]!;
    const d = Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
    if (d > 50 * Math.max(1, spacing(b))) return p;
    return [q[0] + (p[0] - q[0]) * k, q[1] + (p[1] - q[1]) * k];
  });
}

export function SnakePage() {
  const { me, status, send, account, identity, lobby } = useGame();
  const toast = useToast();
  const canvas = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLCanvasElement>(null);
  const prev = useRef<Snap | null>(null);
  const cur = useRef<Snap | null>(null);
  const cam = useRef({ x: 0, y: 0, z: 0 });
  const dots = useRef<CanvasPattern | null>(null);
  const input = useRef({ angle: 0, boost: false, sentAngle: NaN, sentBoost: false, lastSend: 0 });
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const [hud, setHud] = useState<{ you: SnakeView | null; top: SnakeState['top']; players: number }>({ you: null, top: [], players: 0 });
  const [end, setEnd] = useState<{ kind: 'dead'; killer: Addr; amount: string } | { kind: 'left'; amount: string } | null>(null);
  const [stake, setStake] = useState('0.05');
  const [leavingAt, setLeavingAt] = useState<number | null>(null);
  const [tickNow, setTickNow] = useState(Date.now());
  const playing = hud.you !== null;
  const hudAt = useRef(0);
  const hudPlaying = useRef(false);

  useEffect(() => {
    if (status === 'open') send({ t: 'snake_spectate' });
  }, [status, me]);

  useServer('snake_state', (m) => {
    const snakes = new Map<number, SnakeView>();
    for (const s of m.snakes) snakes.set(s.id, s);
    prev.current = cur.current;
    cur.current = { t: performance.now(), tick: m.tick, you: m.you, radius: m.radius, snakes, food: m.food };
    const you = m.you !== null ? (snakes.get(m.you) ?? null) : null;
    const t = performance.now();
    if (t - hudAt.current < 150 && (you === null) === !hudPlaying.current) return;
    hudAt.current = t;
    hudPlaying.current = you !== null;
    setHud((h) => {
      if (h.you?.value === you?.value && h.you?.len === you?.len && h.you?.leaving === you?.leaving && h.top === m.top && h.players === m.snakes.length && (h.you === null) === (you === null))
        return h;
      return { you, top: m.top, players: m.snakes.length };
    });
  });
  useServer('snake_dead', (m) => {
    setEnd({ kind: 'dead', killer: m.killer, amount: m.amount });
    setLeavingAt(null);
  });
  useServer('snake_left', (m) => {
    setEnd({ kind: 'left', amount: m.amount });
    setLeavingAt(null);
  });

  useEffect(() => {
    if (!leavingAt) return;
    const t = setInterval(() => setTickNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [leavingAt]);

  const playingRef = useRef(false);
  playingRef.current = playing;
  useEffect(() => () => {
    if (playingRef.current) send({ t: 'snake_leave' });
  }, []);

  const pushInput = (force = false) => {
    const i = input.current;
    if (!playingRef.current) return;
    const t = performance.now();
    const changed = Math.abs(i.angle - i.sentAngle) > 0.01 || i.boost !== i.sentBoost || Number.isNaN(i.sentAngle);
    if (!changed || (!force && t - i.lastSend < 50 && i.boost === i.sentBoost)) return;
    i.sentAngle = i.angle;
    i.sentBoost = i.boost;
    i.lastSend = t;
    send({ t: 'snake_input', angle: i.angle, boost: i.boost });
  };

  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && playingRef.current) {
        e.preventDefault();
        input.current.boost = true;
        pushInput(true);
      }
    };
    const keyup = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        input.current.boost = false;
        pushInput(true);
      }
    };
    const iv = setInterval(() => pushInput(), 60);
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    return () => {
      clearInterval(iv);
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const c = canvas.current;
      const s = cur.current;
      if (!c) return;
      const rect = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = Math.round(rect.width * dpr);
      const H = Math.round(rect.height * dpr);
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = OUTSIDE;
      ctx.fillRect(0, 0, W, H);
      if (!s) return;
      const p = prev.current;
      const interval = p ? Math.max(16, s.t - p.t) : 50;
      const k = Math.min(1, (performance.now() - s.t) / interval);
      const R = s.radius;
      const drawn: { s: SnakeView; pts: [number, number][] }[] = [];
      for (const sn of s.snakes.values()) drawn.push({ s: sn, pts: lerpPts(p?.snakes.get(sn.id)?.pts, sn.pts, k) });
      const mine = s.you !== null ? drawn.find((d) => d.s.id === s.you) : undefined;
      const follow = mine ?? drawn.slice().sort((a, b) => Number(BigInt(b.s.value) - BigInt(a.s.value)))[0];
      const minDim = Math.min(W, H);
      let tx = 0;
      let ty = 0;
      let tz = minDim / (2.3 * R);
      if (follow && follow.pts.length) {
        tx = follow.pts[0]![0];
        ty = follow.pts[0]![1];
        tz = minDim / (thickness(follow.s, R) * (mine ? 55 : 80));
      }
      const cm = cam.current;
      if (cm.z === 0) Object.assign(cm, { x: tx, y: ty, z: tz });
      cm.x += (tx - cm.x) * 0.25;
      cm.y += (ty - cm.y) * 0.25;
      cm.z += (tz - cm.z) * 0.05;
      const sx = (x: number) => (x - cm.x) * cm.z + W / 2;
      const sy = (y: number) => (y - cm.y) * cm.z + H / 2;

      ctx.beginPath();
      ctx.arc(sx(0), sy(0), R * cm.z, 0, Math.PI * 2);
      ctx.fillStyle = INK.paper;
      ctx.fill();
      const pat = dots.current ?? (dots.current = makeDots(ctx));
      if (pat) {
        const cell = ((R / 25) * cm.z) / 64;
        pat.setTransform(new DOMMatrix([cell, 0, 0, cell, sx(0), sy(0)]));
        ctx.fillStyle = pat;
        ctx.fill();
      }
      ctx.lineWidth = 5 * dpr;
      ctx.strokeStyle = INK.ink;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx(0), sy(0), Math.max(0, R * cm.z - 16 * dpr), 0, Math.PI * 2);
      ctx.setLineDash([10 * dpr, 12 * dpr]);
      ctx.lineWidth = 3 * dpr;
      ctx.strokeStyle = INK.pink;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.lineWidth = 1.5 * dpr;
      ctx.strokeStyle = INK.ink;
      for (const [fx, fy, fr] of s.food) {
        const X = sx(fx);
        const Y = sy(fy);
        if (X < -20 || Y < -20 || X > W + 20 || Y > H + 20) continue;
        const r = Math.max(2 * dpr, fr * cm.z);
        ctx.fillStyle = PLAYER_INKS[Math.abs(Math.round(fx * 7 + fy * 13)) % PLAYER_INKS.length]!;
        ctx.beginPath();
        ctx.arc(X, Y, r, 0, Math.PI * 2);
        ctx.fill();
        if (r > 3 * dpr) ctx.stroke();
      }

      drawn.sort((a, b) => (a === mine ? 1 : b === mine ? -1 : 0));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const d of drawn) {
        if (d.pts.length === 0) continue;
        const color = inkOf(d.s.owner);
        const w = thickness(d.s, R) * cm.z;
        const body = new Path2D();
        body.moveTo(sx(d.pts[0]![0]), sy(d.pts[0]![1]));
        for (let i = 1; i < d.pts.length; i++) body.lineTo(sx(d.pts[i]![0]), sy(d.pts[i]![1]));
        if (d.pts.length === 1) body.lineTo(sx(d.pts[0]![0]) + 0.1, sy(d.pts[0]![1]));
        ctx.globalAlpha = d.s.leaving ? 0.45 : 1;
        ctx.save();
        ctx.translate(3 * dpr, 4 * dpr);
        ctx.strokeStyle = 'rgba(26,24,32,.2)';
        ctx.lineWidth = w + 3 * dpr;
        ctx.stroke(body);
        ctx.restore();
        ctx.strokeStyle = INK.ink;
        ctx.lineWidth = w + 4 * dpr;
        ctx.stroke(body);
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.stroke(body);
        ctx.setLineDash([0.1, w * 1.5]);
        ctx.strokeStyle = 'rgba(255,252,245,.5)';
        ctx.lineWidth = w * 0.3;
        ctx.stroke(body);
        ctx.setLineDash([]);
        const [hx, hy] = d.pts[0]!;
        const HX = sx(hx);
        const HY = sy(hy);
        const nx = d.pts[1] ? hx - d.pts[1][0] : 1;
        const ny = d.pts[1] ? hy - d.pts[1][1] : 0;
        const ang = Math.atan2(ny, nx);
        ctx.fillStyle = color;
        ctx.strokeStyle = INK.ink;
        ctx.lineWidth = 2 * dpr;
        ctx.beginPath();
        ctx.arc(HX, HY, w * 0.62, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        for (const side of [-1, 1]) {
          const er = Math.max(1.8 * dpr, w * 0.2);
          const ex = HX + Math.cos(ang + side * 0.65) * w * 0.32;
          const ey = HY + Math.sin(ang + side * 0.65) * w * 0.32;
          ctx.fillStyle = INK.card;
          ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath();
          ctx.arc(ex, ey, er, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = INK.ink;
          ctx.beginPath();
          ctx.arc(ex + Math.cos(ang) * er * 0.35, ey + Math.sin(ang) * er * 0.35, er * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        const label = `${d === mine ? 'Toi' : d.s.label || short(d.s.owner)} · ${avax(d.s.value, 3)} AVAX`;
        ctx.font = `700 ${Math.round(12 * dpr)}px 'Archivo Variable', system-ui, sans-serif`;
        ctx.textAlign = 'center';
        const ly = HY - w - 10 * dpr;
        if (d === mine) {
          const tw = ctx.measureText(label).width + 14 * dpr;
          ctx.fillStyle = INK.yellow;
          ctx.lineWidth = 2 * dpr;
          ctx.beginPath();
          ctx.roundRect(HX - tw / 2, ly - 14 * dpr, tw, 19 * dpr, 9 * dpr);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.lineWidth = 3.5 * dpr;
          ctx.strokeStyle = INK.paper;
          ctx.strokeText(label, HX, ly);
        }
        ctx.fillStyle = INK.ink;
        ctx.fillText(label, HX, ly);
      }

      const m = mini.current;
      if (m) {
        const mw = m.width;
        const mc = m.getContext('2d')!;
        mc.clearRect(0, 0, mw, mw);
        mc.fillStyle = INK.card;
        mc.strokeStyle = INK.ink;
        mc.lineWidth = 3;
        mc.beginPath();
        mc.arc(mw / 2, mw / 2, mw / 2 - 2.5, 0, Math.PI * 2);
        mc.fill();
        mc.stroke();
        const ms = (mw / 2 - 5) / R;
        mc.lineWidth = 1.5;
        for (const d of drawn) {
          if (!d.pts.length) continue;
          mc.fillStyle = inkOf(d.s.owner);
          mc.beginPath();
          mc.arc(mw / 2 + d.pts[0]![0] * ms, mw / 2 + d.pts[0]![1] * ms, d === mine ? 5 : 3, 0, Math.PI * 2);
          mc.fill();
          if (d === mine) mc.stroke();
        }
        mc.strokeStyle = 'rgba(26,24,32,.45)';
        mc.strokeRect(mw / 2 + (cm.x - W / 2 / cm.z) * ms, mw / 2 + (cm.y - H / 2 / cm.z) * ms, (W / cm.z) * ms, (H / cm.z) * ms);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const steer = (clientX: number, clientY: number) => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    input.current.angle = Math.atan2(clientY - (r.top + r.height / 2), clientX - (r.left + r.width / 2));
    pushInput();
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        input.current.boost = true;
        pushInput(true);
        return;
      }
    } else if (e.button === 0) {
      input.current.boost = true;
    }
    steer(e.clientX, e.clientY);
    pushInput(true);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (e.pointerType === 'touch') {
      const first = touches.current.keys().next().value;
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (first !== e.pointerId) return;
    }
    steer(e.clientX, e.clientY);
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    if (e.pointerType === 'touch') {
      touches.current.delete(e.pointerId);
      if (touches.current.size < 2) input.current.boost = false;
    } else input.current.boost = false;
    pushInput(true);
  };

  const units = useMemo(() => {
    try {
      const v = avaxToUnits(stake);
      return v > 0n ? v : null;
    } catch {
      return null;
    }
  }, [stake]);

  function join() {
    if (!me) {
      toast('error', identity ? 'Signe le message de connexion pour jouer.' : "Connecte d'abord ton wallet.");
      return;
    }
    if (!units) return toast('error', 'Mise invalide.');
    if (account && units > BigInt(account.available)) return toast('error', 'Solde disponible insuffisant.');
    setEnd(null);
    cam.current.z = 0;
    input.current.sentAngle = NaN;
    send({ t: 'snake_join', stake: units.toString() });
  }

  function leave() {
    send({ t: 'snake_leave' });
    setLeavingAt(Date.now());
  }

  const leftMs = leavingAt ? Math.max(0, SNAKE_LEAVE_MS - (tickNow - leavingAt)) : 0;

  return (
    <main className="snake-stage">
      <canvas
        ref={canvas}
        className="snake-canvas"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      />
      <canvas ref={mini} width={150} height={150} className="minimap" />
      <aside className="leaderboard">
        <h3>Classement</h3>
        <ol>
          {hud.top.slice(0, 10).map((t, i) => (
            <li key={t.owner + i} className={t.owner === me ? 'me' : ''}>
              <span className="lb-dot" style={{ background: inkOf(t.owner) }} />
              <span className="grow">{t.owner === me ? 'Toi' : short(t.owner)}</span>
              <b>{avax(t.value, 3)}</b>
              {t.kills > 0 && <small>{t.kills} élim.</small>}
            </li>
          ))}
        </ol>
        <div className="muted small">
          {(() => {
            const n = lobby?.snakePlayers ?? hud.players;
            return `${n} serpent${n > 1 ? 's' : ''} dans l’arène`;
          })()}
        </div>
      </aside>

      {playing && hud.you && (
        <div className="snake-hud">
          <div>
            <small>Valeur</small>
            <b>{avax(hud.you.value, 4)} AVAX</b>
          </div>
          <div>
            <small>Longueur</small>
            <b>{hud.you.len}</b>
          </div>
          <button className="btn warn" disabled={hud.you.leaving || leavingAt !== null} onClick={leave}>
            {leavingAt ? `Sortie dans ${(leftMs / 1000).toFixed(1).replace('.', ',')} s…` : 'Encaisser et quitter'}
          </button>
          <div className="muted small hide-mobile">Souris pour diriger · clic ou espace pour accélérer</div>
          <div className="muted small show-mobile">1 doigt pour diriger · 2e doigt pour accélérer</div>
        </div>
      )}

      {!playing && (
        <div className="snake-overlay">
          <div className="card overlay-card">
            {end?.kind === 'dead' && (
              <>
                <h2 className="neg">Éliminé !</h2>
                <p>
                  {short(end.killer)} t'a coupé la route et remporte ta valeur ({avax(end.amount)} AVAX, moins 2 % de frais).
                </p>
              </>
            )}
            {end?.kind === 'left' && (
              <>
                <h2 className="pos">Encaissé !</h2>
                <p>{avax(end.amount)} AVAX sont revenus dans ton solde disponible.</p>
              </>
            )}
            {!end && <h2>Snake Arena</h2>}
            <p className="muted small">
              Coupe la route aux autres : si leur tête touche ton corps, tu gagnes leur valeur. Les bords et ton propre corps ne tuent pas.
            </p>
            {me ? (
              <>
                <label className="label">Ta mise (valeur de départ de ton serpent)</label>
                <StakePicker value={stake} onChange={setStake} options={STAKES} />
                <button className="btn big full" onClick={join}>
                  {end ? 'Rejouer' : 'Entrer dans l’arène'}
                </button>
                {account && <p className="muted small center">Disponible : {avax(account.available)} AVAX</p>}
              </>
            ) : (
              <p className="center muted">Tu regardes la partie. Connecte ton wallet pour jouer.</p>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
