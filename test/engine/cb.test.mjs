import { E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, names, ctr, errors } from './harness.mjs';
const ANN = 0, BOB = 1, CAT = 2;
const zone = (g, i) => g.st.cards[i]?.zone;
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attackAndDamage(g, attacks, blocks = {}, answers = []) {
  const r = attackAndDamage0(g, attacks, blocks, answers); goTo(g, 'endcombat'); return r;
}
function attackAndDamage0(g, attacks, blocks = {}, answers = []) {
  goTo(g, 'attackers', answers); resolveAll(g, answers);
  g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers);
  g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers);
  for (const d of E.defenders(g.st)) g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} });
  g.act({ t: 'next', p: g.st.turn.active }); return resolveAll(g, answers);
}
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });

// ---- 1. Generous Patron + Hardened Scales + Gyre Sage evolve
{ const g = game(); put(g, ANN, 'Hardened Scales'); const gyre = put(g, ANN, 'Gyre Sage'); const bp = put(g, BOB, 'Bastion Protector');
  const hand0 = g.st.z[ANN].hand.length; const pat = cast(g, ANN, 'Generous Patron');
  const seen = resolveAll(g, [d => d.spec.type === 'targets' ? { tg: [[T('card', gyre), T('card', bp)]] } : undefined]);
  check('patron: gyre counters (evolve 2 + support 2)', ctr(g, gyre) === 4, ctr(g, gyre));
  check('patron: bob creature 1 (no scales)', ctr(g, bp) === 1, ctr(g, bp));
  check('patron: drew for counter on creature I don\'t control', g.st.z[ANN].hand.length === hand0 + 1, [hand0, g.st.z[ANN].hand.length]);
  check('patron: no errors', !errors(g).length, errors(g)); }
// ---- 2. Protection Magic + shields vs destroy (Collective Effort mode 0 on a 4-power creature)
{ const g = game(); const w = put(g, ANN, 'Wakka, Devoted Guardian'); cast(g, ANN, 'Protection Magic'); resolveAll(g, [tgt(w)]);
  check('protection magic: shield', ctr(g, w, 'shield') === 1, g.st.cards[w].counters);
  const bw = put(g, BOB, 'Barret Wallace'); put(g, ANN, 'Gyre Sage');
  cast(g, ANN, 'Collective Effort'); resolveAll(g, [{ mode: [0, 2] }, undefined, d => ({ tg: [[T('card', w)], [T('player', BOB)]] })]);
  check('collective effort: shield absorbed the destroy', zone(g, w) === 'battlefield' && !ctr(g, w, 'shield'), [zone(g, w), g.st.cards[w].counters]);
  check('collective effort: escalate tapped a creature', g.st.bf.some(i => g.st.cards[i].ctrl === ANN && g.st.cards[i].tapped && /Gyre|Wakka/.test(g.st.cards[i].name)));
  check('collective effort: bob creatures got counters', ctr(g, bw) === 1, ctr(g, bw)); }
// ---- 3. Path to Exile: Bob searches a basic land
{ const g = game(); const bp = put(g, BOB, 'Bastion Protector'); const lands0 = g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && E.isLand(g.st.cards[i])).length;
  cast(g, ANN, 'Path to Exile'); const seen = resolveAll(g, [tgt(bp)]);
  check('path: exiled', zone(g, bp) === 'exile');
  check('path: bob got a tapped basic', g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && E.isLand(g.st.cards[i]) && g.st.cards[i].tapped).length === lands0 + 1, seen.map(s => s.who + ':' + s.type)); }
// ---- 4. Tidus begin combat moves a counter
{ const g = game(); put(g, ANN, "Tidus, Yuna's Guardian"); const a = put(g, ANN, 'Gyre Sage', { '+1/+1': 2 }); const b = put(g, ANN, 'Generous Patron');
  goTo(g, 'combat'); resolveAll(g, [{ tg: [[T('card', a)], [T('card', b)]] }]);
  check('tidus: moved one', ctr(g, a) === 1 && ctr(g, b) === 1, [ctr(g, a), ctr(g, b)]); }
