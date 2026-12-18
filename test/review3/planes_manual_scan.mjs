// For every plane: which "by hand" reminders appear with automation off, and which triggered abilities get none.
import { E, A, cards as CARDS, pcGame, setPlane } from './common.mjs';
const { def } = CARDS;
const g = pcGame(['Counter Blitz', 'Tyranid Swarm', 'Limit Break'], false);
const planes = Object.values(g.st.cards).filter(c => /^plan/.test(c.zone)).map(c => c.name);
const WANT = { to: /planeswalk (?:here|to)/i, away: /planeswalk away/i, upkeep: /upkeep/i, endStep: /end step/i, main1: /main phase/i, roll: /roll the planar die/i, anyCast: /casts? a spell/i, creatureEnters: /creature enters/i, landEnters: /land enters/i, creatureLeaves: /leaves the battlefield/i, combatHit: /combat damage/i };
const manualKeys = ['to', 'away', 'upkeep', 'main1', 'endStep', 'roll'];
for (const name of planes) {
  setPlane(g, name); const c = E.getCard(g.st, g.st.planes.cur); const lines = (def(c).text || '').split('\n').filter(l => !/chaos ensues/i.test(l));
  const got = []; for (const k of manualKeys) { const n0 = g.st.stack.length; E.planeTrig(g.st, k, k, 0); if (g.st.stack.length > n0) { got.push(`${k}: "${(g.st.stack.at(-1).text || '').slice(0, 70)}"`); g.st.stack.length = n0; } }
  const missing = Object.entries(WANT).filter(([k, re]) => !manualKeys.includes(k) && lines.some(l => re.test(l))).map(([k]) => k);
  console.log(`## ${name}\n   text: ${lines.join(' / ').slice(0, 220)}\n   reminders: ${got.join(' | ') || '-'}${missing.length ? `\n   NO reminder by hand for: ${missing.join(', ')}` : ''}`);
}
