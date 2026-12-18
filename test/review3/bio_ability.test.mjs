// Biophagus tapped by the site to pay for an ability (equip) or an optional "pay" cost (Hormagaunt Horde):
// its mana wasn't spent on a creature spell, so the next creature spell should get no extra counter. Control runs without Biophagus.
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, zone, logTail } from './common.mjs';
const { def, activatedAbilities } = CARDS;
const lictorCounters = (useBio, how) => {
  const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const bio = put(g, AN, 'Biophagus');
  if (!useBio) g.st.cards[bio].tapped = true; // control: Biophagus unavailable
  let usedBio = false;
  if (how === 'equip') {
    const tg = put(g, AN, 'Tyrant Guard'); const bs = put(g, AN, 'Bone Sabres'); const ab = activatedAbilities(def(g.st.cards[bs])).find(a => a.keyword === 'Equip');
    const n = +((ab.text.match(/\{(\d+)\}/) || [])[1] || 2); const lands = Array.from({ length: useBio ? n - 1 : n }, () => put(g, AN, 'Forest'));
    const pay = E.autoPay(g.st, AN, { generic: n, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); usedBio = !!pay && pay.sources.some(s => s.iid === bio);
    g.act({ t: 'activate', p: AN, iid: bs, text: ab.text, tap: false, equip: true, target: tg, pay }); resolveAll(g);
  } else {
    put(g, AN, 'Forest'); if (!useBio) put(g, AN, 'Forest');
    const hh = toGy(g, AN, 'Hormagaunt Horde'); const nf = toHand(g, AN, 'Forest'); g.act({ t: 'playLand', p: AN, iid: nf }); resolveAll(g, [true]); usedBio = g.st.cards[bio].tapped && useBio;
  }
  const fs = ['Forest', 'Forest', 'Forest', 'Forest'].map(n => put(g, AN, n));
  const c = toHand(g, AN, 'Lictor'); g.act({ t: 'cast', p: AN, iid: c, pay: { sources: fs.map(i => ({ iid: i, color: 'G', amount: 1 })), pool: {} } }); resolveAll(g);
  return { usedBio, counters: g.st.cards[c].counters['+1/+1'] || 0, log: g.st.log.filter(l => /Genomic/.test(l.msg)).map(l => l.msg).slice(-2) };
};
for (const how of ['equip', 'horde']) {
  const ctl = lictorCounters(false, how), t = lictorCounters(true, how);
  check(`Biophagus mana spent on ${how === 'equip' ? 'an equip cost' : "Hormagaunt Horde's {2}{G}"}: Lictor (paid with Forests) gets no Genomic counter`, t.usedBio && t.counters === ctl.counters, { control: ctl, withBiophagus: t });
}
process.exit(report() ? 1 : 0);
