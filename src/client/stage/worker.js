// Runs the show in a worker: messages from stage.js in, frames out. Any failure leaves a plain page.
import { createShow } from './show.js';

const PAUSE_MS = 200; // a longer gap between two frames is a pause
let show = null;
let area = null;
let last = 0;
let resized = false;
let on = false;
let visible = true;
const next = self.requestAnimationFrame
  ? (f) => requestAnimationFrame(f)
  : (f) => setTimeout(() => f(performance.now()), 16);
const start = () => {
  if (!on && show && visible) {
    on = true;
    next(tick);
  }
};
const quit = (e) => {
  console.warn('The picture stopped', e);
  show = null;
  on = false;
};

function tick(at) {
  if (!show || !visible) {
    on = false;
    return;
  }
  const dt = last ? Math.max(0, at - last) / 1000 : 1 / 60;
  last = Math.max(last, at);
  try {
    if (resized) {
      resized = false;
      show.message({ ...area, type: 'size' });
    }
    show.frame(dt);
  } catch (e) {
    return quit(e);
  }
  next(tick);
}
/** A worker does not share the fonts of the page, so it loads the same one. Without it the labels use Arial. */
async function font(css) {
  const url = (await (await fetch(css)).text())
    .match(/url\((https:[^)]+)\)/g)
    .at(-1)
    .slice(4, -1); // the last one is Latin
  self.fonts.add(
    await new FontFace('Archivo', `url(${url})`, { weight: '100 900', stretch: '62% 125%' }).load(),
  );
}
self.onmessage = ({ data: m }) => {
  try {
    if (m.type === 'init') {
      area = m;
      show = createShow(m.canvas, m.still);
      show?.message({ ...m, type: 'size' });
      show?.onPost((x) => postMessage(x));
      font(m.font).catch(() => {});
      return start();
    }
    if (!show) return;
    if (m.type === 'size') {
      area = m;
      resized = true;
    } else if (m.type === 'visible') {
      visible = m.visible;
      start();
    } else {
      // Browsers stop the frames of a page nobody sees. A confirmation still has to land at the right time.
      const now = performance.now();
      if (last && now - last > PAUSE_MS) {
        show.catchUp((now - last) / 1000);
        last = now;
      }
      show.message(m);
    }
  } catch (e) {
    quit(e);
  }
};
