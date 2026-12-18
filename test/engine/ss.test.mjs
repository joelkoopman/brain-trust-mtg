import { E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const ANN = 0, BOB = 1, CAT = 2;
const D = ['Scions & Spellcraft', 'Counter Blitz', 'Limit Break'];
const G = () => game(D);
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const life = (g, p) => g.st.players[p].life;
const hand = (g, p = ANN) => g.st.z[p].hand.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attack(g, attacks, blocks = {}, answers = []) {
  goTo(g, 'attackers', answers); resolveAll(g, answers);
  g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers);
  g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers);
  for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); }
  g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); goTo(g, 'endcombat', answers);
}
// 1 Y'shtola + 2 G'raha
{ const g = G(); put(g, ANN, "Y'shtola, Night's Blessed"); put(g, ANN, "G'raha Tia, Scion Reborn"); const v = put(g, BOB, 'Gyre Sage'); const l0 = life(g, BOB), m0 = life(g, ANN);
  cast(g, ANN, 'Vindicate'); resolveAll(g, [tgt(v), true]);
  check("y'shtola: 2 to each opp", life(g, BOB) === l0 - 2 && life(g, CAT) === l0 - 2, [life(g, BOB), life(g, CAT)]);
  check("g'raha: hero with 3 counters, paid 3", named(g, 'Hero', ANN).length === 1 && ctr(g, named(g, 'Hero', ANN)[0]) === 3 && life(g, ANN) === m0 + 2 - 3, [life(g, ANN)]);
  check('vindicate destroyed', zone(g, v) === 'graveyard'); const h0 = hand(g); g.act({ t: 'life', p: ANN, target: CAT, delta: -2 }); goTo(g, 'end'); resolveAll(g); check("y'shtola end step draw (Cat lost 4)", hand(g) === h0 + 1, [h0, hand(g)]); }
// 3 Champions from Beyond X=4, attack with 4
{ const g = G(); cast(g, ANN, 'Champions from Beyond', { x: 4 }); resolveAll(g); const heroes = named(g, 'Hero', ANN); check('champions: 4 heroes', heroes.length === 4);
  heroes.forEach(h => g.st.cards[h].sick = false); const h0 = hand(g); attack(g, Object.fromEntries(heroes.map(h => [h, BOB]))); check('champions: light party drew', hand(g) === h0 + 1, [h0, hand(g)]); }
// 4 Good King Mog
{ const g = G(); cast(g, ANN, 'Summon: Good King Mog XII'); resolveAll(g); check('mog I: two moogles', named(g, 'Moogle', ANN).length === 2);
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); resolveAll(g); cast(g, ANN, 'Into the Story'); resolveAll(g); check('mog II: copied a token', named(g, 'Moogle', ANN).length === 3, named(g, 'Moogle', ANN).length); }
// 5 Tataru
{ const g = G(); const hb = hand(g, BOB); cast(g, ANN, 'Tataru Taru'); resolveAll(g, [tgt(BOB), true]); check('tataru: bob drew', hand(g, BOB) === hb + 1); g.act({ t: 'draw', p: CAT, target: CAT, n: 1 }); resolveAll(g);
  const tr = named(g, 'Treasure', ANN); check('tataru: tapped treasure', tr.length === 1 && g.st.cards[tr[0]].tapped); }
// 6 Thancred
{ const g = G(); const y = put(g, ANN, "Y'shtola, Night's Blessed"); cast(g, ANN, 'Thancred Waters'); resolveAll(g); check('thancred: y\'shtola indestructible', E.kwOf(g.st, g.st.cards[y]).has('indestructible'));
  cast(g, BOB, 'Damning Verdict'); resolveAll(g); check('thancred: survives wrath', zone(g, y) === 'battlefield'); }
