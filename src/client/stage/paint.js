// Draws one frame of the picture from the state that show.js keeps.
import { median } from '../../chains/util.js';
import { clamp } from './layout.js';
import { wait } from '../lib/words.js';

const INK = '#111';
const GREY = '#8a8a8a';
const RED = '#dc2015';
const PAPER = '#fff';
const TICK = '#c9c9c9';
const LABEL = '#6a6a6a';
const FONT = 'Archivo,Arial,sans-serif';
const PALE = 0.34; // a transaction that waits in the open block
const COUNTS_FROM = 700; // narrower pictures have no room for the numbers over the blocks

const easeOut = (x) => 1 - (1 - clamp(x, 0, 1)) ** 4;
/** A crowded block gets thinner bricks, so it stays inside the picture. */
export const brickHeight = (s, block) => Math.min(s.size.h, s.lane.h / block.rows);

/** Where a block starts and how wide it is. On a slow chain it covers the time that it was open. */
export function sidesOf({ size, view, w }, b) {
  if (size.slow) return { x: view.x(b.from), w: b.wide * b.unit * view.v };
  return { x: view.x(b.at) - b.wide * w, w: b.wide * w };
}

export function createPainter(canvas) {
  const g = canvas.getContext('2d', { alpha: false });
  if (!g) return null;
  let W = 1;
  let H = 1;
  let ratio = 1;

  const text = (words, x, y, font, color, align = 'left') => {
    g.font = `${font} ${FONT}`;
    g.fillStyle = color;
    g.textAlign = align;
    g.fillText(words, x, y);
  };

  /** One tick a second, or ten where a second is wide. The seconds of a run are numbered. */
  function ruler({ cam, view, base, ran, from }) {
    const { v, x: X } = view;
    const step = v > 260 ? 0.1 : v > 90 ? 0.5 : v > 24 ? 1 : 5;
    const zero = ran ? from : 0;
    for (let i = Math.ceil((cam.end - cam.span - zero) / step); i <= (cam.end - zero) / step; i++) {
      const x = X(zero + i * step);
      if (cam.frozen && x < cam.left - 1) continue;
      const second = Math.round(i * step);
      const whole = Math.abs(i * step - second) < 1e-6;
      g.fillStyle = TICK;
      g.fillRect(Math.round(x), base + 34, 1, whole ? 9 : 5);
      if (ran && whole && i >= 0 && (v > 34 || second % 5 === 0))
        text(`${second} s`, x, base + 58, '500 12px', LABEL, 'center');
    }
  }

  /** The line under everything, thicker from the first block to the last. A finished run has one thick line. */
  function ground({ cam, view, base, blocks }) {
    g.fillStyle = INK;
    if (cam.frozen) return g.fillRect(0, base, W, 3);
    g.fillRect(0, base + 1, W, 1);
    if (blocks.length < 2) return;
    const left = Math.max(0, view.x(blocks[0].at));
    g.fillRect(left, base, Math.max(0, view.x(blocks.at(-1).at) - left), 3);
  }

  /** Where a loose mark floats. One that missed a block queues up behind it. */
  function looseBox(m, s) {
    const { T, view, still, lane, top, w, thin } = s;
    let x = view.x(m.t);
    let y = top + m.y * (lane.h - 8);
    if (!still) y += Math.sin(T * 0.9 + m.seed) * 2.5;
    if (m.missed) {
      const to = Math.min(view.x(m.missed.at + m.missed.x) + 8, view.R - 20);
      if (to > x) x += (to - x) * (still ? 1 : easeOut((T - m.missed.at) / 0.5));
    }
    const width = m.w > 4 ? clamp(w * 2, 14, 22) : Math.min(w, 20) * (m.w * 0.55 + 0.35);
    return { x, y, w: width, h: m.mine ? thin * 1.5 : thin };
  }

  /** The payments of one transaction pull together once it is sent. */
  function pullTogether(box, m, s) {
    const { T, view, lane, top, w, gap, size } = s;
    const e = easeOut((T - m.sent.at) / 0.5);
    const at = view.x(m.sent.at);
    const x = m.w > 4 ? at + 5 : at - 8 - (m.sent.wide - m.sx) * (w + 2);
    const y = top + lane.h * (size.slow ? 0.12 : 0.5) + (m.sy - m.sent.tall / 2) * (size.h + 2);
    box.x += (x - box.x) * e;
    box.y += (y - box.y) * e;
    if (m.w <= 4) box.w += (w - box.w) * e;
    box.h += (size.h - gap - box.h) * e;
  }

  /** Moves a mark to its place in the block. Returns false when the block is out of view. */
  function dropIntoBlock(box, m, s) {
    const { T, view, still, w, gap, base, quick, tail } = s;
    const b = m.block;
    const right = view.x(b.at);
    const x = right - (b.wide - m.bx) * w;
    if (x > W || right < -4 || s.before(b)) return false;
    const h = brickHeight(s, b);
    const y = base - (m.by + 1) * h;
    const late = b.rows > 1 ? (m.by / b.rows) * tail : 0;
    const p = (T - b.at - late) / quick;
    const e = easeOut(p);
    const trail = p < 1 && p > 0 && !still ? Math.min(36, Math.abs(x - box.x) * (1 - p) ** 3 * 0.2) : 0;
    box.x += (x - box.x) * e;
    box.y += (y - box.y) * e;
    box.w += (m.bw * w - gap - box.w) * e + trail;
    box.h += (h - Math.min(gap, h * 0.25) - box.h) * e;
    return true;
  }

  /** Moves a mark to its place on the wall of a slow chain. Returns how solid it looks, or 0 when it is out of view. */
  function fallOnWall(box, m, s) {
    const { T, view, still, base, size, cam } = s;
    const b = m.block;
    // Closing moves the last bricks a little, and stretches or squeezes the wall to its time.
    const settled = b.at === null ? 0 : still ? 1 : easeOut((T - b.at) / 0.4);
    const mix = (key) => (m.was ? m.was[key] + (m[key] - m.was[key]) * settled : m[key]);
    const unit = b.at === null ? size.unit : size.unit + (b.unit - size.unit) * settled;
    const x = view.x(b.from + mix('bx') * unit);
    const w = mix('bw') * unit * view.v;
    if (x > W || x + w < -4 || (cam.frozen && s.before(b))) return 0;
    const row = brickHeight(s, b);
    const h = mix('bh') * row;
    const along = m.bx / Math.max(1, b.wide);
    const p = still ? 1 : clamp((T - m.landed - (m.mine ? along * 0.25 : 0)) / 0.45, 0, 1);
    box.x += (x - box.x) * easeOut(p);
    box.y += (base - mix('by') * row - h - box.y) * p * p;
    box.w += (w - s.gap - box.w) * p;
    box.h += (h - Math.min(s.gap, h * 0.25) - box.h) * p;
    if (m.mine) return 1;
    // The closing block turns solid from left to right.
    const closed = b.at === null ? 0 : still ? 1 : clamp((T - b.at - along * 0.4) / 0.15, 0, 1);
    return PALE + (1 - PALE) * closed;
  }

  function marks(s) {
    for (const m of s.marks) {
      if (!m.block && s.view.x(m.t) < -160) continue;
      const box = looseBox(m, s);
      if (m.sent && !s.still) pullTogether(box, m, s);
      let strength = m.block || m.mine ? 1 : 0.72;
      if (m.block && s.size.slow) {
        strength = fallOnWall(box, m, s);
        if (!strength) continue;
      } else if (m.block && !dropIntoBlock(box, m, s)) continue;
      g.globalAlpha = clamp((s.T - m.t) / 0.12, 0, 1) * strength * s.fade;
      g.fillStyle = m.mine ? RED : m.kind ? INK : GREY;
      g.fillRect(box.x, box.y, box.w, box.h);
    }
    g.globalAlpha = s.fade;
  }

  /** A red line below the ground, to the scale of the ruler, with its length in words. */
  function bracket(left, right, base, label) {
    const width = right - left;
    g.fillStyle = RED;
    g.fillRect(left, base + 16, Math.max(2, width), 2.5);
    if (width > 5) {
      g.fillRect(left, base + 11, 1.5, 12);
      g.fillRect(right - 1.5, base + 11, 1.5, 12);
    }
    if (!label) return;
    g.font = `700 15px ${FONT}`;
    const room = g.measureText(label).width + 14;
    if (width <= room + 16) return;
    g.fillStyle = PAPER;
    g.fillRect((left + right - room) / 2, base + 8, room, 18);
    text(label, (left + right) / 2, base + 22, '700 15px', RED, 'center');
  }

  /** How many transactions a block holds. The words stay over their own block while other marks fly past it. */
  function counts(b, x, width, y, s) {
    const yours = b.mine ? `${b.mine} yours` : '';
    const rest = s.cam.frozen ? 0 : (b.marks.length - b.mine) * s.per;
    const others = rest ? `${rest} ${b.mine ? 'others' : 'transactions'}` : '';
    g.font = `700 14px ${FONT}`;
    const first = yours ? g.measureText(yours).width + 10 : 0;
    g.font = `500 14px ${FONT}`;
    const both = first + g.measureText(others).width;
    const showOthers = others && both <= width;
    const total = showOthers ? both : first;
    if (total > Math.max(width, s.interval * s.view.v - 12)) return;
    const left = x - width + total > W - s.edge ? x - total : x - width;
    if (yours) text(yours, left, y, '700 14px', RED);
    if (showOthers) text(others, left + first, y, '500 14px', LABEL);
  }

  function block(b, s) {
    const { T, view, base, gap, quick, fade, still, cam } = s;
    const x = view.x(b.at);
    if (x < -200) return;
    const { x: left, w: width } = sidesOf(s, b);
    const right = left + width;
    const roof = base - b.rows * brickHeight(s, b);
    const age = T - b.at;
    if (x > 0 && !s.before(b)) {
      g.globalAlpha = fade * clamp((age - quick) / 0.25, 0, 1);
      g.fillStyle = INK;
      if (width > 9) g.fillRect(left, roof - 4, width - gap, 2);
      if (W > COUNTS_FROM && right > width) counts(b, right, width, roof - 10, s);
      g.globalAlpha = fade;
    }
    if (b.sentAt !== null && b.mine) {
      if (s.size.slow) bracket(left, right - gap, base, b.ms && lengthOf(b.at - b.from, s));
      else bracket(view.x(b.sentAt), x, base, b.ms && wait(b.ms));
    }
    const flash = 1 - age / Math.min(0.5, s.interval * 0.8);
    if (flash > 0 && !still && !cam.frozen) {
      g.globalAlpha = flash * fade;
      g.fillStyle = b.real ? RED : INK;
      g.fillRect(x, s.top - 10, 2, s.lane.h + 10);
      g.globalAlpha = fade;
    }
  }

  /** On a slow chain the line runs along the whole block. For packed payments that is longer than their usual wait. */
  const lengthOf = (seconds, { packs }) => (packs ? 'Block ' : '') + wait(seconds * 1000);

  /** The wait of the payments that are on their way, up to this moment. */
  function openWait(s) {
    const { scene, ran, marks: all, interval, view, cam, base } = s;
    if (scene !== 'race' || !ran || interval <= 0.6) return;
    const loose = all.filter((m) => m.mine && !m.block);
    if (!loose.length) return;
    if (s.size.slow) return bracket(view.x(s.opened), view.x(cam.end), base, lengthOf(cam.end - s.opened, s));
    const sent = loose.filter((m) => m.sent);
    const since = median((sent.length ? sent : loose).map((m) => m.t));
    bracket(view.x(since), view.x(cam.end), base, wait((cam.end - since) * 1000));
  }

  function now({ view: { R }, top, base }) {
    g.fillStyle = INK;
    g.fillRect(R, top - 14, 1.5, base - top + 14);
    g.beginPath();
    g.moveTo(R - 5, top - 20);
    g.lineTo(R + 6.5, top - 20);
    g.lineTo(R + 0.75, top - 12);
    g.fill();
  }

  return {
    resize(width, height, dpr) {
      W = width;
      H = height;
      ratio = dpr;
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
    },
    clear() {
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.globalAlpha = 1;
      g.fillStyle = PAPER;
      g.fillRect(0, 0, W, H);
    },
    draw(state) {
      const { lane, interval, still, size, brick: w, cam, from } = state;
      const s = {
        ...state,
        w,
        top: lane.y,
        base: lane.y + lane.h,
        gap: w > 7 ? 1 : w > 3 ? 0.6 : 0.3,
        thin: clamp(size.h * 0.42, 2, 5),
        quick: still ? 0.001 : clamp(interval * 0.85, 0.09, 0.62), // seconds a mark takes into its block
        tail: Math.min(0.22, interval * 0.25), // the top row starts this much later
        before: (b) => cam.frozen && b.at <= from, // sealed before the run began
      };
      this.clear();
      g.globalAlpha = s.fade;
      g.textBaseline = 'alphabetic';
      ruler(s);
      ground(s);
      marks(s);
      for (const b of s.blocks) block(b, s);
      if (!cam.frozen) {
        openWait(s);
        now(s);
      }
      g.globalAlpha = 1;
    },
  };
}
