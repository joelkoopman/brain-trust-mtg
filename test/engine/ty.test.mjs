import { cards as CARDS, E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const TY = 0, BOB = 1, CAT = 2;
const G = (q = false) => game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break'], true, q);
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const life = (g, p) => g.st.players[p].life; const hand = (g, p = TY) => g.st.z[p].hand.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const P = (g, i) => E.pt(g.st, g.st.cards[i]); const kw = (g, i) => E.kwOf(g.st, g.st.cards[i]);
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attack(g, attacks, answers = [], blocks = {}) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (let k = 0; k < 6 && g.st.turn.step === 'damage'; k++) { g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); } }
// Swarmlord: second cast from the command zone enters with 4 counters; a creature with counters dies -> draw
{ const g = G(); const sw = g.st.z[TY].command[0]; g.act({ t: 'cast', p: TY, iid: sw }); resolveAll(g); check('swarmlord first cast: 2 counters', ctr(g, sw) === 2, ctr(g, sw));
  g.act({ t: 'move', p: TY, iids: [sw], to: 'graveyard' }); resolveAll(g); check('swarmlord to command zone', zone(g, sw) === 'command'); g.act({ t: 'cast', p: TY, iid: sw }); resolveAll(g); check('swarmlord second cast: 4 counters', ctr(g, sw) === 4, ctr(g, sw));
  const pg = put(g, TY, 'Purestrain Genestealer'); const h0 = hand(g); g.act({ t: 'move', p: TY, iids: [pg], to: 'graveyard' }); resolveAll(g); check('xenos cunning draw', hand(g) === h0 + 1, hand(g) - h0); }
// Ravenous X=5 draws; Exocrine X damage; Red Terror counter
{ const g = G(); const rt = put(g, TY, 'The Red Terror'); const w = put(g, BOB, 'Wakka, Devoted Guardian'); const h0 = hand(g); const lb = life(g, BOB); const ex = cast(g, TY, 'Exocrine', { x: 5 }); resolveAll(g);
  check('ravenous X=5: counters and a card', ctr(g, ex) === 5 && hand(g) === h0 + 1, [ctr(g, ex), hand(g) - h0]); check('exocrine: 5 to each player', life(g, BOB) === lb - 5 && life(g, TY) === 35); check('exocrine: wakka died, red terror died', zone(g, w) === 'graveyard' && zone(g, rt) === 'graveyard', [zone(g, w), zone(g, rt)]); }
{ const g = G(); const rt = put(g, TY, 'The Red Terror'); const zo = cast(g, TY, 'Zoanthrope', { x: 2 }); resolveAll(g, [tgt(BOB)]); check('zoanthrope 2 to Bob', life(g, BOB) === 38); check('red terror: +1 counter (red source dealt damage)', ctr(g, rt) === 1, ctr(g, rt)); }
// Broodlord distribute; Hull Breach; Harrow
{ const g = G(); const a = put(g, TY, 'Purestrain Genestealer'), b = put(g, TY, 'Biophagus'); const c0 = ctr(g, a); cast(g, TY, 'Broodlord', { x: 3 }); resolveAll(g, [d => ({ [a]: 2, [b]: 1 })]); check('broodlord distributes 3', ctr(g, a) === c0 + 2 && ctr(g, b) === 1, [ctr(g, a), ctr(g, b)]);
  const ring = put(g, BOB, 'Sol Ring'), hs = put(g, BOB, 'Hardened Scales'); cast(g, TY, 'Hull Breach'); resolveAll(g, [{ mode: [2] }, { tg: [[T('card', ring)], [T('card', hs)]] }]); check('hull breach both', zone(g, ring) === 'graveyard' && zone(g, hs) === 'graveyard');
  const land = put(g, TY, 'Forest'); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length; cast(g, TY, 'Harrow'); resolveAll(g, [{ cost: [land] }, d => d.spec.options.slice(0, 2)]);
  check('harrow: sac 1, get 2 untapped', g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length === n0 + 1 && g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i]) && g.st.cards[i].tapped).length === 0); }