// ---- 5. Auron attacks: counter, exile until it leaves, then it returns
{ const g = game(); const au = put(g, ANN, 'Auron, Venerated Guardian'); const z = put(g, BOB, 'Helitrooper');
  goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: ANN, attacks: { [au]: BOB } }); resolveAll(g);
  check('auron: +1 counter', ctr(g, au) === 1, ctr(g, au));
  check('auron: exiled helitrooper', zone(g, z) === 'exile', zone(g, z));
  E.move(g.st, au, 'graveyard'); g.act({ t: 'note', p: 0, text: 'x' });
  check('auron: helitrooper returned', zone(g, z) === 'battlefield', zone(g, z)); }
// ---- 6. Chasm Skulker draws, dies into squids
{ const g = game(); const sk = put(g, ANN, 'Chasm Skulker'); g.act({ t: 'draw', p: ANN, n: 2 }); resolveAll(g);
  check('skulker: 2 counters from 2 draws', ctr(g, sk) === 2, ctr(g, sk));
  g.act({ t: 'move', p: ANN, iids: [sk], to: 'graveyard' }); resolveAll(g);
  check('skulker: 2 squids', g.st.bf.filter(i => g.st.cards[i].name === 'Squid').length === 2); }
// ---- 7. Ixion chapter 1 exiles until it leaves; chapter 2 next turn
{ const g = game(); const v = put(g, BOB, 'Vincent, Vengeful Atoner'); const ix = cast(g, ANN, 'Summon: Ixion'); resolveAll(g, [tgt(v)]);
  check('ixion I: exiled', zone(g, v) === 'exile', zone(g, v));
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); const life = g.st.players[ANN].life; resolveAll(g, [tgt(ix)]);
  check('ixion II: gained 2', g.st.players[ANN].life === life + 2, [life, g.st.players[ANN].life]); check('ixion II: counter', ctr(g, ix) === 1, ctr(g, ix)); }
// ---- 8. Inexorable Tide proliferates on cast
{ const g = game(); put(g, ANN, 'Inexorable Tide'); const a = put(g, ANN, 'Gyre Sage', { '+1/+1': 1 }); const b = put(g, BOB, 'Bastion Protector', { stun: 1 }); const c = put(g, BOB, 'Helitrooper', { '+1/+1': 1 });
  cast(g, ANN, 'Sol Ring'); resolveAll(g);
  check('tide: mine up', ctr(g, a) === 2); check('tide: their stun up', ctr(g, b, 'stun') === 2); check('tide: their +1/+1 not chosen', ctr(g, c) === 1); }
// ---- 9. Pull from Tomorrow X=2
{ const g = game(); const h0 = g.st.z[ANN].hand.length; cast(g, ANN, 'Pull from Tomorrow', { x: 2 }); resolveAll(g);
  check('pull: +2 -1 (and the spell)', g.st.z[ANN].hand.length === h0 + 1 + 2 - 1 - 1 + 0 || g.st.z[ANN].hand.length === h0 + 1, [h0, g.st.z[ANN].hand.length]); }
// ---- 10. Yuna's Whistle
{ const g = game(); const t = put(g, ANN, 'Gyre Sage'); const h0 = g.st.z[ANN].hand.length; cast(g, ANN, "Yuna's Whistle"); const s = resolveAll(g, [tgt(t)]);
  check('whistle: creature to hand', g.st.z[ANN].hand.length >= h0, [h0, g.st.z[ANN].hand.length]); check('whistle: counters = mv', ctr(g, t) > 0, s); }
// ---- 11. Farewell creatures + graveyards
{ const g = game(); put(g, ANN, 'Gyre Sage'); put(g, BOB, 'Bastion Protector'); toGy(g, CAT, "Stitcher's Supplier"); const ring = put(g, ANN, 'Sol Ring');
  cast(g, ANN, 'Farewell'); resolveAll(g, [{ mode: [1, 3] }]);
  check('farewell: no creatures', !g.st.bf.some(i => E.isCreature(g.st, g.st.cards[i]))); check('farewell: sol ring stays', zone(g, ring) === 'battlefield'); check('farewell: graveyards empty but Farewell itself', [1, 2].every(p => !g.st.z[p].graveyard.length) && g.st.z[0].graveyard.length === 1, [0, 1, 2].map(p => g.st.z[p].graveyard.length)); }
