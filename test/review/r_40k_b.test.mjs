// Review repro: Warhammer 40K automation suspicions (batch B).
import { E, A, cards as CARDS, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors,
  AN, BOB, CAT, T, tgt, zone, life, hand, named, P, kw, mv, goTo, passTurn, attack, toTop, logTail } from './common.mjs';

// 1. Reverberate's copy is not "cast": it must not trigger cast triggers (Lost and the Damned / Keeper of Secrets / Pink Horror).
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  put(g, AN, 'The Lost and the Damned'); put(g, AN, 'Pink Horror');
  const fo = put(g, BOB, 'Biophagus');
  const bb = cast(g, AN, 'Bile Blight');
  // answer: Bile Blight target Biophagus; Pink Horror trigger targets Bob
  let d = A.currentDecision(g.st);
  // Choose targets for Bile Blight
  const answers = [];
  const rv = toHand(g, AN, 'Reverberate');
  resolveAll(g, [tgt(fo), tgt(BOB)], { stopWhen: g => g.st.stack.length === 1 });
  const spawns0 = named(g, 'Spawn', AN).length; const life0 = life(g, BOB);
  g.act({ t: 'cast', p: AN, iid: rv });
  resolveAll(g, [d => d.spec.groups ? { tg: [[T('spell', d.spec.groups[0].options[0].id)]] } : undefined, tgt(BOB), tgt(BOB), tgt(BOB), tgt(BOB)]);
  const spawns = named(g, 'Spawn', AN).length;
  check('reverberate copy: no Spawn from The Lost and the Damned (a copy is not cast)', spawns === spawns0, { spawnsBefore: spawns0, spawnsAfter: spawns, log: logTail(g, 25).filter(l => /Spawn|copies|casts|Coruscating|Pink/.test(l)) });
  check('reverberate copy: Pink Horror triggers once for Reverberate only (2 dmg), not for the copy', life0 - life(g, BOB) === 2, { bobLost: life0 - life(g, BOB) }); }

// 2. Reverberate copying an X spell keeps X (Let the Galaxy Burn X=3 → copy deals 5).
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  const big = put(g, BOB, 'Hierophant Bio-Titan'); g.st.cards[big].enteredTurn = -1; g.st.cards[big].counters['+1/+1'] = 10;
  const lg = toHand(g, AN, 'Let the Galaxy Burn'); for (let i = 0; i < 60; i++) {}
  // stop cascade from muddying: put a land-only top? cascade will exile until a nonland with lower mv; answer "no" to cast
  g.act({ t: 'cast', p: AN, iid: lg, x: 3 });
  resolveAll(g, [false], { stopWhen: g => g.st.stack.length === 1 && g.st.stack[0].iid === lg });
  const rv = toHand(g, AN, 'Reverberate'); g.act({ t: 'cast', p: AN, iid: rv });
  resolveAll(g, [d => d.spec.groups ? { tg: [[T('spell', d.spec.groups[0].options[0].id)]] } : false, false, false, false]);
  const dmg = g.st.cards[big]?.damage; const log = logTail(g, 30).filter(l => /Galaxy|copy|X=/.test(l));
  check('reverberate on X=3 Let the Galaxy Burn: copy also has X=3 (5 dmg) → 10 total to a big creature', dmg === 10, { dmg, zone: zone(g, big), log });
  const cascades = g.st.log.filter(l => /^Let the Galaxy Burn: trigger resolves/.test(l.msg)).length;
  check('reverberate: the copy does not cascade (only the original cast cascades)', cascades === 1, { cascadeTriggersResolved: cascades }); }

// 3. Drach'Nyen: X is the exiled CARD's power, not its boosted battlefield power.
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  const vict = put(g, BOB, 'Biophagus'); g.st.cards[vict].counters['+1/+1'] = 3;
  const base = parseInt(CARDS.DB.cards['Biophagus'].power);
  const dn = cast(g, AN, "Drach'Nyen"); resolveAll(g, [tgt(vict)]);
  const fo = put(g, AN, 'Seeker of Slaanesh'); g.act({ t: 'attach', p: AN, iid: dn, to: fo });
  check("drach'nyen: +X/+0 uses the exiled card's printed power", P(g, fo)[0] === 3 + base, { seekerPower: P(g, fo)[0], expected: 3 + base, stored: g.st.cards[dn].drachPower }); }

// 4. Assault Suit: equipped creature can't be sacrificed (Lokhust's edict should not take it).
{ const g = game(['The Ruinous Powers', 'Necron Dynasties', 'Limit Break']);
  const suit = put(g, BOB, 'Lokhust Heavy Destroyer' === 'x' ? '' : 'Flayed One'); // Bob's creature
  const as = put(g, AN, 'Assault Suit'); const cr = put(g, AN, 'Seeker of Slaanesh'); g.act({ t: 'attach', p: AN, iid: as, to: cr });
  const other = put(g, AN, 'Poxwalkers');
  const lk = cast(g, BOB, 'Lokhust Heavy Destroyer');
  const seen = [];
  resolveAll(g, [d => { seen.push({ who: d.who, opts: d.spec.options }); return d.who === AN ? [d.spec.options[0]] : [d.spec.options[0]]; }, d => { seen.push({ who: d.who, opts: d.spec.options }); return [d.spec.options[0]]; }, d => { seen.push({ who: d.who, opts: d.spec.options }); return [d.spec.options[0]]; }]);
  const annOpts = (seen.find(s => s.who === AN) || {}).opts || [];
  check('assault suit: equipped creature is not offered for a sacrifice', !annOpts.includes(cr), { offered: annOpts.map(i => CARDS.def(g.st.cards[i] || { name: '?' }).name) }); }

// 5. Horus Heresy III: "starting with you" then in turn order (seat 1 → 2 → 0).
{ const g = game(['Tyranid Swarm', 'The Ruinous Powers', 'Limit Break']);
  const hh = put(g, BOB, 'The Horus Heresy'); g.st.cards[hh].counters.lore = 2;
  put(g, AN, 'Biophagus'); put(g, BOB, 'Seeker of Slaanesh'); put(g, CAT, 'Barret Wallace');
  passTurn(g); goTo(g, 'main1'); const order = [];
  resolveAll(g, [d => { order.push(d.who); return [d.spec.options[0]]; }, d => { order.push(d.who); return [d.spec.options[0]]; }, d => { order.push(d.who); return [d.spec.options[0]]; }]);
  check('horus heresy III: choosing order is Bob, Cat, Ann (APNAP)', JSON.stringify(order) === JSON.stringify([1, 2, 0]), order); }

process.exit(report() ? 1 : 0);