// Herald's Horn: type choice, cost reduction; Icon of Ancestry anthem; Clamavus
{ const g = G(); const hh = cast(g, TY, "Herald's Horn"); resolveAll(g, ['Tyranid']); check("herald's horn chose Tyranid", g.st.cards[hh].chosenType === 'Tyranid');
  const mw = toHand(g, TY, 'Mawloc'); check('creature spell of the type costs 1 less', E.spellCost(g.st, TY, g.st.cards[mw]).generic === 0, E.spellCost(g.st, TY, g.st.cards[mw]));
  const ic = cast(g, TY, 'Icon of Ancestry'); resolveAll(g, ['Tyranid']); const pg = put(g, TY, 'Purestrain Genestealer'); check('icon: +1/+1 to Tyranids (1/1 + 2 counters + 1)', P(g, pg)[0] === 4, P(g, pg));
  put(g, TY, 'Clamavus'); check('clamavus + 2 counters = 1+2+2+1', P(g, pg)[0] === 6, P(g, pg)); }
// Death's Presence; Termagant Swarm death tokens; Haruspex
{ const g = G(); put(g, TY, "Death's Presence"); const hx = put(g, TY, 'Haruspex'); const ts = cast(g, TY, 'Termagant Swarm', { x: 3 }); resolveAll(g); const tgt0 = put(g, TY, 'Biophagus');
  g.act({ t: 'move', p: TY, iids: [ts], to: 'graveyard' }); resolveAll(g, [tgt(tgt0)]); check("termagant: three 1/1 Tyranids", named(g, 'Tyranid', TY).length === 3, named(g, 'Tyranid', TY).length);
  check("death's presence: +3 on Biophagus", ctr(g, tgt0) === 3, ctr(g, tgt0)); check('haruspex +1', ctr(g, hx) >= 1, ctr(g, hx)); }
// Genestealer Patriarch: infection then copy on death
{ const g = G(); const gp = put(g, TY, 'Genestealer Patriarch'); const w = put(g, BOB, 'Wakka, Devoted Guardian'); attack(g, { [gp]: BOB }, [tgt(w)]); check('infection counter placed', (g.st.cards[w].counters.infection || 0) === 1);
  g.act({ t: 'move', p: BOB, iids: [w], to: 'graveyard' }); resolveAll(g); const cp = g.st.bf.find(i => g.st.cards[i].copyOf === 'Wakka, Devoted Guardian' && g.st.cards[i].ctrl === TY); check('patriarch: copy of Wakka for me, a Tyranid', cp && /Tyranid/.test(CARDS.def(g.st.cards[cp]).type), cp && CARDS.def(g.st.cards[cp]).type); }
// Screamer-Killer, Hormagaunt Horde from the graveyard, Lictor
{ const g = G(); put(g, TY, 'Screamer-Killer'); cast(g, TY, 'Old One Eye'); resolveAll(g, [tgt(BOB)]); check('screamer-killer: 5 to Bob', life(g, BOB) === 35); check('old one eye: 5/5 Tyranid token', named(g, 'Tyranid', TY).length === 1);
  const tk = named(g, 'Tyranid', TY)[0]; check('old one eye: others have trample', kw(g, tk).has('trample'));
  const hh = toGy(g, TY, 'Hormagaunt Horde'); put(g, TY, 'Forest'); put(g, TY, 'Forest'); g.act({ t: 'playLand', p: TY, iid: toHand(g, TY, 'Forest') }); resolveAll(g, [true]); check('hormagaunt horde back to hand on landfall (paying {2}{G})', zone(g, hh) === 'hand');
  const l = cast(g, TY, 'Lictor'); resolveAll(g); check('lictor: no token without an opponent creature entering', named(g, 'Tyranid Warrior', TY).length === 0);
  g.act({ t: 'move', p: BOB, iids: [find(g, BOB, 'Gyre Sage')], to: 'battlefield' }); resolveAll(g); g.act({ t: 'move', p: TY, iids: [l], to: 'hand' }); cast(g, TY, l); resolveAll(g); check('lictor: token after an opponent creature entered', named(g, 'Tyranid Warrior', TY).length === 1); }
