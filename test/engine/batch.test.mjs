import { cards as CARDS, E, A, put, toHand, resolveAll, check, report } from './harness.mjs';
const { DB } = CARDS;
function game() { const st = E.newState(); const actions = []; let n = 0; const act = a => { a.seed = a.seed ?? ((++n) * 7919 + 13); actions.push(a); E.apply(st, a); return st; };
  act({ t: 'setup', p: 0, seats: ['The Ruinous Powers', 'Tyranid Swarm', 'Limit Break'].map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat'][i], deck: d, commander: DB.decks[d].commander })), seed: 42, first: 0, auto: true, quick: true });
  [0, 1, 2].forEach(i => act({ t: 'keep', p: i, bottom: [] })); const g = { st, act, actions }; resolveAll(g); act({ t: 'toStep', p: 0, step: 'main1' }); resolveAll(g); return g; }
{ const g = game(); const c = toHand(g, 0, 'Decree of Pain'); const h = g.st.z[0].hand.length; const s0 = g.st.seq;
  g.act({ t: 'batch', acts: [{ t: 'move', iids: [c], to: 'graveyard', verb: 'cycles' }, { t: 'draw', target: 0, n: 1 }] }); resolveAll(g, [{ v: false }]);
  check('batch: cycling moves and draws in one action', g.st.z[0].graveyard.includes(c) && g.st.z[0].hand.length === h, g.st.z[0].hand.length - h);
  check('batch counts as one action number', g.st.log.filter(l => l.s === s0 + 1).length >= 2 && g.actions.length === s0 + 1 + (g.st.seq - s0 - 1), [s0, g.st.seq]);
  const re = E.replay(g.actions); check('batch replays the same', JSON.stringify(re.z) === JSON.stringify(g.st.z) && re.seq === g.st.seq);
  const ids = g.st.stack.map(x => x.id); check('no duplicate stack ids', new Set(ids).size === ids.length, ids); }
{ const g = game(); const before = JSON.stringify(g.st.z); const n = g.actions.length; const c = toHand(g, 0, 'Decree of Pain');
  const back = E.replay(g.actions.slice(0, n)); g.act({ t: 'batch', acts: [{ t: 'move', iids: [c], to: 'graveyard', verb: 'cycles' }, { t: 'draw', target: 0, n: 1 }] });
  const undone = E.replay(g.actions.slice(0, -1)); check('one undo removes the whole batch', JSON.stringify(undone.z[0].graveyard) === JSON.stringify(back.z[0].graveyard)); }
process.exit(report() ? 1 : 0);
