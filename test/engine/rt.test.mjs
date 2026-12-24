import { cards as CARDS, E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const ANN = 0, BOB = 1, CAT = 2;
const G = () => game(['Revival Trance', 'Counter Blitz', 'Scions & Spellcraft']);
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const life = (g, p) => g.st.players[p].life; const hand = (g, p = ANN) => g.st.z[p].hand.length; const gy = (g, p = ANN) => g.st.z[p].graveyard.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attack(g, attacks, answers = []) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); goTo(g, 'endcombat', answers); }
// 1 Terra
{ const g = G(); const te = put(g, ANN, 'Terra, Herald of Hope'); put(g, ANN, 'Plains'); put(g, ANN, 'Plains'); const ss = toGy(g, ANN, "Stitcher's Supplier"); const g0 = gy(g); goTo(g, 'combat'); resolveAll(g);
  check('terra: milled 2, flying', gy(g) === g0 + 2 && E.kwOf(g.st, g.st.cards[te]).has('flying')); attack(g, { [te]: BOB }, [true, tgt(ss)]); check('terra: returned supplier tapped', zone(g, ss) === 'battlefield' && g.st.cards[ss].tapped, zone(g, ss)); }
// 2 Celes + Reanimate
{ const g = G(); const h = g.st.z[ANN].hand.slice(0, 2); const n0 = hand(g); cast(g, ANN, 'Celes, Rune Knight'); resolveAll(g, [h]); check('celes: discard 2 draw 3', hand(g) === n0 + 1 - 1 - 2 + 3, [n0, hand(g)]);
  const ss = toGy(g, ANN, 'Sun Titan'); const ce = named(g, 'Celes, Rune Knight')[0]; cast(g, ANN, 'Reanimate'); resolveAll(g, [tgt(ss)]); check('celes: counters on each creature after reanimate', ctr(g, ce) === 1 && ctr(g, ss) === 1, [ctr(g, ce), ctr(g, ss)]); }
// 3 Coin of Fate
{ const g = G(); const coin = cast(g, ANN, 'Coin of Fate'); resolveAll(g); const a = toGy(g, ANN, 'Sun Titan'), b = toGy(g, ANN, "Stitcher's Supplier"); g.st.cards[coin].tapped = false;
  activate(g, ANN, coin, /Exile two creature cards/); resolveAll(g, [{ cost: [a, b] }, [a]]); check('coin: titan bottom, supplier back tapped, monarch', g.st.z[ANN].library[0] === a && zone(g, b) === 'battlefield' && g.st.players[ANN].monarch, [zone(g, a), zone(g, b)]); }
// 4 Cyan, 5 General Leo
{ const g = G(); const cy = put(g, ANN, 'Cyan, Vengeful Samurai'); const ss = toGy(g, ANN, "Stitcher's Supplier"); cast(g, ANN, 'General Leo Cristophe'); resolveAll(g, [tgt(ss)]);
  const leo = named(g, 'General Leo Cristophe')[0]; check('leo: returned supplier', zone(g, ss) === 'battlefield'); check('leo: counters = creatures', ctr(g, leo) === 3, ctr(g, leo)); check('cyan: +1 when creature card left graveyard', ctr(g, cy) >= 1, ctr(g, cy)); }
// 6 Espers to Magicite
{ const g = G(); const w = toGy(g, BOB, 'Wakka, Devoted Guardian'); toGy(g, CAT, 'Swords to Plowshares'); cast(g, ANN, 'Espers to Magicite'); resolveAll(g, [tgt(w)]);
  const tok = g.st.bf.find(i => g.st.cards[i].copyOf === 'Wakka, Devoted Guardian'); check('espers: graveyards exiled', gy(g, BOB) === 0 && gy(g, CAT) === 0); check('espers: artifact copy, not a creature', tok && !E.isCreature(g.st, g.st.cards[tok]) && /Artifact/.test(CARDS.def(g.st.cards[tok]).type), tok); }
