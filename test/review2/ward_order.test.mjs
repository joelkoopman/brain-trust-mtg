// Ward triggers must go on the stack above the spell that targeted the permanent (and resolve first).
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, zone, logTail } from './common.mjs';
const order = g => g.st.stack.map(s => s.src + ':' + s.kind);
// a) only one legal target: the target is picked as the spell is cast
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian'); for (const n of ['Plains', 'Plains', 'Plains']) put(g, AN, n);
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[pte], {}), 0, 0) }); resolveAll(g, [], { stopWhen: () => true });
  const top = g.st.stack[g.st.stack.length - 1];
  check('ward (single legal target, chosen at cast): the ward trigger is on top of Path to Exile', top && top.kind === 'trigger', order(g));
  resolveAll(g, [false, false]);
  check('ward unpaid → Path to Exile is countered and Bronze Guardian stays', zone(g, bg) === 'battlefield', { bg: zone(g, bg), log: logTail(g, 6) }); }
// b) target chosen in the announce step (two legal targets)
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian'); put(g, CAT, 'Lictor'); for (const n of ['Plains', 'Plains', 'Plains']) put(g, AN, n);
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[pte], {}), 0, 0) });
  const d = A.currentDecision(g.st); if (d && d.kind === 'announce') g.act({ t: 'announce', p: AN, id: d.itemId, tg: [[{ kind: 'card', id: bg }]] });
  const top = g.st.stack[g.st.stack.length - 1];
  check('ward (target chosen when announcing): the ward trigger is on top', top && top.kind === 'trigger', { announced: !!d, stack: order(g) }); }
// c) the UI path: the cast dialog sends the chosen target with the cast action (a.targets)
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian'); put(g, CAT, 'Lictor'); for (const n of ['Plains', 'Plains', 'Plains']) put(g, AN, n);
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, target: bg, targets: [{ kind: 'card', id: bg }], pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[pte], {}), 0, 0) }); resolveAll(g, [], { stopWhen: () => true });
  const top = g.st.stack[g.st.stack.length - 1];
  check('ward (target picked in the cast dialog): the ward trigger is on top', top && top.kind === 'trigger', order(g)); }
process.exit(report() ? 1 : 0);
