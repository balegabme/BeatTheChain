// The result as a picture to save or share.
const INK = '#111';
const RED = '#dc2015';
const SOFT = '#5f5f5f';
const face = (weight, size, stretch) => `${weight} ${stretch} ${size}px Archivo, Arial, sans-serif`;

/** One stack of bricks per ledger, a brick for each payment in it. They stand on the line and end at `right`. */
function drawStacks(g, stacks, right) {
  const step = Math.min(92, 280 / stacks.length); // more would run into the text on the left
  const width = step * 0.83;
  const column = (width + 2) / 3;
  const row = Math.min(20, 300 / Math.ceil(Math.max(...stacks) / 3));
  g.fillStyle = RED;
  g.font = face(700, Math.min(26, step * 0.45), 'normal');
  g.textAlign = 'center';
  stacks.forEach((count, i) => {
    const x = right - width - (stacks.length - 1 - i) * step;
    for (let k = 0; k < count; k++)
      g.fillRect(x + (k % 3) * column, 570 - (Math.floor(k / 3) + 1) * row, column - 2, row - 2);
    g.fillText(count, x + width / 2, 570 - Math.ceil(count / 3) * row - 12);
  });
  g.textAlign = 'left';
}

export async function card({ chain, what, value, unit, waits, note, simulated, stacks = [] }) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const W = (c.width = 1200);
  const H = (c.height = 630);
  await document.fonts.ready;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  [
    [60, 52, INK],
    [82, 52, INK],
    [60, 71, INK],
    [82, 71, INK],
    [60, 90, INK],
    [82, 90, RED],
    [104, 90, RED],
  ].forEach(([x, y, f]) => {
    g.fillStyle = f;
    g.fillRect(x, y, x === 104 ? 10 : 18, 15);
  });
  g.fillStyle = INK;
  g.font = face(750, 34, 'normal');
  g.fillText('Beat the chain', 134, 92);
  g.textAlign = 'right';
  g.font = face(500, 28, 'normal');
  g.fillStyle = simulated ? RED : SOFT;
  g.fillText(simulated ? 'Simulated run' : 'Real run on a test network', W - 60, 90);
  g.textAlign = 'left';
  g.fillStyle = RED;
  // With a bar for every wait below it, the number has to be smaller.
  const few = waits.length < 8;
  const [size, foot] = few ? [380, 420] : [270, 350];
  g.font = face(720, size, 'condensed');
  g.fillText(value, 50, foot);
  const w = g.measureText(value).width;
  g.font = face(600, size * 0.4, 'condensed');
  g.fillText(unit, 72 + w, foot);
  g.fillStyle = INK;
  g.font = face(700, 42, 'normal');
  g.fillText(`${what} on ${chain}`, 60, foot + 74);
  const most = Math.max(...waits);
  const n = waits.length;
  const step = (W - 120) / n;
  const slowest = waits.indexOf(most);
  g.font = face(500, 28, 'normal');
  g.fillStyle = SOFT;
  if (few) g.fillText(note, 60, 541);
  else {
    g.textAlign = 'right';
    g.fillText(note, W - 60, 424);
    g.textAlign = 'left';
  }
  if (few && stacks.length) drawStacks(g, stacks, W - 60);
  if (!few)
    waits.forEach((v, i) => {
      const h = Math.max(4, (v / most) * 110);
      g.fillStyle = i === slowest ? INK : RED;
      g.fillRect(60 + i * step, 570 - h, Math.max(1, Math.min(step - 3, 160)), h);
    });
  g.fillStyle = INK;
  g.fillRect(60, 570, W - 120, 5);
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
    g.fillStyle = SOFT;
    g.font = face(500, 24, 'normal');
    g.fillText(location.host, 60, 608);
  }
  return new Promise((done) => c.toBlob(done, 'image/png'));
}
/** Opens the share sheet on phones that have one, and saves a file everywhere else. */
export async function hand(blob, name, phone) {
  const file = new File([blob], name, { type: 'image/png' });
  if (phone && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'Shared';
    } catch (e) {
      if (e.name === 'AbortError') return null;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  return 'Saved';
}
