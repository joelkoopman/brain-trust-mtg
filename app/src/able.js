// What a player can do right now: which cards can be cast, which abilities can be used and how they'd be paid.
// Shared by the table (green glow, ⚡), the tips and the computer players.
import * as E from './engine.js';
import * as A from './auto.js';
import { def, isType, shortName, activatedAbilities, parseCost } from './cards.js';

const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const CARD_KEYWORDS = ['Ninjutsu', 'Unearth', 'Flashback', 'Foretell']; // used from the hand or graveyard, not by a permanent
export const isCycling = k => /cycling$/i.test(k || '');
export const manaPartOf = cost => ((cost || '').match(/\{[^T}][^}]*\}/g) || []).filter(x => x !== '{T}' && x !== '{Q}').join('');
export const myMain = (st, p) => st.phase === 'play' && !st.over && st.turn.active === p && ['main1', 'main2'].includes(st.turn.step) && !st.stack.length;

// The action that activates this ability, without its mana payment. exileSelf: the card is exiled as part of the cost.
export function activationBase(c, ab) {
  const d = def(c); const cost = ab.cost || '';
  const selfNames = [d.name, shortName(d.name), ...(ab.via ? [ab.via, shortName(ab.via)] : [])].map(escRe).join('|');
  return {
    act: { t: 'activate', iid: c.iid, text: ab.text, tap: /\{T\}/.test(cost), sacrifice: new RegExp('Sacrifice (this|' + selfNames + ')').test(cost), removeCounter: (cost.match(/Remove (?:a|an|one) ([+\-\w\/]+) counter from (?:this|it|[A-Z])/) || [])[1], ...(ab.via ? { via: ab.via } : {}) },
    exileSelf: /Exile (this|it)/.test(cost), life: +((cost.match(/Pay (\d+) life/) || [])[1] || 0),
  };
}
// Pay an ability's mana without tapping or sacrificing the card itself for it when the ability already uses it up.
export function payAbility(st, p, c, ab, x = 0) {
  const mana = manaPartOf(ab.cost); if (!mana) return { sources: [], pool: {} };
  const self = c.zone === 'battlefield' && !c.tapped && /\{T\}|Sacrifice (?:this|it)|Exile (?:this|it)/.test((ab.cost || '').replace(shortName(def(c).name), 'this'));
  if (self) c.tapped = true;
  try { return E.autoPay(st, p, parseCost(mana), x); } catch { return null; } finally { if (self) c.tapped = false; }
}
// "Activate only if …" lines that the site can check
function conditionMet(st, p, ab) {
  const t = ab.text || '';
  if (/control a creature with power 4 or greater/.test(t)) return st.bf.some(i => { const c = E.getCard(st, i); return c.ctrl === p && E.isCreature(st, c) && E.pt(st, c)[0] >= 4; });
  if (/three or more lands with the same name/.test(t)) { const n = {}; for (const i of st.bf) { const c = E.getCard(st, i); if (c.ctrl === p && E.isLand(c)) n[def(c).name] = (n[def(c).name] || 0) + 1; } return Object.values(n).some(v => v >= 3); }
  if (/only if you control no creatures/.test(t)) return !st.bf.some(i => { const c = E.getCard(st, i); return c.ctrl === p && E.isCreature(st, c); });
  return true;
}
// Abilities of a permanent (or a graveyard card that returns itself) that can be used now: [{ab, pay}]
export function usableAbilities(st, p, c, { crew = false } = {}) {
  if (st.phase !== 'play' || st.over || !c) return [];
  const inGy = c.zone === 'graveyard'; if (c.zone !== 'battlefield' && !inGy) return [];
  const d = def(c); const out = [];
  if (c.zone === 'battlefield' && E.lostAbilities(st, c)) return out;
  for (const ab of [...activatedAbilities(d), ...(inGy ? [] : E.borrowedAbilities(st, c))]) {
    if (ab.mana || CARD_KEYWORDS.includes(ab.keyword) || isCycling(ab.keyword) || (ab.keyword === 'Crew' && !crew)) continue;
    if (inGy !== /^Return this card from your graveyard/.test(ab.effect || '')) continue;
    const cost = ab.cost || '';
    if (/\{T\}/.test(cost) && (c.tapped || (E.isCreature(st, c) && c.sick && !E.kwOf(st, c).has('haste')))) continue;
    if ((ab.keyword === 'Equip' || /Activate only as a sorcery/.test(ab.text)) && !myMain(st, p)) continue;
    if (/only during your turn/.test(ab.text || '') && st.turn.active !== p) continue;
    if (ab.keyword === 'Equip' && (c.attachedTo || !st.bf.some(i => { const x = E.getCard(st, i); return x.ctrl === p && E.isCreature(st, x); }))) continue;
    const rc = (cost.match(/Remove (?:a|an|one) ([+\-\w\/]+) counter from (?:this|it|[A-Z])/) || [])[1]; if (rc && !(c.counters?.[rc] > 0)) continue;
    if (!conditionMet(st, p, ab)) continue;
    const pay = payAbility(st, p, c, ab); if (!pay) continue;
    if (!ab.keyword && A.targetProblem(st, p, c, { actText: ab.text, via: ab.via })) continue;
    out.push({ ab, pay });
  }
  return out;
}
export function canActivate(st, p, c) { return usableAbilities(st, p, c).length > 0; }

// Conqueror's Flail on a creature: its controller's opponents can't cast spells during that player's turn.
export function castLocked(st, p) { const a = st.turn.active; return st.auto && a !== p && st.bf.some(i => { const e = E.getCard(st, i); return e && e.ctrl === a && e.attachedTo && def(e).name === "Conqueror's Flail"; }); }
// Can this creature attack that player at all? (vow counters, Assault Suit)
export function mayAttack(st, c, o) { return !(c.counters?.vow && c.vowFrom === o) && !st.bf.some(x => { const e = E.getCard(st, x); return e && e.attachedTo === c.iid && def(e).name === 'Assault Suit' && e.ctrl === o; }); }
export function canPlayNow(st, p, c) {
  if (!c || st.phase !== 'play' || st.over || st.players[p]?.lost || castLocked(st, p)) return false;
  const d = def(c); const main = myMain(st, p);
  if (isType(d, 'Land')) return c.zone === 'hand' && main && st.players[p].landDrops < E.landLimit(st, p);
  const instantish = /Instant/.test(d.type || '') || (d.kw || []).includes('Flash') || (E.planeName(st) === 'Akoum' && /Enchantment/.test(d.type || ''));
  if ((!instantish && !main) || !A.costPayable(st, p, c)) return false;
  try { return !!E.autoPay(st, p, E.spellCost(st, p, c), 0); } catch { return false; }
}
// worth suggesting right now: payable, and it has something to target
export function castWorks(st, p, c) { return canPlayNow(st, p, c) && !A.targetProblem(st, p, c, {}) && !(st.auto && A.probeModes(st, p, c)?.length === 0); }
// how much mana a player could still make
export function untappedMana(st, p) {
  try { const best = {}; for (const s of E.manaSources(st, p)) best[s.iid] = Math.max(best[s.iid] || 0, s.amount - (s.payGeneric || 0) + (s.ovg ? 2 : 0)); // a permanent only taps once, whichever of its abilities is used
    return Object.values(best).reduce((t, v) => t + v, 0) + Object.values(st.players[p].pool || {}).reduce((t, v) => t + v, 0); } catch { return 0; }
}
