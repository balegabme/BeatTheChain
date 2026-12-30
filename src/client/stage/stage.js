// The picture behind the page. It is drawn in a worker, so a heavy frame can never delay the measured times.
let post = () => {};
let onBlocks = () => {};
const canvas = document.getElementById('stage');
const still = matchMedia('(prefers-reduced-motion: reduce)');
try {
  const worker = new Worker('stage-worker.js', { type: 'module' });
  const view = canvas.transferControlToOffscreen();
  const size = () => ({
    width: canvas.clientWidth || innerWidth,
    height: canvas.clientHeight || innerHeight,
    dpr: Math.min(devicePixelRatio || 1, 2),
  });
  worker.postMessage(
    {
      type: 'init',
      canvas: view,
      still: still.matches,
      font: document.querySelector('link[href*="fonts.googleapis.com/css"]').href,
      ...size(),
    },
    [view],
  );
  post = (m) => worker.postMessage(m);
  worker.onmessage = ({ data }) => {
    if (data.type === 'blocks') onBlocks(data.blocks);
  };
  const resized = () => {
    post({ type: 'size', ...size() });
    measure();
  };
  addEventListener('resize', resized);
  new ResizeObserver(resized).observe(canvas); // a scrollbar changes the width without a resize event
  still.addEventListener('change', () => post({ type: 'still', still: still.matches }));
  let inView = true;
  const seenNow = () => post({ type: 'visible', visible: !document.hidden && inView });
  document.addEventListener('visibilitychange', seenNow);
  new IntersectionObserver((e) => {
    inView = e.at(-1).isIntersecting;
    seenNow();
  }).observe(canvas);
  document.fonts.ready.then(() => measure());
} catch {
  canvas.remove(); // the page works without the picture
}

/** Each screen leaves room for the picture in an element with the class `lane`. */
const measure = () => {
  const el = document.querySelector('#app .lane');
  if (!el) return;
  const r = el.getBoundingClientRect();
  canvas.style.height = `${Math.max(innerHeight, Math.ceil(r.bottom + scrollY) + 80)}px`; // the ruler is drawn below the lane
  post({ type: 'lane', y: r.top + scrollY, h: Math.max(60, r.height), edge: r.left });
};
const watch = new ResizeObserver(measure);

const seen = new Map();
let wanted = 0;
export const stage = {
  /**
   * name: 'home', 'wait', 'race' or 'result'. info: `interval` is the usual time between blocks in ms, `packs` whether
   * payments collect until a block takes them, `each` how many transactions go out at once, `startsIn` the ms until the run.
   */
  scene: (name, info = {}) => {
    watch.disconnect();
    const el = document.querySelector('#app .lane');
    if (!el) canvas.style.height = '';
    // Anything above the lane that changes height moves it.
    const above = el
      ? el.parentElement.querySelectorAll('.hero, .under, .lead, .row, .err, #claim, #left')
      : [];
    for (const e of el ? [el, ...above] : []) watch.observe(e);
    post({ type: 'hide', hide: !el });
    measure();
    post({ type: 'scene', name, ...info });
  },
  /** Loads recent real traffic of a chain. Returns { rate, per, block } with the marks a second and how many transactions one mark stands for, or null. */
  async traffic(id) {
    wanted = id;
    if (!seen.has(id))
      seen.set(
        id,
        fetch(`/api/traffic?chain=${id}`)
          .then((r) => r.json())
          .catch(() => null),
      );
    const data = await seen.get(id);
    if (!data) seen.delete(id);
    if (wanted === id) post({ type: 'traffic', data });
    return data;
  },
  begin: () => post({ type: 'begin' }),
  hit: () => post({ type: 'hit' }),
  sent: (count) => post({ type: 'sent', count }),
  confirmed: (count, ms) => post({ type: 'confirmed', count, ms }),
  /** Calls back with the place of each finished block, once the whole run is in view. */
  onBlocks: (f) => {
    onBlocks = f;
  },
};
