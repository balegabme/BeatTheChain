// The page after a run: links the picture to the numbers, saves the run and sends the unused coins back.
import { actionOf, can } from '../../chains/actions.js';
import { txUrl } from '../../chains/list.js';
import { esc, some, wait } from '../lib/words.js';
import { coins, label, short } from '../lib/format.js';
import { clearToasts } from '../lib/toast.js';
import { setBoard } from '../lib/state.js';
import { $, copy, link, said, show, title, touch } from '../lib/ui.js';
import { card, hand } from '../parts/card.js';
import { ownBlocks, sampleBlock } from '../parts/block-view.js';
import { tags } from '../parts/tag.js';
import { page } from './result-page.js';
import { mine, remember, versus } from '../run/my-runs.js';
import { giveBack } from '../run/run-wallets.js';
import { sound } from '../sound/sound.js';
import { stage } from '../stage/stage.js';

/** The picture and the bars show the same transactions, so choosing one marks it in both. */
function linkPictures({ chain, out, action, packs, real }) {
  const lane = $('#lane');
  let showBlock = () => {};
  if (real) showBlock = ownBlocks($('#inside'), chain, out.hashes);
  else sampleBlock($('#inside'), chain, 'Nothing was sent, so there is no block of yours. ');
  const area = $('#waits');
  const strip = [...(area?.children ?? [])];
  /**
   * `txs(i)` holds the transactions of label `i`: the first one and how many. The picture has a label per block and the
   * bars one per transaction. The picture also counts the wait to be packed, the bars only the time on the chain.
   */
  const about = (waits, txs) => ({
    html(i) {
      const [first, n] = txs(i);
      const name = packs
        ? some(out.counts[i], 'payment')
        : n > 1
          ? some(n, action.one, action.many)
          : `#${first + 1}`;
      return `<b>${wait(waits[i])}</b>${name}${real ? `<u>${short(out.hashes[first])}</u>` : ''}`;
    },
    href(i) {
      const hash = out.hashes[txs(i)[0]];
      return real && hash ? txUrl(chain, hash) : null;
    },
    onPick(i) {
      const [first, n] = i < 0 ? [-1, 0] : txs(i);
      strip.forEach((el, k) => el.classList.toggle('on', k >= first && k < first + n));
      showBlock(first);
    },
  });
  const single = (i) => [i, 1];
  const before = (i) => out.counts.slice(0, i).reduce((sum, n) => sum + n, 0);
  const overLane = tags(lane, about(out.felt, packs ? single : (i) => [before(i), out.counts[i]]));
  stage.onBlocks((blocks) => {
    if (!lane.isConnected) return;
    const { left } = lane.getBoundingClientRect();
    overLane.place(blocks.slice(0, out.counts.length).map((b) => ({ ...b, x: b.x - left })));
  });
  if (!area) return;
  const overBars = tags(area, about(out.waits, single));
  const most = Math.max(...out.waits);
  const placeBars = () =>
    overBars.place(
      strip.map((el, i) => ({
        x: el.offsetLeft,
        w: el.offsetWidth,
        h: (area.clientHeight * out.waits[i]) / most,
      })),
    );
  new ResizeObserver(placeBars).observe(area);
}

/** The race screen fades out over the result. */
function fadeOut(old) {
  if (!old) return;
  old.classList.add('leaving');
  old.setAttribute('aria-hidden', 'true');
  document.body.append(old);
  setTimeout(() => old.remove(), 350);
}

async function copyResult(button, { chain, out, action, real }) {
  const proof = real ? `. ${new URL(txUrl(chain, out.hashes[0]), location.href)}` : ' (simulated)';
  const text = `${label(chain)}: my ${action.many} were confirmed in ${wait(out.medianMs)}${proof}\nTry it: ${location.origin}/${location.hash}`;
  said(button, (await copy(text)) ? 'Copied' : 'Could not copy');
}

