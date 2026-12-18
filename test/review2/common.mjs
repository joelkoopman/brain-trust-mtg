// Shared helpers for this review's repro tests (engine in /home/claude/review2/repo).
export * from '../engine/harness.mjs';
import { E, A, cards as CARDS, resolveAll, check } from '../engine/harness.mjs';
const { DB } = CARDS;
export const AN = 0, BOB = 1, CAT = 2, DAN = 3;
export const T = (kind, id) => ({ kind, id });
export const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
export const zone = (g, i) => g.st.cards[i]?.zone;
export const life = (g, p) => g.st.players[p].life;
export const hand = (g, p = 0) => g.st.z[p].hand.length;
export const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
export const P = (g, i) => E.pt(g.st, g.st.cards[i]);
export const kw = (g, i) => E.kwOf(g.st, g.st.cards[i]);
export const mv = (g, i, to, p = 0, extra = {}) => g.act({ t: 'move', p, iids: [i], to, ...extra });
export function goTo(g, step, answers = []) { for (let k = 0; k < 60 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
export function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 80 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
export function attack(g, attacks, answers = [], blocks = {}) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (let k = 0; k < 6 && g.st.turn.step === 'damage'; k++) { g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); } }
export const toTop = (g, p, name) => { const lib = g.st.z[p].library; const i = lib.find(x => CARDS.def(g.st.cards[x]).name === name); if (!i) throw new Error('not in library ' + name); lib.splice(lib.indexOf(i), 1); lib.push(i); return i; };
export const logTail = (g, n = 10) => g.st.log.slice(-n).map(l => l.msg);
// planechase game
export function pcGame(decks = ['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], auto = true) {
  const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = a.seed ?? ((++n) * 7919 + 13); actions.push(a); E.apply(st, a); return st; };
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat', 'Dan'][i], deck: d, commander: DB.decks[d].commander })), seed: 42, first: 0, auto, quick: false, planechase: true });
  decks.forEach((_, i) => act({ t: 'keep', p: i, bottom: [] }));
  const g = { st, act, actions }; resolveAll(g); act({ t: 'toStep', p: 0, step: 'main1' }); resolveAll(g); return g;
}
export const seedFor = res => { for (let s = 1; s < 5000; s++) { const r = Math.floor(E.rng(s)() * 6); if ((res === 'planeswalk' && r === 0) || (res === 'chaos' && r === 1) || (res === 'blank' && r > 1)) return s; } };
export const setPlane = (g, name) => { const P = g.st.planes; const id = Object.values(g.st.cards).find(c => c.name === name && /^plan/.test(c.zone)).iid; if (P.cur) { g.st.cards[P.cur].zone = 'planar'; P.deck.push(P.cur); } P.deck = P.deck.filter(x => x !== id); P.cur = id; g.st.cards[id].zone = 'plane'; g.st.cards[id].counters = {}; return id; };
export const chaos = (g, p = 0) => g.act({ t: 'planarRoll', p, seed: seedFor('chaos') });
