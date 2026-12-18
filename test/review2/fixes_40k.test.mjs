// Re-checks of fixes from the previous review (40K decks), from angles the existing tests don't take.
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, DAN, tgt, zone, logTail, named, P, kw, activate, attack, find, goTo } from './common.mjs';
const { def, activatedAbilities } = CARDS;
const T = (kind, id) => ({ kind, id });
// Drach'Nyen: X = the exiled CARD's power (printed), not its battlefield power
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']); const v = put(g, BOB, 'Biophagus', { '+1/+1': 3 }); g.st.cards[v].eot.push({ p: 2, t: 0 });
  const dn = toHand(g, AN, "Drach'Nyen"); g.act({ t: 'move', p: AN, iids: [dn], to: 'battlefield' }); resolveAll(g, [tgt(v)]);
  const c = put(g, AN, 'Helbrute'); g.st.cards[dn].attachedTo = c; const base = parseInt(def(g.st.cards[c]).power);
  check("Drach'Nyen: +1/+0 for an exiled Biophagus (printed power 1) even though it was a 6/6 when exiled", P(g, c)[0] === base + 1, { pt: P(g, c), base, drach: g.st.cards[dn].drachPower }); }
// Chaos Mutation: targets must be controlled by different players
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']); const a1 = put(g, BOB, 'Biophagus'); const a2 = put(g, BOB, 'Lictor'); for (const n of ['Island', 'Island', 'Mountain', 'Mountain', 'Mountain']) put(g, AN, n);
  const cm = toHand(g, AN, 'Chaos Mutation'); g.act({ t: 'cast', p: AN, iid: cm }); const d = A.currentDecision(g.st);
  // try to pick both of Bob's creatures
  if (d && d.kind === 'announce') g.act({ t: 'announce', p: AN, id: d.itemId, tg: d.spec.groups.length === 1 ? [[T('card', a1), T('card', a2)]] : d.spec.groups.map((gr, i) => i === 0 ? [T('card', a1)] : i === 1 ? [T('card', a2)] : []) });
  const it = g.st.stack.find(s => s.iid === cm); const chosen = (it?.tg || []).flat().map(t => t.id);
  check('Chaos Mutation: two creatures of the same player cannot both be targeted', !(chosen.includes(a1) && chosen.includes(a2)), { groups: d && d.spec.groups.map(gr => gr.prompt), chosen }); }
// Cybernetica Datasmith: "Target player draws a card. ANOTHER target player creates a Robot"
{ const g = game(['Forces of the Imperium', 'Tyranid Swarm', 'Limit Break']); const ds = put(g, AN, 'Cybernetica Datasmith'); put(g, AN, 'Island');
  const ab = activatedAbilities(def(g.st.cards[ds])).find(a => /Field Reprogramming|Target player draws/.test(a.text));
  g.act({ t: 'activate', p: AN, iid: ds, text: ab.text, tap: true }); const d = A.currentDecision(g.st);
  const g2opts = d && d.spec.groups[1] ? d.spec.groups[1] : null;
  check('Datasmith: second target group is "another player" (distinct from the first)', g2opts && g2opts.distinct === 0, d && d.spec.groups.map(x => ({ p: x.prompt, distinct: x.distinct }))); }
// Bred for the Hunt: "you MAY draw"
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); put(g, AN, 'Bred for the Hunt'); const c = put(g, AN, 'Lictor', { '+1/+1': 1 });
  const h0 = g.st.z[AN].hand.length; const seen = [];
  attack(g, { [c]: BOB }, [d => { seen.push(d.spec.prompt); return d.spec.type === 'yesno' ? false : undefined; }]);
  check('Bred for the Hunt: asks, and "No" draws nothing', seen.some(p => /draw/i.test(p || '')) && g.st.z[AN].hand.length === h0, { seen, hand: [h0, g.st.z[AN].hand.length] }); }
// Mana: Chromatic Lantern makes lands tap for any color (autopay pays {B} with a Forest)
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']); put(g, AN, 'Chromatic Lantern'); g.st.cards[named(g, 'Chromatic Lantern', AN)[0]].tapped = true; put(g, AN, 'Mountain');
  const pay = E.autoPay(g.st, AN, { generic: 0, W: 0, U: 0, B: 1, R: 0, G: 0, C: 0, X: 0 }, 0, 0); check('Chromatic Lantern: a Mountain can pay {B}', !!pay && !pay.short, pay); }
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); put(g, AN, 'Toxicrene'); put(g, AN, 'Forest');
  const pay = E.autoPay(g.st, AN, { generic: 0, W: 0, U: 1, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); check('Toxicrene: a Forest can pay {U}', !!pay && !pay.short, pay); }
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const f = put(g, AN, 'Forest'); const o = put(g, AN, 'Overgrowth'); g.st.cards[o].attachedTo = f;
  const pay = E.autoPay(g.st, AN, { generic: 2, W: 0, U: 0, B: 0, R: 0, G: 1, C: 0, X: 0 }, 0, 0); check('Overgrowth: one enchanted Forest pays {2}{G}', !!pay && !pay.short, pay); }
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const f = put(g, AN, 'Forest'); const o = put(g, AN, 'New Horizons'); g.st.cards[o].attachedTo = f;
  const pay = E.autoPay(g.st, AN, { generic: 0, W: 0, U: 2, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); check('New Horizons: enchanted Forest pays {U}{U}', !!pay && !pay.short, pay); }
{ const g = game(['Necron Dynasties', 'Counter Blitz', 'Limit Break']); put(g, AN, 'Sceptre of Eternal Glory'); put(g, AN, 'Swamp'); put(g, AN, 'Swamp');
  const pay = E.autoPay(g.st, AN, { generic: 2, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); const n = pay ? pay.sources.length : 0;
  check('Sceptre: without three same-name lands it only makes one mana (2 lands + Sceptre = 3 mana total, {4} unpayable)', !E.autoPay(g.st, AN, { generic: 4, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0) || E.autoPay(g.st, AN, { generic: 4, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0).short, null); }
process.exit(report() ? 1 : 0);
