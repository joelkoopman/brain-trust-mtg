// Counter Blitz sample checks against Oracle text.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, named, P, kw, find } from './common.mjs';
const { def } = CARDS;
const G = () => game(['Counter Blitz', 'Tyranid Swarm', 'Limit Break']);
// Luminous Broodmoth: only creatures WITHOUT flying come back
{ const g = G(); put(g, AN, 'Luminous Broodmoth'); const f = put(g, AN, 'Lord Jyscal Guado'); // 2/1 flier
  g.act({ t: 'move', p: AN, iids: [f], to: 'graveyard', verb: 'destroys' }); resolveAll(g);
  check('Luminous Broodmoth: a creature WITH flying (Lord Jyscal Guado) that dies stays in the graveyard', zone(g, f) === 'graveyard', { zone: zone(g, f), log: logTail(g, 4) }); }
{ const g = G(); put(g, AN, 'Luminous Broodmoth'); const c = put(g, AN, 'Chocobo Knights');
  g.act({ t: 'move', p: AN, iids: [c], to: 'graveyard', verb: 'destroys' }); resolveAll(g);
  check('Luminous Broodmoth: Chocobo Knights returns with a flying counter', zone(g, c) === 'battlefield' && kw(g, c).has('flying'), zone(g, c));
  g.act({ t: 'move', p: AN, iids: [c], to: 'graveyard', verb: 'destroys' }); resolveAll(g);
  check('Luminous Broodmoth: the second time (it has flying from the counter) it stays dead', zone(g, c) === 'graveyard', { zone: zone(g, c), log: logTail(g, 4) }); }
process.exit(report() ? 1 : 0);
