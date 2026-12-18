import { GameId } from '@solarena/sdk';
import type { CSSProperties } from 'react';

export const INK = {
  paper: '#f3eee3',
  paper2: '#e6dfcf',
  card: '#fffcf5',
  ink: '#1a1820',
  ink2: '#5a5662',
  blue: '#2f54e6',
  pink: '#ff5ea8',
  yellow: '#ffd23f',
  green: '#1fa968',
  orange: '#ff7b30',
  violet: '#6c45cc',
  aqua: '#47c4e8',
  red: '#ee4836',
  lightblue: '#b9c6ff',
  lightpink: '#ffc4dd',
  lime: '#e3ed55',
  teal: '#00838a',
};

export const PLAYER_INKS = [INK.pink, INK.blue, INK.yellow, INK.green, INK.orange, INK.violet, INK.aqua, INK.red];

export function inkOf(key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return PLAYER_INKS[(h >>> 0) % PLAYER_INKS.length]!;
}

export const LOOK: Record<GameId, { tagline: string; color: string; fg: string }> = {
  [GameId.Snake]: { tagline: 'Grandis, coupe la route aux autres et prends leur mise.', color: INK.yellow, fg: INK.ink },
  [GameId.Reaction]: { tagline: 'Clique au vert, évite les pièges.', color: INK.blue, fg: INK.card },
  [GameId.Rps]: { tagline: 'Le grand classique, en 3 points gagnants.', color: INK.pink, fg: INK.ink },
  [GameId.TicTacToe]: { tagline: 'Aligne 3 symboles avant ton adversaire.', color: INK.lightblue, fg: INK.ink },
  [GameId.Connect4]: { tagline: 'Fais tomber tes jetons, aligne-en 4.', color: INK.aqua, fg: INK.ink },
  [GameId.Paddle]: { tagline: 'Duel de raquettes en temps réel.', color: INK.orange, fg: INK.ink },
  [GameId.Typing]: { tagline: 'Tape la phrase plus vite que lui.', color: INK.violet, fg: INK.card },
  [GameId.Math]: { tagline: '10 calculs de plus en plus durs.', color: INK.green, fg: INK.ink },
  [GameId.Memory]: { tagline: '12 paires, gare aux jumelles.', color: INK.lightpink, fg: INK.ink },
  [GameId.Aim]: { tagline: 'Des cibles de plus en plus petites.', color: INK.ink, fg: INK.card },
  [GameId.Colors]: { tagline: 'L’encre ou le mot ? Suis la consigne.', color: INK.red, fg: INK.card },
  [GameId.OddOne]: { tagline: 'Repère l’intrus avant lui.', color: INK.yellow, fg: INK.ink },
  [GameId.Boxes]: { tagline: 'Ferme les cases, rejoue, gagne.', color: INK.lime, fg: INK.ink },
  [GameId.Tron]: { tagline: 'Enferme-le derrière ton mur.', color: INK.teal, fg: INK.card },
};

export const gameVars = (g: GameId) => ({ '--c': LOOK[g].color, '--fg': LOOK[g].fg }) as CSSProperties;
