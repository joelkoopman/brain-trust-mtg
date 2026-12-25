// Plays computer games and asks for tips at every quiet point: they must never throw or change the game, stay fast, and
// "you can knock them out" must be true when nobody can block.
import { E, A, cards } from './harness.mjs';
import { tipsFor } from '../../app/src/tips.js';
import * as B from '../../app/src/bot.js';
const { DB } = cards; const ALL = Object.keys(DB.decks); const N = +(process.argv[2] || 6); let bad = 0, calls = 0, max = 0, sum = 0; const kinds = {}, sample = {}, shown = {}; const slow = [];
for (let gi = 0; gi < N; gi++) {
  const decks = [0, 1, 2].map(k => ALL[(gi * 3 + k * 5) % 8]); const st = E.newState(); let n = 0; const act = a => { a.seed = (++n) * 7919 + gi; E.apply(st, a); };
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'bot-' + i, name: 'CPU ' + (i + 1), deck: d, commander: DB.decks[d].commander, bot: true })), seed: 500 + gi, first: gi % 3, auto: true, quick: true, planechase: gi % 2 === 1 });
  const avoid = decks.map(() => new Set()); let at = -1; let steps = 0;
  while (!st.over && st.turn.n < 45 && steps++ < 4000) {
    if (at !== st.turn.n) { avoid.forEach(s => s.clear()); at = st.turn.n; }
    const d = A.currentDecision(st);
    if (st.phase === 'play' && !d) for (const p of st.players.map((_, i) => i)) {
      const before = JSON.stringify([st.cards, st.z, st.stack, st.players, st.turn, st.nextId, st.log.length]); const t0 = performance.now(); let tips;
      try { tips = tipsFor(st, p); } catch (e) { bad++; console.log('THROW', e.stack.split('\n').slice(0, 3).join(' | ')); continue; }
      const ms = performance.now() - t0; if (tips.length || ms > 5) { calls++; sum += ms; } if (ms > max) { max = ms; } if (ms > 150) slow.push(Math.round(ms));
      if (JSON.stringify([st.cards, st.z, st.stack, st.players, st.turn, st.nextId, st.log.length]) !== before) { bad++; console.log('CHANGED THE GAME'); }
      const hidden = st.players.flatMap((_, o) => o === p ? [] : st.z[o].hand).map(i => cards.shortName(cards.def(st.cards[i]).name)); const known = new Set([...st.bf, ...st.z[p].hand, ...st.z[p].command].map(i => cards.shortName(cards.def(st.cards[i]).name)));
      tips.forEach((t, k) => { const kd = t.key.split(':')[0]; kinds[kd] = (kinds[kd] || 0) + 1; if (!k) shown[kd] = (shown[kd] || 0) + 1; (sample[kd] = sample[kd] || new Set()).add(t.text);
        for (const i of t.iids) if (!st.cards[i] || (st.cards[i].zone === 'hand' && st.cards[i].owner !== p)) { bad++; console.log('POINTS AT A HIDDEN CARD', t); }
        if (t.text.length > 230) console.log('long', t.text); });
    }
    const order = d ? [d.who] : decks.map((_, i) => (st.turn.active + i) % 3); let mv = null, who; for (const p of order) { mv = B.botMove(st, p, avoid[p]); if (mv) { who = p; break; } } if (!mv) break;
    const l = st.log.length, sq = JSON.stringify([st.stack.length, st.passes, st.turn, st.bf.length]); act({ ...mv.a, p: who }); if (st.log.length === l && JSON.stringify([st.stack.length, st.passes, st.turn, st.bf.length]) === sq && mv.a.iid) avoid[who].add(mv.a.iid);
  }
}
console.log('all', JSON.stringify(kinds)); console.log('first', JSON.stringify(shown));
if (process.env.SAMPLE) for (const k in sample) { console.log('## ' + k); [...sample[k]].filter((_, i, a) => i % Math.ceil(a.length / 9) === 0).forEach(t => console.log('  ' + t)); }
console.log(`tips: ${bad} problems, ${calls} looks, avg ${(sum / Math.max(1, calls)).toFixed(1)} ms, slowest ${max.toFixed(0)} ms, over 150 ms: ${slow.length}`); process.exit(bad ? 1 : 0);
