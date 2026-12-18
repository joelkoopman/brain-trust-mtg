// The computer honours must-attack: Knight Rampager's random opponent, Ravener's target, Khârn.
import { E, A, cards as CARDS, game, put, resolveAll, check, report, AN, BOB, CAT, goTo } from './common.mjs';
const Bot = await import('../../app/src/bot.js');
// Knight Rampager facing a big blocker it would normally avoid
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Forces of the Imperium']); g.st.players[AN].bot = true;
  const kr = put(g, AN, 'Knight Rampager'); for (const p of [BOB, CAT]) for (let k = 0; k < 3; k++) { try { put(g, p, p === BOB ? 'Hierophant Bio-Titan' : 'Celestine, the Living Saint'); } catch { } }
  goTo(g, 'attackers'); const must = g.st.cards[kr].mustAttack;
  const m = Bot.botMove(g.st, AN, new Set()); const tgt = m && m.a.attacks ? m.a.attacks[kr] : undefined;
  check('computer: Knight Rampager attacks the randomly chosen opponent', must && +tgt === must.p, { must, attacks: m && m.a.attacks }); }
// Khârn always attacks
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Forces of the Imperium']); g.st.players[AN].bot = true;
  const kh = put(g, AN, 'Khârn the Betrayer'); put(g, BOB, 'Hierophant Bio-Titan'); put(g, CAT, 'Celestine, the Living Saint');
  goTo(g, 'attackers'); const m = Bot.botMove(g.st, AN, new Set());
  check('computer: Khârn attacks', m && m.a.attacks && m.a.attacks[kh] != null, m && m.a.attacks); }
process.exit(report() ? 1 : 0);
