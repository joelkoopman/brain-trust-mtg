// Version 4: computer styles and their better play, life in the log, paying for abilities, tips.
import { E, A, cards, put, toHand, check, report } from './harness.mjs';
import * as B from '../../app/src/bot.js'; import * as Able from '../../app/src/able.js'; import { tipsFor } from '../../app/src/tips.js';
const { DB, def } = cards;
function game(decks, styles = [], n0 = 1) {
  const st = E.newState(); let n = 0; const g = { st, act: a => { a.seed = (++n) * 7919 + 13; E.apply(st, a); return st; } };
  g.act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat', 'Dan'][i], deck: d, commander: DB.decks[d].commander, ...(styles[i] !== undefined ? { bot: true, style: styles[i] } : {}) })), seed: 42, first: 0, auto: true, quick: true });
  decks.forEach((_, i) => g.act({ t: 'keep', p: i, bottom: [] })); g.act({ t: 'toStep', p: 0, step: 'main1' }); st.turn.n = n0;
  decks.forEach((_, i) => { while (st.z[i].hand.length) E.move(st, st.z[i].hand[0], 'library', { pos: 'bottom' }); }); st.stack = []; return g;
}
const lands = (g, p, name, k) => { for (let i = 0; i < k; i++) put(g, p, name); };
const token = (g, p, name, pw, tf, kw = []) => { const id = E.newCardPublic(g.st, { name: 'x', owner: p, ctrl: p, zone: 'battlefield', token: true }); return id; };
const settle = g => { for (let k = 0; k < 80 && (g.st.stack.length || A.currentDecision(g.st)); k++) { const d = A.currentDecision(g.st); if (d) { const v = B.answerDecision(g.st, d.who, d); g.act(d.kind === 'announce' ? { t: 'announce', p: d.who, id: d.itemId, ...v } : { t: 'choose', p: d.who, v }); } else for (const i of E.alive(g.st)) if (!g.st.passes[i]) g.act({ t: 'pass', p: i }); } };
const nameOf = (g, i) => g.st.cards[i]?.name;
const big = (deck, p0, f) => DB.decks[deck].cards.map(c => c[0]).filter(n => /Creature/.test(DB.cards[n].type) && f(DB.cards[n]));

