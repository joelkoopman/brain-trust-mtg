// Side effects: Overgrowth in autopay, Biophagus only for creature spells, protection SBA (auras), goad, plane statics by hand, Onakke colours.
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, find, goTo, passTurn, pcGame, setPlane, P, kw } from './common.mjs';
const Bot = await import('../../app/src/bot.js');
const { def } = CARDS;
const poolSum = (g, p) => Object.values(g.st.players[p].pool || {}).reduce((a, b) => a + b, 0);
const castPay = (g, p, iid, extra = {}) => { const pay = E.autoPay(g.st, p, E.spellCost(g.st, p, g.st.cards[iid], {}), 0, 0); g.act({ t: 'cast', p, iid, pay, ...extra }); return pay; };
const attachOg = (g, land) => { const og = put(g, AN, 'Overgrowth'); g.st.cards[og].attachedTo = land; return og; };

// --- Overgrowth
// a) The {G}{G} that a {G} spell doesn't need: by hand it floats in the pool; with "Pay & cast" it should too
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const f = put(g, AN, 'Forest'); attachOg(g, f);
  const rg = toHand(g, AN, 'Rampant Growth'); const pay = castPay(g, AN, rg);
  check('Overgrowth Forest pays a {1}{G} spell alone (3 mana)', !!pay && pay.sources.length === 1, pay);
  check('…and the extra {G} it made is left in the pool (rules: unspent mana stays until the step ends)', poolSum(g, AN) === 1, { pool: g.st.players[AN].pool, log: logTail(g, 3) }); }
// b) Overgrowth on an Island: tapped for {U} via autopay should still add {G}{G}
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const i = put(g, AN, 'Island'); attachOg(g, i);
  const pay = E.autoPay(g.st, AN, { generic: 0, W: 0, U: 1, B: 0, R: 0, G: 2, C: 0, X: 0 }, 0, 0);
  check('Overgrowth on an Island: autopay can pay {G}{G}{U} with it alone ({U} + {G}{G})', !!pay && pay.sources.length === 1 && pay.sources[0].iid === i, pay); }
// c) Overgrowth on Command Tower (any of G/U/R): autopay can still use it for {U}
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const ct = put(g, AN, 'Command Tower'); attachOg(g, ct);
  const srcs = E.manaSources(g.st, AN).filter(s => s.iid === ct);
  check('Overgrowth on Command Tower: it can still pay {U} (colors not reduced to G only)', srcs.some(s => s.colors.includes('U')), srcs.map(s => s.colors)); }
// d) by hand: tapping the enchanted Forest adds {G}{G}{G} (manual path unchanged)
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const f = put(g, AN, 'Forest'); attachOg(g, f);
  g.act({ t: 'addMana', p: AN, iid: f, color: 'G' }); check('by hand: Forest + Overgrowth → {G}{G}{G}', g.st.players[AN].pool.G === 3, g.st.players[AN].pool); }

// --- Biophagus
// a) autopay taps Biophagus for a noncreature spell → no bonus later
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const bio = put(g, AN, 'Biophagus'); const f = put(g, AN, 'Forest');
  const sig = toHand(g, AN, 'Arcane Signet'); const pay = castPay(g, AN, sig); resolveAll(g);
  const used = pay && pay.sources.some(s => s.iid === bio);
  for (const n of ['Forest', 'Forest', 'Forest', 'Forest']) put(g, AN, n);
  const l = toHand(g, AN, 'Lictor'); castPay(g, AN, l); resolveAll(g);
  check('autopay: Biophagus mana spent on Arcane Signet gives Lictor no counter', used && !(g.st.cards[l].counters['+1/+1'] > 0), { used, counters: g.st.cards[l].counters }); }
// b) by hand: tap Biophagus, spend it on a noncreature spell, then cast a creature with other mana
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const bio = put(g, AN, 'Biophagus'); const f = put(g, AN, 'Forest');
  g.act({ t: 'addMana', p: AN, iid: bio, color: 'G' }); g.act({ t: 'addMana', p: AN, iid: f, color: 'G' });
  const sig = toHand(g, AN, 'Arcane Signet'); g.act({ t: 'cast', p: AN, iid: sig, pay: { sources: [], pool: { G: 2 } } }); resolveAll(g);
  const fs = ['Forest', 'Forest', 'Forest', 'Forest'].map(n => put(g, AN, n));
  const l = toHand(g, AN, 'Lictor'); g.act({ t: 'cast', p: AN, iid: l, pay: { sources: fs.map(i => ({ iid: i, color: 'G', amount: 1 })), pool: {} } }); resolveAll(g);
  check('by hand: Biophagus mana spent on Arcane Signet gives the next creature no counter', !(g.st.cards[l].counters['+1/+1'] > 0), { counters: g.st.cards[l].counters }); }
// c) autopay Biophagus into a creature spell still works
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const bio = put(g, AN, 'Biophagus'); for (const n of ['Forest', 'Forest', 'Forest']) put(g, AN, n);
  const l = toHand(g, AN, 'Lictor'); const pay = castPay(g, AN, l); resolveAll(g);
  check('autopay Biophagus → Lictor gets one counter', pay.sources.some(s => s.iid === bio) && g.st.cards[l].counters['+1/+1'] === 1, g.st.cards[l].counters); }

