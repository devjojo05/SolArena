import {
  GameId,
  MEMORY_CARDS,
  aimTarget,
  colorsQuestion,
  fairRandomFromHex,
  firstPlayer,
  oddGrid,
  mathQuestion,
  memoryLayout,
  paddleServeDir,
  reactionDecoyMs,
  reactionDelayMs,
  typingSentence,
  verifyServerSeed,
  type DuelRole,
  type DuelStateMessage,
  type OddGrid,
} from '@solarena/sdk';

export interface Observed {
  math: Map<number, string>;
  aim: Map<number, { x: number; y: number; r: number }>;
  colors: Map<number, { word: number; ink: number; order: number[]; rule: string }>;
  odd: Map<number, OddGrid>;
  sentence: string | null;
  memory: (number | null)[];
  first: DuelRole | null;
  rounds: number;
  points: number;
}

export function newObserved(): Observed {
  return { math: new Map(), aim: new Map(), colors: new Map(), odd: new Map(), sentence: null, memory: new Array(MEMORY_CARDS).fill(null), first: null, rounds: 0, points: 0 };
}

export function observe(o: Observed, d: DuelStateMessage): void {
  if (!d.data) return;
  switch (d.game) {
    case GameId.Math:
      if (d.data.question) o.math.set(d.data.index, d.data.question);
      break;
    case GameId.Aim: {
      const { targets, index } = d.data;
      if (targets)
        for (const r of ['creator', 'opponent'] as const) targets[r].forEach((t, k) => o.aim.set(index[r] + k, t));
      break;
    }
    case GameId.Colors:
      if (d.data.question) o.colors.set(d.data.index, d.data.question);
      break;
    case GameId.OddOne:
      if (d.data.grid) o.odd.set(d.data.round, d.data.grid);
      break;
    case GameId.Typing:
      o.sentence = d.data.sentence;
      break;
    case GameId.Memory:
      o.first = d.data.first;
      d.data.cards.forEach((v, i) => {
        if (v !== null) o.memory[i] = v;
      });
      break;
    case GameId.TicTacToe:
    case GameId.Connect4:
    case GameId.Boxes:
      o.first = d.data.first;
      break;
    case GameId.Reaction:
      o.rounds = Math.max(o.rounds, d.data.round + 1);
      break;
    case GameId.Paddle:
      o.points = Math.max(o.points, d.data.score.creator + d.data.score.opponent + 1);
      break;
    default:
      break;
  }
}

export interface FairCheck {
  hashOk: boolean;
  contentOk: boolean | null;
  lines: string[];
}

const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export function verifyDuel(d: DuelStateMessage, o: Observed): FairCheck | null {
  const r = d.result;
  if (!r || !r.serverSeed) return null;
  const hashOk = verifyServerSeed(r.serverSeed, d.serverSeedHash);
  const lines: string[] = [];
  let contentOk: boolean | null = null;
  let R: Uint8Array;
  try {
    R = fairRandomFromHex(r.serverSeed, r.creatorSeed, r.opponentSeed);
  } catch {
    return { hashOk: false, contentOk: false, lines: ['Graine serveur invalide.'] };
  }
  const check = (ok: boolean) => {
    contentOk = (contentOk ?? true) && ok;
  };
  if (d.game === GameId.TicTacToe || d.game === GameId.Connect4 || d.game === GameId.Memory || d.game === GameId.Boxes) {
    const f = firstPlayer(R);
    if (o.first !== null) check(o.first === f);
    lines.push(`Pile ou face recalculé : ${f === 'creator' ? 'pile, le créateur commence' : 'face, l’adversaire commence'}.`);
  }
  switch (d.game) {
    case GameId.Reaction: {
      const n = Math.max(1, o.rounds);
      const sec = (ms: number) => `${(ms / 1000).toFixed(2).replace('.', ',')} s`;
      lines.push(
        'Délais avant « GO ! » : ' +
          Array.from({ length: n }, (_, i) => {
            const decoy = reactionDecoyMs(R, i);
            return sec(reactionDelayMs(R, i)) + (decoy === null ? '' : ` (piège à ${sec(decoy)})`);
          }).join(', '),
      );
      break;
    }
    case GameId.Typing: {
      const s = typingSentence(R);
      const seen = o.sentence ?? (d.data && 'sentence' in d.data ? d.data.sentence : null);
      if (seen !== null) check(s === seen);
      lines.push(`Phrase recalculée : « ${s} »`);
      break;
    }
    case GameId.Math: {
      for (const [i, text] of o.math) {
        const q = mathQuestion(R, i);
        check(q.text === text);
      }
      lines.push(`${o.math.size} question(s) vérifiée(s) : ` + Array.from({ length: 10 }, (_, i) => mathQuestion(R, i).text).join(' · '));
      break;
    }
    case GameId.Memory: {
      const layout = memoryLayout(R);
      let n = 0;
      o.memory.forEach((v, i) => {
        if (v !== null) {
          n++;
          check(layout[i] === v);
        }
      });
      lines.push(`${n} carte(s) révélée(s) comparée(s) à la grille recalculée.`);
      break;
    }
    case GameId.Aim: {
      for (const [i, t] of o.aim) {
        const e = aimTarget(R, i);
        check(close(e.x, t.x) && close(e.y, t.y) && close(e.r, t.r));
      }
      lines.push(`${o.aim.size} cible(s) comparée(s) aux positions recalculées.`);
      break;
    }
    case GameId.Colors: {
      for (const [i, q] of o.colors) {
        const e = colorsQuestion(R, i);
        check(e.word === q.word && e.ink === q.ink && e.order.join() === q.order.join() && e.rule === q.rule);
      }
      lines.push(`${o.colors.size} question(s) comparée(s) aux couleurs recalculées.`);
      break;
    }
    case GameId.OddOne: {
      for (const [i, g] of o.odd) {
        const e = oddGrid(R, i);
        check(
          e.size === g.size &&
            e.base === g.base &&
            e.odd === g.odd &&
            e.cell === g.cell &&
            e.ink === g.ink &&
            e.flip === g.flip &&
            e.small === g.small &&
            (e.inks ?? []).join() === (g.inks ?? []).join(),
        );
      }
      lines.push(`${o.odd.size} grille(s) comparée(s) aux grilles recalculées.`);
      break;
    }
    case GameId.Boxes:
    case GameId.TicTacToe:
    case GameId.Connect4:
      break;
    case GameId.Paddle: {
      const n = Math.max(1, o.points);
      lines.push(
        'Services : ' +
          Array.from({ length: n }, (_, i) => (paddleServeDir(R, i).dirX === 1 ? '→' : '←')).join(' '),
      );
      break;
    }
    default:
      lines.push('Ce jeu n’utilise aucun tirage : seule la graine est vérifiée.');
  }
  return { hashOk, contentOk, lines };
}
