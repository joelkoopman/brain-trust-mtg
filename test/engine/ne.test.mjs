import { cards as CARDS, E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const AN = 0, BOB = 1, CAT = 2;
const G = (q = false) => game(['Necron Dynasties', 'Tyranid Swarm', 'Limit Break'], true, q);
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const life = (g, p) => g.st.players[p].life; const hand = (g, p = AN) => g.st.z[p].hand.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const P = (g, i) => E.pt(g.st, g.st.cards[i]); const kw = (g, i) => E.kwOf(g.st, g.st.cards[i]);
const creaturesOf = (g, p) => g.st.bf.filter(i => g.st.cards[i].ctrl === p && E.isCreature(g.st, g.st.cards[i]));
const mv = (g, i, to, p = AN, extra = {}) => { g.act({ t: 'move', p, iids: [i], to, ...extra }); };
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attack(g, attacks, answers = [], blocks = {}) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (let k = 0; k < 6 && g.st.turn.step === 'damage'; k++) { g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); } }
const warriors = (g, p = AN) => named(g, 'Necron Warrior', p);

// Lokhust Heavy Destroyer: everyone sacrifices a creature
{ const g = G(); const fo = put(g, AN, 'Flayed One'); const b = put(g, BOB, 'Biophagus'); const c = put(g, CAT, 'Barret Wallace'); const lk = cast(g, AN, 'Lokhust Heavy Destroyer'); resolveAll(g, [d => [fo]]);
  check('lokhust: Ann sacrificed Flayed One, Bob and Cat each lost theirs', zone(g, fo) === 'graveyard' && zone(g, b) === 'graveyard' && zone(g, c) === 'graveyard' && zone(g, lk) === 'battlefield', [zone(g, fo), zone(g, b), zone(g, c), zone(g, lk)]); }
// Royal Warden, Night Scythe, Necron Deathmark, Shard of the Nightbringer
{ const g = G(); cast(g, AN, 'Royal Warden'); resolveAll(g); const w = warriors(g); check('royal warden: two tapped warriors', w.length === 2 && w.every(i => g.st.cards[i].tapped));
  cast(g, AN, 'Night Scythe'); resolveAll(g); check('night scythe: a warrior', warriors(g).length === 3);
  const b = put(g, BOB, 'Biophagus'); const gy0 = g.st.z[BOB].graveyard.length; cast(g, AN, 'Necron Deathmark'); resolveAll(g, [{ tg: [[T('card', b)], [T('player', BOB)]] }]); check('deathmark: destroyed + Bob milled 3', zone(g, b) === 'graveyard' && g.st.z[BOB].graveyard.length === gy0 + 4, g.st.z[BOB].graveyard.length - gy0);
  cast(g, AN, 'Shard of the Nightbringer'); resolveAll(g, [tgt(BOB)]); check('nightbringer: Bob 40→20, Ann +20', life(g, BOB) === 20 && life(g, AN) === 60, [life(g, BOB), life(g, AN)]);
  const g2 = G(); const sn = find(g2, AN, 'Shard of the Nightbringer'); mv(g2, sn, 'battlefield'); resolveAll(g2); check("nightbringer: no drain when it wasn't cast", life(g2, BOB) === 40); }
// Psychomancer, Shard of the Void Dragon, Canoptek Spyder, Skorpekh Destroyer
{ const g = G(); const ps = put(g, AN, 'Psychomancer'); const vd = put(g, AN, 'Shard of the Void Dragon'); const sr = put(g, AN, 'Sol Ring'); mv(g, sr, 'graveyard'); resolveAll(g, [tgt(BOB)]);
  check('psychomancer: Bob -1, Ann +1', life(g, BOB) === 39 && life(g, AN) === 41, [life(g, BOB), life(g, AN)]); check('void dragon: +2 counters', ctr(g, vd) === 2);
  const tk = put(g, BOB, 'Sol Ring' === 'x' ? '' : 'Biophagus'); const bobRing = find(g, CAT, 'Sol Ring'); mv(g, bobRing, 'battlefield', CAT, { ctrl: CAT }); resolveAll(g); mv(g, bobRing, 'exile', CAT); resolveAll(g, [tgt(BOB)]); check("void dragon: an opponent's artifact exiled also counts", ctr(g, vd) === 4, ctr(g, vd)); check("psychomancer: not for an opponent's artifact", life(g, BOB) === 39);
  const sp = put(g, AN, 'Canoptek Spyder'); const sd = put(g, AN, 'Skorpekh Destroyer'); const h0 = hand(g); cast(g, AN, 'Flayed One'); resolveAll(g); check('spyder draws for a nontoken artifact creature', hand(g) === h0 + 1, hand(g) - h0); check('skorpekh destroyer: first strike', kw(g, sd).has('first strike'));
  const h1 = hand(g); cast(g, AN, 'Royal Warden'); resolveAll(g); check('spyder: draws for Royal Warden but not its tokens', hand(g) === h1 + 1, hand(g) - h1); }
