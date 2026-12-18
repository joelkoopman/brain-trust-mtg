// Review repro: combat damage rules.
import { E, A, cards as CARDS, game, put, toHand, toGy, cast, resolveAll, check, report, ctr,
  AN, BOB, CAT, tgt, zone, life, named, P, kw, mv, goTo, passTurn, attack, logTail } from './common.mjs';
const G = () => game(['Tyranid Swarm', 'Forces of the Imperium', 'The Ruinous Powers']);
const grant = (g, i, kws, p = 0, t = 0) => g.st.cards[i].eot.push({ kw: kws, p, t });

// 1. Trample + deathtouch: 1 to the blocker, the rest to the player.
{ const g = G(); const a = put(g, AN, 'Old One Eye'); grant(g, a, ['deathtouch']); const b = put(g, BOB, 'Space Marine Scout');
  attack(g, { [a]: BOB }, [], { [BOB]: { [b]: a } });
  check('trample+deathtouch: 5 to Bob (6 power − 1 lethal)', life(g, BOB) === 35 && zone(g, b) === 'graveyard', { life: life(g, BOB), blocker: zone(g, b) }); }

// 2. Double strike + trample, blocker dies in first strike → second strike all to player.
{ const g = G(); const a = put(g, AN, 'Atalan Jackal'); grant(g, a, ['double strike']); const b = put(g, BOB, 'Cybernetica Datasmith');
  attack(g, { [a]: BOB }, [], { [BOB]: { [b]: a } });
  check('double strike + trample: 1 lethal to 0/1 blocker, 1 to player, then 2 to player', life(g, BOB) === 37, life(g, BOB)); }

// 3. First-strike blocker kills the attacker before it deals damage.
{ const g = G(); const a = put(g, AN, 'Biophagus'); const b = put(g, BOB, 'Space Marine Scout'); // 2/1 first strike vs 1/3
  g.st.cards[b].counters['+1/+1'] = 2; // 4/3 first strike
  attack(g, { [a]: BOB }, [], { [BOB]: { [b]: a } });
  check('first strike: Biophagus dies and deals no damage to Scout', zone(g, a) === 'graveyard' && (g.st.cards[b].damage || 0) === 0, { a: zone(g, a), dmg: g.st.cards[b].damage }); }

// 4. Lifelink blocker gains life; deathtouch blocker vs indestructible attacker survives.
{ const g = G(); const a = put(g, AN, 'Lictor'); grant(g, a, ['indestructible']); const b = put(g, BOB, 'Celestine, the Living Saint'); grant(g, b, ['deathtouch']);
  attack(g, { [a]: BOB }, [], { [BOB]: { [b]: a } });
  check('lifelink blocker: Bob gains 3', life(g, BOB) === 43, life(g, BOB));
  check('deathtouch vs indestructible: Lictor survives', zone(g, a) === 'battlefield', zone(g, a)); }

// 5. Commander damage accumulates and 21 kills.
{ const g = G(); const sw = g.st.z[AN].command[0]; mv(g, sw, 'battlefield'); g.st.cards[sw].sick = false; g.st.cards[sw].counters['+1/+1'] = 16;
  attack(g, { [sw]: BOB });
  check('commander damage 21 → Bob out', g.st.players[BOB].lost && /21 commander/.test(g.st.players[BOB].why), { lost: g.st.players[BOB].lost, cmd: g.st.players[BOB].cmdDmg }); }

// 6. Menace with exactly one blocker → block removed (attacker unblocked).
{ const g = G(); const a = put(g, AN, 'Lictor'); grant(g, a, ['menace']); const b = put(g, BOB, 'Space Marine Scout');
  attack(g, { [a]: BOB }, [], { [BOB]: { [b]: a } });
  check('menace single block removed → 3 damage to Bob', life(g, BOB) === 37, life(g, BOB)); }

// 7. Bloodthirster: hits → untaps + extra combat; can attack again (another player).
{ const g = G(); const bt = put(g, AN, 'Bloodthirster' === 'x' ? '' : 'Lictor');
  const g2 = game(['The Ruinous Powers', 'Forces of the Imperium', 'Tyranid Swarm']); const b2 = put(g2, AN, 'Bloodthirster');
  attack(g2, { [b2]: BOB });
  const n0 = g2.st.extraCombats; resolveAll(g2);
  check('bloodthirster: untapped after hit', !g2.st.cards[b2].tapped, g2.st.cards[b2].tapped);
  for (let k = 0; k < 6 && g2.st.turn.step !== 'attackers'; k++) { resolveAll(g2); g2.act({ t: 'next', p: AN }); }
  check('bloodthirster: second combat reached', g2.st.turn.step === 'attackers' && g2.st.combatN === 2, { step: g2.st.turn.step, combatN: g2.st.combatN }); }

// 8. Hexmark Destroyer with 6 blockers is blocked.
{ const g = game(['Necron Dynasties', 'Forces of the Imperium', 'Limit Break']); const hx = put(g, AN, 'Hexmark Destroyer');
  const bl = {}; for (let k = 0; k < 6; k++) { const id = E.createToken(g.st, BOB, E.tokenIdByName('Astartes Warrior'), 1)[0]; bl[id] = hx; }
  attack(g, { [hx]: BOB }, [], { [BOB]: bl });
  check('hexmark: six blockers → no damage to Bob', life(g, BOB) === 40, life(g, BOB)); }

process.exit(report() ? 1 : 0);
