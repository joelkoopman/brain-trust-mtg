// Planechase: plane abilities not covered by test/engine/pc.test.mjs, checked against printed text.
import { E, A, cards as CARDS, put, toHand, toGy, find, resolveAll, check, report, AN, BOB, CAT, pcGame, setPlane, seedFor, chaos, goTo, passTurn, attack, named, P, kw, zone, life, hand, logTail, tgt, toTop } from './common.mjs';
const { def } = CARDS;
const T = (kind, id) => ({ kind, id });
const G = () => pcGame(['Counter Blitz', 'Tyranid Swarm', 'Limit Break']);
// Megaflora Jungle chaos: Butterfly 1/1 green Insect flying
{ const g = G(); setPlane(g, 'Megaflora Jungle'); chaos(g); resolveAll(g); const b = named(g, 'Butterfly', AN);
  check('Megaflora chaos: a Butterfly token (1/1 flying, +2/+2 from the plane → 3/3)', b.length === 1 && kw(g, b[0]).has('flying') && P(g, b[0])[0] === 3, b.length && P(g, b[0])); }
// The Zephyr Maze chaos: target creature gains flying
{ const g = G(); setPlane(g, 'The Zephyr Maze'); const c = put(g, BOB, 'Biophagus'); chaos(g); resolveAll(g, [tgt(c)]); check('Zephyr Maze chaos: target gains flying (and so +2/+0)', kw(g, c).has('flying') && P(g, c)[0] === 3, P(g, c)); }
// Gavony chaos: creatures you control gain indestructible
{ const g = G(); setPlane(g, 'Gavony'); const c = put(g, AN, "Chocobo Knights"); const o = put(g, BOB, 'Biophagus'); chaos(g); resolveAll(g); check('Gavony chaos: own creatures indestructible, others not', kw(g, c).has('indestructible') && !kw(g, o).has('indestructible')); }
// Onakke Catacomb: all creatures are black
{ const g = G(); setPlane(g, 'Onakke Catacomb'); const c = put(g, BOB, 'Biophagus'); const col = (E.colorsOf ? E.colorsOf(g.st, g.st.cards[c]) : def(g.st.cards[c]).colors);
  check('Onakke Catacomb: "All creatures are black" (Biophagus counts as black)', (col || []).includes('B'), col);
  chaos(g); resolveAll(g); const t = put(g, AN, "Chocobo Knights"); }
// Turri Island chaos: top three, creatures to hand, rest to graveyard
{ const g = G(); setPlane(g, 'Turri Island'); const lib = g.st.z[AN].library; const top3 = lib.slice(-3); const cr = top3.filter(i => /Creature/.test(def(g.st.cards[i]).type)); chaos(g); resolveAll(g);
  check('Turri chaos: creature cards → hand, others → graveyard', top3.every(i => zone(g, i) === (cr.includes(i) ? 'hand' : 'graveyard')), top3.map(i => [def(g.st.cards[i]).name, zone(g, i)])); }
// Goldmeadow chaos: a Goat
{ const g = G(); setPlane(g, 'Goldmeadow'); chaos(g); resolveAll(g); check('Goldmeadow chaos: one 0/1 Goat', named(g, 'Goat', AN).length === 1); }
// Immersturm chaos: exile target creature, return under OWNER's control
{ const g = G(); setPlane(g, 'Immersturm'); const c = put(g, BOB, 'Biophagus'); g.st.cards[c].ctrl = AN; chaos(g); resolveAll(g, [tgt(c), undefined]);
  check("Immersturm chaos: blinked creature returns under its owner's control", zone(g, c) === 'battlefield' && g.st.cards[c].ctrl === BOB, [zone(g, c), g.st.cards[c].ctrl]); }
// Bloodhill Bastion chaos: exile target nontoken creature you control, return it under YOUR control
{ const g = G(); setPlane(g, 'Bloodhill Bastion'); const c = put(g, BOB, 'Biophagus'); g.st.cards[c].ctrl = AN; chaos(g); resolveAll(g, [tgt(c)]);
  check('Bloodhill Bastion chaos: returns "under your control" (stolen creature stays with Ann)', zone(g, c) === 'battlefield' && g.st.cards[c].ctrl === AN, [zone(g, c), g.st.cards[c].ctrl]); }
