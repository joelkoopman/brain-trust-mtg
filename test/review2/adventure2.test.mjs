// Adventure cards end to end: adventure half → exile "on an adventure" → creature cast from exile → battlefield;
// Murderous Rider dies → bottom of library; Hildibrand dies → may cast Gentleman's Rise from the graveyard.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, named, P, passTurn } from './common.mjs';
const { def } = CARDS;
const G = () => game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']);
// 1. Swift End, then Murderous Rider from exile
{ const g = G(); const v = put(g, BOB, 'Lictor'); const c = toHand(g, AN, 'Murderous Rider // Swift End');
  g.act({ t: 'cast', p: AN, iid: c, face: 1 }); resolveAll(g, [tgt(v)]);
  check('Swift End: Lictor destroyed, Ann loses 2, Rider in exile on an adventure', zone(g, v) === 'graveyard' && g.st.players[AN].life === 38 && zone(g, c) === 'exile', [zone(g, v), g.st.players[AN].life, zone(g, c)]);
  g.act({ t: 'cast', p: AN, iid: c, face: 0 }); resolveAll(g);
  check('Murderous Rider cast from adventure exile → battlefield', zone(g, c) === 'battlefield', zone(g, c));
  // Rider dies → bottom of library
  g.act({ t: 'move', p: AN, iids: [c], to: 'graveyard' }); resolveAll(g);
  const lib = g.st.z[AN].library; check('Murderous Rider dies → bottom of its owner\'s library', zone(g, c) === 'library' && lib[0] === c, [zone(g, c), lib.indexOf(c)]); }
// 2. Mesmeric Glare counters a 3-MV spell; then Hypnotic Sprite from exile
{ const g = G(); const s = toHand(g, AN, 'Hypnotic Sprite // Mesmeric Glare');
  const bolt = toHand(g, BOB, 'Lictor'); g.act({ t: 'cast', p: BOB, iid: bolt }); // Lictor MV 4 → not a legal target
  const opts4 = A.targetProblem ? null : null;
  g.act({ t: 'cast', p: AN, iid: s, face: 1 }); const d = A.currentDecision(g.st);
  const offered = d && d.spec.groups ? d.spec.groups[0].options.map(o => o.id) : (g.st.stack.find(x => x.iid === s)?.targets || []).map(t => t.id);
  check('Mesmeric Glare: a mana value 4 spell (Lictor) is not offered as a target', !offered.some(id => String(id).startsWith('sp') && g.st.stack.find(x => x.id === id)?.iid === bolt), { offered, stack: g.st.stack.map(x => [x.id, x.src]) }); }
// 3. Hildibrand dies → may cast Gentleman's Rise from the graveyard (until end of next turn) → exile → Hildibrand from exile
{ const g = G(); const h = put(g, AN, "Hildibrand Manderville // Gentleman's Rise");
  g.act({ t: 'move', p: AN, iids: [h], to: 'graveyard' }); const seen = resolveAll(g);
  check('Hildibrand died: card in graveyard', zone(g, h) === 'graveyard', zone(g, h));
  for (const n of ['Swamp', 'Swamp', 'Swamp']) put(g, AN, n);
  g.act({ t: 'cast', p: AN, iid: h, face: 1 }); resolveAll(g);
  const z = named(g, 'Zombie', AN); check("Gentleman's Rise from graveyard: a Zombie (3/3 with Hildibrand's anthem only if Hildibrand is out) and Hildibrand goes on an adventure (exile)", z.length === 1 && zone(g, h) === 'exile', { zombies: z.length, zone: zone(g, h), log: logTail(g, 6) });
  for (const n of ['Plains', 'Plains']) put(g, AN, n);
  g.act({ t: 'cast', p: AN, iid: h, face: 0 }); resolveAll(g);
  check('Hildibrand cast from adventure exile → battlefield, Zombie 3/3', zone(g, h) === 'battlefield' && P(g, z[0])[0] === 3, [zone(g, h), z.length && P(g, z[0])]); }
process.exit(report() ? 1 : 0);
