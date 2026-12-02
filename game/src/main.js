// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and game over. The guns fire on their own; the player steers, dodges and bombs.
//
// ?seed=N fixes the enemy pattern. ?shot=start|play|boss|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, FIELD, LIVES, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import { createWorld, EVENT_BOMB, EVENT_BOSS, EVENT_BOSSDOWN, EVENT_HIT, EVENT_KILL, EVENT_OVER, EVENT_POWER, EVENT_SHIELD, EVENT_WAVE } from './world.js';
import { ACTION_BOMB, ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** Kill sounds closer together than this are skipped, so a big wave is not a buzz. */
const KILL_SOUND_GAP_MS = 70;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
    return {
      x: (clientX - rect.left - (rect.width - FIELD.width * scale) / 2) / scale,
      y: (clientY - rect.top - (rect.height - FIELD.height * scale) / 2) / scale,
    };
  });
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastKillSound = 0;
  // A bomb press is latched until a simulated step consumes it: on a fast
  // display a frame can pass with no step due, and the press must not be lost.
  let bombLatched = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce(`Playing. ${LIVES} lives. Wave 1.`);
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    audio.gameOver();
    announce(`Game over. Final score ${world.state.score}. Best ${best}.`);
  }

  function playEvents(events) {
    if (events & EVENT_KILL) {
      const now = performance.now();
      if (now - lastKillSound > KILL_SOUND_GAP_MS) {
        lastKillSound = now;
        audio.enemyDown();
      }
    }
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_SHIELD) audio.shieldPop();
    if (events & EVENT_POWER) audio.power();
    if (events & EVENT_BOMB) audio.bomb();
    if (events & EVENT_WAVE) audio.waveClear();
    if (events & EVENT_BOSS) audio.bossAlarm();
    if (events & EVENT_BOSSDOWN) audio.waveClear();
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_HIT) {
      announce(world.state.lives === 1 ? 'Hit. 1 ship left.' : `Hit. ${world.state.lives} ships left.`);
    }
  }

  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    // On the title and game-over screens Space (bomb) counts as confirm too:
    // the prompt says to press Space to launch.
    if ((actions & (ACTION_CONFIRM | ACTION_BOMB)) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return false;
    }
    if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PAUSE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      }
      return Boolean(actions & ACTION_BOMB);
    }
    if (screen === SCREEN_PAUSED && (actions & (ACTION_PAUSE | ACTION_CONFIRM))) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return false;
  }

  /** Steering for this frame: held keys win, otherwise the ship eases toward the pointer. */
  function steering() {
    const keys = input.keys();
    if (keys.mx !== 0 || keys.my !== 0) return { mx: keys.mx, my: keys.my };
    const mouse = input.mouse;
    if (!mouse.active) return { mx: 0, my: 0 };
    const player = world.state.player;
    const dx = mouse.x - player.x;
    const dy = mouse.y - player.y;
    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return { mx: 0, my: 0 };
    return {
      mx: Math.max(-1, Math.min(1, dx / 60)),
      my: Math.max(-1, Math.min(1, dy / 60)),
    };
  }

  function step(bomb) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, bomb: false }, true);
      return;
    }
    const move = steering();
    const events = world.step(STEP, { mx: move.mx, my: move.my, bomb }, false);
    playEvents(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    const bombPressed = handleActions(actions);
    if (bombPressed && screen === SCREEN_PLAY) bombLatched = true;
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        const fireBomb = bombLatched;
        bombLatched = false;
        step(fireBomb);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
      bombLatched = false;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the swarm fire unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A handle for playtests: the live state and screen, nothing more.
  window.__game = {
    get state() {
      return world.state;
    },
    get screen() {
      return screen;
    },
    get best() {
      return best;
    },
    start: startGame,
  };

  announce('Nova Drift. Press Space or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
