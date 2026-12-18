// Shared helpers for review repro tests. Uses the engine in the review copy (same source as branch v2/main).
export * from '/home/claude/bt-work/test/engine/harness.mjs';
import { E, A, cards as CARDS, resolveAll } from '/home/claude/bt-work/test/engine/harness.mjs';
export const AN = 0, BOB = 1, CAT = 2;
export const T = (kind, id) => ({ kind, id });
export const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
export const zone = (g, i) => g.st.cards[i]?.zone;
export const life = (g, p) => g.st.players[p].life;
export const hand = (g, p = 0) => g.st.z[p].hand.length;
export const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
export const P = (g, i) => E.pt(g.st, g.st.cards[i]);
export const kw = (g, i) => E.kwOf(g.st, g.st.cards[i]);
export const mv = (g, i, to, p = 0, extra = {}) => g.act({ t: 'move', p, iids: [i], to, ...extra });
export function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
export function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
export function attack(g, attacks, answers = [], blocks = {}) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (let k = 0; k < 6 && g.st.turn.step === 'damage'; k++) { g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); } }
export const toTop = (g, p, name) => { const lib = g.st.z[p].library; const i = lib.find(x => CARDS.def(g.st.cards[x]).name === name); if (!i) throw new Error('not in library ' + name); lib.splice(lib.indexOf(i), 1); lib.push(i); return i; };
export const logTail = (g, n = 10) => g.st.log.slice(-n).map(l => l.msg);
