// Plays the sounds, 75 beats a minute (the countdown is the beat). An event starts one to five rendered buffers.
import { BEAT, D, node, render, step, up } from './render.js';
import { read, write } from '../lib/store.js';

const KEY = 'btc-sound';
const LEVEL = 0.65;
const WALK = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 3, 4, 2, 3, 1];
const CHIME = [0, 3, 1, 4, 2, 5, 3, 1];

let ctx, master, music, pans, bed, timer;
const buffers = {};
let voices = new Map(); // name -> playing voices, oldest first
let racing = false;
let over = false;
let waiting = 0;
let sentAt = 0;
let lastAt = -9;
let bigAt = -9;
let chimes = 0;
let chords = 0;

const live = () => sound.on && ctx?.state === 'running' && !document.hidden;

/** Starts a buffer. Above `cap` voices of one name the oldest fades out. */
function play(name, gain, { semis = 0, at = ctx.currentTime, to = music, cap = 1 } = {}) {
  if (!buffers[name]) return;
  const g = node(ctx, 'Gain', { gain }, to);
  const src = node(ctx, 'BufferSource', { buffer: buffers[name] }, g);
  const v = { src, g };
  src.playbackRate.value = up(semis);
  const list = voices.get(name) ?? voices.set(name, []).get(name);
  list.push(v);
  if (list.length > cap) fade(list.shift(), 0.12);
  src.onended = () => {
    g.disconnect();
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
  };
  src.start(at);
  return v;
}
function fade(v, seconds, at = ctx.currentTime) {
  v.g.gain.setTargetAtTime(0, at, seconds / 5);
  v.src.stop(at + seconds);
}

function startBed() {
  if (bed || !buffers.pulse) return;
  const duck = node(ctx, 'Gain', { gain: 1 }, music);
  const pad = node(ctx, 'Gain', { gain: 0 }, duck);
  const filter = node(ctx, 'BiquadFilter', { type: 'lowpass', frequency: 300, Q: 1 }, pad);
  // A sus 4, which resolves to the D of the result.
  const oscs = [
    [-5, -4],
    [-5, 5],
    [2, 3],
    [12, -3],
  ].map(([s, detune]) => {
    const o = node(ctx, 'Oscillator', { type: 'sawtooth', frequency: D * up(s), detune }, filter);
    o.start();
    return o;
  });
  const beat = node(ctx, 'Gain', { gain: 0 }, duck);
  bed = { duck, pad, filter, beat, srcs: oscs };
  oscs[0].onended = () => duck.disconnect();
  tension();
}
function startBeat() {
  if (!bed || bed.srcs.length > 4) return;
  const loop = node(ctx, 'BufferSource', { buffer: buffers.pulse, loop: true }, bed.beat);
  loop.start();
  bed.srcs.push(loop);
}
function stopBed(seconds) {
  if (!bed) return;
  const t = ctx.currentTime;
  bed.pad.gain.setTargetAtTime(0, t, seconds / 5);
  bed.beat.gain.setTargetAtTime(0, t, seconds / 5);
  for (const s of bed.srcs) s.stop(t + seconds);
  bed = null;
}
/** The bed opens up as more hits wait. */
function tension(speed = 0.25) {
  if (!bed || over) return;
  const x = Math.min(1, waiting / 70);
  const t = ctx.currentTime;
  bed.pad.gain.setTargetAtTime(0.02 + 0.035 * x, t, speed);
  bed.filter.frequency.setTargetAtTime(280 * 2 ** (3 * x), t, speed);
  bed.beat.gain.setTargetAtTime(0.1 + 0.12 * x, t, speed);
}

function build() {
  const C = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!C) return;
  const c = new C({ latencyHint: 'interactive' });
  master = node(c, 'Gain', { gain: LEVEL }, c.destination);
  // Last stop: straight up to 0.6, then bends so it can never pass 0.95. It adds no delay.
  const curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = (i - 1024) / 512;
    const a = Math.abs(x);
    return a < 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35));
  });
  const clip = node(c, 'WaveShaper', { curve }, master);
  const half = node(c, 'Gain', { gain: 0.5 }, clip); // the curve covers -2 to 2
  // Hits skip this limiter, because it looks ahead 6 ms.
  music = node(
    c,
    'DynamicsCompressor',
    { threshold: -8, knee: 4, ratio: 16, attack: 0.002, release: 0.18 },
    half,
  );
  pans = [-0.35, 0.35, 0, -0.15, 0.15].map((pan) => node(c, 'StereoPanner', { pan }, half));
  ctx = c;
  document.addEventListener('visibilitychange', () => (document.hidden ? rest() : wake()));
  render(ctx, buffers).catch(() => {});
}
/** Fade, drop every node, stop the audio clock. */
function rest() {
  if (!ctx) return;
  master.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const list of voices.values())
      for (const v of list) {
        v.src.onended = null;
        v.src.stop();
        v.g.disconnect();
      }
    voices = new Map();
    if (bed) {
      for (const s of bed.srcs) s.stop();
      bed.duck.disconnect();
      bed = null;
    }
    ctx.suspend().catch(() => {});
  }, 60);
}
function wake() {
  if (!ctx || !sound.on || document.hidden) return;
  clearTimeout(timer);
  ctx
    .resume()
    .then(() => {
      master.gain.setTargetAtTime(LEVEL, ctx.currentTime, 0.02);
      if (racing && !over && live()) {
        startBed();
        startBeat();
      }
    })
    .catch(() => {});
}

