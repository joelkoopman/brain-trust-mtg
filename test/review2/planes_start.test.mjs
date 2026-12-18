// The starting plane is turned face up, not planeswalked to: "No abilities of that card trigger as a result"
// (Planechase FAQ, "Starting a Planar Magic Game"). Here Littjara starts: no Shapeshifter until the first upkeep.
import { E, A, cards as CARDS, resolveAll, check, report, AN, BOB, CAT, named } from './common.mjs';
const { DB } = CARDS;
for (const [plane, what, test] of [
  ['Littjara', 'one Shapeshifter (upkeep only), not two', g => named(g, 'Shapeshifter').length === 1],
  ['Panopticon', 'first player draws 1 (turn-1 draw) + 1 (Panopticon draw step), not +1 more', null],
  ['Spectrox Mines', 'first player loses 3 once (upkeep) → 37, not 34', g => g.st.players[g.st.turn.active].life === 37],
]) {
  const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = a.seed ?? ((++n) * 7919 + 13); actions.push(a); E.apply(st, a); return st; };
  const decks = ['Counter Blitz', 'Tyranid Swarm', 'Limit Break'];
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat'][i], deck: d, commander: DB.decks[d].commander })), seed: 42, first: 0, auto: true, quick: true, planechase: true });
  const P = st.planes; const id = P.deck.find(i => st.cards[i].name === plane); P.deck = [id, ...P.deck.filter(i => i !== id)];
  const h0 = st.z[0].hand.length;
  decks.forEach((_, i) => act({ t: 'keep', p: i, bottom: [] }));
  const g = { st, act, actions }; resolveAll(g, [true, true, true]); act({ t: 'toStep', p: 0, step: 'main1' }); resolveAll(g, [true, true, true]);
  const trig = st.log.filter(l => l.msg === `${plane}: trigger resolves`).length;
  if (plane === 'Panopticon') check(`starting plane ${plane}: ${what}`, st.z[0].hand.length === h0 + 2, { hand: st.z[0].hand.length, start: h0, log: st.log.slice(0, 14).map(l => l.msg) });
  else check(`starting plane ${plane}: ${what}`, test(g), { triggersResolved: trig, life: st.players.map(p => p.life), log: st.log.slice(4, 14).map(l => l.msg) });
}
process.exit(report() ? 1 : 0);
