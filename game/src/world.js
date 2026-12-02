// NOVA DRIFT — the game's rules and state, with no drawing and no browser in it:
// the player's ship, waves of enemies (mites, weavers, splitters, bulwarks and a
// boss every fifth wave), bullets, power-ups, combo scoring, bombs and particles.
// step() advances one fixed step and returns what happened as bit flags, so the
// caller can react without the world knowing about screens or sound. Nothing here
// uses Math.random or the clock: the same seed and the same controls always give
// the same game, which is what makes the screenshot scenes repeatable.

import {
  COMBO, EBULLET, ENEMY, FIELD, GRAZE_POINTS, GRAZE_RADIUS, LIVES, MAX_BOMBS,
  PLAYER, POWERUP, SPAWN, START_BOMBS, WAVE, WAVE_BONUS,
} from './config.js';
import { createRandom } from './random.js';

export const KIND_MITE = 'mite';
export const KIND_WEAVER = 'weaver';
export const KIND_SPLITTER = 'splitter';
export const KIND_BULWARK = 'bulwark';
export const KIND_BOSS = 'boss';

export const EVENT_HIT = 1;
export const EVENT_KILL = 2;
export const EVENT_OVER = 4;
export const EVENT_WAVE = 8;
export const EVENT_POWER = 16;
export const EVENT_BOMB = 32;
export const EVENT_BOSS = 64;
export const EVENT_BOSSDOWN = 128;
export const EVENT_SHIELD = 256;

const STAR_COUNT = 90;

/** Circle overlap, the one collision test the game needs. */
function overlaps(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const r = a.r + b.r;
  return dx * dx + dy * dy < r * r;
}

function burst(state, x, y, color, count, speed) {
  for (let i = 0; i < count; i += 1) {
    if (state.particles.length >= 420) return;
    const angle = state.random() * Math.PI * 2;
    const power = speed * (0.3 + state.random() * 0.7);
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * power,
      vy: Math.sin(angle) * power,
      life: 0.45 + state.random() * 0.5,
      maxLife: 0.95,
      size: 2 + state.random() * 3.5,
      color,
    });
  }
}

function popup(state, x, y, text, color, size) {
  if (state.popups.length >= 24) state.popups.shift();
  state.popups.push({ x, y, text, color, size: size ?? 18, life: 0.9 });
}

function addScore(state, base) {
  const gained = base * state.multiplier;
  state.score += gained;
  return gained;
}