export const sound = {
  on: read(KEY) !== 'off',
  toggle() {
    this.on = !this.on;
    write(KEY, this.on ? 'on' : 'off');
    if (this.on) this.unlock();
    else rest();
    return this.on;
  },
  /** Call it from a click. */
  unlock() {
    // Opening the audio device can block the page for seconds. So never during a race, and only after the next screen is painted.
    if (!this.on) return;
    if (ctx) return wake();
    setTimeout(() => {
      if (ctx || !this.on || (racing && !over)) return;
      try {
        build();
        wake();
      } catch {
        /* no audio here, the run works without it */
      }
    }, 120);
  },
  countdown() {
    racing = true;
    over = false;
    waiting = sentAt = chimes = chords = 0;
    lastAt = bigAt = -9;
    if (!live()) return;
    play('boom', 0.24);
    play('bell', 0.22, { semis: 2, cap: 4 });
    play('riser', 0.25);
    startBed();
  },
  go() {
    if (!live()) return;
    play('boom', 0.3);
    play('chord', 0.12);
    play('bell', 0.28, { semis: 5, cap: 4 });
    startBed();
    startBeat();
  },
  hit(n) {
    waiting++;
    if (!live()) return;
    // The walk moves on every 16 hits and climbs while hits are waiting.
    const i =
      WALK[(n - 1) % 16] + ((n >> 4) % 3) + Math.min(4, waiting >> 4) + (Math.random() < 0.12 ? 1 : 0);
    const s = step(i) - 7;
    play('pluck', (n % 4 === 1 ? 0.3 : 0.22) * (0.88 + Math.random() * 0.24) * up(-s / 2.5), {
      semis: s,
      to: pans[n % 5],
      cap: 10,
    });
    tension();
  },
  sent(count) {
    if (!live()) return;
    sentAt ||= ctx.currentTime;
    if (count > 1 && ctx.currentTime - lastAt > 0.8)
      play('riser', 0.05 + 0.05 * Math.min(1, count / 60), { semis: 12 });
  },
  confirmed(count) {
    waiting = 0;
    if (!live()) {
      sentAt = 0;
      return;
    }
    const t = ctx.currentTime;
    const wait = sentAt ? t - sentAt : 0;
    const gap = Math.min(1, (t - lastAt) / 1.5);
    // 0 is a lone quick transaction, 1 a full ledger. A long wait counts too, quick repeats stay small.
    const size =
      gap *
      Math.min(
        1,
        Math.max(Math.log(Math.max(1, count)) / Math.log(150), 0.75 * Math.min(1, (wait - 0.5) / 6)),
      );
    sentAt = 0;
    lastAt = t;
    play('bell', 0.11 + 0.3 * Math.max(0, size), { semis: step(CHIME[chimes++ % 8]) - 7, cap: 3 });
    if (size > 0.1) {
      bigAt = t;
      play('chord', 0.12 + 0.88 * size ** 1.5, { semis: !over && chords++ % 2 ? 5 : 0 }); // D, G, D, G, and D to end
      const s = play('shimmer', 0.1 + 0.65 * size);
      if (s) fade(s, 1.2, t + 0.2 + 1.8 * size); // more hits, longer sound
      if (size > 0.4) play('boom', 0.8 * size ** 2);
    }
    if (!bed) return;
    const g = bed.duck.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - 0.85 * Math.min(1, 0.15 + size), t, 0.015);
    g.setTargetAtTime(1, t + 0.1 + 0.9 * Math.max(0, size), 0.35);
    tension(0.05);
  },
  time() {
    over = true;
    if (!live()) return;
    play('bell', 0.3, { semis: -12, cap: 4 });
    if (!bed) return;
    // Quieter until the result. Without one, the bed fades out after 15 s.
    const t = ctx.currentTime;
    bed.beat.gain.setTargetAtTime(0.06, t, 0.2);
    bed.filter.frequency.setTargetAtTime(500, t, 0.4);
    bed.pad.gain.setTargetAtTime(0.03, t, 0.3);
    bed.pad.gain.setTargetAtTime(0, t + 15, 3);
    bed.beat.gain.setTargetAtTime(0, t + 15, 3);
    for (const s of bed.srcs) s.stop(t + 32);
  },
  /** For a run that ended without a result. */
  stop() {
    racing = false;
    if (live()) stopBed(0.3);
  },
  result(hits, landed) {
    racing = false;
    if (!live()) return;
    stopBed(1.2);
    // G, then D, 1.8 s after the last big chord.
    const t = Math.max(ctx.currentTime + 0.2, bigAt + 1.8);
    play('chord', 0.3, { semis: 5, at: t, cap: 3 });
    play('chord', 0.36, { at: t + BEAT * 2, cap: 3 });
    [12, 9, 7].forEach((s, i) =>
      play('bell', 0.22, { semis: s - 7, at: t + BEAT * (i ? i + 1 : 0), cap: 6 }),
    );
    if (landed >= hits && hits) play('shimmer', 0.14, { at: t + BEAT * 2, cap: 2 }); // every hit counted
  },
};
