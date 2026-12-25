import { E, A, cards, game, find, put, toHand, toGy } from '../../test/engine/harness.mjs';
import fs from 'fs';
const { def, DB } = cards; const T = await import('../../app/src/tips.js'); const AB = await import('../../app/src/able.js'); const B = await import('../../app/src/bot.js');
const { privateSummary } = await (async () => ({}))();
let pass = 0, fail = 0; const ck = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? '✓ ' : '✗ ') + n + (x !== undefined ? '   → ' + JSON.stringify(x) : '')); };
const tx = (g, p, o) => T.tipsFor(g.st, p, o).map(t => t.text);
const untap = g => g.st.bf.forEach(i => { g.st.cards[i].tapped = false; g.st.cards[i].sick = false; });
{ // Goad / must... Yojimbo tax
  const g = game(['Limit Break', 'Scions & Spellcraft', 'Counter Blitz'], true, true); const { st } = g; st.players[1].life = 3; const h = put(g, 0, 'Hellkite Tyrant'); console.log('main1 tips', tx(g, 0)); put(g, 1, 'Hildibrand Manderville // Gentleman\'s Rise'); console.log(tx(g, 0));
  // Tazeem etc
}
{ // Bonders' Enclave without a 4-power creature; Endless Atlas etc conditions; Temple of the False God counted as mana
  const g = game(['Counter Blitz', 'Limit Break'], true, true); const { st } = g; put(g, 0, 'Temple of the False God'); toHand(g, 0, 'Farseek'); ck('mana shown to the advisor does not count Temple of the False God with one land', AB.untappedMana(st, 0) === 0, AB.untappedMana(st, 0)); }
{ // Conqueror's Flail: counter tip on the Flail owner's turn
  const D = Object.entries(DB.decks).find(([, d]) => d.cards.some(c => c[0] === "An Offer You Can't Refuse"))[0]; const g = game(['Limit Break', D], true, true); const { st } = g; const f = put(g, 0, "Conqueror's Flail"), h = put(g, 0, 'Helitrooper'); st.cards[f].attachedTo = h; toHand(g, 1, "An Offer You Can't Refuse"); for (const i of st.z[1].library.slice()) if (def(st.cards[i]).name === 'Island') { E.move(st, i, 'battlefield', { ctrl: 1, quiet: true }); st.cards[i].tapped = false; } const c = toHand(g, 0, 'Harmonize'); g.act({ t: 'cast', p: 0, iid: c }); ck("no counter tip while Conqueror's Flail stops me", !tx(g, 1).some(x => /counter/.test(x)), tx(g, 1)); }
{ // "This spell can't be countered": Altered Ego / Void Rend
  const g = game(['Counter Blitz', 'Scions & Spellcraft'], true, true); const { st } = g; put(g, 0, 'Bane of Progress'); toHand(g, 1, 'Sublime Epiphany'); for (const i of st.z[1].library.slice()) if (/Island/.test(def(st.cards[i]).type)) { E.move(st, i, 'battlefield', { ctrl: 1, quiet: true }); st.cards[i].tapped = false; } let n = E.manaSources(st, 1).length; const c = toHand(g, 0, 'Altered Ego'); g.act({ t: 'cast', p: 0, iid: c, x: 1 }); ck("no 'You can counter' tip for a spell that can't be countered", !tx(g, 1).some(x => /counter/.test(x)), [n, ...tx(g, 1)]); const has = A.getScript; }
{ // damage prevented / danger tip with creatures that can't attack
  const g = game(['Counter Blitz', 'Forces of the Imperium'], true, true); const { st } = g; }
console.log(pass, fail);
