// Computer-played games: random legal-ish moves with automation on; catches crashes, script errors and replay drift.
import { E, A, game, resolveAll, defaultAnswer } from './harness.mjs';
import { def, isType } from '../../app/src/cards.js';
const decksAll = process.env.DECKS === 'all' ? ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft', 'Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'] : process.env.DECKS === '40k' ? ['Forces of the Imperium', 'Necron Dynasties', 'The Ruinous Powers', 'Tyranid Swarm'] : ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft'];
let problems = 0, totalActions = 0, scripted = 0, autoLogs = 0, trigRes = 0, decisions = 0;
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
for (let gi = +(process.argv[3] || 0); gi < +(process.argv[2] || 12); gi++) {
  const R = rnd(1000 + gi);
  const decks = [0, 1, 2].map(k => k === 0 ? decksAll[gi % decksAll.length] : decksAll[Math.floor(R() * decksAll.length)]);
  const g = game(decks, true, process.env.QUICK === '1');
  const st = g.st;
  const answerRandom = (d) => { const v = defaultAnswer(g, d); const s = d.spec;
    if (d.kind === 'resolve' && s.type === 'yesno') return R() < 0.7;
    if (d.kind === 'announce' && s.type === 'targets') { const tg = []; s.groups.forEach((gr, i) => { let o = gr.options.filter(x => gr.distinct == null || !(tg[gr.distinct] || []).some(y => y.id === x.id)); o = o.slice().sort(() => R() - 0.5); tg.push(o.slice(0, Math.min(gr.max, Math.max(gr.min, 1))).map(x => ({ kind: x.kind, id: x.id }))); }); return { tg }; }
    if (d.kind === 'announce' && s.type === 'mode') { const k = Math.max(s.min, Math.min(s.max, 1 + Math.floor(R() * s.max))); return { mode: s.options.map(o => o.v).sort(() => R() - 0.5).slice(0, k).sort() }; }
    return v; };
  try {
    for (let turn = 0; turn < 24 && !st.over; turn++) {
      if (g.actions.length > 20000) throw new Error('runaway: ' + st.log.slice(-12).map(l => l.msg).join(' || '));
      const p = st.turn.active;
      const settle = () => { for (let k = 0; k < 50; k++) { if (g.actions.length > 20000) throw new Error('runaway: ' + st.log.slice(-12).map(l => l.msg).join(' || ')); const d = A.currentDecision(st); if (!d && !st.stack.length) return; resolveAll(g, [answerRandom, answerRandom, answerRandom, answerRandom, answerRandom, answerRandom]); } };
      // main 1: land + up to 3 spells (mana ignored)
      for (let k = 0; k < 6 && st.turn.step !== 'main1'; k++) { settle(); if (st.turn.step !== 'main1') g.act({ t: 'next', p }); }
      settle();
      const land = st.z[p].hand.find(i => isType(def(st.cards[i]), 'Land')); if (land) { g.act({ t: 'playLand', p, iid: land }); settle(); }
      for (let k = 0; k < 3; k++) { const h = st.z[p].hand.filter(i => !isType(def(st.cards[i]), 'Land')); if (!h.length) break; const iid = h[Math.floor(R() * h.length)]; const d = def(st.cards[iid]); g.act({ t: 'cast', p, iid, x: /\{X\}/.test(d.cost || '') ? 1 + Math.floor(R() * 3) : undefined }); if (st.stack.some(s => s.sc)) scripted++; settle(); }
      // activate a random scripted ability sometimes
      const acts = st.bf.filter(i => st.cards[i].ctrl === p && A.cardIsScripted(def(st.cards[i]).name));
      if (acts.length && R() < 0.5) { const iid = acts[Math.floor(R() * acts.length)]; const c = st.cards[iid]; const { activatedAbilities } = await import('../../app/src/cards.js'); const abs = activatedAbilities(def(c)).filter(a => !a.mana && !a.keyword); if (abs.length) { const ab = abs[Math.floor(R() * abs.length)]; g.act({ t: 'activate', p, iid, text: ab.text, tap: /\{T\}/.test(ab.cost), sacrifice: /Sacrifice this/.test(ab.cost), removeCounter: (ab.cost.match(/Remove (?:a|an|one) ([+\-\w\/]+) counter from (?:this|it)/) || [])[1] }); settle(); } }
      // equip something sometimes
      { const eqs = st.bf.filter(i => st.cards[i].ctrl === p && /Equipment/.test(def(st.cards[i]).type || '')); const crs = st.bf.filter(i => st.cards[i].ctrl === p && E.isCreature(st, st.cards[i])); if (eqs.length && crs.length && R() < 0.6) { const { activatedAbilities } = await import('../../app/src/cards.js'); const eq = eqs[Math.floor(R() * eqs.length)]; const ab = activatedAbilities(def(st.cards[eq])).find(a => a.keyword === 'Equip'); if (ab) { g.act({ t: 'activate', p, iid: eq, text: ab.text, tap: false, equip: true, target: crs[Math.floor(R() * crs.length)] }); settle(); } } }
      // combat
      for (let k = 0; k < 8 && st.turn.step !== 'attackers' && !st.over; k++) { settle(); if (st.turn.step !== 'attackers') g.act({ t: 'next', p }); }
      settle();
      if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) {
        const opps = E.alive(st).filter(i => i !== p); const attacks = {};
        for (const i of st.bf) { const c = st.cards[i]; if (c.ctrl === p && E.isCreature(st, c) && !c.tapped && (!c.sick || E.kwOf(st, c).has('haste')) && R() < 0.6 && opps.length) attacks[i] = opps[Math.floor(R() * opps.length)]; }
        g.act({ t: 'declareAttackers', p, attacks }); settle();
      }
      const randomBlocks = d => { const blocks = {}; const atks = Object.keys(st.combat.attackers).filter(i => +st.combat.attackers[i] === d && st.cards[i]?.zone === 'battlefield'); if (!atks.length) return blocks; for (const b of st.bf) { const c = st.cards[b]; if (c.ctrl !== d || !E.isCreature(st, c) || c.tapped || R() > 0.45) continue; const at = atks[Math.floor(R() * atks.length)]; if (!A.blockProblem(st, c, st.cards[at])) blocks[b] = at; } return blocks; };
      for (let k = 0; k < 30 && st.turn.active === p && !st.over; k++) { settle(); if (st.turn.step === 'blockers') for (const d of E.defenders(st)) if (!st.combat.blocksDone[d]) { g.act({ t: 'declareBlockers', p: d, blocks: randomBlocks(d) }); settle(); } g.act({ t: 'next', p }); }
    }
  } catch (e) { problems++; console.log(`game ${gi}: EXCEPTION ${e.stack.split('\n').slice(0, 4).join(' | ')}`); }
  autoLogs += st.log.filter(l => l.auto).length; trigRes += st.log.filter(l => /: trigger resolves|: ability resolves/.test(l.msg)).length; decisions += g.actions.filter(a => a.t === 'choose' || a.t === 'announce').length;
  const errs = st.log.filter(l => /⚠/.test(l.msg)).map(l => l.msg);
  if (errs.length) { problems += errs.length; console.log(`game ${gi} (${decks.join(', ')}): ${errs.length} script problems:\n  ` + [...new Set(errs)].slice(0, 6).join('\n  ')); }
  const re = E.replay(g.actions);
  const same = JSON.stringify(re.cards) === JSON.stringify(st.cards) && JSON.stringify(re.z) === JSON.stringify(st.z) && JSON.stringify(re.stack) === JSON.stringify(st.stack);
  if (!same) { problems++; console.log(`game ${gi}: replay differs`); }
  totalActions += g.actions.length;
  console.log(`game ${gi}: ${decks.join(' / ')} · turns ${st.turn.n} · actions ${g.actions.length} · ${st.over ? 'over: ' + st.how : 'running'} · replay ${same ? 'ok' : 'DIFF'}`);
}
console.log(`soak: ${problems} problems, ${totalActions} actions, ${scripted} scripted casts, ${trigRes} scripted triggers/abilities resolved, ${decisions} choices made, ${autoLogs} automatic log lines`);
process.exit(problems ? 1 : 0);