// --- Protection: auras go to the graveyard (Eye of Nidhogg returns to hand)
{ const g = game(['Forces of the Imperium', 'Scions & Spellcraft', 'Limit Break']); const gf = g.st.z[AN].command[0]; E.move(g.st, gf, 'battlefield', { ctrl: AN, quiet: true });
  const eye = put(g, BOB, 'Eye of Nidhogg'); g.st.cards[eye].attachedTo = gf;
  const vx = toHand(g, AN, 'Vexilus Praetor'); g.act({ t: 'move', p: AN, iids: [vx], to: 'battlefield' }); resolveAll(g);
  check("Vexilus: Bob's Eye of Nidhogg on Greyfax is put into the graveyard and its trigger returns it to Bob's hand", zone(g, eye) === 'hand' && g.st.cards[eye].owner === BOB, { eye: zone(g, eye), log: logTail(g, 5) }); }
// Reaver Titan (protection from MV ≤ 3): Skullclamp ({1}) can't stay on it if it becomes a creature
{ const g = game(['Forces of the Imperium', 'Scions & Spellcraft', 'Limit Break']); const rt = put(g, AN, 'Reaver Titan'); const sk = put(g, AN, 'Skullclamp');
  g.st.cards[rt].animated = true; g.st.cards[sk].attachedTo = rt; g.act({ t: 'pass', p: AN }); resolveAll(g);
  check('Reaver Titan: Skullclamp (MV 1) falls off', g.st.cards[sk].attachedTo !== rt && zone(g, sk) === 'battlefield', { att: g.st.cards[sk].attachedTo, z: zone(g, sk) }); }

// --- Goad by hand
{ const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']); g.st.players[BOB].bot = true; const c = put(g, BOB, 'Biophagus');
  g.act({ t: 'goad', p: AN, iid: c, v: true });
  check('menu Goad by Ann: goaded, goader recorded', E.isGoaded(g.st, g.st.cards[c]) && E.goaders(g.st, g.st.cards[c]).includes(AN), g.st.cards[c].goaded);
  g.st.players[AN].life = 3; g.st.players[CAT].life = 30;
  passTurn(g); goTo(g, 'attackers'); const m = Bot.botMove(g.st, BOB, new Set()); const target = m && m.a.attacks ? m.a.attacks[c] : undefined;
  check('computer: creature goaded by Ann attacks Cat (not the 3-life Ann)', +target === CAT, { attacks: m && m.a.attacks });
  const rem = A.attackReminders(g.st, BOB, { [c]: AN });
  check('attack reminder when the goaded creature attacks Ann', rem.some(r => /other than Ann/.test(r)), rem);
  const rem2 = A.attackReminders(g.st, BOB, {});
  check('attack reminder when the goaded creature stays home', rem2.some(r => /goaded/.test(r)), rem2);
  g.act({ t: 'goad', p: AN, iid: c, v: false }); check('Remove goad', !E.isGoaded(g.st, g.st.cards[c])); }
// goaded creature leaves and comes back: no longer goaded (auto on and off)
for (const auto of [true, false]) { const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break'], auto); const c = put(g, BOB, 'Biophagus');
  g.act({ t: 'goad', p: AN, iid: c, v: true }); g.act({ t: 'move', p: BOB, iids: [c], to: 'graveyard' }); g.act({ t: 'move', p: BOB, iids: [c], to: 'battlefield' }); resolveAll(g);
  check(`goaded creature dies and returns (automation ${auto ? 'on' : 'off'}): a new object, not goaded`, !E.isGoaded(g.st, g.st.cards[c]), g.st.cards[c].goaded); }

// --- Plane statics with automation off
{ const g = pcGame(['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], false); const c = put(g, BOB, 'Biophagus'); const l = put(g, BOB, 'Island');
  setPlane(g, 'Gavony'); const v = kw(g, c).has('vigilance'); setPlane(g, 'Sokenzan'); const h = kw(g, c).has('haste'); setPlane(g, 'Onakke Catacomb'); const dt = kw(g, c).has('deathtouch'); const blk = E.colorsOf(g.st, g.st.cards[c]);
  setPlane(g, 'Truga Jungle'); const tj = E.manaAbilitiesOf(g.st, g.st.cards[l]).some(a => a.colors.length === 5);
  setPlane(g, 'Llanowar'); const ll = E.manaAbilitiesOf(g.st, g.st.cards[c]).some(a => a.amount === 2 && a.colors.includes('G'));
  check('automation off: Gavony vigilance, Sokenzan haste, Onakke deathtouch + black, Truga any-colour lands, Llanowar {G}{G}', v && h && dt && blk.join() === 'B' && tj && ll, { v, h, dt, blk, tj, ll }); }
// --- Onakke: Snuff Out can't target any creature (automation on)
{ const g = pcGame(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']); put(g, BOB, 'Biophagus'); put(g, CAT, 'Bronze Guardian'); setPlane(g, 'Onakke Catacomb');
  for (const n of ['Swamp', 'Swamp', 'Swamp', 'Swamp']) put(g, AN, n);
  const so = toHand(g, AN, 'Snuff Out'); const prob = A.targetProblem(g.st, AN, g.st.cards[so], {});
  check('Onakke: Snuff Out has nothing to target', !!prob, prob); }

process.exit(report() ? 1 : 0);
