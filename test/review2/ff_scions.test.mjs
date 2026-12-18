// Scions & Spellcraft sample: Partner with (Alisaie / Alphinaud), Dualcast, Lyse Hext.
import { E, A, cards as CARDS, game, put, toHand, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, named, P, find } from './common.mjs';
const { def } = CARDS;
const G = () => game(['Scions & Spellcraft', 'Tyranid Swarm', 'Limit Break']);
for (const [who, partner] of [['Alisaie Leveilleur', 'Alphinaud Leveilleur'], ['Alphinaud Leveilleur', 'Alisaie Leveilleur']]) {
  const g = G(); for (const n of ['Plains', 'Plains', 'Island', 'Island']) put(g, AN, n);
  const c = toHand(g, AN, who); const pid = find(g, AN, partner, ['library']);
  g.act({ t: 'cast', p: AN, iid: c }); const seen = resolveAll(g, [tgt(AN), true]);
  check(`${who} enters → "Partner with": a player may put ${partner} into their hand from their library`, zone(g, pid) === 'hand', { partner: zone(g, pid), prompts: seen.map(s => s.prompt), log: logTail(g, 4) });
}
process.exit(report() ? 1 : 0);
