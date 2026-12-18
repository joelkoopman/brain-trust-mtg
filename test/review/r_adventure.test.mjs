// Review repro: adventure cards cast as the creature. The cast dialog always sends face: 0 for the creature half of an
// adventure card (ui_dialogs.castOptions → { key: 'normal', face: 0 }); engine.spellIsPermanent returns false whenever a face is set.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, tgt, zone } from './common.mjs';
for (const name of ['Murderous Rider // Swift End', 'Hypnotic Sprite // Mesmeric Glare']) {
  const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']);
  const c = toHand(g, AN, name); g.act({ t: 'cast', p: AN, iid: c, face: 0 }); resolveAll(g);
  check(`${name}: cast normally from hand (face 0, as the UI sends) → creature on the battlefield`, zone(g, c) === 'battlefield', zone(g, c));
}
{ const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']);
  const c = toHand(g, AN, 'Murderous Rider // Swift End'); g.act({ t: 'cast', p: AN, iid: c }); resolveAll(g);
  check('control: same card cast without a face → battlefield', zone(g, c) === 'battlefield', zone(g, c)); }
// Hildibrand Manderville chosen as commander (it is one of the deck's legend options): cast from the command zone.
{ const DB = CARDS.DB; const st = E.newState(); let n = 0; const act = a => { a.seed = (++n) * 7919; E.apply(st, a); };
  const H = "Hildibrand Manderville // Gentleman's Rise";
  act({ t: 'setup', p: 0, seats: [{ uid: 'a', name: 'Ann', deck: 'Scions & Spellcraft', commander: H }, { uid: 'b', name: 'Bob', deck: 'Limit Break', commander: DB.decks['Limit Break'].commander }, { uid: 'c', name: 'Cat', deck: 'Counter Blitz', commander: DB.decks['Counter Blitz'].commander }], seed: 1, first: 0, auto: true, quick: true });
  for (const i of [0, 1, 2]) act({ t: 'keep', p: i, bottom: [] }); act({ t: 'toStep', p: 0, step: 'main1' });
  const h = st.z[0].command[0]; act({ t: 'cast', p: 0, iid: h, face: 0 }); for (let k = 0; k < 5 && st.stack.length; k++) for (const i of [0, 1, 2]) act({ t: 'pass', p: i });
  check('Hildibrand as commander: cast from the command zone → on the battlefield', st.cards[h].zone === 'battlefield', { zone: st.cards[h].zone, tax: st.players[0].tax[h] }); }
process.exit(report() ? 1 : 0);
