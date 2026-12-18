// Review repro: yes/no prompts that name a hidden card are not marked private, so every other player's
// decision panel shows "Waiting for X to choose: <prompt>" with the card's name (ui_auto.js DecisionPanel).
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, goTo, passTurn, toTop } from './common.mjs';

// Herald's Horn: look at the top card; "you may reveal it" — declining must keep it secret.
{ const g = game(['Tyranid Swarm', 'Limit Break', 'Counter Blitz']);
  const hh = put(g, AN, "Herald's Horn"); g.st.cards[hh].chosenType = 'Tyranid';
  passTurn(g); passTurn(g); passTurn(g); toTop(g, AN, 'Lictor'); goTo(g, 'upkeep');
  for (let k = 0; k < 6 && !A.currentDecision(g.st) && g.st.stack.length; k++) for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i });
  const d = A.currentDecision(g.st);
  check("herald's horn: the may-reveal prompt others can see doesn't name the hidden top card", !d || d.spec.private || !/Lictor/.test(d.spec.prompt), d && { prompt: d.spec.prompt, private: !!d.spec.private }); }

// Fight Rigging: the face-down hideaway card is named in the prompt.
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']);
  const fr = toHand(g, AN, 'Fight Rigging'); g.act({ t: 'cast', p: AN, iid: fr }); resolveAll(g, [d => [d.spec.options[0]]]);
  const big = put(g, AN, 'Sin, Unending Cataclysm'); g.st.cards[big].counters['+1/+1'] = 3;
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'combat');
  let d = null; for (let k = 0; k < 10; k++) { d = A.currentDecision(g.st); if (d && d.spec.type === 'yesno') break; if (d) { g.act(d.kind === 'announce' ? { t: 'announce', p: d.who, id: d.itemId, tg: [[{ kind: 'card', id: big }]] } : { t: 'choose', p: d.who, v: true }); continue; } if (!g.st.stack.length) break; for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i }); }
  const hidden = CARDS.def(g.st.cards[g.st.cards[fr].hidden] || { name: '?' }).name;
  check('fight rigging: the prompt shown to others does not name the face-down card', !d || d.spec.private || !d.spec.prompt.includes(hidden), d && { prompt: d.spec.prompt, private: !!d.spec.private }); }

process.exit(report() ? 1 : 0);
