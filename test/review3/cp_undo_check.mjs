// Re-implements store.js GameController.onActions/checkpoint (copied from main a492c0d) against the real engine and checks
// that Undo / Rewind (also to earlier turns, and on a new branch after a rewind) give exactly the state of a full E.replay.
// usage: node cp_undo_check.mjs [seed] [seats] [pc]
import { E, A, cards } from '../engine/harness.mjs';
const B = await import('../../app/src/bot.js');
process.env.MAXTURNS = process.env.MAXTURNS || '70';
const { playBotGame } = await import('../engine/botsim.mjs');
const ALL = ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft', 'Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'];
const seed = +(process.argv[2] || 7), seats = +(process.argv[3] || 4), pc = process.argv[4] !== '0';

class Ctrl { // verbatim logic from app/src/store.js (onActions + checkpoint), minus UI/bot/network calls
  constructor() { this.keys = []; this.actions = []; this.state = E.newState(); }
  onActions(list) {
    const keys = list.map(a => a.key);
    const prefixOk = this.keys.length <= keys.length && this.keys.every((k, i) => keys[i] === k);
    this.cps = this.cps || [];
    if (prefixOk) { for (let i = this.keys.length; i < list.length; i++) { E.apply(this.state, list[i]); this.checkpoint(i + 1); } }
    else {
      let m = 0; while (m < keys.length && m < this.keys.length && keys[m] === this.keys[m]) m++;
      this.cps = this.cps.filter(c => c.n <= m);
      const cp = this.cps[this.cps.length - 1];
      this.state = cp ? structuredClone(cp.st) : E.newState();
      for (let i = cp ? cp.n : 0; i < list.length; i++) { E.apply(this.state, list[i]); this.checkpoint(i + 1); }
    }
    this.keys = keys; this.actions = list;
  }
  checkpoint(n) { if (n % 100 === 0 && !this.cps.some(c => c.n === n)) this.cps.push({ n, st: structuredClone(this.state) }); }
}
const J = st => JSON.stringify(st);
let fails = 0, checks = 0;
const cmp = (name, ctrl, list) => { checks++; const t0 = performance.now(); const ref = J(E.replay(list.map(a => structuredClone(a)))); const tr = performance.now() - t0; const got = J(ctrl.state);
  if (ref !== got) { fails++; let i = 0; while (i < ref.length && ref[i] === got[i]) i++; console.log(`✗ ${name}: differs at char ${i}: ref …${ref.slice(Math.max(0, i - 80), i + 80)}… got …${got.slice(Math.max(0, i - 80), i + 80)}…`); }
  return tr; };
const timed = (ctrl, list) => { const t0 = performance.now(); ctrl.onActions(list); return performance.now() - t0; };

const decks = Array.from({ length: seats }, (_, k) => ALL[(seed * 3 + k * 5) % ALL.length]);
const r = playBotGame(decks, 9000 + seed, { planechase: pc });
const base = r.actions.map((a, i) => ({ ...a, key: 'k' + String(i).padStart(5, '0') }));
const N = base.length; console.log(`game: ${decks.join(' / ')}${pc ? ' + Planechase' : ''}, ${N} actions, turn ${r.st.turn.n}, over ${!!r.st.over}`);
const c = new Ctrl();
let t = timed(c, base); const tr = cmp('full load', c, base); console.log(`  full load ${t.toFixed(0)} ms (full E.replay ${tr.toFixed(0)} ms), checkpoints ${c.cps.length}`);
// undo one at a time ×5
let cur = base.slice(); const undoT = [];
for (let k = 0; k < 5; k++) { cur = cur.slice(0, -1); undoT.push(timed(c, cur)); cmp(`undo #${k + 1}`, c, cur); }
console.log(`  undo times ms: ${undoT.map(x => x.toFixed(0)).join(', ')}`);
// rewinds to many points, including exact checkpoint boundaries and earlier turns
const turnStarts = []; { const st = E.newState(); base.forEach((a, i) => { const n0 = st.turn.n; E.apply(st, structuredClone(a)); if (st.turn.n !== n0) turnStarts.push(i + 1); }); }
const points = [N - 7, N - 99, N - 100, N - 101, 401, 400, 399, 200, 101, 100, 99, 50, 2, 1, ...turnStarts.filter((_, i) => i % 7 === 3)].filter(x => x >= 1 && x < cur.length);
const rwT = [];
for (const p of points) { const l = base.slice(0, p); rwT.push(timed(c, l)); cmp(`rewind to ${p}`, c, l); }
console.log(`  rewind times ms (max): ${Math.max(...rwT).toFixed(0)}`);
// back to the full game (a "redo" arrives as new keys = a new branch with the same moves)
const R = Math.floor(N * 0.4); const re = base.slice(0, R); c.onActions(re); cmp('rewind 40%', c, re);
let br = re.slice(); for (let i = R; i < N; i++) { br = br.concat([{ ...base[i], key: 'b' + String(i).padStart(5, '0') }]); c.onActions(br); }
cmp('replayed branch to the end, one action at a time', c, br);
for (const p of [N - 1, N - 150, R + 3, R - 3]) { const l = br.slice(0, p); c.onActions(l); cmp(`branch rewind to ${p}`, c, l); }
// a genuinely different branch: rewind to 60%, let the computer play 250 new moves, undo/rewind inside it
const R2 = Math.floor(N * 0.6); let nb = base.slice(0, R2); c.onActions(nb); cmp('rewind 60%', c, nb);
const avoid = decks.map(() => new Set()); let made = 0;
for (let k = 0; k < 250 && !c.state.over; k++) {
  const st = c.state; const d = A.currentDecision(st); const order = d ? [d.who] : decks.map((_, i) => (st.turn.active + i) % decks.length);
  let mv = null, who = -1; for (const p of order) { const m = B.botMove(st, p, avoid[p]); if (m) { mv = m; who = p; break; } }
  if (!mv) break; const a = { ...mv.a, p: who, after: st.seq, seed: (k * 2654435761 + 17) >>> 0, key: 'n' + String(k).padStart(5, '0') };
  if (mv.a.iid) avoid[who].add(mv.a.iid); if (k % 25 === 0) avoid.forEach(s => s.clear());
  nb = nb.concat([a]); c.onActions(nb); made++;
}
cmp(`new branch (+${made} computer moves)`, c, nb);
for (const p of [nb.length - 1, nb.length - 120, R2 + 5, R2 - 40, 150]) { const l = nb.slice(0, p); c.onActions(l); cmp(`new-branch rewind to ${p}`, c, l); }
console.log(`${checks - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
