import { E, A, game, find, put, toHand, toGy, cast, activate, resolveAll, check, report, names, ctr, errors } from './harness.mjs';
const g = game(); put(g, 0, 'Sphere Grid'); put(g, 0, 'Bred for the Hunt'); const gs = put(g, 0, 'Gyre Sage', { '+1/+1': 1 });
g.act({ t: 'toStep', p: 0, step: 'attackers' }); resolveAll(g);
g.act({ t: 'declareAttackers', p: 0, attacks: { [gs]: 1 } }); resolveAll(g);
g.act({ t: 'next', p: 0 }); resolveAll(g);
for (const d of E.defenders(g.st)) g.act({ t: 'declareBlockers', p: d, blocks: {} });
g.act({ t: 'next', p: 0 });
console.log('step', g.st.turn.step, 'stack', g.st.stack.map(s => [s.src, s.ev, !!s.sc, s.data]));
console.log(g.st.log.slice(-6).map(l => l.msg));
