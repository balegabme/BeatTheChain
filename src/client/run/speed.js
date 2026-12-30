// How long things usually take on a chain, from saved runs where there are any.
import { blockMs } from '../../chains/engine.js';
import { paceOf } from '../../chains/util.js';
import { stats } from '../lib/state.js';

const measured = (c, act) => stats(c.id, act).medianMs ?? stats(c.id, 'send').medianMs;
export const usual = (c, act) => measured(c, act) ?? c.blockMs ?? 1000;
/** The time from one send to the next, when a confirmation takes `ms`. */
export const roundMs = (c, act, ms = usual(c, act)) => Math.max(ms, paceOf(c, act));
/** How often the picture seals a block. On fast chains that is once per confirmation. */
export const rhythm = (c, act, ms) => roundMs(c, act, c.beatMs ?? ms);
/** The wait a simulated run copies: the measured one, or the time between blocks where nobody has run yet. */
export const stepOf = async (c, act) => (act !== 'hits' && stats(c.id, act).medianMs) || blockMs(c);