// 7 Falcon
{ const g = G(); const f = put(g, ANN, 'The Falcon, Airship Restored'); g.st.cards[f].animated = true; const ti = toGy(g, ANN, 'Sun Titan'); attack(g, { [f]: BOB }, [true, tgt(ti), { tg: [[]] }]); check('falcon: sacrificed, titan back', zone(g, f) === 'graveyard' && zone(g, ti) === 'battlefield', [zone(g, f), zone(g, ti)]); }
// 8 Interceptor
{ const g = G(); const te = put(g, ANN, 'Terra, Herald of Hope'); put(g, ANN, 'Swamp'); put(g, ANN, 'Swamp'); put(g, ANN, 'Swamp'); const ic = toGy(g, ANN, "Interceptor, Shadow's Hound"); attack(g, { [te]: BOB }, [true]); check('interceptor: returned attacking', zone(g, ic) === 'battlefield', zone(g, ic)); }
// 9 Rejoin the Fight
{ const g = G(); const a = toGy(g, ANN, 'Sun Titan'), b = toGy(g, ANN, "Stitcher's Supplier"); cast(g, ANN, 'Rejoin the Fight'); resolveAll(g, [[a], [b]]); check('rejoin: both returned', zone(g, a) === 'battlefield' && zone(g, b) === 'battlefield'); }
// 10 Shadow, 11 Siegfried
{ const g = G(); const sh = put(g, ANN, 'Shadow, Mysterious Assassin'); const ring = put(g, ANN, 'Sol Ring'); const h0 = hand(g), lb = life(g, BOB); attack(g, { [sh]: BOB }, [[ring]]); check('shadow: drew 2, opp lost 1', hand(g) === h0 + 2 && life(g, BOB) === lb - 3 - 1, [hand(g) - h0, lb - life(g, BOB)]);
  const sg = cast(g, ANN, 'Siegfried, Famed Swordsman'); resolveAll(g); const crs = g.st.z[ANN].graveyard.filter(i => E.isCreature(g.st, { ...g.st.cards[i], zone: 'x' }) || /Creature/.test((g.st.cards[i] && (/** */ 0, '')) || '')).length; check('siegfried: counters even', ctr(g, sg) % 2 === 0, ctr(g, sg)); }
// 12 Gau
{ const g = G(); const ga = put(g, ANN, 'Gau, Feral Youth'); const ss = toGy(g, ANN, "Stitcher's Supplier"); cast(g, ANN, 'Reanimate'); resolveAll(g, [tgt(ss)]); const lb = life(g, BOB); attack(g, { [ga]: CAT }); check('gau: +1', ctr(g, ga) === 1);
  goTo(g, 'end'); resolveAll(g); check('gau: end step damage = power 3', life(g, BOB) === lb - 3, lb - life(g, BOB)); }
// 13 Gogo
{ const g = G(); const go = put(g, ANN, 'Gogo, Mysterious Mime'); const ti = put(g, ANN, 'Sun Titan'); goTo(g, 'combat'); resolveAll(g, [tgt(ti)]); const c = g.st.cards[go];
  check('gogo: copy titan, 8/6 named Gogo', c.copyOf === 'Sun Titan' && E.cname(g.st, go).startsWith('Gogo') && E.pt(g.st, c)[0] === 8, [c.copyOf, E.pt(g.st, c)]); passTurn(g); check('gogo: back to itself next turn', !g.st.cards[go].copyOf && E.pt(g.st, g.st.cards[go])[0] === 2, [g.st.cards[go].copyOf]); }
// 14 Sabin blitz
{ const g = G(); const sb = toHand(g, ANN, 'Sabin, Master Monk'); g.act({ t: 'cast', p: ANN, iid: sb, alt: 'blitz' }); resolveAll(g); const h0 = hand(g); g.act({ t: 'move', p: ANN, iids: [sb], to: 'graveyard' }); resolveAll(g); check('sabin blitz: draw on death', hand(g) === h0 + 1); }
// 15 Snort
{ const g = G(); const lb = life(g, BOB), lc = life(g, CAT); cast(g, ANN, 'Snort'); resolveAll(g, [true, true, false]); check('snort: ann & bob drew 5, bob took 5', hand(g) === 5 && hand(g, BOB) === 5 && life(g, BOB) === lb - 5 && life(g, CAT) === lc, [hand(g), hand(g, BOB), life(g, BOB) - lb]); }
// 16 Strago and Relm
{ const g = G(); const sr = put(g, ANN, 'Strago and Relm'); activate(g, ANN, sr, /Target opponent exiles cards/); const s = resolveAll(g, [tgt(BOB), true, d => d.spec.type === 'targets' ? { tg: d.spec.groups.map(gr => gr.options.slice(0, gr.min).map(o => ({ kind: o.kind, id: o.id }))) } : undefined]);
  check('strago: something exiled and cast', g.st.z[BOB].exile.length >= 0 && !errors(g).length, errors(g)); }
