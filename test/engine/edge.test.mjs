// Edge cases found or suspected while playtesting.
import { cards as CARDS, E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const zone = (g, i) => g.st.cards[i]?.zone;
const T = (kind, id) => ({ kind, id });
const tgt = (...ids) => ({ tg: [ids.map(i => typeof i === 'number' ? T('player', i) : T('card', i))] });
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const P = (g, i) => E.pt(g.st, g.st.cards[i]);
function goTo(g, step, answers = []) { for (let k = 0; k < 40 && g.st.turn.step !== step; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
function passTurn(g, answers = []) { const n = g.st.turn.n; for (let k = 0; k < 60 && g.st.turn.n === n; k++) { if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g, answers); continue; } g.act({ t: 'next', p: g.st.turn.active }); } }
// seat 0 blocks are honoured
{ const g = game(['Revival Trance', 'Limit Break', 'Counter Blitz']); passTurn(g); const z = put(g, 1, 'Zack Fair'); const s = put(g, 0, "Stitcher's Supplier"); goTo(g, 'attackers');
  g.act({ t: 'declareAttackers', p: 1, attacks: { [z]: 0 } }); resolveAll(g); g.act({ t: 'next', p: 1 }); resolveAll(g); g.act({ t: 'declareBlockers', p: 0, blocks: { [s]: z } });
  check('blocks against the seat-0 player count', g.st.combat.blocks[s] === z && g.st.combat.blocked[z]); }
// menace needs two blockers (automation)
{ const g = game(['Revival Trance', 'Limit Break', 'Counter Blitz']); passTurn(g); const v = put(g, 1, 'Vincent, Vengeful Atoner'); const s = put(g, 0, "Stitcher's Supplier"); goTo(g, 'attackers');
  g.act({ t: 'declareAttackers', p: 1, attacks: { [v]: 0 } }); resolveAll(g); g.act({ t: 'next', p: 1 }); resolveAll(g); g.act({ t: 'declareBlockers', p: 0, blocks: { [s]: v } });
  check('a lone blocker is removed from a menace attacker', !g.st.combat.blocks[s] && !g.st.combat.blocked[v]); }
// adventure spell typing for counterspells
{ const g = game(['Scions & Spellcraft', 'Counter Blitz', 'Revival Trance']); const sp = toHand(g, 0, 'Hypnotic Sprite // Mesmeric Glare'); const b = cast(g, 2, 'Bedevil' === 'x' ? '' : 'Laughing Mad');
  g.act({ t: 'cast', p: 0, iid: sp, face: 1 }); const it = g.st.stack.find(s => s.iid === sp); check('adventure on the stack is flagged', it && it.adventure);
  const off = toHand(g, 1, "An Offer You Can't Refuse"); g.act({ t: 'cast', p: 1, iid: off }); const d = A.currentDecision(g.st); check('Offer can target the adventure (a noncreature spell)', d && d.spec.groups[0].options.some(o => o.id === it.id), d && d.spec.groups[0].options);
  resolveAll(g, [{ tg: [[T('spell', it.id)]] }]); check('countered adventure goes to the graveyard', zone(g, sp) === 'graveyard'); }
// blitz end step sacrifice is automatic
{ const g = game(['Revival Trance', 'Limit Break', 'Counter Blitz']); const sb = toHand(g, 0, 'Sabin, Master Monk'); g.act({ t: 'cast', p: 0, iid: sb, alt: 'blitz' }); resolveAll(g); const h0 = g.st.z[0].hand.length;
  goTo(g, 'end'); resolveAll(g); check('blitz: sacrificed at end step and drew', zone(g, sb) === 'graveyard' && g.st.z[0].hand.length === h0 + 1); }
// commander shuffled into its library goes to the command zone instead (automation)
{ const g = game(['Limit Break', 'Revival Trance', 'Counter Blitz']); const cl = g.st.z[0].command[0]; E.move(g.st, cl, 'battlefield', { ctrl: 0, quiet: true }); cast(g, 1, 'Chaos Warp' === 'x' ? '' : 'Reanimate' === 'x' ? '' : 'Mortify');
  resolveAll(g, [tgt(cl)]); check('destroyed commander → command zone', zone(g, cl) === 'command');
  const g2 = game(['Revival Trance', 'Limit Break', 'Counter Blitz']); const cl2 = g2.st.z[1].command[0]; E.move(g2.st, cl2, 'battlefield', { ctrl: 1, quiet: true }); toHand(g2, 1, 'Chaos Warp'); g2.act({ t: 'cast', p: 1, iid: find(g2, 1, 'Chaos Warp'), }); resolveAll(g2, [tgt(cl2)]);
  check('Chaos Warp on a commander → command zone', zone(g2, cl2) === 'command', zone(g2, cl2)); }
// hand size at cleanup
{ const g = game(['Revival Trance', 'Limit Break', 'Counter Blitz'], true, true); g.act({ t: 'draw', p: 0, target: 0, n: 3 }); goTo(g, 'end'); resolveAll(g); g.act({ t: 'next', p: 0 });
  const d = A.currentDecision(g.st); check('cleanup asks to discard to seven', d && d.spec.type === 'cards' && d.spec.min === g.st.z[0].hand.length - 7, d && d.spec);
  if (d) g.act({ t: 'choose', p: 0, v: d.spec.options.slice(0, d.spec.min) }); check('hand is seven', g.st.z[0].hand.length === 7); g.act({ t: 'next', p: 0 }); check('next turn begins', g.st.turn.active === 1); }
// targetProblem: no legal target → warning
{ const g = game(['Revival Trance', 'Limit Break', 'Counter Blitz']); const bd = toHand(g, 0, 'Bedevil'); check('Bedevil with nothing to target is flagged', !!A.targetProblem(g.st, 0, g.st.cards[bd]));
  put(g, 1, 'Zack Fair'); check('…and not when there is a creature', !A.targetProblem(g.st, 0, g.st.cards[bd])); }
// Walking Ballista X=2 with Hardened Scales, remove a counter to ping
{ const g = game(['Counter Blitz', 'Limit Break', 'Revival Trance']); put(g, 0, 'Hardened Scales'); const wb = cast(g, 0, 'Walking Ballista', { x: 2 }); resolveAll(g); check('Ballista X=2 + Scales = 3 counters', ctr(g, wb) === 3, ctr(g, wb));
  const l1 = g.st.players[1].life; activate(g, 0, wb, /Remove a \+1\/\+1 counter/, {}); resolveAll(g, [tgt(1)]); check('Ballista ping', g.st.players[1].life === l1 - 1 && ctr(g, wb) === 2, [g.st.players[1].life, ctr(g, wb)]); }
// Phased-out creature survives a wipe and comes back with its equipment and counters
{ const g = game(['Limit Break', 'Revival Trance', 'Counter Blitz']); const z = put(g, 0, 'Zack Fair', { '+1/+1': 2 }); const sk = put(g, 0, 'Skullclamp'); g.st.cards[sk].attachedTo = z;
  cast(g, 0, 'Clever Concealment'); resolveAll(g, [{ tg: [[T('card', z)]] }]); cast(g, 0, 'Vanquish the Horde'); resolveAll(g);
  check('phased Zack dodged the wipe', zone(g, z) === 'phased'); passTurn(g); passTurn(g); passTurn(g); check('Zack back with counters and Skullclamp', zone(g, z) === 'battlefield' && ctr(g, z) >= 2 && g.st.cards[sk].attachedTo === z, [zone(g, z), ctr(g, z)]); }
// Kujata saga is sacrificed after chapter III
{ const g = game(['Limit Break', 'Revival Trance', 'Counter Blitz']); const k = cast(g, 0, 'Summon: Kujata'); resolveAll(g, [{ tg: [[]] }]); for (let i = 0; i < 9 && zone(g, k) === "battlefield"; i++) { passTurn(g, [{ tg: [[]] }, d => d.spec.options.slice(0, 1)]); }
  check('Kujata gone after chapter III', zone(g, k) === 'graveyard', [zone(g, k), g.st.cards[k].counters]); }
process.exit(report() ? 1 : 0);
