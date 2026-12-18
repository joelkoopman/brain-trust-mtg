// The computer player. Given the game state and a computer seat, it picks that seat's next move (one action at a
// time), or null when the seat has nothing to do right now. It only reads state, so every client computes the same move.
import * as E from './engine.js';
import * as A from './auto.js';
import { def, isType, activatedAbilities, parseCost, shortName } from './cards.js';

export const isBot = (st, p) => !!st.players[p]?.bot;
export const botSeats = st => st.players.map((x, i) => (x.bot && !x.lost ? i : -1)).filter(i => i >= 0);
const C = (st, i) => st.cards[i];
const opps = (st, p) => E.alive(st).filter(i => i !== p);
const mine = (st, p, f = () => true) => st.bf.map(i => C(st, i)).filter(c => c && c.ctrl === p && f(c));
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
const HOSTILE = /destroy|exile|damage|deals?\b|fight|counter (?:target|which)|sacrifice|tap (?:target|which)|loses? .*life|-\d+\/-\d+|−|-X|gets? -|return .* to (?:its|their) owner|owner's (?:hand|library)|shuffle|into (?:its|their) library|top of (?:its|their)|bottom of|bounce|mill|infection|can't (?:block|attack)|loses all abilities|goad|steal|gain control|weakness|phases? out/i;
const dmgIn = txt => { const m = /(\d+) damage/i.exec(txt || ''); return m ? +m[1] : 0; };
function hostile(prompt, title) { return HOSTILE.test(prompt || '') || (!prompt && HOSTILE.test(title || '')); }

function pickTargets(st, p, g, taken, title, optional) {
  const prompt = g.prompt || '';
  let opts = g.options.filter(o => !taken.some(t => t.id === o.id && t.kind === o.kind));
  const want = Math.max(g.min, Math.min(g.max, 1));
  const host = hostile(prompt, title);
  const owner = o => o.kind === 'player' ? +o.id : o.kind === 'spell' ? (st.stack.find(s => s.id === o.id)?.ctrl) : C(st, o.id)?.ctrl;
  const dmg = dmgIn(prompt);
  const moveFrom = /counter/i.test(prompt) && /from which/i.test(prompt);
  const score = o => {
    const own = owner(o) === p;
    if (moveFrom) { const c = C(st, o.id); if (!c || !own) return -999; const [, t] = E.pt(st, c); return t - 1 - (c.damage || 0) >= 1 ? 10 - cardValue(st, c) * 0.1 : -999; }
    if (o.kind === 'player') { const pl = st.players[+o.id]; if (host) return own ? -100 : threat(st, +o.id) + (dmg && pl.life <= dmg ? 100 : 0) + (40 - pl.life) * 0.2; return own ? 50 : -100 - threat(st, +o.id); } // a gift goes to an opponent only when it must
    if (o.kind === 'spell') return host ? (own ? -100 : 20) : (own ? 20 : -100);
    const c = C(st, o.id); if (!c) return -999; const v = cardValue(st, c);
    if (host) {
      if (own) return -v - 50;
      let s = v; if (dmg && E.isCreature(st, c)) { const [, t] = E.pt(st, c); s += (t - c.damage <= dmg) ? 20 : -15; }
      if (c.zone === 'graveyard') s = v; // graveyard targets: just the best card
      return s;
    }
    if (c.zone === 'graveyard') return own ? v + 10 : v; // reanimation and the like: the best card, ours first
    return own ? v + 10 : -v - 10;
  };
  opts = opts.slice().sort((a, b) => score(b) - score(a));
  const good = opts.filter(o => score(o) > -40);
  const pickN = g.max > 1 && !host ? Math.min(g.max, good.length) : want;
  if (optional && good.length < g.min) return [];
  let chosen = (good.length >= g.min ? good : opts).slice(0, Math.max(g.min, Math.min(pickN, good.length)));
  if (chosen.length < g.min) chosen = opts.slice(0, g.min);
  return chosen.map(o => ({ kind: o.kind, id: o.id }));
}

