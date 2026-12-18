// Mana value of an X spell on the stack includes X (CR 202.3e). Y'shtola ("noncreature spell with mana value 3 or greater")
// and G'raha Tia ("pay X life, where X is that spell's mana value") should see it.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, zone, logTail, named } from './common.mjs';
const G = () => game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']);
{ const g = G(); const y = g.st.z[AN].command[0]; E.move(g.st, y, 'battlefield', { ctrl: AN, quiet: true });
  for (const n of ['Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp']) put(g, AN, n);
  const ex = toHand(g, AN, 'Exsanguinate'); const l0 = g.st.players[BOB].life;
  g.act({ t: 'cast', p: AN, iid: ex, x: 3, pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[ex], {}), 3, 0) }); resolveAll(g);
  // Exsanguinate X=3 (MV 5): Bob loses 3; Y'shtola should add 2 more
  check("Y'shtola triggers on Exsanguinate with X=3 (mana value 5): Bob takes 2 + loses 3", g.st.players[BOB].life === l0 - 5, { bob: g.st.players[BOB].life, log: logTail(g, 6) }); }
{ const g = G(); put(g, AN, "G'raha Tia, Scion Reborn"); for (const n of ['Plains', 'Plains', 'Plains', 'Plains']) put(g, AN, n);
  const ch = toHand(g, AN, 'Champions from Beyond'); const seen = [];
  g.act({ t: 'cast', p: AN, iid: ch, x: 2, pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[ch], {}), 2, 0) }); resolveAll(g, Array(5).fill(d => { seen.push(d.spec.prompt); return d.spec.type === 'yesno' ? true : undefined; }));
  check("G'raha Tia on Champions from Beyond X=2 (mana value 4): pay 4 life for a Hero with four counters", seen.some(p => /pay 4 life/.test(p || '')), seen); }
// adventure halves: Swift End is a noncreature spell with mana value 3
{ const g = G(); const y = g.st.z[AN].command[0]; E.move(g.st, y, 'battlefield', { ctrl: AN, quiet: true }); const v = put(g, BOB, 'Lictor');
  for (const n of ['Swamp', 'Swamp', 'Swamp']) put(g, AN, n); const r = toHand(g, AN, 'Murderous Rider // Swift End'); const l0 = g.st.players[BOB].life;
  g.act({ t: 'cast', p: AN, iid: r, face: 1, pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[r], { face: 1 }), 0, 0) }); resolveAll(g, [{ tg: [[{ kind: 'card', id: v }]] }]);
  check("Y'shtola triggers on Swift End (adventure, mana value 3): 2 damage to each opponent", g.st.players[BOB].life === l0 - 2, { bob: g.st.players[BOB].life, log: logTail(g, 6) }); }
process.exit(report() ? 1 : 0);
