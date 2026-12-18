// Generate a long 4-player Planechase game played by bot.js (seat 0 marked human afterwards) → /home/claude/review3/work/long4.json
import fs from 'fs';
process.env.PC = '1'; process.env.MAXTURNS = '70';
const { playBotGame } = await import('../engine/botsim.mjs');
let best = null;
for (let s = 1; s < 40; s++) { const r = playBotGame(['Tyranid Swarm', 'Necron Dynasties', 'Forces of the Imperium', 'Scions & Spellcraft'], 5000 + s, { planechase: true }); if (!best || r.actions.length > best.actions.length) best = r; if (best.actions.length > 2000) break; }
const acts = best.actions.slice(0, best.st.over ? best.actions.length - 1 : best.actions.length); // stop just before the end
acts[0].seats[0].bot = undefined; delete acts[0].seats[0].bot; acts[0].seats[0].uid = 'local';
for (const a of acts) delete a.after;
fs.writeFileSync('/home/claude/review3/work/long4.json', JSON.stringify(acts));
console.log('actions', acts.length, 'turns', best.st.turn.n, 'log', best.st.log.length, 'bf', best.st.bf.length, 'over', best.st.over);
