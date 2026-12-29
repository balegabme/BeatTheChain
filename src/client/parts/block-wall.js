// A block drawn as a wall: one brick per transaction, in the order of the block, starting at the bottom left.
// A mark is [kind, width, hash]: kind 0 is a payment, 1 an app call or trade.
import { esc } from '../lib/words.js';

const BRICK_W = 19;
const BRICK_H = 10;
const MOST_BRICKS = 1500;
const INK = ['#8a8a8a', '#111', '#dc2015']; // payments, app calls, yours

const count = (n) => n.toLocaleString('en');

export const units = (marks) => marks.slice(0, MOST_BRICKS).reduce((sum, m) => sum + m[1], 0);

/** Columns for a wall about twice as wide as high. Walls with the same number of columns can be compared by eye. */
export const columns = (...sizes) =>
  Math.max(8, Math.min(44, Math.round(Math.sqrt(Math.max(...sizes) * 1.1))));

/** Lays the bricks row by row. Where the next one does not fit, the last one stretches, so the wall has no holes. */
export function lay(marks, cols) {
  const bricks = [];
  let x = 0;
  let y = 0;
  for (const mark of marks.slice(0, MOST_BRICKS)) {
    const w = Math.min(mark[1], cols);
    if (x + w > cols) {
      bricks.at(-1).w += cols - x;
      x = 0;
      y++;
    }
    bricks.push({ x, y, w });
    x += w;
  }
  return { bricks, rows: bricks.length ? y + 1 : 0 };
}

function percent(part) {
  const p = part * 100;
  if (p < 0.1) return 'under 0.1';
  return p < 10 ? p.toFixed(1) : Math.round(p);
}

function sizeText(block, drawn, noun) {
  const all = `${count(block.count)} ${noun}${block.count === 1 ? '' : 's'}`;
  return block.count > drawn ? `${all}, the first ${count(drawn)} drawn` : all;
}

function brickText(mark, index, own, link) {
  const what = own ? 'yours' : mark[0] ? 'app call or trade' : 'payment';
  const text = `<span${own ? ' class="you"' : ''}>#${count(index + 1)} ${what}</span>`;
  if (!link) return text;
  const short = `${mark[2].slice(0, 6)}…${mark[2].slice(-4)}`;
  return `${text}<a href="${esc(link)}" target="_blank" rel="noopener">${esc(short)}</a>`;
}

/**
 * Fills `el` with the wall of `block`. `mine(hash)` tells which bricks are the player's, `href(hash)` where
 * a click goes, `noun` what one brick is.
 */
export function drawWall(el, block, { title, cols, noun, mine = () => false, href = () => null }) {
  const { bricks, rows } = lay(block.marks, cols);
  const own = block.marks.map((m) => mine(m[2]));
  const height = Math.max(1, rows) * BRICK_H;
  const outline = ({ x, y, w }) => {
    const width = w * BRICK_W - 1;
    return `M${x * BRICK_W} ${height - (y + 1) * BRICK_H + 1}h${width}v${BRICK_H - 1}h-${width}z`;
  };
  const shapes = ['', '', ''];
  bricks.forEach((brick, i) => (shapes[own[i] ? 2 : block.marks[i][0]] += outline(brick)));

  const size = sizeText(block, bricks.length, noun);
  const yours = own.filter(Boolean).length;
  const knowsFill = block.full !== null;
  const summary = `<span>${size}</span>${knowsFill ? `<span>${percent(block.full)}% full</span>` : ''}`;
  el.innerHTML = `<figcaption><b>${title}</b><span>${new Date(block.at).toLocaleTimeString('en-GB')}</span></figcaption>
    <svg viewBox="0 0 ${cols * BRICK_W} ${height}" role="img" aria-label="${size}${yours ? `, ${yours} yours` : ''}">
      ${shapes.map((d, kind) => `<path fill="${INK[kind]}" d="${d}"/>`).join('')}<path class="on" d=""/>
    </svg>
    ${knowsFill ? `<i class="fill" style="--f:${Math.min(1, block.full)}"></i>` : ''}<p class="read">${summary}</p>`;

  const svg = el.querySelector('svg');
  const read = el.querySelector('.read');
  const marked = svg.querySelector('.on');
  const linkOf = (i) => (i >= 0 && block.marks[i][2] ? href(block.marks[i][2]) : null);
  const brickAt = (e) => {
    const box = svg.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * cols;
    const y = Math.floor(((box.bottom - e.clientY) / box.height) * rows);
    return bricks.findIndex((b) => b.y === y && x >= b.x && x < b.x + b.w);
  };
  const point = (i) => {
    const link = linkOf(i);
    marked.setAttribute('d', i < 0 ? '' : outline(bricks[i]));
    svg.style.cursor = link ? 'pointer' : '';
    read.innerHTML = i < 0 ? summary : brickText(block.marks[i], i, own[i], link);
  };
  svg.onpointermove = svg.onpointerdown = (e) => point(brickAt(e));
  svg.onpointerleave = (e) => {
    if (e.pointerType === 'mouse') point(-1);
  };
  // On a touch screen the first tap reads the brick, and the link below the wall opens it.
  svg.onclick = (e) => {
    const link = linkOf(brickAt(e));
    if (link && e.pointerType === 'mouse') open(link, '_blank', 'noopener');
  };
}

/** What a block is made of, in words. */
export function mixText(block, noun) {
  if (block.count > block.marks.length) return `${count(block.count)} ${noun}s.`;
  const calls = block.marks.filter((m) => m[0]).length;
  const payments = block.marks.length - calls;
  return `${count(payments)} payment${payments === 1 ? '' : 's'} and ${count(calls)} ${calls === 1 ? 'app call or trade' : 'app calls and trades'}.`;
}
