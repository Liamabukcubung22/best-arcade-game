// The screenshot scenes behind ?shot=start|play|boss|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a simple
// autopilot (look ahead each way the ship could move, keep clear of bullets and
// hulls, drift toward the nearest enemy so the guns stay on target), so the frame
// is what a short game really looks like and the same seed always gives the same
// frame. The boss scene jumps straight to wave 5 and fights the Void Leviathan;
// the end scene's pilot looks only a moment ahead, so it is caught out once the
// swarm thickens, as a hurried player is.

import { FIELD, PLAYER, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 5;
const PLAY_SECONDS = 60;
const BOSS_SECONDS = 30;
const END_LIMIT_SECONDS = 600;
const HORIZON_PLAY = 0.7;
const HORIZON_END = 0.22;
const SAMPLE = 1 / 30;
const DIRECTIONS = [-1, 0, 1];
const BOMB_DANGER_BULLETS = 5;
const BOMB_DANGER_RADIUS = 150;

/** Seconds until moving with `move` runs the ship into a bullet or a hull; Infinity when it never does. */
function timeToHit(state, mx, my, horizon) {
  const player = state.player;
  for (let t = SAMPLE; t <= horizon; t += SAMPLE) {
    const x = Math.min(FIELD.width - player.r, Math.max(player.r, player.x + mx * PLAYER.speed * t));
    const y = Math.min(PLAYER.maxY, Math.max(PLAYER.minY, player.y + my * PLAYER.speed * t));
    for (const bullet of state.enemyBullets) {
      const bx = bullet.x + bullet.vx * t;
      const by = bullet.y + bullet.vy * t;
      const dx = bx - x;
      const dy = by - y;
      const r = bullet.r + player.r;
      if (dx * dx + dy * dy < r * r) return t;
    }
    for (const enemy of state.enemies) {
      const ey = enemy.y + enemy.vy * t;
      const dx = enemy.x - x;
      const dy = ey - y;
      const r = enemy.r + player.r;
      if (dx * dx + dy * dy < r * r) return t;
    }
  }
  return Infinity;
}

/**
 * Steer: the safest of the nine ways to move, breaking ties toward the nearest
 * enemy (so the guns stay on target) and toward the lower half of the field.
 * Bombs when the sky around the ship is thick with bullets.
 */
export function autopilot(state, horizon) {
  const player = state.player;
  let target = null;
  for (const enemy of state.enemies) {
    if (target === null || enemy.y > target.y) target = enemy;
  }
  let best = { mx: 0, my: 0, bomb: false };
  let bestTime = -1;
  let bestScore = Infinity;
  for (const mx of DIRECTIONS) {
    for (const my of DIRECTIONS) {
      const time = timeToHit(state, mx, my, horizon);
      const nx = Math.min(FIELD.width - player.r, Math.max(player.r, player.x + mx * PLAYER.speed * 0.4));
      const ny = Math.min(PLAYER.maxY, Math.max(PLAYER.minY, player.y + my * PLAYER.speed * 0.4));
      const towardEnemy = target === null ? 0 : Math.abs(target.x - nx) / 10;
      const heightPenalty = Math.abs(ny - 610) / 40;
      const score = towardEnemy + heightPenalty;
      if (time > bestTime || (time === bestTime && score < bestScore)) {
        bestTime = time;
        bestScore = score;
        best = { mx, my, bomb: false };
      }
    }
  }
  let nearBullets = 0;
  for (const bullet of state.enemyBullets) {
    const dx = bullet.x - player.x;
    const dy = bullet.y - player.y;
    if (dx * dx + dy * dy < BOMB_DANGER_RADIUS * BOMB_DANGER_RADIUS) nearBullets += 1;
  }
  if (nearBullets >= BOMB_DANGER_BULLETS && player.bombs > 0) best.bomb = true;
  return best;
}

/** How busy a frame looks: enemies and their bullets count double, particles a little. */
function actionDensity(state) {
  return state.enemies.length * 2 + state.bullets.length + state.enemyBullets.length * 2 + state.particles.length / 8;
}

/**
 * Play forward from `setup`, remember the step with the busiest frame, then play
 * forward again to exactly that step. The simulation is deterministic, so the
 * second run lands on the same frame the first run found.
 */
function playToBusiestFrame(world, setup, maxSeconds, minSeconds, horizon) {
  let bestStep = -1;
  let bestDensity = -1;
  let stepsRun = 0;
  setup(world);
  for (let index = 0; index < maxSeconds / STEP; index += 1) {
    const events = world.step(STEP, autopilot(world.state, horizon), false);
    stepsRun = index + 1;
    // A frame where the ship dies is never the shot, however busy its explosion is.
    if (events & EVENT_OVER) break;
    if (world.state.elapsed >= minSeconds) {
      const density = actionDensity(world.state);
      if (density > bestDensity) {
        bestDensity = density;
        bestStep = index + 1;
      }
    }
  }
  // No busy frame found (the ship died too early): replay a short stretch instead.
  if (bestStep < 0) bestStep = Math.min(Math.floor(12 / STEP), stepsRun);
  setup(world);
  for (let index = 0; index < bestStep; index += 1) {
    if (world.step(STEP, autopilot(world.state, horizon), false) & EVENT_OVER) break;
  }
  return world.state.lives === 0;
}

/**
 * Set `world` to the named scene (start, play, boss or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'boss' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, { mx: 0, my: 0, bomb: false }, true);
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'boss') {
    const over = playToBusiestFrame(world, (w) => {
      w.reset();
      w.startWave(5);
    }, BOSS_SECONDS, 6, HORIZON_PLAY);
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'play') {
    const over = playToBusiestFrame(world, (w) => w.reset(), PLAY_SECONDS, 8, HORIZON_PLAY);
    return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  const horizon = HORIZON_END;
  for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
    if (world.step(STEP, autopilot(world.state, horizon), false) & EVENT_OVER) break;
  }
  const over = world.state.lives === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
