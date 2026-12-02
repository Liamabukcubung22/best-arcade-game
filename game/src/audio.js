// Synthesised sound effects, no audio files: every sound is an oscillator or a
// burst of filtered noise built with WebAudio. The context is created lazily on
// the first user gesture, so a headless screenshot run never touches audio.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context !== null) return context;
    try {
      const Ctor = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctor) return null;
      context = new Ctor();
      master = context.createGain();
      master.gain.value = 0.22;
      master.connect(context.destination);
    } catch {
      context = null;
    }
    return context;
  }

  /** Resume (and create) the context from a user gesture. */
  function unlock() {
    const ctx = ensure();
    if (ctx !== null && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function tone({ type = 'square', from = 440, to = null, seconds = 0.08, volume = 0.5, delay = 0 }) {
    if (muted) return;
    const ctx = ensure();
    if (ctx === null || master === null) return;
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, start);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), start + seconds);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + seconds + 0.02);
  }

  function noise({ seconds = 0.25, volume = 0.5, frequency = 1200, delay = 0 }) {
    if (muted) return;
    const ctx = ensure();
    if (ctx === null || master === null) return;
    const start = ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    source.start(start);
  }

  return {
    unlock,
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    shoot() {
      tone({ type: 'square', from: 880, to: 320, seconds: 0.06, volume: 0.16 });
    },
    enemyDown() {
      noise({ seconds: 0.18, volume: 0.4, frequency: 1800 });
      tone({ type: 'triangle', from: 320, to: 60, seconds: 0.16, volume: 0.35 });
    },
    hit() {
      noise({ seconds: 0.35, volume: 0.55, frequency: 900 });
      tone({ type: 'sawtooth', from: 180, to: 40, seconds: 0.35, volume: 0.5 });
    },
    shieldPop() {
      tone({ type: 'sine', from: 1200, to: 300, seconds: 0.18, volume: 0.4 });
    },
    power() {
      tone({ type: 'sine', from: 523, seconds: 0.09, volume: 0.4 });
      tone({ type: 'sine', from: 659, seconds: 0.09, volume: 0.4, delay: 0.08 });
      tone({ type: 'sine', from: 784, seconds: 0.14, volume: 0.4, delay: 0.16 });
    },
    bomb() {
      noise({ seconds: 0.6, volume: 0.6, frequency: 700 });
      tone({ type: 'sine', from: 120, to: 28, seconds: 0.55, volume: 0.6 });
    },
    waveClear() {
      tone({ type: 'triangle', from: 523, seconds: 0.12, volume: 0.4 });
      tone({ type: 'triangle', from: 784, seconds: 0.18, volume: 0.4, delay: 0.1 });
    },
    bossAlarm() {
      tone({ type: 'sawtooth', from: 220, to: 220, seconds: 0.16, volume: 0.35 });
      tone({ type: 'sawtooth', from: 220, to: 220, seconds: 0.16, volume: 0.35, delay: 0.22 });
    },
    gameOver() {
      tone({ type: 'triangle', from: 392, seconds: 0.2, volume: 0.4 });
      tone({ type: 'triangle', from: 311, seconds: 0.2, volume: 0.4, delay: 0.18 });
      tone({ type: 'triangle', from: 233, seconds: 0.4, volume: 0.4, delay: 0.36 });
    },
  };
}