// Skorpekh Lord and Cryptothrall statics; Triarch Stalker
{ const g = G(); put(g, AN, 'Skorpekh Lord'); put(g, AN, 'Cryptothrall'); const fo = put(g, AN, 'Flayed One'); check('skorpekh lord: +1/+0 and menace', P(g, fo)[0] === 5 && kw(g, fo).has('menace'), P(g, fo)); check('cryptothrall: hexproof', kw(g, fo).has('hexproof'));
  const g2 = G(); const ts = put(g2, AN, 'Triarch Stalker'); const fo2 = put(g2, AN, 'Flayed One'); goTo(g2, 'combat', [d => BOB]); resolveAll(g2, [d => BOB]); check('stalker chose Bob', g2.st.cards[ts].chosenOpp === BOB, g2.st.cards[ts].chosenOpp);
  goTo(g2, 'attackers'); g2.act({ t: 'declareAttackers', p: AN, attacks: { [fo2]: BOB } }); resolveAll(g2); check('stalker: attacker of Bob has menace', kw(g2, fo2).has('menace')); }
// Imotekh: artifact card leaving the graveyard makes warriors; Grand Strategist
{ const g = G(); put(g, AN, 'Imotekh the Stormlord'); const sr = toGy(g, AN, 'Sol Ring'); mv(g, sr, 'hand'); resolveAll(g); check('imotekh: two warriors', warriors(g).length === 2, warriors(g).length);
  const w = warriors(g)[0]; goTo(g, 'combat', [tgt(w)]); resolveAll(g, [tgt(w)]); check('grand strategist: +2/+2 and menace', P(g, w)[0] === 4 && kw(g, w).has('menace'), P(g, w)); }
// Biotransference: creature spells are artifacts; each makes a warrior
{ const g = G(); put(g, AN, 'Biotransference'); const l0 = life(g, AN); const sn = cast(g, AN, 'Shard of the Nightbringer'); resolveAll(g, [tgt(BOB)]); check('biotransference: lose 1 and a warrior', warriors(g).length === 1 && life(g, AN) === l0 - 1 + 20, [warriors(g).length, life(g, AN)]); check('shard counts as an artifact now', E.isArtifactNow(g.st, g.st.cards[sn])); }
// Living Death; Mutilate; Defile; Go for the Throat; Their Name Is Death
{ const g = G(); const a1 = toGy(g, AN, 'Flayed One'); const b1 = toGy(g, BOB, 'Biophagus'); const live = put(g, CAT, 'Barret Wallace'); cast(g, AN, 'Living Death'); resolveAll(g);
  check('living death: graveyards come back, battlefield goes', zone(g, a1) === 'battlefield' && zone(g, b1) === 'battlefield' && zone(g, live) === 'graveyard', [zone(g, a1), zone(g, b1), zone(g, live)]); }
{ const g = G(); for (let i = 0; i < 4; i++) put(g, AN, 'Swamp'); const bc = put(g, CAT, 'Barret Wallace'); const fo = put(g, AN, 'Lychguard'); cast(g, AN, 'Mutilate'); resolveAll(g); check('mutilate with 4 Swamps: 4/4 and 2/3 die', zone(g, bc) === 'graveyard' && zone(g, fo) === 'graveyard', [zone(g, bc), zone(g, fo)]);
  const r = put(g, CAT, 'Red XIII, Proud Warrior'); cast(g, AN, 'Defile'); resolveAll(g, [tgt(r)]); check('defile -4/-4 kills Red XIII', zone(g, r) === 'graveyard', zone(g, r)); }
{ const g = G(); const fo = put(g, AN, 'Flayed One'); const bc = put(g, CAT, 'Barret Wallace'); const sh = put(g, AN, 'Shard of the Void Dragon'); cast(g, AN, 'Go for the Throat'); const d = A.currentDecision(g.st); const ids = d ? d.spec.groups[0].options.map(o => o.id) : []; check("go for the throat can't target an artifact creature", !ids.includes(fo) && ids.includes(bc), ids); resolveAll(g, [tgt(bc)]);
  const b2 = put(g, BOB, 'Biophagus'); cast(g, AN, 'Their Name Is Death'); resolveAll(g); check('their name is death: nonartifacts die, artifacts stay', zone(g, b2) === 'graveyard' && zone(g, sh) === 'graveyard' && zone(g, fo) === 'battlefield'); }
