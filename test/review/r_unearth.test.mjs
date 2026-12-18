// Review repro: unearth (Necron Dynasties). Mirrors what the UI sends for "Unearth" (ui_dialogs.keywordAbility → a 'move' with unearth:true).
import { E, A, cards as CARDS, game, find, put, toHand, toGy, cast, resolveAll, check, report,
  AN, BOB, CAT, T, tgt, zone, life, hand, named, P, kw, mv, goTo, passTurn, attack, logTail } from './common.mjs';

// 1. An unearthed creature that would leave the battlefield is exiled instead (it must not go back to the graveyard).
{ const g = game(['Necron Dynasties', 'Tyranid Swarm', 'Limit Break']);
  const rw = toGy(g, AN, 'Royal Warden'); g.act({ t: 'move', p: AN, iids: [rw], to: 'battlefield', unearth: true, verb: 'unearths' }); resolveAll(g);
  check('unearth: Royal Warden is back with haste', zone(g, rw) === 'battlefield' && kw(g, rw).has('haste'));
  g.act({ t: 'move', p: BOB, iids: [rw], to: 'graveyard', verb: 'destroys' }); resolveAll(g);
  check('unearth: when the unearthed creature dies it is exiled instead of going to the graveyard', zone(g, rw) === 'exile', { zone: zone(g, rw) }); }

// 1b. Same, via an automated removal spell (Bob casts Go for the Throat? it can't hit artifacts) → use Lokhust edict.
{ const g = game(['Necron Dynasties', 'Necron Dynasties', 'Limit Break']);
  const lk = toGy(g, AN, 'Lokhust Heavy Destroyer'); g.act({ t: 'move', p: AN, iids: [lk], to: 'battlefield', unearth: true, verb: 'unearths' });
  resolveAll(g, [d => d.who === AN ? [lk] : [d.spec.options[0]], d => [d.spec.options[0]], d => [d.spec.options[0]]]);
  check('unearth: Lokhust sacrificed to its own edict is exiled, not in graveyard', zone(g, lk) === 'exile', { zone: zone(g, lk), log: logTail(g, 6) }); }

// 2. The "exile at end step" flag must not survive the creature leaving and coming back another way.
{ const g = game(['Necron Dynasties', 'Tyranid Swarm', 'Limit Break']);
  const fo = toGy(g, AN, 'Flayed One'); g.act({ t: 'move', p: AN, iids: [fo], to: 'battlefield', unearth: true });
  g.act({ t: 'move', p: AN, iids: [fo], to: 'graveyard' }); resolveAll(g);
  // later it is reanimated normally (e.g. Dread Return / The War in Heaven) — simulate a plain return
  g.act({ t: 'move', p: AN, iids: [fo], to: 'battlefield' }); resolveAll(g);
  goTo(g, 'end'); resolveAll(g); goTo(g, 'cleanup'); resolveAll(g);
  check('unearth flag cleared: a normally returned Flayed One stays at end of turn', zone(g, fo) === 'battlefield', { zone: zone(g, fo), flag: g.st.cards[fo].exileEot }); }

process.exit(report() ? 1 : 0);
