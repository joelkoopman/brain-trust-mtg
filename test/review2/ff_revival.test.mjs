// Revival Trance sample checks.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, zone, logTail, attack, named } from './common.mjs';
const G = () => game(['Revival Trance', 'Tyranid Swarm', 'Limit Break']);
// Setzer: "Whenever a VEHICLE you control deals combat damage to a player, flip a coin."
{ const g = G(); put(g, AN, 'Setzer, Wandering Gambler'); const c = put(g, AN, 'Mog, Moogle Warrior');
  attack(g, { [c]: BOB });
  const flips = g.st.log.filter(l => /flips a coin/.test(l.msg)).length;
  check('Setzer: a non-Vehicle creature (Mog) hitting a player does not flip a coin', flips === 0, { flips, log: logTail(g, 6) }); }
process.exit(report() ? 1 : 0);
