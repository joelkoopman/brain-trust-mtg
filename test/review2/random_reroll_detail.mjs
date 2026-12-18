import { E, A, cards as CARDS, check, report, AN, BOB, CAT, pcGame, setPlane, seedFor, logTail, put, goTo, game } from './common.mjs';
const { def } = CARDS;
for (const s of [1,2,3]) {
  const g = pcGame(); setPlane(g, 'Furnace Layer'); const P = g.st.planes; const fl = P.cur; setPlane(g, 'Krosa'); P.deck = [fl, ...P.deck.filter(x => x !== fl)];
  g.act({ t: 'planarRoll', p: AN, seed: seedFor('planeswalk') });
  for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i, seed: 1000 + s * 17 + i });
  const d = A.currentDecision(g.st); const card = d.spec.options[0];
  console.log('asked', d.who, d.spec.prompt, 'card', def(g.st.cards[card]).name, 'hand sizes', [0,1,2].map(p=>g.st.z[p].hand.length));
  g.act({ t: 'choose', p: d.who, v: card, seed: 999999 + s });
  console.log(' after:', logTail(g, 4).join(' | '), '| card zone', g.st.cards[card].zone, 'hand sizes', [0,1,2].map(p=>g.st.z[p].hand.length), 'decision', JSON.stringify(A.currentDecision(g.st)?.who));
}
{ const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']); const k = put(g, AN, 'Kefka, Dancing Mad');
  for (const p of [BOB, CAT]) { const lib = g.st.z[p].library.filter(i => !/Land/.test(def(g.st.cards[i]).type)).slice(0, 6); for (const i of lib) E.move(g.st, i, 'graveyard'); }
  goTo(g, 'end'); for (const i of E.alive(g.st)) if (!A.currentDecision(g.st)) g.act({ t: 'pass', p: i, seed: 531 + i });
  const d = A.currentDecision(g.st); console.log('Kefka offers', d.spec.options.map(i => def(g.st.cards[i]).name));
  const pick = d.spec.options.slice(0,1);
  g.act({ t: 'choose', p: d.who, v: pick, seed: 77777 });
  console.log(' exiled now', [BOB, CAT].flatMap(p => g.st.z[p].exile).map(i => def(g.st.cards[i]).name), '| picked', def(g.st.cards[pick[0]]).name, 'zone', g.st.cards[pick[0]].zone, '| stack', g.st.stack.map(s=>s.src));
  console.log(logTail(g, 6).join('\n'));
}
