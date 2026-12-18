// Review repro: Warhammer 40K automation suspicions (batch A). Each check states the expected (rules-correct) result.
import { E, A, cards as CARDS, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, ctr, errors,
  AN, BOB, CAT, T, tgt, zone, life, hand, named, P, kw, mv, goTo, passTurn, attack, toTop, logTail } from './common.mjs';

// 1. Out of the Tombs: drawing from an empty library should instead return a creature card from the graveyard.
{ const g = game(['Necron Dynasties', 'Tyranid Swarm', 'Limit Break']);
  put(g, AN, 'Out of the Tombs'); const fo = toGy(g, AN, 'Flayed One');
  const lib = g.st.z[AN].library; for (const i of lib.slice()) E.move(g.st, i, 'exile');
  g.act({ t: 'draw', p: AN, target: AN, n: 1 }); resolveAll(g);
  check('out of the tombs: empty-library draw returns a creature instead of losing', !g.st.players[AN].lost && zone(g, fo) === 'battlefield', { lost: g.st.players[AN].lost, why: g.st.players[AN].why, flayed: zone(g, fo) }); }

// 2. Cybernetica Datasmith can block (only its Robot tokens can't).
{ const g = game(['Forces of the Imperium', 'Tyranid Swarm', 'Limit Break']);
  const ds = put(g, AN, 'Cybernetica Datasmith'); const atk = put(g, BOB, 'Biophagus');
  const prob = A.blockProblem(g.st, g.st.cards[ds], g.st.cards[atk]);
  check('datasmith: allowed to block', prob === null, prob); }

// 3. Vexilus Praetor: commanders have protection from everything (an opponent's removal can't target them).
{ const g = game(['Forces of the Imperium', 'Necron Dynasties', 'Limit Break']);
  put(g, AN, 'Vexilus Praetor'); const cmd = g.st.z[AN].command[0]; mv(g, cmd, 'battlefield'); g.st.cards[cmd].sick = false;
  g.act({ t: 'toStep', p: AN, step: 'main1' });
  const gt = toHand(g, BOB, 'Go for the Throat'); g.act({ t: 'cast', p: BOB, iid: gt }); const d = A.currentDecision(g.st);
  const ids = d ? d.spec.groups[0].options.map(o => o.id) : [];
  check('vexilus praetor: Greyfax not a legal target for an opponent', !ids.includes(cmd), { canTarget: ids.includes(cmd) }); }

// 4. Inquisitor Eisenhorn: revealing an instant/sorcery as the first draw makes Cherubael.
{ const g = game(['Forces of the Imperium', 'Necron Dynasties', 'Limit Break']);
  put(g, AN, 'Inquisitor Eisenhorn'); passTurn(g); passTurn(g); passTurn(g);
  toTop(g, AN, 'Swords to Plowshares'); goTo(g, 'main1');
  const seen = resolveAll(g);
  check('eisenhorn: offered to reveal first draw / Cherubael made', named(g, 'Cherubael', AN).length === 1 || seen.length > 0, { cherubael: named(g, 'Cherubael', AN).length, prompts: seen.map(s => s.prompt) }); }

// 5. War in Heaven necrodermis: the "artifact" status should end when the creature leaves the battlefield.
{ const g = game(['Necron Dynasties', 'Tyranid Swarm', 'Limit Break']);
  const wh = put(g, AN, 'The War in Heaven'); g.st.cards[wh].counters.lore = 2; const fo = toGy(g, BOB, 'Biophagus');
  const lictor = toGy(g, AN, 'Flayed One');
  // set up a non-artifact creature card in Ann's graveyard: use a Limit Break creature cast by Cat? Instead use Shard of the Void Dragon (non-artifact)
  const sv = toGy(g, AN, 'Shard of the Void Dragon');
  passTurn(g); passTurn(g); passTurn(g); goTo(g, 'main1', [d => d.spec.options && d.spec.options.includes(sv) ? [sv] : []]); resolveAll(g, [[sv], []]);
  const onBf = zone(g, sv) === 'battlefield'; const artOnBf = onBf && E.isArtifactNow(g.st, g.st.cards[sv]);
  mv(g, sv, 'graveyard'); resolveAll(g);
  check('war in heaven III: returned Shard is an artifact on the battlefield', artOnBf, { onBf });
  check('war in heaven: after dying, the Shard card is no longer an artifact card', !E.isArtifactNow(g.st, g.st.cards[sv]), { zone: zone(g, sv), art: E.isArtifactNow(g.st, g.st.cards[sv]), flag: g.st.cards[sv].necrodermis }); }

// 6. Golden Throne saves you once from drawing from an empty library.
{ const g = game(['Forces of the Imperium', 'Tyranid Swarm', 'Limit Break']);
  put(g, AN, 'The Golden Throne'); for (const i of g.st.z[AN].library.slice()) E.move(g.st, i, 'exile');
  g.act({ t: 'draw', p: AN, target: AN, n: 1 });
  check('golden throne: empty-library draw → Throne exiled, life 1, still in the game', !g.st.players[AN].lost && life(g, AN) === 1, { lost: g.st.players[AN].lost, life: life(g, AN), log: logTail(g, 4) }); }

process.exit(report() ? 1 : 0);