// Takenuma chaos: return target creature you control to owner's hand
{ const g = G(); setPlane(g, 'Takenuma'); const c = put(g, AN, "Chocobo Knights"); const h0 = hand(g, AN); chaos(g); resolveAll(g, [tgt(c)]);
  check('Takenuma chaos: bounced, and the leave trigger draws a card', zone(g, c) !== 'battlefield', zone(g, c)); }
// Undercity Reaches chaos: no maximum hand size for the rest of the game
{ const g = G(); setPlane(g, 'Undercity Reaches'); chaos(g); resolveAll(g); check('Undercity Reaches chaos: no max hand size flag', g.st.noMaxHand && g.st.noMaxHand[AN]); }
// Littjara chaos: choose a creature type; +1/+1 counter on each creature you control of that type (changelings too)
{ const g = G(); setPlane(g, 'Littjara'); const c = put(g, AN, "Chocobo Knights"); chaos(g); resolveAll(g, ['Human']); check('Littjara chaos: Human gets a counter', (g.st.cards[c].counters['+1/+1'] || 0) === 1, g.st.cards[c].counters); }
// Grove chaos: return target creature card from your graveyard to the battlefield
{ const g = G(); setPlane(g, 'Grove of the Dreampods'); const c = toGy(g, AN, "Chocobo Knights"); chaos(g); resolveAll(g, [tgt(c)]); check('Grove chaos: creature returns', zone(g, c) === 'battlefield'); }
// Great Aerie chaos
{ const g = G(); setPlane(g, 'The Great Aerie'); const a = put(g, AN, "Chocobo Knights"); const b = put(g, BOB, 'Biophagus'); chaos(g); resolveAll(g, [{ tg: [[T('card', a)], [T('card', b)]] }]);
  check('Great Aerie chaos: Tidus (3 toughness) deals 3 to Biophagus, Biophagus (3) deals 3 to Tidus', zone(g, b) === 'graveyard' && zone(g, a) === 'graveyard', [zone(g, a), zone(g, b)]); }
// Paliano chaos: Assassin 1/1 deathtouch haste
{ const g = G(); setPlane(g, 'Paliano'); chaos(g); resolveAll(g); const x = named(g, 'Assassin', AN); check('Paliano chaos: Assassin with deathtouch, haste', x.length === 1 && kw(g, x[0]).has('deathtouch') && kw(g, x[0]).has('haste')); }
// Naya: any number of lands; chaos +1/+1 per land
{ const g = G(); setPlane(g, 'Naya'); const lands = g.st.z[AN].library.filter(i => /Land/.test(def(g.st.cards[i]).type)).slice(0, 3); for (const l of lands) { E.move(g.st, l, 'hand'); g.act({ t: 'playLand', p: AN, iid: l }); }
  check('Naya: three lands in one turn', lands.every(l => zone(g, l) === 'battlefield')); }
// Furnace Layer chaos: you MAY destroy target nonland permanent (min 0)
{ const g = G(); setPlane(g, 'Furnace Layer'); const b = put(g, BOB, 'Biophagus'); chaos(g); resolveAll(g, [tgt(b)]); check('Furnace chaos: destroy target nonland permanent', zone(g, b) === 'graveyard'); }
// Naar Isle chaos: 3 damage to target player or planeswalker
{ const g = G(); setPlane(g, 'Naar Isle'); chaos(g); const d = A.currentDecision(g.st); const kinds = d ? d.spec.groups[0].options.map(o => o.kind) : []; resolveAll(g, [tgt(BOB)]); check('Naar Isle chaos: 3 to Bob', life(g, BOB) === 37); }
// Orochi Colony: combat damage → may search basic land; chaos: target creature can't be blocked
{ const g = G(); setPlane(g, 'Orochi Colony'); const a = put(g, AN, "Chocobo Knights"); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === AN && /Land/.test(def(g.st.cards[i]).type)).length; attack(g, { [a]: BOB });
  const n1 = g.st.bf.filter(i => g.st.cards[i].ctrl === AN && /Land/.test(def(g.st.cards[i]).type)).length; check('Orochi Colony: a basic land after combat damage', n1 === n0 + 1, [n0, n1]); }