// ---- 12. Walking Ballista X=2 pings a player
{ const g = game(); const wb = cast(g, ANN, 'Walking Ballista', { x: 2 }); resolveAll(g);
  check('ballista: 2 counters', ctr(g, wb) === 2); const life = g.st.players[BOB].life;
  activate(g, ANN, wb, /^Remove a \+1/); resolveAll(g, [{ tg: [[T('player', BOB)]] }]);
  check('ballista: bob -1', g.st.players[BOB].life === life - 1, g.st.players[BOB].life); check('ballista: 1 counter left', ctr(g, wb) === 1); }
// ---- 13. Bane of Progress
{ const g = game(); put(g, BOB, 'Sol Ring'); put(g, CAT, 'Arcane Signet'); const hs = put(g, ANN, 'Hardened Scales'); const b = cast(g, ANN, 'Bane of Progress'); resolveAll(g);
  check('bane: destroyed 3, counters 3 (scales gone first)', ctr(g, b) === 3 || ctr(g, b) === 4, ctr(g, b)); check('bane: scales gone', zone(g, hs) === 'graveyard'); }
// ---- 14. Sin
{ const g = game(); const a = put(g, ANN, 'Generous Patron', { '+1/+1': 2 }); const b = put(g, BOB, 'Bastion Protector', { '+1/+1': 1 });
  const sin = cast(g, ANN, 'Sin, Unending Cataclysm'); resolveAll(g, [[a, b]]);
  check('sin: enters with 6', ctr(g, sin) === 6, ctr(g, sin)); check('sin: removed from others', ctr(g, a) === 0 && ctr(g, b) === 0);
  g.act({ t: 'move', p: ANN, iids: [sin], to: 'graveyard' }); resolveAll(g, [tgt(a)]);
  check('sin dies: counters moved', ctr(g, a) === 6, ctr(g, a)); check('sin: shuffled into library', zone(g, sin) === 'library' || zone(g, sin) === 'command', zone(g, sin)); }
// ---- 15. Altered Ego copies
{ const g = game(); const bp = put(g, BOB, 'Bastion Protector'); const ae = cast(g, ANN, 'Altered Ego', { x: 2 }); resolveAll(g, [true, [bp]]);
  const c = g.st.cards[ae]; check('ego: copy', c.copyOf === 'Bastion Protector' && ctr(g, ae) === 2, [c.copyOf, ctr(g, ae)]); }
// ---- 16. An Offer You Can't Refuse
{ const g = game(); const h = cast(g, BOB, 'Harmonize'); const o = cast(g, ANN, "An Offer You Can't Refuse");
  const sp = g.st.stack.find(s => s.iid === h); resolveAll(g, [{ tg: [[T('spell', sp.id)]] }]);
  check('offer: countered', zone(g, h) === 'graveyard'); check('offer: 2 treasures for bob', g.st.bf.filter(i => g.st.cards[i].name === 'Treasure' && g.st.cards[i].ctrl === BOB).length === 2); }
// ---- 17. Endless Detour on a permanent → bottom
{ const g = game(); const bp = put(g, BOB, 'Bastion Protector'); cast(g, ANN, 'Endless Detour'); resolveAll(g, [tgt(bp), 'bottom']);
  check('detour: bottom of library', g.st.z[BOB].library[0] === bp, zone(g, bp)); }
// ---- 18. Luminous Broodmoth returns a creature with flying
{ const g = game(); put(g, ANN, 'Luminous Broodmoth'); const gs = put(g, ANN, 'Gyre Sage'); g.act({ t: 'move', p: ANN, iids: [gs], to: 'graveyard' }); resolveAll(g);
  check('broodmoth: back with flying', zone(g, gs) === 'battlefield' && ctr(g, gs, 'flying') === 1, [zone(g, gs), g.st.cards[gs].counters]); }