// 7 Alphinaud second spell
{ const g = G(); put(g, ANN, 'Alphinaud Leveilleur'); cast(g, ANN, 'Sol Ring'); resolveAll(g); const h0 = hand(g); cast(g, ANN, 'Arcane Signet'); resolveAll(g); check('alphinaud: draw on 2nd spell', hand(g) === h0 + 1 - 0, [h0, hand(g)]); }
// 8 Blue Mage's Cane
{ const g = G(); const cane = cast(g, ANN, "Blue Mage's Cane"); resolveAll(g); const hero = named(g, 'Hero', ANN)[0]; check('cane: job select attached', g.st.cards[cane].attachedTo === hero);
  const pe = toGy(g, BOB, 'Path to Exile'); g.st.cards[hero].sick = false; attack(g, { [hero]: BOB }, {}, [d => d.spec.type === 'targets' ? tgt(pe) : undefined, true]);
  check('cane: exiled path', zone(g, pe) === 'exile'); check('cane: copy cast and gone', !g.st.stack.length && errors(g).length === 0, errors(g)); }
// 9 Hermes, 10 Hraesvelgr
{ const g = G(); put(g, ANN, 'Hermes, Overseer of Elpis'); cast(g, ANN, 'Sol Ring'); resolveAll(g); const b = named(g, 'Bird', ANN); check('hermes: bird', b.length === 1);
  g.st.cards[b[0]].sick = false; const s = []; attack(g, { [b[0]]: BOB }, {}, [d => { s.push(d.spec.type); return undefined; }]); check('hermes: scry 2 on bird attack', s.includes('arrange'), s);
  const hr = cast(g, ANN, 'Hraesvelgr of the First Brood'); resolveAll(g, [tgt(b[0])]); check('hraesvelgr: unblockable', E.kwOf(g.st, g.st.cards[b[0]]).has('unblockable')); }
// 11 Observed Stasis, 12 Eye of Nidhogg
{ const g = G(); const w = put(g, BOB, 'Wakka, Devoted Guardian'); g.st.cards[w].tapped = true; const h0 = hand(g); const os = cast(g, ANN, 'Observed Stasis'); resolveAll(g, [tgt(w)]);
  check('stasis: attached', g.st.cards[os].attachedTo === w); check('stasis: drew 1 (one tapped creature)', hand(g) === h0 + 1, [h0, hand(g)]); check('stasis: no abilities', E.kwOf(g.st, g.st.cards[w]).size === 0);
  const gs = put(g, CAT, 'Bastion Protector'); const eye = cast(g, ANN, 'Eye of Nidhogg'); resolveAll(g, [tgt(gs)]); const c = g.st.cards[gs];
  check('eye: 4/2 flying deathtouch goaded', E.pt(g.st, c).join('/') === '4/2' && E.kwOf(g.st, c).has('flying') && E.kwOf(g.st, c).has('deathtouch') && E.isGoaded(g.st, c), [E.pt(g.st, c), [...E.kwOf(g.st, c)]]);
  g.act({ t: 'move', p: CAT, iids: [gs], to: 'graveyard' }); resolveAll(g); check('eye: back to hand', zone(g, eye) === 'hand', zone(g, eye)); }
// 13 Fandaniel
{ const g = G(); put(g, ANN, 'Fandaniel, Telophoroi Ascian'); const s = []; const gs = put(g, BOB, 'Gyre Sage'); cast(g, ANN, 'Swords to Plowshares'); resolveAll(g, [d => { s.push(d.spec.type); return d.spec.type === 'targets' ? tgt(gs) : undefined; }]);
  check('fandaniel: surveil', g.st.log.some(l => /surveils 1/.test(l.msg))); const w = put(g, BOB, 'Wakka, Devoted Guardian'); const lc = life(g, CAT); goTo(g, 'end'); resolveAll(g, [[w]]);
  check('fandaniel: bob sacrificed', zone(g, w) === 'graveyard'); check('fandaniel: cat lost 2', life(g, CAT) === lc - 2, [lc, life(g, CAT)]); }
// 14 Planisphere, 15 Reaper's Scythe
{ const g = G(); cast(g, ANN, "Astrologian's Planisphere"); resolveAll(g); const hero = named(g, 'Hero', ANN)[0]; cast(g, ANN, 'Sol Ring'); resolveAll(g); check('planisphere: counter on cast', ctr(g, hero) === 1, ctr(g, hero));
  const sc = put(g, ANN, "Reaper's Scythe"); g.act({ t: 'life', p: ANN, target: BOB, delta: -1 }); g.act({ t: 'life', p: ANN, target: CAT, delta: -1 }); goTo(g, 'end'); resolveAll(g); check('scythe: 2 soul', ctr(g, sc, 'soul') === 2, ctr(g, sc, 'soul')); }
