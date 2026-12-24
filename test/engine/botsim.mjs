// Computer-vs-computer games: every seat is played by bot.js. Checks that games finish, nothing gets stuck,
// no script errors appear, and the action log replays to the same state.
import { E, A, cards } from './harness.mjs';
const { DB } = cards;
const B = await import('../../app/src/bot.js');
const ALL = ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft', 'Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'];
const N = +(process.argv[2] || 8), START = +(process.argv[3] || 0), SEATS = +(process.env.SEATS || 3), MAXT = +(process.env.MAXTURNS || 40);
const STYLES = (process.env.STYLES || 'normal').split(','); globalThis.__botErrors = []; const used = {}; const byStyle = {};
let problems = 0, finished = 0, turnsSum = 0; const wins = {};
export function playBotGame(decks, seed, opts = {}) {
  const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = a.seed ?? ((++n) * 7919 + seed); actions.push(a); E.apply(st, a); };
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'bot-' + i, name: 'CPU ' + (i + 1), deck: d, commander: DB.decks[d].commander, bot: true, style: (opts.styles || STYLES)[i % (opts.styles || STYLES).length] })), seed, first: seed % decks.length, auto: true, quick: true, planechase: !!(opts.planechase ?? process.env.PC) });
  const avoid = decks.map(() => new Set()); let avoidTurn = -1; let stuck = null; let moves = 0;
  while (!st.over && st.turn.n <= MAXT && moves < 12000) {
    if (st.turn.n !== avoidTurn) { avoid.forEach(s => s.clear()); avoidTurn = st.turn.n; }
    let mv = null, who = -1;
    const d = A.currentDecision(st); const order = d ? [d.who] : decks.map((_, i) => (st.turn.active + i) % decks.length);
    for (const p of order) { const m = B.botMove(st, p, avoid[p]); if (m) { mv = m; who = p; break; } }
    if (!mv) { stuck = `turn ${st.turn.n} ${st.turn.step} stack ${st.stack.length} decision ${!!d} passes ${JSON.stringify(st.passes)}`; break; }
    const sig = () => JSON.stringify([st.log.length, st.decision, st.stack, st.passes, st.turn, st.combat, st.z, st.players.map(q => [q.life, q.kept, q.mull, q.pool]), st.planes]);
    const before = sig(); const a = { ...mv.a, p: who, after: st.seq };
    act(a); moves++; if (['activate', 'cast'].includes(a.t) || a.unearth || a.acts || a.crewWith) { const nm = st.cards[a.iid]?.name; const k = (a.t === 'cast' ? (st.turn.active !== who || st.turn.step === 'blockers' ? 'REACT ' : a.alt ? 'ALT ' : a.face === 1 ? 'ADV ' : 'cast ') : a.unearth ? 'UNEARTH ' : a.crewWith ? 'CREW ' : 'USE ') + nm; used[k] = (used[k] || 0) + 1; }
    if (sig() === before) { const id = a.iid; if (id && ['cast', 'playLand', 'activate', 'batch', 'move'].includes(a.t)) avoid[who].add(id); else { stuck = `no progress on ${JSON.stringify(a).slice(0, 160)} at turn ${st.turn.n} ${st.turn.step}`; break; } }
  }
  return { st, actions, stuck, moves };
}
if (process.argv[1].endsWith('botsim.mjs')) {
  for (let gi = START; gi < N; gi++) {
    const decks = Array.from({ length: SEATS }, (_, k) => ALL[(gi * 3 + k * 5) % ALL.length]);
    let r; try { r = playBotGame(decks, 1000 + gi); } catch (e) { problems++; console.log(`game ${gi}: EXCEPTION ${e.stack.split('\n').slice(0, 4).join(' | ')}`); continue; }
    const { st, actions, stuck, moves } = r;
    const errs = [...new Set(st.log.filter(l => /⚠/.test(l.msg)).map(l => l.msg))];
    if (errs.length) { problems += errs.length; console.log(`game ${gi}: script problems:\n  ${errs.slice(0, 5).join('\n  ')}`); }
    if (stuck) { problems++; console.log(`game ${gi}: STUCK ${stuck}`); }
    const re = E.replay(actions); const same = JSON.stringify(re.cards) === JSON.stringify(st.cards) && JSON.stringify(re.z) === JSON.stringify(st.z);
    if (!same) { problems++; console.log(`game ${gi}: replay differs`); }
    if (st.over) { finished++; turnsSum += st.turn.n; const w = st.winner != null ? st.players[st.winner].deck : 'draw'; wins[w] = (wins[w] || 0) + 1; if (st.winner != null) { const y = st.players[st.winner].style; byStyle[y] = (byStyle[y] || 0) + 1; } }
    console.log(`game ${gi}: ${decks.join(' / ')} · turn ${st.turn.n} · ${moves} moves · ${st.over ? 'won by ' + (st.winner != null ? st.players[st.winner].deck : 'nobody') + ' (' + st.how + ')' : 'unfinished'} · life ${st.players.map(p => p.life).join('/')}${st.planes ? ' · planes ' + st.log.filter(l => /planeswalks|Chaos/i.test(l.msg)).length : ''}`);
  }
  console.log(`botsim: ${problems} problems, ${finished}/${N - START} finished, avg ${finished ? (turnsSum / finished).toFixed(1) : '-'} turns; wins ${JSON.stringify(wins)}`);
  if (globalThis.__botErrors.length) { problems += globalThis.__botErrors.length; console.log('BOT ERRORS', globalThis.__botErrors.length, [...new Set(globalThis.__botErrors.map(e => e.stack.split('\n').slice(0, 3).join(' | ')))].slice(0, 5)); }
  if (process.env.USED) console.log(Object.entries(used).filter(([k]) => !k.startsWith('cast ')).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join('\n'));
  console.log('wins by style', JSON.stringify(byStyle));
  process.exit(problems ? 1 : 0);
}