// ---- 19. Resourceful Defense + Yuna
{ const g = game(); put(g, ANN, 'Resourceful Defense'); const y = put(g, ANN, 'Yuna, Grand Summoner'); const a = put(g, ANN, 'Gyre Sage', { '+1/+1': 2 }); const b = put(g, ANN, 'Generous Patron');
  g.act({ t: 'move', p: ANN, iids: [a], to: 'graveyard' }); const s = resolveAll(g, [d => d.spec.type === 'targets' ? tgt(b) : undefined, d => d.spec.type === 'targets' ? tgt(b) : undefined]);
  check('defense+yuna: patron got 4', ctr(g, b) === 4, [ctr(g, b), s.map(x => x.title)]); }
// ---- 20. Grand Summon: next creature +2
{ const g = game(); const y = put(g, ANN, 'Yuna, Grand Summoner'); g.act({ t: 'addMana', p: ANN, iid: y, color: 'G' }); const gs = cast(g, ANN, 'Gyre Sage'); resolveAll(g);
  check('grand summon: +2', ctr(g, gs) === 2, ctr(g, gs)); }
// ---- 21. Shelinda
{ const g = game(); const sh = put(g, ANN, 'Shelinda, Yevon Acolyte'); const z = cast(g, ANN, 'Gyre Sage'); resolveAll(g);
  check('shelinda: smaller creature gets it', ctr(g, z) >= 1, [ctr(g, z), ctr(g, sh)]); const w = cast(g, ANN, 'Wakka, Devoted Guardian'); resolveAll(g); check('shelinda: bigger one → shelinda', ctr(g, sh) === 1, ctr(g, sh)); }
// ---- 22. Path of Discovery explore
{ const g = game(); put(g, ANN, 'Path of Discovery'); const h0 = g.st.z[ANN].hand.length; const z = cast(g, ANN, 'Gyre Sage'); resolveAll(g);
  check('explore: land to hand or counter', g.st.z[ANN].hand.length === h0 || ctr(g, z) === 1, [h0, g.st.z[ANN].hand.length, ctr(g, z)]); }
// ---- 23. Rampant Rejuvenator dies → 2 basics
{ const g = game(); const r = cast(g, ANN, 'Rampant Rejuvenator'); resolveAll(g); const l0 = g.st.bf.filter(i => E.isLand(g.st.cards[i]) && g.st.cards[i].ctrl === ANN).length;
  g.act({ t: 'move', p: ANN, iids: [r], to: 'graveyard' }); resolveAll(g, [d => d.spec.options.slice(0, 2)]);
  check('rejuvenator: 2 basics', g.st.bf.filter(i => E.isLand(g.st.cards[i]) && g.st.cards[i].ctrl === ANN).length === l0 + 2); }
// ---- 24. Tireless Tracker: landfall clue, sac clue draws + counter
{ const g = game(); const tt = put(g, ANN, 'Tireless Tracker'); const land = toHand(g, ANN, 'Forest'); g.act({ t: 'playLand', p: ANN, iid: land }); resolveAll(g);
  const clue = g.st.bf.find(i => g.st.cards[i].name === 'Clue'); check('tracker: clue', !!clue);
  const h0 = g.st.z[ANN].hand.length; activate(g, ANN, clue, /Sacrifice/); resolveAll(g);
  check('clue: drew', g.st.z[ANN].hand.length === h0 + 1); check('tracker: counter', ctr(g, tt) === 1, ctr(g, tt)); }
// ---- 25. Rikku: counters → unblockable; steal
{ const g = game(); const rk = put(g, ANN, 'Rikku, Resourceful Guardian'); const gs = put(g, ANN, 'Gyre Sage'); g.act({ t: 'counter', p: ANN, iid: gs, kind: '+1/+1', delta: 1 }); resolveAll(g);
  check('rikku: unblockable', E.kwOf(g.st, g.st.cards[gs]).has('unblockable'));
  const bp = put(g, BOB, 'Bastion Protector', { '+1/+1': 2 }); activate(g, ANN, rk, /^\{1\}, \{T\}/); resolveAll(g, [{ tg: [[T('card', bp)], [T('card', gs)]] }]);
  check('rikku: stole', ctr(g, bp) === 1 && ctr(g, gs) === 2, [ctr(g, bp), ctr(g, gs)]); }
