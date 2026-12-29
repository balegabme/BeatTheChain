// Sizes and positions for the picture. No drawing and no state, so this can be tested alone.
export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

/** Seconds of history on screen: enough to see the rhythm of a fast chain, and at least two blocks of a slow one. */
export function spanOf(interval, width, units = 99) {
  const pitch = clamp(70 - units * 1.2, 34, 60); // blocks with little in them are drawn wider
  return Math.max(clamp((interval * width) / pitch, 2.6, 10), interval * 2.3);
}

const FULL = 0.74; // share of the lane's height that a usual block fills
const RATIO = 1.9; // width of a brick to its height

/** Brick size and block width, so that a usual block looks full whether it holds 2 transactions or 300. */
export function fit({ rate, interval, work, width, height, span }) {
  const pitch = (interval / span) * width; // from one block to the next
  const units = Math.max(1, rate * interval * work);
  const most = Math.min(pitch * 0.62, Math.max(64, width * 0.13)); // widest a usual block may be
  const h = clamp(Math.sqrt((FULL * height * most) / (units * RATIO)), 4, 24);
  const w = Math.min(h * RATIO, most / 2);
  const rows = Math.floor(height / h);
  return {
    w,
    h,
    rows,
    widest: Math.max(2, Math.floor((most * 1.15) / w)),
    wide: clamp(Math.ceil(units / (rows * FULL)), 2, Math.max(2, Math.floor(most / w))),
  };
}

const LOOK_AHEAD = 60; // marks to search for one that closes a row

/**
 * Lays the marks of a block like bricks, in the order given. Sets column, row and width (bx, by, bw) on each mark.
 * Returns the width and height of the block in bricks.
 */
export function layBricks(marks, size) {
  const units = marks.reduce((n, m) => n + Math.min(m.w, size.wide), 0);
  const needed = Math.ceil(units / Math.max(1, size.rows - 1));
  const wide = clamp(needed, size.wide, Math.max(size.wide, size.widest));
  const left = [...marks];
  if (wide < 4) left.sort((a, b) => b.mine - a.mine || b.w - a.w); // small blocks look solid with the wide bricks below
  let x = 0;
  let y = 0;
  let last;
  while (left.length) {
    const i = left.slice(0, LOOK_AHEAD).findIndex((m) => x + Math.min(m.w, wide) <= wide);
    if (i < 0) {
      last.bw += wide - x; // nothing fits, so the last brick closes the row
      x = 0;
      y++;
      continue;
    }
    [last] = left.splice(i, 1);
    last.bx = x;
    last.by = y;
    last.bw = Math.min(last.w, wide);
    x += last.bw;
    if (x === wide && left.length) {
      x = 0;
      y++;
    }
  }
  return { wide, rows: y + 1 };
}
