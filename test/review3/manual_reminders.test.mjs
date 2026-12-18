// With automation off, plane abilities that trigger on creatures, lands, casts and combat damage put a reminder on the stack.
import { E, A, cards as CARDS, put, toHand, check, report } from '../engine/harness.mjs';
const { DB } = CARDS;
function game() { const st = E.newState(); const actions = []; let n = 0; const act = a => { a.seed = a.seed ?? ((++n) * 7919 + 13); actions.push(a); E.apply(st, a); return st; };
  act({ t: 'setup', p: 0, seats: ['Counter Blitz', 'Tyranid Swarm', 'Limit Break'].map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat'][i], deck: d, commander: DB.decks[d].commander })), seed: 42, first: 0, auto: false, planechase: true });
  [0, 1, 2].forEach(i => act({ t: 'keep', p: i, bottom: [] })); act({ t: 'toStep', p: 0, step: 'main1' }); st.stack.length = 0; return { st, act, actions }; }
const setPlane = (g, name) => { const P = g.st.planes; const id = Object.values(g.st.cards).find(c => c.name === name && /^plan/.test(c.zone)).iid; if (P.cur) { g.st.cards[P.cur].zone = 'planar'; P.deck.push(P.cur); } P.deck = P.deck.filter(x => x !== id); P.cur = id; g.st.cards[id].zone = 'plane'; };
const top = g => g.st.stack.at(-1);
{ const g = game(); setPlane(g, 'Goldmeadow'); g.act({ t: 'playLand', p: 0, iid: toHand(g, 0, 'Forest') }); check('by hand: Goldmeadow reminder when a land enters', top(g) && top(g).src === 'Goldmeadow', top(g)); }
{ const g = game(); setPlane(g, 'Takenuma'); const b = put(g, 1, 'Biophagus'); g.act({ t: 'move', p: 1, iids: [b], to: 'graveyard' }); check('by hand: Takenuma reminder when a creature leaves', top(g) && top(g).src === 'Takenuma', top(g)); }
{ const g = game(); setPlane(g, 'Fields of Summer'); g.act({ t: 'cast', p: 0, iid: toHand(g, 0, 'Path to Exile') }); check('by hand: Fields of Summer reminder on a cast', g.st.stack.some(s => s.src === 'Fields of Summer')); }
{ const g = game(); setPlane(g, 'Isle of Vesuva'); g.act({ t: 'move', p: 0, iids: [toHand(g, 0, 'Fathom Mage')], to: 'battlefield' }); check('by hand: Isle of Vesuva reminder when a creature enters', top(g) && top(g).src === 'Isle of Vesuva', top(g)); }
process.exit(report() ? 1 : 0);