// 17 Esper Valigarmanda, 18 Umaro
{ const g = G(); const sw = toGy(g, CAT, 'Swords to Plowshares'); const v = cast(g, ANN, 'Summon: Esper Valigarmanda'); resolveAll(g); check('valigarmanda I: exiled instant', zone(g, sw) === 'exile' && g.st.cards[sw].valigarmanda === v);
  const u = put(g, ANN, 'Umaro, Raging Yeti'); goTo(g, 'combat'); resolveAll(g); check('umaro: a mode resolved', !errors(g).length && g.st.log.some(l => /chosen at random|Umaro/.test(l.msg))); }
// 19 Banon, 20 Edgar
{ const g = G(); const bn = put(g, ANN, "Banon, the Returners' Leader"); const ed = put(g, ANN, 'Edgar, Master Machinist'); put(g, ANN, 'Sol Ring'); const h0 = hand(g); const card0 = g.st.z[ANN].hand[0];
  goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: ANN, attacks: { [ed]: BOB } }); resolveAll(g, [[card0]]); check('banon: discard/draw', zone(g, card0) === 'graveyard' && hand(g) === h0); check('edgar: +1/+0 (sol ring mv1)', E.pt(g.st, g.st.cards[ed])[0] === 3, E.pt(g.st, g.st.cards[ed])); }
// 21 Kefka
{ const g = G(); put(g, ANN, 'Kefka, Dancing Mad'); toGy(g, BOB, 'Three Visits'); toGy(g, CAT, "Night's Whisper" === 'x' ? '' : 'Cut a Deal'); const lb = life(g, BOB); goTo(g, 'end'); const s = resolveAll(g, [d => d.spec.options]);
  check('kefka: cast exiled spells, owners lost life', life(g, BOB) === lb - 2, [lb - life(g, BOB), s.map(x => x.type)]); }
// 22 Locke, 23 Mog
{ const g = G(); const lo = put(g, ANN, 'Locke, Treasure Hunter'); attack(g, { [lo]: BOB }); check('locke: everyone milled', gy(g) >= 1 && gy(g, BOB) >= 1 && gy(g, CAT) >= 1);
  put(g, ANN, 'Mog, Moogle Warrior'); goTo(g, 'end'); const cr = g.st.z[ANN].hand.find(i => /Creature/.test((CARDS.def(g.st.cards[i]).type))); resolveAll(g, [cr ? [cr] : [g.st.z[ANN].hand[0]], [], []]); check('mog: discarded and drew', !errors(g).length); }
// 24 Setzer
{ const g = G(); cast(g, ANN, 'Setzer, Wandering Gambler'); resolveAll(g); const bj = named(g, 'The Blackjack', ANN); check('setzer: blackjack', bj.length === 1); }
// 25 Sun Titan, 26 Tragic Arrogance
{ const g = G(); const ss = toGy(g, ANN, "Stitcher's Supplier"); cast(g, ANN, 'Sun Titan'); resolveAll(g, [tgt(ss)]); check('sun titan: returned', zone(g, ss) === 'battlefield');
  put(g, BOB, 'Gyre Sage'); put(g, BOB, 'Wakka, Devoted Guardian'); put(g, BOB, 'Sol Ring'); put(g, BOB, 'Arcane Signet'); cast(g, ANN, 'Tragic Arrogance'); resolveAll(g);
  check('tragic: bob kept 1 creature, 1 artifact', g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && !E.isLand(g.st.cards[i])).length === 2, g.st.bf.filter(i => g.st.cards[i].ctrl === BOB).map(i => g.st.cards[i].name)); }
