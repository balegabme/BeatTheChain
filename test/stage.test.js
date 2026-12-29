import test from 'node:test';
import assert from 'node:assert/strict';
import { fit, spanOf } from '../src/stage-layout.js';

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
