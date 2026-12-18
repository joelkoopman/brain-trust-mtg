// Version 1 games must replay identically on the new engine (automation off).
import fs from 'fs';
const db = JSON.parse(fs.readFileSync('../../carddb.json', 'utf8'));
const OLD = await import('/tmp/mainsrc/engine.js'); const oldCards = await import('/tmp/mainsrc/cards.js'); oldCards.setDB(structuredClone(db));
const NEW = await import('../../app/src/engine.js'); const newCards = await import('../../app/src/cards.js'); newCards.setDB(structuredClone(db));
const decksAll = ['Counter Blitz', 'Limit Break', 'Revival Trance', 'Scions & Spellcraft'];
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, arr) => arr[Math.floor(R() * arr.length)];
let bad = 0;
const N = +(process.argv[2] || 20);
for (let gi = +(process.argv[3] || 0); gi < N; gi++) {
  const R = rnd(5000 + gi); const E = OLD; const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = (++n) * 7919 + gi; actions.push(a); E.apply(st, a); };
  const decks = [0, 1, 2].map(() => pick(R, decksAll));
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: 'P' + i, deck: d, commander: db.decks[d].commander })), seed: 77 + gi, first: gi % 3 });
  for (const i of [0, 1, 2]) act({ t: 'keep', p: i, bottom: [] });
  const settle = () => { for (let k = 0; k < 60 && st.stack.length; k++) for (const i of E.alive(st)) act({ t: 'pass', p: i }); };
  const isT = (c, t) => (oldCards.def(c).type || '').includes(t);
  for (let turn = 0; turn < 18 && !st.over; turn++) {
    const p = st.turn.active;
    for (let k = 0; k < 6 && st.turn.step !== 'main1'; k++) { settle(); if (st.turn.step !== 'main1') act({ t: 'next', p }); }
    settle();
    const land = st.z[p].hand.find(i => isT(st.cards[i], 'Land')); if (land) { act({ t: 'playLand', p, iid: land }); settle(); }
    for (let k = 0; k < 3; k++) { const h = st.z[p].hand.filter(i => !isT(st.cards[i], 'Land')); if (!h.length) break; act({ t: 'cast', p, iid: pick(R, h), x: R() < 0.3 ? 2 : undefined }); settle(); }
    // manual actions that the new engine treats differently when automation is on
    const mine = st.bf.filter(i => st.cards[i].ctrl === p); const all = st.bf.slice();
    const crs = all.filter(i => E.isCreature(st, st.cards[i]));
    if (crs.length) { act({ t: 'counter', p, iid: pick(R, crs), kind: pick(R, ['+1/+1', '+1/+1', 'shield', 'stun']), delta: 1 + Math.floor(R() * 2) }); settle(); }
    if (all.length && R() < 0.5) { act({ t: 'proliferate', p, iids: all.filter(() => R() < 0.5), players: [] }); settle(); }
    if (crs.length > 1 && R() < 0.4) { const f = pick(R, crs); const tt = pick(R, crs); act({ t: 'moveCounter', p, from: f, to: tt, kind: '+1/+1' }); settle(); }
    if (crs.length && R() < 0.3) { const c = pick(R, crs); act({ t: 'preventToCounters', p, iid: c }); act({ t: 'damage', p, iid: c, n: 2 }); settle(); }
    if (mine.length && R() < 0.4) { act({ t: 'move', p, iids: [pick(R, mine)], to: 'graveyard', verb: 'sacrifices' }); settle(); }
    const cmd = st.bf.find(i => st.cards[i].isCmd); if (cmd && R() < 0.3) { act({ t: 'move', p, iids: [cmd], to: 'graveyard' }); settle(); }
    if (R() < 0.3) { act({ t: 'token', p, tokenId: Object.keys(db.tokens)[Math.floor(R() * Object.keys(db.tokens).length)] }); settle(); }
    for (let k = 0; k < 8 && st.turn.step !== 'attackers'; k++) { settle(); if (st.turn.step !== 'attackers') act({ t: 'next', p }); }
    settle();
    if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) { const opps = E.alive(st).filter(i => i !== p); const attacks = {}; for (const i of st.bf) { const c = st.cards[i]; if (c.ctrl === p && E.isCreature(st, c) && !c.tapped && !c.sick && R() < 0.6 && opps.length) attacks[i] = pick(R, opps); } act({ t: 'declareAttackers', p, attacks }); settle(); }
    for (let k = 0; k < 30 && st.turn.active === p && !st.over; k++) { settle(); if (st.turn.step === 'blockers') for (const d of E.defenders(st)) if (!st.combat.blocksDone[d]) act({ t: 'declareBlockers', p: d, blocks: {} }); act({ t: 'next', p }); }
  }
  const re = NEW.replay(actions);
  const pick2 = s => JSON.stringify({ cards: Object.fromEntries(Object.entries(s.cards).map(([k, c]) => { const { zc, enteredTurn, monstrous, copyExcept, xPaid, ctrTurn, preventToCounters, ...rest } = c; if (rest.copyOf == null) delete rest.copyOf; rest.counters = Object.fromEntries(Object.entries(rest.counters || {}).filter(([, v]) => v).sort()); return [k, rest]; })), z: s.z, bf: s.bf, stack: s.stack.map(({ ev, data, lki, ...r }) => r), players: s.players, turn: s.turn, over: s.over });
  if (process.env.SHOW) { const id = process.env.SHOW; const o = st.cards[id], nw = re.cards[id]; console.log("OLD", JSON.stringify(o).slice(0, 400)); console.log("NEW", JSON.stringify(nw).slice(0, 400)); console.log(actions.filter(x => JSON.stringify(x).includes('"' + id + '"')).map(x => JSON.stringify(x).slice(0, 160)).join("\n")); }
  const a = pick2(st), b = pick2(re);
  if (a !== b) { bad++; let i = 0; while (i < a.length && a[i] === b[i]) i++; console.log(`game ${gi}: DIFF at ${i}: old …${a.slice(Math.max(0, i - 120), i + 80)}\n   new …${b.slice(Math.max(0, i - 120), i + 80)}`); }
  else console.log(`game ${gi}: ${decks.join(' / ')} · ${actions.length} actions · identical`);
}
console.log(bad ? `${bad} games differ` : 'all identical'); process.exit(bad ? 1 : 0);