function leastValuable(st, ids, n) { return ids.slice().sort((a, b) => cardValue(st, C(st, a)) - cardValue(st, C(st, b))).slice(0, n); }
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
function untappedMana(st, p) { try { return E.manaSources(st, p).reduce((t, s) => t + (s.amount || 1), 0) + Object.values(st.players[p].pool || {}).reduce((t, v) => t + v, 0); } catch { return 0; } }

export function answerDecision(st, p, d) {
  const s = d.spec || {};
  if (d.kind === 'announce') {
    if (s.type === 'targets') {
      const taken = []; const tg = s.groups.map(g => { const ex = g.distinct != null ? (taken[g.distinct] || []) : []; const r = pickTargets(st, p, g, ex, d.title, s.optional); taken.push(r); return r; });
      if (s.optional && s.groups.some((g, i) => tg[i].length < Math.min(g.min, g.options.length))) return { tg: s.groups.map(() => []) }; // a "may" we'd rather skip
      return { tg };
    }
    if (s.type === 'mode') return { mode: s.options.slice(0, Math.max(1, s.min)).map(o => o.v) };
    if (s.type === 'cards') return { cost: leastValuable(st, s.options, s.min) };
    if (s.type === 'pick') return { cost: s.options[0].v };
    return {};
  }
  const prompt = s.prompt || '';
  if (s.type === 'yesno') {
    if (/(?:let|give) .* control|gain control of .*\?|pay \d+ life|lose \d+ life\b(?! instead)/i.test(prompt)) return false;
    if (/sacrifice a creature\? \(if you don't, you lose (\d+)/i.test(prompt)) { const n = +/lose (\d+)/i.exec(prompt)[1]; return n >= 4 && creatures(st, p).some(c => c.token || cardValue(st, c) < 4); }
    return true;
  }
  if (s.type === 'cards') {
    const ids = s.options || []; const min = s.min || 0, max = s.max ?? ids.length;
    const optsMine = ids.every(i => { const c = C(st, i); return c && (c.zone === 'battlefield' ? c.ctrl === p : c.owner === p); });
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
  if (s.type === 'arrange') return { top: s.cards };
  return null;
}

// ---------------------------------------------------------------- mulligans
function mulliganMove(st, p) {
  const pl = st.players[p]; const hand = st.z[p].hand;
  const lands = hand.filter(i => isType(def(C(st, i)), 'Land')).length;
  const free = st.players.length >= 3 ? 1 : 0; const need = Math.max(0, pl.mull - free);
  const keepable = pl.mull >= 2 || (lands >= 2 && lands <= 5) || (pl.mull >= 1 && lands >= 1 && lands <= 6);
  if (!keepable) return { t: 'mulligan' };
  // bottom: extra lands beyond four first, then the most expensive spells
  const ranked = hand.slice().sort((a, b) => { const da = def(C(st, a)), db = def(C(st, b)); const la = isType(da, 'Land'), lb = isType(db, 'Land');
    const sa = la ? (lands > 4 ? 100 : -100) : (da.cmc || 0) * 10, sb = lb ? (lands > 4 ? 100 : -100) : (db.cmc || 0) * 10; return sb - sa; });
  return { t: 'keep', bottom: ranked.slice(0, need) };
}

// ---------------------------------------------------------------- casting
const WIPE = /destroy all|exile all|each creature|all creatures get -|deals? \d+ damage to each creature|deals? X damage to each creature|return all/i;
const SELF_ONLY_INSTANT = /^(?:Target creature (?:you control )?gets \+|Counter target)/m;
function castOptions(st, p, avoid) {
  const out = []; const pl = st.players[p];
  const sorceryOk = st.turn.active === p && ['main1', 'main2'].includes(st.turn.step) && !st.stack.length;
  for (const iid of [...st.z[p].hand, ...st.z[p].command]) {
    const c = C(st, iid); const d = def(c); if (!d || isType(d, 'Land') || avoid?.has(iid)) continue;
    const instant = /Instant/.test(d.type || '') || (d.kw || []).includes('Flash');
    if (!sorceryOk && !instant) continue;
    if (instant && SELF_ONLY_INSTANT.test(d.text || '')) continue; // tricks and counterspells: held for later versions
    if (/^Add \{/m.test(d.text || '') && !E.isCreature(st, c) && !/Creature/.test(d.type || '')) continue; // rituals: not worth it without a plan for the mana
    let cost; try { cost = E.spellCost(st, p, c, {}); } catch { continue; }
    let x = 0;
    if (cost.X) { const avail = untappedMana(st, p) - (cost.generic + cost.W + cost.U + cost.B + cost.R + cost.G + cost.C); x = Math.max(0, Math.floor(avail / Math.max(1, cost.X))); if (x < 1) continue; }
    const pay = E.autoPay(st, p, cost, x, 0); if (!pay) continue;
    if (A.targetProblem(st, p, c, {})) continue;
    let score = (d.cmc || 0) + x + (c.isCmd ? 4 : 0) + (E.isCreature(st, c) || /Creature/.test(d.type || '') ? 2 : 0);
    const txt = d.text || '';
    if (/search your library for .*land/i.test(txt)) score += 3 - Math.min(3, Math.floor(mine(st, p, E.isLand).length / 3));
    if (WIPE.test(txt)) { const me = creatures(st, p).reduce((t, c) => t + cardValue(st, c), 0); const them = opps(st, p).reduce((t, o) => t + creatures(st, o).reduce((u, c) => u + cardValue(st, c), 0), 0); if (them < me + 8) continue; score += 4; }
    if (st.turn.step === 'main1' && E.isCreature(st, c) === false && /Creature/.test(d.type || '') && !(d.kw || []).includes('Haste')) score -= 0.5; // creatures are fine either main phase
    out.push({ iid, x, pay, score });
  }
  return out.sort((a, b) => b.score - a.score);
}
function landToPlay(st, p, avoid) {
  const pl = st.players[p]; if (st.turn.active !== p || !['main1', 'main2'].includes(st.turn.step) || st.stack.length || pl.landDrops >= E.landLimit(st, p)) return null;
  const lands = st.z[p].hand.filter(i => isType(def(C(st, i)), 'Land') && !avoid?.has(i)); if (!lands.length) return null;
  const need = new Set(st.z[p].hand.flatMap(i => def(C(st, i)).colors || []));
  const score = i => { const d = def(C(st, i)); const t = d.text || ''; let s = 0; if (/enters (?:the battlefield )?tapped/i.test(t)) s -= 2; for (const k of d.produces || []) if (need.has(k)) s += 1; if (/Basic/.test(d.type || '')) s += 0.5; return s; };
  return lands.sort((a, b) => score(b) - score(a))[0];
}
function equipMove(st, p, avoid) {
  const crs = creatures(st, p); if (!crs.length) return null;
  for (const eq of mine(st, p, c => /Equipment/.test(def(c).type || ''))) {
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
// ---------------------------------------------------------------- combat
function canAttack(st, c) { if (c.tapped || !E.isCreature(st, c)) return false; const k = E.kwOf(st, c); if (k.has('defender') || /can't attack/i.test(def(c).text || '') && !/can't attack you/i.test(def(c).text || '')) return false; return !c.sick || k.has('haste'); }
function blockersOf(st, o, attacker) { return creatures(st, o).filter(b => !b.tapped && !A.blockProblem(st, b, attacker)); }
function survives(st, a, b) { // does a survive being blocked by / blocking b?
  const ka = E.kwOf(st, a), kb = E.kwOf(st, b); const [, ta] = E.pt(st, a); const [pb] = E.pt(st, b);
  if (ka.has('indestructible')) return true; if (pb <= 0) return true;
  if (kb.has('deathtouch')) return false;
  if ((ka.has('first strike') || ka.has('double strike')) && !kb.has('first strike') && !kb.has('double strike') && kills(st, a, b)) return true;
  return pb < ta - (a.damage || 0);
}
function kills(st, a, b) { const ka = E.kwOf(st, a), kb = E.kwOf(st, b); const [pa] = E.pt(st, a); const [, tb] = E.pt(st, b); if (kb.has('indestructible') || pa <= 0) return false; if (ka.has('deathtouch')) return true; return pa * (ka.has('double strike') ? 2 : 1) >= tb - (b.damage || 0); }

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
export function planAttack(st, p) {
  const attackers = creatures(st, p).filter(c => canAttack(st, c)); const os = opps(st, p);
  if (!attackers.length || !os.length) return {};
  const myLife = st.players[p].life;
  // what could hit us back next turn
  const incoming = os.reduce((t, o) => t + creatures(st, o).reduce((u, c) => u + Math.max(0, E.pt(st, c)[0]), 0), 0);
  const plan = {}; const keep = new Set(); const late = st.turn.n >= 4 * os.length + 1; // after about four rounds, even trades are fine
  if (incoming >= myLife * 0.6) { // keep the sturdiest non-vigilant creatures home
    const home = attackers.filter(c => !E.kwOf(st, c).has('vigilance')).sort((a, b) => E.pt(st, b)[1] - E.pt(st, a)[1]);
    let covered = 0; for (const c of home) { if (incoming - covered < myLife * 0.5) break; keep.add(c.iid); covered += Math.max(1, E.pt(st, c)[0]); }
  }
  // who to hit: the opponent we can hurt most cheaply, leaning toward the leader and the nearly dead
  const targetScore = o => { const pl = st.players[o]; return threat(st, o) * 0.5 + (40 - pl.life) * 0.4 - creatures(st, o).filter(b => !b.tapped).length * 1.5; };
  for (const a of attackers) {
    if (keep.has(a.iid)) continue;
    let best = null, bestS = -1e9;
    for (const o of os) {
      const bl = blockersOf(st, o, a);
      const safe = bl.every(b => survives(st, a, b) || (kills(st, a, b) && (late || cardValue(st, b) >= cardValue(st, a))));
      const evasive = bl.length === 0;
      if (!safe && !evasive) continue;
      const s = targetScore(o) + (evasive ? 3 : 0) + (Object.values(plan).filter(x => x === o).length ? 1 : 0);
      if (s > bestS) { bestS = s; best = o; }
    }
    if (best != null && E.pt(st, a)[0] > 0) plan[a.iid] = best;
  }
  // swarm: when we have clearly more attackers than someone has blockers, send everyone at them
  const avail = attackers.filter(a => !keep.has(a.iid) && E.pt(st, a)[0] > 0);
  let swarm = null, swarmDmg = 0;
  for (const o of os) {
    const nb = creatures(st, o).filter(b => !b.tapped).length;
    if (avail.length < nb + 2) continue;
    const pows = avail.map(a => E.pt(st, a)[0] * (E.kwOf(st, a).has('double strike') ? 2 : 1)).sort((x, y) => y - x);
    const through = pows.slice(nb).reduce((t, v) => t + v, 0); // assume they block our biggest
    if (through >= 5 && through - st.players[o].life * 0.01 > swarmDmg) { swarm = o; swarmDmg = through; }
  }
  if (swarm != null) for (const a of avail) plan[a.iid] = swarm;
  // a lethal swing on one opponent beats spreading out
  for (const o of os) { const pl = st.players[o]; const pw = attackers.filter(a => !keep.has(a.iid) && blockersOf(st, o, a).length === 0).reduce((t, a) => t + E.pt(st, a)[0] * (E.kwOf(st, a).has('double strike') ? 2 : 1), 0); if (pw >= pl.life) { for (const a of attackers) if (!keep.has(a.iid) && blockersOf(st, o, a).length === 0) plan[a.iid] = o; break; } }
  return plan;
}

export function planBlocks(st, p) {
  const cb = st.combat; if (!cb) return {};
  const atks = Object.keys(cb.attackers).filter(i => +cb.attackers[i] === p && C(st, i)?.zone === 'battlefield').map(i => C(st, i));
  const avail = creatures(st, p).filter(b => !b.tapped);
  const blocks = {}; const used = new Set();
  const dmgOf = a => Math.max(0, E.pt(st, a)[0]) * (E.kwOf(st, a).has('double strike') ? 2 : 1);
  let incoming = atks.reduce((t, a) => t + dmgOf(a), 0);
  const life = st.players[p].life;
  for (const a of atks.slice().sort((x, y) => dmgOf(y) - dmgOf(x))) {
    if (E.kwOf(st, a).has('menace')) continue; // a lone blocker isn't allowed; double blocks are for a later version
    const cands = avail.filter(b => !used.has(b.iid) && !A.blockProblem(st, b, a));
    const good = cands.filter(b => kills(st, b, a) && survives(st, b, a)).sort((x, y) => cardValue(st, x) - cardValue(st, y))[0];
    const trade = cands.filter(b => kills(st, b, a) && cardValue(st, a) >= cardValue(st, b)).sort((x, y) => cardValue(st, x) - cardValue(st, y))[0];
    const wall = cands.filter(b => survives(st, b, a)).sort((x, y) => cardValue(st, x) - cardValue(st, y))[0];
    let b = good || trade || wall || null;
    if (!b && incoming >= life) b = cands.sort((x, y) => cardValue(st, x) - cardValue(st, y))[0] || null; // chump to stay alive
    if (b) { blocks[b.iid] = a.iid; used.add(b.iid); incoming -= E.kwOf(st, a).has('trample') ? Math.min(dmgOf(a), Math.max(0, E.pt(st, b)[1])) : dmgOf(a); }
  }
  return blocks;
}

// ---------------------------------------------------------------- the next move for computer seat p
// Returns { a: action, kind } where kind sets the pace ('decide', 'pass', 'step', 'play', 'combat'), or null.
export function botMove(st, p, avoid) {
  if (!st.players[p] || st.players[p].lost || st.over) return null;
  if (st.phase !== 'play') { if (!st.players[p].kept) return { a: mulliganMove(st, p), kind: 'play' }; return null; }
  const d = A.currentDecision(st);
  if (d) { if (d.who !== p) return null; const v = answerDecision(st, p, d); return d.kind === 'announce' ? { a: { t: 'announce', id: d.itemId, ...v }, kind: 'decide' } : { a: { t: 'choose', v }, kind: 'decide' }; }
  if (st.stack.length) { if (st.passes[p]) return null; return { a: { t: 'pass' }, kind: 'pass' }; }
  const step = st.turn.step;
  if (step === 'blockers' && st.combat && E.defenders(st).includes(p) && !st.combat.blocksDone[p]) return { a: { t: 'declareBlockers', blocks: planBlocks(st, p) }, kind: 'combat' };
  if (st.turn.active !== p) return null;
  const holds = Object.keys(st.holds || {}).map(Number).filter(i => i !== p && !st.players[i]?.lost);
  if (holds.length) return null; // someone asked the table to wait
  if (step === 'main1' || step === 'main2') {
    const land = landToPlay(st, p, avoid); if (land) return { a: { t: 'playLand', iid: land }, kind: 'play' };
    if (step === 'main1' && E.canRollPlanar(st, p) && E.planarRollCost(st) === 0) return { a: { t: 'planarRoll' }, kind: 'play' }; // the free roll
    const cast = castOptions(st, p, avoid)[0]; if (cast) return { a: { t: 'cast', iid: cast.iid, x: cast.x || undefined, pay: cast.pay }, kind: 'play' };
    const fetch = fetchMove(st, p, avoid, step); if (fetch) return { a: fetch, kind: 'play' };
    const eq = equipMove(st, p, avoid); if (eq) return { a: eq, kind: 'play' };
    return { a: { t: 'next' }, kind: 'step' };
  }
  if (step === 'attackers' && st.combat && !st.combat.declared) return { a: { t: 'declareAttackers', attacks: withRequirements(st, p, planAttack(st, p)) }, kind: 'combat' };
  if (step === 'blockers' && st.combat) { if (E.defenders(st).some(x => !st.combat.blocksDone[x])) return null; return { a: { t: 'next' }, kind: 'step' }; }
  return { a: { t: 'next' }, kind: 'step' };
}
// how long the computer waits before each kind of move, so people can follow along (ms)
export const PACE = { decide: 900, pass: 500, step: 650, play: 1100, combat: 1200 };
