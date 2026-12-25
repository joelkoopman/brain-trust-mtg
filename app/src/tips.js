// Tips: things on the board a player might miss, worked out from the rules (no AI). Only the player they're for sees them,
// and they never use anything that player couldn't know (opponents' hands and libraries stay out of it).
import * as E from './engine.js';
import * as A from './auto.js';
import { def, isType, shortName, triggers } from './cards.js';
import { castWorks, castLocked, mayAttack, usableAbilities, untappedMana, manaPartOf, myMain } from './able.js';
import { WAITS, WIPES, MODAL_WIPES } from './bot.js';

const C = (st, i) => st.cards[i];
const crs = (st, p) => st.bf.map(i => C(st, i)).filter(c => c && c.ctrl === p && E.isCreature(st, c));
const nm = c => shortName(def(c).name);
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
const dmg = (st, c) => Math.max(0, E.pt(st, c)[0]) * (E.kwOf(st, c).has('double strike') ? 2 : 1);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export function canAttackNow(st, c) {
  if (c.tapped || !E.isCreature(st, c)) return false; const k = E.kwOf(st, c); const t = def(c).text || '';
  if (k.has('defender') || k.has("can't attack") || (/can't attack/i.test(t) && !/can't attack you/i.test(t))) return false;
  if (st.bf.some(x => { const e = C(st, x); return e?.attachedTo === c.iid && /can't attack/.test(def(e).text || ''); })) return false;
  return !c.sick || k.has('haste');
}
let memo = new Map(); // who can block whom, remembered while one set of tips is worked out
const canBlock = (st, b, a) => { const k = b.iid + '>' + a.iid; let v = memo.get(k); if (v === undefined) memo.set(k, v = !A.blockProblem(st, b, a)); return v; };
const blockers = (st, o, a, pool) => (pool || crs(st, o).filter(b => !b.tapped)).filter(b => canBlock(st, b, a));
// Damage that gets through to player o from these attackers when o blocks as well as possible with the given blockers:
// what can't be blocked, plus what's left after the biggest blockable ones are blocked.
function through(st, atk, o, pool) {
  atk = atk.filter(a => mayAttack(st, a, o));
  const bs = pool || crs(st, o).filter(b => !b.tapped); let free = 0; const rest = [];
  for (const a of atk) { const n = blockers(st, o, a, bs).length; const need = E.kwOf(st, a).has('menace') ? 2 : 1; if (n < need) free += dmg(st, a); else rest.push(dmg(st, a)); }
  rest.sort((x, y) => y - x); return { free, total: free + rest.slice(bs.length).reduce((t, v) => t + v, 0) };
}
// A copy of the game to try something on. The log and history aren't needed, so they're left out.
function sandbox(st) { const log = st.log; st.log = []; try { const s = structuredClone(st); s.quick = false; return s; } finally { st.log = log; } }
// Which of p's permanents would trigger if this card were played now, from casting it or from it entering?
function triggersFrom(st, p, c, prep) {
  const land = isType(def(c), 'Land'); const found = new Set();
  const look = f => { try { const s = sandbox(st); if (prep) prep(s); const was = new Set(s.stack.map(x => x.id)); f(s); for (const x of s.stack) if (x.kind === 'trigger' && x.ctrl === p && !was.has(x.id) && x.iid && x.iid !== c.iid && s.cards[x.iid]?.zone === 'battlefield') found.add(x.iid); } catch { } };
  if (land) look(s => E.apply(s, { t: 'playLand', p, iid: c.iid, seed: 1 }));
  else { look(s => E.apply(s, { t: 'cast', p, iid: c.iid, seed: 1 })); if (!/^(?:Instant|Sorcery)/.test(def(c).type || '')) look(s => E.move(s, c.iid, 'battlefield', { ctrl: p })); }
  return [...found];
}
const CAST_EVENTS = /^(?:cast(?:Any|Noncreature|InstantSorcery|Historic|Second|White|Black|Artifact|BigCreature)|anyCast|landfall|creatureEnters|artifactEnters|legendaryEnters|equipmentEnters)$/;

// Returns tips, most important first: { key, text, iids (cards to outline), level: 'big' | undefined }
// attacks: the attackers the player has picked so far but not declared ({iid: player}), if any.
export function tipsFor(st, me, { attacks = null, deep = true } = {}) {
  memo = new Map(); const out = []; if (me < 0 || st.phase !== 'play' || st.over || !st.players[me] || st.players[me].lost) return out;
  if (A.currentDecision(st)) return out; // a question is already on screen
  const add = (key, text, iids = [], level) => out.push({ key, text, iids, level });
  const pl = st.players[me]; const mine = st.turn.active === me; const step = st.turn.step; const os = E.alive(st).filter(i => i !== me); const T = st.turn.n;
  const hand = st.z[me].hand.map(i => C(st, i)); const castable = [...hand, ...st.z[me].command.map(i => C(st, i))].filter(c => !isType(def(c), 'Land') && !WAITS.has(def(c).name) && castWorks(st, me, c) && (!/\{X\}/.test(def(c).cost || '') || untappedMana(st, me) >= (def(c).cmc || 0) + (def(c).cost.match(/\{X\}/g) || []).length)); // not the ones you'd hold for the right moment
  const wipes = c => WIPES[def(c).name] || MODAL_WIPES.has(def(c).name) || ['Fell the Mighty', 'Mandate of Abaddon'].includes(def(c).name);

  // someone's spell is waiting and it can be answered
  if (st.stack.length) {
    const top = st.stack[st.stack.length - 1];
    const td = top.kind === 'spell' ? def(C(st, top.iid)) || {} : null; const atMe = (top.tg || []).flat().some(x => x && (x.kind === 'player' ? +x.id === me : C(st, x.id)?.ctrl === me)) || (td && wipes(C(st, top.iid)));
    if (top.ctrl != null && top.ctrl !== me && !st.passes[me] && st.auto && !castLocked(st, me) && (atMe || (td && (td.cmc || 0) + (top.x || 0) >= 4)) && !/can't be countered/.test(td?.text || '')) for (const c of hand) {
      const d = def(c); const adv = d.layout === 'adventure' && d.faces && /Counter target/.test(d.faces[1].oracle_text || ''); if (!adv && !/Counter target/i.test(d.text || '')) continue;
      let pay = null; try { pay = E.autoPay(st, me, E.spellCost(st, me, c, adv ? { face: 1 } : {}), 0); } catch { } if (!pay) continue;
      const g = A.targetOptions(st, me, c, adv ? { face: 1 } : /When this creature enters, counter/.test(d.text || '') ? { key: 'etb' } : {});
      if (g ? g[0].options.some(o => o.id === top.id) : (top.kind === 'spell' && A.probeModes(st, me, c)?.length)) add('counter:' + top.id, `You can counter ${shortName(top.label || top.src)} with ${adv ? d.faces[1].name : nm(c)}.`, [c.iid]);
    }
    return out;
  }

  // being attacked
  if (step === 'blockers' && st.combat && E.defenders(st).includes(me) && !st.combat.blocksDone[me]) {
    const at = Object.keys(st.combat.attackers).filter(i => +st.combat.attackers[i] === me).map(i => C(st, i)).filter(c => c?.zone === 'battlefield'); const inc = at.reduce((t, a) => t + dmg(st, a), 0);
    const cmd = at.find(a => a.isCmd && (pl.cmdDmg[a.iid] || 0) + dmg(st, a) >= 21);
    if (inc >= pl.life) add('block:' + T, `${inc} damage is coming and you're at ${pl.life}. Block enough to survive.`, [], 'big');
    else if (cmd) add('blockcmd:' + T, `Block ${nm(cmd)}: this hit would bring you to 21 commander damage, which knocks you out.`, [cmd.iid], 'big');
    const pw = crs(st, me).filter(c => !c.tapped).reduce((s, c) => s + Math.max(0, E.pt(st, c)[0]), 0);
    for (const i of st.bf) { const v = C(st, i); const m = v.ctrl === me && !v.tapped && !E.isCreature(st, v) && /Vehicle/.test(def(v).type || '') && /^Crew (\d+)/m.exec(def(v).text || ''); if (m && +m[1] <= pw) { add(`crew:${T}:${i}`, `You can crew ${nm(v)} (tap creatures with ${m[1]} total power) and block with it.`, [i]); break; } }
    return out;
  }
  if (!mine) return out;
  const before = ['upkeep', 'draw', 'main1', 'combat'].includes(step) || (step === 'attackers' && st.combat && !st.combat.declared);

  if (before && step !== 'upkeep' && step !== 'draw') {
    const atk = crs(st, me).filter(c => canAttackNow(st, c) && dmg(st, c) > 0);
    for (const o of os) {
      if (E.attackTaxFor(st, o).n) continue; const q = st.players[o]; const t = through(st, atk, o); const nb = crs(st, o).filter(b => !b.tapped).length;
      const free = atk.filter(a => mayAttack(st, a, o) && blockers(st, o, a).length < (E.kwOf(st, a).has('menace') ? 2 : 1)); const cmd = free.find(a => a.isCmd && (q.cmdDmg[a.iid] || 0) + dmg(st, a) >= 21);
      if (cmd) add(`lethal:${T}:${o}`, `${nm(cmd)} can knock ${q.name} out: nobody there can block it, and the hit reaches 21 commander damage.`, [cmd.iid], 'big');
      else if (t.free >= q.life) add(`lethal:${T}:${o}`, `You have enough to knock ${q.name} out: ${t.free} damage they can't block, and they're at ${q.life}.`, free.map(c => c.iid), 'big');
      else if (t.total >= q.life) add(`lethal:${T}:${o}`, `Attacking ${q.name} with everything should knock them out: about ${t.total} damage gets past ${plural(nb, 'blocker')}, and they're at ${q.life}.`, atk.map(c => c.iid), 'big');
    }
    // who could knock you out on their next turn, given what stays home to block
    const going = attacks && Object.keys(attacks).length ? new Set(Object.keys(attacks)) : null;
    const home = crs(st, me).filter(c => (!going || !going.has(c.iid) || E.kwOf(st, c).has('vigilance')) && (!c.tapped));
    if (!out.some(t => t.level === 'big')) for (const o of os) {
      const theirs = crs(st, o).filter(c => dmg(st, c) > 0 && !/Defender/.test(def(c).text || '')); if (!theirs.length) continue;
      const t = through(st, theirs, me, home); if (t.total < pl.life) continue; const all = through(st, theirs, me, crs(st, me)).total >= pl.life;
      if (going) add(`danger:${T}:${o}:a`, `If those attack, ${st.players[o].name} can hit you for about ${t.total} next turn, and you're at ${pl.life}.${all ? '' : ' Keeping some home to block would stop that.'}`, [], 'big');
      else add(`danger:${T}:${o}`, `${st.players[o].name} could knock you out next turn: about ${t.total} damage gets past your blockers, and you're at ${pl.life}.`, [], 'big');
    }
  }

  const main = myMain(st, me); const mana = main ? untappedMana(st, me) : 0;
  if (main && deep && st.auto) {
    const land = pl.landDrops < E.landLimit(st, me) ? hand.find(c => isType(def(c), 'Land')) : null;
    const cost = c => { try { const k = E.spellCost(st, me, c); return k.generic + k.W + k.U + k.B + k.R + k.G + k.C + (k.X ? 1 : 0); } catch { return 99; } };
    const plays = [...castable.filter(c => !wipes(c)).slice(0, 6), ...(land ? [land] : [])];
    // play this one first, so it sees the others
    const first = castable.filter(c => !/^(?:Instant|Sorcery)/.test(def(c).type || '') && triggers(def(c)).some(t => CAST_EVENTS.test(t.ev))).slice(0, 3);
    for (const y of first) {
      const seen = plays.filter(z => z !== y && (z === land || cost(z) + cost(y) <= mana) && triggersFrom(st, me, z, s => { E.move(s, y.iid, 'battlefield', { ctrl: me, quiet: true }); s.stack = []; }).includes(y.iid));
      if (seen.length) { add(`first:${T}:${y.iid}`, `Cast ${nm(y)} before you play ${list(seen.slice(0, 2).map(nm))}, so its ability triggers.`, [y.iid]); break; }
    }
    // casting this sets off something already on the battlefield
    let best = null; for (const z of plays) { const tr = triggersFrom(st, me, z); if (tr.length && (!best || tr.length > best.tr.length)) best = { z, tr }; }
    if (best) add(`trig:${best.z.iid}`, `${best.z === land ? 'Playing' : 'Casting'} ${nm(best.z)} triggers ${list([...new Set(best.tr.map(i => nm(C(st, i))))].slice(0, 3))}.`, [best.z.iid, ...best.tr]);
  }
  if (main) {
    const limit = E.landLimit(st, me); const ls = hand.filter(c => isType(def(c), 'Land'));
    // in the first main phase only once there's nothing else to cast: that's when people move on and forget
    if (pl.landDrops < limit && ls.length && (step === 'main2' || !castable.length)) add('land:' + T + (limit === Infinity ? ':' + ls.length : ''), limit === Infinity ? `On Naya you can play any number of lands each turn. You have ${ls.length} more in hand.` : `You haven't played a land this turn.`, ls.map(c => c.iid));
    if (step === 'main2') {
      if (castable.length) add('cast:' + T + ':' + castable[0].iid, `You have ${mana} mana left and can still cast ${list(castable.slice(0, 2).map(nm))}.`, castable.slice(0, 2).map(c => c.iid));
      const fore = mana >= 2 && !castable.length ? hand.find(c => /^Foretell /m.test(def(c).text || '')) : null; if (fore) add(`foretell:${T}`, `You can foretell ${nm(fore)} for {2} now and cast it on a later turn.`, [fore.iid]);
    }
    const eqs = st.bf.map(i => C(st, i)).filter(c => c.ctrl === me && /Equipment/.test(def(c).type || '') && !c.attachedTo && usableAbilities(st, me, c).length); const sh = eqs.find(c => /\bshroud\b/.test(def(c).text || ''));
    if (sh && eqs.length > 1) add(`shroud:${sh.iid}`, `Put ${nm(sh)} on last: a creature with shroud can't be equipped with anything else.`, [sh.iid]);
  }
  if (main) {
    const use = []; for (const i of st.bf) { const c = C(st, i); if (c.ctrl !== me) continue; for (const { ab } of usableAbilities(st, me, c)) { if (ab.keyword || /Sacrifice|Exile |Pay \d+ life|Discard|Remove/.test(ab.cost || '')) continue; if (step === 'main1' && !/Activate only as a sorcery|attack|blocked|haste|gets \+/i.test(ab.text || '')) continue; use.push({ c, ab }); break; } }
    if (use.length) { const u = use[0]; const cost = manaPartOf(u.ab.cost); add(`use:${T}:${u.c.iid}`, `${nm(u.c)} has an ability you can still use${cost ? ` (${cost})` : ''}: ${(u.ab.effect || u.ab.text).replace(/\s*Activate only.*$/, '').split('. ')[0].replace(/\.$/, '')}.`, [u.c.iid]); }
  }
  if (step === 'attackers' && st.combat && !st.combat.declared) {
    const picked = attacks || {}; const can = crs(st, me).filter(c => canAttackNow(st, c) && dmg(st, c) > 0); const atk = can.filter(c => picked[c.iid] == null);
    // a deathtouch blocker facing something you'd hate to lose
    for (const a of can.filter(c => c.isCmd || E.pt(st, c)[0] >= 6)) { const o = picked[a.iid]; const t = (o != null ? [+o] : os).flatMap(q => blockers(st, q, a)).find(b => E.kwOf(st, b).has('deathtouch') && !E.kwOf(st, a).has('indestructible')); if (t) { add(`dt:${T}:${a.iid}:${t.iid}`, `${st.players[t.ctrl].name}'s ${nm(t)} has deathtouch and can block ${nm(a)}.`, [a.iid, t.iid]); break; } }
    for (const o of os) { const c = can.find(a => a.isCmd && mayAttack(st, a, o) && (st.players[o].cmdDmg[a.iid] || 0) > 0 && (st.players[o].cmdDmg[a.iid] || 0) + dmg(st, a) >= 21 && blockers(st, o, a).length); if (c) add(`cmd21:${T}:${o}`, `One more hit from ${nm(c)} knocks ${st.players[o].name} out (${st.players[o].cmdDmg[c.iid]} of 21 commander damage so far, and it hits for ${dmg(st, c)}).`, [c.iid]); }
    const wide = os.filter(o => !E.attackTaxFor(st, o).n && !crs(st, o).some(b => !b.tapped)).map(o => [o, atk.filter(a => mayAttack(st, a, o)).reduce((s, a) => s + dmg(st, a), 0)]).sort((x, y) => y[1] - x[1])[0];
    if (wide && wide[1] > 0) add(`open:${T}:${wide[0]}`, `${st.players[wide[0]].name} has no untapped creatures. You can hit them for up to ${wide[1]}.`, []);
    else { const f = atk.filter(a => dmg(st, a) >= 4).map(a => ({ a, os: os.filter(o => mayAttack(st, a, o) && blockers(st, o, a).length < (E.kwOf(st, a).has('menace') ? 2 : 1)) })).filter(x => x.os.length).sort((x, y) => dmg(st, y.a) - dmg(st, x.a))[0];
      if (f) add(`free:${T}:${f.a.iid}`, `${f.os.length === os.length && os.length > 1 ? 'Nobody can' : f.os.length > 1 ? `${list(f.os.map(o => st.players[o].name))} can't` : `${st.players[f.os[0]].name} can't`} block ${nm(f.a)} right now (${dmg(st, f.a)} damage).`, [f.a.iid]); }
    const mon = os.find(o => st.players[o].monarch); if (mon != null && atk.some(a => !blockers(st, mon, a).length)) add(`monarch:${T}`, `${st.players[mon].name} is the monarch. Hit them with a creature and you take it (an extra card each turn).`);
  }
  return out;
}
