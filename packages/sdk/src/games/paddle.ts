import { fairStream, readU16le } from '../crypto';

export const PADDLE_FIELD_WIDTH = 1.6;
export const PADDLE_FIELD_HEIGHT = 1;
export const PADDLE_HEIGHT = 0.17;
export const PADDLE_WIDTH = 0.02;
export const PADDLE_MARGIN = 0.04;
export const PADDLE_MAX_SPEED = 3;
export const PADDLE_BALL_RADIUS = 0.015;
export const PADDLE_BALL_START_SPEED = 1;
export const PADDLE_BALL_SPEEDUP = 1.08;
export const PADDLE_BALL_MAX_SPEED = 2.8;
export const PADDLE_MAX_BOUNCE_ANGLE = Math.PI / 3;
export const PADDLE_POINTS_TO_WIN = 5;
export const PADDLE_TICK_HZ = 60;
export const PADDLE_SEND_HZ = 30;
export const PADDLE_SERVE_DELAY_MS = 1000;

export const PADDLE_LEFT_FACE = PADDLE_MARGIN + PADDLE_WIDTH;
export const PADDLE_RIGHT_FACE = PADDLE_FIELD_WIDTH - PADDLE_MARGIN - PADDLE_WIDTH;

export interface PaddleBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface PaddleWorld {
  ball: PaddleBall;
  paddles: { creator: number; opponent: number };
}

export interface PaddleStepResult extends PaddleWorld {
  hit: 0 | 1 | 2;
  scored: 0 | 1 | 2;
}

export function paddleServeDir(r: Uint8Array, point: number): { dirX: 1 | -1; dy: number } {
  const s = fairStream(r, point);
  return { dirX: (s[0]! & 1) === 1 ? 1 : -1, dy: ((readU16le(s, 1) % 1001) - 500) / 1000 };
}

export function paddleServeBall(r: Uint8Array, point: number): PaddleBall {
  const { dirX, dy } = paddleServeDir(r, point);
  const norm = Math.sqrt(1 + dy * dy);
  return {
    x: PADDLE_FIELD_WIDTH / 2,
    y: PADDLE_FIELD_HEIGHT / 2,
    vx: (dirX * PADDLE_BALL_START_SPEED) / norm,
    vy: (dy * PADDLE_BALL_START_SPEED) / norm,
  };
}

export function clampPaddleY(y: number): number {
  const half = PADDLE_HEIGHT / 2;
  if (!Number.isFinite(y)) return PADDLE_FIELD_HEIGHT / 2;
  return Math.min(PADDLE_FIELD_HEIGHT - half, Math.max(half, y));
}

function movePaddle(current: number, target: number, dt: number): number {
  const t = clampPaddleY(target);
  const max = PADDLE_MAX_SPEED * dt;
  const d = t - current;
  return Math.abs(d) <= max ? t : current + Math.sign(d) * max;
}

function bounce(ball: PaddleBall, yAt: number, paddleY: number, dirX: 1 | -1): PaddleBall {
  const reach = PADDLE_HEIGHT / 2 + PADDLE_BALL_RADIUS;
  const offset = Math.max(-1, Math.min(1, (yAt - paddleY) / reach));
  const speed = Math.min(PADDLE_BALL_MAX_SPEED, Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy) * PADDLE_BALL_SPEEDUP);
  const angle = offset * PADDLE_MAX_BOUNCE_ANGLE;
  const faceX = dirX === 1 ? PADDLE_LEFT_FACE + PADDLE_BALL_RADIUS : PADDLE_RIGHT_FACE - PADDLE_BALL_RADIUS;
  return { x: faceX, y: yAt, vx: dirX * speed * Math.cos(angle), vy: speed * Math.sin(angle) };
}

export function paddleStep(world: PaddleWorld, dt: number, targets: { creator: number; opponent: number }): PaddleStepResult {
  const paddles = {
    creator: movePaddle(world.paddles.creator, targets.creator, dt),
    opponent: movePaddle(world.paddles.opponent, targets.opponent, dt),
  };
  const R = PADDLE_BALL_RADIUS;
  const H = PADDLE_FIELD_HEIGHT;
  const prev = world.ball;
  let ball: PaddleBall = { x: prev.x + prev.vx * dt, y: prev.y + prev.vy * dt, vx: prev.vx, vy: prev.vy };
  if (ball.y < R) ball = { ...ball, y: 2 * R - ball.y, vy: Math.abs(ball.vy) };
  else if (ball.y > H - R) ball = { ...ball, y: 2 * (H - R) - ball.y, vy: -Math.abs(ball.vy) };

  let hit: 0 | 1 | 2 = 0;
  const reach = PADDLE_HEIGHT / 2 + R;
  const yAtX = (x: number) => {
    const span = ball.x - prev.x;
    const t = span === 0 ? 1 : (x - prev.x) / span;
    return Math.min(H - R, Math.max(R, prev.y + (ball.y - prev.y) * t));
  };
  if (prev.vx < 0 && prev.x - R >= PADDLE_LEFT_FACE - 1e-9 && ball.x - R < PADDLE_LEFT_FACE) {
    const yAt = yAtX(PADDLE_LEFT_FACE + R);
    if (Math.abs(yAt - paddles.creator) <= reach) {
      ball = bounce(ball, yAt, paddles.creator, 1);
      hit = 1;
    }
  } else if (prev.vx > 0 && prev.x + R <= PADDLE_RIGHT_FACE + 1e-9 && ball.x + R > PADDLE_RIGHT_FACE) {
    const yAt = yAtX(PADDLE_RIGHT_FACE - R);
    if (Math.abs(yAt - paddles.opponent) <= reach) {
      ball = bounce(ball, yAt, paddles.opponent, -1);
      hit = 2;
    }
  }

  let scored: 0 | 1 | 2 = 0;
  if (ball.x + R < 0) scored = 2;
  else if (ball.x - R > PADDLE_FIELD_WIDTH) scored = 1;
  return { ball, paddles, hit, scored };
}
