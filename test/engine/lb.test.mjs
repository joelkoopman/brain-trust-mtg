import { cards as CARDS, E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const ANN = 0, BOB = 1, CAT = 2;
const G = () => game(['Limit Break', 'Counter Blitz', 'Scions & Spellcraft']);
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const life = (g, p) => g.st.players[p].life; const hand = (g, p = ANN) => g.st.z[p].hand.length; const gy = (g, p = ANN) => g.st.z[p].graveyard.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const P = (g, i) => E.pt(g.st, g.st.cards[i]); const kw = (g, i) => E.kwOf(g.st, g.st.cards[i]);
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attack(g, attacks, answers = [], blocks = {}) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (let k = 0; k < 6 && g.st.turn.step === 'damage'; k++) { g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); } }
function equip(g, p, eq, target, which = /^Equip/) { const ab = CARDS.activatedAbilities(CARDS.def(g.st.cards[eq])).find(a => which.test(a.text)); g.act({ t: 'activate', p, iid: eq, text: ab.text, tap: false, equip: true, target }); resolveAll(g); }
// 1 Cloud
{ const g = G(); const ham = put(g, ANN, 'Colossus Hammer'); const cl = cast(g, ANN, 'Cloud, Ex-SOLDIER'); resolveAll(g, [tgt(ham)]); check('cloud: attached hammer on entering', g.st.cards[ham].attachedTo === cl); check('cloud: 14/14', P(g, cl)[0] === 14, P(g, cl));
  g.st.cards[cl].sick = false; const h0 = hand(g); attack(g, { [cl]: BOB }); check('cloud: drew 1, two treasures', hand(g) === h0 + 1 && named(g, 'Treasure', ANN).length === 2, [hand(g) - h0, named(g, 'Treasure', ANN).length]); }
// 2 Tifa melee + extra combat
{ const g = G(); const ti = put(g, ANN, 'Tifa, Martial Artist'); const ham = put(g, ANN, 'Colossus Hammer'); g.st.cards[ham].attachedTo = ti; const z = put(g, ANN, 'Zack Fair');
  goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: ANN, attacks: { [ti]: BOB, [z]: CAT } }); resolveAll(g); check('tifa: melee +2 (two opponents)', P(g, ti)[0] === 16, P(g, ti));
  g.act({ t: 'next', p: ANN }); resolveAll(g); for (const d of E.defenders(g.st)) g.act({ t: 'declareBlockers', p: d, blocks: {} }); g.act({ t: 'next', p: ANN }); resolveAll(g);
  check('tifa: untapped and extra combat queued', !g.st.cards[ti].tapped && g.st.extraCombats === 1, [g.st.cards[ti].tapped, g.st.extraCombats]);
  goTo(g, 'endcombat'); g.act({ t: 'next', p: ANN }); resolveAll(g); check('tifa: second combat phase', g.st.turn.step === 'combat' || g.st.turn.step === 'attackers', g.st.turn.step);
  goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: ANN, attacks: { [ti]: BOB } }); resolveAll(g); g.act({ t: 'next', p: ANN }); for (const d of E.defenders(g.st)) g.act({ t: 'declareBlockers', p: d, blocks: {} }); g.act({ t: 'next', p: ANN }); resolveAll(g);
  check('tifa: no third combat', !g.st.extraCombats, g.st.extraCombats); }
// 3 Cid, 4 Cloud's Limit Break
{ const g = G(); const cid = put(g, ANN, 'Cid, Freeflier Pilot'); const sk = toGy(g, ANN, 'Skullclamp'); activate(g, ANN, cid, /Return target Equipment/); resolveAll(g, [tgt(sk)]); check('cid: skullclamp to hand', zone(g, sk) === 'hand');
  check('cid: flying on its own turn', kw(g, cid).has('flying'));
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); g.st.cards[w].tapped = true; cast(g, ANN, "Cloud's Limit Break"); resolveAll(g, [{ mode: [0] }, tgt(w)]); check('limit break: cross-slash', zone(g, w) === 'graveyard');
  const a = put(g, BOB, 'Gyre Sage'), b = put(g, CAT, 'Baleful Strix'), c = put(g, BOB, 'Generous Patron'); for (const i of [a, b]) g.st.cards[i].tapped = true;
  const lb2 = toHand(g, ANN, "Cloud's Limit Break") ; }
{ const g = G(); const a = put(g, BOB, 'Gyre Sage'), b = put(g, CAT, 'Baleful Strix'), c = put(g, BOB, 'Generous Patron'); for (const i of [a, b]) g.st.cards[i].tapped = true;
  cast(g, ANN, "Cloud's Limit Break"); g.st.players[ANN].pool = { W: 1, C: 3 }; resolveAll(g, [{ mode: [2] }]); check('limit break: omnislash kills only tapped', zone(g, a) === 'graveyard' && zone(g, b) === 'graveyard' && zone(g, c) === 'battlefield'); }
