// Ward / cast-trigger ordering after the stack0 change in engine.js castSpell.
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, find } from './common.mjs';
const { def } = CARDS;
const order = g => g.st.stack.map(s => `${s.src}:${s.kind}${/Ward/.test(s.text || '') ? '(ward)' : ''}`);
const castPay = (g, p, iid, extra = {}) => g.act({ t: 'cast', p, iid, pay: E.autoPay(g.st, p, E.spellCost(g.st, p, g.st.cards[iid], {}), 0, 0), ...extra });

// 1. Forced target + a cast trigger (Inexorable Tide): the spell is at the bottom, ward and Tide above it
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian'); put(g, AN, 'Inexorable Tide');
  for (const n of ['Plains', 'Plains', 'Plains']) put(g, AN, n);
  const pte = toHand(g, AN, 'Path to Exile'); castPay(g, AN, pte);
  const o = order(g); const iSp = o.findIndex(x => /Path/.test(x));
  check('forced target + cast trigger: Path is below both the ward trigger and the Tide trigger', iSp === 0 && o.length === 3, o); }

// 2. Casting in response: items already on the stack stay below the new spell
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian');
  for (const n of ['Plains', 'Plains', 'Plains', 'Plains']) put(g, AN, n);
  const sr = toHand(g, AN, 'Sol Ring'); castPay(g, AN, sr);
  const pte = toHand(g, AN, 'Path to Exile'); castPay(g, AN, pte);
  const o = order(g);
  check('in response: [Sol Ring, Path, ward]', o.length === 3 && /Sol Ring/.test(o[0]) && /Path/.test(o[1]) && /ward/.test(o[2]), o); }

// 3. Several targets, two of them warded (Chaos Mutation at Bronze Guardian and Hraesvelgr) + Exalted Flamer cast trigger
{ const g = game(['The Ruinous Powers', 'Limit Break', 'Scions & Spellcraft']); const bg = put(g, BOB, 'Bronze Guardian'); const hr = put(g, CAT, 'Hraesvelgr of the First Brood');
  put(g, AN, 'Exalted Flamer of Tzeentch'); for (const n of ['Island', 'Island', 'Island', 'Mountain', 'Mountain', 'Island', 'Island', 'Island', 'Island']) put(g, AN, n);
  const cm = toHand(g, AN, 'Chaos Mutation'); castPay(g, AN, cm);
  const d = A.currentDecision(g.st); if (d && d.kind === 'announce') g.act({ t: 'announce', p: AN, id: d.itemId, tg: [[], [{ kind: 'card', id: bg }], [{ kind: 'card', id: hr }]] });
  const o = order(g);
  check('two warded targets: Chaos Mutation at the bottom, two ward triggers above', /Chaos Mutation/.test(o[0]) && o.filter(x => /ward/.test(x)).length === 2, o);
  // pay the first ward, decline the second → countered
  const seen = resolveAll(g, [true, false]);
  check('pay one ward, decline the other → Chaos Mutation countered, both creatures stay', zone(g, bg) === 'battlefield' && zone(g, hr) === 'battlefield' && g.st.log.some(l => /Chaos Mutation is countered/.test(l.msg)), { bg: zone(g, bg), hr: zone(g, hr), prompts: seen.map(s => s.prompt), log: logTail(g, 8) }); }

// 4. Pay both wards → resolves; mana from the 9 lands is enough (5 for the spell + 2 + 2)
{ const g = game(['The Ruinous Powers', 'Limit Break', 'Scions & Spellcraft']); const bg = put(g, BOB, 'Bronze Guardian'); const hr = put(g, CAT, 'Hraesvelgr of the First Brood');
  for (const n of ['Island', 'Island', 'Island', 'Mountain', 'Mountain', 'Island', 'Island', 'Island', 'Island']) put(g, AN, n);
  const cm = toHand(g, AN, 'Chaos Mutation'); castPay(g, AN, cm);
  const d = A.currentDecision(g.st); if (d && d.kind === 'announce') g.act({ t: 'announce', p: AN, id: d.itemId, tg: [[], [{ kind: 'card', id: bg }], [{ kind: 'card', id: hr }]] });
  const seen = resolveAll(g, [true, true]);
  check('pay both wards → Chaos Mutation exiles both', zone(g, bg) === 'exile' && zone(g, hr) === 'exile', { bg: zone(g, bg), hr: zone(g, hr), prompts: seen.map(s => s.prompt), log: logTail(g, 8) }); }

// 5. Avalanche of Sector 7: an opponent taps Sol Ring while paying (autopay) → Avalanche's trigger should be above the spell
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); put(g, BOB, 'Avalanche of Sector 7'); const sr = put(g, AN, 'Sol Ring');
  const two = g.st.z[AN].library.find(i => { const d = def(g.st.cards[i]); return /^\{2\}$/.test(d.cost || '') && /Artifact/.test(d.type || ''); });
  E.move(g.st, two, 'hand');
  g.act({ t: 'cast', p: AN, iid: two, pay: { sources: [{ iid: sr, color: 'C', amount: 2 }], pool: {} } });
  const o = order(g);
  check(`Avalanche trigger from paying with Sol Ring goes above ${def(g.st.cards[two]).name}`, o.length === 2 && /Avalanche/.test(o[1]), o); }

process.exit(report() ? 1 : 0);