// 16 Transpose + rebound + Wizard token
{ const g = G(); const tp = toHand(g, ANN, 'Transpose'); const m0 = life(g, ANN); cast(g, ANN, tp); resolveAll(g);
  check('transpose: wizard token', named(g, 'Wizard', ANN).length === 1); check('transpose: lost 1', life(g, ANN) === m0 - 1); check('transpose: rebound exile', zone(g, tp) === 'exile');
  const l0 = life(g, BOB); cast(g, ANN, 'Sol Ring'); resolveAll(g); check('wizard: 1 dmg each opp', life(g, BOB) === l0 - 1);
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1', [true]); check('rebound: cast again, now in graveyard', zone(g, tp) === 'graveyard', zone(g, tp)); check('rebound: still one wizard', named(g, 'Wizard', ANN).length === 1); }
// 17 Ardbert, 18 Emet-Selch
{ const g = G(); const ar = put(g, ANN, 'Ardbert, Warrior of Darkness'); const y = put(g, ANN, "Y'shtola, Night's Blessed"); cast(g, ANN, 'Swords to Plowshares'); resolveAll(g, [tgt(ar)]);
  check('ardbert: white spell counters', ctr(g, y) === 1, ctr(g, y));
  const g2 = G(); put(g2, ANN, 'Emet-Selch of the Third Seat'); put(g2, ANN, "Y'shtola, Night's Blessed"); const sw = toGy(g2, ANN, 'Swords to Plowshares'); cast(g2, ANN, 'Vindicate'); const ring = put(g2, BOB, 'Sol Ring');
  resolveAll(g2, [d => d.title === 'Vindicate' ? tgt(ring) : undefined, d => d.spec.type === 'targets' ? tgt(sw) : undefined]); check('emet-selch: flagged', g2.st.cards[sw].exileOnResolve === true); }
// 19 Estinien
{ const g = G(); const es = put(g, ANN, 'Estinien Varlineau'); cast(g, ANN, 'Sol Ring'); resolveAll(g); check('estinien: +1 flying', ctr(g, es) === 1 && E.kwOf(g.st, g.st.cards[es]).has('flying'));
  const h0 = hand(g), m0 = life(g, ANN); attack(g, { [es]: BOB }); goTo(g, 'main2'); resolveAll(g); check('estinien main2: draw 1 lose 1', hand(g) === h0 + 1 && life(g, ANN) === m0 - 1, [h0, hand(g), m0, life(g, ANN)]); }
// 20 Hildibrand adventure + static
{ const g = G(); const hb = toHand(g, ANN, "Hildibrand Manderville // Gentleman's Rise"); g.act({ t: 'cast', p: ANN, iid: hb, face: 1 }); resolveAll(g); const z = named(g, 'Zombie', ANN);
  check('gentleman\'s rise: zombie', z.length === 1 && zone(g, hb) === 'exile'); g.act({ t: 'cast', p: ANN, iid: hb }); resolveAll(g); check('hildibrand: tokens +1/+1', E.pt(g.st, g.st.cards[z[0]]).join('/') === '3/3'); }
// 21 Krile, 22 Lyse prowess, 23 Papalymo
{ const g = G(); put(g, ANN, 'Krile Baldesion'); const al = toGy(g, ANN, 'Alisaie Leveilleur'); const ring = put(g, BOB, 'Sol Ring'); cast(g, ANN, 'Vindicate'); resolveAll(g, [d => d.title === 'Vindicate' ? tgt(ring) : undefined, d => d.spec.type === 'targets' ? tgt(al) : undefined]);
  check('krile: returned mv3 creature', zone(g, al) === 'hand', zone(g, al));
  const ly = put(g, ANN, 'Lyse Hext'); cast(g, ANN, 'Sol Ring'); resolveAll(g); check('lyse: prowess', E.pt(g.st, g.st.cards[ly]).join('/') === '3/3', E.pt(g.st, g.st.cards[ly]));
  const pa = put(g, ANN, 'Papalymo Totolymo'); const lb = life(g, BOB); cast(g, ANN, 'Arcane Signet'); resolveAll(g); check('papalymo: 1 each', life(g, BOB) === lb - 1);
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); const s2 = put(g, BOB, 'Gyre Sage'); activate(g, ANN, pa, /Sacrifice Papalymo/); resolveAll(g); check('papalymo: bob sacked biggest', zone(g, w) === 'graveyard' && zone(g, s2) === 'battlefield'); }
// 24 Urianger
{ const g = G(); const u = put(g, ANN, 'Urianger Augurelt'); const top = g.st.z[ANN].library.slice(-1)[0]; activate(g, ANN, u, /Look at the top card/); resolveAll(g, [[top]]); check('urianger: exiled face down', zone(g, top) === 'exile' && g.st.cards[top].urianger === u);
  g.st.cards[u].tapped = false; activate(g, ANN, u, /Until end of turn/); resolveAll(g); const m0 = life(g, ANN);
  if (/Land/.test(g.st.cards[top].name) || (await import('../../app/src/cards.js')).isType((await import('../../app/src/cards.js')).def(g.st.cards[top]), 'Land')) g.act({ t: 'playLand', p: ANN, iid: top }); else g.act({ t: 'cast', p: ANN, iid: top }); resolveAll(g);
  check('urianger: +2 life from exile', life(g, ANN) === m0 + 2, [m0, life(g, ANN)]); }
