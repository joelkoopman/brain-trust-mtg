import { E, A, cards, game, find, put, toHand, toGy, cast } from '../../test/engine/harness.mjs';
const B = await import('../../app/src/bot.js'); const { def, DB } = cards;
let pass = 0, fail = 0; const ck = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? '✓ ' : '✗ ') + n + (x !== undefined ? '   → ' + JSON.stringify(x) : '')); };
const mk = (decks) => { const g = game(decks, true, true); g.st.players.forEach((p, i) => { p.bot = true; p.style = 'normal'; }); return g; };
const lands = (g, p, n, names) => { let k = 0; for (const i of [...g.st.z[p].library, ...g.st.z[p].hand]) { if (k >= n) break; const d = def(g.st.cards[i]); if (cards.isType(d, 'Land') && (!names || names.test(d.name))) { E.move(g.st, i, 'battlefield', { ctrl: p, quiet: true }); g.st.cards[i].tapped = false; k++; } } return k; };
// run every pending bot decision/pass until the stack is empty
const run = (g, lim = 60) => { const { st } = g; for (let k = 0; k < lim && (st.stack.length || A.currentDecision(st)); k++) { let mv = null, who; const d = A.currentDecision(st); for (const p of d ? [d.who] : st.players.map((_, i) => i)) { mv = B.botMove(st, p, new Set()); if (mv) { who = p; break; } } if (!mv) break; g.act({ ...mv.a, p: who }); } };
const nm = (g, i) => def(g.st.cards[i])?.name;
const crs = (g, p) => g.st.bf.map(i => g.st.cards[i]).filter(c => c.ctrl === p && E.isCreature(g.st, c)).map(c => def(c).name);