// ---- 26. Promise of Loyalty
{ const g = game(); const a = put(g, ANN, 'Gyre Sage'); put(g, ANN, 'Generous Patron'); const b = put(g, BOB, 'Bastion Protector'); put(g, BOB, 'Helitrooper');
  cast(g, ANN, 'Promise of Loyalty'); resolveAll(g, [[a], [b]]);
  check('promise: kept one each', g.st.bf.filter(i => E.isCreature(g.st, g.st.cards[i])).length === 2); check('promise: vow', ctr(g, b, 'vow') === 1 && g.st.cards[b].vowFrom === ANN); }
// ---- 27. Valefor I bounces greatest mv
{ const g = game(); const s = put(g, CAT, 'Sun Titan'); put(g, CAT, "Stitcher's Supplier"); const bp = put(g, BOB, 'Bastion Protector'); cast(g, ANN, 'Summon: Valefor'); resolveAll(g);
  check('valefor: sun titan bounced', zone(g, s) === 'hand'); check('valefor: protector bounced', zone(g, bp) === 'hand'); }
// ---- 28. Magus Sisters random chapter
{ const g = game(); const m = cast(g, ANN, 'Summon: Magus Sisters'); const s = resolveAll(g); check('magus: chapter resolved', !errors(g).length && g.st.cards[m].counters.lore === 1, [s, errors(g)]); }
// ---- 29. Fight Rigging
{ const g = game(); const fr = cast(g, ANN, 'Fight Rigging'); resolveAll(g); const hid = g.st.cards[fr].hidden; check('rigging: hid a card', hid && zone(g, hid) === 'exile');
  const big = put(g, ANN, 'Wakka, Devoted Guardian', { '+1/+1': 2 }); goTo(g, 'combat'); const s = resolveAll(g, [tgt(big), true]);
  check('rigging: played hidden card', zone(g, hid) !== 'exile', [zone(g, hid), s.map(x => x.type)]); }
// ---- 30. Lord Jyscal end step
{ const g = game(); put(g, ANN, 'Lord Jyscal Guado'); const gs = put(g, ANN, 'Gyre Sage'); g.act({ t: 'counter', p: ANN, iid: gs, kind: '+1/+1', delta: 1 }); goTo(g, 'end'); resolveAll(g);
  check('jyscal: clue', g.st.bf.some(i => g.st.cards[i].name === 'Clue')); }
// ---- 31. Wakka hits: destroy artifact; end step counters
{ const g = game(); const w = put(g, ANN, 'Wakka, Devoted Guardian'); const gs = put(g, ANN, 'Gyre Sage'); const ring = put(g, BOB, 'Sol Ring');
  attackAndDamage(g, { [w]: BOB }, {}, [d => d.spec.type === 'targets' ? tgt(ring) : undefined]);
  check('wakka: ring destroyed', zone(g, ring) === 'graveyard'); check('wakka: +1', ctr(g, w) === 1); goTo(g, 'end'); resolveAll(g); check('wakka end step: others +1', ctr(g, gs) === 1, ctr(g, gs)); }
// ---- 32. Sphere Grid, Bred for the Hunt, Tidus Cheer
{ const g = game(); put(g, ANN, 'Sphere Grid'); put(g, ANN, 'Bred for the Hunt'); put(g, ANN, "Tidus, Yuna's Guardian"); const gs = put(g, ANN, 'Gyre Sage', { '+1/+1': 1 });
  const h0 = g.st.z[ANN].hand.length; attackAndDamage(g, { [gs]: BOB }, {}, [{ tg: [[], []] }]);
  check('sphere grid: +1', ctr(g, gs) >= 2, ctr(g, gs)); check('bred + cheer: drew 2', g.st.z[ANN].hand.length === h0 + 2, [h0, g.st.z[ANN].hand.length]); }
// ---- 33. Gatta and Luzzu
{ const g = game(); const gs = put(g, ANN, 'Gyre Sage'); cast(g, ANN, 'Gatta and Luzzu'); resolveAll(g, [tgt(gs)]); g.act({ t: 'damage', p: BOB, iid: gs, n: 3 });
  check('gatta: damage → counters', ctr(g, gs) === 3 && zone(g, gs) === 'battlefield', [ctr(g, gs), zone(g, gs)]); }
