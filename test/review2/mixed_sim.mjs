// Mixed table: seat 0 is a "person" playing randomly (casts at odd times, random attacks/blocks, sometimes concedes
// mid-choice), the other seats are bot.js. Checks that the computer never stalls when it's its move, nothing throws,
// and the log replays. Usage: node mixed_sim.mjs N [seats]
import { E, A, cards } from '../engine/harness.mjs';
import { defaultAnswer as autoDefault } from '../../app/src/auto.js';
const B = await import('../../app/src/bot.js');
const { DB, def, isType } = cards;
const ALL = ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft', 'Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'];
const N = +(process.argv[2] || 10), SEATS = +(process.argv[3] || 3), PC = !!process.env.PC;
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
let problems = 0;
for (let gi = 0; gi < N; gi++) {
  const R = rnd(777 + gi); const decks = Array.from({ length: SEATS }, (_, k) => ALL[(gi * 3 + k * 5) % ALL.length]);
  const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = a.seed ?? ((++n) * 7919 + gi); actions.push(a); E.apply(st, a); };
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: 'P' + i, deck: d, commander: DB.decks[d].commander, ...(i ? { bot: true } : {}) })), seed: 100 + gi, first: gi % SEATS, auto: true, quick: true, planechase: PC });
  const avoid = decks.map(() => new Set()); let avoidTurn = -1; let stuck = null, moves = 0, conceded = false;
  const human = () => { // returns an action for seat 0 or null
    if (st.players[0].lost) return null;
    if (st.phase !== 'play') return st.players[0].kept ? null : { t: 'keep', bottom: [] };
    const d = A.currentDecision(st);
    if (d && d.who === 0) {
      if (!conceded && R() < 0.01) { conceded = true; return { t: 'concede' }; }
      const s = d.spec; if (d.kind === 'announce') { const v = B.answerDecision(st, 0, d); return { t: 'announce', id: d.itemId, ...v }; }
      return { t: 'choose', v: R() < 0.5 ? autoDefault(st, d) : B.answerDecision(st, 0, d) };
    }
    if (d) return null;
    // sometimes cast a random instant-speed card from hand at any time we have priority
    if (R() < 0.15) { const h = st.z[0].hand.filter(i => { const dd = def(st.cards[i]); return /Instant/.test(dd.type || '') || (dd.kw || []).includes('Flash'); }); if (h.length) { const iid = h[Math.floor(R() * h.length)]; return { t: 'cast', iid }; } }
    if (st.stack.length) return st.passes[0] ? null : { t: 'pass' };
    if (st.turn.step === 'blockers' && st.combat && E.defenders(st).includes(0) && !st.combat.blocksDone[0]) {
      const blocks = {}; const atks = Object.keys(st.combat.attackers).filter(i => +st.combat.attackers[i] === 0 && st.cards[i]?.zone === 'battlefield');
      for (const b of st.bf) { const c = st.cards[b]; if (c.ctrl !== 0 || !E.isCreature(st, c) || c.tapped || !atks.length || R() < 0.5) continue; const at = atks[Math.floor(R() * atks.length)]; if (!A.blockProblem(st, c, st.cards[at])) blocks[b] = at; }
      return { t: 'declareBlockers', blocks };
    }
    if (st.turn.active !== 0) return null;
    // my turn: let the bot logic play for me most of the time, but attack randomly
    if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) { const atk = {}; for (const c of st.bf.map(i => st.cards[i])) if (c.ctrl === 0 && E.isCreature(st, c) && !c.tapped && (!c.sick || E.kwOf(st, c).has('haste')) && R() < 0.5) { const o = E.alive(st).filter(x => x); if (o.length) atk[c.iid] = o[Math.floor(R() * o.length)]; } return { t: 'declareAttackers', attacks: atk }; }
    if (R() < 0.05) return { t: 'hold', v: !(st.holds || {})[0] };
    const m = B.botMove(st, 0, avoid[0]); return m ? m.a : null;
  };
  while (!st.over && st.turn.n <= 60 && moves < 15000) {
    if (st.turn.n !== avoidTurn) { avoid.forEach(s => s.clear()); avoidTurn = st.turn.n; }
    let a = null, who = -1;
    const d = A.currentDecision(st);
    const order = d ? [d.who] : decks.map((_, i) => (st.turn.active + i) % decks.length);
    for (const p of order) { if (st.players[p].lost) continue; const m = p === 0 ? human() : B.botMove(st, p, avoid[p])?.a; if (m) { a = m; who = p; break; } }
    if (!a && (st.holds || {})[0]) { a = { t: 'hold', v: false }; who = 0; }
    if (!a) { stuck = `turn ${st.turn.n} ${st.turn.step} active ${st.turn.active} stack ${st.stack.length} decision ${d ? d.who + ' ' + d.kind + ' ' + (d.spec.prompt || '') : 'none'} passes ${JSON.stringify(st.passes)} lost ${st.players.map(p => !!p.lost)}`; break; }
    const sig = () => JSON.stringify([st.log.length, st.decision, st.stack, st.passes, st.turn, st.combat, st.z, st.players.map(q => [q.life, q.kept, q.mull, q.pool, q.lost]), st.planes, st.holds]);
    const before = sig(); const full = { ...a, p: who, ...(who ? { after: st.seq } : {}) };
    act(full); moves++;
    if (sig() === before) { if (full.iid && ['cast', 'playLand', 'activate'].includes(full.t)) avoid[who].add(full.iid); else if (who) { stuck = `no progress on bot ${JSON.stringify(full).slice(0, 200)} at turn ${st.turn.n} ${st.turn.step}`; break; } else { stuck = `no progress on human ${JSON.stringify(full).slice(0, 200)}`; break; } }
  }
  const errs = [...new Set(st.log.filter(l => /⚠/.test(l.msg)).map(l => l.msg))];
  const re = E.replay(actions); const same = JSON.stringify(re.cards) === JSON.stringify(st.cards) && JSON.stringify(re.z) === JSON.stringify(st.z);
  if (errs.length || stuck || !same) problems++;
  console.log(`game ${gi}: ${decks.join(' / ')} · turn ${st.turn.n} · ${moves} moves · ${st.over ? 'over (' + st.how + ')' : 'unfinished'}${conceded ? ' · P0 conceded mid-choice' : ''}${stuck ? ' · STUCK ' + stuck : ''}${errs.length ? ' · ERRORS ' + errs.slice(0, 3).join(' | ') : ''}${same ? '' : ' · REPLAY DIFFERS'}`);
}
console.log('mixed: problems', problems);