{ // Archfiend of Depravity (Revival Trance) at an opponent's end step
  const g = mk(['Counter Blitz', 'Revival Trance']); const { st } = g; put(g, 1, 'Archfiend of Depravity'); for (const n of ['Sunscorch Regent', 'Bane of Progress', 'Generous Patron']) put(g, 0, n);
  g.act({ t: 'endTurn', p: 0 }); run(g); ck('Archfiend of Depravity: the computer keeps two creatures', crs(g, 0).length === 2, crs(g, 0)); }
{ const g = mk(['Limit Break', 'Counter Blitz']); const { st } = g; put(g, 0, 'Hellkite Tyrant'); put(g, 0, 'Helitrooper'); const i = toHand(g, 1, 'Promise of Loyalty'); g.act({ t: 'cast', p: 1, iid: i }); run(g); ck('Promise of Loyalty: the computer keeps its best creature', crs(g, 0)[0] === 'Hellkite Tyrant', crs(g, 0)); }
{ const g = mk(['Counter Blitz', 'Scions & Spellcraft']); const { st } = g; put(g, 1, 'Fandaniel, Telophoroi Ascian'); put(g, 0, 'Chasm Skulker'); let n = 0; for (const i of st.z[1].library.slice()) if (/Instant|Sorcery/.test(def(st.cards[i]).type) && n < 5) { E.move(st, i, 'graveyard'); n++; } st.players[0].life = 8;
  // to player 1's end step
  g.act({ t: 'endTurn', p: 0 }); run(g); for (let k = 0; k < 20 && st.turn.active === 0; k++) { g.act({ t: 'next', p: 0 }); run(g); } g.act({ t: 'endTurn', p: 1 }); run(g); ck('Fandaniel at 8 life with 5 spells in the graveyard: the computer sacrifices instead of dying', !st.players[0].lost, { life: st.players[0].life, why: st.players[0].why, n }); }
{ const g = mk(['Counter Blitz', 'Revival Trance', 'Limit Break']); const { st } = g; st.players[0].life = 4; const h0 = st.z[0].hand.length; const i = toHand(g, 1, 'Snort'); g.act({ t: 'cast', p: 1, iid: i }); run(g); ck('Snort at 4 life with seven cards in hand: the computer says no', !st.players[0].lost, { why: st.players[0].why, handBefore: h0 }); }
{ const g = mk(['Revival Trance', 'Counter Blitz']); const { st } = g; st.players[0].life = 5; for (const i of st.z[0].hand.slice()) E.move(st, i, 'library'); const i = toHand(g, 0, 'Reanimate'); toGy(g, 1, 'Sin, Unending Cataclysm'); lands(g, 0, 6, /Swamp|Command Tower/);
  E.move(st, st.z[0].command[0], 'library', { noCmdRedirect: true }); const mv = B.botMove(st, 0, new Set([...st.z[0].hand].filter(x => def(st.cards[x]).type.includes('Land')))); g.act({ ...mv.a, p: 0 }); run(g); ck('Reanimate at 5 life with a mana value 7 target: the computer does not kill itself', !st.players[0].lost, { mv: mv.a.t + ' ' + nm(g, mv.a.iid), life: st.players[0].life }); }
{ // Sanctum of Serra
  const g = mk(['Counter Blitz', 'Limit Break']); const v = B.answerDecision(g.st, 0, { kind: 'resolve', spec: { type: 'yesno', prompt: 'Sanctum of Serra: have your life total become 20?' } }); ck('Sanctum of Serra at 40 life: the computer says no', v === false, v); }
{ // Limit Break tiers
  const g = mk(['Counter Blitz', 'Limit Break']); const { st } = g; for (const i of st.z[0].hand.slice()) E.move(st, i, 'library'); g.act({ t: 'endTurn', p: 0 }); for (let k = 0; k < 20 && !(st.turn.active === 1 && st.turn.step === 'main1'); k++) { g.act({ t: 'next', p: st.turn.active }); run(g); }
  for (const i of st.z[1].hand.slice()) E.move(st, i, 'library'); const i = toHand(g, 1, "Cloud's Limit Break"); st.bf.slice().forEach(b => { if (E.isLand(st.cards[b])) E.move(st, b, 'library'); }); lands(g, 1, 2, /^Plains$/); const t = put(g, 0, 'Bane of Progress'); st.cards[t].tapped = true; const t2 = put(g, 0, 'Sunscorch Regent'); st.cards[t2].tapped = true;
  const mine = put(g, 1, 'Helitrooper'); 
  st.cards[t].counters['shield'] = 0; E.kwOf(st, st.cards[t]);
  // make single targets illegal: hexproof
  st.cards[t].eot.push({ kw: ['hexproof'] }); st.cards[t2].eot.push({ kw: ['hexproof'] });
  const mv = B.botMove(st, 1, new Set()); if (mv.a.t === 'cast') { g.act({ ...mv.a, p: 1 }); run(g); }
  ck("Cloud's Limit Break: the computer doesn't get Omnislash (+{3}{W}) with two lands", crs(g, 0).length === 2, { mv: mv.a.t, left: crs(g, 0), log: st.log.slice(-4).map(l => l.msg) }); }
{ // stale onAdventure
  const D = Object.entries(DB.decks).find(([, d]) => d.cards.some(c => c[0].startsWith('Murderous Rider')))[0]; const g = mk([D, 'Counter Blitz']); const { st } = g; const r = find(g, 0, 'Murderous Rider // Swift End'); if (st.cards[r].zone !== 'hand') E.move(st, r, 'hand'); const v = put(g, 1, 'Generous Patron');
  g.act({ t: 'cast', p: 0, iid: r, face: 1 }); run(g); ck('(setup) Rider is on an adventure', st.cards[r].zone === 'exile' && st.cards[r].onAdventure); g.act({ t: 'cast', p: 0, iid: r, face: 0 }); run(g); ck('(setup) Rider on the battlefield', st.cards[r].zone === 'battlefield');
  put(g, 1, 'Bane of Progress'); const pth = toHand(g, 1, 'Path to Exile'); g.act({ t: 'cast', p: 1, iid: pth }); { const d = A.currentDecision(st); if (d?.who === 1) g.act({ t: 'announce', p: 1, id: d.itemId, tg: [[{ kind: 'card', id: r }]] }); } run(g); ck('(setup) Path exiled Rider', st.cards[r].zone === 'exile'); lands(g, 0, 8);
  const seen = new Set([...st.z[0].hand, ...st.z[0].command]); const mv = B.botMove(st, 0, seen); ck('the computer cannot recast a creature that was exiled by Path to Exile', !(mv?.a.t === 'cast' && mv.a.iid === r), mv?.a.t + ' ' + nm(g, mv?.a.iid)); }
{ // Conqueror's Flail
  const D = Object.entries(DB.decks).find(([, d]) => d.cards.some(c => c[0] === "An Offer You Can't Refuse"))[0]; const g = mk(['Limit Break', D]); const { st } = g; const f = put(g, 0, "Conqueror's Flail"), h = put(g, 0, 'Helitrooper'); st.cards[f].attachedTo = h; st.players[1].style = 'timid'; toHand(g, 1, "An Offer You Can't Refuse"); lands(g, 1, 8, /Island|Command Tower/); const c = toHand(g, 0, 'Harmonize'); g.act({ t: 'cast', p: 0, iid: c }); const mv = B.botMove(st, 1, new Set()); ck("Conqueror's Flail attached on my turn: the computer can't counter my spell", mv?.a.t === 'pass', mv?.a.t + ' ' + (nm(g, mv?.a.iid) || '')); }
{ // Big Score / Laughing Mad additional cost
  for (const n of ['Big Score', 'Laughing Mad']) { const g = mk(['Revival Trance', 'Counter Blitz']); const { st } = g; const i = toHand(g, 0, n); const h = st.z[0].hand.length; g.act({ t: 'cast', p: 0, iid: i }); run(g); ck(`${n}: discarding a card is part of the cost (hand ${h} → ${h - 1 - 1 + 2})`, st.z[0].hand.length === h, st.z[0].hand.length); } }
console.log(`${pass} passed, ${fail} failed`);
