// Review repro: Tyranid Swarm / Imperium suspicions (batch C).
import { E, A, cards as CARDS, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors,
  AN, BOB, CAT, T, tgt, zone, life, hand, named, P, kw, mv, goTo, passTurn, attack, toTop, logTail } from './common.mjs';

// 1. Genestealer Locus: a creature (any, including the Locus controller's own) attacking one of your opponents gets +0/+1.
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  put(g, AN, 'Genestealer Locus'); const a = put(g, AN, 'Lictor');
  goTo(g, 'attackers'); resolveAll(g); g.act({ t: 'declareAttackers', p: AN, attacks: { [a]: BOB } }); resolveAll(g);
  check('genestealer locus: my own Lictor attacking an opponent gets +0/+1 (3/4)', P(g, a)[1] === 4, P(g, a)); }

// 2. Termagant Swarm X=3 dies → three 1/1 Tyranids.
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  const ts = cast(g, AN, 'Termagant Swarm', { x: 3 }); resolveAll(g);
  const pw = P(g, ts)[0]; mv(g, ts, 'graveyard'); resolveAll(g);
  check('termagant swarm X=3 dies: three Tyranid tokens', named(g, 'Tyranid', AN).length === 3, { power: pw, tokens: named(g, 'Tyranid', AN).length }); }

// 3. The Swarmlord: first cast from the command zone enters with two +1/+1 counters.
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  const sw = g.st.z[AN].command[0]; g.act({ t: 'cast', p: AN, iid: sw }); resolveAll(g);
  check('swarmlord: 2 counters on its first cast', ctr(g, sw) === 2, ctr(g, sw)); }

// 4. Tyranid Prime: other creatures you control have evolve.
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  put(g, AN, 'Tyranid Prime'); const small = put(g, AN, 'Biophagus');
  cast(g, AN, 'Lictor'); resolveAll(g);
  check('tyranid prime: Biophagus (1/3) evolves when a 3/3 enters', ctr(g, small) === 1, ctr(g, small)); }

// 5. Ravenous with X ≥ 5 draws a card.
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  const h0 = hand(g); const ts = cast(g, AN, 'Termagant Swarm', { x: 5 }); resolveAll(g);
  check('ravenous X=5: five counters and a card drawn (card moved to hand +1, cast −1, draw +1)', ctr(g, ts) === 5 && hand(g) === h0 + 1, { ctr: ctr(g, ts), handDelta: hand(g) - h0 }); }

// 6. Magus Lucea Kane: tapping for {C}{C} then casting an X spell should copy it.
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  const mk = put(g, AN, 'Magus Lucea Kane'); g.act({ t: 'addMana', p: AN, iid: mk, color: 'C', amount: 2 });
  const ts = cast(g, AN, 'Termagant Swarm', { x: 2 }); resolveAll(g);
  check('magus lucea kane: the next X spell is copied (two Termagant Swarms)', named(g, 'Termagant Swarm', AN).length === 2, { swarms: named(g, 'Termagant Swarm', AN).length }); }

// 7. Bastion Protector + commander: +2/+2 and indestructible; Inquisitor Greyfax: others +1/+0 vigilance
{ const g = game(['Forces of the Imperium', 'Necron Dynasties', 'Limit Break']);
  const gf = g.st.z[AN].command[0]; mv(g, gf, 'battlefield'); put(g, AN, 'Bastion Protector'); const sm = put(g, AN, 'Space Marine Scout');
  check('bastion protector: Greyfax 5/5 indestructible', P(g, gf)[0] === 5 && P(g, gf)[1] === 5 && kw(g, gf).has('indestructible'), P(g, gf));
  check('greyfax: Scout gets +1/+0 and vigilance', P(g, sm)[0] === 3 && kw(g, sm).has('vigilance'), P(g, sm)); }

// 8. Hierophant Bio-Titan: Frenzied Metabolism removes counters to reduce cost (no automation offered).
{ const g = game(['Tyranid Swarm', 'Necron Dynasties', 'Limit Break']);
  const c = toHand(g, AN, 'Hierophant Bio-Titan'); const sc = E.spellCost(g.st, AN, g.st.cards[c]);
  const a = put(g, AN, 'Lictor'); g.st.cards[a].counters['+1/+1'] = 3;
  const sc2 = E.spellCost(g.st, AN, g.st.cards[c]);
  check('bio-titan: no automatic cost reduction offered (manual only)', sc2.generic === 10, { generic: sc2.generic }); }

process.exit(report() ? 1 : 0);
