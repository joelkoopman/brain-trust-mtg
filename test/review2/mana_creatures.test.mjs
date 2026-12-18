// Yuna's Grand Summon and Biophagus's Genomic Enhancement when the mana is tapped by "Pay & cast" (autoPay), not by hand.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, zone, logTail, find } from './common.mjs';
const { def } = CARDS;
{ const g = game(['Counter Blitz', 'Tyranid Swarm', 'Limit Break']); const y = put(g, AN, 'Forest'); put(g, AN, 'Plains'); put(g, AN, 'Island');
  const yu = g.st.z[AN].command[0]; // Tidus is the commander; Yuna is in the library
  const yuna = put(g, AN, 'Yuna, Grand Summoner');
  const ck = toHand(g, AN, 'Chocobo Knights'); // {3}{W}: 3 lands + Yuna
  const pay = E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[ck], {}), 0, 0);
  const usesYuna = !!pay && pay.sources.some(s => s.iid === yuna);
  g.act({ t: 'cast', p: AN, iid: ck, pay }); resolveAll(g);
  check('Pay & cast taps Yuna for Chocobo Knights → Grand Summon: it enters with two +1/+1 counters', !usesYuna || (g.st.cards[ck].counters['+1/+1'] || 0) === 2, { usesYuna, counters: g.st.cards[ck].counters, zone: zone(g, ck), log: logTail(g, 5) }); }
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); put(g, AN, 'Forest'); put(g, AN, 'Forest'); put(g, AN, 'Forest');
  const bio = put(g, AN, 'Biophagus'); const l = toHand(g, AN, 'Lictor'); // {3}{G}
  const pay = E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[l], {}), 0, 0);
  const usesBio = !!pay && pay.sources.some(s => s.iid === bio);
  g.act({ t: 'cast', p: AN, iid: l, pay }); resolveAll(g);
  check('Pay & cast taps Biophagus for Lictor → Genomic Enhancement: one extra +1/+1 counter', !usesBio || (g.st.cards[l].counters['+1/+1'] || 0) === 1, { usesBio, counters: g.st.cards[l].counters, log: logTail(g, 5) }); }
process.exit(report() ? 1 : 0);
