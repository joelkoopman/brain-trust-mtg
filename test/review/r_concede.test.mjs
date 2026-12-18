// Review repro: a player concedes while a decision is waiting on them → the game keeps waiting on the conceded player.
import { E, A, cards as CARDS, game, put, cast, check, report, AN, BOB, CAT, logTail } from './common.mjs';
{ const g = game(['Necron Dynasties', 'Tyranid Swarm', 'Limit Break']);
  put(g, AN, 'Flayed One'); put(g, BOB, 'Biophagus'); put(g, BOB, 'Lictor'); put(g, CAT, 'Bronze Guardian');
  cast(g, AN, 'Lokhust Heavy Destroyer');   // ETB: each player sacrifices a creature
  for (let k = 0; k < 12; k++) { const d = A.currentDecision(g.st); if (d) { if (d.who === BOB) break; g.act({ t: 'choose', p: d.who, v: [d.spec.options[0]] }); continue; } if (!g.st.stack.length) break; for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i }); }
  const d = A.currentDecision(g.st);
  check('setup: Bob is choosing what to sacrifice', d && d.who === BOB);
  g.act({ t: 'concede', p: BOB });
  for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i });
  const d2 = A.currentDecision(g.st);
  check('after Bob concedes, the game is not left waiting on Bob', !d2 || !g.st.players[d2.who].lost, d2 && { waitingOn: g.st.players[d2.who].name, lost: g.st.players[d2.who].lost, stack: g.st.stack.map(s => s.src) }); }
process.exit(report() ? 1 : 0);