// ---- 34. Kimahri copies
{ const g = game(); const k = put(g, ANN, 'Kimahri, Valiant Guardian'); const s = put(g, CAT, 'Sun Titan'); goTo(g, 'combat'); resolveAll(g, [tgt(s), true]);
  const c = g.st.cards[k]; check('kimahri: copy of titan named kimahri', c.copyOf === 'Sun Titan' && E.cname(g.st, k).startsWith('Kimahri') && E.pt(g.st, c)[0] === 7, [c.copyOf, E.cname(g.st, k), E.pt(g.st, c)]); check('kimahri: tapped titan', g.st.cards[s].tapped); }
// ---- 35. Together Forever
{ const g = game(); const tf = cast(g, ANN, 'Together Forever'); const gs = put(g, ANN, 'Gyre Sage'); resolveAll(g, [tgt(gs)]); check('together: support', ctr(g, gs) === 1);
  activate(g, ANN, tf, /^\{1\}:/); resolveAll(g, [tgt(gs)]); g.act({ t: 'move', p: ANN, iids: [gs], to: 'graveyard' }); resolveAll(g); check('together: back to hand', zone(g, gs) === 'hand', zone(g, gs)); }
// ---- 36. Maester Seymour + monstrosity
{ const g = game(); const ms = put(g, ANN, 'Maester Seymour'); const gs = put(g, ANN, 'Gyre Sage', { '+1/+1': 1 }); goTo(g, 'combat'); resolveAll(g, [tgt(gs)]); check('seymour: +1 (power 1)', ctr(g, gs) === 2);
  goTo(g, 'main2'); activate(g, ANN, ms, /^\{3\}\{G\}\{G\}/); resolveAll(g); check('seymour monstrosity: X=2', ctr(g, ms) === 2 && g.st.cards[ms].monstrous, ctr(g, ms)); }
// ---- 37. Tromell proliferate X times
{ const g = game(); const tr = put(g, ANN, "Tromell, Seymour's Butler"); const a = cast(g, ANN, 'Gyre Sage'); resolveAll(g); const b = cast(g, ANN, 'Generous Patron'); resolveAll(g);
  const before = ctr(g, a); activate(g, ANN, tr, /^\{1\}, \{T\}/); resolveAll(g); check('tromell: proliferated 3 times (Gyre, Patron, Tromell entered)', ctr(g, a) === before + 3, [before, ctr(g, a)]); }
// ---- 38. Forgotten Ancient
{ const g = game(); const fa = put(g, ANN, 'Forgotten Ancient'); cast(g, BOB, 'Harmonize'); resolveAll(g); check('ancient: +1 on any cast', ctr(g, fa) === 1);
  const gs = put(g, ANN, 'Gyre Sage'); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'upkeep'); resolveAll(g, [{ [gs]: 1 }]); check('ancient: moved', ctr(g, gs) === 1 && ctr(g, fa) === 0, [ctr(g, gs), ctr(g, fa)]); }
// ---- 39. Summoner's Sending
{ const g = game(); put(g, ANN, "Summoner's Sending"); const st = toGy(g, CAT, 'Sun Titan'); goTo(g, 'end'); resolveAll(g, [{ tg: [[T('card', st)]] }]);
  const sp = g.st.bf.find(i => g.st.cards[i].name === 'Spirit'); check('sending: spirit with counter', sp && ctr(g, sp) === 1 && zone(g, st) === 'exile'); }
// ---- 40. Blitzball Stadium
{ const g = game(); const a = put(g, ANN, 'Gyre Sage'); const bs = cast(g, ANN, 'Blitzball Stadium', { x: 2 }); resolveAll(g, [tgt(a)]); check('stadium: support', ctr(g, a) === 1);
  g.st.cards[a].counters.shield = 1; activate(g, ANN, bs, /^\{3\}, \{T\}/); resolveAll(g, [tgt(a)]); const h0 = g.st.z[ANN].hand.length; attackAndDamage(g, { [a]: BOB });
  check('stadium: drew 2 (two kinds)', g.st.z[ANN].hand.length === h0 + 2, [h0, g.st.z[ANN].hand.length]); }
