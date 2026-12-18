// Review repro: control changes and returns (Assault Suit, Khârn, Horus Heresy).
import { E, A, cards as CARDS, game, put, toHand, toGy, cast, resolveAll, check, report, ctr,
  AN, BOB, CAT, T, tgt, zone, life, hand, named, P, kw, mv, goTo, passTurn, attack, logTail } from './common.mjs';

// Assault Suit
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  const as = put(g, AN, 'Assault Suit'); const cr = put(g, AN, 'Seeker of Slaanesh'); g.act({ t: 'attach', p: AN, iid: as, to: cr }); g.st.cards[cr].tapped = true;
  passTurn(g); goTo(g, 'upkeep'); resolveAll(g, [true]);
  check("assault suit: Bob controls the creature during Bob's turn, untapped", g.st.cards[cr].ctrl === BOB && !g.st.cards[cr].tapped, { ctrl: g.st.cards[cr].ctrl, tapped: g.st.cards[cr].tapped });
  check('assault suit: still equipped (Ann still controls the Suit)', g.st.cards[as].attachedTo === cr && g.st.cards[as].ctrl === AN, { att: g.st.cards[as].attachedTo });
  passTurn(g);
  check('assault suit: control returns to Ann at end of turn', g.st.cards[cr].ctrl === AN, g.st.cards[cr].ctrl); }

// Khârn: damage prevented, opponent of Ann's choice gains control, Ann draws two.
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  const kh = put(g, AN, 'Khârn the Betrayer'); const h0 = hand(g, AN);
  cast(g, BOB, 'Starstorm', { x: 1 }); resolveAll(g, [2]);
  check('khârn: survived, controlled by an opponent, Ann drew 2', zone(g, kh) === 'battlefield' && g.st.cards[kh].ctrl !== AN && hand(g, AN) === h0 + 2, { zone: zone(g, kh), ctrl: g.st.cards[kh].ctrl, drew: hand(g, AN) - h0, log: logTail(g, 6) }); }

// Horus Heresy: stolen creature returns when the Saga leaves after chapter III.
{ const g = game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
  const b = put(g, BOB, 'Biophagus'); const c = put(g, CAT, 'Bronze Guardian'); const keep = put(g, BOB, 'Lictor'); put(g, AN, 'Swamp'); put(g, AN, 'Swamp'); // to pay Bronze Guardian's ward {2}
  const hh = cast(g, AN, 'The Horus Heresy'); resolveAll(g, [{ tg: [[T('card', b)], [T('card', c)]] }]);
  check('horus heresy I: Ann controls Biophagus and Barret', g.st.cards[b].ctrl === AN && g.st.cards[c].ctrl === AN);
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); resolveAll(g);
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1'); resolveAll(g, [[keep], [keep], [keep]]);
  check('horus heresy: saga gone after III', zone(g, hh) === 'graveyard', zone(g, hh));
  check('horus heresy: stolen Barret back with Cat after the Saga left', g.st.cards[c]?.ctrl === CAT, { ctrl: g.st.cards[c]?.ctrl, zone: zone(g, c) }); }

process.exit(report() ? 1 : 0);