{ const g = game(['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], [undefined, 'aggressive', 'reckless']); check('styles: kept, and an unknown one becomes normal', g.st.players[0].style === undefined && g.st.players[1].style === 'aggressive' && g.st.players[2].style === 'normal');
  g.act({ t: 'botStyle', p: 0, target: 1, style: 'timid' }); check('style changes mid-game', g.st.players[1].style === 'timid'); g.act({ t: 'botStyle', p: 0, target: 0, style: 'timid' }); check('a person has no style', g.st.players[0].style === undefined); }
{ // counterspells
  const deck = Object.keys(DB.decks).find(d => DB.decks[d].cards.some(c => c[0] === "An Offer You Can't Refuse")); const other = 'Limit Break';
  const g = game([other, deck], [undefined, 'normal']); lands(g, 1, 'Island', 2); const off = toHand(g, 1, "An Offer You Can't Refuse");
  const cards2 = DB.decks[other].cards.map(c => DB.cards[c[0]]).filter(d => !/Creature|Land/.test(d.type)); const cheap = cards2.find(d => d.cmc <= 2 && /Artifact/.test(d.type)), dear = cards2.filter(d => /Artifact|Enchantment/.test(d.type)).sort((a, b) => b.cmc - a.cmc)[0];
  g.act({ t: 'cast', p: 0, iid: toHand(g, 0, cheap.name) }); let m = B.botMove(g.st, 1, new Set()); check(`lets a cheap spell go (${cheap.name})`, m?.a.t === 'pass', m); g.st.stack = []; g.st.passes = {};
  const wipe = cards2.filter(d => /Sorcery|Instant/.test(d.type)).sort((a, b) => b.cmc - a.cmc)[0]; g.act({ t: 'cast', p: 0, iid: toHand(g, 0, wipe.name) }); const d = A.currentDecision(g.st); if (d) { const v = B.answerDecision(g.st, d.who, d); g.act({ t: 'announce', p: d.who, id: d.itemId, ...v }); }
  m = B.botMove(g.st, 1, new Set()); check(`counters an expensive one (${wipe.name}, ${wipe.cmc})`, wipe.cmc < 5 || (m?.a.t === 'cast' && m.a.iid === off), [wipe.cmc, m]);
  const tip = tipsFor(g.st, 1).find(t => t.key.startsWith('counter')); check('the same moment gives a person a tip', !!tip && /You can counter/.test(tip.text), tip); }
{ // lifelink is logged and counted once
  const g = game(['Limit Break', 'Tyranid Swarm']); const c = put(g, 0, big('Limit Break', 0, d => +d.power >= 2 && !/lifelink/i.test(d.text))[0]); const s = put(g, 0, 'Behemoth Sledge'); g.st.cards[s].attachedTo = c; const pw = E.pt(g.st, g.st.cards[c])[0];
  g.act({ t: 'toStep', p: 0, step: 'attackers' }); settle(g); g.act({ t: 'declareAttackers', p: 0, attacks: { [c]: 1 } }); settle(g); g.act({ t: 'next', p: 0 }); g.act({ t: 'declareBlockers', p: 1, blocks: {} }); settle(g); g.act({ t: 'next', p: 0 }); settle(g);
  check('lifelink adds life once', g.st.players[0].life === 40 + pw, g.st.players[0].life); check('and the log says so', g.st.log.some(l => l.msg === `Ann gains ${pw} life (lifelink) → ${40 + pw}`), g.st.log.slice(-4).map(l => l.msg)); }
{ // an ability that taps its own land can't use that land's mana too
  const deck = Object.keys(DB.decks).find(d => DB.decks[d].cards.some(c => c[0] === "Rogue's Passage")); const basic = DB.decks[deck].cards.map(c => c[0]).find(n => /Basic Land/.test(DB.cards[n].type)); const g = game([deck, 'Limit Break']); put(g, 0, DB.decks[deck].cards.map(c => c[0]).find(n => /Creature/.test(DB.cards[n].type))); const rp = put(g, 0, "Rogue's Passage"); lands(g, 0, basic, 3);
  check("Rogue's Passage: three other lands aren't enough", !Able.canActivate(g.st, 0, g.st.cards[rp])); lands(g, 0, basic, 1); const u = Able.usableAbilities(g.st, 0, g.st.cards[rp]); check('four are', u.length === 1 && !u[0].pay.sources.some(s => s.iid === rp), u.map(x => x.pay)); check('checking does not tap it', !g.st.cards[rp].tapped); }
{ // removal waits for something worth it; aggressive is quicker to use it
  const deck = Object.keys(DB.decks).find(d => DB.decks[d].cards.some(c => c[0] === 'Path to Exile')); const small = big('Tyranid Swarm', 1, d => d.cmc <= 2 && +d.power <= 2 && !/hexproof|ward/i.test(d.text))[0], large = big('Tyranid Swarm', 1, d => d.cmc >= 6 && !/hexproof|ward|protection/i.test(d.text))[0];
  for (const sty of ['timid', 'normal', 'aggressive']) { const g = game([deck, 'Tyranid Swarm'], [sty]); lands(g, 0, 'Plains', 1); const path = toHand(g, 0, 'Path to Exile'); put(g, 1, small); let m = B.botMove(g.st, 0, new Set()); check(`${sty}: keeps Path to Exile with only ${small} around`, m.a.iid !== path, m); put(g, 1, large); m = B.botMove(g.st, 0, new Set()); check(`${sty}: uses it on ${large}`, m.a.iid === path, m); } }
{ // the same board, three styles: an even trade on an early turn
  const run = (sty, n0) => { const g = game(['Tyranid Swarm', 'Tyranid Swarm'], [sty], n0); const a = 'Hormagaunt Horde'; const x = put(g, 0, a), y = put(g, 1, a); g.st.cards[x].counters['+1/+1'] = g.st.cards[y].counters['+1/+1'] = 2; const plan = B.planAttack(g.st, 0); return { a, n: Object.keys(plan).length }; };
  const t = run('timid', 3), n = run('normal', 3), ag = run('aggressive', 3); check(`even trade on turn 3 (${t.a}): timid stays home`, t.n === 0, t); check('aggressive attacks', ag.n === 1, ag); check('timid still stays home on turn 9', run('timid', 9).n === 0); void n; }
{ // who they go after
  const g = game(['Tyranid Swarm', 'Limit Break', 'Counter Blitz', 'Revival Trance'], ['aggressive']); const f = put(g, 0, 'Hormagaunt Horde'); g.st.cards[f].counters['+1/+1'] = 4; g.st.players[0].hit = { ps: [2], turn: 1 };
  check('aggressive stays on the player it last hit', B.planAttack(g.st, 0)[f] === 2, B.planAttack(g.st, 0)); g.st.players[2].lost = true; g.st.players[3].life = 11; check('and moves to the weakest once they are out', B.planAttack(g.st, 0)[f] === 3, B.planAttack(g.st, 0)); g.st.players[2].lost = false; g.st.players[3].life = 40;
  g.st.players[0].style = 'timid'; g.st.players[0].hitBy = { p: 3, turn: g.st.turn.n }; check('timid goes back at whoever attacked it', B.planAttack(g.st, 0)[f] === 3, B.planAttack(g.st, 0)); }
{ // two blockers gang up on something big
  const g = game(['Tyranid Swarm', 'Limit Break'], [undefined, 'normal']); const a = put(g, 0, 'Hormagaunt Horde'); g.st.cards[a].counters['+1/+1'] = 5; const pt = E.pt(g.st, g.st.cards[a]);
  const b1 = put(g, 1, big('Limit Break', 1, d => +d.power === 3 && +d.toughness >= 3)[0]), b2 = put(g, 1, big('Limit Break', 1, d => +d.power === 3 && +d.toughness >= 3)[1] || big('Limit Break', 1, d => +d.power === 4)[0]); const k = g.st.cards[b1].counters; k['+1/+1'] = 1; g.st.cards[b2].counters['+1/+1'] = 1;
  g.act({ t: 'toStep', p: 0, step: 'attackers' }); settle(g); g.act({ t: 'declareAttackers', p: 0, attacks: { [a]: 1 } }); settle(g); g.act({ t: 'next', p: 0 }); settle(g); const bl = B.planBlocks(g.st, 1); check(`double-blocks a ${pt.join('/')}`, Object.keys(bl).length === 2, [pt, bl, [b1, b2].map(i => [nameOf(g, i), E.pt(g.st, g.st.cards[i])])]); }
{ // Aetherize when a big attack is coming, before blocks
  const deck = Object.keys(DB.decks).find(d => DB.decks[d].cards.some(c => c[0] === 'Aetherize')); const g = game(['Tyranid Swarm', deck], [undefined, 'normal']); lands(g, 1, 'Island', 4); const ae = toHand(g, 1, 'Aetherize'); const a = put(g, 0, 'Hormagaunt Horde'); g.st.cards[a].counters['+1/+1'] = 20;
  g.act({ t: 'toStep', p: 0, step: 'main2' }); check('never cast just because it can be', !(B.botMove(g.st, 1, new Set())?.a.iid === ae));
  const g2 = game(['Tyranid Swarm', deck], [undefined, 'normal']); lands(g2, 1, 'Island', 4); const ae2 = toHand(g2, 1, 'Aetherize'); const a2 = put(g2, 0, 'Hormagaunt Horde'); g2.st.cards[a2].counters['+1/+1'] = 20; g2.act({ t: 'toStep', p: 0, step: 'attackers' }); settle(g2); g2.act({ t: 'declareAttackers', p: 0, attacks: { [a2]: 1 } }); settle(g2); g2.act({ t: 'next', p: 0 });
  const m = B.botMove(g2.st, 1, new Set()); check('cast when the attack is big', m?.a.iid === ae2, m); g2.act({ ...m.a, p: 1 }); settle(g2); check('and it works', g2.st.cards[a2].zone === 'hand', g2.st.cards[a2].zone); }
{ // Propaganda: pay for the attackers it can
  const deck = Object.keys(DB.decks).find(d => DB.decks[d].cards.some(c => c[0] === 'Propaganda')); if (deck) { const g = game(['Tyranid Swarm', deck], ['aggressive']); put(g, 1, 'Propaganda'); const x = put(g, 0, 'Hormagaunt Horde'); g.st.cards[x].counters['+1/+1'] = 5; const y = put(g, 0, big('Tyranid Swarm', 0, d => +d.power >= 2 && !/can't/.test(d.text) && d.name !== 'Hormagaunt Horde')[0]); lands(g, 0, 'Forest', 3); g.act({ t: 'toStep', p: 0, step: 'attackers' }); settle(g);
    const m = B.botMove(g.st, 0, new Set()); check('attacks with as many as it can pay for, the strongest first', Object.keys(m.a.attacks).join() === x && m.a.pay?.sources.length === 2, m.a); g.act({ ...m.a, p: 0 }); check('and taps the mana', g.st.bf.filter(i => nameOf(g, i) === 'Forest' && g.st.cards[i].tapped).length === 2); } }
{ // Necron Overlord: X artifacts and X mana, never the same thing twice
  const g = game(['Necron Dynasties', 'Limit Break'], ['normal']); const o = put(g, 0, 'Necron Overlord'); lands(g, 0, 'Swamp', 4); const arts = DB.decks['Necron Dynasties'].cards.map(c => c[0]).filter(n => /Artifact Creature/.test(DB.cards[n].type) && n !== 'Necron Overlord' && !/Legendary/.test(DB.cards[n].type)).slice(0, 3).map(n => put(g, 0, n)); g.act({ t: 'toStep', p: 0, step: 'main2' }); settle(g);
  const u = Able.usableAbilities(g.st, 0, g.st.cards[o])[0]; g.act({ ...Able.activationBase(g.st.cards[o], u.ab).act, p: 0, pay: u.pay }); settle(g); check('drains for the number of artifacts it could tap and pay for', g.st.players[1].life === 37, [g.st.players[1].life, g.st.log.slice(-5).map(l => l.msg)]); void arts; }
{ // tips
  const g = game(['Counter Blitz', 'Limit Break']); const f = put(g, 0, 'Fathom Mage'); lands(g, 0, 'Forest', 3); lands(g, 0, 'Island', 3); toHand(g, 0, 'Lulu, Stern Guardian'); let t = tipsFor(g.st, 0); check('tip: casting this triggers that', t.some(x => /Casting Lulu triggers Fathom Mage/.test(x.text)), t.map(x => x.text));
  g.st.players[1].life = 1; t = tipsFor(g.st, 0); check('tip: lethal comes first', t[0]?.key.startsWith('lethal'), t.map(x => x.text)); check('nothing for a player who is out or watching', !tipsFor(g.st, -1).length); g.st.players[1].life = 40;
  const h = put(g, 1, big('Limit Break', 1, d => +d.power >= 3)[0]); g.st.cards[h].counters['+1/+1'] = 60; g.st.cards[f].tapped = true; t = tipsFor(g.st, 0); check('tip: danger next turn', t.some(x => x.key.startsWith('danger')), t.map(x => x.text)); g.act({ t: 'toStep', p: 0, step: 'main2' }); settle(g); toHand(g, 0, 'Forest'); t = tipsFor(g.st, 0); check("tip: haven't played a land", t.some(x => x.key.startsWith('land')), t.map(x => x.text)); check('no tips on someone else\'s quiet turn', !tipsFor(g.st, 1).length); }
process.exit(report() ? 1 : 0);