// Darkness
{ const g = G(); const fo = put(g, AN, 'Flayed One'); cast(g, AN, 'Darkness'); resolveAll(g); attack(g, { [fo]: BOB }); check('darkness: no combat damage', life(g, BOB) === 40 && life(g, AN) === 40); }
// Their Number Is Legion from the graveyard
{ const g = G(); put(g, AN, 'Sol Ring'); const tn = toGy(g, AN, 'Their Number Is Legion'); g.act({ t: 'cast', p: AN, iid: tn, x: 2 }); resolveAll(g); check('legion: 2 tapped warriors', warriors(g).length === 2 && warriors(g).every(i => g.st.cards[i].tapped)); check('legion: gain life per artifact (3)', life(g, AN) === 43, life(g, AN)); check('legion exiles itself', zone(g, tn) === 'exile', zone(g, tn)); }
// Caged Sun, Hedron Archive, Unstable Obelisk, Myriad Landscape, Cranial Plating
{ const g = G(); const cs = cast(g, AN, 'Caged Sun'); resolveAll(g, ['B']); const fo = put(g, AN, 'Flayed One'); check('caged sun: black creatures +1/+1', P(g, fo)[0] === 5, P(g, fo)); const sw = put(g, AN, 'Swamp'); g.act({ t: 'addMana', p: AN, iid: sw, color: 'B' }); check('caged sun: Swamp makes BB', g.st.players[AN].pool.B === 2, g.st.players[AN].pool);
  const ha = put(g, AN, 'Hedron Archive'); const h0 = hand(g); activate(g, AN, ha, /Draw two/, { sacrifice: true }); resolveAll(g); check('hedron archive: draw 2', hand(g) === h0 + 2);
  const uo = put(g, AN, 'Unstable Obelisk'); const rx = put(g, CAT, 'Red XIII, Proud Warrior'); activate(g, AN, uo, /Destroy target permanent/, { sacrifice: true }); resolveAll(g, [tgt(rx)]); check('obelisk destroys', zone(g, rx) === 'graveyard');
  const ml = put(g, AN, 'Myriad Landscape'); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === AN && E.isLand(g.st.cards[i])).length; activate(g, AN, ml, /Search your library/, { sacrifice: true }); resolveAll(g); const lands = g.st.bf.filter(i => g.st.cards[i].ctrl === AN && E.isLand(g.st.cards[i]));
  check('myriad landscape: two basics', lands.length === n0 + 1, lands.length - n0);
  const cp = put(g, AN, 'Cranial Plating'); g.act({ t: 'attach', p: AN, iid: cp, to: fo }); const arts = g.st.bf.filter(i => g.st.cards[i].ctrl === AN && E.isArtifactNow(g.st, g.st.cards[i])).length; check('cranial plating: +1/+0 per artifact', P(g, fo)[0] === 5 + arts, [P(g, fo), arts]); }
// Chronomancer, Cryptek, Illuminor Szeras, Necron Overlord
{ const g = G(); const ch = put(g, AN, 'Chronomancer'); const sr = put(g, AN, 'Sol Ring'); const h0 = hand(g); activate(g, AN, ch, /Sacrifice another artifact/); resolveAll(g, [{ cost: [sr] }]); check('chronomancer: sacrificed Sol Ring, drew', zone(g, sr) === 'graveyard' && hand(g) === h0 + 1);
  const cr = put(g, AN, 'Cryptek'); const fo = put(g, AN, 'Flayed One'); activate(g, AN, cr, /Choose another target/); resolveAll(g, [tgt(fo)]); mv(g, fo, 'graveyard'); resolveAll(g); check('cryptek: returned tapped', zone(g, fo) === 'battlefield' && g.st.cards[fo].tapped, zone(g, fo));
  const sz = put(g, AN, 'Illuminor Szeras'); const ly = put(g, AN, 'Lychguard'); g.st.players[AN].pool = {}; activate(g, AN, sz, /Sacrifice another creature/); resolveAll(g, [{ cost: [ly] }]); check('szeras: BBB for a mana value 3 creature', g.st.players[AN].pool.B === 3 && zone(g, ly) === 'graveyard', g.st.players[AN].pool);
  check("szeras isn't a plain tap-for-mana ability", !CARDS.manaAbilities(CARDS.def(g.st.cards[sz]), g.st.cards[sz]).length); }
{ const g = G(); const ov = put(g, AN, 'Necron Overlord'); const a1 = put(g, AN, 'Sol Ring'), a2 = put(g, AN, 'Mind Stone' === 'x' ? '' : 'Arcane Signet'); for (let i = 0; i < 2; i++) put(g, AN, 'Swamp'); activate(g, AN, ov, /Relentless March|Tap X/); resolveAll(g, [{ cost: [a1, a2] }, tgt(BOB)]);
  check('overlord: X=2, Bob loses 2', life(g, BOB) === 38 && g.st.cards[a1].tapped && g.st.cards[a2].tapped, life(g, BOB)); }
