// Review repro: Canoptek Wraith ("Wraith Form — This creature can't be blocked.") can be blocked and shows no icon.
import { E, A, cards as CARDS, game, put, check, report, AN, BOB } from './common.mjs';
const { kwIcons } = await import('/home/claude/bt-work/app/src/ui_kw.js');
const g = game(['Necron Dynasties', 'Forces of the Imperium', 'Limit Break']);
const w = put(g, AN, 'Canoptek Wraith'); const b = put(g, BOB, 'Space Marine Scout');
const prob = A.blockProblem(g.st, g.st.cards[b], g.st.cards[w]);
check("canoptek wraith: blocking it is refused (can't be blocked)", !!prob, prob);
check("canoptek wraith: shows the can't-be-blocked icon", kwIcons(g.st, g.st.cards[w]).some(i => i.k === 'unblockable'), kwIcons(g.st, g.st.cards[w]));
process.exit(report() ? 1 : 0);
