// The computer player. Given the game state and a computer seat, it picks that seat's next move (one action at a
// time), or null when the seat has nothing to do right now. It only reads state, so every client computes the same move.
import * as E from './engine.js';
import * as A from './auto.js';
import { def, isType, activatedAbilities, parseCost, shortName } from './cards.js';
import { activationBase, usableAbilities, untappedMana, castLocked, mayAttack } from './able.js';

export const isBot = (st, p) => !!st.players[p]?.bot;
export const botSeats = st => st.players.map((x, i) => (x.bot && !x.lost ? i : -1)).filter(i => i >= 0);
const C = (st, i) => st.cards[i];
const opps = (st, p) => E.alive(st).filter(i => i !== p);
const mine = (st, p, f = () => true) => st.bf.map(i => C(st, i)).filter(c => c && c.ctrl === p && f(c));
// ---------------------------------------------------------------- how a seat plays
// Every style plays with the same care (nothing is missed on purpose). They differ in how much risk they take.
//   home: hold creatures back once this share of its life could be hit next turn; keep: how much of that it leaves open
//   trade: when even trades are fine (1 = from the start, 4 = after about four rounds); swarm: extra attackers it wants before an all-in swing
//   blockTrade: blocks that lose a creature worth up to this many times the attacker's value; counterAt: the spell value worth countering
//   pair: a creature worth at least this much (and any commander) doesn't attack into two blockers that would beat it
//   removeAt: how good a creature must be before a removal spell is used on it in a main phase; reserve: keep mana for a held counterspell
const STYLES = {
  timid: { home: 0.35, keep: 0.25, trade: 10, swarm: 5, blockTrade: 0.8, pair: 0, counterAt: 4, removeAt: 14, reserve: 7, wipeAt: 3 },
  normal: { home: 0.6, keep: 0.5, trade: 4, swarm: 2, blockTrade: 1, pair: 10, counterAt: 5, removeAt: 11, reserve: 5, wipeAt: 8 },
  aggressive: { home: 1, keep: 0.9, trade: 1, swarm: 1, blockTrade: 1.2, pair: 15, counterAt: 6, removeAt: 8.5, reserve: 0, wipeAt: 14 },
};
const styleName = (st, p) => STYLES[st.players[p]?.style] ? st.players[p].style : 'normal';
const style = (st, p) => STYLES[styleName(st, p)];
const creatures = (st, p) => mine(st, p, c => E.isCreature(st, c));

// ---------------------------------------------------------------- how much things are worth
export function cardValue(st, c) {
  if (!c) return 0; const d = def(c);
  if (isType(d, 'Land')) return 1.5;
  let v = (d.cmc || 0) + (c.isCmd ? 6 : 0) - (c.token ? 1 : 0);
  if (c.zone === 'battlefield' && E.isCreature(st, c)) {
    const [pw, t] = E.pt(st, c); const k = E.kwOf(st, c);
    v += pw * 1.6 + t * 0.9;
    for (const x of ['flying', 'deathtouch', 'double strike', 'lifelink', 'trample', 'hexproof', 'indestructible', 'menace', 'first strike', 'unblockable']) if (k.has(x)) v += 1.5;
  }
  return Math.max(0.5, v);
}
const boardValue = (st, p) => mine(st, p).reduce((t, c) => t + cardValue(st, c), 0);
// how dangerous an opponent is: their board, plus a bit for being healthy
export function threat(st, o) { const pl = st.players[o]; return boardValue(st, o) + pl.life * 0.25 + (st.z[o].hand.length * 0.5); }

// ---------------------------------------------------------------- answering decisions
const HOSTILE = /destroy|exile|damage|deals?\b|fight|counter (?:target|which)|sacrifice|\btap\b|stun counter|infection|steal|loses? .*life|-\d+\/-\d+|−|-X|gets? -|return .* to (?:its|their) owner|owner's (?:hand|library)|shuffle|into (?:its|their) library|top of (?:its|their)|bottom of|bounce|mill|can't (?:block|attack)|loses all abilities|goad|gain control|weakness|phases? out|a nonland permanent, or a card in a graveyard/i;
const dmgIn = txt => { const m = /(\d+) damage/i.exec(txt || ''); return m ? +m[1] : 0; };
function hostile(prompt, title) { return HOSTILE.test(prompt || '') || (!prompt && HOSTILE.test(title || '')); }

function pickTargets(st, p, g, taken, title, optional, it) {
  const prompt = g.prompt || '';
  if (/phase out/i.test(prompt)) return g.options.filter(o => o.kind === 'card' && C(st, o.id)?.ctrl === p && !E.isLand(C(st, o.id))).slice(0, g.max).map(o => ({ kind: o.kind, id: o.id })); // saving its own things
  let opts = g.options.filter(o => !taken.some(t => t.id === o.id && t.kind === o.kind));
  const pw = /power greater than which|creatures with less power/.exec(prompt);
  if (pw) { const less = /less/.test(pw[0]); const gain = o => { const x = E.pt(st, C(st, o.id))[0]; return lossGain(st, p, c => E.isCreature(st, c) && (less ? E.pt(st, c)[0] < x : E.pt(st, c)[0] > x)); }; return opts.sort((a, b) => gain(b) - gain(a)).slice(0, 1).map(o => ({ kind: o.kind, id: o.id })); }
  const want = Math.max(g.min, Math.min(g.max, 1));
  const host = hostile(prompt, title);
  const owner = o => o.kind === 'player' ? +o.id : o.kind === 'spell' ? (st.stack.find(s => s.id === o.id)?.ctrl) : C(st, o.id)?.ctrl;
  let dmg = dmgIn(prompt); const src = it && C(st, it.iid);
  if (!dmg && src && /fight|equal to its power|damage equal/i.test(prompt + ' ' + (it.text || def(src).text || ''))) dmg = E.isCreature(st, src) ? E.pt(st, src)[0] : 0;
  const hits = /damage/i.test(prompt);
  const moveFrom = /counter/i.test(prompt) && /from which/i.test(prompt);
  const attacked = st.combat && st.turn.step === 'blockers' && st.turn.active !== p && !st.combat.blocksDone[p]; // removal used while being attacked goes on an attacker
  const score = o => {
    const own = owner(o) === p;
    if (moveFrom) { const c = C(st, o.id); if (!c || !own) return -999; const [, t] = E.pt(st, c); return t - 1 - (c.damage || 0) >= 1 ? 10 - cardValue(st, c) * 0.1 : -999; }
    if (o.kind === 'player') {
      const pl = st.players[+o.id]; if (!host) return own ? 50 : -100 - threat(st, +o.id); // a gift goes to an opponent only when it must
      if (own) return -100; if (dmg && pl.life <= dmg) return 300;
      return hits ? dmg * 0.8 + (40 - pl.life) * 0.15 : threat(st, +o.id) + (40 - pl.life) * 0.2; // damage kills a good creature first
    }
    if (o.kind === 'spell') { const k = st.stack.findIndex(s => s.id === o.id); const s = st.stack[k]; return host ? (own ? -100 : 20 + spellThreat(st, p, s) + k * 0.1) : (own ? 20 : -100); }
    const c = C(st, o.id); if (!c) return -999; const v = cardValue(st, c);
    if (host) {
      if (own) return -v - 50;
      if (c.zone === 'graveyard') return v; // graveyard targets: just the best card
      let s = v; if (dmg && E.isCreature(st, c)) { const [, t] = E.pt(st, c); s += (t - c.damage <= dmg) ? 20 : -15; }
      if (E.kwOf(st, c).has('indestructible') && /destroy/i.test(prompt)) s -= 60;
      if (attacked && +st.combat.attackers[c.iid] === p) s += 60 + dmgOf(st, c);
      return s;
    }
    if (c.zone === 'graveyard') return own ? v + 10 : v; // reanimation and the like: the best card, ours first
    return own ? v + 10 + (/\+1\/\+1|attacks/.test(prompt) && st.turn.active === p && canAttack(st, c) ? 3 : 0) : -100 - v; // never help an opponent's creature unless it must
  };
  opts = opts.slice().sort((a, b) => score(b) - score(a));
  const good = opts.filter(o => score(o) > -40);
  const pickN = g.max > 1 && !host ? Math.min(g.max, good.length) : g.max > 1 && g.min === 0 && host && !/up to one/i.test(prompt) ? Math.min(g.max, good.length) : want;
  if (optional && good.length < g.min) return [];
  let chosen = good.slice(0, Math.max(g.min, Math.min(pickN, good.length)));
  if (chosen.length < g.min) chosen = opts.slice(0, g.min);
  return chosen.map(o => ({ kind: o.kind, id: o.id }));
}
// ---- effects that hit many things at once: what each side would lose
const toughLeft = (st, c) => E.pt(st, c)[1] - (c.damage || 0); const cre = (st, c) => E.isCreature(st, c); const nonland = c => !E.isLand(c);
const swamps = (st, p) => mine(st, p, c => /Swamp/.test(def(c).type || '')).length;
const breaks = (st, c) => !E.kwOf(st, c).has('indestructible');
export const WIPES = {
  'Damning Verdict': (st, p, x) => c => cre(st, c) && breaks(st, c) && !Object.values(c.counters || {}).some(v => v > 0),
  'Ultimate Magic: Meteor': st => c => cre(st, c) && breaks(st, c) && toughLeft(st, c) <= 7, 'Vanquish the Horde': st => c => cre(st, c) && breaks(st, c), 'Decree of Pain': st => c => cre(st, c) && breaks(st, c), 'Final Judgment': st => c => cre(st, c),
  'Ruinous Ultimatum': (st, p) => c => nonland(c) && c.ctrl !== p && breaks(st, c), 'Exterminatus': (st, p) => c => nonland(c) && (c.ctrl !== p || breaks(st, c)), 'Hour of Reckoning': st => c => cre(st, c) && !c.token && breaks(st, c),
  'Martial Coup': (st, p, x) => c => x >= 5 && cre(st, c) && breaks(st, c), 'Mutilate': (st, p) => c => cre(st, c) && toughLeft(st, c) <= swamps(st, p), 'Their Name Is Death': st => c => cre(st, c) && !E.isArtifactNow(st, c) && breaks(st, c),
  'Blasphemous Act': st => c => cre(st, c) && breaks(st, c) && toughLeft(st, c) <= 13, 'Blight Grenade': st => c => cre(st, c) && toughLeft(st, c) <= 3, 'Let the Galaxy Burn': (st, p, x) => c => cre(st, c) && breaks(st, c) && c.enteredTurn !== st.turn.n && toughLeft(st, c) <= x + 2, 'Starstorm': (st, p, x) => c => cre(st, c) && breaks(st, c) && toughLeft(st, c) <= x,
  'Bane of Progress': st => c => (E.isArtifactNow(st, c) || isType(def(c), 'Enchantment')) && breaks(st, c), 'The Flesh Is Weak': (st, p) => c => cre(st, c) && !E.isArtifactNow(st, c) && c.ctrl !== p && toughLeft(st, c) <= 1,
};
export const MODAL_WIPES = new Set(['Farewell', 'Austere Command', 'Cleansing Nova', 'Crux of Fate']); const POWER_WIPES = { 'Fell the Mighty': (a, b) => a > b, 'Mandate of Abaddon': (a, b) => a < b };
// what the hardest-hit opponent loses, plus part of what the others lose, minus its own losses
function lossGain(st, p, dies) { const by = {}; for (const i of st.bf) { const c = C(st, i); if (c && dies(c)) by[c.ctrl] = (by[c.ctrl] || 0) + (E.isCreature(st, c) ? cardValue(st, c) : (def(c).cmc || 0) * 1.6); } const o = opps(st, p).map(q => by[q] || 0).sort((a, b) => b - a); return (o[0] || 0) + 0.35 * o.slice(1).reduce((t, v) => t + v, 0) - 1.1 * (by[p] || 0); }
function labelGain(st, p, label) {
  const l = label || ''; if (/graveyards/.test(l)) return 1; const ex = /^Exile/.test(l); const mv = c => E.mvOf(c); const dragon = c => /Dragon/.test(def(c).type || '');
  const m3 = /mana value (\d+) or (less|greater)/.exec(l);
  return lossGain(st, p, c => (ex || breaks(st, c)) && ((/artifacts/.test(l) && E.isArtifactNow(st, c)) || (/enchantments/.test(l) && isType(def(c), 'Enchantment')) || (/creatures/i.test(l) && cre(st, c) && (!m3 || (m3[2] === 'less' ? mv(c) <= +m3[1] : mv(c) >= +m3[1])) && (!/Dragon/.test(l) || (/non-Dragon/.test(l) ? !dragon(c) : dragon(c))))));
}
// null when the card isn't a mass effect; otherwise how good it would be now
function wipeGain(st, p, c, x) {
  const n = def(c).name; if (WIPES[n]) return lossGain(st, p, WIPES[n](st, p, x));
  if (MODAL_WIPES.has(n)) { const g = (def(c).text || '').split('\n').filter(l => l.startsWith('•')).map(l => labelGain(st, p, l.replace(/^•\s*/, '').replace(/\.$/, ''))).sort((a, b) => b - a); return n === 'Farewell' ? g.filter(v => v > 0).reduce((t, v) => t + v, 0) : n === 'Austere Command' ? g[0] + g[1] : g[0]; }
  if (POWER_WIPES[n]) { const f = POWER_WIPES[n]; const from = n === 'Fell the Mighty' ? st.bf.map(i => C(st, i)).filter(k => cre(st, k)) : creatures(st, p); return Math.max(-99, ...from.map(t => { const pw = E.pt(st, t)[0]; return lossGain(st, p, k => cre(st, k) && breaks(st, k) && f(E.pt(st, k)[0], pw)); })); }
  return null;
}

