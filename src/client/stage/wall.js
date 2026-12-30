// The picture of a slow chain. The open block is a pale wall that grows brick by brick, as wide as the time it takes.
// It turns solid when the chain closes the block, and the player's payments land on top.
import { clamp } from './layout.js';

export const SLOW = 3; // seconds between blocks from which a chain is drawn like this
const STRIP = 4; // the wall grows in strips of this many bricks
const FULL = 0.68; // share of the lane's height that the wall fills, the rest is for the player's payments
const FILLED = 0.98; // share of the time between two blocks that a usual wall covers
const RATIO = 2; // width of a brick to its height

/** Brick size, so that the usual traffic of one block fills the space between two blocks. */
export function fitWall({ rate, interval, work, width, height, span }) {
  const pitch = (interval / span) * width * FILLED;
  const units = Math.max(1, rate * interval * work);
  const h = clamp(Math.sqrt((pitch * height * FULL) / (units * RATIO)), 4, 24);
  const rows = clamp(
    Math.round((units * h * RATIO) / pitch),
    2,
    Math.max(2, Math.floor((height * FULL) / h)),
  );
  const w = pitch / Math.max(STRIP, units / rows);
  const unit = (w * span) / width; // seconds that one brick is wide
  return { h, w, rows, unit, lag: clamp(unit * STRIP, 0.25, 1.2) };
}

export const openWall = (from) => ({ from, at: null, wide: 0, rows: 0, strip: 0, x: 0, y: 0 });

/** Puts a mark on the next free place. Sets column, row and width (bx, by, bw) on it. */
export function addBrick(wall, m, size) {
  m.bx = wall.strip * STRIP + wall.x;
  m.by = wall.y;
  m.bw = Math.min(m.w, STRIP - wall.x);
  m.bh = 1;
  m.was = null;
  wall.wide = Math.max(wall.wide, m.bx + m.bw);
  wall.rows = Math.max(wall.rows, m.by + 1);
  wall.x += m.bw;
  if (wall.x < STRIP) return;
  wall.x = 0;
  wall.y++;
  if (wall.y < size.rows) return;
  wall.y = 0;
  wall.strip++;
}

/** Lays the last two strips again as one, with as many columns as it takes to end in a straight edge. */
function squareOff(wall, marks, size) {
  const start = Math.max(0, wall.strip - 1) * STRIP;
  const last = marks.filter((m) => m.bx >= start);
  if (!wall.strip || !last.length) return;
  const units = last.reduce((n, m) => n + m.bw, 0);
  const cols = clamp(Math.round(units / size.rows), 1, 2 * STRIP);
  let x = 0;
  let y = 0;
  last.forEach((m, i) => {
    m.was = { bx: m.bx, by: m.by, bw: m.bw, bh: 1 };
    m.bx = start + x;
    m.by = y;
    m.bw = i === last.length - 1 ? cols - x : Math.min(m.bw, cols - x);
    x += m.bw;
    if (x < cols) return;
    x = 0;
    y++;
  });
  const high = size.rows / (last.at(-1).by + 1);
  for (const m of last) Object.assign(m, { by: m.by * high, bh: high });
  wall.wide = start + cols;
}

/** Closes the wall: straightens its end and makes it as wide as the time it was open. */
export function closeWall(wall, at, marks, size) {
  wall.at = at;
  const mine = marks.filter((m) => m.mine);
  squareOff(
    wall,
    marks.filter((m) => !m.mine),
    size,
  );
  layOnTop(wall, mine);
  wall.unit = wall.wide && ((at - wall.from) * FILLED) / wall.wide;
}

/** Lays the player's marks on top of the finished wall. Every row is as wide as the wall. */
function layOnTop(wall, mine) {
  if (!mine.length) return;
  if (wall.wide < STRIP) wall.wide = Math.max(wall.wide, Math.min(mine.length, STRIP * 3)); // hardly any traffic
  const lines = Math.ceil(mine.length / wall.wide);
  const below = wall.rows;
  mine.forEach((m, i) => {
    const line = i % lines;
    const inRow = Math.ceil((mine.length - line) / lines);
    m.bw = wall.wide / inRow;
    m.bx = Math.floor(i / lines) * m.bw;
    m.by = below + line;
    m.bh = 1;
  });
  wall.rows = below + lines;
}

/** Lays a wall again after the size of the bricks has changed. */
export function layAgain(wall, marks, size) {
  const { from, at } = wall;
  Object.assign(wall, openWall(from));
  for (const m of marks) if (!m.mine) addBrick(wall, m, size);
  if (at !== null) closeWall(wall, at, marks, size);
}
