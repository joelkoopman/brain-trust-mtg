// Computer target choices on prompts its "hostile" regex doesn't recognise.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, zone, logTail, named } from './common.mjs';
const Bot = await import('../../app/src/bot.js');
const { def } = CARDS;
// Summon: Valefor chapter II — "Tap up to one target creature and put a stun counter on it"
{ const g = game(['Counter Blitz', 'Tyranid Swarm', 'Limit Break']); g.st.players[AN].bot = true;
  const mineC = put(g, AN, 'Chocobo Knights'); const theirs = put(g, BOB, 'Lictor');
  const v = put(g, AN, 'Summon: Valefor'); g.st.cards[v].counters.lore = 1;
  // advance to Ann's next precombat main: chapter II triggers
  for (let k = 0; k < 80 && !(g.st.turn.active === AN && g.st.turn.n > 1 && g.st.stack.some(s => s.iid === v)); k++) { const d = A.currentDecision(g.st); if (d || g.st.stack.length) { resolveAll(g); continue; } g.act({ t: 'next', p: g.st.turn.active }); }
  const d = A.currentDecision(g.st);
  const ans = d ? Bot.answerDecision(g.st, AN, d) : null; const picked = ans && ans.tg ? ans.tg.flat().map(t => t.id) : [];
  check("computer's Valefor II taps/stuns an opponent's creature, not its own", d && !picked.includes(mineC), { prompt: d && (d.spec.prompt || d.spec.groups.map(x => x.prompt).join('/')), picked: picked.map(i => def(g.st.cards[i]).name) }); }
// Lair of the Ashen Idol chaos: "which players each create a 2/2 Zombie" — the computer gives Zombies to opponents too
{ const { pcGame, setPlane, chaos } = await import('./common.mjs');
  const g = pcGame(); g.st.players[AN].bot = true; setPlane(g, 'Lair of the Ashen Idol'); chaos(g);
  const d = A.currentDecision(g.st); const ans = d ? Bot.answerDecision(g.st, AN, d) : null; const who = ans && ans.tg ? ans.tg.flat().map(t => +t.id) : [];
  check('computer\'s Lair chaos: Zombies only for itself', who.length === 1 && who[0] === AN, who); }
process.exit(report() ? 1 : 0);