export function createWorld(random) {
  const state = {
    random,
    player: {
      x: FIELD.width / 2, y: 620, r: PLAYER.radius,
      invulnerable: 0, shield: false, spreadUntil: -1, rapidUntil: -1,
      fireTimer: 0, bombs: START_BOMBS,
    },
    bullets: [],
    enemyBullets: [],
    enemies: [],
    powerups: [],
    particles: [],
    popups: [],
    stars: [],
    score: 0,
    lives: LIVES,
    wave: 0,
    waveState: 'banner',
    waveTimer: WAVE.banner,
    banner: 'WAVE 1',
    spawnQueue: [],
    spawnTimer: 0,
    bossTrickle: 0,
    combo: 0,
    comboTimer: 0,
    multiplier: 1,
    kills: 0,
    elapsed: 0,
    shake: 0,
    flash: 0,
    boss: null,
  };

  // The starfield is fixed for the life of the world (its own seed), so a reset
  // never rearranges the sky and a screenshot stays reproducible.
  const starRandom = createRandom(20261201);
  for (let i = 0; i < STAR_COUNT; i += 1) {
    state.stars.push({
      x: starRandom() * FIELD.width,
      y: starRandom() * FIELD.height,
      layer: 1 + Math.floor(starRandom() * 3),
      size: 1 + starRandom() * 1.8,
      twinkle: starRandom() * Math.PI * 2,
    });
  }

  function spawnEnemy(kind, x, y) {
    const def = ENEMY[kind];
    const enemy = {
      kind,
      x: x ?? 40 + random() * (FIELD.width - 80),
      y: y ?? -def.radius - 10,
      vx: 0,
      vy: def.speed,
      r: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      t: 0,
      phase: random() * Math.PI * 2,
      score: def.points,
      shootTimer: 1.5 + random() * 1.5,
    };
    state.enemies.push(enemy);
    return enemy;
  }

  function spawnBoss() {
    const boss = spawnEnemy(KIND_BOSS, FIELD.width / 2, -90);
    boss.hp = ENEMY.boss.hp + (state.wave - 5) * 12;
    boss.maxHp = boss.hp;
    state.boss = boss;
    return boss;
  }

  /** The wave's roster: a budget of points spent on the kinds this wave unlocks. */
  function buildWave(n) {
    const queue = [];
    if (n % 5 === 0) {
      queue.push(KIND_BOSS);
      return queue;
    }
    let budget = 10 + 5 * n;
    const unlocked = [KIND_MITE];
    if (n >= 2) unlocked.push(KIND_WEAVER);
    if (n >= 3) unlocked.push(KIND_SPLITTER, KIND_BULWARK);
    while (budget > 0) {
      const kind = unlocked[Math.floor(random() * unlocked.length)];
      const cost = ENEMY[kind].cost;
      if (cost > budget && queue.length > 0) break;
      queue.push(kind);
      budget -= cost;
    }
    return queue;
  }

  function startWave(n) {
    state.wave = n;
    state.spawnQueue = buildWave(n);
    state.spawnTimer = 0.6;
    state.waveState = 'banner';
    state.waveTimer = WAVE.banner;
    state.bossTrickle = 0;
    if (n % 5 === 0) {
      state.banner = 'WARNING';
    } else {
      state.banner = `WAVE ${n}`;
    }
  }

  function spawnInterval() {
    return Math.max(SPAWN.min, SPAWN.interval - SPAWN.perWave * (state.wave - 1));
  }

  function dropPowerup(x, y) {
    const kind = POWERUP.kinds[Math.floor(random() * POWERUP.kinds.length)];
    state.powerups.push({ kind, x, y, vy: POWERUP.fallSpeed, t: 0 });
  }

  function killEnemy(index, award) {
    const enemy = state.enemies[index];
    const color = enemy.kind === KIND_BOSS ? '#ff2e63' : '#ffd166';
    burst(state, enemy.x, enemy.y, color, enemy.kind === KIND_BOSS ? 90 : 22, enemy.kind === KIND_BOSS ? 420 : 260);
    if (award) {
      const gained = addScore(state, enemy.score);
      popup(state, enemy.x, enemy.y - 10, `+${gained}`, '#ffd166', 20);
      state.combo += 1;
      state.comboTimer = COMBO.window;
      state.multiplier = Math.min(COMBO.maxMultiplier, 1 + Math.floor(state.combo / COMBO.perMultiplier));
      state.kills += 1;
    }
    if (enemy.kind === KIND_SPLITTER) {
      spawnEnemy(KIND_MITE, enemy.x - 24, enemy.y);
      spawnEnemy(KIND_MITE, enemy.x + 24, enemy.y);
    } else if (enemy.kind === KIND_BULWARK && random() < 0.5) {
      dropPowerup(enemy.x, enemy.y);
    }
    if (enemy.kind === KIND_BOSS) {
      state.boss = null;
      dropPowerup(enemy.x - 40, enemy.y);
      dropPowerup(enemy.x + 40, enemy.y);
    }
    state.enemies.splice(index, 1);
    return enemy.kind === KIND_BOSS;
  }

  function reset() {
    state.player.x = FIELD.width / 2;
    state.player.y = 620;
    state.player.invulnerable = 0;
    state.player.shield = false;
    state.player.spreadUntil = -1;
    state.player.rapidUntil = -1;
    state.player.fireTimer = 0;
    state.player.bombs = START_BOMBS;
    state.bullets.length = 0;
    state.enemyBullets.length = 0;
    state.enemies.length = 0;
    state.powerups.length = 0;
    state.particles.length = 0;
    state.popups.length = 0;
    state.score = 0;
    state.lives = LIVES;
    state.combo = 0;
    state.comboTimer = 0;
    state.multiplier = 1;
    state.kills = 0;
    state.elapsed = 0;
    state.shake = 0;
    state.flash = 0;
    state.boss = null;
    startWave(1);
  }

  function fireAimedBullet(from, target) {
    const dx = target.x - from.x;
    const dy = target.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    state.enemyBullets.push({
      x: from.x, y: from.y,
      vx: (dx / length) * EBULLET.speed,
      vy: (dy / length) * EBULLET.speed,
      r: EBULLET.radius, grazed: false,
    });
  }

  function fireRadial(from, count) {
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + state.elapsed * 0.35;
      state.enemyBullets.push({
        x: from.x, y: from.y,
        vx: Math.cos(angle) * EBULLET.speed * 0.8,
        vy: Math.sin(angle) * EBULLET.speed * 0.8,
        r: EBULLET.radius, grazed: false,
      });
    }
  }

  /**
   * One fixed step. `control` is { mx, my, bomb } with each move -1, 0 or 1.
   * With `harmless` set (the title screen's backdrop) things drift but nothing
   * touches the player and nothing scores.
   */
  function step(dt, control, harmless) {
    let events = 0;
    state.elapsed += dt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 3);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.2);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        state.multiplier = 1;
      }
    }

    const player = state.player;
    if (player.invulnerable > 0) player.invulnerable = Math.max(0, player.invulnerable - dt);

    // Steering: full 2D movement, clamped to the field.
    if (!harmless) {
      player.x = Math.min(FIELD.width - player.r, Math.max(player.r, player.x + control.mx * PLAYER.speed * dt));
      player.y = Math.min(PLAYER.maxY, Math.max(PLAYER.minY, player.y + control.my * PLAYER.speed * dt));
    } else {
      player.x += (FIELD.width / 2 - player.x) * dt;
      player.y = 620 + Math.sin(state.elapsed * 1.4) * 6;
    }

    // Wave flow: banner, then spawn the queue, then wait for the field to clear.
    if (!harmless) {
      if (state.waveState === 'banner') {
        state.waveTimer -= dt;
        if (state.waveTimer <= 0) state.waveState = 'spawning';
      } else if (state.waveState === 'spawning') {
        if (state.spawnQueue.length > 0) {
          state.spawnTimer -= dt;
          if (state.spawnTimer <= 0) {
            const kind = state.spawnQueue.shift();
            if (kind === KIND_BOSS) {
              spawnBoss();
              events |= EVENT_BOSS;
            } else {
              spawnEnemy(kind);
            }
            state.spawnTimer += spawnInterval();
          }
        } else if (state.enemies.length === 0) {
          const bonus = WAVE_BONUS * state.wave;
          state.score += bonus;
          popup(state, FIELD.width / 2, 300, `WAVE ${state.wave} CLEAR  +${bonus}`, '#7cfc9a', 30);
          events |= EVENT_WAVE;
          startWave(state.wave + 1);
        }
        // During a boss wave, mites trickle in while the boss lives.
        if (state.boss !== null) {
          state.bossTrickle -= dt;
          if (state.bossTrickle <= 0) {
            state.bossTrickle = 2.5;
            const mites = state.enemies.filter((e) => e.kind === KIND_MITE).length;
            if (mites < 4) spawnEnemy(KIND_MITE);
          }
        }
      }
    } else if (state.spawnQueue.length === 0 && state.enemies.length < 5 && random() < dt * 0.5) {
      spawnEnemy(KIND_MITE);
    }

    // The guns fire on their own while playing: hold nothing, just dodge and bomb.
    if (!harmless) {
      player.fireTimer -= dt;
      if (player.fireTimer <= 0) {
        const spread = state.elapsed < player.spreadUntil;
        const rapid = state.elapsed < player.rapidUntil;
        player.fireTimer = rapid ? PLAYER.rapidInterval : PLAYER.fireInterval;
        const angles = spread ? [-0.16, 0, 0.16] : [0];
        for (const angle of angles) {
          state.bullets.push({
            x: player.x, y: player.y - 20,
            vx: Math.sin(angle) * PLAYER.bulletSpeed,
            vy: -Math.cos(angle) * PLAYER.bulletSpeed,
            r: 5,
          });
        }
      }
    }

    // A bomb hurts every enemy, clears every enemy bullet, and flashes the sky.
    if (!harmless && control.bomb && player.bombs > 0) {
      player.bombs -= 1;
      state.enemyBullets.length = 0;
      state.flash = 1;
      state.shake = 1;
      events |= EVENT_BOMB;
      for (let i = state.enemies.length - 1; i >= 0; i -= 1) {
        state.enemies[i].hp -= 5;
        if (state.enemies[i].hp <= 0) {
          const wasBoss = killEnemy(i, true);
          events |= EVENT_KILL;
          if (wasBoss) events |= EVENT_BOSSDOWN;
        }
      }
    }

    // Enemies move, weave, and shoot.
    for (let i = state.enemies.length - 1; i >= 0; i -= 1) {
      const enemy = state.enemies[i];
      enemy.t += dt;
      if (enemy.kind === KIND_MITE) {
        enemy.x += Math.sin(enemy.t * 2 + enemy.phase) * 46 * dt;
        enemy.y += enemy.vy * dt;
      } else if (enemy.kind === KIND_WEAVER) {
        enemy.x += Math.sin(enemy.t * 3.4 + enemy.phase) * 170 * dt;
        enemy.y += enemy.vy * 0.8 * dt;
      } else if (enemy.kind === KIND_SPLITTER) {
        enemy.x += Math.sin(enemy.t * 1.6 + enemy.phase) * 60 * dt;
        enemy.y += enemy.vy * dt;
      } else if (enemy.kind === KIND_BULWARK) {
        enemy.x += Math.sign(player.x - enemy.x) * 22 * dt;
        enemy.y += enemy.vy * dt;
      } else if (enemy.kind === KIND_BOSS) {
        if (enemy.y < 185) {
          enemy.y += 60 * dt;
        } else {
          enemy.x += Math.sin(enemy.t * 0.7) * 150 * dt;
          enemy.y = 185 + Math.sin(enemy.t * 1.1) * 20;
        }
        if (!harmless) {
          enemy.shootTimer -= dt;
          if (enemy.shootTimer <= 0) {
            enemy.shootTimer = EBULLET.bossRadial;
            fireRadial(enemy, 10);
          }
          if (enemy.t % EBULLET.bossAimed < dt) {
            fireAimedBullet(enemy, player);
            fireAimedBullet(enemy, { x: player.x + 46, y: player.y - 20 });
          }
        }
      }
      enemy.x = Math.min(FIELD.width - enemy.r, Math.max(enemy.r, enemy.x));
      if (enemy.kind === KIND_WEAVER && state.wave >= 3 && !harmless && enemy.y > 0 && enemy.y < 420) {
        enemy.shootTimer -= dt;
        if (enemy.shootTimer <= 0) {
          enemy.shootTimer = EBULLET.weaverInterval * (0.8 + random() * 0.4);
          fireAimedBullet(enemy, player);
        }
      }
      if (enemy.y > FIELD.height + 70) {
        state.enemies.splice(i, 1);
        if (enemy.kind === KIND_BOSS) state.boss = null;
      }
    }

    // Player bullets fly and hit.
    for (let i = state.bullets.length - 1; i >= 0; i -= 1) {
      const bullet = state.bullets[i];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      if (bullet.y < -20 || bullet.x < -20 || bullet.x > FIELD.width + 20) {
        state.bullets.splice(i, 1);
        continue;
      }
      let spent = false;
      for (let j = state.enemies.length - 1; j >= 0; j -= 1) {
        const enemy = state.enemies[j];
        if (!overlaps(bullet, enemy)) continue;
        enemy.hp -= 1;
        burst(state, bullet.x, bullet.y, '#8ff7ff', 3, 120);
        spent = true;
        if (enemy.hp <= 0) {
          const wasBoss = killEnemy(j, !harmless);
          events |= EVENT_KILL;
          if (wasBoss) events |= EVENT_BOSSDOWN;
        }
        break;
      }
      if (spent) state.bullets.splice(i, 1);
    }

    // Enemy bullets fly; a near miss pays a graze bonus for the risk.
    for (let i = state.enemyBullets.length - 1; i >= 0; i -= 1) {
      const bullet = state.enemyBullets[i];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      if (bullet.y < -30 || bullet.y > FIELD.height + 30 || bullet.x < -30 || bullet.x > FIELD.width + 30) {
        state.enemyBullets.splice(i, 1);
        continue;
      }
      if (harmless) continue;
      const dx = bullet.x - player.x;
      const dy = bullet.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (!bullet.grazed && distance < GRAZE_RADIUS && distance >= player.r + bullet.r) {
        bullet.grazed = true;
        state.score += GRAZE_POINTS;
        popup(state, player.x + 24, player.y - 24, `GRAZE +${GRAZE_POINTS}`, '#8ff7ff', 14);
      }
      if (distance < player.r + bullet.r) {
        state.enemyBullets.splice(i, 1);
        if (player.invulnerable > 0) continue;
        if (player.shield) {
          player.shield = false;
          player.invulnerable = PLAYER.shieldInvulnerable;
          burst(state, player.x, player.y, '#7cfc9a', 18, 220);
          events |= EVENT_SHIELD;
        } else {
          state.lives -= 1;
          state.combo = 0;
          state.multiplier = 1;
          player.invulnerable = PLAYER.invulnerable;
          state.shake = 1;
          burst(state, player.x, player.y, '#ff4757', 40, 340);
          events |= EVENT_HIT;
          if (state.lives <= 0) events |= EVENT_OVER;
        }
      }
    }

    // Enemies that reach the ship. One that touches the ship while it blinks
    // pops harmlessly; otherwise it costs a shield, or a ship.
    if (!harmless) {
      for (let i = state.enemies.length - 1; i >= 0; i -= 1) {
        const enemy = state.enemies[i];
        if (!overlaps(player, enemy)) continue;
        if (player.invulnerable > 0) {
          killEnemy(i, false);
          continue;
        }
        if (player.shield) {
          player.shield = false;
          player.invulnerable = PLAYER.shieldInvulnerable;
          burst(state, player.x, player.y, '#7cfc9a', 18, 220);
          events |= EVENT_SHIELD;
          killEnemy(i, false);
        } else {
          state.lives -= 1;
          state.combo = 0;
          state.multiplier = 1;
          player.invulnerable = PLAYER.invulnerable;
          state.shake = 1;
          burst(state, player.x, player.y, '#ff4757', 40, 340);
          events |= EVENT_HIT;
          killEnemy(i, false);
          if (state.lives <= 0) {
            events |= EVENT_OVER;
            break;
          }
        }
      }
    }

    // Power-ups drift down, magnetise toward the ship when close, and apply on catch.
    for (let i = state.powerups.length - 1; i >= 0; i -= 1) {
      const power = state.powerups[i];
      power.t += dt;
      const dx = player.x - power.x;
      const dy = player.y - power.y;
      const distance = Math.hypot(dx, dy);
      if (!harmless && distance < POWERUP.magnetRadius) {
        power.x += (dx / (distance || 1)) * 260 * dt;
        power.y += (dy / (distance || 1)) * 260 * dt;
      } else {
        power.y += power.vy * dt;
      }
      if (power.y > FIELD.height + 30) {
        state.powerups.splice(i, 1);
        continue;
      }
      if (harmless || distance > player.r + 18) continue;
      state.powerups.splice(i, 1);
      if (power.kind === 'spread') {
        player.spreadUntil = state.elapsed + POWERUP.duration;
        popup(state, player.x, player.y - 30, 'SPREAD SHOT!', '#37f2ff', 20);
      } else if (power.kind === 'rapid') {
        player.rapidUntil = state.elapsed + POWERUP.duration;
        popup(state, player.x, player.y - 30, 'RAPID FIRE!', '#ffe14d', 20);
      } else if (power.kind === 'shield') {
        player.shield = true;
        popup(state, player.x, player.y - 30, 'SHIELD UP!', '#7cfc9a', 20);
      } else if (power.kind === 'bomb') {
        player.bombs = Math.min(MAX_BOMBS, player.bombs + 1);
        popup(state, player.x, player.y - 30, 'BOMB +1', '#ff6b81', 20);
      }
      events |= EVENT_POWER;
    }

    // Particles and popups age out.
    for (let i = state.particles.length - 1; i >= 0; i -= 1) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 2.4 * dt;
      p.vy *= 1 - 2.4 * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i -= 1) {
      const p = state.popups[i];
      p.y -= 42 * dt;
      p.life -= dt;
      if (p.life <= 0) state.popups.splice(i, 1);
    }

    return events;
  }

  reset();
  return { state, reset, step, startWave, spawnBoss };
}
