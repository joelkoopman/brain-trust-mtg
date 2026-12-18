// Spell copies: where the copy ends up, new targets offered, modes/X kept.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, named, P } from './common.mjs';
const { def } = CARDS;
const G = () => game(['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break']);
{ const g = G(); for (const n of ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Island', 'Island']) put(g, AN, n);
  const b1 = put(g, BOB, 'Biophagus'); const b2 = put(g, BOB, 'Lictor');
  const bb = toHand(g, AN, 'Bile Blight'); const rv = toHand(g, AN, 'Reverberate');
  console.log(' Bile Blight:', def(g.st.cards[bb]).text.replace(/\n/g, ' / '));
  g.act({ t: 'cast', p: AN, iid: bb }); resolveAll(g, [tgt(b1)], { stopWhen: g => g.st.stack.length === 1 });
  // Reverberate the Bile Blight; the copy's controller gets to choose a new target (Lictor)
  g.act({ t: 'cast', p: AN, iid: rv }); const seen = resolveAll(g, [{ tg: [[{ kind: 'spell', id: g.st.stack.find(s => s.iid === bb).id }]] }, tgt(b2)]);
  console.log(' prompts', seen.map(s => s.prompt));
  check('Reverberate: copy offered a new target and hit Lictor', (g.st.cards[b2].counters['-1/-1'] || 0) > 0 || g.st.cards[b2].eot.length || zone(g, b2) === 'graveyard', { b2: zone(g, b2), eot: g.st.cards[b2].eot, log: logTail(g, 8) });
  const strays = Object.values(g.st.cards).filter(c => c.token === 'copy' && c.zone !== 'none' && c.zone !== 'battlefield').map(c => [c.name, c.zone]);
  check('the copy ceases to exist after resolving (not left in a graveyard/exile/stack)', !strays.length, strays);
  const gy = g.st.z[AN].graveyard.map(i => def(g.st.cards[i]).name); check('Ann\'s graveyard: only the real Bile Blight and Reverberate', gy.filter(n => n === 'Bile Blight').length === 1, gy); }
process.exit(report() ? 1 : 0);