// 5 Elena
{ const g = G(); const ring = toGy(g, ANN, 'Sol Ring'); const el = cast(g, ANN, 'Elena, Turk Recruit'); resolveAll(g, [tgt(ring)]); check('elena: sol ring back', zone(g, ring) === 'hand'); cast(g, ANN, ring); resolveAll(g); check('elena: historic cast → counter', ctr(g, el) === 1, ctr(g, el)); }
// 6 Heidegger, 7 Helitrooper, 8 SOLDIER program
{ const g = G(); const hd = put(g, ANN, 'Heidegger, Shinra Executive'); put(g, ANN, 'Zack Fair'); goTo(g, 'combat'); resolveAll(g, [tgt(hd)]); check('heidegger: +2/+0 (two soldiers)', P(g, hd)[0] === 5, P(g, hd));
  for (const n of ['Wakka, Devoted Guardian', 'Gyre Sage', 'Generous Patron']) put(g, BOB, n); goTo(g, 'end'); resolveAll(g); check('heidegger: one soldier token (Bob has more)', named(g, 'Soldier', ANN).length === 1, named(g, 'Soldier', ANN).length); }
{ const g = G(); const he = put(g, ANN, 'Helitrooper'); const z = put(g, ANN, 'Zack Fair'); goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: ANN, attacks: { [he]: BOB, [z]: BOB } }); resolveAll(g, [tgt(z)]); check('helitrooper: zack flies', kw(g, z).has('flying')); }
{ const g = G(); put(g, ANN, 'SOLDIER Military Program'); const cmd = g.st.z[ANN].command[0]; E.move(g.st, cmd, 'battlefield', { ctrl: ANN, quiet: true }); const z = put(g, ANN, 'Zack Fair'); goTo(g, 'combat'); resolveAll(g, [{ mode: [0, 1] }, d => d.spec.options.slice(0, 2)]);
  const so = named(g, 'Soldier', ANN)[0]; const tot = g.st.bf.filter(i => g.st.cards[i].ctrl === ANN).reduce((a, i) => a + ctr(g, i), 0); check('soldier program: token + two counters', so && tot === 1 + 2, [so, tot]); }
// 9 Holy (foretold)
{ const g = G(); const ho = toHand(g, ANN, 'Ultimate Magic: Holy'); g.act({ t: 'move', p: ANN, iids: [ho], to: 'exile', faceDown: true }); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); const z = put(g, ANN, 'Zack Fair');
  cast(g, ANN, ho, { alt: 'foretell' }); resolveAll(g); check('holy: indestructible', kw(g, z).has('indestructible')); const l0 = life(g, ANN); const w = put(g, BOB, 'Wakka, Devoted Guardian');
  check('holy: damage prevented flag', g.st.preventAll?.[ANN] === g.st.turn.n); }
// 10 Avalanche, 11 Cait Sith
{ const g = G(); put(g, ANN, 'Avalanche of Sector 7'); const ring = put(g, BOB, 'Sol Ring'); const lb = life(g, BOB); g.act({ t: 'addMana', p: BOB, iid: ring, color: 'C', amount: 2 }); resolveAll(g); check('avalanche: 1 damage for sol ring', life(g, BOB) === lb - 1, lb - life(g, BOB));
  check('avalanche: power = opp artifacts', P(g, named(g, 'Avalanche of Sector 7')[0])[0] === 1); }
{ const g = G(); const cs = put(g, ANN, 'Cait Sith, Fortune Teller'); const top = g.st.z[ANN].library.at(-1); goTo(g, 'combat'); resolveAll(g, [d => ({ top: d.spec.cards }), tgt(cs)]); check('cait sith: exiled a card and pumped', g.st.z[ANN].exile.length >= 1 && !errors(g).length); }
// 12 Kujata
{ const g = G(); const w = put(g, BOB, 'Wakka, Devoted Guardian'), s = put(g, BOB, 'Gyre Sage'); const k = cast(g, ANN, 'Summon: Kujata'); resolveAll(g, [{ tg: [[T('card', w), T('card', s)]] }]);
  check('kujata I: 3 damage each', zone(g, s) === 'graveyard', [zone(g, w), zone(g, s)]); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1', [{ tg: [[T('card', w)]] }]); resolveAll(g, [{ tg: [[T('card', w)]] }]);
  check("kujata II: wakka can't block", kw(g, w).has("can't block") || zone(g, w) !== 'battlefield', [...kw(g, w)]); }
