// NOVA DRIFT — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const PLAYER = {
  radius: 16,
  speed: 540,
  fireInterval: 0.14,
  rapidInterval: 0.07,
  bulletSpeed: 760,
  invulnerable: 2.0,
  shieldInvulnerable: 1.0,
  minY: 110,
  maxY: 694,
};

export const LIVES = 3;
export const START_BOMBS = 1;
export const MAX_BOMBS = 3;

/** Combo: each kill inside the window adds one; the multiplier grows every 8 combo. */
export const COMBO = { window: 2.5, perMultiplier: 8, maxMultiplier: 8 };

/** Wave clear bonus, times the wave number. */
export const WAVE_BONUS = 100;

/** How long a wave banner shows, and the breather before the next wave spawns. */
export const WAVE = { banner: 2.2, breather: 1.4, max: 99 };

/** Enemy kinds: cost in the wave budget, hit points, points, radius and speed. */
export const ENEMY = {
  mite: { cost: 1, hp: 1, points: 50, radius: 14, speed: 150 },
  weaver: { cost: 2, hp: 1, points: 80, radius: 15, speed: 230 },
  splitter: { cost: 3, hp: 2, points: 120, radius: 18, speed: 130 },
  bulwark: { cost: 4, hp: 5, points: 200, radius: 26, speed: 70 },
  boss: { cost: 0, hp: 90, points: 2000, radius: 64, speed: 55 },
};

/** Seconds between spawns at wave 1, shrinking per wave to this floor. */
export const SPAWN = { interval: 0.65, perWave: 0.035, min: 0.22 };

/** Enemy bullets: speed, radius, and how often weavers and the boss shoot. */
export const EBULLET = { speed: 235, radius: 6, weaverInterval: 2.6, bossRadial: 1.7, bossAimed: 2.9 };

export const POWERUP = {
  fallSpeed: 130,
  magnetRadius: 130,
  duration: 12,
  kinds: ['spread', 'rapid', 'shield', 'bomb'],
};

/** Points for a bullet grazing the ship without hitting it. */
export const GRAZE_POINTS = 10;
export const GRAZE_RADIUS = 34;

export const PALETTE = {
  backdrop: '#04060f',
  spaceTop: '#070b1d',
  spaceBottom: '#0a0618',
  nebulaA: '#1b2a6b',
  nebulaB: '#4b1b5e',
  nebulaC: '#0e4a5e',
  star: '#dfe9ff',
  player: '#37f2ff',
  playerCore: '#eafcff',
  bullet: '#8ff7ff',
  enemyBullet: '#ff4d9d',
  mite: '#ff5d8f',
  weaver: '#ff9f43',
  splitter: '#b678ff',
  bulwark: '#ff4757',
  boss: '#ff2e63',
  bossCore: '#ffd166',
  powerSpread: '#37f2ff',
  powerRapid: '#ffe14d',
  powerShield: '#7cfc9a',
  powerBomb: '#ff6b81',
  text: '#eef4ff',
  muted: '#8b93b8',
  gold: '#ffd166',
  panel: '#0d1326',
  panelEdge: '#2a3a6b',
  danger: '#ff4757',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'nova-drift.best';