async function savePicture(button, { chain, act, action, out, packs, real, value, unit }) {
  const sent = some(out.waits.length, packs ? 'transaction' : action.one, packs ? undefined : action.many);
  const picture = await card({
    chain: chain.name,
    what: `Usual wait for one ${action.one}`,
    value,
    unit,
    waits: out.waits,
    note: packs ? `${some(out.landed ?? out.confirmed, 'payment')} in ${sent}` : sent,
    simulated: !real,
  });
  const chainName = chain.name.toLowerCase().replace(/ /g, '-');
  const file = `${chainName}-${act}-${value}${unit}${real ? '' : '-simulated'}.png`;
  const done = await hand(picture, file, touch);
  if (done) said(button, done);
}

async function saveRun({ chain, act, out }) {
  const { medianMs, waits, hashes, taps } = out;
  try {
    const r = await fetch('/api/results', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chainId: chain.id, action: act, medianMs, waits, hashes, taps }),
    });
    const answer = await r.json();
    if (!answer.chains) throw new Error(answer.error);
    setBoard(answer.chains);
  } catch (e) {
    $('#cmp')?.insertAdjacentHTML('afterend', `<p class="err">This run was not saved: ${esc(e.message)}</p>`);
  }
}

/** Sends the unused coins back and fills in the last lines of the receipt. */
async function refund(chain, wallet, { payFee, funded = 0n }) {
  const status = $('#refund');
  const again = $('#again');
  const used = $('#used');
  const returned = $('#returned');
  const fill = (a, b) => {
    if (!used) return; // a run without results has no receipt
    used.textContent = a;
    returned.textContent = b;
  };
  if (!wallet.to) {
    status.textContent = 'The unused coins stay in this browser for your next run.';
    fill('', 'Kept for the next run');
    return;
  }
  again.disabled = true;
  status.textContent = 'Returning unused coins';
  try {
    const { refunded = 0n, hash } = await giveBack(chain, wallet, payFee);
    status.innerHTML = refunded
      ? `Unused coins returned.${link(chain, hash, 'See the transaction')}`
      : 'The leftover was too small to return.';
    fill(coins(refunded - funded, chain), coins(refunded, chain));
  } catch (e) {
    status.textContent = `The refund did not go through (${e.message}). The start page lets you try again.`;
    fill('Unknown', 'Not yet');
  }
  again.disabled = false;
}

function noAnswer(chain, out, wallet, go) {
  show(`<div class="screen"><h1>${chain.name} did not answer</h1><p class="lead">${esc(out.error || 'No confirmation came back.')}</p>
    <p id="refund" class="small" role="status"></p><div class="row"><button class="main" id="again">Back to start</button></div></div>`);
  stage.scene('wait');
  sound.stop();
  $('#again').onclick = go.home;
  return wallet && refund(chain, wallet, { payFee: false });
}

/** `wallet` belongs to a real run and is null for a simulated one, which has `sim`: { prices, used, back, cost, left }. */
export async function finish(chain, out, wallet, act, go, sim) {
  if (!out.medianMs) return noAnswer(chain, out, wallet, go);
  const real = !!wallet;
  const [value, unit] = wait(out.medianMs).split(' ');
  const saved = { chain: chain.id, act, ms: out.medianMs, at: Date.now(), hash: out.hashes[0] };
  const run = {
    chain,
    act,
    action: actionOf(act),
    out,
    packs: act === 'hits',
    real,
    sim,
    value,
    unit,
    offerReal: !real && can(chain, act) && !chain.bare,
    personal: real ? versus(mine(), saved, wait) : '',
  };
  if (real) remember(saved);
  sound.result(out.taps, out.landed ?? out.confirmed);
  title(`${wait(out.medianMs)} on ${chain.name}${real ? '' : ', simulated'}`);
  const race = $('.pad');
  show(page(run));
  linkPictures(run);
  stage.scene('result');
  fadeOut(race);
  clearToasts(); // the page has the same links
  $('#back').onclick = go.home;
  if (run.offerReal) $('#real').onclick = () => go.real(chain, act, 'free');
  else $('#again').onclick = () => (real ? go.real(chain, act, wallet.how) : go.sim(chain, act));
  $('#copy').onclick = (e) => copyResult(e.target, run);
  $('#save').onclick = (e) => savePicture(e.target, run);
  if (!real) return;
  // A run that broke off leaves out its slowest transaction, so it would make the chain look faster.
  if (!out.error) saveRun(run);
  await refund(chain, wallet, { payFee: out.confirmed > 0, funded: out.funded });
}
