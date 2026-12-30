// The picture as a whole, drawn on a canvas that only takes notes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createShow } from '../../src/client/stage/show.js';

const RED = '#dc2015';
const FRAME = 1 / 60;

/** Keeps the colored rectangles of the last frame. */
function notingCanvas() {
  const drawn = [];
  const pen = {
    fillStyle: '',
    setTransform: () => (drawn.length = 0),
    fillRect: (x, y, w, h) => drawn.push({ color: pen.fillStyle, x, y, w, h }),
    measureText: (words) => ({ width: words.length * 7 }),
    beginPath() {},
    moveTo() {},
    lineTo() {},
    fill() {},
    fillText() {},
  };
  return { drawn, getContext: () => pen };
}

function start({ interval, packs = false, each = 1 }) {
  const canvas = notingCanvas();
  const show = createShow(canvas, false);
  const tell = (type, more) => show.message({ type, ...more });
  const play = (seconds) => {
    for (let t = 0; t < seconds; t += FRAME) show.frame(FRAME);
  };
  tell('size', { width: 1200, height: 800, dpr: 1 });
  tell('lane', { y: 300, h: 260, edge: 40 });
  tell('scene', { name: 'home', interval, packs, each, reset: true });
  play(0.5);
  return { tell, play, show, drawn: canvas.drawn };
}
const traffic = (rate) => ({
  rate,
  per: 1,
  marks: [
    [0, 1],
    [1, 2],
    [0, 1],
    [1, 3],
  ],
});

test('changing the chain keeps the picture going, whatever the speeds', () => {
  const speeds = [80, 5000, 400, 12_000, 1000, 3000, 200];
  const { tell, play, drawn } = start({ interval: 5000, packs: true });
  for (const from of speeds)
    for (const to of speeds)
      for (const interval of [from, to]) {
        tell('scene', { name: 'home', interval, packs: interval === 5000, each: 1, reset: true });
        play(0.1); // the traffic of the new chain takes a moment to load
        tell('traffic', { data: traffic(interval < 1000 ? 90 : 30) });
        play(0.1);
        assert.ok(
          drawn.some((r) => r.color === RED),
          `${from} to ${interval} ms`,
        );
      }
});

test('a run at another speed than the start page does not stop the picture', () => {
  const { tell, play, drawn } = start({ interval: 400 });
  tell('traffic', { data: traffic(60) });
  tell('scene', { name: 'race', interval: 12_000, packs: false, startsIn: 800 });
  play(0.8);
  tell('begin');
  tell('sent', { count: 1 });
  play(0.3);
  assert.ok(drawn.some((r) => r.color === RED));
});

test('a window without width does not stop the picture', () => {
  const { tell, play, drawn } = start({ interval: 400 });
  tell('traffic', { data: traffic(60) });
  tell('size', { width: 1, height: 800, dpr: 1 });
  play(1);
  tell('size', { width: 1200, height: 800, dpr: 1 });
  play(1);
  assert.ok(drawn.some((r) => r.color === RED));
});

test('sent payments stay loose until the block closes', () => {
  const { tell, play, drawn } = start({ interval: 5000, packs: true });
  tell('traffic', { data: traffic(60) });
  tell('scene', { name: 'race', interval: 5000, packs: true, startsIn: 800 });
  play(0.8);
  tell('begin');
  for (let i = 0; i < 20; i++) {
    tell('hit');
    play(0.12);
  }
  // Marks are about 260 / 12 px apart in height or less, so rounded heights tell a cloud from tidy rows.
  const heights = () =>
    new Set(drawn.filter((r) => r.color === RED && r.y < 400).map((r) => Math.round(r.y / 3))).size;
  const before = heights();
  tell('sent', { count: 20 });
  play(1.5);
  assert.ok(heights() > 5 && heights() >= before / 2, `${before} heights became ${heights()}`);
});

test('a page nobody looked at for a while shows the same blocks afterwards', () => {
  const widths = [false, true].map((away) => {
    const { tell, play, show, drawn } = start({ interval: 5000, packs: true });
    tell('traffic', { data: traffic(60) });
    tell('scene', { name: 'race', interval: 5000, packs: true, startsIn: 800 });
    play(0.8);
    tell('begin');
    const links = [];
    show.onPost((m) => links.push(m));
    for (let i = 0; i < 3; i++) {
      tell('hit');
      tell('sent', { count: 1 });
      if (away) show.catchUp(4);
      else play(4);
      tell('confirmed', { count: 1, ms: 4000 });
    }
    tell('scene', { name: 'result' });
    play(2);
    assert.ok(drawn.length);
    return links.at(-1).blocks.map((b) => Math.round(b.w / 20));
  });
  assert.equal(widths[0].length, 3);
  assert.ok(widths[0].every((w) => w > 0));
  assert.deepEqual(widths[1], widths[0]);
});
