// Starts the page: which screen is open, the browser history, the keyboard and the sound button.
import { CHAINS, LOCAL } from '../chains/list.js';
import { checkout } from './screens/checkout.js';
import { isHash, sleep } from '../chains/engine.js';
import { fund } from './screens/fund.js';
import { home } from './screens/home.js';
import { sound } from './sound/sound.js';
import { txPage } from './screens/transaction.js';
import { chains, setBoard, setChains } from './lib/state.js';
import { app } from './lib/ui.js';

const racing = () => document.body.classList.contains('racing');

// Leaving the start page adds a step to the browser history, so the back button returns to it.
const leaveHome = () => {
  if (!history.state?.away) history.pushState({ away: true }, '');
};
const go = {
  home: () => (history.state?.away ? history.back() : home(go)),
  real: (chain, act, how) => {
    leaveHome();
    return fund(chain, act, how, go);
  },
  sim: (chain, act) => {
    leaveHome();
    return checkout(chain, act, go);
  },
};
addEventListener('popstate', () => {
  if (racing()) leaveHome();
  else if (app.querySelector('.screen')) home(go);
});

const mute = document.getElementById('mute');
const showSound = () => {
  mute.textContent = sound.on ? 'Sound on' : 'Sound off';
  mute.setAttribute('aria-pressed', sound.on);
};
mute.onclick = () => {
  sound.toggle();
  showSound();
};
showSound();

function nextChain(step) {
  const all = [...app.querySelectorAll('[data-id]')];
  const now = all.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
  all[(now + step + all.length) % all.length]?.click();
  return all.length > 0;
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || racing() || e.target.matches?.('input')) return;
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (step) {
    if (nextChain(step)) e.preventDefault();
  } else if (e.key.toLowerCase() === 'm') mute.click();
  else if (e.key === 'Escape' && !app.querySelector('.wallet')) app.querySelector('#back:enabled')?.click();
});

// The page also works without the saved results.
const results = fetch('/api/results')
  .then((r) => r.json())
  .then((d) => {
    setBoard(d.chains);
    if (d.dev) setChains([...CHAINS, LOCAL]);
  })
  .catch(() => {});

const asked = new URLSearchParams(location.search);
const hash = asked.get('tx');
if (hash) await results; // only now do we know whether the local chain exists
const chain = chains.find((c) => c.id === Number(asked.get('chain')) && !c.svm && !c.xlm);
if (hash && chain && isHash(chain, hash)) {
  document.getElementById('stage')?.remove();
  txPage(chain, hash);
} else {
  await Promise.race([results, sleep(600)]); // so the start page can show each chain at its usual speed
  go.home();
}
