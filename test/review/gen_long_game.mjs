// Generate a long random 3-player game's action log (for browser performance checks) → /home/claude/review/work/long_actions.json
import fs from 'fs';
import { E, A, game, resolveAll, defaultAnswer } from '/home/claude/bt-work/test/engine/harness.mjs';
import { def, isType } from '/home/claude/bt-work/app/src/cards.js';
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rnd(4242); const decks = ['The Ruinous Powers', 'Tyranid Swarm', 'Forces of the Imperium'];
const g = game(decks, true, true); const st = g.st;
const ans = d => { const v = defaultAnswer(g, d); if (d.kind === 'resolve' && d.spec.type === 'yesno') return R() < 0.6; return v; };
const settle = () => { for (let k = 0; k < 60; k++) { if (!A.currentDecision(st) && !st.stack.length) return; resolveAll(g, Array(8).fill(ans)); } };
// play many turns with few attacks so the game lasts; add mana taps and small manual actions to mimic real logs
for (let turn = 0; turn < 60 && !st.over; turn++) {
  const p = st.turn.active;
  for (let k = 0; k < 6 && st.turn.step !== 'main1'; k++) { settle(); if (st.turn.step !== 'main1') g.act({ t: 'next', p }); }
  settle();
  const land = st.z[p].hand.find(i => isType(def(st.cards[i]), 'Land')); if (land) { g.act({ t: 'playLand', p, iid: land }); settle(); }
  for (const l of st.bf.filter(i => st.cards[i].ctrl === p && E.isLand(st.cards[i]) && !st.cards[i].tapped).slice(0, 5)) g.act({ t: 'addMana', p, iid: l, color: 'C' });
  g.act({ t: 'clearPool', p });
  const h = st.z[p].hand.filter(i => !isType(def(st.cards[i]), 'Land')); if (h.length) { const iid = h[Math.floor(R() * h.length)]; g.act({ t: 'cast', p, iid, x: /\{X\}/.test(def(st.cards[iid]).cost || '') ? 2 : undefined }); settle(); }
  g.act({ t: 'life', p, target: (p + 1) % 3, delta: -1 });
  for (let k = 0; k < 40 && st.turn.active === p && !st.over; k++) { settle(); if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) { g.act({ t: 'declareAttackers', p, attacks: {} }); settle(); } g.act({ t: 'next', p }); }
}
fs.writeFileSync('/home/claude/review/work/long_actions.json', JSON.stringify(g.actions));
console.log('actions', g.actions.length, 'turns', st.turn.n, 'over', st.over, 'log', st.log.length, 'bf', st.bf.length);