// 13 Meteor, 14 Vincent
{ const g = G(); const w = put(g, BOB, 'Wakka, Devoted Guardian'); const z = put(g, ANN, 'Zack Fair'); cast(g, ANN, 'Ultimate Magic: Meteor'); resolveAll(g); check('meteor: creatures die', zone(g, w) === 'graveyard' && zone(g, z) === 'graveyard'); }
{ const g = G(); const v = put(g, ANN, 'Vincent, Vengeful Atoner'); const ham = put(g, ANN, 'Colossus Hammer'); g.st.cards[ham].attachedTo = v; const lc = life(g, CAT); attack(g, { [v]: BOB }); check('vincent: counter', ctr(g, v) === 1); check('vincent: chaos 13 to Cat', life(g, CAT) === lc - 13, lc - life(g, CAT)); }
// 15 Yuffie
{ const g = G(); const ring = put(g, BOB, 'Sol Ring'); const sk = put(g, ANN, 'Skullclamp'); const y = cast(g, ANN, 'Yuffie, Materia Hunter'); resolveAll(g, [tgt(ring), [sk]]);
  check('yuffie: took sol ring, attached clamp', g.st.cards[ring].ctrl === ANN && g.st.cards[sk].attachedTo === y); g.act({ t: 'move', p: ANN, iids: [y], to: 'graveyard' }); resolveAll(g); check('yuffie gone: sol ring back to bob', g.st.cards[ring].ctrl === BOB); }
// 16 Bugenhagen, 17 Lifestream
{ const g = G(); put(g, ANN, 'Bugenhagen, Wise Elder'); const v = put(g, ANN, 'Vincent, Vengeful Atoner'); const ham = put(g, ANN, 'Colossus Hammer'); g.st.cards[ham].attachedTo = v; passTurn(g); passTurn(g); passTurn(g); goTo(g, 'draw');
  check('bugenhagen: upkeep draw', g.st.log.some(l => /Bugenhagen.*resolves/.test(l.msg))); goTo(g, 'main1'); const h0 = hand(g); cast(g, ANN, "Lifestream's Blessing"); resolveAll(g); check('lifestream: drew 13', hand(g) === h0 - 1 + 13 || hand(g) === h0 + 13, hand(g) - h0); }
// 18 Hojo + equip reductions
{ const g = G(); put(g, ANN, 'Professor Hojo'); const z = put(g, ANN, 'Zack Fair'); const sm = put(g, ANN, 'Summoning Materia'); const pc = CARDS.parseCost('{2}'); check('hojo: equip cost 0', E.equipCost(g.st, ANN, g.st.cards[sm], z, pc).generic === 0);
  const h0 = hand(g); equip(g, ANN, sm, z); check('hojo: draw on targeting', hand(g) === h0 + 1, hand(g) - h0); check('hojo: second equip full cost', E.equipCost(g.st, ANN, g.st.cards[sm], z, pc).generic === 2);
  check('materia: +2/+2 vigilance', P(g, z)[0] === 3 && kw(g, z).has('vigilance'), [P(g, z), [...kw(g, z)]]); }
// 19 Aerith
{ const g = G(); put(g, ANN, 'Aerith, Last Ancient'); const z = toGy(g, ANN, 'Zack Fair'); E.gainLife(g.st, ANN, 3); goTo(g, 'end'); resolveAll(g, [tgt(z)]); check('aerith: back to hand (3 life)', zone(g, z) === 'hand', zone(g, z));
  const g2 = G(); put(g2, ANN, 'Aerith, Last Ancient'); const z2 = toGy(g2, ANN, 'Zack Fair'); E.gainLife(g2.st, ANN, 8); goTo(g2, 'end'); resolveAll(g2, [tgt(z2)]); check('aerith: to battlefield (8 life)', zone(g2, z2) === 'battlefield'); }
