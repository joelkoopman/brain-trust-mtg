// Kefka, Dancing Mad casts two exiled spells at once: both get the same stack id (castFree's sfx is 'f' + trigger id),
// so the second spell's target can't be chosen and the game stops (found by botsim SEATS=4 MAXTURNS=120 game 104).
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, zone, logTail, goTo } from './common.mjs';
const { def } = CARDS;
const g = game(['Revival Trance', 'Counter Blitz', 'Scions & Spellcraft']); put(g, AN, 'Kefka, Dancing Mad');
const vic1 = put(g, BOB, 'Gyre Sage'); const vic2 = put(g, CAT, 'Hraesvelgr of the First Brood');
const pte = toGy(g, BOB, 'Path to Exile'); const stp = toGy(g, CAT, 'Swords to Plowshares'); // the only card in each graveyard, so the random picks are forced
goTo(g, 'end');
for (const i of E.alive(g.st)) if (!A.currentDecision(g.st)) g.act({ t: 'pass', p: i });
const d = A.currentDecision(g.st);
check('Kefka offers both exiled spells', d && d.spec.options.length === 2, d && d.spec);
g.act({ t: 'choose', p: AN, v: d.spec.options });
const ids = g.st.stack.map(s => s.id);
check('the two spells cast by Kefka have different stack ids', new Set(ids).size === ids.length, g.st.stack.map(s => `${s.src}:${s.id}`));
const d2 = A.currentDecision(g.st); const top = g.st.stack[g.st.stack.length - 1];
if (d2 && d2.kind === 'announce') { const opt = d2.spec.groups[0].options[0]; g.act({ t: 'announce', p: d2.who, id: d2.itemId, tg: [[{ kind: opt.kind, id: opt.id }]] }); }
const d3 = A.currentDecision(g.st);
check("choosing the top spell's target works (the game can go on)", !(d3 && d2 && d3.itemId === d2.itemId && d3.spec.groups?.[0]?.prompt === d2.spec.groups?.[0]?.prompt && !g.st.stack.find(s => s === top)?.tg), { before: d2 && d2.spec.groups?.[0]?.prompt, after: d3 && d3.spec.groups?.[0]?.prompt, topTg: top && top.tg });
process.exit(report() ? 1 : 0);
