// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the
// backdrop colour. Sprites are pre-rendered once to offscreen canvases (no images
// to load, no network), the starfield and nebula are painted from the world's own
// seeded stars, and every animation reads the simulation's clock, so a screenshot
// scene paints the same pixels every time.

import { FIELD, FONT, LIVES, PALETTE } from './config.js';
import { KIND_BOSS, KIND_BULWARK, KIND_MITE, KIND_SPLITTER, KIND_WEAVER } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const POWER_LABEL = { spread: 'S', rapid: 'R', shield: 'H', bomb: 'B' };
const POWER_COLOR = { spread: '#37f2ff', rapid: '#ffe14d', shield: '#7cfc9a', bomb: '#ff6b81' };

function formatNumber(value) {
  return value.toLocaleString('en-US');
}

/** An offscreen canvas with `draw` painted once, centred on (size/2, size/2). */
function makeSprite(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  draw(ctx);
  return canvas;
}

function roundRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // ---- sprites, painted once ----
  const shipSprite = makeSprite(56, (ctx) => {
    ctx.shadowColor = PALETTE.player;
    ctx.shadowBlur = 14;
    ctx.fillStyle = PALETTE.player;
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(15, 14);
    ctx.lineTo(6, 8);
    ctx.lineTo(0, 13);
    ctx.lineTo(-6, 8);
    ctx.lineTo(-15, 14);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.playerCore;
    ctx.beginPath();
    ctx.arc(0, -6, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });
  const miteSprite = makeSprite(48, (ctx) => {
    ctx.shadowColor = PALETTE.mite;
    ctx.shadowBlur = 10;
    ctx.fillStyle = PALETTE.mite;
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 15);
    ctx.lineTo(-13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffd7e6';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  });
  const weaverSprite = makeSprite(56, (ctx) => {
    ctx.shadowColor = PALETTE.weaver;
    ctx.shadowBlur = 10;
    ctx.fillStyle = PALETTE.weaver;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(18, 10);
    ctx.lineTo(7, 4);
    ctx.lineTo(0, 12);
    ctx.lineTo(-7, 4);
    ctx.lineTo(-18, 10);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(0, -2, 3.5, 0, Math.PI * 2);
    ctx.fill();
  });
  const splitterSprite = makeSprite(64, (ctx) => {
    ctx.shadowColor = PALETTE.splitter;
    ctx.shadowBlur = 12;
    ctx.fillStyle = PALETTE.splitter;
    ctx.beginPath();
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(angle) * 18;
      const py = Math.sin(angle) * 18;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#efe4ff';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
  });
  const bulwarkSprite = makeSprite(88, (ctx) => {
    ctx.shadowColor = PALETTE.bulwark;
    ctx.shadowBlur = 12;
    ctx.fillStyle = PALETTE.bulwark;
    ctx.fillRect(-24, -20, 48, 40);
    ctx.fillStyle = '#ff8a94';
    ctx.fillRect(-24, -20, 48, 8);
    ctx.fillRect(-24, 12, 48, 8);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffe3e6';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  const bossSprite = makeSprite(200, (ctx) => {
    ctx.shadowColor = PALETTE.boss;
    ctx.shadowBlur = 22;
    ctx.fillStyle = PALETTE.boss;
    ctx.beginPath();
    ctx.moveTo(0, 52);
    ctx.lineTo(78, -18);
    ctx.lineTo(52, -34);
    ctx.lineTo(28, -22);
    ctx.lineTo(0, -52);
    ctx.lineTo(-28, -22);
    ctx.lineTo(-52, -34);
    ctx.lineTo(-78, -18);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.bossCore;
    ctx.beginPath();
    ctx.arc(0, 6, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.beginPath();
    ctx.arc(-34, -8, 5, 0, Math.PI * 2);
    ctx.arc(34, -8, 5, 0, Math.PI * 2);
    ctx.fill();
  });
  const bulletSprite = makeSprite(32, (ctx) => {
    const gradient = ctx.createLinearGradient(0, -14, 0, 14);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.5, PALETTE.bullet);
    gradient.addColorStop(1, 'rgba(55, 242, 255, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.5, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  });
  const enemyBulletSprite = makeSprite(32, (ctx) => {
    ctx.shadowColor = PALETTE.enemyBullet;
    ctx.shadowBlur = 10;
    ctx.fillStyle = PALETTE.enemyBullet;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffe3f0';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // The nebula backdrop, painted once to an offscreen canvas.
  const nebula = document.createElement('canvas');
  nebula.width = FIELD.width;
  nebula.height = FIELD.height;
  {
    const nctx = nebula.getContext('2d');
    const gradient = nctx.createLinearGradient(0, 0, 0, FIELD.height);
    gradient.addColorStop(0, PALETTE.spaceTop);
    gradient.addColorStop(1, PALETTE.spaceBottom);
    nctx.fillStyle = gradient;
    nctx.fillRect(0, 0, FIELD.width, FIELD.height);
    const blobs = [
      [300, 180, 260, PALETTE.nebulaA],
      [1020, 420, 300, PALETTE.nebulaB],
      [760, 120, 200, PALETTE.nebulaC],
      [180, 560, 220, PALETTE.nebulaB],
    ];
    for (const [x, y, radius, color] of blobs) {
      const glow = nctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, color);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      nctx.globalAlpha = 0.5;
      nctx.fillStyle = glow;
      nctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    nctx.globalAlpha = 1;
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight ?? 400}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? 400} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function drawBackground(state) {
    context.drawImage(nebula, 0, 0);
    for (const star of state.stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(state.elapsed * (1 + star.layer * 0.7) + star.twinkle);
      context.globalAlpha = twinkle * (0.35 + star.layer * 0.2);
      context.fillStyle = PALETTE.star;
      context.fillRect(star.x, star.y, star.size, star.size);
    }
    context.globalAlpha = 1;
  }

  function drawShip(state) {
    const player = state.player;
    if (player.invulnerable > 0 && Math.floor(state.elapsed * 12) % 2 === 0) return;
    // Engine flame, flickering with the simulation clock.
    const flicker = 10 + Math.sin(state.elapsed * 31) * 4;
    const flame = context.createLinearGradient(0, player.y + 12, 0, player.y + 12 + flicker + 12);
    flame.addColorStop(0, '#ffe14d');
    flame.addColorStop(1, 'rgba(255, 71, 87, 0)');
    context.fillStyle = flame;
    context.beginPath();
    context.moveTo(player.x - 6, player.y + 12);
    context.lineTo(player.x + 6, player.y + 12);
    context.lineTo(player.x, player.y + 24 + flicker);
    context.closePath();
    context.fill();
    context.drawImage(shipSprite, player.x - 28, player.y - 28);
    if (player.shield) {
      context.strokeStyle = PALETTE.powerShield;
      context.globalAlpha = 0.65 + 0.35 * Math.sin(state.elapsed * 6);
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(player.x, player.y, 30, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
    }
  }

  function drawEnemies(state) {
    for (const enemy of state.enemies) {
      if (enemy.kind === KIND_MITE) {
        context.save();
        context.translate(enemy.x, enemy.y);
        context.rotate(Math.sin(enemy.t * 2 + enemy.phase) * 0.25);
        context.drawImage(miteSprite, -24, -24);
        context.restore();
      } else if (enemy.kind === KIND_WEAVER) {
        context.save();
        context.translate(enemy.x, enemy.y);
        context.rotate(Math.cos(enemy.t * 3.4 + enemy.phase) * 0.3);
        context.drawImage(weaverSprite, -28, -28);
        context.restore();
      } else if (enemy.kind === KIND_SPLITTER) {
        context.save();
        context.translate(enemy.x, enemy.y);
        context.rotate(enemy.t * 0.8);
        context.drawImage(splitterSprite, -32, -32);
        context.restore();
      } else if (enemy.kind === KIND_BULWARK) {
        context.drawImage(bulwarkSprite, enemy.x - 44, enemy.y - 44);
        // Hit points as a small bar under the hull.
        context.fillStyle = 'rgba(255, 71, 87, 0.35)';
        context.fillRect(enemy.x - 22, enemy.y + 26, 44, 5);
        context.fillStyle = PALETTE.bulwark;
        context.fillRect(enemy.x - 22, enemy.y + 26, 44 * (enemy.hp / enemy.maxHp), 5);
      } else if (enemy.kind === KIND_BOSS) {
        context.drawImage(bossSprite, enemy.x - 100, enemy.y - 100);
      }
    }
  }

  function drawField(state) {
    drawBackground(state);
    for (const power of state.powerups) {
      const bob = Math.sin(power.t * 5) * 3;
      const color = POWER_COLOR[power.kind];
      context.globalAlpha = 0.9;
      context.fillStyle = '#0d1326';
      context.beginPath();
      context.arc(power.x, power.y + bob, 17, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = color;
      context.lineWidth = 2.5;
      context.stroke();
      text(POWER_LABEL[power.kind], power.x, power.y + bob + 6, 18, color, 'center', 800);
      context.globalAlpha = 1;
    }
    for (const bullet of state.bullets) {
      context.drawImage(bulletSprite, bullet.x - 16, bullet.y - 16);
    }
    for (const bullet of state.enemyBullets) {
      context.drawImage(enemyBulletSprite, bullet.x - 16, bullet.y - 16);
    }
    drawEnemies(state);
    drawShip(state);
    for (const particle of state.particles) {
      context.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      context.fillStyle = particle.color;
      context.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
    }
    context.globalAlpha = 1;
    for (const pop of state.popups) {
      context.globalAlpha = Math.min(1, pop.life / 0.4);
      text(pop.text, pop.x, pop.y, pop.size, pop.color, 'center', 700);
    }
    context.globalAlpha = 1;
  }

  function drawHud(state, best) {
    // Score, top centre — the biggest number on the screen.
    text('SCORE', FIELD.width / 2, 26, 15, PALETTE.muted, 'center', 700);
    text(formatNumber(state.score), FIELD.width / 2, 58, 34, PALETTE.text, 'center', 800);
    if (state.multiplier > 1 || state.combo > 0) {
      text(`COMBO x${state.multiplier}  ·  ${state.combo} CHAIN`, FIELD.width / 2, 82, 16, PALETTE.gold, 'center', 700);
    }
    text(`BEST ${formatNumber(Math.max(best, state.score))}`, FIELD.width / 2, 104, 14, PALETTE.muted, 'center', 600);
    // Lives, top left corner.
    text('SHIPS', 24, 26, 15, PALETTE.muted, 'left', 700);
    for (let i = 0; i < LIVES; i += 1) {
      if (i < state.lives) {
        context.drawImage(shipSprite, 24 + i * 30, 34, 26, 26);
      } else {
        context.globalAlpha = 0.25;
        context.drawImage(shipSprite, 24 + i * 30, 34, 26, 26);
        context.globalAlpha = 1;
      }
    }
    // Bombs under the ships.
    text('BOMBS', 24, 82, 15, PALETTE.muted, 'left', 700);
    for (let i = 0; i < state.player.bombs; i += 1) {
      context.fillStyle = PALETTE.powerBomb;
      context.beginPath();
      context.arc(34 + i * 24, 96, 7, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#ffe3e6';
      context.beginPath();
      context.arc(34 + i * 24, 96, 3, 0, Math.PI * 2);
      context.fill();
    }
    // Active power-up timers.
    let timerY = 122;
    if (state.elapsed < state.player.spreadUntil) {
      text(`SPREAD ${Math.ceil(state.player.spreadUntil - state.elapsed)}s`, 24, timerY, 14, PALETTE.powerSpread, 'left', 700);
      timerY += 20;
    }
    if (state.elapsed < state.player.rapidUntil) {
      text(`RAPID ${Math.ceil(state.player.rapidUntil - state.elapsed)}s`, 24, timerY, 14, PALETTE.powerRapid, 'left', 700);
      timerY += 20;
    }
    if (state.player.shield) {
      text('SHIELD', 24, timerY, 14, PALETTE.powerShield, 'left', 700);
    }
    // Wave, top right corner.
    text(`WAVE ${Math.max(1, state.wave)}`, FIELD.width - 24, 58, 34, PALETTE.text, 'right', 800);
    text(`HOSTILES ${state.enemies.length}`, FIELD.width - 24, 82, 16, PALETTE.muted, 'right', 700);
    // Boss health bar, centred under the score.
    if (state.boss !== null) {
      const width = 440;
      const x = (FIELD.width - width) / 2;
      const y = 140;
      text('VOID LEVIATHAN', FIELD.width / 2, y - 8, 15, PALETTE.boss, 'center', 800);
      context.fillStyle = 'rgba(255, 46, 99, 0.3)';
      context.fillRect(x, y, width, 12);
      context.fillStyle = PALETTE.boss;
      context.fillRect(x, y, width * Math.max(0, state.boss.hp / state.boss.maxHp), 12);
      context.strokeStyle = PALETTE.bossCore;
      context.lineWidth = 1.5;
      context.strokeRect(x, y, width, 12);
    }
    // Wave banner, fading in and out on the simulation clock.
    if (state.waveState === 'banner') {
      const inAlpha = Math.min(1, (2.2 - state.waveTimer) / 0.35);
      const outAlpha = Math.min(1, state.waveTimer / 0.5);
      context.globalAlpha = Math.max(0, Math.min(inAlpha, outAlpha));
      context.shadowColor = PALETTE.player;
      context.shadowBlur = 24;
      text(state.banner, FIELD.width / 2, 330, 64, PALETTE.text, 'center', 800);
      context.shadowBlur = 0;
      if (state.wave % 5 === 0) {
        text('VOID LEVIATHAN APPROACHES', FIELD.width / 2, 372, 22, PALETTE.boss, 'center', 700);
      }
      context.globalAlpha = 1;
    }
    text('SPACE bomb · P pause · M mute', 24, FIELD.height - 16, 14, PALETTE.muted, 'left', 600);
  }

  function drawPanel(title, lines, prompt, accent, highlight) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(4, 6, 15, 0.72)';
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    context.fillStyle = PALETTE.panel;
    roundRectPath(context, x, y, PANEL.width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    context.shadowColor = accent ?? PALETTE.player;
    context.shadowBlur = 26;
    text(title, FIELD.width / 2, y + 82, 52, PALETTE.text, 'center', 800);
    context.shadowBlur = 0;
    for (let index = 0; index < lines.length; index += 1) {
      if (index === highlight) {
        text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 30, PALETTE.gold, 'center', 800);
      } else {
        text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center', 600);
      }
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center', 700);
  }

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    // Screen shake, driven by the simulation clock so a shot stays reproducible.
    const shake = state.shake * 9;
    const sx = Math.sin(state.elapsed * 91) * shake;
    const sy = Math.cos(state.elapsed * 113) * shake;
    context.setTransform(view.scale, 0, 0, view.scale, view.x + sx * view.scale, view.y + sy * view.scale);
    drawField(state);
    if (screen === SCREEN_TITLE) {
      drawPanel(
        'NOVA DRIFT',
        [
          'A neon arcade shooter. Dodge the swarm, blast everything,',
          'grab power-ups — and bomb your way out when cornered.',
          'Move: arrows / WASD or mouse  ·  SPACE: bomb',
          `BEST ${formatNumber(best)}`,
        ],
        'PRESS SPACE OR CLICK TO LAUNCH',
        PALETTE.player,
      );
      return;
    }
    drawHud(state, best);
    if (screen === SCREEN_PAUSED) {
      drawPanel('PAUSED', ['The swarm will wait for you.'], 'PRESS P TO RESUME', PALETTE.muted);
    } else if (screen === SCREEN_OVER) {
      drawPanel(
        'GAME OVER',
        [
          `FINAL SCORE  ${formatNumber(state.score)}`,
          `BEST  ${formatNumber(Math.max(best, state.score))}`,
          `WAVE ${Math.max(1, state.wave)}  ·  ${state.kills} KILLS`,
          '',
        ],
        'PRESS SPACE OR CLICK TO FLY AGAIN',
        PALETTE.boss,
        0,
      );
    }
    if (state.flash > 0) {
      context.fillStyle = `rgba(255, 255, 255, ${state.flash * 0.45})`;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