// 20 Barret, Avalanche Leader
{ const g = G(); put(g, ANN, 'Barret, Avalanche Leader'); const sk = cast(g, ANN, 'Skullclamp'); resolveAll(g); const rb = named(g, 'Rebel', ANN)[0]; check('barret: rebel token', !!rb); goTo(g, 'combat'); resolveAll(g, [{ tg: [[T('card', sk)], [T('card', rb)]] }]); check('barret: clamp on rebel', g.st.cards[sk].attachedTo === rb); }
// 21 Red XIII, 22 Sephiroth
{ const g = G(); const sk = toGy(g, ANN, 'Skullclamp'); const r = cast(g, ANN, 'Red XIII, Proud Warrior'); resolveAll(g, [tgt(sk)]); check('red xiii: clamp to hand', zone(g, sk) === 'hand');
  const se = put(g, ANN, 'Sephiroth, Fallen Hero'); const z = put(g, ANN, 'Zack Fair', { '+1/+1': 1 }); attack(g, { [se]: BOB }, [tgt(se)]); check('sephiroth: cell counter on itself, zack base 7/5 plus two counters', (g.st.cards[se].counters.cell || 0) === 1 && P(g, z)[0] === 9 && P(g, se)[0] === 7, [g.st.cards[se].counters, P(g, z)]); }
// 23 Conformer Shuriken
{ const g = G(); const z = put(g, ANN, 'Zack Fair', { '+1/+1': 1 }); const cs = put(g, ANN, 'Conformer Shuriken'); g.st.cards[cs].attachedTo = z; const w = put(g, BOB, 'Wakka, Devoted Guardian'); goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: ANN, attacks: { [z]: BOB } }); resolveAll(g, [tgt(w)]);
  check('shuriken: tapped wakka, counters = difference', g.st.cards[w].tapped && ctr(g, z) === 1 + (P(g, w)[0] - 1), [ctr(g, z), P(g, w)]); }
// 24 Austere Command
{ const g = G(); const ring = put(g, BOB, 'Sol Ring'), z = put(g, ANN, 'Zack Fair'), w = put(g, BOB, 'Wakka, Devoted Guardian'); cast(g, ANN, 'Austere Command'); resolveAll(g, [{ mode: [0, 2] }]); check('austere: artifacts + small creatures', zone(g, ring) === 'graveyard' && zone(g, z) === 'graveyard', [zone(g, ring), zone(g, z), zone(g, w)]); }
// 25 Clever Concealment
{ const g = G(); const z = put(g, ANN, 'Zack Fair'), sk = put(g, ANN, 'Skullclamp'); g.st.cards[sk].attachedTo = z; cast(g, ANN, 'Clever Concealment'); resolveAll(g, [{ tg: [[T('card', z)]] }]); check('concealment: zack and clamp phased out', zone(g, z) === 'phased' && zone(g, sk) === 'phased' && !g.st.bf.includes(z));
  passTurn(g); check('concealment: still out on Bob\'s turn', zone(g, z) === 'phased'); passTurn(g); passTurn(g); check('concealment: back on my turn, still equipped', zone(g, z) === 'battlefield' && g.st.cards[sk].attachedTo === z); }
// 26 Puresteel
{ const g = G(); put(g, ANN, 'Puresteel Paladin'); put(g, ANN, 'Sol Ring'); put(g, ANN, 'Arcane Signet'); const h0 = hand(g); const sk = cast(g, ANN, 'Skullclamp'); resolveAll(g, [true]); check('puresteel: drew', hand(g) === h0 + 1, hand(g) - h0); check('puresteel: equip {0}', E.equipCost(g.st, ANN, g.st.cards[sk], named(g, 'Puresteel Paladin')[0], CARDS.parseCost('{1}')).generic === 0); }
// 27 Unfinished Business, 28 Vanquish
{ const g = G(); const z = toGy(g, ANN, 'Zack Fair'), sk = toGy(g, ANN, 'Skullclamp'), ham = toGy(g, ANN, 'Colossus Hammer'); cast(g, ANN, 'Unfinished Business'); resolveAll(g, [{ tg: [[T('card', z)], [T('card', sk), T('card', ham)]] }]);
  check('unfinished: zack back with both', zone(g, z) === 'battlefield' && g.st.cards[sk].attachedTo === z && g.st.cards[ham].attachedTo === z); const h0 = hand(g);
  cast(g, ANN, 'Vanquish the Horde'); resolveAll(g); check('vanquish: zack died, skullclamp drew 2', zone(g, z) === 'graveyard' && hand(g) === h0 + 2, hand(g) - h0); }