function leastValuable(st, ids, n) { return ids.slice().sort((a, b) => cardValue(st, C(st, a)) - cardValue(st, C(st, b))).slice(0, n); }
// Discarding: keep lands while it's short of them, and let go of what it can't cast soon.
function discardPicks(st, p, ids, n) {
  const lands = mine(st, p, E.isLand).length; const inHand = st.z[p].hand.filter(i => isType(def(C(st, i)), 'Land')).length;
  const keep = i => { const c = C(st, i), d = def(c); if (isType(d, 'Land')) return lands + inHand <= 5 ? 20 : lands < 6 ? 6 : 1; return 5 + (d.cmc || 0) * 0.6 - Math.max(0, (d.cmc || 0) - lands - 1) * 2 + (lands < 4 && /search your library for .*land/i.test(d.text || '') ? 10 : 0) + (isType(d, 'Artifact') && /^\{T\}: Add/m.test(d.text || '') && lands < 5 ? 8 : 0); };
  return ids.slice().sort((a, b) => keep(a) - keep(b)).slice(0, n);
}
function mostValuable(st, ids, n) { return ids.slice().sort((a, b) => cardValue(st, C(st, b)) - cardValue(st, C(st, a))).slice(0, n); }
const BAD_PICK = /sacrifice|discard|put .* on the bottom|bottom of|destroy (?:one|a|it)|exile .* (?:from your|you control)|to (?:lose|give)|loses?/i;
function favouriteColor(st, p) {
  const cnt = {}; for (const c of [...mine(st, p), ...st.z[p].hand.map(i => C(st, i))]) for (const k of def(c).colors || []) cnt[k] = (cnt[k] || 0) + 1;
  return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0];
}
function favouriteType(st, p) {
  const cnt = {}; for (const i of [...st.z[p].library, ...st.z[p].hand, ...st.bf]) { const c = C(st, i); if (!c || c.owner !== p) continue; const t = def(c).type || ''; if (!/Creature/.test(t) || !t.includes('—')) continue; for (const x of t.split('—')[1].trim().split(/\s+/)) cnt[x] = (cnt[x] || 0) + 1; }
  return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function answerDecision(st, p, d) {
  const s = d.spec || {};
  if (d.kind === 'announce') {
    if (s.type === 'targets') {
      const taken = []; const tg = s.groups.map(g => { const ex = g.distinct != null ? (taken[g.distinct] || []) : []; const r = pickTargets(st, p, g, ex, d.title, s.optional, st.stack.find(x => x.id === d.itemId)); taken.push(r); return r; });
      if (s.optional && s.groups.some((g, i) => tg[i].length < Math.min(g.min, g.options.length))) return { tg: s.groups.map(() => []) }; // a "may" we'd rather skip
      return { tg };
    }
    if (s.type === 'mode') {
      if (s.options.every(o => /^(?:Destroy|Exile) all /.test(o.label || ''))) { const r = s.options.map(o => ({ v: o.v, g: labelGain(st, p, o.label) })).sort((a, b) => b.g - a.g); return { mode: r.slice(0, Math.max(s.min, Math.min(s.max, r.filter(x => x.g > 0).length))).map(x => x.v) }; }
      const it = st.stack.find(x => x.id === d.itemId); const good = it ? A.workingModes(st, it) : [];
      const order = [...s.options.filter(o => good.includes(o.v)), ...s.options.filter(o => !good.includes(o.v))].map(o => o.v);
      return { mode: order.slice(0, Math.max(1, s.min, Math.min(s.max || 1, s.max > 1 ? good.length : 1))) };
    }
    if (s.type === 'cards') {
      if (/^Tap X untapped artifacts/.test(s.prompt || '')) { // X artifacts and X mana: as many as both allow, plain artifacts before mana rocks
        const src = new Set(E.manaSources(st, p).map(m => m.iid)); const arts = s.options.slice().sort((a, b) => src.has(a) - src.has(b)); const canPay = n => { const cs = arts.slice(0, n).map(i => C(st, i)).filter(c => !c.tapped); cs.forEach(c => { c.tapped = true; }); try { return !!E.autoPay(st, p, parseCost(`{${n}}`), 0); } finally { cs.forEach(c => { c.tapped = false; }); } };
        let n = arts.length; while (n > s.min && !canPay(n)) n--; return { cost: arts.slice(0, n) };
      }
      if (/discard/i.test(s.prompt || '')) return { cost: discardPicks(st, p, s.options, s.min) };
      return { cost: leastValuable(st, s.options, s.min) };
    }
    if (s.type === 'pick') return { cost: s.options[0].v };
    return {};
  }
  const prompt = s.prompt || '';
  const life = st.players[p].life; let m;
  if (s.type === 'yesno') {
    if ((m = /life total become (\d+)/.exec(prompt))) return life < +m[1];
    if (/discard your hand and draw five/i.test(prompt)) return st.z[p].hand.length <= 3 && (life > 12 || st.stack[st.stack.length - 1]?.ctrl === p);
    if ((m = /pay (\d+) life to create/i.exec(prompt))) return life - +m[1] >= 15 && +m[1] > 0;
    if (/(?:let|give) .* control|gain control of .*\?|pay \d+ life|lose \d+ life\b(?! instead)/i.test(prompt)) return false;
    if (/sacrifice a creature\? \(if you don't, you lose (\d+)/i.test(prompt)) { const n = +/lose (\d+)/i.exec(prompt)[1]; return n >= 4 && creatures(st, p).some(c => c.token || cardValue(st, c) < 4); }
    return true;
  }
  if (s.type === 'cards') {
    const ids = s.options || []; const min = s.min || 0, max = s.max ?? ids.length;
    const optsMine = ids.every(i => { const c = C(st, i); return c && (c.zone === 'battlefield' ? c.ctrl === p : c.owner === p); });
    if (/to keep\b|you keep\b/i.test(prompt)) return optsMine ? mostValuable(st, ids, Math.max(min, Math.min(max, ids.length))) : leastValuable(st, ids, Math.max(1, min)); // what stays: its own best, an opponent's worst
    if ((m = /sacrifice .*, or lose (\d+) life/i.exec(prompt))) { const cheap = leastValuable(st, ids, 1); return cheap.length && (+m[1] >= life - 3 || +m[1] * (life < 15 ? 2 : 1) > cardValue(st, C(st, cheap[0]))) ? cheap : []; }
    if (/paying life equal to its mana value/i.test(prompt)) { const ok = ids.filter(i => (def(C(st, i)).cmc || 0) <= life - 12 && (def(C(st, i)).cmc || 0) >= 3); return mostValuable(st, ok, Math.min(max, ok.length)); }
    if (/discard/i.test(prompt) && ids.every(i => C(st, i)?.zone === 'hand')) return discardPicks(st, p, ids, min);
    if (BAD_PICK.test(prompt) && optsMine) return leastValuable(st, ids, min);
    if (/discard/i.test(prompt)) return leastValuable(st, ids, min);
    const n = Math.max(min, Math.min(max, ids.length));
    return mostValuable(st, ids, n);
  }
  if (s.type === 'pick') {
    const vs = s.options.map(o => o.v);
    if (/color/i.test(prompt)) { const f = favouriteColor(st, p); if (f && vs.includes(f)) return f; }
    if (/creature type/i.test(prompt)) { const f = favouriteType(st, p); if (f && vs.includes(f)) return f; }
    const players = vs.filter(v => st.players[+v] && String(+v) === String(v));
    if (players.length === vs.length) { // choosing a player: the least threatening opponent for gifts, the most for harm
      const sorted = players.slice().sort((a, b) => threat(st, +a) - threat(st, +b)); return /control|gains?|draws?/i.test(prompt) ? sorted[0] : sorted[sorted.length - 1];
    }
    return vs[0];
  }
  if (s.type === 'number') { const lo = s.min ?? 0, hi = s.max ?? lo; if (/pay|\{X\}/i.test(prompt)) return Math.max(lo, Math.min(hi, untappedMana(st, p))); if (/remove|lose|discard/i.test(prompt)) return lo; return hi; }
  if (s.type === 'distribute') {
    const ids = s.options || []; const tot = s.total || 0;
    const own = ids.filter(i => C(st, i)?.ctrl === p);
    if (own.length) { const best = mostValuable(st, own, 1)[0]; return { [best]: tot }; }
    const out = {}; let left = tot;
    for (const i of ids.slice().sort((a, b) => cardValue(st, C(st, b)) - cardValue(st, C(st, a)))) { const c = C(st, i); if (!c || left <= 0) continue; const need = E.isCreature(st, c) ? Math.max(1, E.pt(st, c)[1] - (c.damage || 0)) : left; if (need <= left) { out[i] = need; left -= need; } }
    if (left > 0 && ids.length) out[ids[0]] = (out[ids[0]] || 0) + left;
    return out;
  }
  if (s.type === 'arrange') { // scry and surveil: away with lands it has enough of, and spells it can't cast for a long time
    const lands = mine(st, p, E.isLand).length + st.z[p].hand.filter(i => isType(def(C(st, i)), 'Land')).length; const away = (s.piles || []).find(x => x !== 'top'); const cards = s.cards || []; if (!away) return { top: cards };
    const bad = i => { const d = def(C(st, i)); return isType(d, 'Land') ? lands >= 7 : lands <= 3 && (d.cmc || 0) >= 6; };
    return { top: cards.filter(i => !bad(i)), [away]: cards.filter(bad) };
  }
  return null;
}

// ---------------------------------------------------------------- mulligans
function mulliganMove(st, p) {
  const pl = st.players[p]; const hand = st.z[p].hand;
  const lands = hand.filter(i => isType(def(C(st, i)), 'Land')).length;
  const free = st.players.length >= 3 ? 1 : 0; const need = Math.max(0, pl.mull - free);
  const early = hand.filter(i => { const d = def(C(st, i)); return !isType(d, 'Land') && (d.cmc || 0) <= 2; }).length;
  const keepable = pl.mull >= 2 || (lands >= (pl.mull === 0 && free && early < 2 ? 3 : 2) && lands <= 5) || (pl.mull >= 1 && lands >= 1 && lands <= 6);
  if (!keepable) return { t: 'mulligan' };
  // bottom: extra lands beyond four first, then the most expensive spells
  const ranked = hand.slice().sort((a, b) => { const da = def(C(st, a)), db = def(C(st, b)); const la = isType(da, 'Land'), lb = isType(db, 'Land');
    const sa = la ? (lands > 4 ? 100 : -100) : (da.cmc || 0) * 10, sb = lb ? (lands > 4 ? 100 : -100) : (db.cmc || 0) * 10; return sb - sa; });
  return { t: 'keep', bottom: ranked.slice(0, need) };
}

// ---------------------------------------------------------------- casting
const WIPE = /destroy all|exile all|damage to each creature|all creatures get -/i;
const REMOVAL = /(?:destroy|exile|tap|put|shuffles?) target [^.]*(?:creature|permanent)(?! card)|owner of target [^.]*permanent|target (?:nonblack |nonartifact )?creature gets -|gets? -\d+\/-\d+|Exile any number of target creatures|Enchant creature an opponent controls/i;
// Cards that only do something at the right moment. Each is cast by respondMove, defendMove or trickMove, never just because there's mana.
const COUNTERSPELLS = { "An Offer You Can't Refuse": {}, 'Deny the Witch': {}, 'Sublime Epiphany': {}, 'Hypnotic Sprite // Mesmeric Glare': { face: 1 }, 'Sister of Silence': { key: 'etb' } };
const SAVERS = { 'Ultimate Magic: Holy': 'destroy', 'Protection Magic': 'destroy', 'Clever Concealment': 'any', 'And They Shall Know No Fear': 'destroy' };
export const WAITS = new Set([...Object.keys(COUNTERSPELLS).filter(n => !/Sister|Sprite/.test(n)), ...Object.keys(SAVERS), 'Aetherize', 'Darkness', 'Entrapment Maneuver', 'Grey Knight Paragon', 'Reverberate', 'Dark Ritual']);
const targetValue = (st, p, o) => { const c = o.kind === 'card' ? C(st, o.id) : null; if (!c || c.ctrl === p || c.zone !== 'battlefield') return 0; if (E.kwOf(st, c).has('indestructible')) return 1; return E.isCreature(st, c) ? cardValue(st, c) : (def(c).cmc || 0) * 1.6; };
// the best thing an opponent has that this card could remove right now (0 when nothing)
function removalValue(st, p, c, face) { const g = A.targetOptions(st, p, c, { face }); if (!g) return null; return Math.max(0, ...g.flatMap(x => x.options.map(o => targetValue(st, p, o)))); }
const isInstant = d => /Instant/.test(d.type || '') || (d.kw || []).includes('Flash');
function payFor(st, p, c, opts = {}, x = 0) { try { const cost = E.spellCost(st, p, c, opts); return E.autoPay(st, p, cost, x, 0); } catch { return null; } }
const manaOf = pay => (pay?.sources || []).reduce((t, s) => t + (s.amount || 1), 0) + Object.values(pay?.pool || {}).reduce((t, v) => t + v, 0);
const handCards = (st, p, avoid) => st.z[p].hand.map(i => C(st, i)).filter(c => c && !avoid?.has(c.iid));
// mana to leave open for a counterspell or a defensive instant it's holding (never when the style doesn't, or early on)
function reserveFor(st, p) {
  const S = style(st, p); if (!S.reserve) return 0; let best = 0;
  for (const c of handCards(st, p)) { const d = def(c); if (!WAITS.has(d.name) || ['Dark Ritual', 'Reverberate'].includes(d.name)) continue; if (d.cmc <= 4 && payFor(st, p, c)) best = best ? Math.min(best, d.cmc) : d.cmc; }
  return best && untappedMana(st, p) >= best + 3 ? best : 0;
}
function castOptions(st, p, avoid) {
  if (castLocked(st, p)) return [];
  const out = []; const S = style(st, p); const nm = styleName(st, p); const pl = st.players[p];
  const sorceryOk = st.turn.active === p && ['main1', 'main2'].includes(st.turn.step) && !st.stack.length;
  const myLands = mine(st, p, E.isLand).length; const reserve = reserveFor(st, p); const mana = untappedMana(st, p);
  const cands = [...st.z[p].hand, ...st.z[p].command].map(i => [i, def(C(st, i)).layout === 'adventure' ? { face: 0 } : {}]);
  for (const i of st.z[p].hand) { const d = def(C(st, i)); if (d.layout === 'adventure' && d.faces) cands.push([i, { face: 1 }]); }
  for (const i of st.z[p].graveyard) if (/^Flashback \{/m.test(def(C(st, i)).text || '') || (st.pastInFlames?.[p] === st.turn.n && /^(?:Instant|Sorcery)/.test(def(C(st, i)).type || ''))) cands.push([i, { alt: 'flashback' }]);
  for (const i of st.z[p].exile) if (C(st, i).onAdventure) cands.push([i, { face: 0 }]);
  for (const [iid, o] of cands) {
    const c = C(st, iid); const d = def(c); if (!d || isType(d, 'Land') || avoid?.has(iid)) continue;
    const f = o.face != null && d.faces ? d.faces[o.face] : null; const type = f?.type_line || d.type || ''; const txt = f?.oracle_text || d.text || '';
    if (!sorceryOk && !(f ? /Instant/.test(type) : isInstant(d))) continue;
    if (WAITS.has(d.name) || (o.face === 1 && COUNTERSPELLS[d.name])) continue;
    if (/^Add \{/m.test(txt) && !/Creature/.test(type)) continue; // rituals: not worth it without a plan for the mana
    let cost; try { cost = E.spellCost(st, p, c, o); } catch { continue; }
    let x = 0;
    if (cost.X) { const avail = mana - (cost.generic + cost.W + cost.U + cost.B + cost.R + cost.G + cost.C); x = Math.max(0, Math.floor(avail / Math.max(1, cost.X))); }
    const minX = cost.X ? (/Draw X|Starstorm/i.test(txt + d.name) ? 2 : 1) : 0; let pay = null; for (; x >= minX; x--) { pay = E.autoPay(st, p, cost, x, 0); if (pay || !cost.X) break; } if (!pay || x < minX) continue;
    const extras = {}; // spare mana into copies, counters or a stronger version
    const squad = /^Squad \{(\d)\}/m.exec(d.text || ''), multi = /Multikicker \{(\d)\}/.exec(d.text || ''), kick = /^Kicker (\{[^ ]+\})/m.exec(d.text || ''), over = !o.alt && /^Overload (\{[^ ]+\})/m.exec(d.text || '');
    if (squad || multi) { const each = +(squad || multi)[1]; for (let n = Math.min(8, Math.floor(mana / each)); n > 0; n--) { const p2 = E.autoPay(st, p, cost, x, n * each); if (p2) { pay = p2; if (squad) extras.squad = n; else extras.extraCounters = { charge: n }; break; } } }
    if (multi && !extras.extraCounters) continue;
    if (kick) { const k = parseCost(kick[1]); const c2 = { ...cost, generic: cost.generic + k.generic }; for (const q of ['W', 'U', 'B', 'R', 'G', 'C']) c2[q] += k[q]; const p2 = E.autoPay(st, p, c2, x, 0); if (p2) { pay = p2; extras.kicked = true; } }
    if (over) { let p2 = null; try { p2 = E.autoPay(st, p, E.spellCost(st, p, c, { alt: 'overload' }), 0, 0); } catch { } const n = st.bf.filter(i => C(st, i).ctrl !== p && E.isArtifactNow(st, C(st, i))).length; if (p2 && n >= 3) { pay = p2; extras.alt = 'overload'; } }
    if (!A.costPayable(st, p, c)) continue;
    if (extras.alt !== 'overload' && A.targetProblem(st, p, c, { face: o.face })) continue;
    const isCre = /Creature/.test(type); const cmc = f ? parseCost(f.mana_cost).generic + ['W', 'U', 'B', 'R', 'G'].reduce((t, k) => t + parseCost(f.mana_cost)[k], 0) : (d.cmc || 0);
    let score = cmc + x + (extras.squad || 0) * 2 + (extras.kicked ? 5 : 0) + (c.isCmd ? 4 : 0) + (isCre ? 2 : 0) + (nm === 'aggressive' && isCre && (d.kw || []).includes('Haste') ? 2 : 0);
    if (/search your library for .*land/i.test(txt)) score += 3 - Math.min(3, Math.floor(myLands / 3));
    // mana rocks first in the early rounds: they pay for themselves
    if (isType(d, 'Artifact') && !isCre && /^\{T\}(?:, [^:]*)?: Add/m.test(d.text || '') && st.turn.n <= 6 * st.players.length) score += d.name === 'Sol Ring' ? 40 : cmc <= 3 ? 14 : 4;
    if (/lose life equal to (?:that card's|its) mana value/i.test(txt)) { const best = Math.max(0, ...st.players.flatMap((_, q) => st.z[q].graveyard).map(i => C(st, i)).filter(k => isType(def(k), 'Creature')).map(k => def(k).cmc || 0)); if (best < 3 || best >= pl.life - 5) continue; }
    if (d.name === 'Past in Flames' && !st.z[p].graveyard.some(i => { const k = C(st, i), kd = def(k); return /^(?:Instant|Sorcery)/.test(kd.type || '') && k.iid !== c.iid && !WAITS.has(kd.name) && (kd.cmc || 0) + manaOf(pay) <= mana; })) continue;
    if (/^(?:Instant|Sorcery)/.test(type) || /Enchant creature an opponent/.test(txt)) {
      const modes = A.probeModes(st, p, c); if (modes && !modes.length) continue;
      if (REMOVAL.test(txt) && !WIPE.test(txt) && !extras.alt) { const v = removalValue(st, p, c, o.face); if (v != null && v < S.removeAt) continue; score += 3; } // saved for something that matters
      if (/for each creature you control with a \+1\/\+1 counter/.test(txt) && creatures(st, p).filter(k => k.counters['+1/+1'] > 0).length < 2) continue;
      if (/greatest power among creatures you control/.test(txt) && Math.max(0, ...creatures(st, p).map(k => E.pt(st, k)[0])) < 3) continue;
      if (/discard a card\./i.test(txt) && /additional cost/.test(txt) && st.z[p].hand.length < 2) continue;
      if (/Discard your hand/.test(txt) && st.z[p].hand.length > 3) continue;
    }
    const wg = wipeGain(st, p, c, x);
    if (wg != null) {
      if (d.name === 'Martial Coup' && x < 5) score = x * 1.5;
      else if (isCre) { if (wg < 0) score -= 6; else score += 2; if (wg < -8) continue; }
      else if (wg < S.wipeAt + 4) continue; else score += 6;
    }
    if (/draws? (?:a|two|three|four|X) cards?/i.test(txt) && !isCre && st.turn.step === 'main1') score -= 1;
    if (reserve && score < S.reserve + 3 && mana - manaOf(pay) < reserve) continue; // keep the counterspell up instead
    out.push({ iid, x, pay, score, ...o, ...extras });
  }
  return out.sort((a, b) => b.score - a.score);
}
const castAct = k => ({ t: 'cast', iid: k.iid, x: k.x || undefined, pay: k.pay, face: k.face, alt: k.alt, squad: k.squad, kicked: k.kicked, extraCounters: k.extraCounters });

// ---------------------------------------------------------------- playing at other times
const stackDef = s => def({ name: s.src }) || {};
const targetsOf = s => (s.tg || []).flat().filter(Boolean);
// how much an opponent's spell on the stack would hurt
function spellThreat(st, p, s) {
  const d = stackDef(s); const txt = d.text || ''; let v = (d.cmc || 0) + (s.x || 0) * 0.5;
  if (st.cards[s.iid]?.isCmd) v += 2;
  if (WIPES[d.name] || MODAL_WIPES.has(d.name)) v += creatures(st, p).reduce((t, c) => t + cardValue(st, c), 0) * 0.4;
  for (const t of targetsOf(s)) if (t.kind === 'card' && C(st, t.id)?.ctrl === p && C(st, t.id).zone === 'battlefield' && HOSTILE.test(txt)) v += cardValue(st, C(st, t.id)) * 0.5;
  return v;
}
// Something of an opponent's is on the stack: counter it, or protect what it's about to destroy.
function respondMove(st, p, avoid) {
  const s = st.stack[st.stack.length - 1]; if (!s || s.ctrl === p || s.ctrl == null || st.over || castLocked(st, p)) return null;
  const S = style(st, p); const txt = s.kind === 'spell' ? (s.face != null && stackDef(s).faces ? stackDef(s).faces[s.face].oracle_text : stackDef(s).text) || '' : s.text || '';
  if (s.kind === 'spell' && spellThreat(st, p, s) >= S.counterAt && !/can't be countered/.test(txt)) {
    const opts = [];
    for (const c of handCards(st, p, avoid)) {
      const k = COUNTERSPELLS[def(c).name]; if (!k) continue;
      const g = A.targetOptions(st, p, c, k.key ? { key: k.key } : { face: k.face }); if (g && !g[0].options.some(o => o.kind === 'spell' && o.id === s.id)) continue;
      const pay = payFor(st, p, c, { face: k.face }); if (pay) opts.push({ iid: c.iid, pay, face: k.face, n: manaOf(pay) });
    }
    if (opts.length) return castAct(opts.sort((a, b) => a.n - b.n)[0]);
  }
  // what of ours would it take out?
  const kill = /destroy|damage/i.test(txt), gone = kill || /exile|return .* to (?:its|their) owner|shuffle|gets? -/i.test(txt); if (!gone) return null;
  const hit = WIPE.test(txt) && /all|each/i.test(txt) ? creatures(st, p) : targetsOf(s).map(t => t.kind === 'card' ? C(st, t.id) : null).filter(c => c && c.ctrl === p && c.zone === 'battlefield');
  const worth = hit.filter(c => !E.kwOf(st, c).has('indestructible')).reduce((t, c) => t + cardValue(st, c), 0);
  if (worth < 12) return null;
  for (const c of handCards(st, p, avoid)) { const k = SAVERS[def(c).name]; if (!k || (k === 'destroy' && !kill)) continue; if (def(c).name === 'And They Shall Know No Fear') continue; const pay = payFor(st, p, c); if (pay) return castAct({ iid: c.iid, pay }); }
  if (kill) for (const g of creatures(st, p)) if (def(g).name === 'Tyrant Guard' && !avoid?.has(g.iid) && hit.filter(c => c.iid !== g.iid && Object.values(c.counters || {}).some(v => v > 0)).reduce((t, c) => t + cardValue(st, c), 0) >= 12) { const u = usableAbilities(st, p, g)[0]; if (u) return { ...activationBase(g, u.ab).act, pay: u.pay }; }
  return null;
}
// It's being attacked and hasn't blocked yet: the moment for a defensive instant.
function defendMove(st, p, avoid) {
  if (castLocked(st, p)) return null;
  const S = style(st, p); const all = Object.keys(st.combat.attackers).map(i => C(st, i)).filter(c => c?.zone === 'battlefield' && c.ctrl !== p); const at = all.filter(c => +st.combat.attackers[c.iid] === p); if (!at.length) return null;
  const life = st.players[p].life; const blocks = planBlocks(st, p); const stopped = new Set(Object.values(blocks));
  const through = at.filter(a => !stopped.has(a.iid)).reduce((t, a) => t + dmgOf(st, a), 0); const danger = through >= life ? 2 : through >= life * 0.4 ? 1 : 0;
  const cards = handCards(st, p, avoid).filter(c => isInstant(def(c)) || def(c).faces); const find = n => cards.find(c => def(c).name === n);
  const go = (c, o) => { if (!c) return null; const pay = payFor(st, p, c, o); return pay ? castAct({ iid: c.iid, pay, ...o }) : null; };
  const total = all.reduce((t, c) => t + cardValue(st, c), 0); let m;
  if ((danger || total >= 24) && (m = go(find('Aetherize')))) return m;
  // removal on the best attacker
  const best = at.slice().sort((a, b) => cardValue(st, b) - cardValue(st, a))[0]; const need = danger === 2 ? 1 : danger ? 7 : S.removeAt - 1;
  const rem = [];
  for (const c of cards) { const d = def(c); if (COUNTERSPELLS[d.name] || SAVERS[d.name] || d.name === 'Aetherize' || d.name === 'Darkness') continue;
    if (d.name === 'Entrapment Maneuver') { if (at.length <= 2 && cardValue(st, best) >= need) rem.push([c, {}, 6]); continue; }
    for (const o of [{}, ...(d.faces && d.layout === 'adventure' ? [{ face: 1 }] : []), ...(d.name === 'Grey Knight Paragon' ? [{ key: 'etb' }] : [])]) {
      const txt = o.face === 1 ? d.faces[1].oracle_text : d.text || ''; if (!o.key && (!REMOVAL.test(txt) || (o.face !== 1 && !/Instant/.test(d.type || '') && d.name !== 'Observed Stasis'))) continue;
      const g = A.targetOptions(st, p, c, o); if (!g) continue;
      if (g.some(x => x.options.some(t => t.id === best.iid)) && cardValue(st, best) >= need) { rem.push([c, o.face ? { face: o.face } : {}, d.cmc]); break; }
    } }
  for (const [c, o] of rem.sort((a, b) => a[2] - b[2])) if ((m = go(c, o))) return m;
  if (danger && (m = go(find('Darkness')))) return m;
  return null;
}
// Its own attack has been blocked: save attackers that would die if it's worth a card.
function trickMove(st, p, avoid) {
  const lost = Object.keys(st.combat.attackers).map(i => C(st, i)).filter(c => c?.zone === 'battlefield' && c.ctrl === p && st.combat.blocked[c.iid] && !c.counters?.shield).filter(a => { const bl = (st.combat.blockOrder[a.iid] || []).map(b => C(st, b)).filter(Boolean); return bl.length && !survivesAll(st, a, bl); });
  if (lost.reduce((t, c) => t + cardValue(st, c), 0) < 10) return null;
  for (const n of ['And They Shall Know No Fear', 'Protection Magic', 'Ultimate Magic: Holy']) { const c = handCards(st, p, avoid).find(k => def(k).name === n); const pay = c && payFor(st, p, c); if (pay) return castAct({ iid: c.iid, pay }); }
  return null;
}
function landToPlay(st, p, avoid) {
  const pl = st.players[p]; if (st.turn.active !== p || !['main1', 'main2'].includes(st.turn.step) || st.stack.length || pl.landDrops >= E.landLimit(st, p)) return null;
  const lands = st.z[p].hand.filter(i => isType(def(C(st, i)), 'Land') && !avoid?.has(i)); if (!lands.length) return null;
  const have = new Set(mine(st, p, E.isLand).flatMap(c => def(c).produced || [])); const need = new Set(st.z[p].hand.concat(st.z[p].command).flatMap(i => def(C(st, i)).colors || []));
  const slow = i => /enters (?:the battlefield )?tapped/i.test(def(C(st, i)).text || '') && !/unless|you may/i.test(def(C(st, i)).text || '');
  // if an untapped land doesn't let it cast anything more this turn, this is the time for a tapped one
  const m = untappedMana(st, p); const helps = st.z[p].hand.concat(st.z[p].command).some(i => { const d = def(C(st, i)); if (isType(d, 'Land')) return false; try { const k = E.spellCost(st, p, C(st, i)); const n = k.generic + k.W + k.U + k.B + k.R + k.G + k.C; return n === m + 1 || (n <= m && !E.autoPay(st, p, k, 0, 0)); } catch { return false; } });
  const score = i => { const d = def(C(st, i)); let s = slow(i) ? (helps ? -6 : 4) : 0; for (const k of d.produced || []) if (need.has(k)) s += have.has(k) ? 0.6 : 2.5; if (/Basic/.test(d.type || '')) s += 0.3; if (d.name === 'Temple of the False God' && mine(st, p, E.isLand).length < 4) s -= 5; return s; };
  return lands.sort((a, b) => score(b) - score(a))[0];
}
function equipMove(st, p, avoid) {
  const crs = creatures(st, p).filter(c => !E.cantTarget(st, c, p)); if (!crs.length) return null;
  for (const eq of mine(st, p, c => /Equipment/.test(def(c).type || '')).sort((a, b) => /shroud/.test(def(a).text || '') - /shroud/.test(def(b).text || ''))) { // whatever gives shroud goes on last
    if (avoid?.has(eq.iid) || (eq.attachedTo && C(st, eq.attachedTo)?.zone === 'battlefield' && C(st, eq.attachedTo).ctrl === p)) continue;
    const ab = activatedAbilities(def(eq)).find(a => a.keyword === 'Equip' && !/^Equip legendary/.test(a.text || '')); if (!ab) continue;
    const best = crs.slice().sort((a, b) => cardValue(st, b) - cardValue(st, a))[0];
    const manaPart = ((ab.cost || '').match(/\{[^T}][^}]*\}/g) || []).join('');
    const pay = E.autoPay(st, p, E.equipCost(st, p, eq, best.iid, parseCost(manaPart)), 0); if (!pay) continue;
    return { t: 'activate', iid: eq.iid, text: ab.text, tap: false, equip: true, target: best.iid, pay };
  }
  return null;
}

// simple, always-good activations: land fetchers right away; Clues when there's spare mana after main phase 2 plays
function fetchMove(st, p, avoid, step) {
  for (const c of mine(st, p)) {
    if (avoid?.has(c.iid) || c.tapped && /\{T\}/.test('')) continue;
    for (const ab of activatedAbilities(def(c))) {
      if (ab.mana || ab.keyword) continue;
      const fetchLand = /Search your library for (?:a|up to two) basic land/i.test(ab.effect || ab.text || '') && /Sacrifice/.test(ab.cost || '');
      const clue = def(c).name === 'Clue' && step === 'main2';
      if (!fetchLand && !clue) continue;
      if (/\{T\}/.test(ab.cost || '') && c.tapped) continue;
      const manaPart = ((ab.cost || '').match(/\{[^T}][^}]*\}/g) || []).join('');
      const pay = manaPart ? E.autoPay(st, p, parseCost(manaPart), 0) : { sources: [], pool: {} }; if (!pay) continue;
      return { t: 'activate', iid: c.iid, text: ab.text, tap: /\{T\}/.test(ab.cost || ''), sacrifice: /Sacrifice (?:this|it|~)/i.test(ab.cost || '') || new RegExp('Sacrifice ' + shortName(def(c).name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(ab.cost || ''), pay };
    }
  }
  return null;
}
// ---------------------------------------------------------------- abilities of its permanents
const legalAll = q => { const g = A.targetOptions(q.st, q.p, q.c, { actText: q.ab.text, via: q.ab.via }); return !g || g.every(x => x.options.length >= x.min); };
const oppBest = q => { const g = A.targetOptions(q.st, q.p, q.c, { actText: q.ab.text, via: q.ab.via }); return g ? Math.max(0, ...g[0].options.map(o => targetValue(q.st, q.p, o))) : 0; };
const grown = q => mine(q.st, q.p).filter(c => c.counters?.['+1/+1'] > 0).length;
const attackerPower = q => Math.max(0, ...creatures(q.st, q.p).filter(c => canAttack(q.st, c)).map(c => E.pt(q.st, c)[0]));
const bestGy = (q, f = () => true) => Math.max(0, ...q.st.z[q.p].graveyard.map(i => C(q.st, i)).filter(c => isType(def(c), 'Creature') && f(c)).map(c => (def(c).cmc || 0)));
const deadCard = q => q.lands >= 7 && q.st.z[q.p].hand.length <= 2; // when a mana rock is worth more as a card
// When each ability is worth using: [card, step ('main1' before combat, 'main2' after, 'any'), condition, part of the ability's text]
const USES = [
  ['Blitzball Stadium', 'main1', q => attackerPower(q) >= 3], ["Rogue's Passage", 'main1', q => attackerPower(q) >= 5], ["Slayers' Stronghold", 'main1', q => attackerPower(q) >= 1],
  ['Key to the City', 'main1', q => attackerPower(q) >= 5 && q.st.z[q.p].hand.length >= 3],
  ['Inquisitor Greyfax', 'main1', q => oppBest(q) > 0], ['Strago and Relm', 'main1', () => true], ['Rikku, Resourceful Guardian', 'main1', legalAll],
  ['The Falcon, Airship Restored', 'main1', () => true], ['Priest of Fell Rites', 'main2', q => bestGy(q) >= 5 && q.st.players[q.p].life > 12],
  ['Lulu, Stern Guardian', 'main2', q => grown(q) >= 2], ["Tromell, Seymour's Butler", 'main2', q => grown(q) >= 1 && creatures(q.st, q.p).some(c => !c.token && c.enteredTurn === q.st.turn.n)],
  ['Maester Seymour', 'main2', q => !q.c.monstrous && grown(q) >= 1], ['Incubation Druid', 'main2', q => !(q.c.counters?.['+1/+1'] > 0)],
  ['Walking Ballista', 'main2', () => true, /^\{4\}/], ['Walking Ballista', 'any', q => opps(q.st, q.p).some(o => q.st.players[o].life <= 1 || creatures(q.st, o).some(c => E.pt(q.st, c)[1] - (c.damage || 0) === 1 && cardValue(q.st, c) >= 4 && !E.kwOf(q.st, c).has('hexproof'))), /^Remove/],
  ['Scholar of New Horizons', 'main2', q => q.lands < 8 && mine(q.st, q.p).some(c => c.iid !== q.c.iid && Object.entries(c.counters || {}).some(([k, v]) => v > 0 && k === '+1/+1'))],
  ['Forge of Heroes', 'main2', legalAll], ['Cid, Freeflier Pilot', 'main2', legalAll],
  ["Bonders' Enclave", 'main2', () => true], ['Endless Atlas', 'main2', () => true], ['Tome of Legends', 'main2', () => true], ['Icon of Ancestry', 'main2', () => true],
  ["Commander's Sphere", 'main2', deadCard], ['Mind Stone', 'main2', deadCard], ['Hedron Archive', 'main2', deadCard],
  ['Phoenix Down', 'main2', q => bestGy(q, c => (def(c).cmc || 0) <= 4) >= 3], ['Memorial to Glory', 'main2', q => q.lands >= 7],
  ['Marneus Calgar', 'main2', () => true], ['Belisarius Cawl', 'main2', q => mine(q.st, q.p, c => c.iid !== q.c.iid && !c.tapped && E.isArtifactNow(q.st, c)).length >= 2, /Tap two/],
  ['Commissar Severina Raine', 'main2', q => creatures(q.st, q.p).filter(c => c.token && cardValue(q.st, c) < 4).length >= 3],
  ['Unstable Obelisk', 'main2', q => oppBest(q) >= 14], ['Convergence of Dominion', 'main2', q => q.st.z[q.p].library.length > 30],
  ['Necron Overlord', 'main2', q => mine(q.st, q.p, c => c.iid !== q.c.iid && !c.tapped && E.isArtifactNow(q.st, c)).length >= 2 && untappedMana(q.st, q.p) >= 4],
  ['Tomb Fortress', 'main2', q => q.lands >= 7 && bestGy(q) >= 6],
];
function abilityMove(st, p, avoid, step) {
  const lands = mine(st, p, E.isLand).length; const reserve = reserveFor(st, p); const mana = untappedMana(st, p);
  for (const c of [...mine(st, p), ...st.z[p].graveyard.map(i => C(st, i)).filter(c => def(c).name === 'The Falcon, Airship Restored')]) {
    if (avoid?.has(c.iid)) continue; const nm = def(c).name; const uses = USES.filter(u => u[0] === nm && (u[1] === step || u[1] === 'any')); if (!uses.length) continue;
    for (const { ab, pay } of usableAbilities(st, p, c)) {
      if (ab.keyword) continue; const u = uses.find(x => !x[3] || x[3].test(ab.text)); if (!u) continue;
      if (reserve && manaOf(pay) && mana - manaOf(pay) < reserve) continue;
      if (!u[2]({ st, p, c, ab, lands })) continue;
      const b = activationBase(c, ab); const act = { ...b.act, pay: { ...pay, ...(b.life ? { life: b.life } : {}) } };
      return b.exileSelf ? { t: 'batch', acts: [act, { t: 'move', iids: [c.iid], to: 'exile', verb: 'exiles' }], iid: c.iid } : act;
    }
  }
  return null;
}
// Unearth, cycling a land it doesn't need, and crewing a Vehicle before combat
function otherMove(st, p, avoid, step) {
  if (step === 'main1') {
    const ue = st.z[p].graveyard.map(i => C(st, i)).filter(c => !avoid?.has(c.iid)).map(c => ({ c, ab: activatedAbilities(def(c)).find(a => a.keyword === 'Unearth') })).filter(x => x.ab).sort((a, b) => (def(b.c).cmc || 0) - (def(a.c).cmc || 0));
    for (const { c, ab } of ue) { const pay = E.autoPay(st, p, parseCost(ab.cost), 0); if (pay) return { t: 'move', iids: [c.iid], to: 'battlefield', unearth: true, pay, verb: 'unearths', iid: c.iid }; }
    for (const v of mine(st, p, c => /Vehicle/.test(def(c).type || '') && !E.isCreature(st, c) && !c.tapped && (!c.sick || E.kwOf(st, c).has('haste')))) {
      if (avoid?.has(v.iid)) continue; const cr = usableAbilities(st, p, v, { crew: true }).find(u => u.ab.keyword === 'Crew'); if (!cr) continue;
      const helpers = creatures(st, p).filter(c => !c.tapped && c.iid !== v.iid).sort((a, b) => (canAttack(st, a) - canAttack(st, b)) || cardValue(st, a) - cardValue(st, b));
      const use = []; let pw = 0; for (const h of helpers) { if (pw >= cr.ab.crew) break; const q = Math.max(0, E.pt(st, h)[0]); if (!q) continue; use.push(h); pw += q; }
      const vp = +(def(v).power || 0); if (pw < cr.ab.crew || use.filter(h => canAttack(st, h)).reduce((t, h) => t + E.pt(st, h)[0], 0) >= vp) continue;
      return { ...activationBase(v, cr.ab).act, tap: false, crewWith: use.map(h => h.iid) };
    }
  }
  if (step === 'main2') {
    if (mine(st, p, E.isLand).length >= 7) for (const c of handCards(st, p, avoid)) { if (!isType(def(c), 'Land')) continue; const ab = activatedAbilities(def(c)).find(a => a.keyword === 'Cycling'); const pay = ab && E.autoPay(st, p, parseCost(ab.cost), 0); if (pay) return { t: 'batch', acts: [{ t: 'move', iids: [c.iid], to: 'graveyard', verb: 'cycles', pay }, { t: 'draw', target: p, n: 1 }], iid: c.iid }; }
    if (styleName(st, p) !== 'timid' && E.canRollPlanar(st, p) && E.planarRollCost(st) === 1) { const pay = E.autoPay(st, p, parseCost('{1}'), 0); if (pay) return { t: 'planarRoll', pay }; } // one more roll with spare mana
  }
  return null;
}
// ---------------------------------------------------------------- combat
function canAttack(st, c) { if (c.tapped || !E.isCreature(st, c)) return false; const k = E.kwOf(st, c); if (k.has('defender') || /can't attack/i.test(def(c).text || '') && !/can't attack you/i.test(def(c).text || '')) return false; return !c.sick || k.has('haste'); }
function blockersOf(st, o, attacker) {
  const cs = creatures(st, o).filter(b => !b.tapped); const pw = cs.reduce((t, c) => t + Math.max(0, E.pt(st, c)[0]), 0);
  const crewed = mine(st, o, c => /Vehicle/.test(def(c).type || '') && !c.tapped && !E.isCreature(st, c) && +(/^Crew (\d+)/m.exec(def(c).text || '') || [])[1] <= pw); // a Vehicle they could still crew
  return [...cs, ...crewed].filter(b => !A.blockProblem(st, b, attacker));
}
// The two best blockers together: does this attack lose more than it takes?
function badDouble(st, a, bl) {
  if (bl.length < 2) return false; const two = bl.slice().sort((x, y) => (E.kwOf(st, y).has('deathtouch') ? 99 : E.pt(st, y)[0]) - (E.kwOf(st, x).has('deathtouch') ? 99 : E.pt(st, x)[0])).slice(0, 2);
  if (survivesAll(st, a, two)) return false; const dt = E.kwOf(st, a).has('deathtouch'); let d = E.pt(st, a)[0], got = 0;
  for (const b of two.slice().sort((x, y) => cardValue(st, y) - cardValue(st, x))) { const need = dt ? 1 : Math.max(1, E.pt(st, b)[1] - (b.damage || 0)); if (d >= need && !E.kwOf(st, b).has('indestructible')) { got += cardValue(st, b); d -= need; } }
  return got < cardValue(st, a);
}
function survives(st, a, b) { // does a survive being blocked by / blocking b?
  const ka = E.kwOf(st, a), kb = E.kwOf(st, b); const [, ta] = E.pt(st, a); const [pb] = E.pt(st, b);
  if (ka.has('indestructible')) return true; if (pb <= 0) return true;
  if (kb.has('deathtouch')) return false;
  if ((ka.has('first strike') || ka.has('double strike')) && !kb.has('first strike') && !kb.has('double strike') && couldKill(st, a, b, true)) return true;
  return pb < ta - (a.damage || 0);
}
function kills(st, a, b) {
  const ka = E.kwOf(st, a), kb = E.kwOf(st, b);
  if (kb.has('first strike') || kb.has('double strike')) if (!ka.has('first strike') && !ka.has('double strike') && !ka.has('indestructible') && couldKill(st, b, a, true)) return false; // it would die before dealing damage
  return couldKill(st, a, b);
}
function couldKill(st, a, b, once) { const ka = E.kwOf(st, a), kb = E.kwOf(st, b); const [pa] = E.pt(st, a); const [, tb] = E.pt(st, b); if (kb.has('indestructible') || pa <= 0) return false; if (ka.has('deathtouch')) return true; return pa * (ka.has('double strike') && !once ? 2 : 1) >= tb - (b.damage || 0); }

// Creatures that must attack (goaded, Khârn, Knight Rampager, Ravener's target) go in even if the plan left them home.
function withRequirements(st, p, atk) {
  const out = { ...atk }; const opps = E.alive(st).filter(i => i !== p); if (!opps.length) return out;
  const weakest = list => list.slice().sort((x, y) => st.players[x].life - st.players[y].life)[0];
  for (const a of st.bf) { const c = C(st, a); if (!c || c.ctrl !== p || !E.isCreature(st, c) || c.tapped || (c.sick && !E.kwOf(st, c).has('haste')) || /Defender/.test(def(c).text || '')) continue;
    const planned = out[c.iid] != null ? +out[c.iid] : null;
    if (c.mustAttack && c.mustAttack.turn === st.turn.n && opps.includes(c.mustAttack.p)) { out[c.iid] = c.mustAttack.p; continue; } // "attacks that player if able"
    if (E.isGoaded(st, c)) { const gs = E.goaders(st, c); const ok = opps.filter(o => !gs.includes(o)); const pool = ok.length ? ok : opps; if (planned == null || !pool.includes(planned)) out[c.iid] = weakest(pool); continue; }
    if (def(c).name === 'Khârn the Betrayer' && planned == null) out[c.iid] = weakest(opps); }
  return out;
}
const dmgOf = (st, a) => Math.max(0, E.pt(st, a)[0]) * (E.kwOf(st, a).has('double strike') ? 2 : 1);
// would this attacker survive being blocked by all of these together?
function survivesAll(st, a, bl) {
  if (bl.length === 1) return survives(st, a, bl[0]); const ka = E.kwOf(st, a); if (ka.has('indestructible')) return true;
  if (bl.some(b => E.kwOf(st, b).has('deathtouch') && E.pt(st, b)[0] > 0)) return false;
  return bl.reduce((t, b) => t + dmgOf(st, b), 0) < E.pt(st, a)[1] - (a.damage || 0);
}
// Who it wants to hit. Timid goes back at whoever attacked it; aggressive stays on one player until they're out.
function grudge(st, p, os) {
  const pl = st.players[p]; const nm = styleName(st, p);
  if (nm === 'timid') return pl.hitBy && os.includes(pl.hitBy.p) && st.turn.n - pl.hitBy.turn <= 2 * st.players.length ? pl.hitBy.p : null;
  if (nm === 'aggressive') {
    const mineAtk = creatures(st, p).filter(c => canAttack(st, c)); const open = o => { const nb = creatures(st, o).filter(b => !b.tapped).length; const free = mineAtk.filter(a => !blockersOf(st, o, a).length); return free.reduce((t, a) => t + dmgOf(st, a), 0) + mineAtk.filter(a => !free.includes(a)).map(a => dmgOf(st, a)).sort((x, y) => y - x).slice(nb).reduce((t, v) => t + v, 0); };
    const near = os.map(o => [o, st.players[o].life / Math.max(1, open(o))]).filter(x => x[1] <= 2).sort((a, b) => a[1] - b[1])[0]; if (near) return near[0]; // someone it can finish within two turns
    const last = (pl.hit?.ps || []).filter(o => os.includes(o)); const pool = last.length ? last : os; return pool.slice().sort((a, b) => st.players[a].life - st.players[b].life || threat(st, b) - threat(st, a))[0] ?? null; }
  return null;
}
export function planAttack(st, p) {
  const S = style(st, p);
  const attackers = creatures(st, p).filter(c => canAttack(st, c)); const os = opps(st, p);
  if (!attackers.length || !os.length) return {};
  const myLife = st.players[p].life; const focus = grudge(st, p, os);
  // what could hit us back next turn
  const incoming = os.reduce((t, o) => t + creatures(st, o).reduce((u, c) => u + Math.max(0, E.pt(st, c)[0]), 0), 0);
  const plan = {}; const keep = new Set(); const late = st.turn.n >= S.trade * os.length + 1; // when even trades are fine
  if (incoming >= myLife * S.home) { // keep the sturdiest non-vigilant creatures home
    const home = attackers.filter(c => !E.kwOf(st, c).has('vigilance')).sort((a, b) => E.pt(st, b)[1] - E.pt(st, a)[1]);
    let covered = 0; for (const c of home) { if (incoming - covered < myLife * S.keep) break; keep.add(c.iid); covered += Math.max(1, E.pt(st, c)[0]); }
  }
  // who to hit: the opponent we can hurt most cheaply, leaning toward the leader and the nearly dead
  const targetScore = o => { const pl = st.players[o]; return threat(st, o) * 0.5 + (40 - pl.life) * 0.4 - creatures(st, o).filter(b => !b.tapped).length * 1.5 + (pl.monarch ? 4 : 0) + (o === focus ? 40 : 0); };
  const tscore = Object.fromEntries(os.map(o => [o, targetScore(o)]));
  for (const a of attackers) {
    if (keep.has(a.iid)) continue;
    let best = null, bestS = -1e9;
    for (const o of os) {
      if (!mayAttack(st, a, o)) continue;
      const bl = blockersOf(st, o, a);
      if ((a.isCmd || cardValue(st, a) >= S.pair) && badDouble(st, a, bl)) continue;
      const safe = bl.every(b => survives(st, a, b) || (kills(st, a, b) && (late || cardValue(st, b) >= cardValue(st, a) * (S.trade > 5 ? 1.5 : 1))));
      const evasive = bl.length === 0 || (bl.length === 1 && E.kwOf(st, a).has('menace'));
      if (!safe && !evasive) continue;
      const s = tscore[o] + (evasive ? 3 : 0) + (Object.values(plan).some(x => x === o) ? 1 : 0);
      if (s > bestS) { bestS = s; best = o; }
    }
    if (best != null && E.pt(st, a)[0] > 0) plan[a.iid] = best;
  }
  // swarm: when we have clearly more attackers than someone has blockers, send everyone at them
  const avail = attackers.filter(a => !keep.has(a.iid) && E.pt(st, a)[0] > 0);
  let swarm = null, swarmDmg = 0;
  for (const o of os) {
    const nb = creatures(st, o).filter(b => !b.tapped).length;
    if (avail.length < nb + S.swarm) continue;
    const pows = avail.map(a => dmgOf(st, a)).sort((x, y) => y - x);
    const through = pows.slice(nb).reduce((t, v) => t + v, 0); // assume they block our biggest
    const worth = through + (o === focus ? 6 : 0); if (through >= 5 && worth > swarmDmg) { swarm = o; swarmDmg = worth; }
  }
  if (swarm != null) for (const a of avail) if (mayAttack(st, a, swarm) && !(a.isCmd && badDouble(st, a, blockersOf(st, swarm, a)))) plan[a.iid] = swarm;
  // a lethal swing beats everything: everyone who can attack goes, even if they block as well as they can
  for (const o of os.slice().sort((x, y) => threat(st, y) - threat(st, x))) {
    const all = attackers.filter(a => E.pt(st, a)[0] > 0 && mayAttack(st, a, o));
    const pl = st.players[o]; const free = all.filter(a => blockersOf(st, o, a).length === 0); const rest = all.filter(a => !free.includes(a)).map(a => dmgOf(st, a)).sort((x, y) => y - x);
    const nb = creatures(st, o).filter(b => !b.tapped).length; const sure = free.reduce((t, a) => t + dmgOf(st, a), 0);
    const cmd = free.find(a => a.isCmd && (pl.cmdDmg[a.iid] || 0) + dmgOf(st, a) >= 21);
    if (cmd) { plan[cmd.iid] = o; break; }
    if (sure >= pl.life) { for (const a of free) plan[a.iid] = o; break; }
    if (sure + rest.slice(nb).reduce((t, v) => t + v, 0) >= pl.life) {
      // send as few as it takes when someone else is left to hit back
      const go = [...free, ...all.filter(a => !free.includes(a)).sort((x, y) => dmgOf(st, y) - dmgOf(st, x))]; let use = go;
      if (os.length > 1) for (let n = 1; n <= go.length; n++) { const part = go.slice(0, n); const f = part.filter(a => free.includes(a)).reduce((t, a) => t + dmgOf(st, a), 0); const r = part.filter(a => !free.includes(a)).map(a => dmgOf(st, a)).sort((x, y) => y - x).slice(nb).reduce((t, v) => t + v, 0); if (f + r >= pl.life) { use = part; break; } }
      for (const a of use) plan[a.iid] = o; break;
    }
  }
  return plan;
}
// Attacking a player with Propaganda and the like costs mana per creature: pay for as many as it can, strongest first.
function payForAttack(st, p, atk) {
  const taxed = Object.keys(atk).filter(i => E.attackTaxFor(st, atk[i]).n > 0); if (!taxed.length) return { attacks: atk };
  const out = { ...atk }; const order = taxed.sort((a, b) => dmgOf(st, C(st, a)) - dmgOf(st, C(st, b)));
  for (;;) {
    const n = Object.keys(out).reduce((t, i) => t + E.attackTaxFor(st, out[i]).n, 0); if (!n) return { attacks: out };
    const was = []; for (const i of Object.keys(out)) { const c = C(st, i); if (!c.tapped) { was.push(c); c.tapped = true; } }
    let pay = null; try { pay = E.autoPay(st, p, parseCost(`{${n}}`), 0); } finally { was.forEach(c => { c.tapped = false; }); }
    if (pay) return { attacks: out, pay }; delete out[order.shift()];
  }
}

export function planBlocks(st, p) {
  const cb = st.combat; if (!cb) return {}; const S = style(st, p);
  const atks = Object.keys(cb.attackers).filter(i => +cb.attackers[i] === p && C(st, i)?.zone === 'battlefield').map(i => C(st, i));
  const avail = creatures(st, p).filter(b => !b.tapped);
  const blocks = {}; const used = new Set(); const val = c => cardValue(st, c);
  let incoming = atks.reduce((t, a) => t + dmgOf(st, a), 0);
  const life = st.players[p].life;
  const cmdLethal = a => a.isCmd && (st.players[p].cmdDmg[a.iid] || 0) + dmgOf(st, a) >= 21;
  const put = (a, bs) => { for (const b of bs) { blocks[b.iid] = a.iid; used.add(b.iid); } incoming -= E.kwOf(st, a).has('trample') ? Math.min(dmgOf(st, a), bs.reduce((t, b) => t + Math.max(0, E.pt(st, b)[1]), 0)) : dmgOf(st, a); };
  const left = [];
  for (const a of atks.slice().sort((x, y) => cmdLethal(y) - cmdLethal(x) || dmgOf(st, y) - dmgOf(st, x))) {
    if (/can't be blocked except by six/.test(def(a).text || '')) continue;
    if (E.kwOf(st, a).has('menace')) { left.push(a); continue; } // needs two blockers: see below
    const cands = avail.filter(b => !used.has(b.iid) && !A.blockProblem(st, b, a)).sort((x, y) => val(x) - val(y));
    const good = cands.find(b => kills(st, b, a) && survives(st, b, a));
    const trade = cands.find(b => kills(st, b, a) && val(a) * S.blockTrade >= val(b));
    const wall = cands.find(b => survives(st, b, a));
    const b = good || trade || wall || (cmdLethal(a) ? cands[0] : null);
    if (b) put(a, [b]); else left.push(a);
  }
  // two blockers on one attacker: worth it when they kill it and lose less than it's worth
  for (const a of left.slice()) {
    const menace = E.kwOf(st, a).has('menace'); if (E.kwOf(st, a).has('indestructible') && !menace) continue;
    const cands = avail.filter(b => !used.has(b.iid) && !A.blockProblem(st, b, a) && E.pt(st, b)[0] >= 0); let best = null, bestS = 0;
    for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
      const two = [cands[i], cands[j]]; if (survivesAll(st, a, two)) continue;
      // it can kill as many of ours as its damage covers, best first
      let dmg = E.pt(st, a)[0]; let loss = 0; for (const b of two.slice().sort((x, y) => val(y) - val(x))) { if (survives(st, b, a)) continue; const need = E.kwOf(st, a).has('deathtouch') ? 1 : Math.max(1, E.pt(st, b)[1] - (b.damage || 0)); if (dmg >= need) { loss += val(b); dmg -= need; } }
      const s = val(a) * S.blockTrade - loss; if (s > bestS) { bestS = s; best = two; }
    }
    if (best) { put(a, best); left.splice(left.indexOf(a), 1); }
  }
  // still facing lethal: throw the cheapest creatures in the way
  for (const a of left) {
    if (incoming < life) break; const need = E.kwOf(st, a).has('menace') ? 2 : 1;
    const cands = avail.filter(b => !used.has(b.iid) && !A.blockProblem(st, b, a)).sort((x, y) => val(x) - val(y)); if (cands.length >= need) put(a, cands.slice(0, need));
  }
  return blocks;
}

// Double-blocked: deal damage first to the best blocker it can kill.
function damageOrder(st, p) {
  for (const [ai, order] of Object.entries(st.combat.blockOrder || {})) {
    const a = C(st, ai); if (!a || a.ctrl !== p || a.zone !== 'battlefield' || !order || order.length < 2) continue; const bl = order.map(i => C(st, i)).filter(b => b?.zone === 'battlefield'); const dt = E.kwOf(st, a).has('deathtouch'); const need = b => dt ? 1 : Math.max(1, E.pt(st, b)[1] - (b.damage || 0)); let left = E.pt(st, a)[0]; const first = [];
    for (const b of bl.slice().sort((x, y) => cardValue(st, y) - cardValue(st, x))) if (need(b) <= left && !E.kwOf(st, b).has('indestructible')) { first.push(b); left -= need(b); }
    const want = [...first, ...bl.filter(b => !first.includes(b))].map(b => b.iid); if (want.join() !== order.join()) return { t: 'reorderBlockers', attacker: ai, order: want };
  }
  return null;
}
// a mistake in the optional extras must never stop the game: it just skips that idea
function safe(f) { try { return f(); } catch (e) { if (globalThis.__botErrors) globalThis.__botErrors.push(e); else console.error('computer idea failed', e); return null; } }

// ---------------------------------------------------------------- the next move for computer seat p
// Returns { a: action, kind } where kind sets the pace ('decide', 'pass', 'step', 'play', 'combat'), or null.
export function botMove(st, p, avoid) {
  if (!st.players[p] || st.players[p].lost || st.over) return null;
  if (st.phase !== 'play') { if (!st.players[p].kept) return { a: mulliganMove(st, p), kind: 'play' }; return null; }
  const d = A.currentDecision(st);
  if (d) { if (d.who !== p) return null; const v = answerDecision(st, p, d); return d.kind === 'announce' ? { a: { t: 'announce', id: d.itemId, ...v }, kind: 'decide' } : { a: { t: 'choose', v }, kind: 'decide' }; }
  if (st.stack.length) { if (st.passes[p]) return null; const r = safe(() => respondMove(st, p, avoid)); if (r) return { a: r, kind: 'play' }; return { a: { t: 'pass' }, kind: 'pass' }; }
  const step = st.turn.step;
  if (step === 'blockers' && st.combat && E.defenders(st).includes(p) && !st.combat.blocksDone[p]) { const d1 = safe(() => defendMove(st, p, avoid)); if (d1) return { a: d1, kind: 'play' }; return { a: { t: 'declareBlockers', blocks: planBlocks(st, p) }, kind: 'combat' }; }
  if (st.turn.active !== p) return null;
  const holds = Object.keys(st.holds || {}).map(Number).filter(i => i !== p && !st.players[i]?.lost);
  if (holds.length) return null; // someone asked the table to wait
  if (step === 'main1' || step === 'main2') {
    const land = landToPlay(st, p, avoid); if (land) return { a: { t: 'playLand', iid: land }, kind: 'play' };
    if (step === 'main1' && E.canRollPlanar(st, p) && E.planarRollCost(st) === 0) return { a: { t: 'planarRoll' }, kind: 'play' }; // the free roll
    const cast = castOptions(st, p, avoid)[0]; if (cast) return { a: castAct(cast), kind: 'play' };
    const fetch = fetchMove(st, p, avoid, step); if (fetch) return { a: fetch, kind: 'play' };
    const eq = equipMove(st, p, avoid); if (eq) return { a: eq, kind: 'play' };
    const ab = safe(() => abilityMove(st, p, avoid, step)) || safe(() => otherMove(st, p, avoid, step)); if (ab) return { a: ab, kind: 'play' };
    return { a: { t: 'next' }, kind: 'step' };
  }
  if (step === 'attackers' && st.combat && !st.combat.declared) return { a: { t: 'declareAttackers', ...payForAttack(st, p, withRequirements(st, p, planAttack(st, p))) }, kind: 'combat' };
  if (step === 'blockers' && st.combat) { if (E.defenders(st).some(x => !st.combat.blocksDone[x])) return null; const tr = safe(() => trickMove(st, p, avoid)); if (tr) return { a: tr, kind: 'play' }; const od = safe(() => damageOrder(st, p)); if (od) return { a: od, kind: 'decide' }; return { a: { t: 'next' }, kind: 'step' }; }
  return { a: { t: 'next' }, kind: 'step' };
}
// how long the computer waits before each kind of move, so people can follow along (ms)
export const PACE = { decide: 900, pass: 500, step: 650, play: 1100, combat: 1200 };
