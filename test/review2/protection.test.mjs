// Protection from everything (Vexilus Praetor on your commander): no targets at all (yours too), Equipment falls off.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, activate, P } from './common.mjs';
const { def, activatedAbilities } = CARDS;
const G = () => game(['Forces of the Imperium', 'Tyranid Swarm', 'Limit Break']);
// 1. Ann equips Skullclamp to her own commander while Vexilus is out
{ const g = G(); const gf = g.st.z[AN].command[0]; E.move(g.st, gf, 'battlefield', { ctrl: AN, quiet: true }); g.st.cards[gf].sick = false;
  put(g, AN, 'Vexilus Praetor'); const sk = put(g, AN, 'Skullclamp'); put(g, AN, 'Plains');
  const ab = activatedAbilities(def(g.st.cards[sk])).find(a => a.keyword === 'Equip');
  g.act({ t: 'activate', p: AN, iid: sk, text: ab.text, tap: false, equip: true, target: gf }); resolveAll(g);
  check("protection from everything: Ann's own Skullclamp can't equip Greyfax", g.st.cards[sk].attachedTo !== gf, { attached: g.st.cards[sk].attachedTo === gf, log: logTail(g, 4) }); }
// 2. Greyfax already wearing Skullclamp, then Vexilus enters → the Equipment becomes unattached (SBA 704.5n)
{ const g = G(); const gf = g.st.z[AN].command[0]; E.move(g.st, gf, 'battlefield', { ctrl: AN, quiet: true });
  const sk = put(g, AN, 'Skullclamp'); g.st.cards[sk].attachedTo = gf; check('setup: Greyfax 4/2 with Skullclamp', P(g, gf)[0] === 4, P(g, gf));
  const vx = toHand(g, AN, 'Vexilus Praetor'); g.act({ t: 'move', p: AN, iids: [vx], to: 'battlefield' }); resolveAll(g);
  check('Vexilus enters: Skullclamp falls off Greyfax (state-based action)', g.st.cards[sk].attachedTo !== gf, { attached: g.st.cards[sk].attachedTo === gf, pt: P(g, gf) }); }
// 3. Ann's own targeted spell can't target her protected commander (Swords to Plowshares)
{ const g = G(); const gf = g.st.z[AN].command[0]; E.move(g.st, gf, 'battlefield', { ctrl: AN, quiet: true }); put(g, AN, 'Vexilus Praetor'); put(g, AN, 'Plains');
  const s = toHand(g, AN, 'Swords to Plowshares'); g.act({ t: 'cast', p: AN, iid: s }); const d = A.currentDecision(g.st);
  const opts = d && d.spec.groups ? d.spec.groups[0].options.map(o => o.id) : (g.st.stack.find(x => x.iid === s)?.targets || []).map(t => t.id);
  check("protection from everything: Ann's own Swords to Plowshares can't target Greyfax", !opts.includes(gf), { opts: opts.map(i => def(g.st.cards[i] || {}).name) }); }
process.exit(report() ? 1 : 0);