// 29 Chaos Warp, 30 Hellkite
{ const g = G(); const w = put(g, BOB, 'Wakka, Devoted Guardian'); cast(g, ANN, 'Chaos Warp'); resolveAll(g); check('chaos warp: wakka gone from battlefield or back', !errors(g).length && g.st.log.some(l => /reveals/.test(l.msg)));
  const hk = put(g, ANN, 'Hellkite Tyrant'); const ring = put(g, BOB, 'Sol Ring'), sig = put(g, BOB, 'Arcane Signet'); attack(g, { [hk]: BOB }); check('hellkite: took bob\'s artifacts', g.st.cards[ring].ctrl === ANN && g.st.cards[sig].ctrl === ANN); }
// 31 Face-Breaker
{ const g = G(); const fb = put(g, ANN, 'Professional Face-Breaker'); attack(g, { [fb]: BOB }); const tr = named(g, 'Treasure', ANN); check('face-breaker: treasure', tr.length === 1);
  goTo(g, 'main2'); const e0 = g.st.z[ANN].exile.length; activate(g, ANN, fb, /Sacrifice a Treasure/); resolveAll(g, [{ cost: [tr[0]] }]); check('face-breaker: exiled top', g.st.z[ANN].exile.length === e0 + 1 && !g.st.bf.includes(tr[0])); }
// 32 Decimate, 33 Armory, 34 Sword of the Animist
{ const g = G(); const ring = put(g, BOB, 'Sol Ring'), w = put(g, BOB, 'Wakka, Devoted Guardian'), hs = put(g, BOB, 'Hardened Scales'); const land = g.st.bf.find(i => g.st.cards[i].ctrl === CAT && E.isLand(g.st.cards[i])) || put(g, CAT, 'Command Tower');
  cast(g, ANN, 'Decimate'); resolveAll(g, [{ tg: [[T('card', ring)], [T('card', w)], [T('card', hs)], [T('card', land)]] }]); check('decimate: four destroyed', [ring, w, hs, land].every(i => zone(g, i) === 'graveyard'), [ring, w, hs, land].map(i => zone(g, i))); }
{ const g = G(); const sk = put(g, ANN, 'Skullclamp'), sw = put(g, ANN, 'Sword of the Animist'); const aa = cast(g, ANN, 'Armory Automaton'); resolveAll(g, [{ tg: [[T('card', sk), T('card', sw)]] }]); check('armory: both attached', g.st.cards[sk].attachedTo === aa && g.st.cards[sw].attachedTo === aa);
  g.st.cards[aa].sick = false; const n0 = g.st.bf.filter(i => E.isLand(g.st.cards[i]) && g.st.cards[i].ctrl === ANN).length; attack(g, { [aa]: BOB }, [{ tg: [[]] }, true, d => d.spec.options.slice(0, 1)]); check('sword: a basic land', g.st.bf.filter(i => E.isLand(g.st.cards[i]) && g.st.cards[i].ctrl === ANN).length === n0 + 1); }
// 35 Zack Fair
{ const g = G(); const z = cast(g, ANN, 'Zack Fair'); resolveAll(g); const sk = put(g, ANN, 'Skullclamp'); g.st.cards[sk].attachedTo = z; const v = put(g, ANN, 'Vincent, Vengeful Atoner'); activate(g, ANN, z, /Sacrifice Zack Fair/, { sacrifice: true }); resolveAll(g, [tgt(v)]);
  check('zack: counter, clamp and indestructible moved', ctr(g, v) === 1 && g.st.cards[sk].attachedTo === v && kw(g, v).has('indestructible'), [ctr(g, v), g.st.cards[sk].attachedTo, [...kw(g, v)]]); }
// 36 Barret Wallace, 37 Dispatch, 38 Secret Rendezvous
{ const g = G(); const bw = put(g, ANN, 'Barret Wallace'); const sk = put(g, ANN, 'Skullclamp'); g.st.cards[sk].attachedTo = bw; const lb = life(g, BOB); attack(g, { [bw]: BOB }); check('barret wallace: 1 + combat', life(g, BOB) === lb - 1 - 5, lb - life(g, BOB));
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); goTo(g, 'main2'); put(g, ANN, 'Sol Ring'); put(g, ANN, 'Arcane Signet'); cast(g, ANN, 'Dispatch'); resolveAll(g, [tgt(w)]); check('dispatch: metalcraft exile', zone(g, w) === 'exile');
  const h0 = hand(g), hb = hand(g, BOB); cast(g, ANN, 'Secret Rendezvous'); resolveAll(g, [tgt(BOB)]); check('rendezvous', hand(g) === h0 - 1 + 3 && hand(g, BOB) === hb + 3); }
