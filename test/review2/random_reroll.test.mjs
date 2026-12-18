// Random choice made before a question is re-rolled when the answer arrives (the answer action has a new seed).
import { E, A, cards as CARDS, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, pcGame, setPlane, seedFor, goTo, passTurn, game, logTail } from './common.mjs';
const { def } = CARDS;
// 1. Furnace Layer: "select target player at random. That player discards a card."
{ let bad = 0, tried = 0;
  for (let s = 1; s <= 30; s++) {
    const g = pcGame(); setPlane(g, 'Furnace Layer');
    // planeswalk "to" Furnace Layer by triggering its 'to' via planeswalk: put it on top of the planar deck and roll planeswalk
    const P = g.st.planes; const fl = P.cur; setPlane(g, 'Krosa'); P.deck = [fl, ...P.deck.filter(x => x !== fl)];
    g.act({ t: 'planarRoll', p: AN, seed: seedFor('planeswalk') });
    // resolve the 'to' trigger: everyone passes (the pass that resolves carries its own seed)
    for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i, seed: 1000 + s * 17 + i });
    const d = A.currentDecision(g.st); if (!d) continue; tried++;
    const asked = d.who; const pickedLog = g.st.log.filter(l => /Furnace Layer picks/.test(l.msg)).map(l => l.msg);
    const card = d.spec.options[0]; const owner = g.st.cards[card].owner;
    g.act({ t: 'choose', p: asked, v: card, seed: 999999 + s });
    const after = g.st.log.filter(l => /Furnace Layer picks/.test(l.msg)).map(l => l.msg).slice(-1)[0];
    const discarded = g.st.cards[card].zone === 'graveyard';
    if (!discarded || !after.includes(g.st.players[asked].name)) bad++;
  }
  check(`Furnace Layer: the player who was asked is the one who discards (failed in ${bad}/${tried} seeds)`, bad === 0, bad);
}
// 2. Kefka, Dancing Mad end step: cards exiled at random from each opponent's graveyard, then "cast any of these"
{ let bad = 0, tried = 0;
  for (let s = 1; s <= 20; s++) {
    const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']); const k = put(g, AN, 'Kefka, Dancing Mad');
    // fill opponents' graveyards with several nonland cards
    for (const p of [BOB, CAT]) { const lib = g.st.z[p].library.filter(i => !/Land/.test(def(g.st.cards[i]).type)).slice(0, 6); for (const i of lib) E.move(g.st, i, 'graveyard'); }
    goTo(g, 'end');
    // resolve: pass with a seed, then answer with a different seed
    for (const i of E.alive(g.st)) if (!A.currentDecision(g.st)) g.act({ t: 'pass', p: i, seed: 500 + s * 31 + i });
    const d = A.currentDecision(g.st); if (!d) continue; tried++;
    const offered = d.spec.options.slice();
    g.act({ t: 'choose', p: d.who, v: [], seed: 77777 + s * 3 });
    // which cards actually got exiled?
    const exiled = [BOB, CAT].flatMap(p => g.st.z[p].exile);
    const same = offered.every(i => exiled.includes(i));
    if (!same) bad++;
  }
  check(`Kefka: the cards offered to cast are the ones that end up exiled (differed in ${bad}/${tried} seeds)`, bad === 0, bad);
}
process.exit(report() ? 1 : 0);
