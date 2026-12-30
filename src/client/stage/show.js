// The picture. Time runs from right to left, every mark is a transaction, and loose marks become bricks when a block is sealed.
// Red marks are the player's: `sent` and `confirmed` are real events. The dark marks replay traffic from the main network.
import { clamp, fit, layBricks, spanOf } from './layout.js';
import { median } from '../../chains/util.js';
import { brickHeight, createPainter, sidesOf } from './paint.js';
import { SLOW, addBrick, closeWall, fitWall, layAgain, openWall } from './wall.js';

const TYPED = 7; // payments a second in a packed run
const WHOLE = 99; // width of a single transaction: it fills its row
const HALF = 2; // width of one of several that go out together
const DEMO_GAP = 0.16;
const FADE_IN = 0.35;
const ZOOM_OUT = 1.1;
const OVER_WALL = 0.2; // share of the lane's height above a wall, where the player's payments wait
const PRUNE_FROM = 200; // marks
const STEP = 1 / 20; // seconds the picture moves at most at once
const LONGEST_PAUSE = 60; // seconds it catches up on
const MIN_WIDTH = 240; // a window can be almost 0 px wide for a moment, and no brick fits in that

const easeInOut = (v) => {
  const x = clamp(v, 0, 1);
  return x * x * (3 - 2 * x);
};

