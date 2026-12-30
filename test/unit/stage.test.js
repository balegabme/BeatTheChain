import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, spanOf } from '../../src/client/stage/layout.js';
import { addBrick, closeWall, fitWall, openWall } from '../../src/client/stage/wall.js';

test('blocks fit the picture on fast and slow chains, wide and narrow screens', () => {
  for (const width of [338, 1235, 2300])
    for (const interval of [0.08, 0.2, 1, 5, 12])
      for (const rate of [2, 20, 160]) {
        const units = rate * interval * 2;
        const span = spanOf(interval, width, units);
        const s = fit({ rate, interval, work: 2, width, height: 260, span });
        const at = `${width} px, ${interval} s, ${rate}/s`;
        assert.ok(span / interval >= 2.29, `two blocks in view: ${at}`);
        assert.ok(s.wide * s.w <= (interval / span) * width + 0.01, `blocks do not touch: ${at}`);
        assert.ok(s.h >= 4 && s.h <= 24 && s.w > 0, `bricks can be seen: ${at}`);
      }
});

test('a closed wall ends straight, with every payment of the player on top', () => {
  const size = fitWall({ rate: 95, interval: 5, work: 1, width: 800, height: 200, span: 12 });
  for (const others of [1, 7, 40, 475, 900]) {
    const wall = openWall(0);
    const theirs = Array.from({ length: others }, (_, i) => ({ w: 1 + (i % 2) }));
    const mine = Array.from({ length: 30 }, () => ({ w: 1, mine: true }));
    for (const m of theirs) addBrick(wall, m, size);
    closeWall(wall, 5, [...theirs, ...mine], size);
    assert.ok(Math.abs(wall.unit * wall.wide - 4.9) < 0.001, `${others}: as wide as the time it was open`);
    for (const m of [...theirs, ...mine]) assert.ok(m.bx + m.bw <= wall.wide + 0.001, `${others}: inside`);
    const top = Math.max(...theirs.map((m) => m.by + m.bh));
    for (const m of mine) assert.ok(m.by >= top - 0.001, `${others}: on top`);
    for (const row of new Set(mine.map((m) => m.by))) {
      const width = mine.filter((m) => m.by === row).reduce((n, m) => n + m.bw, 0);
      assert.ok(Math.abs(width - wall.wide) < 0.001, `${others}: rows as wide as the wall`);
    }
    const places = new Set(mine.map((m) => `${m.bx} ${m.by}`));
    assert.equal(places.size, mine.length, `${others}: none hidden`);
  }
});
