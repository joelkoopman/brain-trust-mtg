// Eye of Nidhogg's goad should last only while the aura is attached, and the goaded creature must attack someone other than the aura's controller.
import { E, A, cards as CARDS, put, toHand, resolveAll, check, report, AN, BOB, CAT, game, goTo, passTurn, tgt, zone, mv, logTail } from './common.mjs';
const Bot = await import('../../app/src/bot.js');
const { def } = CARDS;
// 1. Eye leaves → creature is no longer goaded
{ const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']); const c = put(g, BOB, 'Biophagus');
  for (const n of ['Swamp', 'Swamp', 'Swamp']) put(g, AN, n);
  const eye = toHand(g, AN, 'Eye of Nidhogg'); g.act({ t: 'cast', p: AN, iid: eye }); resolveAll(g, [tgt(c)]);
  check('setup: Eye attached, Biophagus goaded', g.st.cards[eye].attachedTo === c && E.isGoaded(g.st, g.st.cards[c]), { att: g.st.cards[eye].attachedTo });
  g.act({ t: 'move', p: AN, iids: [eye], to: 'graveyard' }); resolveAll(g);
  check('Eye of Nidhogg gone → Biophagus no longer goaded', !E.isGoaded(g.st, g.st.cards[c])); }
// 2. Computer-controlled goaded creature attacks a player other than the goading player when it can
{ let bad = 0;
  for (let k = 0; k < 2; k++) {
    const g = game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']); g.st.players[BOB].bot = true; const c = put(g, BOB, 'Biophagus');
    for (const n of ['Swamp', 'Swamp', 'Swamp']) put(g, AN, n);
    const eye = toHand(g, AN, 'Eye of Nidhogg'); g.act({ t: 'cast', p: AN, iid: eye }); resolveAll(g, [tgt(c)]);
    // make Ann the lowest-life opponent so the bot's "lowest life" pick lands on her
    g.st.players[AN].life = 5 + k; g.st.players[CAT].life = 30;
    passTurn(g); goTo(g, 'attackers');
    const m = Bot.botMove(g.st, BOB, new Set()); const target = m && m.a.attacks ? m.a.attacks[c] : undefined;
    if (+target === AN) bad++;
    if (k === 0) console.log('  bot attacks', m && JSON.stringify(m.a.attacks), 'Ann life', g.st.players[AN].life);
  }
  check('goaded creature (goaded by Ann) attacks Cat, not Ann', bad === 0, bad); }
process.exit(report() ? 1 : 0);