export function createShow(canvas, still) {
  const painter = createPainter(canvas);
  if (!painter) return null;
  let W = 1;
  let T = 0; // seconds since the picture started
  let scene = 'wait';
  let hidden = false;
  let post = () => {};

  // What the chain does
  let packs = false;
  let interval = 1;
  let each = 1; // transactions the player sends at once
  let beat = 1; // time between the example blocks
  let feed = null; // recent traffic of the main network
  let feedAt = 0;
  let owed = 0; // part of the next traffic mark

  // What is on screen
  let marks = [];
  let blocks = [];
  let opened = 0; // when the open block began
  let wall = null; // the open block of a slow chain
  let nextDemo = 0;
  let fade = 0;
  let ran = false;
  let from = 0; // start of the run

  // Where it is on screen
  let lane = null;
  let goal = null; // the lane moves to this place
  let size = null;
  let cam = null;

  const rightEdge = () => W - Math.max(24, W * 0.1);
  function view() {
    const L = cam.left ?? 0;
    const R = cam.right ?? rightEdge();
    const v = (R - L) / cam.span; // pixels a second
    return { L, R, v, x: (t) => R - (cam.end - t) * v };
  }
  const brickWidth = () => size.w * Math.min(1, view().v / (rightEdge() / size.span));
  function stack(b) {
    if (b.from === undefined) Object.assign(b, layBricks(b.marks, size));
    else layAgain(b, b.marks, size);
  }

  function refit() {
    if (!goal) return;
    const rate = (feed?.rate ?? 0) + (packs ? TYPED : each / interval);
    const work = feed?.work ?? 1;
    const span = spanOf(interval, rightEdge(), rate * interval * work);
    const slow = interval >= SLOW;
    const room = { rate, interval, work, width: rightEdge(), height: goal.h, span };
    size = { span, slow, ...(slow ? fitWall(room) : fit(room)) };
    if (cam && !cam.frozen) cam.want = span;
    blocks.forEach(stack);
    if (!slow) wall = null;
    else if (wall)
      layAgain(
        wall,
        marks.filter((m) => m.block === wall),
        size,
      );
  }

  const ownWidth = () => (packs ? 1 : each > 1 ? HALF : WHOLE);
  function add({ mine = false, at = T, w, y = 0.02 + Math.random() * 0.96 }) {
    if (mine && size?.slow) y *= OVER_WALL;
    const [kind, wide] = mine || !feed ? [0, 1] : feed.marks[feedAt++ % feed.marks.length];
    marks.push({ t: at, y, kind, w: w ?? wide, mine, seed: Math.random() * 7, block: null });
  }

  /** Closes the open block. In a race it takes only `count` of the player's marks, the ones sent first. */
  function seal(at, extra, count = Infinity) {
    let room = scene === 'race' ? count : Infinity;
    const list = marks
      .filter((m) => !m.block && (!m.mine || ((scene !== 'race' || m.sent) && room-- > 0)))
      .sort((a, b) => b.mine - a.mine);
    const mine = list.filter((m) => m.mine);
    let b = { at, marks: list };
    if (size.slow) {
      for (const m of list) if (!m.mine) land(m);
      b = wall ?? openWall(opened);
      wall = null;
    } else stack(b);
    for (const m of list) m.block = b;
    if (size.slow) {
      b.marks = marks.filter((m) => m.block === b);
      closeWall(b, at, b.marks, size);
    }
    for (const m of mine) m.landed = T;
    blocks.push(Object.assign(b, { sentAt: null, mine: mine.length, ...extra }));
    opened = at;
    for (const m of marks) if (!m.block) m.missed = { at, x: Math.random() * interval * 0.22 };
  }

  /** Puts a mark on the wall of the open block. */
  function land(m) {
    wall ??= openWall(opened);
    addBrick(wall, m, size);
    m.block = wall;
    m.landed = T;
  }

  /** Traffic and the usual rhythm, up to now. Real confirmations take over once a run has begun. */
  function live(dt) {
    if (feed) {
      owed += feed.rate * dt;
      while (owed >= 1) {
        owed--;
        add({ at: T - Math.random() * dt });
      }
    }
    if (size.slow) for (const m of marks) if (!m.block && !m.mine && T - m.t >= size.lag) land(m);
    const home = scene === 'home';
    if (home && (packs ? T >= nextDemo : nextDemo <= opened)) {
      for (let i = 0; i < each; i++) add({ mine: true, w: ownWidth() });
      nextDemo = T + (packs ? DEMO_GAP : 1e-6);
    }
    if (!ran && T - opened >= beat) seal(opened + beat, { sentAt: home ? opened : null });
  }

  /** The red marks of the start page are an example. Before a run the sealed ones turn into traffic. */
  function dropExamples() {
    marks = marks.filter((m) => !m.mine || m.block);
    for (const m of marks) m.mine = false;
    for (const b of blocks) Object.assign(b, { mine: 0, sentAt: null });
  }

  function clear() {
    marks = [];
    blocks = [];
    wall = null;
  }

  /** Splits the time from the open block to the start of the run into equal blocks, so the last one ends right there. */
  function countDown(seconds) {
    const left = T - opened + seconds;
    beat = left / Math.max(1, Math.round(left / interval));
  }

  /** Starts over with a picture that is already full, as if it had been running for a while. */
  function restart() {
    clear();
    refit();
    const span = size?.span ?? 10;
    beat = interval;
    owed = 0;
    ran = false;
    fade = 0;
    nextDemo = opened = T;
    cam = { end: T, span, want: span, frozen: false };
    if (still) return;
    const end = T;
    const step = Math.min(1 / 30, interval / 3);
    T -= span * 1.15;
    opened = nextDemo = T;
    while (T < end) {
      T += step;
      live(step);
    }
    T = end;
  }

  /** Stops time and zooms out from the first payment to the last block. */
  function freeze() {
    const last = blocks.findLast((b) => b.real);
    if (!last || cam.frozen) return;
    const { R } = view();
    const first = blocks.find((b) => b.real);
    const length = last.at - Math.min(from, first.from ?? from);
    wall = null;
    marks = marks.filter((m) => m.block && m.block.at !== null);
    cam = {
      ...cam,
      frozen: true,
      at: T,
      was: { end: cam.end, span: cam.span, right: R },
      left: 0,
      right: R,
      goal: { end: last.at, span: Math.max(0.5, length + Math.max(0.15, length * 0.03)) },
    };
  }
  function zoomOut() {
    const { was, goal: to } = cam;
    const e = still ? 1 : easeInOut((T - cam.at) / ZOOM_OUT);
    cam.end = was.end + (to.end - was.end) * e;
    cam.span = was.span + (to.span - was.span) * e;
    cam.left = goal.edge * e;
    cam.right = was.right + (W - goal.edge - was.right) * e;
    const settled = Math.abs(goal.h - lane.h) < 0.5 && Math.abs(goal.y - lane.y) < 0.5;
    if (e === 1 && settled && !cam.told) {
      cam.told = true;
      tell();
    }
  }
  /** Tells the page where the finished blocks are, so that each can be a link. */
  function tell() {
    const place = (b) => ({
      ...sidesOf({ size, view: view(), w: brickWidth() }, b),
      h: b.rows * brickHeight({ size, lane }, b),
    });
    post({ type: 'blocks', blocks: blocks.filter((b) => b.real).map(place) });
  }

  /** Forgets what has left the screen. The blocks of the run stay for the result. */
  function prune() {
    if (cam.frozen || marks.length <= PRUNE_FROM) return;
    const { x } = view();
    blocks = blocks.filter((b) => x(b.at) > -200 || (ran && b.at >= from));
    const kept = new Set(blocks);
    marks = marks.filter((m) => !m.block || m.block === wall || kept.has(m.block));
  }

  /** Lives through a pause in short steps, for example after the player looked at another tab. Returns the time left for one frame. */
  function catchUp(seconds) {
    let left = Math.min(seconds, LONGEST_PAUSE);
    if (!goal || !size || hidden) return left;
    for (; left > STEP; left -= STEP) {
      T += STEP;
      if (cam.frozen) continue;
      live(STEP);
      cam.end = T;
      prune();
    }
    return left;
  }

  function frame(seconds) {
    if (!goal || !size || hidden) return painter.clear();
    const dt = catchUp(seconds);
    T += dt;
    fade = Math.min(1, fade + dt / FADE_IN);
    const k = still ? 1 : 1 - Math.exp(-dt * 9);
    lane.y += (goal.y - lane.y) * k;
    lane.h += (goal.h - lane.h) * k;
    if (cam.frozen) zoomOut();
    else {
      live(dt);
      cam.end = still ? Math.floor(T * 2) / 2 : T;
      cam.span += (cam.want - cam.span) * k;
    }
    painter.draw({
      T,
      scene,
      still,
      interval,
      ran,
      from,
      packs,
      opened,
      marks,
      blocks,
      fade,
      lane,
      size,
      cam,
      view: view(),
      brick: brickWidth(),
      edge: goal.edge,
      per: feed?.per ?? 1,
    });
    prune();
  }

  /** What to do with each message from stage.js. */
  const on = {
    size({ width, height, dpr }) {
      W = Math.max(MIN_WIDTH, width);
      painter.resize(width, height, dpr);
      refit();
      if (cam?.frozen) {
        cam.told = false;
        cam.was.right = rightEdge();
      }
    },
    still(m) {
      still = m.still;
    },
    hide(m) {
      hidden = m.hide;
    },
    lane(m) {
      const first = !goal;
      goal = m;
      if (first) lane = { ...m };
      if (first) return restart();
      refit();
      if (cam.frozen) cam.told = false;
    },
    traffic({ data }) {
      const work = data && data.marks.reduce((n, [, wide]) => n + wide, 0) / data.marks.length;
      feed = data && { ...data, work };
      feedAt = 0;
      if (scene !== 'race' && !cam?.frozen && goal) restart();
      else refit();
    },
    scene(m) {
      scene = m.name;
      packs = m.packs ?? packs;
      each = m.each ?? each;
      if (m.interval) beat = interval = clamp(m.interval / 1000, 0.05, 30);
      if (scene === 'result') return freeze();
      // Slow and fast chains keep their blocks in different forms, so blocks of the other kind have to go.
      const otherKind = size && size.slow !== interval >= SLOW;
      if (cam && (m.reset || cam.frozen || otherKind)) restart();
      else refit();
      if (scene === 'race' || scene === 'wait') dropExamples();
      if (m.startsIn && size?.slow) countDown(m.startsIn / 1000);
    },
    begin() {
      if (size?.slow && T - opened > beat / 2) seal(T); // the last example block ends as the clock starts
      ran = true;
      from = T;
    },
    hit: () => add({ mine: true }),
    sent({ count }) {
      if (!packs) for (let i = 1; i <= count; i++) add({ mine: true, w: ownWidth(), y: i / (count + 1) });
      for (const m of marks.filter((m) => m.mine && !m.block && !m.sent).slice(0, count)) m.sent = true;
    },
    confirmed({ count, ms }) {
      const times = marks.filter((m) => m.sent && !m.block).map((m) => m.t);
      seal(T, { sentAt: median(times) ?? T, real: true, ms }, count);
    },
  };

  return {
    frame,
    catchUp,
    message: (m) => on[m.type]?.(m),
    onPost(f) {
      post = f;
    },
  };
}
