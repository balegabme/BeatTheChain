// The label over a transaction in the picture and in the bars below it. One label per area: it follows the mouse or finger,
// and it waits while the mouse is on its way to it, so it can always be reached and clicked.
const ON_THE_WAY_MS = 260;
const LEAVE_MS = 450;
const within = (r, x, y) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
/** Whether a move from (ax, ay) to (bx, by) heads for the box `r`, which lies above. */
export const heading = (ax, ay, bx, by, r) => {
  if (by >= ay || by < r.top) return false;
  const k = (ay - r.bottom) / (ay - by); // where the line of this move crosses the lower edge of the box
  const x = ax + (bx - ax) * k;
  return x > r.left - 40 && x < r.right + 40;
};

/** The place whose middle is closest to x. */
const nearest = (places, x) => {
  const off = (p) => Math.abs(p.x + p.w / 2 - x);
  return places.reduce((best, p, i) => (off(p) < off(places[best]) ? i : best), 0);
};
function make(kind, link) {
  const el = document.createElement(link ? 'a' : 'span');
  el.className = kind;
  el.hidden = true;
  if (link) {
    el.target = '_blank';
    el.rel = 'noopener';
    el.tabIndex = -1;
  }
  return el;
}

/** `html(i)` fills the label, `href(i)` is where a click goes (null for simulated runs), `onPick(i)` hears the choice, -1 for none. */
export function tags(area, { html, href, onPick = () => {} }) {
  let places = [];
  let at = -1;
  let timer = 0;
  let last = null;
  const link = !!href(0);
  const spot = make('spot', link);
  const tag = make('tag', link);
  area.append(spot, tag);
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
  };
  function pick(i) {
    stop();
    if (i === at || (i >= 0 && !places[i])) return;
    at = i;
    spot.hidden = tag.hidden = i < 0;
    onPick(i);
    if (i < 0) return;
    const p = places[i];
    const room = area.clientWidth;
    const middle = p.x + p.w / 2;
    const w = Math.max(p.w, 14);
    const h = Math.min(p.h, area.clientHeight);
    tag.innerHTML = html(i);
    if (link) spot.href = tag.href = href(i);
    spot.style.cssText = `left:${middle - w / 2}px;width:${w}px;height:${h}px`;
    const left = Math.max(0, Math.min(room - tag.offsetWidth, middle - tag.offsetWidth / 2));
    tag.style.cssText = `left:${left}px;bottom:${Math.min(h + 10, area.clientHeight - 12)}px;--at:${middle - left}px`;
  }
  const move = (e) => {
    if (!places.length || tag.contains(e.target)) {
      stop();
      last = null;
      return;
    }
    const i = nearest(places, e.clientX - area.getBoundingClientRect().left);
    const was = last;
    last = { x: e.clientX, y: e.clientY };
    if (i === at) return stop();
    if (e.pointerType === 'mouse' && at >= 0 && was) {
      const r = tag.getBoundingClientRect();
      if (heading(was.x, was.y, e.clientX, e.clientY, r) || (timer && e.clientY <= was.y)) {
        stop();
        timer = setTimeout(() => {
          if (last && !within(tag.getBoundingClientRect(), last.x, last.y)) pick(i);
        }, ON_THE_WAY_MS);
        return;
      }
    }
    pick(i);
  };
  area.addEventListener('pointermove', move);
  area.addEventListener('pointerdown', move);
  area.addEventListener('pointerleave', (e) => {
    last = null;
    if (e.pointerType === 'mouse') {
      stop();
      timer = setTimeout(() => pick(-1), LEAVE_MS);
    }
  });
  area.addEventListener('pointerenter', stop);
  area.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) {
      e.preventDefault();
      e.stopPropagation();
      const last = places.length - 1;
      const start = step > 0 ? 0 : last;
      pick(at < 0 ? start : Math.max(0, Math.min(last, at + step)));
    } else if (e.key === 'Enter' && at >= 0 && link) tag.click();
    else if (e.key === 'Escape' && at >= 0) {
      e.stopPropagation();
      pick(-1);
    }
  });
  area.addEventListener('blur', () => {
    if (!area.matches(':hover')) pick(-1);
  });
  return {
    /** Places are { x, w, h }: left edge, width and height above the ground, in pixels. */
    place(list) {
      pick(-1);
      places = list;
    },
  };
}
