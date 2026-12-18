// Review: long random-play games run to completion (or 70 turns), 3 players, all 8 decks, quick mode on.
// Detects: exceptions, script errors (⚠ in log), stuck states (stack/decision left that resolveAll can't clear),
// replay drift, and measures per-action apply time and full-replay time late in the game.
import { E, A, game, resolveAll, defaultAnswer } from '/home/claude/bt-work/test/engine/harness.mjs';
import { def, isType, activatedAbilities } from '/home/claude/bt-work/app/src/cards.js';
const decksAll = ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft', 'Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'];
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const N = +(process.argv[2] || 10), START = +(process.argv[3] || 0), MAXT = +(process.argv[4] || 70);
let problems = 0; const summary = [];
for (let gi = START; gi < START + N; gi++) {
  const R = rnd(777 + gi);
  const decks = [0, 1, 2].map(() => decksAll[Math.floor(R() * decksAll.length)]);
  const g = game(decks, true, true); const st = g.st;
  const timed = []; const origAct = g.act; g.act = a => { const t0 = performance.now(); const r = origAct(a); timed.push(performance.now() - t0); return r; };
  const ans = d => { const v = defaultAnswer(g, d); const s = d.spec;
    if (d.kind === 'resolve' && s.type === 'yesno') return R() < 0.6;
    if (d.kind === 'announce' && s.type === 'targets') { const tg = []; s.groups.forEach(gr => { let o = gr.options.filter(x => gr.distinct == null || !(tg[gr.distinct] || []).some(y => y.id === x.id)); o = o.slice().sort(() => R() - 0.5); tg.push(o.slice(0, Math.min(gr.max, Math.max(gr.min, 1))).map(x => ({ kind: x.kind, id: x.id }))); }); return { tg }; }
    if (d.kind === 'announce' && s.type === 'mode') { const k = Math.max(s.min, Math.min(s.max, 1 + Math.floor(R() * s.max))); return { mode: s.options.map(o => o.v).sort(() => R() - 0.5).slice(0, k).sort() }; }
    return v; };
  let stuck = null;
  const settle = () => { for (let k = 0; k < 80; k++) { const d = A.currentDecision(st); if (!d && !st.stack.length) return; if (g.actions.length > 40000) throw new Error('runaway'); resolveAll(g, Array(8).fill(ans)); } const d = A.currentDecision(st); if (d || st.stack.length) stuck = { turn: st.turn.n, step: st.turn.step, decision: d && { who: d.who, lost: st.players[d.who]?.lost, prompt: d.spec.prompt || d.title }, stack: st.stack.map(s => s.src) }; };
  try {
    for (let turn = 0; turn < MAXT * 3 && !st.over && !stuck; turn++) {
      const p = st.turn.active;
      for (let k = 0; k < 6 && st.turn.step !== 'main1'; k++) { settle(); if (st.turn.step !== 'main1') g.act({ t: 'next', p }); }
      settle();
      const land = st.z[p].hand.find(i => isType(def(st.cards[i]), 'Land')); if (land) { g.act({ t: 'playLand', p, iid: land }); settle(); }
      for (let k = 0; k < 2; k++) { const h = st.z[p].hand.filter(i => !isType(def(st.cards[i]), 'Land')); if (!h.length) break; const iid = h[Math.floor(R() * h.length)]; const d = def(st.cards[iid]); g.act({ t: 'cast', p, iid, x: /\{X\}/.test(d.cost || '') ? 1 + Math.floor(R() * 4) : undefined }); settle(); }
      if (R() < 0.25 && st.z[p].command.length) { g.act({ t: 'cast', p, iid: st.z[p].command[0] }); settle(); }
      const acts = st.bf.filter(i => st.cards[i].ctrl === p && A.cardIsScripted(def(st.cards[i]).name));
      if (acts.length && R() < 0.5) { const iid = acts[Math.floor(R() * acts.length)]; const c = st.cards[iid]; const abs = activatedAbilities(def(c)).filter(a => !a.mana && !a.keyword); if (abs.length) { const ab = abs[Math.floor(R() * abs.length)]; g.act({ t: 'activate', p, iid, text: ab.text, tap: /\{T\}/.test(ab.cost), sacrifice: /Sacrifice this/.test(ab.cost), removeCounter: (ab.cost.match(/Remove (?:a|an|one) ([+\-\w\/]+) counter from (?:this|it)/) || [])[1] }); settle(); } }
      for (let k = 0; k < 8 && st.turn.step !== 'attackers' && !st.over; k++) { settle(); if (st.turn.step !== 'attackers') g.act({ t: 'next', p }); }
      settle();
      if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) { const opps = E.alive(st).filter(i => i !== p); const attacks = {}; for (const i of st.bf) { const c = st.cards[i]; if (c.ctrl === p && E.isCreature(st, c) && !c.tapped && (!c.sick || E.kwOf(st, c).has('haste')) && R() < 0.7 && opps.length) attacks[i] = opps[Math.floor(R() * opps.length)]; } g.act({ t: 'declareAttackers', p, attacks }); settle(); }
      const randomBlocks = d => { const blocks = {}; const atks = Object.keys(st.combat.attackers).filter(i => +st.combat.attackers[i] === d && st.cards[i]?.zone === 'battlefield'); if (!atks.length) return blocks; for (const b of st.bf) { const c = st.cards[b]; if (c.ctrl !== d || !E.isCreature(st, c) || c.tapped || R() > 0.4) continue; const at = atks[Math.floor(R() * atks.length)]; if (!A.blockProblem(st, c, st.cards[at])) blocks[b] = at; } return blocks; };
      for (let k = 0; k < 40 && st.turn.active === p && !st.over && !stuck; k++) { settle(); if (st.turn.step === 'blockers') for (const d of E.defenders(st)) if (!st.combat.blocksDone[d]) { g.act({ t: 'declareBlockers', p: d, blocks: randomBlocks(d) }); settle(); } if (st.turn.step === 'cleanup' && st.z[p].hand.length > 7) {} g.act({ t: 'next', p }); }
      if (st.turn.active === p && !st.over && !stuck) { stuck = { turn: st.turn.n, step: st.turn.step, note: 'turn did not pass after 40 nexts', stack: st.stack.map(s => s.src), dec: A.currentDecision(st)?.spec?.prompt }; }
    }
  } catch (e) { problems++; console.log(`game ${gi}: EXCEPTION ${e.stack.split('\n').slice(0, 4).join(' | ')}`); }
  const errs = [...new Set(st.log.filter(l => /⚠/.test(l.msg)).map(l => l.msg))];
  if (errs.length) { problems += errs.length; console.log(`game ${gi} script problems:\n  ` + errs.slice(0, 8).join('\n  ')); }
  if (stuck) { problems++; console.log(`game ${gi}: STUCK ${JSON.stringify(stuck)}`); }
  const t0 = performance.now(); const re = E.replay(g.actions); const replayMs = performance.now() - t0;
  const same = JSON.stringify(re.cards) === JSON.stringify(st.cards) && JSON.stringify(re.z) === JSON.stringify(st.z) && JSON.stringify(re.players) === JSON.stringify(st.players);
  if (!same) { problems++; console.log(`game ${gi}: replay DIFF`); }
  const last = timed.slice(-200); const avgLast = last.reduce((a, b) => a + b, 0) / Math.max(1, last.length); const maxAct = Math.max(...timed);
  const line = `game ${gi}: ${decks.join(' / ')} · turns ${st.turn.n} · actions ${g.actions.length} · log ${st.log.length} · ${st.over ? 'over: ' + st.how + ' (' + (st.winner != null ? st.players[st.winner].deck : '-') + ')' : 'not over'} · replay ${replayMs.toFixed(0)}ms ${same ? 'ok' : 'DIFF'} · avg apply (last 200) ${avgLast.toFixed(1)}ms · max apply ${maxAct.toFixed(0)}ms · state JSON ${(JSON.stringify(st).length / 1024).toFixed(0)}KB`;
  console.log(line); summary.push(line);
}
console.log(`long soak: ${problems} problems`);
