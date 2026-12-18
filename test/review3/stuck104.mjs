// Reproduce botsim game 104 (SEATS=4, MAXTURNS=120) and show the stuck announce.
process.env.SEATS = '4'; process.env.MAXTURNS = '120';
import { E, A, cards } from '../engine/harness.mjs';
const { playBotGame } = await import('../engine/botsim.mjs');
const { def } = cards;
const ALL = ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft', 'Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'];
const gi = 104; const decks = Array.from({ length: 4 }, (_, k) => ALL[(gi * 3 + k * 5) % ALL.length]);
const r = playBotGame(decks, 1000 + gi); const st = r.st;
console.log('stuck:', r.stuck);
console.log('stack:', st.stack.map(s => ({ id: s.id, kind: s.kind, src: s.src, label: s.label, ctrl: s.ctrl, sc: s.sc, tg: s.tg, targets: s.targets, x: s.x, free: s.free })));
const d = A.currentDecision(st); console.log('decision:', d && { kind: d.kind, who: d.who, step: d.step, itemId: d.itemId, spec: JSON.stringify(d.spec).slice(0, 600) });
console.log('c38:', def(st.cards.c38).name, st.cards.c38.zone, 'ctrl', st.cards.c38.ctrl, 'protection', JSON.stringify(E.protectionOf(st, st.cards.c38)));
console.log('log tail:', st.log.slice(-14).map(l => l.msg));
// try the announce by hand and see what happens
const it = st.stack.find(s => s.id === d?.itemId);
const before = JSON.stringify([st.stack, st.decision]);
E.apply(st, { t: 'announce', p: d.who, id: d.itemId, tg: [[{ kind: 'card', id: 'c38' }]], seed: 1 });
console.log('changed after announce:', JSON.stringify([st.stack, st.decision]) !== before, st.log.slice(-3).map(l => l.msg));
