import { cards as CARDS, E, A, game, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors } from './harness.mjs';
const life = (g, p) => g.st.players[p].life; const hand = (g, p) => g.st.z[p].hand.length;
const named = (g, n, p) => g.st.bf.filter(i => g.st.cards[i].name === n && (p == null || g.st.cards[i].ctrl === p));
const passAll = g => { for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i }); };
// Limit Break (0), Revival Trance (1), Scions & Spellcraft (2), small triggers on
const G = () => game(['Limit Break', 'Revival Trance', 'Scions & Spellcraft'], true, true);
{ const g = G(); put(g, 0, 'Avalanche of Sector 7'); const ring = put(g, 1, 'Sol Ring'), sig = put(g, 1, 'Arcane Signet'); const l0 = life(g, 1);
  g.act({ t: 'addMana', p: 1, iid: ring, color: 'C', amount: 2 }); g.act({ t: 'addMana', p: 1, iid: sig, color: 'B' });
  check('quick: two Avalanche pings, no clicks', life(g, 1) === l0 - 2 && !g.st.stack.length, [l0 - life(g, 1), g.st.stack.length]); }
{ const g = game(['Scions & Spellcraft', 'Limit Break', 'Revival Trance'], true, true); put(g, 0, 'Hermes, Overseer of Elpis'); const sp = g.st.z[0].library.map(i => g.st.cards[i]).find(c => /Instant|Sorcery/.test(CARDS.def(c).type) && /[Dd]raw/.test(CARDS.def(c).text || '') && !/target|Destroy all|Choose/.test(CARDS.def(c).text || ''));
  cast(g, 0, sp.iid); check('quick: Hermes bird made at once, spell still waits', named(g, 'Bird', 0).length === 1 && g.st.stack.length === 1 && g.st.stack[0].kind === 'spell', [named(g, 'Bird', 0).length, g.st.stack.map(s => s.src)]); passAll(g); check('quick: spell resolves after Continue', !g.st.stack.length); }
{ const g = G(); put(g, 0, 'Puresteel Paladin'); cast(g, 0, 'Skullclamp'); passAll(g); const d = A.currentDecision(g.st); check('quick: "you may" trigger stops and asks', d && d.spec.type === 'yesno' && d.who === 0, d && d.spec.prompt); g.act({ t: 'choose', p: 0, v: true }); check('quick: then it finishes', !g.st.stack.length && !A.currentDecision(g.st)); }
{ const g = G(); const cl = toHand(g, 0, 'Cloud, Ex-SOLDIER'); put(g, 0, 'Skullclamp'); cast(g, 0, cl); passAll(g); check('quick: targeted trigger still waits for its target choice', !!A.currentDecision(g.st) && A.currentDecision(g.st).kind === 'announce'); }
{ const g = game(['Revival Trance', 'Limit Break', 'Scions & Spellcraft'], true, true); put(g, 0, 'Morbid Opportunist'); put(g, 0, 'Pitiless Plunderer'); const a = put(g, 0, "Stitcher's Supplier"), b = put(g, 0, 'Sun Titan');
  const h0 = hand(g, 0); g.act({ t: 'move', p: 0, iids: [a, b], to: 'graveyard' });
  check('quick: deaths resolve without clicks', !g.st.stack.length && named(g, 'Treasure', 0).length === 2 && hand(g, 0) === h0 + 1, [g.st.stack.map(s => s.src), named(g, 'Treasure', 0).length, hand(g, 0) - h0]); }
{ const g = G(); const av = E.getCard ? null : null; const find0 = (n, p) => g.st.z[p].library.find(i => g.st.cards[i].name === n); g.act({ t: 'move', p: 0, iids: [find0('Avalanche of Sector 7', 0)], to: 'battlefield' }); const ring = find0('Sol Ring', 1); g.act({ t: 'move', p: 1, iids: [ring], to: 'battlefield' }); g.act({ t: 'addMana', p: 1, iid: ring, color: 'C', amount: 2 }); check('quick: ping via actions', life(g, 1) === 39); const re = E.replay(g.actions); check('quick: replay identical', JSON.stringify(re.players) === JSON.stringify(g.st.players) && JSON.stringify(re.stack) === JSON.stringify(g.st.stack)); }
{ const g = game(['Limit Break', 'Revival Trance', 'Scions & Spellcraft'], true, false); put(g, 0, 'Avalanche of Sector 7'); const ring = put(g, 1, 'Sol Ring'); g.act({ t: 'addMana', p: 1, iid: ring, color: 'C', amount: 2 }); check('older tables: trigger still waits', g.st.stack.length === 1); }
process.exit(report() ? 1 : 0);
