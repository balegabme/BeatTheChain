// From a funded wallet to the result: sign the transactions, race, and show how it went.
import { addressOf, balance, chase, prepare, quote, race, release, startOf } from '../../chains/engine.js';
import { packs as packsOn } from '../../chains/util.js';
import { play } from './race.js';
import { finish } from './result.js';
import { testCost } from '../run/prices.js';
import { rhythm, usual } from '../run/speed.js';
import { stage } from '../stage/stage.js';
import { $, screen, show } from '../lib/ui.js';
import { esc } from '../lib/words.js';

/** `retry(why)` opens the funding screen again. */
export async function startRun(chain, wallet, act, go, retry) {
  const me = screen;
  const packs = packsOn(chain);
  let txs;
  let funded;
  let cost;
  $('h1').textContent = 'Almost ready';
  $('#state').textContent = packs
    ? 'Watching a few blocks to get the timing right. This takes a few seconds'
    : 'Signing';
  try {
    const address = addressOf(chain, wallet.key);
    let q;
    [q, funded] = await Promise.all([quote(chain, address, act), balance(chain, address)]);
    if (me !== screen) return;
    if (funded < q.enough) return retry('The price just went up. This run needs a few more coins.');
    cost = testCost(chain, act, q, funded);
    txs = await prepare(chain, wallet.key, q, act);
  } catch (e) {
    if (me === screen) failed(chain, go, retry, e.message);
    return;
  }
  if (me !== screen) return release(txs);
  try {
    const runner = (on, hits) => (packs ? chase(chain, txs, hits, on) : race(chain, txs, on));
    const out = await play(chain, runner, act, {
      expect: usual(chain, act),
      interval: rhythm(chain, act),
      cost,
      startAt: packs && ((t) => startOf(txs.mode, t)),
    });
    await finish(chain, { ...out, setup: txs.mode.setup, funded }, wallet, act, go);
  } catch (e) {
    release(txs);
    failed(chain, go, retry, e.message);
  }
}

export function failed(chain, go, retry, reason) {
  const offline = /failed to fetch|network|load failed/i.test(reason);
  show(`<div class="screen"><h1>That did not work</h1>
    <p class="lead">${offline ? `The ${esc(chain.name)} server did not answer.` : esc(reason)}</p>
    <div class="row"><button class="main" id="again">Try again</button><button id="back">Back</button></div></div>`);
  $('#again').onclick = () => retry();
  $('#back').onclick = go.home;
  stage.scene('wait');
}