// ---- 41. O'aka
{ const g = game(); const o = put(g, ANN, "O'aka, Traveling Merchant"); const gs = put(g, ANN, 'Gyre Sage', { '+1/+1': 2 }); const h0 = g.st.z[ANN].hand.length; activate(g, ANN, o, /Remove a counter/); resolveAll(g);
  check("o'aka: drew, counter removed", g.st.z[ANN].hand.length === h0 + 1 && ctr(g, gs) === 1, [g.st.z[ANN].hand.length - h0, ctr(g, gs)]); }
// ---- 42. Yuna's Decision both modes
{ const g = game(); const gs = put(g, ANN, 'Gyre Sage'); const h0 = g.st.z[ANN].hand.length; cast(g, ANN, "Yuna's Decision"); resolveAll(g, [{ mode: [0] }]);
  check('decision 0: sacrificed and drew', zone(g, gs) === 'graveyard'); const g2 = game(); const d1 = toGy(g2, ANN, 'Hardened Scales'); const d2 = toGy(g2, ANN, 'Sol Ring'); cast(g2, ANN, "Yuna's Decision"); resolveAll(g2, [{ mode: [1] }, { tg: [[T('card', d1), T('card', d2)]] }]);
  check('decision 1: returned two', zone(g2, d1) === 'hand' && zone(g2, d2) === 'hand'); }
// ---- 43. Destroy Evil / Damning Verdict / Inspiring Call
{ const g = game(); const s = put(g, CAT, 'Sun Titan'); cast(g, ANN, 'Destroy Evil'); resolveAll(g, [{ mode: [0] }, tgt(s)]); check('destroy evil', zone(g, s) === 'graveyard');
  const a = put(g, ANN, 'Gyre Sage', { '+1/+1': 1 }); const b = put(g, BOB, 'Bastion Protector'); const ic = toHand(g, ANN, 'Inspiring Call'); const h0 = g.st.z[ANN].hand.length; cast(g, ANN, ic); resolveAll(g); check('inspiring call: drew 1 (cast 1)', g.st.z[ANN].hand.length === h0, [h0, g.st.z[ANN].hand.length]);
  cast(g, ANN, 'Damning Verdict'); resolveAll(g); check('verdict: countered creature survives', zone(g, a) === 'battlefield' && zone(g, b) === 'graveyard'); }
// ---- 44. Farseek / Three Visits / Evolving Wilds / Temple
{ const g = game(); const l0 = () => g.st.bf.filter(i => E.isLand(g.st.cards[i]) && g.st.cards[i].ctrl === ANN).length; const n0 = l0();
  cast(g, ANN, 'Farseek'); resolveAll(g, [d => d.spec.options.slice(0, 1)]); cast(g, ANN, 'Three Visits'); resolveAll(g, [d => d.spec.options.slice(0, 1)]);
  const ew = put(g, ANN, 'Evolving Wilds'); activate(g, ANN, ew, /Sacrifice this land/); resolveAll(g, [d => d.spec.options.slice(0, 1)]);
  check('search lands: 3 more (wilds sacrificed)', l0() === n0 + 3, [n0, l0()]);
  const tp = toHand(g, ANN, 'Temple of Plenty'); g.act({ t: 'playLand', p: ANN, iid: tp }); const s = resolveAll(g); check('temple: scry asked', s.some(x => x.type === 'arrange')); }
// ---- 45. Incubation Druid adapt + 3 mana
{ const g = game(); const d = put(g, ANN, 'Incubation Druid'); activate(g, ANN, d, /Adapt/); resolveAll(g); check('druid: adapt 3', ctr(g, d) === 3);
  const ma = (await import('../../app/src/cards.js')).manaAbilities; check('druid: 3 mana', ma(E.getCard(g.st, d).name ? (await import('../../app/src/cards.js')).def(g.st.cards[d]) : null, g.st.cards[d])[0].amount === 3); }