// Sporocyst, Tervigon, Tyrant Guard, Deathleaper
{ const g = G(); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length; cast(g, TY, 'Sporocyst', { x: 2 }); resolveAll(g, [d => d.spec.options.slice(0, 2)]); check('sporocyst: 2 basics', g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length === n0 + 2);
  const dl = put(g, TY, 'Deathleaper, Terror Weapon'); const pg = cast(g, TY, 'Purestrain Genestealer'); resolveAll(g); check('deathleaper: entered this turn → double strike', kw(g, pg).has('double strike'));
  passTurn(g); check('…not next turn', !kw(g, pg).has('double strike'));
  const tg = put(g, TY, 'Tyrant Guard'); activate(g, TY, tg, /Sacrifice this creature/, { sacrifice: true }); resolveAll(g); check('tyrant guard: countered creatures hexproof+indestructible', kw(g, pg).has('indestructible') && kw(g, pg).has('hexproof')); }
{ const g = G(); const tv = put(g, TY, 'Tervigon', { '+1/+1': 3 }); attack(g, { [tv]: BOB }); check('tervigon: 3 tokens', named(g, 'Tyranid', TY).length === 3, named(g, 'Tyranid', TY).length); }
// First Tyrannic War
{ const g = G(); const ft = cast(g, TY, 'The First Tyrannic War'); const ts = toHand(g, TY, 'Termagant Swarm'); for (let i = 0; i < 3; i++) put(g, TY, 'Forest'); resolveAll(g, [[ts]]);
  const lands = g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length; check('tyrannic war I: X creature enters with counters = lands', zone(g, ts) === 'battlefield' && ctr(g, ts) === lands, [zone(g, ts), ctr(g, ts), lands]);
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1', [tgt(ts)]); resolveAll(g, [tgt(ts)]); check('tyrannic war II: doubled', ctr(g, ts) === 2 * lands, ctr(g, ts)); }
// Gargoyle Flock, Ghyrson, Malanthrope, Mawloc
{ const g = G(); put(g, TY, 'Gargoyle Flock'); cast(g, TY, 'Biophagus'); resolveAll(g); goTo(g, 'end'); resolveAll(g); check('gargoyle flock: token at end step', named(g, 'Tyranid Gargoyle', TY).length === 1); }
{ const g = G(); put(g, TY, 'Ghyrson Starn, Kelermorph'); const lb = life(g, BOB); const ex = cast(g, TY, 'Exocrine', { x: 1 }); resolveAll(g); check('ghyrson: exactly 1 damage → +2', life(g, BOB) === lb - 3, lb - life(g, BOB)); }
{ const g = G(); toGy(g, BOB, 'Gyre Sage'); toGy(g, BOB, 'Path to Exile'); const ml = cast(g, TY, 'Malanthrope'); resolveAll(g, [tgt(BOB)]); check('malanthrope: exiled graveyard, +1', g.st.z[BOB].graveyard.length === 0 && ctr(g, ml) === 1); }
{ const g = G(); const w = put(g, BOB, 'Gyre Sage'); const mw = cast(g, TY, 'Mawloc', { x: 2 }); resolveAll(g, [tgt(w)]); check('mawloc: fought, exiled instead of dying', zone(g, w) === 'exile', zone(g, w)); }
// Shadow in the Warp, Harridan, Tyranid Prime, Winged Hive Tyrant
{ const g = G(); put(g, TY, 'Shadow in the Warp'); const mw = toHand(g, TY, 'Lictor'); check('shadow: first creature spell costs 2 less', E.spellCost(g.st, TY, g.st.cards[mw]).generic === 1, E.spellCost(g.st, TY, g.st.cards[mw]));
  const lb = life(g, BOB); cast(g, BOB, 'Path to Exile' === 'x' ? '' : 'Inspiring Call'); resolveAll(g); check('shadow: Bob takes 2 for his first noncreature spell', life(g, BOB) === lb - 2, lb - life(g, BOB)); }
{ const g = G(); const h = put(g, TY, 'Tyranid Harridan'); const pg = put(g, TY, 'Purestrain Genestealer'); attack(g, { [h]: BOB, [pg]: CAT }); check('harridan: gargoyle per Tyranid hit', named(g, 'Tyranid Gargoyle', TY).length === 2, named(g, 'Tyranid Gargoyle', TY).length); }
{ const g = G(); put(g, TY, 'Tyranid Prime'); const b = put(g, TY, 'Biophagus'); check('prime grants evolve', kw(g, b).has('evolve')); put(g, TY, 'Winged Hive Tyrant'); g.st.cards[b].counters['+1/+1'] = 1; check('hive tyrant: countered creature flies', kw(g, b).has('flying') && kw(g, b).has('haste')); }
// Locus, Acolyte Hybrid, Aberrant, Purestrain, Invasion, Trygon, Goliath
{ const g = G(); put(g, BOB, 'Genestealer Locus' === 'x' ? '' : 'Gyre Sage'); const l = put(g, TY, 'Genestealer Locus'); passTurn(g); const s = put(g, BOB, 'Wakka, Devoted Guardian'); goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: BOB, attacks: { [s]: TY } }); resolveAll(g); check('locus: attacker gets -1/-0', P(g, s)[0] === 3, P(g, s)); }
{ const g = G(); const ah = put(g, TY, 'Acolyte Hybrid'); const ring = put(g, BOB, 'Sol Ring'); const hb = hand(g, BOB); attack(g, { [ah]: BOB }, [tgt(ring)]); check('acolyte: destroyed artifact, owner drew', zone(g, ring) === 'graveyard' && hand(g, BOB) === hb + 1); }
{ const g = G(); const ab = put(g, TY, 'Aberrant', { '+1/+1': 2 }); const hs = put(g, BOB, 'Hardened Scales'); attack(g, { [ab]: BOB }, [tgt(hs)]); check('aberrant: destroyed enchantment', zone(g, hs) === 'graveyard'); }
{ const g = G(); const pg = put(g, TY, 'Purestrain Genestealer', { '+1/+1': 2 }); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length; attack(g, { [pg]: BOB }, [true, d => d.spec.options.slice(0, 1)]); check('purestrain: removed a counter for a land', ctr(g, pg) >= 1 && g.st.bf.filter(i => g.st.cards[i].ctrl === TY && E.isLand(g.st.cards[i])).length === n0 + 1); }
{ const g = G(); cast(g, TY, 'Tyranid Invasion'); resolveAll(g); check('invasion: two warriors', named(g, 'Tyranid Warrior', TY).length === 2); const tp = put(g, TY, 'Trygon Prime'); const w = named(g, 'Tyranid Warrior', TY)[0]; g.st.cards[w].sick = false; const gt = put(g, TY, 'Goliath Truck'); g.st.cards[gt].animated = 'eot';
  attack(g, { [tp]: BOB, [w]: BOB, [gt]: BOB }, [tgt(w), tgt(w)]); check('trygon + truck: warrior got 3 counters', ctr(g, w) === 3, ctr(g, w)); check('trygon +1 on itself', ctr(g, tp) === 1); }
