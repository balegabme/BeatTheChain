// The sounds, in D major pentatonic. render() makes each one once, off the main thread.

export const BEAT = 0.8;
const PENTA = [0, 2, 4, 7, 9]; // D E F# A B
export const step = (i) => PENTA[i % 5] + 12 * Math.floor(i / 5);
export const up = (semitones) => 2 ** (semitones / 12);
export const D = 146.83; // D3

function noise(c, seconds, fall = 0) {
  const b = c.createBuffer(2, Math.ceil(seconds * c.sampleRate), c.sampleRate);
  const k = fall ? Math.exp(-1 / (fall * c.sampleRate)) : 1;
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0, a = 1; i < d.length; i++, a *= k) d[i] = (Math.random() * 2 - 1) * a;
  }
  return b;
}
export const node = (c, kind, set, to) => {
  const n = c[`create${kind}`]();
  for (const k in set) n[k]?.setValueAtTime ? (n[k].value = set[k]) : (n[k] = set[k]);
  n.connect(to);
  return n;
};
/** Gain that jumps up fast and falls to silence `len` seconds later. */
function env(c, to, t, peak, len, attack = 0.003) {
  const g = node(c, 'Gain', { gain: 0 }, to);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(peak / 1000, t + len);
  g.gain.linearRampToValueAtTime(0, t + len + 0.01);
  return g;
}
function tone(c, to, t, f, peak, len, { type = 'sine', from = f, attack } = {}) {
  const o = node(c, 'Oscillator', { type }, env(c, to, t, peak, len, attack));
  o.frequency.setValueAtTime(from, t);
  if (from !== f) o.frequency.exponentialRampToValueAtTime(f, t + 0.12);
  o.start(t);
  o.stop(t + len + 0.02);
}
function hiss(c, to, t, peak, len, type, frequency, attack) {
  const s = node(
    c,
    'BufferSource',
    { buffer: c.noise },
    node(c, 'BiquadFilter', { type, frequency }, env(c, to, t, peak, len, attack)),
  );
  s.start(t, t % 0.5, len + 0.02);
}

const SOUNDS = {
  // Kalimba on A4
  pluck: [
    0.9,
    0.12,
    (c, out) => {
      tone(c, out, 0, 440, 0.6, 0.55);
      tone(c, out, 0, 880, 0.16, 0.28);
      tone(c, out, 0, 1735, 0.09, 0.09);
      hiss(c, out, 0, 0.12, 0.02, 'bandpass', 2400, 0.001);
    },
  ],
  // Bell on A5
  bell: [
    1.6,
    0.3,
    (c, out) => {
      tone(c, out, 0, 880, 0.45, 1);
      tone(c, out, 0, 1762, 0.14, 0.6);
      tone(c, out, 0, 2640, 0.06, 0.3);
      tone(c, out, 0, 4750, 0.03, 0.12);
    },
  ],
  // D add 9, six seconds, the high notes fade first
  chord: [
    6,
    0.4,
    (c, out) => {
      const lp = node(c, 'BiquadFilter', { type: 'lowpass', Q: 0.4 }, out);
      lp.frequency.setValueAtTime(4200, 0);
      lp.frequency.exponentialRampToValueAtTime(450, 3.5);
      [-12, 0, 7, 12, 16, 19, 26].forEach((s, i) => {
        const pan = node(c, 'StereoPanner', { pan: i < 2 ? 0 : i % 2 ? -0.6 : 0.6 }, lp);
        const dry = node(c, 'StereoPanner', { pan: i < 2 ? 0 : i % 2 ? 0.4 : -0.4 }, out);
        for (const cents of [-5, 6])
          tone(c, pan, 0, D * up(s + cents / 100), 0.05, 11, { type: 'sawtooth', attack: 0.02 });
        tone(c, dry, 0, D * up(s), i ? 0.09 : 0.2, 10);
        if (i > 1) tone(c, dry, 0.012 * i, D * up(s + 12), 0.05, 3);
      });
    },
  ],
  // 44 short notes over three octaves, rising
  shimmer: [
    3.6,
    0.5,
    (c, out) => {
      for (let i = 0; i < 44; i++) {
        const t = i * 0.045 + Math.random() * 0.012;
        const f = D * 4 * up(step(Math.floor(i / 3.4) + [0, 2, 1, 4][i % 4]));
        tone(
          c,
          node(c, 'StereoPanner', { pan: Math.sin(i * 2.4) * 0.8 }, out),
          t,
          f,
          0.12 * (1 - i / 70),
          0.35,
        );
      }
    },
  ],
  boom: [
    1.6,
    0.15,
    (c, out) => {
      tone(c, out, 0, D / 2, 0.8, 1, { from: D * 1.4 });
      tone(c, out, 0, D, 0.2, 0.6);
      hiss(c, out, 0, 0.4, 0.35, 'lowpass', 700);
    },
  ],
  // Noise that rises for one beat
  riser: [
    BEAT + 0.03,
    0,
    (c, out) => {
      const g = node(c, 'Gain', { gain: 0 }, out);
      const bp = node(c, 'BiquadFilter', { type: 'bandpass', Q: 1.2 }, g);
      g.gain.setValueAtTime(0, 0);
      g.gain.linearRampToValueAtTime(0.1, 0.2);
      g.gain.linearRampToValueAtTime(0.7, BEAT);
      g.gain.linearRampToValueAtTime(0, BEAT + 0.025);
      bp.frequency.setValueAtTime(300, 0);
      bp.frequency.exponentialRampToValueAtTime(5000, BEAT);
      node(c, 'BufferSource', { buffer: c.noise, loop: true }, bp).start(0);
    },
  ],
  // Two beats that loop: a low drum, bass in sixteenths and a quiet shaker
  pulse: [
    BEAT * 2,
    0,
    (c, out) => {
      for (const t of [0, BEAT]) tone(c, out, t, 55, 0.7, 0.24, { from: 130 });
      for (let i = 0; i < 8; i++) {
        tone(c, out, (i * BEAT) / 4, i === 6 ? D * up(2) : D * up(-5), i % 2 ? 0.16 : 0.26, 0.17, {
          type: 'triangle',
          attack: 0.006,
        });
        hiss(c, out, (i * BEAT) / 4, i % 4 === 2 ? 0.16 : 0.07, 0.05, 'highpass', 6500);
      }
    },
  ],
};

/** Fills `buffers` with every sound, by name. */
export async function render(ctx, buffers) {
  const rate = ctx.sampleRate;
  const air = noise(ctx, 1.5);
  const room = noise(ctx, 1.8, 0.32);
  for (const name in SOUNDS) {
    const [seconds, wet, make] = SOUNDS[name];
    const c = new OfflineAudioContext(2, Math.round(seconds * rate), rate);
    c.noise = air;
    const out = node(c, 'Gain', { gain: 1 }, c.destination);
    // The tail ends at zero, so no buffer can click at its end.
    if (wet) {
      out.gain.setValueAtTime(1, seconds * 0.75);
      out.gain.linearRampToValueAtTime(0, seconds - 0.001);
      const mix = node(c, 'Gain', { gain: 1 }, out);
      mix.connect(node(c, 'Convolver', { buffer: room }, node(c, 'Gain', { gain: wet }, out)));
      make(c, mix);
    } else make(c, out);
    buffers[name] = await c.startRendering();
  }
}