// Tomb Blade: defending player chooses
{ const g = G(); const tb = put(g, AN, 'Tomb Blade'); const b1 = put(g, BOB, 'Biophagus'); put(g, BOB, 'Lictor'); attack(g, { [tb]: BOB }, [false]); check('tomb blade: Bob declined the sacrifice and lost 2 more', life(g, BOB) === 40 - 5 - 2, life(g, BOB));
  const g2 = G(); const tb2 = put(g2, AN, 'Tomb Blade'); const b2 = put(g2, BOB, 'Biophagus'); attack(g2, { [tb2]: BOB }, [true, [b2]]); check('tomb blade: Bob sacrificed instead', zone(g2, b2) === 'graveyard' && life(g2, BOB) === 35); }
// War in Heaven, Scarab Swarm, unearth: Tomb Sentinel and Praetorian
{ const g = G(); const h0 = hand(g); cast(g, AN, 'The War in Heaven'); resolveAll(g); check('war in heaven I: draw 3, lose 3', hand(g) === h0 + 3 && life(g, AN) === 37, [hand(g) - h0, life(g, AN)]); }
{ const g = G(); toGy(g, BOB, 'Forest'); toGy(g, BOB, 'Biophagus'); const sr = find(g, CAT, 'Sol Ring'); E.move(g.st, sr, 'graveyard'); cast(g, AN, 'Canoptek Scarab Swarm'); resolveAll(g, [tgt(BOB)]); check('scarab swarm: one insect for the Forest', named(g, 'Insect', AN).length === 1 && g.st.z[BOB].graveyard.length === 0, named(g, 'Insect', AN).length); }
{ const g = G(); const ts = toGy(g, AN, 'Canoptek Tomb Sentinel'); const rx = put(g, CAT, 'Red XIII, Proud Warrior'); mv(g, ts, 'battlefield', AN, { unearth: true }); resolveAll(g, [tgt(rx)]); check('tomb sentinel unearthed: exiled Red XIII', zone(g, rx) === 'exile');
  const tp = toGy(g, AN, 'Triarch Praetorian'); const h0 = hand(g); mv(g, tp, 'battlefield', AN, { unearth: true }); resolveAll(g); check('praetorian from graveyard: draw 2 lose 2', hand(g) === h0 + 2 && life(g, AN) === 38);
  const tp2 = find(g, AN, 'Night Scythe'); const h1 = hand(g); cast(g, AN, 'Night Scythe'); resolveAll(g); check('night scythe cast normally draws nothing', hand(g) === h1 - 0); }
