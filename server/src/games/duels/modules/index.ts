import { GameId, type DuelGame } from '@solarena/sdk';
import type { ModuleFactory } from '../types';
import { AimGame } from './aim';
import { BoxesGame } from './boxes';
import { ColorsGame } from './colors';
import { Connect4Game } from './connect4';
import { MathGame } from './math';
import { MemoryGame } from './memory';
import { OddOneGame } from './oddone';
import { PaddleGame } from './paddle';
import { ReactionGame } from './reaction';
import { RpsGame } from './rps';
import { TicTacToeGame } from './tictactoe';
import { TronGame } from './tron';
import { TypingGame } from './typing';

export const MODULES: Record<DuelGame, ModuleFactory> = {
  [GameId.Reaction]: (c) => new ReactionGame(c),
  [GameId.Rps]: (c) => new RpsGame(c),
  [GameId.TicTacToe]: (c) => new TicTacToeGame(c),
  [GameId.Connect4]: (c) => new Connect4Game(c),
  [GameId.Paddle]: (c) => new PaddleGame(c),
  [GameId.Typing]: (c) => new TypingGame(c),
  [GameId.Math]: (c) => new MathGame(c),
  [GameId.Memory]: (c) => new MemoryGame(c),
  [GameId.Aim]: (c) => new AimGame(c),
  [GameId.Colors]: (c) => new ColorsGame(c),
  [GameId.OddOne]: (c) => new OddOneGame(c),
  [GameId.Boxes]: (c) => new BoxesGame(c),
  [GameId.Tron]: (c) => new TronGame(c),
};
