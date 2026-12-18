// Review repro: assorted casting mechanics at engine level (what the cast dialog sends).
import { E, A, cards as CARDS, game, put, toHand, toGy, cast, resolveAll, check, report, ctr,
  AN, BOB, CAT, T, tgt, zone, life, hand, named, P, kw, mv, goTo, passTurn, logTail } from './common.mjs';

// Adventure: Murderous Rider's Swift End, then cast the creature from exile.
{ const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']); const v = put(g, BOB, 'Lictor');
  const mr = toHand(g, AN, 'Murderous Rider // Swift End'); g.act({ t: 'cast', p: AN, iid: mr, face: 1 }); resolveAll(g, [tgt(v)]);
  check('adventure: Swift End destroyed Lictor, Rider on an adventure in exile, Ann lost 2', zone(g, v) === 'graveyard' && zone(g, mr) === 'exile' && life(g, AN) === 38, { v: zone(g, v), mr: zone(g, mr), life: life(g, AN) });
  // (casting the creature half afterwards is covered in r_adventure.test.mjs — it goes to the graveyard)
}

// Foretell then cast from exile on a later turn with the foretell cost: Meteor from exile also destroys an artifact/land per opponent.
{ const g = game(['Limit Break', 'Tyranid Swarm', 'Necron Dynasties']); const um = toHand(g, AN, 'Ultimate Magic: Meteor');
  g.act({ t: 'move', p: AN, iids: [um], to: 'exile', faceDown: true, verb: 'foretells' }); passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1');
  const f1 = put(g, BOB, 'Forest'); const s1 = put(g, CAT, 'Sol Ring');
  g.act({ t: 'cast', p: AN, iid: um, alt: 'foretell' }); resolveAll(g, [[f1], [s1]]);
  check('foretell: Meteor cast from exile destroys a chosen artifact/land per opponent', zone(g, f1) === 'graveyard' && zone(g, s1) === 'graveyard', { f1: zone(g, f1), s1: zone(g, s1) }); }

// Kicker: Rite of Replication kicked makes five copies.
{ const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']); const v = put(g, AN, 'Hypnotic Sprite // Mesmeric Glare' === 'x' ? '' : 'Alphinaud Leveilleur');
  const rr = toHand(g, AN, 'Rite of Replication'); g.act({ t: 'cast', p: AN, iid: rr, kicked: true }); resolveAll(g, [tgt(v)]);
  check('kicker: Rite of Replication kicked → five token copies', g.st.bf.filter(i => g.st.cards[i].token === 'copy').length === 5, g.st.bf.filter(i => g.st.cards[i].token === 'copy').length); }

// Overload: Vandalblast hits each artifact you don't control.
{ const g = game(['Limit Break', 'Necron Dynasties', 'Tyranid Swarm']); const a1 = put(g, BOB, 'Sol Ring'); const a2 = put(g, CAT, 'Arcane Signet'); const mine = put(g, AN, 'Arcane Signet');
  const vb = toHand(g, AN, 'Vandalblast'); g.act({ t: 'cast', p: AN, iid: vb, alt: 'overload' }); resolveAll(g);
  check('overload: all opponents\' artifacts destroyed, mine kept', zone(g, a1) === 'graveyard' && zone(g, a2) === 'graveyard' && zone(g, mine) === 'battlefield'); }

// Blitz from graveyard (Sabin), haste, sacrificed at end step and draws when it dies.
{ const g = game(['Revival Trance', 'Tyranid Swarm', 'Limit Break']); const sb = toGy(g, AN, 'Sabin, Master Monk'); const h0 = hand(g);
  g.act({ t: 'cast', p: AN, iid: sb, alt: 'blitz' }); resolveAll(g);
  check('blitz from graveyard: Sabin on battlefield with haste', zone(g, sb) === 'battlefield' && kw(g, sb).has('haste'), zone(g, sb));
  goTo(g, 'end'); resolveAll(g); goTo(g, 'cleanup'); resolveAll(g);
  check('blitz: sacrificed at end step and its death draw happened', zone(g, sb) === 'graveyard' && g.st.log.filter(l => /Ann draws a card/.test(l.msg)).length >= 2, { zone: zone(g, sb) }); }

process.exit(report() ? 1 : 0);
