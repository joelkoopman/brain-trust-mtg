// Review repro: simultaneous triggers — APNAP order and whether a player can order their own triggers.
import { E, A, cards as CARDS, game, put, toHand, toGy, cast, resolveAll, check, report, ctr,
  AN, BOB, CAT, tgt, zone, life, named, mv, goTo, logTail } from './common.mjs';

// Ann is the active player. A creature dies; Ann's Venomcrawler and Bob's Haruspex both trigger.
// APNAP: Ann's trigger goes on the stack first, then Bob's, so Bob's resolves first (is on top).
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  const hx = put(g, BOB, 'Haruspex'); const vc = put(g, AN, 'Venomcrawler'); const fo = put(g, CAT, 'Barret Wallace');
  // bf order is Haruspex (Bob) first, then Venomcrawler (Ann)
  g.act({ t: 'move', p: CAT, iids: [fo], to: 'graveyard', verb: 'sacrifices' });
  const order = g.st.stack.map(s => `${s.src}(${s.ctrl})`);
  check('APNAP: the non-active player\'s trigger is on top (resolves first)', g.st.stack.length === 2 && g.st.stack[1].ctrl === BOB, order); }

// Two of Ann's own triggers at once (Imotekh beginning of combat + Chaos Terminator Lord) — is there any way to choose their order?
{ const src = (await import('fs')).readFileSync('/home/claude/bt-work/app/src/engine.js', 'utf8');
  check('engine has an action to reorder triggers on the stack', /case 'reorderStack'|case 'orderTriggers'|case 'moveStack'/.test(src), 'no such action (only removeStack/forceResolve/manual)'); }

process.exit(report() ? 1 : 0);