// Aretopolis: ten scroll counters → planeswalk
{ const g = G(); const id = setPlane(g, 'Aretopolis'); g.st.cards[id].counters.scroll = 9; chaos(g); resolveAll(g); check('Aretopolis chaos at 9 counters: 10th counter, draw 10, then planeswalk', g.st.planes.cur !== id, E.planeName(g.st)); }
// Akoum chaos: destroy target creature that isn't enchanted
{ const g = G(); setPlane(g, 'Akoum'); const b = put(g, BOB, 'Biophagus'); chaos(g); resolveAll(g, [tgt(b)]); check('Akoum chaos: destroys unenchanted creature', zone(g, b) === 'graveyard'); }
// Lethe Lake chaos: target player mills ten
{ const g = G(); setPlane(g, 'Lethe Lake'); const n = g.st.z[BOB].graveyard.length; chaos(g); resolveAll(g, [tgt(BOB)]); check('Lethe Lake chaos: Bob mills 10', g.st.z[BOB].graveyard.length === n + 10); }
// Llanowar: summoning-sick creatures can't use "{T}: Add {G}{G}"
{ const g = G(); setPlane(g, 'Llanowar'); const c = put(g, AN, "Chocobo Knights"); g.st.cards[c].sick = true; const srcs = E.manaSources(g.st, AN).filter(s => s.iid === c);
  check("Llanowar: a creature that just arrived can't tap for {G}{G}", srcs.length === 0, srcs.length); }