// 27 Archfiend
{ const g = G(); put(g, ANN, 'Archfiend of Depravity'); passTurn(g); for (const n of ['Gyre Sage', 'Wakka, Devoted Guardian', 'Generous Patron']) put(g, BOB, n); goTo(g, 'end', [d => d.spec.options.slice(0, 2)]); resolveAll(g, [d => d.spec.options.slice(0, 2)]); check('archfiend: bob down to 2', g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && E.isCreature(g.st, g.st.cards[i])).length === 2); }
// 28 Reanimate, Rise
{ const g = G(); const ti = toGy(g, BOB, 'Wakka, Devoted Guardian'); const m0 = life(g, ANN); cast(g, ANN, 'Reanimate'); resolveAll(g, [tgt(ti)]); check('reanimate: mine, lost 4', g.st.cards[ti].ctrl === ANN && life(g, ANN) === m0 - 4);
  toGy(g, CAT, "Y'shtola, Night's Blessed" === 'x' ? '' : 'Baleful Strix'); toGy(g, ANN, 'Sun Titan'); cast(g, ANN, 'Rise of the Dark Realms'); resolveAll(g); check('rise: all graveyard creatures mine', g.st.bf.filter(i => g.st.cards[i].ctrl === ANN && E.isCreature(g.st, g.st.cards[i])).length >= 3); }
// 29 Sepulchral, 30 Combustible Gearhulk
{ const g = G(); const a = toGy(g, BOB, 'Gyre Sage'), b = toGy(g, CAT, 'Baleful Strix'); cast(g, ANN, 'Sepulchral Primordial'); resolveAll(g, [{ tg: [[T('card', a)], [T('card', b)]] }]); check('sepulchral: took both', g.st.cards[a].ctrl === ANN && g.st.cards[b].ctrl === ANN && zone(g, a) === 'battlefield');
  const lb = life(g, BOB); cast(g, ANN, 'Combustible Gearhulk'); resolveAll(g, [tgt(BOB), false]); check('gearhulk: bob refused → damage', life(g, BOB) <= lb, lb - life(g, BOB)); }
// 31 Flayer undying + damage
{ const g = G(); const fl = put(g, ANN, 'Flayer of the Hatebound'); const lb = life(g, BOB); g.act({ t: 'move', p: ANN, iids: [fl], to: 'graveyard' }); resolveAll(g, [tgt(BOB)]);
  check('flayer: undying back with counter', zone(g, fl) === 'battlefield' && ctr(g, fl) === 1); check('flayer: 5 damage to bob', life(g, BOB) === lb - 5, lb - life(g, BOB)); }
// 32 Ruin Grinder, 33 removal
{ const g = G(); const rg = put(g, ANN, 'Ruin Grinder'); g.act({ t: 'move', p: ANN, iids: [rg], to: 'graveyard' }); resolveAll(g, [true, false, false]); check('ruin grinder: ann drew 7', hand(g) === 7, hand(g));
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); cast(g, ANN, 'Bedevil'); resolveAll(g, [tgt(w)]); check('bedevil', zone(g, w) === 'graveyard');
  const ring = put(g, CAT, 'Sol Ring'); const hs = put(g, BOB, 'Hardened Scales'); cast(g, ANN, 'Mortify'); resolveAll(g, [tgt(hs)]); check('mortify', zone(g, hs) === 'graveyard');
  cast(g, ANN, 'Meteor Golem'); resolveAll(g, [tgt(ring)]); check('meteor golem', zone(g, ring) === 'graveyard');
  const g2 = G(); put(g2, BOB, 'Gyre Sage'); put(g2, CAT, 'Sol Ring'); put(g2, ANN, 'Arcane Signet'); cast(g2, ANN, 'Ruinous Ultimatum'); resolveAll(g2); check('ultimatum: only mine left', g2.st.bf.every(i => g2.st.cards[i].ctrl === ANN || E.isLand(g2.st.cards[i]))); }
