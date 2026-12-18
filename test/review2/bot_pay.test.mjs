// The computer answers "Yes" to "pay {N} (tap it yourself)" questions and never taps anything: free effects, free ward.
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, zone, logTail, attack, named } from './common.mjs';
const Bot = await import('../../app/src/bot.js');
const { def } = CARDS;
const botAnswers = g => d => { const v = Bot.answerDecision(g.st, d.who, d); return d.kind === 'announce' ? v : v; };
// Terra: "you may pay {2}. When you do, return target creature card with power 3 or less"
{ const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']); g.st.players[AN].bot = true;
  const terra = g.st.z[AN].command[0]; E.move(g.st, terra, 'battlefield', { ctrl: AN, quiet: true }); g.st.cards[terra].sick = false;
  const lands = [put(g, AN, 'Plains'), put(g, AN, 'Swamp')]; const dead = toGy(g, AN, 'Mog, Moogle Warrior');
  const seen = []; const ans = d => { seen.push(d.spec.prompt || d.spec.groups?.map(x => x.prompt).join('/')); const v = Bot.answerDecision(g.st, d.who, d); return v; };
  attack(g, { [terra]: BOB }, Array(12).fill(ans));
  const tapped = lands.filter(l => g.st.cards[l].tapped).length;
  check('computer Terra: returning a creature costs {2}: either it taps two lands or nothing comes back', zone(g, dead) !== 'battlefield' || tapped === 2, { returned: zone(g, dead), landsTapped: tapped, prompts: seen }); }
// Ward: the computer "pays" a ward cost without tapping anything
{ const g = game(['Counter Blitz', 'Scions & Spellcraft', 'Tyranid Swarm']); g.st.players[AN].bot = true;
  const hr = put(g, BOB, 'Hraesvelgr of the First Brood'); put(g, CAT, 'Lictor');
  const pl = put(g, AN, 'Plains'); // exactly {W} for Path to Exile, nothing left for ward {2}
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, pay: E.autoPay(g.st, AN, E.spellCost(g.st, AN, g.st.cards[pte], {}), 0, 0) });
  const seen = [];
  resolveAll(g, Array(10).fill(d => { seen.push(d.who + ': ' + (d.spec.prompt || d.spec.groups?.map(x => x.prompt).join('/'))); if (d.kind === 'announce' && d.spec.type === 'targets' && d.who === AN) return { tg: [[{ kind: 'card', id: hr }]] }; return Bot.answerDecision(g.st, d.who, d); }));
  check('computer vs ward {2} with no mana left: its Path to Exile is countered (it can\'t pay)', zone(g, hr) === 'battlefield', { hraesvelgr: zone(g, hr), prompts: seen, log: logTail(g, 6) }); }
process.exit(report() ? 1 : 0);