// Resurrection Orb
{ const g = G(); const ro = put(g, AN, 'Resurrection Orb'); const fo = put(g, AN, 'Lychguard'); g.act({ t: 'attach', p: AN, iid: ro, to: fo }); check('orb: lifelink', kw(g, fo).has('lifelink')); mv(g, fo, 'graveyard'); resolveAll(g); check('orb: still in the graveyard now', zone(g, fo) === 'graveyard'); goTo(g, 'end'); resolveAll(g); check('orb: back at the end step', zone(g, fo) === 'battlefield', zone(g, fo)); }
// Ghost Ark crew, Necron Monolith attack, Sautekh Immortal, Hexmark Destroyer
{ const g = G(); const ga = put(g, AN, 'Ghost Ark'); const fo = put(g, AN, 'Flayed One'); g.act({ t: 'activate', p: AN, iid: ga, text: 'Crew 2', crewWith: [fo] }); resolveAll(g); check('ghost ark crewed: unearth {3} on', g.st.ghostArk?.[AN] === g.st.turn.n); }
{ const g = G(); const nm = put(g, AN, 'Necron Monolith'); g.st.cards[nm].animated = 'eot'; for (const n of ['Flayed One', 'Lychguard', 'Swamp']) { const i = find(g, AN, n); g.st.z[AN].library.splice(g.st.z[AN].library.indexOf(i), 1); g.st.z[AN].library.push(i); } attack(g, { [nm]: BOB }); check('monolith: two creature cards milled → two warriors', warriors(g).length === 2, warriors(g).length); }
{ const g = G(); const b = put(g, BOB, 'Biophagus'); const c = put(g, CAT, 'Barret Wallace'); mv(g, b, 'graveyard', BOB); mv(g, c, 'graveyard', CAT); const si = cast(g, AN, 'Sautekh Immortal'); resolveAll(g); check('sautekh: +2 for two deaths', ctr(g, si) === 2, ctr(g, si)); }
{ const g = G(); const hx = put(g, AN, 'Hexmark Destroyer'); const b = put(g, BOB, 'Biophagus'); attack(g, { [hx]: BOB }, [], { [BOB]: { [b]: hx } }); check('hexmark: one blocker removed, 6 damage dealt', life(g, BOB) === 34, life(g, BOB)); }
// Beacon of Unrest, Dread Return flashback, Technomancer, Szarekh, Anrakyr, Lychguard, Out of the Tombs, Sculpting Steel
{ const g = G(); const bl = toGy(g, BOB, 'Lictor'); const bc = cast(g, AN, 'Beacon of Unrest'); resolveAll(g, [tgt(bl)]); check("beacon: Bob's Lictor is mine", zone(g, bl) === 'battlefield' && g.st.cards[bl].ctrl === AN); check('beacon shuffled into library', zone(g, bc) === 'library', zone(g, bc)); }
{ const g = G(); const ws = [put(g, AN, 'Flayed One'), put(g, AN, 'Lychguard'), put(g, AN, 'Chronomancer')]; const dr = toGy(g, AN, 'Dread Return'); const tgtC = toGy(g, AN, 'Tomb Blade'); g.act({ t: 'cast', p: AN, iid: dr, alt: 'flashback' }); resolveAll(g, [{ cost: ws }, tgt(tgtC)]);
  check('dread return flashback: sacrificed 3, returned Tomb Blade, exiled', ws.every(i => zone(g, i) === 'graveyard') && zone(g, tgtC) === 'battlefield' && zone(g, dr) === 'exile', [ws.map(i => zone(g, i)), zone(g, tgtC), zone(g, dr)]); }
{ const g = G(); const a = toGy(g, AN, 'Flayed One'), b = toGy(g, AN, 'Chronomancer'); cast(g, AN, 'Technomancer'); resolveAll(g, [[a], [b], []]); check('technomancer: returned Flayed One + Chronomancer (3+2)', zone(g, a) === 'battlefield' && zone(g, b) === 'battlefield', [zone(g, a), zone(g, b)]); }
{ const g = G(); const sz = put(g, AN, 'Szarekh, the Silent King' === 'x' ? '' : 'Lychguard'); const szk = g.st.z[AN].command[0]; mv(g, szk, 'battlefield'); g.st.cards[szk].sick = false; const fo = find(g, AN, 'Flayed One'); g.st.z[AN].library.splice(g.st.z[AN].library.indexOf(fo), 1); g.st.z[AN].library.push(fo); attack(g, { [szk]: BOB }, [[fo]]); check('szarekh: milled Flayed One into hand', zone(g, fo) === 'hand', zone(g, fo)); }
{ const g = G(); const an = put(g, AN, 'Anrakyr the Traveller'); const hc = toHand(g, AN, 'Hedron Archive'); attack(g, { [an]: BOB }, [[hc]]); check('anrakyr: Hedron Archive cast for 4 life', zone(g, hc) === 'battlefield' && life(g, AN) === 36, [zone(g, hc), life(g, AN)]); }
{ const g = G(); const ly = put(g, AN, 'Lychguard'); const im = toGy(g, AN, 'Imotekh the Stormlord'); activate(g, AN, ly, /Return all legendary/, { sacrifice: true }); resolveAll(g); check('lychguard: legend back to hand', zone(g, im) === 'hand'); }
{ const g = G(); const ot = put(g, AN, 'Out of the Tombs'); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'draw'); check('out of the tombs: 2 eon counters', ctr(g, ot, 'eon') === 2); }
{ const g = G(); const sr = put(g, AN, 'Sol Ring'); const ss = cast(g, AN, 'Sculpting Steel'); resolveAll(g, [[sr]]); check('sculpting steel copies Sol Ring', CARDS.def(g.st.cards[ss]).name === 'Sol Ring'); }
process.exit(report() ? 1 : 0);
