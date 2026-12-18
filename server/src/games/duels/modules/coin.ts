import { COIN_FLIP_MS, firstPlayer, type DuelRole } from '@solarena/sdk';
import type { GameCtx } from '../types';

export class CoinToss {
  readonly first: DuelRole;
  phase: 'coin' | 'play' = 'coin';

  constructor(private readonly ctx: GameCtx) {
    this.first = firstPlayer(ctx.r);
  }

  start(then: () => void): void {
    this.ctx.schedule(COIN_FLIP_MS, () => {
      this.phase = 'play';
      then();
    });
    this.ctx.update();
  }

  get playing(): boolean {
    return this.phase === 'play';
  }

  view(): { phase: 'coin' | 'play'; first: DuelRole } {
    return { phase: this.phase, first: this.first };
  }
}
