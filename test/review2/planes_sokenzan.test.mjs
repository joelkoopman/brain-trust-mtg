// Sokenzan chaos in the first main phase: "there is an additional combat phase after this phase, followed by an
// additional main phase" → main 1, (extra) combat, (extra) main, combat, main 2.
import { E, A, cards as CARDS, put, resolveAll, check, report, AN, BOB, pcGame, setPlane, chaos } from './common.mjs';
const g = pcGame(); setPlane(g, 'Sokenzan'); const c = put(g, AN, 'Chocobo Knights');
chaos(g); resolveAll(g);
const steps = []; let last = g.st.turn.step; steps.push(last);
for (let k = 0; k < 40 && g.st.turn.active === AN; k++) {
  if (A.currentDecision(g.st) || g.st.stack.length) { resolveAll(g); continue; }
  if (g.st.turn.step === 'attackers' && g.st.combat && !g.st.combat.declared) g.act({ t: 'declareAttackers', p: AN, attacks: {} });
  else g.act({ t: 'next', p: AN });
  if (g.st.turn.step !== last && g.st.turn.active === AN) { last = g.st.turn.step; steps.push(last); }
}
const mains = steps.filter(s => s === 'main1' || s === 'main2');
const combats = steps.filter(s => s === 'combat').length;
check('Sokenzan chaos in main 1: two combat phases', combats === 2, steps);
check('Sokenzan chaos in main 1: a main phase between the two combats (three main phases in all)', mains.length === 3, steps);
process.exit(report() ? 1 : 0);
