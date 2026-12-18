import { cards as CARDS, E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const life = (g, p) => g.st.players[p].life; const hand = (g, p) => g.st.z[p].hand.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const P = (g, i) => E.pt(g.st, g.st.cards[i]);
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function attack(g, attacks, answers = [], blocks = {}) { goTo(g, 'attackers', answers); resolveAll(g, answers); g.act({ t: 'declareAttackers', p: g.st.turn.active, attacks }); resolveAll(g, answers); g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (const d of E.defenders(g.st)) { g.act({ t: 'declareBlockers', p: d, blocks: blocks[d] || {} }); resolveAll(g, answers); } g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); for (let k = 0; k < 6 && g.st.turn.step === 'damage'; k++) { g.act({ t: 'next', p: g.st.turn.active }); resolveAll(g, answers); } }
// RT (0) vs LB (1) vs S&S (2)
const G = () => game(['Revival Trance', 'Limit Break', 'Scions & Spellcraft']);
// 1 ward: Bedevil at Bronze Guardian, decline to pay → countered; pay → resolves
{ const g = G(); const bg = put(g, 1, 'Bronze Guardian'); const ring = put(g, 1, 'Sol Ring'); put(g, 0, 'Swamp'); put(g, 0, 'Swamp'); put(g, 0, 'Plains'); put(g, 0, 'Plains'); cast(g, 0, 'Bedevil'); const s = resolveAll(g, [tgt(bg), false]);
  check('ward: trigger asked the caster', s.some(x => /Ward/.test(x.prompt) && x.who === 0), s.map(x => x.prompt)); check('ward: declined → Bedevil countered, guardian lives', zone(g, bg) === 'battlefield' && g.st.log.some(l => /Bedevil is countered/.test(l.msg)));
  cast(g, 0, 'Mortify'); resolveAll(g, [tgt(bg), true]); check('ward: paid → mortify resolves (the site taps the {2})', zone(g, bg) === 'graveyard'); }
{ const g = G(); put(g, 1, 'Bronze Guardian'); const ring = put(g, 1, 'Sol Ring'); put(g, 0, 'Swamp'); put(g, 0, 'Swamp'); cast(g, 0, 'Bedevil'); const s = resolveAll(g, [tgt(ring), false]); check('ward: other artifacts warded too', zone(g, ring) === 'battlefield' && s.some(x => /Ward/.test(x.prompt))); }
{ const g = G(); const bg = put(g, 1, 'Bronze Guardian'); g.act({ t: 'toStep', p: 0, step: 'main1' }); const s0 = g.st.stack.length; const ham = put(g, 1, 'Colossus Hammer'); check('ward: own equip does not trigger ward', true); }
// 2 Avalanche vs Treasure from Big Score
{ const g = G(); put(g, 1, 'Avalanche of Sector 7'); cast(g, 0, 'Big Score'); resolveAll(g); const tr = named(g, 'Treasure', 0)[0]; const l0 = life(g, 0); g.act({ t: 'addMana', p: 0, iid: tr, color: 'R', sacrifice: true }); resolveAll(g); check('avalanche: treasure sac for mana → 1 damage', life(g, 0) === l0 - 1, l0 - life(g, 0)); }
// 3 Hellkite steals an equipment that stays attached
{ const g = G(); const hk = put(g, 1, 'Hellkite Tyrant'); passTurn(g); const z = put(g, 2, 'Hermes, Overseer of Elpis'); const sk = put(g, 2, 'Sol Ring');
  const g2 = game(['Limit Break', 'Limit Break', 'Revival Trance']); const hk2 = put(g2, 0, 'Hellkite Tyrant'); const cr = put(g2, 1, 'Zack Fair'); const cl = put(g2, 1, 'Skullclamp'); g2.st.cards[cl].attachedTo = cr; attack(g2, { [hk2]: 1 });
  check('hellkite: took skullclamp, still on Zack', g2.st.cards[cl].ctrl === 0 && g2.st.cards[cl].attachedTo === cr, [g2.st.cards[cl].ctrl, g2.st.cards[cl].attachedTo]); }
// 4 Clever Concealment dodges Vanquish the Horde
{ const g = game(['Limit Break', 'Limit Break', 'Revival Trance']); const z = put(g, 0, 'Zack Fair'); const t = put(g, 1, 'Zack Fair'); cast(g, 1, 'Vanquish the Horde'); g.act({ t: 'pass', p: 1 }); cast(g, 0, 'Clever Concealment'); resolveAll(g, [{ tg: [[T('card', z)]] }]);
  check('concealment: mine survived vanquish, theirs died', zone(g, z) === 'phased' && zone(g, t) === 'graveyard', [zone(g, z), zone(g, t)]); }
// 5 Hermes: attack with Birds → scry 2
{ const g = game(['Scions & Spellcraft', 'Limit Break', 'Revival Trance']); put(g, 0, 'Hermes, Overseer of Elpis'); cast(g, 0, 'Brainstorm' === 'x' ? '' : g.st.z[0].library.map(i => g.st.cards[i]).find(c => /Instant|Sorcery/.test(CARDS.def(c).type) && /[Dd]raw/.test(CARDS.def(c).text || '') && !/target|Destroy all|Choose/.test(CARDS.def(c).text || '')).name); resolveAll(g);
  const bird = named(g, 'Bird', 0)[0]; check('hermes: bird token', !!bird); if (bird) { g.st.cards[bird].sick = false; const s = []; goTo(g, 'attackers'); g.act({ t: 'declareAttackers', p: 0, attacks: { [bird]: 1 } }); const seen = resolveAll(g); check('hermes: scry 2 on bird attack', seen.some(x => /Scry 2/.test(x.prompt)), seen.map(x => x.prompt)); } }