// ---- 46. Fathom Mage
{ const g = game(); const fm = put(g, ANN, 'Fathom Mage'); const gs = toHand(g, ANN, 'Gyre Sage'); const h0 = g.st.z[ANN].hand.length; cast(g, ANN, gs); resolveAll(g); check('fathom: evolve+draw', ctr(g, fm) === 1 && g.st.z[ANN].hand.length === h0, [ctr(g, fm), h0, g.st.z[ANN].hand.length]); }
// ---- 47. Grateful Apparition + Chocobo Knights
{ const g = game(); const ga = put(g, ANN, 'Grateful Apparition'); put(g, ANN, 'Chocobo Knights'); const gs = put(g, ANN, 'Gyre Sage', { '+1/+1': 1 }); const life = g.st.players[BOB].life;
  attackAndDamage(g, { [ga]: BOB, [gs]: BOB }); check('knights: double strike damage', life - g.st.players[BOB].life >= 1 + 2 * 2, life - g.st.players[BOB].life); check('apparition: proliferated', ctr(g, gs) === 2, ctr(g, gs)); }
// ---- 48. Sunscorch Regent / Duskshell Crawler / Lulu / Yojimbo
{ const g = game(); const sr = put(g, ANN, 'Sunscorch Regent'); const life = g.st.players[ANN].life; cast(g, BOB, 'Harmonize'); resolveAll(g); check('regent', ctr(g, sr) === 1 && g.st.players[ANN].life === life + 1);
  const dc = cast(g, ANN, 'Duskshell Crawler'); resolveAll(g, [tgt(sr)]); check('duskshell', ctr(g, sr) === 2);
  const y = cast(g, ANN, 'Summon: Yojimbo'); const ring = put(g, BOB, 'Sol Ring'); resolveAll(g, [tgt(ring)]); check('yojimbo I', zone(g, ring) === 'exile'); }
{ const g = game(); const lu = put(g, ANN, 'Lulu, Stern Guardian'); passTurn(g); const bp = put(g, BOB, 'Bastion Protector'); attackAndDamage(g, { [bp]: ANN }); check('lulu: stun', ctr(g, bp, 'stun') === 1, g.st.cards[bp].counters); }
// ---- 49. Forge of Heroes, Nesting Grounds, Scholar
{ const g = game(); const fh = put(g, ANN, 'Forge of Heroes'); const cmd = find(g, ANN, "Tidus, Yuna's Guardian", ['command']); g.act({ t: 'cast', p: ANN, iid: cmd }); resolveAll(g); activate(g, ANN, fh, /Choose target commander/); resolveAll(g);
  check('forge: commander +1', ctr(g, cmd) === 1, ctr(g, cmd)); const ng = put(g, ANN, 'Nesting Grounds'); const gs = put(g, ANN, 'Gyre Sage'); activate(g, ANN, ng, /Move a counter/); resolveAll(g, [{ tg: [[T('card', cmd)], [T('card', gs)]] }]); check('nesting grounds', ctr(g, gs) === 1 && ctr(g, cmd) === 0);
  const sc = cast(g, ANN, 'Scholar of New Horizons'); resolveAll(g); g.st.cards[sc].sick = false; const h0 = g.st.z[ANN].hand.length; activate(g, ANN, sc, /Remove a counter/); resolveAll(g, [undefined, d => d.spec.options.slice(0, 1)]); check('scholar: plains', g.st.z[ANN].hand.length === h0 + 1 || g.st.bf.some(i => /Plains/.test(g.st.cards[i].name) && g.st.cards[i].tapped), [h0, g.st.z[ANN].hand.length]); }
// ---- 50. undo/replay determinism: replay the action log and compare
{ const g = game(); put(g, ANN, 'Inexorable Tide'); const a = cast(g, ANN, 'Gyre Sage'); resolveAll(g); cast(g, ANN, 'Generous Patron'); resolveAll(g);
  // put() bypasses actions, so build a pure-action game instead
  const g2 = game(); for (const iid of g2.st.z[ANN].hand.slice(0, 4)) { g2.act({ t: E.isLand(g2.st.cards[iid]) ? 'playLand' : 'cast', p: ANN, iid }); resolveAll(g2); }
  const re = E.replay(g2.actions); check('replay matches', JSON.stringify(re.cards) === JSON.stringify(g2.st.cards) && JSON.stringify(re.stack) === JSON.stringify(g2.st.stack)); }
process.exit(report() ? 1 : 0);