// Bio-Titan can't be blocked by small creatures; Biophagus extra counter
{ const g = G(); const bt = put(g, TY, 'Hierophant Bio-Titan'); const gs = put(g, BOB, 'Gyre Sage'); check('bio-titan: power 1 blocker refused', !!A.blockProblem(g.st, g.st.cards[gs], g.st.cards[bt])); }
{ const g = G(); const bp = put(g, TY, 'Biophagus'); g.act({ t: 'addMana', p: TY, iid: bp, color: 'G' }); for (let k = 0; k < 3; k++) put(g, TY, 'Forest'); const pg = toHand(g, TY, 'Purestrain Genestealer'); g.act({ t: 'cast', p: TY, iid: pg, pay: E.autoPay(g.st, TY, E.spellCost(g.st, TY, g.st.cards[pg]), 0) }); resolveAll(g); check('biophagus: +1 counter on the creature', ctr(g, pg) === 3, ctr(g, pg)); }
// Starstorm, Aetherize, Explore
{ const g = G(); const w = put(g, BOB, 'Wakka, Devoted Guardian'); cast(g, TY, 'Starstorm', { x: 4 }); resolveAll(g); check('starstorm 4 kills Wakka', zone(g, w) === 'graveyard');
  const g2 = G(); passTurn(g2); const z = put(g2, BOB, 'Gyre Sage'); goTo(g2, 'attackers'); g2.act({ t: 'declareAttackers', p: BOB, attacks: { [z]: TY } }); resolveAll(g2); toHand(g2, TY, 'Aetherize'); g2.act({ t: 'cast', p: TY, iid: find(g2, TY, 'Aetherize') }); resolveAll(g2); check('aetherize bounces attackers', zone(g2, z) === 'hand');
  const g3 = G(); g3.act({ t: 'playLand', p: TY, iid: toHand(g3, TY, 'Forest') }); const h0 = hand(g3); cast(g3, TY, 'Explore'); resolveAll(g3); check('explore: drew and can play another land', hand(g3) === h0 + 1 && g3.st.players[TY].landDrops === 0, [hand(g3) - h0, g3.st.players[TY].landDrops]); }
process.exit(report() ? 1 : 0);