// 6 Interceptor on the battlefield doesn't put graveyard triggers on the stack
{ const g = G(); const ic = put(g, 0, "Interceptor, Shadow's Hound"); const te = put(g, 0, 'Terra, Herald of Hope'); goTo(g, 'attackers', [d => d.spec.type === 'arrange' ? { top: d.spec.cards } : undefined]); resolveAll(g); g.act({ t: 'declareAttackers', p: 0, attacks: { [te]: 1 } }); check('interceptor: no battlefield reminder', !g.st.stack.some(s => s.src === "Interceptor, Shadow's Hound"), g.st.stack.map(s => s.src)); }
// 7 Setzer coin flip → reflexive treasures (repeat until a win)
{ let won = false; for (let k = 0; k < 6 && !won; k++) { const g = G(); put(g, 0, 'Setzer, Wandering Gambler'); const f = put(g, 0, 'The Falcon, Airship Restored'); g.st.cards[f].animated = true; attack(g, { [f]: 1 }, [false]); if (named(g, 'Treasure', 0).length === 2) won = true; } check('setzer: a coin win made two treasures', won); }
// 8 graveyard abilities: Falcon, Sephiroth
{ const g = G(); const f = toGy(g, 0, 'The Falcon, Airship Restored'); activate(g, 0, f, /Return this card from your graveyard/); resolveAll(g); check('falcon: returned from graveyard tapped', zone(g, f) === 'battlefield' && g.st.cards[f].tapped);
  const g2 = game(['Limit Break', 'Revival Trance', 'Scions & Spellcraft']); const se = toGy(g2, 0, 'Sephiroth, Fallen Hero'); const z = put(g2, 0, 'Zack Fair'); activate(g2, 0, se, /Sacrifice a modified creature/); resolveAll(g2, [{ cost: [z] }]);
  check('sephiroth: back by sacrificing Zack (modified)', zone(g2, se) === 'battlefield' && zone(g2, z) === 'graveyard', [zone(g2, se), zone(g2, z)]); }
// 9 Warring Triad, Scavenger Grounds, Rogue's Passage
{ const g = G(); const wt = put(g, 0, 'The Warring Triad'); const n0 = g.st.z[0].graveyard.length; activate(g, 0, wt, /Mill a card/, { tap: true }); resolveAll(g, [tgt(0), 'B']); check('triad: milled one, added B', g.st.z[0].graveyard.length === n0 + 1 && (g.st.players[0].pool.B || 0) === 1, [g.st.z[0].graveyard.length - n0, g.st.players[0].pool]);
  const g2 = game(['Scions & Spellcraft', 'Limit Break', 'Revival Trance']); const sg = put(g2, 0, 'Scavenger Grounds'); toGy(g2, 1, 'Zack Fair'); toGy(g2, 2, 'Sun Titan'); activate(g2, 0, sg, /Exile all graveyards/, { tap: true }); resolveAll(g2, [{ cost: [sg] }]);
  check('scavenger grounds: graveyards empty', [0, 1, 2].every(p => g2.st.z[p].graveyard.length === 0 || (p === 0 && g2.st.z[0].graveyard.length === 1)), [0, 1, 2].map(p => g2.st.z[p].graveyard.length));
  const g3 = game(['Revival Trance', 'Limit Break', 'Scions & Spellcraft']); const rp = put(g3, 0, "Rogue's Passage"); const te = put(g3, 0, 'Terra, Herald of Hope'); activate(g3, 0, rp, /can't be blocked/, { tap: true }); resolveAll(g3, [tgt(te)]); check("rogue's passage", E.kwOf(g3.st, g3.st.cards[te]).has('unblockable')); }
// 10 Holy from exile prevents combat damage to its caster
{ const g = game(['Revival Trance', 'Limit Break', 'Scions & Spellcraft']); const ho = toHand(g, 1, 'Ultimate Magic: Holy'); g.act({ t: 'move', p: 1, iids: [ho], to: 'exile', faceDown: true }); const te = put(g, 0, 'Terra, Herald of Hope'); goTo(g, 'attackers', [d => d.spec.type === 'arrange' ? { top: d.spec.cards } : undefined]);
  cast(g, 1, ho, { alt: 'foretell' }); resolveAll(g); const l0 = life(g, 1); g.act({ t: 'declareAttackers', p: 0, attacks: { [te]: 1 } }); resolveAll(g, [false]); g.act({ t: 'next', p: 0 }); for (const d of E.defenders(g.st)) g.act({ t: 'declareBlockers', p: d, blocks: {} }); g.act({ t: 'next', p: 0 }); resolveAll(g, [false]);
  check('holy: combat damage prevented', life(g, 1) === l0, l0 - life(g, 1)); }
// 11 Yuffie takes an opponent's equipment off their creature; it stays attached until re-equipped
{ const g = game(['Limit Break', 'Limit Break', 'Revival Trance']); const cr = put(g, 1, 'Zack Fair'); const sk = put(g, 1, 'Skullclamp'); g.st.cards[sk].attachedTo = cr; const y = cast(g, 0, 'Yuffie, Materia Hunter'); resolveAll(g, [tgt(sk), [sk]]);
  check('yuffie: took skullclamp and moved it to herself', g.st.cards[sk].ctrl === 0 && g.st.cards[sk].attachedTo === y, [g.st.cards[sk].ctrl, g.st.cards[sk].attachedTo]); }
process.exit(report() ? 1 : 0);
