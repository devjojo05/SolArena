import { EXIT_DELAY_SECS, feeOf } from '@solarena/sdk';

export class ProgramError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export interface MockSeat {
  player: string;
  balance: bigint;
  deposited: bigint;
  withdrawn: bigint;
  won: bigint;
  lost: bigint;
  games: number;
  exitRequestedAt: number;
}

export class MockVault {
  readonly seats = new Map<string, MockSeat>();
  nextNonce = 0n;
  totalBalance = 0n;
  treasury = 0n;
  paidOut = 0n;
  deposited = 0n;

  constructor(
    readonly referee = 'mock-referee',
    readonly minDeposit = 1_000_000n,
  ) {}

  private seatOf(player: string): MockSeat {
    const s = this.seats.get(player);
    if (!s) throw new ProgramError('WrongVault');
    return s;
  }

  deposit(player: string, amount: bigint): void {
    if (amount < this.minDeposit) throw new ProgramError('DepositTooLow');
    if (player === this.referee) throw new ProgramError('RefereeCannotPlay');
    let s = this.seats.get(player);
    if (!s) {
      s = { player, balance: 0n, deposited: 0n, withdrawn: 0n, won: 0n, lost: 0n, games: 0, exitRequestedAt: 0 };
      this.seats.set(player, s);
    }
    s.balance += amount;
    s.deposited += amount;
    s.exitRequestedAt = 0;
    this.totalBalance += amount;
    this.deposited += amount;
  }

  settle(nonce: bigint, amount: bigint, winner: string, loser: string): bigint {
    if (nonce !== this.nextNonce) throw new ProgramError('BadNonce');
    if (amount <= 0n) throw new ProgramError('InvalidAmount');
    if (winner === loser) throw new ProgramError('SameSeat');
    const w = this.seatOf(winner);
    const l = this.seatOf(loser);
    if (l.balance < amount) throw new ProgramError('InsufficientBalance');
    const f = feeOf(amount);
    l.balance -= amount;
    l.lost += amount;
    w.balance += amount - f;
    w.won += amount - f;
    w.games++;
    l.games++;
    this.totalBalance -= f;
    this.treasury += f;
    this.nextNonce++;
    return f;
  }

  cashOut(nonce: bigint, player: string, amount: bigint): void {
    if (nonce !== this.nextNonce) throw new ProgramError('BadNonce');
    const s = this.seatOf(player);
    if (amount <= 0n || amount > s.balance) throw new ProgramError('InvalidAmount');
    s.balance -= amount;
    s.withdrawn += amount;
    this.totalBalance -= amount;
    this.paidOut += amount;
    if (s.balance === 0n) s.exitRequestedAt = 0;
    this.nextNonce++;
  }

  requestExit(player: string, nowSecs: number): void {
    const s = this.seatOf(player);
    if (s.balance === 0n) throw new ProgramError('NothingToWithdraw');
    if (s.exitRequestedAt !== 0) throw new ProgramError('ExitAlreadyRequested');
    s.exitRequestedAt = nowSecs;
  }

  forceExit(player: string, nowSecs: number): bigint {
    const s = this.seatOf(player);
    if (s.exitRequestedAt === 0) throw new ProgramError('ExitNotRequested');
    if (nowSecs < s.exitRequestedAt + EXIT_DELAY_SECS) throw new ProgramError('ExitTooEarly');
    if (s.balance === 0n) throw new ProgramError('NothingToWithdraw');
    const amount = s.balance;
    s.withdrawn += amount;
    s.balance = 0n;
    s.exitRequestedAt = 0;
    this.totalBalance -= amount;
    this.paidOut += amount;
    return amount;
  }
}