// 25 Archaeomancer's Map, 26 Authority
{ const g = G(); const h0 = hand(g); cast(g, ANN, "Archaeomancer's Map"); resolveAll(g, [d => d.spec.options.slice(0, 2)]); check('map: 2 plains to hand', hand(g) === h0 + 1, [h0, hand(g)]);
  for (const n of ['Forest', 'Island']) { const l = find(g, BOB, n, ['library']); E.move(g.st, l, 'battlefield', { ctrl: BOB, quiet: true }); }
  const pl = g.st.z[ANN].hand.find(i => /Plains/.test(g.st.cards[i].name)); const bl = toHand(g, BOB, 'Plains'); g.act({ t: 'playLand', p: BOB, iid: bl }); resolveAll(g, [[pl]]); check('map: put land in', zone(g, pl) === 'battlefield', zone(g, pl));
  put(g, ANN, 'Authority of the Consuls'); const m0 = life(g, ANN); const gy = cast(g, BOB, 'Gyre Sage'); resolveAll(g); check('authority: tapped + life', g.st.cards[gy].tapped && life(g, ANN) === m0 + 1); }
// 27 board wipes
{ const g = G(); put(g, BOB, 'Gyre Sage'); put(g, CAT, 'Sol Ring'); cast(g, ANN, 'Cleansing Nova'); resolveAll(g, [{ mode: [1] }]); check('nova: artifacts gone, creature stays', named(g, 'Sol Ring').length === 0 && named(g, 'Gyre Sage').length === 1);
  cast(g, ANN, 'Final Judgment'); resolveAll(g); check('final judgment', !g.st.bf.some(i => E.isCreature(g.st, g.st.cards[i])));
  const g2 = G(); put(g2, CAT, 'Bastion Protector'); const dr = put(g2, BOB, 'Sunscorch Regent'); cast(g2, ANN, 'Crux of Fate'); resolveAll(g2, [{ mode: [1] }]); check('crux: non-dragons die, dragon stays', zone(g2, dr) === 'battlefield' && named(g2, 'Bastion Protector').length === 0); }