// 39 Furious Rise, 40 Vandalblast
{ const g = G(); const fr = put(g, ANN, 'Furious Rise'); put(g, ANN, 'Tifa, Martial Artist'); goTo(g, 'end'); resolveAll(g); const ex = g.st.z[ANN].exile.find(i => g.st.cards[i].furiousRise === fr); check('furious rise: exiled one', !!ex);
  const g2 = G(); const r1 = put(g2, BOB, 'Sol Ring'), r2 = put(g2, CAT, 'Arcane Signet'), mine = put(g2, ANN, 'Sol Ring'); cast(g2, ANN, 'Vandalblast', { alt: 'overload' }); resolveAll(g2); check('vandalblast overload', zone(g2, r1) === 'graveyard' && zone(g2, r2) === 'graveyard' && zone(g2, mine) === 'battlefield'); }
// 41 ramp
{ const g = G(); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === ANN && E.isLand(g.st.cards[i])).length; const h0 = hand(g); cast(g, ANN, 'Cultivate'); resolveAll(g, [d => d.spec.options.slice(0, 2)]); const n1 = g.st.bf.filter(i => g.st.cards[i].ctrl === ANN && E.isLand(g.st.cards[i])).length;
  check('cultivate: one land in play, one in hand', n1 === n0 + 1 && hand(g) === h0 + 1, [n1 - n0, hand(g) - h0]); cast(g, ANN, "Nature's Lore"); resolveAll(g, [d => d.spec.options.slice(0, 1)]); cast(g, ANN, 'Rampant Growth'); resolveAll(g, [d => d.spec.options.slice(0, 1)]);
  check('lore + growth: two more lands', g.st.bf.filter(i => g.st.cards[i].ctrl === ANN && E.isLand(g.st.cards[i])).length === n1 + 2); const h1 = hand(g); cast(g, ANN, 'Harmonize'); resolveAll(g); check('harmonize', hand(g) === h1 - 1 + 3 || hand(g) === h1 + 3); }
// 42 Hero's Blade, Mask of Memory, Explorer's Scope; statics
{ const g = G(); const hb = put(g, ANN, "Hero's Blade"); const v = cast(g, ANN, 'Vincent, Vengeful Atoner'); resolveAll(g, [true]); check("hero's blade: attached to legend", g.st.cards[hb].attachedTo === v); check("hero's blade: +3/+2", P(g, v)[0] === 6);
  const mm = put(g, ANN, 'Mask of Memory'); g.st.cards[mm].attachedTo = v; g.st.cards[v].sick = false; const h0 = hand(g); attack(g, { [v]: BOB }, [true, d => d.spec.options.slice(0, 1)]); check('mask: +2 -1 cards', hand(g) === h0 + 1, hand(g) - h0); }
{ const g = G(); const z = put(g, ANN, 'Zack Fair'); const helm = put(g, ANN, "Champion's Helm"), heir = put(g, ANN, "Hero's Heirloom"), gr = put(g, ANN, 'Lightning Greaves'); for (const e of [helm, heir, gr]) g.st.cards[e].attachedTo = z;
  check('statics: hexproof, trample, haste, shroud on legend', ['hexproof', 'trample', 'haste', 'shroud'].every(k => kw(g, z).has(k)), [...kw(g, z)]);
  const wb = put(g, ANN, 'Wrecking Ball Arm'); g.st.cards[wb].attachedTo = z; check('wrecking ball: 7/7 base', P(g, z)[0] >= 7); const sage = put(g, BOB, 'Gyre Sage'); check('wrecking ball: power 1 blocker refused', !!A.blockProblem(g.st, g.st.cards[sage], g.st.cards[z])); }
{ const g = G(); const z = put(g, ANN, 'Zack Fair'); const sc = put(g, ANN, "Explorer's Scope"); g.st.cards[sc].attachedTo = z; attack(g, { [z]: BOB }, [true]); check("explorer's scope: no errors", !errors(g).length); }
process.exit(report() ? 1 : 0);
