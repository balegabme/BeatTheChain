// The run itself, 10 or 15 seconds. Feeds payments into the race and passes its events on to the page, the picture and the sound.
import { actionOf } from '../../chains/actions.js';
import { LAST_HIT_MS, median, runMs, sleep } from '../../chains/engine.js';
import { eachOf } from '../../chains/util.js';
import { sound } from '../sound/sound.js';
import { FEED_MS } from '../run/prices.js';
import { stage } from '../stage/stage.js';
import { costRows } from '../parts/cost-panel.js';
import { toast } from '../lib/toast.js';
import { $, HOW, show, title } from '../lib/ui.js';
import { inTurn, some, wait } from '../lib/words.js';

const COUNTDOWN_MS = 800;
const PRINT_MS = 240; // a number that changes ten times a second cannot be read
const LOOSE = 'Your payments are waiting to be sent';

const page = ({ packs, many, simulated, length }) => `<div class="pad screen">
  <div class="top"><p class="clock" aria-hidden="true"><b>0.0</b><small>s</small></p><aside class="cost" aria-label="Cost of this run"><dl></dl></aside></div>
  <div class="under"><p class="lead say" role="status">${packs ? 'Waiting for the next block to open' : 'Get ready'}</p>
    <p class="lead tally"><b>0</b> <span>${many}</span> confirmed${simulated ? ', simulated' : ''}</p></div>
  <div class="lane"></div>
  <p class="meters">${packs ? `<span>${HOW} to add your own</span>` : '<span>Fastest <b id="quick"></b></span><span>Slowest <b id="slowest"></b></span>'}
    <span class="last">Time left <b id="left">${length / 1000} s</b></span></p>
  <i class="bar"></i></div>`;

/** The texts and numbers of the race page. On fast chains (`slow` is false) the status line stays still. */
function scoreboard(slow) {
  const status = $('.say');
  const clock = $('.clock');
  let shown = '';
  let later;
  return {
    say(text) {
      clearTimeout(later);
      if (slow && status.textContent !== text) status.textContent = text;
    },
    sayLater(ms, text) {
      later = setTimeout(() => {
        const line = text();
        if (line) this.say(line);
      }, ms);
    },
    time(ms, final = false) {
      const text = slow ? `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s` : wait(ms);
      if (text !== shown) {
        const [value, unit] = text.split(' ');
        clock.innerHTML = `<b>${value}</b><small>${unit}</small>`;
        shown = text;
      }
      clock.classList.toggle('done', final);
    },
    set(selector, text) {
      const el = $(selector);
      if (el && el.textContent !== text) el.textContent = text;
    },
    stop: () => clearTimeout(later),
  };
}

/** Calls `hit` for every key press and tap. Returns a function that stops it. */
function onInput(pad, hit) {
  const key = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
    e.preventDefault();
    if (!e.repeat) hit();
  };
  addEventListener('keydown', key);
  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    hit();
  });
  return () => removeEventListener('keydown', key);
}

/**
 * Runs `runner(on, hits)` and shows it. `expect` is the usual wait in ms, `interval` the usual time between blocks.
 * `startAt` picks the moment to start, and `cost` holds the prices for the bill.
 */
export async function play(chain, runner, act, { expect, interval, startAt, simulated = false, cost }) {
  const action = actionOf(act);
  const packs = act === 'hits';
  const length = runMs(act);
  const slow = packs || expect > 1500;
  const hits = []; // when each payment was made, in ms since the start
  const counts = []; // payments per confirmed transaction
  const felt = []; // the wait shown for each of them, in ms
  let landed = 0;
  let sentAt = null; // set while a transaction is on its way
  let flying = 0; // how many are on their way
  let start = 0;
  let running = true;
  let feed;
  const now = () => performance.now() - start;

  show(page({ packs, many: packs ? 'payments' : action.many, simulated, length }));
  const ready = performance.now() + COUNTDOWN_MS;
  const begin = startAt ? startAt(ready) : ready;
  stage.scene('race', { packs, interval, each: eachOf(act), startsIn: begin - performance.now() });
  title(`Running on ${chain.name}`);
  const board = scoreboard(slow);
  const bill = $('.cost dl');
  const showCost = () => {
    bill.innerHTML = costRows(cost, landed, { sum: 'Cost so far', back: 'Comes back' });
  };
  showCost();

  const hit = () => {
    if (!packs || !start || now() > LAST_HIT_MS) return;
    hits.push(now());
    stage.hit();
    sound.hit(hits.length);
    if (sentAt === null && !counts.length) board.say(LOOSE);
  };

  let fastest = Infinity;
  let slowest = 0;
  let printed = -Infinity;
  const on = {
    sent(t, n = 1) {
      flying = n;
      sentAt = packs ? median(hits.slice(landed, landed + n)) : t;
      $('.clock').classList.remove('done');
      board.say(packs ? `${some(n, 'payment')} sent as one transaction` : 'Sent. Waiting for the chain');
      stage.sent(n);
      sound.sent(n);
    },
    confirmed(t, tx, n = tx?.count ?? 1) {
      const ms = t - sentAt;
      flying -= n;
      if (flying <= 0) sentAt = null; // a burst can land in more than one block
      landed += n;
      counts.push(n);
      felt.push(ms);
      fastest = Math.min(fastest, ms);
      slowest = Math.max(slowest, ms);
      board.set('#quick', wait(fastest));
      board.set('#slowest', wait(slowest));
      board.set('.tally b', String(landed));
      if (!packs) board.set('.tally span', landed === 1 ? action.one : action.many);
      showCost();
      if (slow || t - printed > PRINT_MS) {
        board.time(ms, slow);
        printed = t;
      }
      board.say('Confirmed in a block');
      board.sayLater(1500, () => packs && hits.length > landed && LOOSE);
      stage.confirmed(n, ms);
      sound.confirmed(n);
      if (slow && sound.on && navigator.userActivation?.hasBeenActive) navigator.vibrate?.(20);
      if (tx)
        toast(
          chain,
          tx.hash,
          packs ? some(n, 'payment') : n > 1 ? some(n, action.one, action.many) : action.done,
        );
    },
  };

  let over = false;
  const tick = () => {
    if (!running) return;
    const t = now();
    board.set('#left', `${Math.max(0, Math.ceil((length - t) / 1000))} s`);
    // How long the usual payment of this block has been waiting. The number stops when the block arrives.
    if (sentAt !== null) {
      if (slow || t - sentAt > expect * 1.6) board.time(t - sentAt);
    } else if (packs && !counts.length && hits.length) board.time(t - median(hits));
    if (t >= length && !over) {
      over = true;
      if (sentAt !== null || hits.length > landed) sound.time();
    }
    requestAnimationFrame(tick);
  };

  document.activeElement?.blur();
  document.body.classList.add('racing');
  const stopInput = onInput($('.pad'), hit);
  try {
    sound.countdown();
    await sleep(begin - performance.now());
    start = performance.now();
    sound.go();
    stage.begin();
    $('.say').textContent = packs ? LOOSE : inTurn(act);
    $('.bar').style.animation = `run ${length}ms linear forwards`;
    if (packs) {
      hit();
      feed = setInterval(hit, FEED_MS);
    }
    tick();
    const out = await runner(on, hits);
    // A full set of transactions can finish early on a very fast chain.
    if (!packs) await sleep(length - now());
    running = false;
    await sleep(slow ? 1300 : 300); // let the last block settle
    return { ...out, taps: packs ? hits.length : out.hashes.length, counts, felt };
  } finally {
    running = false;
    clearInterval(feed);
    board.stop();
    stopInput();
    document.body.classList.remove('racing');
  }
}