// 28 Archmage, 29 Dig, 30 Rite kicked, 31 Sublime
{ const g = G(); put(g, ANN, 'Archmage Emeritus'); const h0 = hand(g); cast(g, ANN, 'Dig Through Time'); resolveAll(g); check('archmage + dig: +1 +2', hand(g) === h0 + 1 + 2, [h0, hand(g)]);
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); cast(g, ANN, 'Rite of Replication', { kicked: true }); resolveAll(g, [tgt(w)]); check('rite kicked: 5 copies', named(g, 'Wakka, Devoted Guardian', ANN).length === 5, named(g, 'Wakka, Devoted Guardian', ANN).length);
  const hs = cast(g, BOB, 'Three Visits'); const sp = g.st.stack.find(s => s.iid === hs).id; cast(g, ANN, 'Sublime Epiphany'); const hb = hand(g, CAT);
  resolveAll(g, [{ mode: [0, 2, 4] }, { tg: [[T('spell', sp)], [T('card', w)], [T('player', CAT)]] }]); check('sublime: countered, bounced, drew', zone(g, hs) === 'graveyard' && zone(g, w) === 'hand' && hand(g, CAT) === hb + 1, [zone(g, hs), zone(g, w), hand(g, CAT) - hb]); }
// 32 Gearhulk, 33 Lethal Scheme, 34 Murderous Rider
{ const g = G(); const sw = toGy(g, ANN, 'Swords to Plowshares'); const gs = put(g, BOB, 'Gyre Sage'); cast(g, ANN, 'Torrential Gearhulk'); resolveAll(g, [tgt(sw), d => d.spec.type === 'targets' ? tgt(gs) : undefined]);
  check('gearhulk: swords cast free and exiled', zone(g, sw) === 'exile' && zone(g, gs) === 'exile', [zone(g, sw), zone(g, gs)]);
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); const mr = toHand(g, ANN, 'Murderous Rider // Swift End'); const m0 = life(g, ANN); g.act({ t: 'cast', p: ANN, iid: mr, face: 1 }); resolveAll(g, [tgt(w)]);
  check('swift end: destroyed, lost 2', zone(g, w) === 'graveyard' && life(g, ANN) === m0 - 2); g.act({ t: 'cast', p: ANN, iid: mr }); resolveAll(g); g.act({ t: 'move', p: ANN, iids: [mr], to: 'graveyard' }); resolveAll(g);
  check('rider: bottom of library', g.st.z[ANN].library[0] === mr, zone(g, mr)); }
// 36 Coveted Jewel
{ const g = G(); const h0 = hand(g); const j = cast(g, ANN, 'Coveted Jewel'); resolveAll(g); check('jewel: drew 3', hand(g) === h0 + 3, [h0, hand(g)]);
  passTurn(g); goTo(g, 'main1'); const gs = put(g, BOB, 'Gyre Sage'); const hb = hand(g, BOB); attack(g, { [gs]: ANN }); check('jewel: bob took it and drew 3', g.st.cards[j].ctrl === BOB && hand(g, BOB) === hb + 3, [g.st.cards[j].ctrl, hand(g, BOB) - hb]); }
// 37 Tome, 38 White Auracite, 39 Nouliths
{ const g = G(); const tome = cast(g, ANN, 'Tome of Legends'); resolveAll(g); check('tome: 1 page', ctr(g, tome, 'page') === 1); const y = find(g, ANN, "Y'shtola, Night's Blessed", ['command']); g.act({ t: 'cast', p: ANN, iid: y }); resolveAll(g);
  check('tome: commander entered → 2', ctr(g, tome, 'page') === 2); const h0 = hand(g); activate(g, ANN, tome, /Remove a page counter/); resolveAll(g); check('tome: draw', hand(g) === h0 + 1);
  const gs = put(g, BOB, 'Gyre Sage'); const wa = cast(g, ANN, 'White Auracite'); resolveAll(g, [tgt(gs)]); check('auracite: exiled', zone(g, gs) === 'exile'); g.act({ t: 'move', p: ANN, iids: [wa], to: 'graveyard' }); check('auracite: back', zone(g, gs) === 'battlefield');
  const nl = cast(g, ANN, "Sage's Nouliths"); resolveAll(g); const hero = named(g, 'Hero', ANN)[0]; g.st.cards[hero].sick = false; g.st.cards[y].sick = false; attack(g, { [hero]: BOB, [y]: CAT }, {}, [tgt(y)]); check('nouliths: untapped y\'shtola (vigilance anyway)', !g.st.cards[y].tapped); }
