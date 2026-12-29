// "Inside the block": the real block of a run next to a recent one from the main network.
import { columns, drawWall, mixText, units } from './block-wall.js';
import { txUrl } from '../../chains/list.js';
import { stage } from '../stage/stage.js';

const REST_MS = 220; // the mouse has to rest on a block this long before it is loaded

const nounOf = (chain) => (chain.xlm ? 'operation' : 'transaction');
const count = (n) => n.toLocaleString('en');
const withArticle = (name) => `${/^[AEIO]/.test(name) ? 'an' : 'a'} ${name}`;

const keyOf = (own) =>
  `<p class="key" aria-hidden="true">${own ? '<span class="you">Yours</span>' : ''}<span class="pay">Payments</span><span class="call">App calls and trades</span></p>`;

function brickNote(chain) {
  if (chain.xlm) return 'One brick is one operation, because a Stellar transaction can hold up to 100.';
  if (chain.svm) return 'The votes of the validators are left out.';
  return 'Wider bricks use more gas.';
}

/** A recent block of the main network, for the start page and simulated runs. `lead` opens the text. */
export async function sampleBlock(el, chain, lead = '') {
  const title = `<h2>Inside ${withArticle(chain.name)} block</h2>`;
  el.dataset.chain = chain.id;
  el.innerHTML = `<div>${title}<p class="small">Loading a recent block</p></div><div></div>`;
  const block = (await stage.traffic(chain.id))?.block;
  if (!el.isConnected || Number(el.dataset.chain) !== chain.id) return;
  if (!block?.marks.length) {
    el.querySelector('p').textContent = 'No recent block could be loaded.';
    return;
  }
  const noun = nounOf(chain);
  el.firstChild.innerHTML = `${title}<p class="lead">${lead}${mixText(block, noun)}</p>
    <p class="small">A recent block from the main network. ${brickNote(chain)}</p>${keyOf(false)}`;
  el.lastChild.innerHTML = '<figure class="cube wide"></figure>';
  drawWall(el.querySelector('figure'), block, {
    title: `Block ${count(block.number)}`,
    cols: Math.min(60, Math.round(columns(units(block.marks)) * 1.35)),
    noun,
  });
}

/** Asks the server for the block of a transaction, once per hash. */
function blockReader(chain) {
  const known = new Map();
  const ask = async (hash) => {
    const block = await (await fetch(`/api/block?chain=${chain.id}&tx=${hash}`)).json();
    if (block.error) throw new Error(block.error);
    return block;
  };
  return (hash) => {
    if (!known.has(hash)) {
      const answer = ask(hash);
      answer.catch(() => known.delete(hash)); // so a failed one can be tried again
      known.set(hash, answer);
    }
    return known.get(hash);
  };
}

/** Says how much of the block is the player's. `places` are their positions in it. */
function shareText(block, places, noun, main) {
  const own = places.length;
  const others = block.count - own;
  let rest = 'Nobody else was in it.';
  if (own === 1) rest = `It is number ${count(places[0] + 1)} in the block.`;
  else if (others) rest = `${count(others)} came from others.`;
  if (main && main.count > block.count * 1.5)
    rest += ` A recent block on the main network holds ${count(main.count)}.`;
  return `<b>${own} of ${count(block.count)} ${noun}s ${own === 1 ? 'is' : 'are'} yours.</b> ${rest}`;
}

/** The blocks a real run landed in. Returns a function that shows the block of transaction `i`. */
export function ownBlocks(el, chain, hashes) {
  const indexOf = new Map(hashes.map((hash, i) => [hash, i]));
  const noun = nounOf(chain);
  const blockOf = blockReader(chain);
  let wanted = 0;
  let shown = { first: 0, last: 0 }; // the player's transactions in the block on screen
  let block = null;
  let main = null;
  let timer;

  el.innerHTML = `<div><h2>Inside your block</h2><p class="lead" role="status">Reading it from the ${chain.net}</p>
    ${keyOf(true)}<p class="small">${brickNote(chain)} Point at a brick or tap it to read it.</p>
    <div class="row"><button id="earlier" disabled>Earlier block</button><button id="later" disabled>Next block</button></div></div>
    <div class="pair"><figure class="cube"></figure><figure class="cube"></figure></div>`;
  const [ownFigure, mainFigure] = el.querySelectorAll('figure');
  const text = el.querySelector('.lead');
  const earlier = el.querySelector('#earlier');
  const later = el.querySelector('#later');

  const draw = () => {
    const cols = columns(block ? units(block.marks) : 1, main ? units(main.marks) : 1);
    if (main) drawWall(mainFigure, main, { title: `Main network ${count(main.number)}`, cols, noun });
    if (!block) return;
    drawWall(ownFigure, block, {
      title: `Yours, ${chain.net} ${count(block.number)}`,
      cols,
      noun,
      mine: (hash) => indexOf.has(hash),
      href: (hash) => txUrl(chain, hash),
    });
    const places = block.marks.flatMap((m, i) => (indexOf.has(m[2]) ? [i] : []));
    text.innerHTML = shareText(block, places, noun, main);
  };
  const setShown = (first, last) => {
    shown = { first, last };
    earlier.disabled = first === 0;
    later.disabled = last === hashes.length - 1;
  };
  const show = async (i) => {
    const stale = () => wanted !== i || !el.isConnected;
    wanted = i;
    el.classList.add('busy');
    try {
      const answer = await blockOf(hashes[i]);
      if (stale()) return;
      block = answer;
      const inIt = block.marks.flatMap((m) => indexOf.get(m[2]) ?? []);
      setShown(Math.min(i, ...inIt), Math.max(i, ...inIt));
      draw();
    } catch {
      if (stale()) return;
      text.textContent = 'The block could not be read right now.';
      setShown(i, i);
    }
    el.classList.remove('busy');
  };

  earlier.onclick = () => show(shown.first - 1);
  later.onclick = () => show(shown.last + 1);
  stage.traffic(chain.id).then((traffic) => {
    main = traffic?.block ?? null;
    if (!main) mainFigure.remove();
    else if (el.isConnected) draw();
  });
  show(0);
  // Moving along the picture above chooses blocks too.
  return (i) => {
    clearTimeout(timer);
    if (i >= 0) timer = setTimeout(show, REST_MS, i);
  };
}
