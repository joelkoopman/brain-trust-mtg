import { cards as CARDS, E, A, find, put, toHand, toGy, cast, resolveAll, check, report, ctr } from './harness.mjs';
const { DB, def } = CARDS;
const AN = 0, BOB = 1, CAT = 2;
function game(decks = ['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], auto = true) {
  const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = a.seed ?? ((++n) * 7919 + 13); actions.push(a); E.apply(st, a); return st; };
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat'][i], deck: d, commander: DB.decks[d].commander })), seed: 42, first: 0, auto, quick: false, planechase: true });
  decks.forEach((_, i) => act({ t: 'keep', p: i, bottom: [] }));
  const g = { st, act, actions }; resolveAll(g); act({ t: 'toStep', p: 0, step: 'main1' }); resolveAll(g); return g;
}
const seedFor = res => { for (let s = 1; s < 5000; s++) { const r = Math.floor(E.rng(s)() * 6); if ((res === 'planeswalk' && r === 0) || (res === 'chaos' && r === 1) || (res === 'blank' && r > 1)) return s; } };
const setPlane = (g, name) => { const P = g.st.planes; const id = Object.values(g.st.cards).find(c => c.name === name && /^plan/.test(c.zone)).iid; if (P.cur) { g.st.cards[P.cur].zone = 'planar'; P.deck.push(P.cur); } P.deck = P.deck.filter(x => x !== id); P.cur = id; g.st.cards[id].zone = 'plane'; g.st.cards[id].counters = {}; return id; };
const zone = (g, i) => g.st.cards[i]?.zone; const life = (g, p) => g.st.players[p].life; const hand = (g, p = AN) => g.st.z[p].hand.length;
const P = (g, i) => E.pt(g.st, g.st.cards[i]); const kw = (g, i) => E.kwOf(g.st, g.st.cards[i]);
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const T = (kind, id) => ({ kind, id }); const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
function goTo(g, step, answers = []) { for (let k = 0; k < 60 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 80 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }

// the planar deck and the first plane
{ const g = game(); const Pl = g.st.planes; check('planechase: 26 planes, one face up', Pl && Pl.cur && Pl.deck.length === 25, Pl && Pl.deck.length); check('the face-up plane is logged', g.st.log.some(l => /The first plane: /.test(l.msg)));
  const re = E.replay(g.actions); check('replays to the same planar deck', JSON.stringify(re.planes) === JSON.stringify(g.st.planes)); }
// die rolls: blank, chaos, planeswalk; costs; timing
{ const g = game(); setPlane(g, 'Krosa'); const before = g.st.planes.cur;
  g.act({ t: 'planarRoll', p: AN, seed: seedFor('blank') }); check('blank roll: nothing happens', g.st.planes.cur === before && !g.st.stack.length && g.st.planes.last.res === 'blank');
  const sw = put(g, AN, 'Plains'); const pay = E.autoPay(g.st, AN, { generic: 1, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0);
  g.act({ t: 'planarRoll', p: AN, seed: seedFor('chaos'), pay }); check('second roll costs {1}', g.st.cards[sw].tapped && g.st.planes.last.cost === 1); resolveAll(g);
  check('Krosa chaos: WUBRG', ['W', 'U', 'B', 'R', 'G'].every(k => g.st.players[AN].pool[k] >= 1), g.st.players[AN].pool);
  const pay2 = E.autoPay(g.st, AN, { generic: 2, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); g.act({ t: 'planarRoll', p: AN, seed: seedFor('planeswalk') }); check('a roll that costs mana needs payment', g.st.planes.rolls.n === 2); g.act({ t: 'planarRoll', p: AN, seed: seedFor('planeswalk'), pay: pay2 }); check('planeswalk: a new plane, Krosa to the bottom', g.st.planes.cur !== before && g.st.planes.deck[g.st.planes.deck.length - 1] === before);
  g.act({ t: 'planarRoll', p: BOB, seed: seedFor('chaos') }); check("can't roll on someone else's turn", g.st.planes.last.by === AN);
  g.act({ t: 'next', p: AN }); goTo(g, 'combat'); const n0 = g.st.planes.rolls.n; g.act({ t: 'planarRoll', p: AN, seed: seedFor('chaos') }); check("can't roll outside a main phase", g.st.planes.rolls.n === n0); }
// statics
{ const g = game(); setPlane(g, 'Krosa'); const w = put(g, BOB, 'Biophagus'); check('Krosa: +2/+2', P(g, w)[0] === 3, P(g, w));
  setPlane(g, 'Sokenzan'); check('Sokenzan: +1/+1 and haste', P(g, w)[0] === 2 && kw(g, w).has('haste'));
  setPlane(g, 'Gavony'); check('Gavony: vigilance', kw(g, w).has('vigilance')); setPlane(g, 'Onakke Catacomb'); check('Onakke: deathtouch', kw(g, w).has('deathtouch'));
  setPlane(g, 'Megaflora Jungle'); check('Megaflora: +2/+2 at mana value 2 or less', P(g, w)[0] === 3, P(g, w));
  setPlane(g, 'The Zephyr Maze'); check('Zephyr Maze: non-flyers -2/-0', P(g, w)[0] === -1, P(g, w));
  setPlane(g, 'Tazeem'); const a = put(g, AN, 'Gyre Sage'); check("Tazeem: creatures can't block", !!A.blockProblem(g.st, g.st.cards[w], g.st.cards[a]));
  setPlane(g, 'Turri Island'); const c = toHand(g, AN, 'Fathom Mage'); check('Turri Island: creature spells cost 2 less', E.spellCost(g.st, AN, g.st.cards[c]).generic === 0, E.spellCost(g.st, AN, g.st.cards[c])); }
// triggered planes
{ const g = game(); setPlane(g, 'Fields of Summer'); cast(g, AN, 'Path to Exile'); resolveAll(g, [tgt(put(g, BOB, 'Biophagus'))]); check('Fields of Summer: casting gains 2', life(g, AN) === 42, life(g, AN)); }
{ const g = game(); setPlane(g, 'Goldmeadow'); g.act({ t: 'playLand', p: AN, iid: toHand(g, AN, 'Forest') }); resolveAll(g); check('Goldmeadow: three Goats', named(g, 'Goat', AN).length === 3); }
{ const g = game(); setPlane(g, 'Immersturm'); cast(g, AN, 'Fathom Mage'); resolveAll(g, [tgt(BOB)]); check('Immersturm: entering creature deals its power to Bob', life(g, BOB) === 39, life(g, BOB)); }
{ const g = game(); setPlane(g, 'Bloodhill Bastion'); const fm = cast(g, AN, 'Fathom Mage'); resolveAll(g); check('Bloodhill: double strike and haste', kw(g, fm).has('double strike') && kw(g, fm).has('haste')); }
{ const g = game(); setPlane(g, 'Takenuma'); const b = put(g, BOB, 'Biophagus'); const h = hand(g, BOB); g.act({ t: 'move', p: BOB, iids: [b], to: 'graveyard' }); resolveAll(g); check('Takenuma: its controller draws', hand(g, BOB) === h + 1); }
{ const g = game(); setPlane(g, 'Undercity Reaches'); const fm = put(g, AN, 'Gyre Sage'); g.st.cards[fm].sick = false; const h = hand(g); goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: AN, attacks: { [fm]: BOB } }); g.act({ t: 'next', p: AN }); for (const d of [BOB]) g.act({ t: 'declareBlockers', p: d, blocks: {} }); g.act({ t: 'next', p: AN }); resolveAll(g); check('Undercity Reaches: combat damage draws', hand(g) === h + 1, hand(g) - h); }
{ const g = game(); setPlane(g, 'Paliano'); const fm = put(g, AN, 'Gyre Sage'); g.st.cards[fm].sick = false; goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: AN, attacks: { [fm]: BOB } }); g.act({ t: 'next', p: AN }); g.act({ t: 'declareBlockers', p: BOB, blocks: {} }); g.act({ t: 'next', p: AN }); resolveAll(g); check('Paliano: becomes the monarch', g.st.players[AN].monarch); }
{ const g = game(); setPlane(g, 'Panopticon'); passTurn(g); passTurn(g); passTurn(g); const h0 = hand(g); goTo(g, 'main1'); resolveAll(g); check('Panopticon: two cards in the draw step', hand(g) === h0 + 2, hand(g) - h0); }
{ const g = game(); setPlane(g, 'Littjara'); passTurn(g); goTo(g, 'main1'); resolveAll(g); check('Littjara: a Shapeshifter in your upkeep', named(g, 'Shapeshifter', BOB).length === 1); }
{ const g = game(); setPlane(g, 'Grove of the Dreampods'); passTurn(g); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && E.isCreature(g.st, g.st.cards[i])).length; goTo(g, 'main1'); resolveAll(g); const n1 = g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && E.isCreature(g.st, g.st.cards[i])).length; check('Grove: a creature from the library in your upkeep', n1 === n0 + 1, [n0, n1]); }
{ const g = game(); setPlane(g, 'The Great Aerie'); const b = put(g, BOB, 'Biophagus'); passTurn(g); goTo(g, 'main1'); resolveAll(g); check('Great Aerie: bolster 3', ctr(g, b) === 3, ctr(g, b)); }
{ const g = game(); setPlane(g, 'Kilnspire District'); passTurn(g); goTo(g, 'main1'); resolveAll(g); check('Kilnspire: {R} in your first main phase', g.st.players[BOB].pool.R === 1, g.st.players[BOB].pool); }
{ const g = game(); setPlane(g, 'Naar Isle'); passTurn(g); goTo(g, 'main1'); resolveAll(g); check('Naar Isle: 1 damage on the first upkeep', life(g, BOB) === 39); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); resolveAll(g); check('Naar Isle: counters build across every upkeep (4 on Bob next time)', life(g, BOB) === 35, life(g, BOB)); }
{ const g = game(); setPlane(g, 'Aretopolis'); passTurn(g); goTo(g, 'main1'); resolveAll(g); check('Aretopolis: scroll counter, gain 1', life(g, BOB) === 41); }
{ const g = game(); setPlane(g, 'Furnace Layer'); passTurn(g); const h = [0, 1, 2].map(p => hand(g, p)); goTo(g, 'main1'); resolveAll(g); const h2 = [0, 1, 2].map(p => hand(g, p)); check('Furnace Layer: someone discarded', h2.reduce((a, b) => a + b) === h.reduce((a, b) => a + b) - 1 + 1, [h, h2]); }
// chaos with targets
{ const g = game(); setPlane(g, 'Feeding Grounds'); const fm = put(g, AN, 'Fathom Mage'); g.act({ t: 'planarRoll', p: AN, seed: seedFor('chaos') }); resolveAll(g, [tgt(fm)]); check('Feeding Grounds chaos: counters equal to mana value', ctr(g, fm) === 4, ctr(g, fm)); }
{ const g = game(); setPlane(g, 'Sokenzan'); const fm = put(g, AN, 'Gyre Sage'); g.st.cards[fm].sick = false; goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: AN, attacks: { [fm]: BOB } }); g.act({ t: 'next', p: AN }); g.act({ t: 'declareBlockers', p: BOB, blocks: {} }); goTo(g, 'main2'); resolveAll(g);
  g.act({ t: 'planarRoll', p: AN, seed: seedFor('chaos') }); resolveAll(g); check('Sokenzan chaos: attacker untapped', !g.st.cards[fm].tapped); g.act({ t: 'next', p: AN }); check('Sokenzan chaos in main 2: another combat', g.st.turn.step === 'combat', g.st.turn.step); }
{ const g = game(); setPlane(g, 'Tazeem'); put(g, AN, 'Forest'); put(g, AN, 'Forest'); put(g, AN, 'Plains'); const lands = g.st.bf.filter(i => g.st.cards[i].ctrl === AN && E.isLand(g.st.cards[i])).length; const h = hand(g); g.act({ t: 'planarRoll', p: AN, seed: seedFor('chaos') }); resolveAll(g); check('Tazeem chaos: a card per land', hand(g) === h + lands && lands === 3, [hand(g) - h, lands]); }
// manual mode: chaos is a reminder; nothing breaks
{ const g = game(['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], false); check('planechase works without automation', !!g.st.planes.cur); g.act({ t: 'planarRoll', p: AN, seed: seedFor('chaos') }); check('manual chaos goes on the stack as a reminder', g.st.stack.length === 1); }
process.exit(report() ? 1 : 0);