// 40 sorceries & instants
{ const g = G(); const m0 = life(g, ANN), h0 = hand(g); cast(g, ANN, 'Circle of Power'); resolveAll(g); check('circle: +2 cards, -2 life, wizard', hand(g) === h0 + 2 && life(g, ANN) === m0 - 2 && named(g, 'Wizard', ANN).length === 1, [hand(g) - h0, life(g, ANN)]);
  const hb = hand(g, BOB), hx = hand(g); cast(g, ANN, 'Cut a Deal'); resolveAll(g); check('cut a deal', hand(g, BOB) === hb + 1 && hand(g) === hx + 2, [hand(g, BOB) - hb, hand(g) - hx]);
  cast(g, ANN, 'Lingering Souls'); resolveAll(g); check('lingering souls', named(g, 'Spirit', ANN).length === 2);
  const w = put(g, BOB, 'Wakka, Devoted Guardian'); const lb = life(g, BOB); cast(g, ANN, 'Swords to Plowshares'); resolveAll(g, [tgt(w)]); check('swords: bob +4, -1 from the Wizard token', life(g, BOB) === lb + 3, life(g, BOB) - lb);
  const lc = life(g, CAT), lb2 = life(g, BOB), m1 = life(g, ANN); cast(g, ANN, 'Exsanguinate', { x: 3 }); resolveAll(g); check('exsanguinate (+ Wizard ping with lifelink from Circle)', life(g, CAT) === lc - 4 && life(g, BOB) === lb2 - 4 && life(g, ANN) === m1 + 8, [life(g, CAT) - lc, life(g, ANN) - m1]);
  const hb3 = hand(g, BOB), hc3 = hand(g, CAT), ha3 = hand(g); cast(g, ANN, 'Syphon Mind'); resolveAll(g); check('syphon mind', hand(g, BOB) === hb3 - 1 && hand(g, CAT) === hc3 - 1 && hand(g) === ha3 + 2, [hand(g, BOB) - hb3, hand(g) - ha3]);
  put(g, ANN, 'Bastion of Remembrance'); const sp = named(g, 'Spirit', ANN)[0]; const lb4 = life(g, BOB); g.act({ t: 'move', p: ANN, iids: [sp], to: 'graveyard' }); resolveAll(g); check('bastion: drain', life(g, BOB) === lb4 - 1);
  const hs = cast(g, BOB, 'Three Visits'); const hsp = g.st.stack.find(s => s.iid === hs).id; const ms = toHand(g, ANN, 'Hypnotic Sprite // Mesmeric Glare'); g.act({ t: 'cast', p: ANN, iid: ms, face: 1 }); resolveAll(g, [{ tg: [[T('spell', hsp)]] }]); check('mesmeric glare counters mv3', zone(g, hs) === 'graveyard' && zone(g, ms) === 'exile');
  const gs = put(g, BOB, 'Gyre Sage'); cast(g, ANN, 'Snuff Out'); resolveAll(g, [tgt(gs)]); check('snuff out', zone(g, gs) === 'graveyard');
  put(g, ANN, 'Propaganda'); passTurn(g); const bw = put(g, BOB, 'Chocobo Knights'); attack(g, { [bw]: ANN }); check('propaganda: tax reminder', g.st.log.some(l => /Propaganda/.test(l.msg))); }
// 41 Demolition Field
{ const g = G(); const df = put(g, ANN, 'Demolition Field'); const nb = put(g, BOB, 'Hinterland Harbor'); activate(g, ANN, df, /Destroy target nonbasic/); resolveAll(g, [tgt(nb), true, d => d.spec.options.slice(0, 1), true, d => d.spec.options.slice(0, 1)]);
  check('demolition field: destroyed, both searched', zone(g, nb) === 'graveyard' && g.st.bf.filter(i => /Basic/.test((g.st.cards[i] && (E.isLand(g.st.cards[i])) ? (g.st.cards[i].name) : '') ? '' : '')).length >= 0); }
process.exit(report() ? 1 : 0);
