// Chaos abilities with no legal target: the trigger must leave the stack, not hang the game.
import { E, A, cards as CARDS, resolveAll, check, report, AN, pcGame, setPlane, chaos, logTail } from './common.mjs';
for (const name of ['The Zephyr Maze', 'Feeding Grounds', 'Immersturm', 'Bloodhill Bastion', 'Takenuma', 'Grove of the Dreampods', 'Naya', 'Akoum', 'Isle of Vesuva', 'Nephalia', 'Murasa', 'Orochi Colony', 'Furnace Layer', 'Phoenix Nest', 'The Great Aerie', 'Kilnspire District', 'Lair of the Ashen Idol']) {
  const g = pcGame(); setPlane(g, name);
  // empty board and graveyards
  for (const i of g.st.bf.slice()) E.move(g.st, i, 'exile'); for (let p = 0; p < 3; p++) for (const i of g.st.z[p].graveyard.slice()) E.move(g.st, i, 'exile');
  chaos(g); const d = A.currentDecision(g.st);
  const seen = resolveAll(g);
  check(`${name} chaos with nothing to target: stack empties`, !g.st.stack.length && !A.currentDecision(g.st), { stack: g.st.stack.map(s => s.src), seen, log: logTail(g, 3) });
}
process.exit(report() ? 1 : 0);