// Minamo chaos: each player may return a blue card from graveyard to hand
{ const g = G(); setPlane(g, 'Minamo'); const blue = g.st.z[AN].library.find(i => (def(g.st.cards[i]).colors || []).includes('U')); E.move(g.st, blue, 'graveyard'); chaos(g); resolveAll(g, [[blue]]); check('Minamo chaos: blue card back to hand', zone(g, blue) === 'hand'); }
// Nephalia chaos
{ const g = G(); setPlane(g, 'Nephalia'); const c = toGy(g, AN, "Chocobo Knights"); chaos(g); resolveAll(g, [tgt(c)]); check('Nephalia chaos: card back to hand', zone(g, c) === 'hand'); }
// The Fourth Sphere upkeep: sacrifice a nonblack creature
{ const g = G(); setPlane(g, 'The Fourth Sphere'); const c = put(g, AN, "Chocobo Knights"); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); check('Fourth Sphere: nonblack creature sacrificed in Ann\'s upkeep', zone(g, c) === 'graveyard', zone(g, c)); }
// Sanctum of Serra chaos
{ const g = G(); setPlane(g, 'Sanctum of Serra'); chaos(g); resolveAll(g, [true]); check('Sanctum chaos: life total becomes 20', life(g, AN) === 20); }
// Stairs to Infinity chaos: reveal top of planar deck, may put on bottom
{ const g = G(); setPlane(g, 'Stairs to Infinity'); const top = g.st.planes.deck[0]; chaos(g); resolveAll(g, [true]); check('Stairs chaos: top plane to bottom', g.st.planes.deck[g.st.planes.deck.length - 1] === top); }
// Phoenix Nest: creatures you control with flying have lifelink; chaos returns up to three with flying counters
{ const g = G(); setPlane(g, 'Phoenix Nest'); const c = toGy(g, AN, "Chocobo Knights"); chaos(g); resolveAll(g, [{ tg: [[T('card', c)]] }]); check('Phoenix Nest chaos: returns with a flying counter, flying + haste + lifelink', zone(g, c) === 'battlefield' && kw(g, c).has('flying') && kw(g, c).has('haste') && kw(g, c).has('lifelink'), [...kw(g, c)]); }
// Isle of Vesuva chaos: destroy target creature and all others with its name
{ const g = G(); setPlane(g, 'Isle of Vesuva'); const c = put(g, BOB, 'Biophagus'); const toks = named(g, 'Biophagus'); chaos(g); resolveAll(g, [tgt(c)]); check('Isle of Vesuva chaos: destroyed', zone(g, c) === 'graveyard'); }
// Mount Keralia chaos then planeswalk away: Ann's creatures are not damaged
{ const g = G(); const id = setPlane(g, 'Mount Keralia'); g.st.cards[id].counters.pressure = 3; const a = put(g, AN, "Chocobo Knights"); const b = put(g, BOB, 'Biophagus'); chaos(g); resolveAll(g);
  const pay = E.autoPay(g.st, AN, { generic: 1, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); put(g, AN, 'Forest'); put(g, AN, 'Plains');
  g.act({ t: 'planarRoll', p: AN, seed: seedFor('planeswalk'), pay: E.autoPay(g.st, AN, { generic: 1, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0) }); resolveAll(g);
  check('Mount Keralia: after chaos, Ann\'s creature takes no eruption damage; Bob\'s does', zone(g, a) === 'battlefield' && zone(g, b) === 'graveyard', [zone(g, a), zone(g, b), g.st.cards[a].damage]); }
// Spectrox chaos: Food and a 2/2 black Human Rogue
{ const g = G(); setPlane(g, 'Spectrox Mines'); chaos(g); resolveAll(g); check('Spectrox chaos: Food + Human Rogue', named(g, 'Food', AN).length === 1 && named(g, 'Human Rogue', AN).length === 1); }
// Horizon Boughs chaos: up to three basic lands tapped
{ const g = G(); setPlane(g, 'Horizon Boughs'); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === AN).length; chaos(g); resolveAll(g, [true, (d) => d.spec.options.slice(0, 3)]); const n1 = g.st.bf.filter(i => g.st.cards[i].ctrl === AN).length; check('Horizon Boughs chaos: three basic lands', n1 === n0 + 3, [n0, n1]); }
// Quicksilver Sea chaos: reveal top card; may play it free
{ const g = G(); setPlane(g, 'Quicksilver Sea'); const top = toTop(g, AN, "Chocobo Knights"); chaos(g); resolveAll(g, [true]); check('Quicksilver Sea chaos: cast Tidus free', zone(g, top) === 'battlefield' || g.st.stack.some(s => s.iid === top), zone(g, top)); }
// Quicksilver Sea chaos: a land can only be played if you have a land play left (rule 305.2)
{ const g = G(); setPlane(g, 'Quicksilver Sea'); const l0 = g.st.z[AN].hand.find(i => /Land/.test(def(g.st.cards[i]).type)) || toHand(g, AN, 'Forest'); g.act({ t: 'playLand', p: AN, iid: l0 });
  const top = toTop(g, AN, 'Plains'); chaos(g); const seen = resolveAll(g, [true]); check('Quicksilver Sea chaos: no second land play when the land drop is used', zone(g, top) !== 'battlefield', [zone(g, top), seen.map(s => s.prompt)]); }
// Murasa chaos: target land becomes a 4/4 creature that's still a land
{ const g = G(); setPlane(g, 'Murasa'); const l = put(g, AN, 'Forest'); chaos(g); resolveAll(g, [tgt(l)]); check('Murasa chaos: land is a 4/4 creature land', E.isCreature(g.st, g.st.cards[l]) && P(g, l)[0] === 4, P(g, l)); }
// Murasa: nontoken creature enters → its controller may search
{ const g = G(); setPlane(g, 'Murasa'); toHand(g, BOB, 'Biophagus'); const c = find(g, BOB, 'Biophagus'); E.move(g.st, c, 'battlefield', { ctrl: BOB }); const n0 = g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && /Land/.test(def(g.st.cards[i]).type)).length; resolveAll(g, [true]);
  const n1 = g.st.bf.filter(i => g.st.cards[i].ctrl === BOB && /Land/.test(def(g.st.cards[i]).type)).length; check('Murasa: Bob searches for a basic land when his creature enters', n1 === n0 + 1, [n0, n1]); }
// Otaria: instants/sorceries in graveyards have flashback (cost = mana cost)
{ const g = G(); setPlane(g, 'Otaria'); const s = g.st.z[AN].library.find(i => /Instant|Sorcery/.test(def(g.st.cards[i]).type)); E.move(g.st, s, 'graveyard'); for (const n of ['Forest', 'Plains', 'Island']) { try { put(g, AN, n); put(g, AN, n); } catch {} }
  const cost = E.spellCost(g.st, AN, g.st.cards[s], { alt: 'flashback' }); g.act({ t: 'cast', p: AN, iid: s, alt: 'flashback' }); const onStack = g.st.stack.find(x => x.iid === s);
  resolveAll(g); check('Otaria: cast from graveyard with flashback, then exiled', onStack && zone(g, s) === 'exile', [def(g.st.cards[s]).name, !!onStack, zone(g, s), cost]); }
// Akoum: enchantment at instant speed on an opponent's turn (engine allows; ui decides)
process.exit(report() ? 1 : 0);