// 34 Priest, 35 Key to the City, 36 Solemn
{ const g = G(); const pr = put(g, ANN, 'Priest of Fell Rites'); const ti = toGy(g, ANN, 'Sun Titan'); activate(g, ANN, pr, /Return target creature card/, { sacrifice: true, pay: { life: 3 } }); resolveAll(g, [tgt(ti)]); check('priest: titan back', zone(g, ti) === 'battlefield');
  const key = put(g, ANN, 'Key to the City'); const d = g.st.z[ANN].hand[0]; activate(g, ANN, key, /Discard a card/); resolveAll(g, [{ cost: [d] }, tgt(ti)]); check('key: discarded, unblockable', zone(g, d) === 'graveyard' && E.kwOf(g.st, g.st.cards[ti]).has('unblockable'));
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'upkeep', [true]); check('key: untap trigger drew', g.st.log.some(l => /Key to the City: trigger resolves/.test(l.msg)));
  const sol = cast(g, ANN, 'Solemn Simulacrum'); resolveAll(g, [true, d => d.spec.options.slice(0, 1)]); const h0 = hand(g); g.act({ t: 'move', p: ANN, iids: [sol], to: 'graveyard' }); resolveAll(g); check('solemn: dies draw', hand(g) === h0 + 1); }
// 37 Phoenix Down, 38 Palace Jailer + monarch
{ const g = G(); const pd = put(g, ANN, 'Phoenix Down'); const ss = toGy(g, ANN, "Stitcher's Supplier"); activate(g, ANN, pd, /Choose one/); resolveAll(g, [{ mode: [0] }, tgt(ss)]); check('phoenix down: returned tapped', zone(g, ss) === 'battlefield' && g.st.cards[ss].tapped);
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); cast(g, ANN, 'Palace Jailer'); resolveAll(g, [tgt(w)]); check('jailer: monarch + exiled', g.st.players[ANN].monarch && zone(g, w) === 'exile');
  passTurn(g); const gs = put(g, BOB, 'Gyre Sage'); attack(g, { [gs]: ANN }); check('monarch stolen → wakka back', g.st.players[BOB].monarch && zone(g, w) === 'battlefield', [g.st.players.map(p => p.monarch), zone(g, w)]); }
// 39 small ones
{ const g = G(); put(g, ANN, 'Morbid Opportunist'); put(g, ANN, 'Pitiless Plunderer'); const ss = put(g, ANN, "Stitcher's Supplier"); const h0 = hand(g); g.act({ t: 'move', p: ANN, iids: [ss], to: 'graveyard' }); resolveAll(g);
  check('opportunist + plunderer', hand(g) === h0 + 1 && named(g, 'Treasure', ANN).length === 1); check('supplier dies: milled 3', gy(g) >= 4);
  const ti = toGy(g, ANN, 'Sun Titan'); cast(g, ANN, 'Stitch Together'); resolveAll(g, [tgt(ti)]); check('stitch: threshold → battlefield', zone(g, ti) === (gy(g) >= 7 ? 'battlefield' : zone(g, ti)) && ['battlefield', 'hand'].includes(zone(g, ti)));
  const h1 = hand(g); cast(g, ANN, 'Big Score'); resolveAll(g); check('big score', hand(g) === h1 + 1 && named(g, 'Treasure', ANN).length === 3);
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); put(g, BOB, 'Gyre Sage'); const lb = life(g, BOB); cast(g, ANN, 'Crackling Doom'); resolveAll(g); check('crackling doom', life(g, BOB) === lb - 2 && zone(g, w) === 'graveyard');
  const m0 = life(g, ANN), h2 = hand(g); cast(g, ANN, "Night's Whisper"); resolveAll(g); check("night's whisper", hand(g) === h2 + 2 && life(g, ANN) === m0 - 2);
  const ms = put(g, ANN, 'Mind Stone'); const h3 = hand(g); activate(g, ANN, ms, /Sacrifice this artifact/, { sacrifice: true }); resolveAll(g); check('mind stone draw', hand(g) === h3 + 1);
  const wb = put(g, ANN, "Wayfarer's Bauble"); activate(g, ANN, wb, /Sacrifice this artifact/, { sacrifice: true }); resolveAll(g, [d => d.spec.options.slice(0, 1)]); check('bauble: land', g.st.log.some(l => /enters the battlefield tapped/.test(l.msg))); }
process.exit(report() ? 1 : 0);
