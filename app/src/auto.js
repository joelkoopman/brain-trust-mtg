// Card automation (version 2). Card scripts run when spells and abilities resolve.
// Every choice a player makes is an action in the log, so undo and rewind keep working:
//  - "announce" actions pick modes, pay special costs and choose targets as an item goes on the stack;
//  - "choose" actions answer questions asked while an item resolves. The resolution is re-run from a
//    snapshot with all answers so far, so a script is plain code that calls ctx.ask(...) when it needs input.
import { DB, def, isType, shortName, activatedAbilities, parseCost } from './cards.js';
import * as E from './engine.js';
import { SCRIPTS } from './scripts.js';

class Pause { constructor(who, spec) { this.who = who; this.spec = spec; } }

// ---------------------------------------------------------------- lookup
export function getScript(it) { if (!it || !it.sc) return null; const s = SCRIPTS[it.sc.card]; return s ? s[it.sc.key] || null : null; }
export function hasScript(name, key) { return !!(SCRIPTS[name] && SCRIPTS[name][key]); }
export function cardIsScripted(name) { return !!SCRIPTS[name]; }
// Casting is automatic only if the script also knows what an Aura enchants; otherwise the cast dialog lets you pick it.
export function castIsScripted(name, d) { const S = SCRIPTS[name]; if (!S) return false; return !(/\bAura\b/.test(d?.type || '') && !(S.enters && S.enters.aura)); }

function lkiOf(st, c) {
  if (!c) return null;
  const cr = c.zone === 'battlefield' && E.isCreature(st, c);
  return { counters: { ...(c.counters || {}) }, pt: cr ? E.pt(st, c) : null, ctrl: c.ctrl, zc: c.zc, name: def(c).name, zone: c.zone, token: !!c.token };
}

// ---------------------------------------------------------------- preparing items as they go on the stack
export function prepareTrigger(st, item, c, extra = {}) {
  const name = def(c).name;
  let sc = extra.sc || (SCRIPTS[name] && SCRIPTS[name][item.ev] ? { card: name, key: item.ev } : null);
  if (sc && Array.isArray(SCRIPTS[sc.card][sc.key])) { const arr = SCRIPTS[sc.card][sc.key]; const i = arr.findIndex(x => !x.match || x.match.test(item.text || '')); if (i < 0) return true; sc = { card: sc.card, key: sc.key + '#' + i }; }
  if (!sc || !SCRIPTS[sc.card] || !SCRIPTS[sc.card][sc.key]) return true; // unscripted: a plain reminder, as in version 1
  const s = SCRIPTS[sc.card][sc.key];
  item.sc = sc; item.lki = lkiOf(st, c);
  const ctx = baseCtx(st, item);
  if (s.cond && !safe(() => s.cond(ctx), true)) return false; // intervening "if": doesn't trigger
  if (s.trigIf && !safe(() => s.trigIf(ctx), true)) return false;
  if (s.random && item.mode == null) item.mode = [Math.floor(rand(st) * s.random)];
  if (s.text) item.text = typeof s.text === 'function' ? s.text(ctx) : s.text;
  // a mandatory target that can't be chosen removes the ability
  if (!s.modes || item.mode != null) {
    const groups = targetGroups(ctx, s);
    for (const g of groups) if ((g.min ?? 1) > 0 && !legal(st, item, g).length && !s.optional) { E.log(st, item.ctrl, `${shortName(name)}: no legal targets, so the ability does nothing`, { auto: true }); return false; }
  }
  autoAnnounce(st, item);
  return true;
}
export function prepareSpell(st, item, c) {
  const name = def(c).name; const S = SCRIPTS[name]; if (!S) return;
  const key = item.face === 1 && S.adventure ? 'adventure' : S.spell ? 'spell' : S.enters ? 'enters' : null;
  if (!key) return;
  item.sc = { card: name, key }; item.lki = lkiOf(st, c);
  if (S[key].onCast) safe(() => S[key].onCast(baseCtx(st, item)));
  autoAnnounce(st, item);
}
// A trigger that needs nobody's input to start resolving: no targets, modes or special cost. ("You may" questions still stop it.)
export function isQuick(st, it) {
  if (!it || it.kind !== 'trigger' || it.manual) return false;
  if (!it.sc) return !!(it.auto && it.auto.draw);
  const s = getScript(it); if (!s || s.modes || s.cost || s.optional || s.wait) return false;
  const groups = safe(() => targetGroups(baseCtx(st, it), s), [{}]);
  return !groups.length;
}
// Before casting or activating: a spell or ability whose required targets don't exist can't be put on the stack.
export function targetProblem(st, p, c, opts = {}) {
  if (!st.auto) return null;
  const name = opts.via || def(c).name; const S = SCRIPTS[name]; if (!S) return null;
  let key;
  if (opts.actText != null) { const i = (S.act || []).findIndex(x => x.match.test(opts.actText)); if (i < 0) return null; key = 'act' + i; }
  else key = opts.face === 1 && S.adventure ? 'adventure' : S.spell ? 'spell' : null;
  if (!key) return null;
  const s = S[key]; if (!s || s.modes || s.optional) return null;
  const item = { id: 'probe', kind: opts.actText != null ? 'ability' : 'spell', iid: c.iid, ctrl: p, src: name, sc: { card: name, key }, from: c.zone, alt: opts.alt, mode: [] };
  const groups = safe(() => targetGroups(baseCtx(st, item), s), []);
  for (const g of groups) if ((g.min ?? 1) > 0 && !safe(() => legal(st, item, g), [1]).length) return `There's nothing it can target right now (${(g.prompt || 'target').replace(/\?$/, '')}).`;
  return null;
}
// What a spell or ability could target right now: one list of options per target, or null when it has no targets (or picks a mode first).
export function targetOptions(st, p, c, opts = {}) {
  const name = opts.via || def(c).name; const S = SCRIPTS[name]; if (!S || !st.auto) return null;
  const i = opts.actText != null ? (S.act || []).findIndex(x => x.match.test(opts.actText)) : -1;
  const key = opts.actText != null ? (i < 0 ? null : 'act' + i) : opts.key || (opts.face === 1 && S.adventure ? 'adventure' : 'spell');
  const s = key && (i >= 0 ? S.act[i] : S[key]); if (!s || s.modes) return null;
  const item = { id: 'probe', kind: opts.actText != null ? 'ability' : opts.key ? 'trigger' : 'spell', iid: c.iid, ctrl: p, src: name, sc: { card: name, key }, from: c.zone, alt: opts.alt, mode: [] };
  const groups = safe(() => targetGroups(baseCtx(st, item), s), []); if (!groups.length) return null;
  return groups.map(g => ({ prompt: g.prompt, min: g.min ?? 1, max: g.max ?? 1, options: safe(() => legal(st, item, g), []) }));
}
export function actIsScripted(name, text) { const S = SCRIPTS[name]; return !!(S && S.act && S.act.some(x => x.match.test(text || ''))); }
export function prepareActivated(st, item, c, a) {
  const name = a.via || def(c).name; const S = SCRIPTS[name]; if (!S || !S.act) return;
  const i = S.act.findIndex(x => x.match.test(a.text || ''));
  if (i < 0) return;
  item.sc = { card: name, key: 'act' + i };
  if (!item.lki) item.lki = lkiOf(st, c);
  if (S.act[i].text) item.text = S.act[i].text;
  autoAnnounce(st, item);
}

// ---------------------------------------------------------------- announce: modes, special costs, targets
function modeSpec(ctx, s) {
  const m = typeof s.modes === 'function' ? s.modes(ctx) : s.modes;
  return { type: 'mode', prompt: m.prompt || ((m.max ?? 1) > 1 ? ((m.min ?? 1) > 0 ? 'Choose one or more' : 'Choose any number') : 'Choose one'), options: m.list.map((label, i) => ({ v: i, label })).filter(o => !m.can || m.can(ctx, o.v)), min: m.min ?? 1, max: m.max ?? 1, extra: m.extra };
}
function targetGroups(ctx, s) { if (!s.targets) return []; const g = typeof s.targets === 'function' ? s.targets(ctx) : s.targets; return (g || []).filter(Boolean); }
export function announceNeed(st, it) {
  if (!st.auto) return null;
  const s = getScript(it); if (!s) return null;
  const ctx = baseCtx(st, it);
  if (s.modes && it.mode == null) return { step: 'mode', who: it.ctrl, spec: modeSpec(ctx, s) };
  if (s.cost && !it.costPaid) { const spec = s.cost.auto ? { type: 'auto' } : s.cost.spec(ctx); if (spec && spec.options && /sacrific/i.test(spec.prompt || '')) spec.options = spec.options.filter(i => E.canSacrifice(st, C(st, i))); if (spec) return { step: 'cost', who: it.ctrl, spec }; }
  if (it.tg == null) {
    const groups = targetGroups(ctx, s);
    if (groups.length) return { step: 'targets', who: it.ctrl, spec: { type: 'targets', groups: groups.map(g => ({ prompt: g.prompt, min: g.min ?? 1, max: g.max ?? 1, distinct: g.distinct, options: legal(st, it, g) })), optional: !!s.optional } };
  }
  return null;
}
// Of a "choose one" spell or ability on the stack, the modes that would have a target its controller wants (an opponent's thing for harm).
export function workingModes(st, it) {
  const s = getScript(it); if (!s || !s.modes) return [];
  const list = modeSpec(baseCtx(st, it), s).options;
  return list.filter(o => { const probe = { ...it, mode: [o.v], tg: null }; const groups = safe(() => targetGroups(baseCtx(st, probe), s), []); if (!groups.length) return true;
    return groups.every(g => { const opts = safe(() => legal(st, probe, g), []); if (!opts.length) return false; if (!/destroy|exile|damage|counter target|return target .* owner/i.test(o.label || '')) return true; return opts.some(x => (x.owner ?? x.id) !== it.ctrl); }); }).map(o => o.v);
}
// An extra cost that needs a card (discard one, sacrifice one): is there one to pay it with?
export function costPayable(st, p, c) { const name = def(c).name; const S = SCRIPTS[name]; const k = S?.spell?.cost; if (!k?.spec || !st.auto) return true; const it = { id: 'probe', kind: 'spell', iid: c.iid, ctrl: p, src: name, sc: { card: name, key: 'spell' }, from: c.zone, mode: [] }; const spec = safe(() => k.spec(baseCtx(st, it)), null); if (!spec || spec.type !== 'cards') return true; return (spec.options || []).filter(i => i !== c.iid).length >= (spec.min || 0); }
export function probeModes(st, p, c) { const name = def(c).name; const S = SCRIPTS[name]; if (!S?.spell?.modes) return null; return workingModes(st, { id: 'probe', kind: 'spell', iid: c.iid, ctrl: p, src: name, sc: { card: name, key: 'spell' }, from: c.zone, mode: null }); }
export function pendingAnnounce(st) {
  if (!st.auto) return null;
  for (let i = st.stack.length - 1; i >= 0; i--) { const it = st.stack[i]; if (!it.sc) continue; const n = announceNeed(st, it); if (n) return { item: it, ...n }; }
  return null;
}
// Fill in announce steps that have only one possible answer.
function autoAnnounce(st, it) {
  for (let g = 0; g < 4; g++) {
    const need = announceNeed(st, it); if (!need) return;
    if (need.step === 'cost' && need.spec.type === 'auto') { const s0 = getScript(it); safe(() => s0.cost.auto(baseCtx(st, it))); it.costPaid = true; continue; }
    if (need.step === 'cost' && need.spec.type === 'cards' && need.spec.min > need.spec.options.length) { it.costPaid = true; it.costUnpaid = true; E.log(st, it.ctrl, `${shortName(it.label || it.src)}: there's nothing to pay its cost with`, { auto: true }); continue; }
    if (need.step === 'targets') {
      const sc0 = getScript(it); if (sc0 && sc0.optional && need.spec.groups.some(gr => gr.options.length)) return; // "you may": let the player decide
      const forced = need.spec.groups.every(gr => gr.options.length === 0 ? gr.min === 0 || true : gr.min > 0 && gr.options.length <= gr.min && gr.min === gr.max);
      if (!forced || need.spec.groups.some(gr => gr.distinct != null)) return;
      if (need.spec.groups.every(gr => gr.options.length === 0) && need.spec.groups.some(gr => gr.min > 0) && it.kind !== 'spell') return;
      setTargets(st, it, need.spec.groups.map(gr => gr.options.map(o => ({ kind: o.kind, id: o.id }))));
      continue;
    }
    return;
  }
}
// Ward: targeting an opponent's warded permanent triggers "counter it unless that player pays".
export function wardOf(st, c) {
  if (!c || c.zone !== 'battlefield') return 0;
  const m = (def(c).text || '').match(/(?:^|, )[Ww]ard \{(\d+)\}/m); let n = m ? +m[1] : 0;
  if (isType(def(c), 'Artifact') && st.bf.some(a => { const e = C(st, a); return e && e.iid !== c.iid && e.ctrl === c.ctrl && def(e).name === 'Bronze Guardian'; })) n = Math.max(n, 2);
  return n;
}
function wardCheck(st, it) {
  for (const t of it.targets || []) {
    if (t.kind !== 'card') continue; const c = C(st, t.id); const n = wardOf(st, c);
    if (!n || c.ctrl === it.ctrl) continue;
    E.pushTrigger(st, c, `Ward {${n}} — counter ${shortName(it.label || it.src)} unless ${E.pname(st, it.ctrl)} pays {${n}}.`, `targeted by ${E.pname(st, it.ctrl)}`, { sc: { card: '__generic', key: 'ward' }, data: { itemId: it.id, n, payer: it.ctrl } });
  }
}
function setTargets(st, it, tg) {
  it.tg = tg.map(group => group.map(t => ({ ...t, zc: t.kind === 'card' ? E.getCard(st, t.id)?.zc : undefined })));
  it.targets = it.tg.flat();
  if (it.kind === 'ability' && !it.equip) { const ids = it.targets.filter(t => t.kind === 'card').map(t => t.id); if (ids.length) E.noteTargeted(st, it.ctrl, ids); }
  if (it.targets.length) E.log(st, it.ctrl, `${shortName(it.label || it.src)} targets ${it.targets.map(t => tname(st, t)).join(', ')}`, { auto: true });
  wardCheck(st, it);
}
export function announce(st, a) {
  const it = st.stack.find(x => x.id === a.id); if (!it) return;
  const need = announceNeed(st, it); if (!need || need.who !== a.p) return;
  const s = getScript(it); const ctx = baseCtx(st, it);
  if (need.step === 'mode') {
    const v = (Array.isArray(a.mode) ? a.mode : [a.mode]).map(Number).filter(i => need.spec.options.some(o => o.v === i));
    if (v.length < need.spec.min || v.length > need.spec.max) return;
    if (s.modes?.pay && s.modes.pay(ctx, v) === false) return;
    it.mode = v;
    E.log(st, a.p, `${shortName(it.label || it.src)}: ${v.map(i => need.spec.options[i].label).join(' + ')}`, { auto: true });
  } else if (need.step === 'cost') {
    if (s.cost.pay(ctx, a.cost) === false) return;
    it.costPaid = true; it.costInfo = a.cost;
  } else if (need.step === 'targets') {
    const groups = need.spec.groups; const chosen = Array.isArray(a.tg) ? a.tg : Object.assign([], a.tg || {}); // the database turns lists with empty places into objects
    const tg = [];
    groups.forEach((g, i) => {
      let pickList = (chosen[i] || []).filter(t => g.options.some(o => o.kind === t.kind && o.id === t.id));
      if (g.distinct != null) pickList = pickList.filter(t => !(tg[g.distinct] || []).some(x => x.kind === t.kind && x.id === t.id));
      tg.push(pickList.slice(0, g.max));
    });
    if (!need.spec.optional && groups.some((g, i) => tg[i].length < Math.min(g.min, g.options.length))) return;
    if (s.onTargets && !it.copy && s.onTargets(ctx, tg) === false) return; // a copy has already been paid for
    setTargets(st, it, tg);
  }
  autoAnnounce(st, it);
}

// ---------------------------------------------------------------- legal targets
function tname(st, t) {
  if (t.kind === 'player') return E.pname(st, t.id);
  if (t.kind === 'spell') { const s = st.stack.find(x => x.id === t.id); return s ? shortName(s.label || s.src) : 'a spell'; }
  return shortName(E.cname(st, t.id));
}
function hexproofFor(st, c, me) { const k = E.kwOf(st, c); return k.has('shroud') || (c.ctrl !== me && k.has('hexproof')); }
export function legal(st, it, g) {
  const me = it.ctrl; const out = [];
  if (g.type === 'union') { const seen = new Set(); for (const sub of g.of) for (const o of legal(st, it, sub)) { const k = o.kind + ':' + o.id; if (!seen.has(k)) { seen.add(k); out.push(o); } } return out; }
  const ctx = baseCtx(st, it);
  const ok = (o, obj) => !g.where || safe(() => g.where(ctx, obj), false);
  const ctrlOk = c => g.ctrl === 'you' ? c.ctrl === me : g.ctrl === 'opp' ? c.ctrl !== me : g.ctrl === 'defender' ? c.ctrl === ctx.data.player : true;
  if (['creature', 'permanent', 'any'].includes(g.type)) {
    for (const a of st.bf) {
      const c = E.getCard(st, a); if (!c) continue;
      if (g.type !== 'permanent' && !E.isCreature(st, c)) continue;
      if (g.type === 'permanent' && g.types && !g.types.some(t => t === 'Creature' ? E.isCreature(st, c) : isType(def(c), t))) continue;
      if (g.type === 'permanent' && g.nonland && E.isLand(c)) continue;
      if (g.other && c.iid === it.iid) continue;
      if (!ctrlOk(c) || hexproofFor(st, c, me) || !ok({}, c)) continue;
      if (E.protectedFrom(st, c, C(st, it.iid))) continue; // protection: can't be targeted by it
      out.push({ kind: 'card', id: c.iid, label: shortName(E.cname(st, c.iid)), owner: c.ctrl });
    }
  }
  if (g.type === 'player' || g.type === 'any') for (const i of E.alive(st)) { if (g.ctrl === 'opp' && i === me) continue; if (g.ctrl === 'you' && i !== me) continue; if (!ok({}, { player: i })) continue; out.push({ kind: 'player', id: i, label: st.players[i].name }); }
  if (g.type === 'stackAbility') for (const s of st.stack) { if (s.id === it.id || s.kind === 'spell') continue; if (!ok({}, s)) continue; out.push({ kind: 'spell', id: s.id, label: shortName(s.src || 'ability') + (s.kind === 'trigger' ? ' (trigger)' : ' (ability)'), owner: s.ctrl }); }
  if (g.type === 'spell') for (const s of st.stack) { if (s.id === it.id || s.kind !== 'spell') continue; if (!ok({}, s)) continue; out.push({ kind: 'spell', id: s.id, label: shortName(s.label || s.src), owner: s.ctrl }); }
  if (g.type === 'card') {
    const owners = g.owner === 'you' ? [me] : st.players.map((_, i) => i);
    for (const o of owners) for (const iid of st.z[o][g.zone || 'graveyard']) { const c = E.getCard(st, iid); if (!c || !ok({}, c)) continue; out.push({ kind: 'card', id: iid, label: shortName(def(c).name), owner: o, zone: c.zone }); }
  }
  return out;
}
function stillLegal(st, it, gi, t) {
  const s = getScript(it); const groups = targetGroups(baseCtx(st, it), s); const g = groups[gi]; if (!g) return false;
  if (t.kind === 'card') { const c = E.getCard(st, t.id); if (!c || (t.zc != null && c.zc !== t.zc)) return false; }
  return legal(st, it, g).some(o => o.kind === t.kind && o.id === t.id);
}

// ---------------------------------------------------------------- resolving
export function resolveScripted(st, answers) {
  const it = st.stack[st.stack.length - 1]; const s = getScript(it);
  const keepLog = st.log; const logLen = keepLog.length; st.log = null;
  const snap = structuredClone(st); st.log = keepLog;
  st.stack.pop(); st.passes = {};
  try {
    E.noteResolved(st, it, true);
    st.randN = 0;
    runItem(st, it, s, answers);
  } catch (e) {
    restore(st, snap, keepLog, logLen);
    // keep the random seed this resolution started with, so anything rolled before the question comes out the same when it's answered
    if (e instanceof Pause) { st.decision = { id: it.id, who: e.who, spec: e.spec, answers, src: it.src, label: it.label || it.src, iid: it.iid, seed: st.actSeed }; if (st.players[e.who]?.lost) skipDecisionOf(st, e.who); return; }
    // a script bug: fall back to resolving it by hand, as in version 1
    console.error(e);
    const top = st.stack[st.stack.length - 1]; top.sc = null; top.scriptError = String(e.message || e);
    E.log(st, it.ctrl, `⚠ Couldn't run ${shortName(it.label || it.src)} automatically (${e.message}). Do it by hand, and please report it.`, { big: true });
    E.resolveTop(st);
  }
}
function restore(st, snap, keepLog, logLen) {
  for (const k of Object.keys(st)) delete st[k];
  Object.assign(st, snap); keepLog.length = logLen; st.log = keepLog;
}
// The answer used when the player who must choose is out of the game: decline / the least they can choose.
export function defaultAnswer(st, d) {
  const s = d.spec || {}; const opts = s.options || [];
  switch (s.type) {
    case 'yesno': return false;
    case 'cards': return opts.slice(0, s.min || 0);
    case 'pick': return opts[0]?.v ?? opts[0];
    case 'number': return s.min ?? 0;
    case 'distribute': return opts.length ? { [opts[0]]: s.total || 0 } : {};
    case 'arrange': return s.cards ? { top: s.cards, bottom: [], graveyard: [] } : {};
    default: return null;
  }
}
// A choice waiting on someone who just left: answer it for them so the game can go on.
export function skipDecisionOf(st, who) {
  for (let g = 0; g < 20 && st.decision && st.decision.who === who; g++) { const d = st.decision; E.log(st, who, `${E.pname(st, who)} is out, so their choice is skipped`, { auto: true }); choose(st, { p: who, v: defaultAnswer(st, d) }); }
}
export function choose(st, a) {
  const d = st.decision; if (!d || a.p !== d.who) return;
  const top = st.stack[st.stack.length - 1]; if (!top || top.id !== d.id) { st.decision = null; return; }
  st.decision = null;
  if (d.seed != null) st.actSeed = d.seed;
  E.resolveTop(st, [...d.answers, a.v]);
}

function runItem(st, it, s, answers) {
  const ctx = runCtx(st, it, answers);
  const label = shortName(it.label || it.src);
  if (it.costUnpaid) { E.log(st, it.ctrl, `${label}: its cost couldn't be paid, so it does nothing`, { auto: true }); if (it.kind === 'spell' && C(st, it.iid)) E.spellAway(st, it); return; }
  // targets: if every chosen target is gone or illegal, the spell or ability does nothing
  if (it.tg && it.targets.length) {
    const live = it.tg.map((g, gi) => g.filter(t => stillLegal(st, it, gi, t)));
    ctx._live = live;
    if (live.every(g => !g.length)) {
      E.log(st, it.ctrl, `${label} does nothing — its targets are gone`, { auto: true });
      if (it.kind === 'spell') { const c = C(st, it.iid); if (c) { c.zone = 'stack'; E.move(st, it.iid, it.flashback ? 'exile' : 'graveyard'); } }
      return;
    }
  }
  if (it.kind === 'spell') {
    E.log(st, it.ctrl, `${label} resolves`);
    if (E.spellIsPermanent(st, it)) { if (s.aura) { const t = ctx.t1(0); it.target = t ? t.iid : undefined; } const fn = typeof s === 'function' ? s : (typeof s.enters === 'function' ? s.enters : null); const extra = (fn && fn(ctx)) || {}; E.spellToBattlefield(st, it, extra); if (s.after) s.after(ctx); }
    else { if (s.run) s.run(ctx); if (E.getCard(st, it.iid)?.zone === 'stack' || st.cards[it.iid]?.zone === 'stack') E.spellAway(st, it); }
    return;
  }
  if (s.cond && !s.cond(ctx)) { E.log(st, it.ctrl, `${label}: its condition is no longer true, so nothing happens`, { auto: true }); return; }
  E.log(st, it.ctrl, `${label}: ${it.kind === 'trigger' ? 'trigger' : 'ability'} resolves`);
  if (s.run) s.run(ctx);
}

// ---------------------------------------------------------------- randomness (seeded per action, so replays agree)
function rand(st) { st.randN = (st.randN || 0) + 1; return E.rng(((st.actSeed >>> 0) ^ Math.imul(st.randN, 2654435761)) >>> 0)(); }

function safe(f, dflt) { try { return f(); } catch (e) { console.error(e); return dflt; } }

// ---------------------------------------------------------------- script context
const C = (st, iid) => E.getCard(st, iid);
function baseCtx(st, it) {
  const ctx = {
    st, it, me: it.ctrl, src: it.iid, data: it.data || {}, mode: it.mode || [], lki: it.lki || {},
    colors: c => E.colorsOf(st, C(st, c?.iid ?? c) || c),
    landLimit: (p = it.ctrl) => E.landLimit(st, p),
    log: msg => E.log(st, it.ctrl, `${shortName(it.src)}: ${msg}`, { auto: true }),
    get card() { return C(st, it.iid); },
    get x() { return it.x ?? C(st, it.iid)?.xPaid ?? 0; },
    get opps() { return E.alive(st).filter(i => i !== it.ctrl); },
    get players() { return E.alive(st); },
    c: iid => C(st, iid),
    name: iid => shortName(E.cname(st, iid)),
    isCreature: c => !!c && c.zone === 'battlefield' && E.isCreature(st, c),
    isLand: c => !!c && E.isLand(c),
    type: (c, t) => !!c && isType(def(c), t),
    def: c => def(c),
    pt: c => E.pt(st, c),
    power: c => (c && c.zone === 'battlefield' ? E.pt(st, c)[0] : 0),
    kw: c => E.kwOf(st, c),
    mv: c => E.mvOf(c),
    ctrs: c => (c && c.counters) || {},
    countersTotal: c => Object.values((c && c.counters) || {}).reduce((a, b) => a + (b > 0 ? b : 0), 0),
    hasCounters: c => Object.values((c && c.counters) || {}).some(v => v > 0),
    isModified: c => !!c && E.isModified(st, c),
    isArtifact: c => E.isArtifactNow(st, c),
    canPay: cost => !!E.autoPay(st, it.ctrl, parseCost(cost), 0),
    payCost: cost => { const pay = E.autoPay(st, it.ctrl, parseCost(cost), 0); if (!pay) return false; E.payManaPublic(st, it.ctrl, pay); return true; },
    canPayGeneric: n => { if (n <= 0) return true; const pay = E.autoPay(st, it.ctrl, { generic: n, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); return !!(pay && !pay.short); },
    payGeneric: n => { if (n <= 0) return true; const pay = E.autoPay(st, it.ctrl, { generic: n, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 }, 0, 0); if (!pay || pay.short) return false; E.payManaPublic(st, it.ctrl, pay); return true; },
    // a spell on the stack: an adventure cast as its adventure has the adventure's type and mana value
    spellType: (s, t) => { const c = C(st, s.iid); const d = c && def(c); if (!d) return false; const tl = s.adventure && d.faces ? d.faces[1].type_line : (s.face != null && d.faces ? d.faces[s.face].type_line : d.type); return new RegExp('\\b' + t + '\\b').test(tl || ''); },
    spellMv: s => { const c = C(st, s.iid); const d = c && def(c); if (!d) return 0; if (s.adventure && d.faces) { const pc = parseCost(d.faces[1].mana_cost || ''); return pc.generic + pc.W + pc.U + pc.B + pc.R + pc.G + pc.C; } return E.mvOf(c); },
    bf: (f = () => true) => st.bf.map(a => C(st, a)).filter(c => c && f(c)),
    creatures: (f = () => true) => st.bf.map(a => C(st, a)).filter(c => c && E.isCreature(st, c) && f(c)),
    mine: c => !!c && c.ctrl === it.ctrl,
    hand: p => st.z[p ?? it.ctrl].hand.slice(),
    library: p => st.z[p ?? it.ctrl].library.slice(),
    graveyard: p => st.z[p ?? it.ctrl].graveyard.slice(),
    pname: p => E.pname(st, p),
    // paying special costs while announcing
    millCost: (n = 1) => E.mill(st, it.ctrl, n),
    sacrificeCost: iid => { E.log(st, it.ctrl, `${E.pname(st, it.ctrl)} sacrifices ${shortName(E.cname(st, iid))}`, { auto: true }); E.move(st, iid, 'graveyard'); },
    discardCost: iid => { E.log(st, it.ctrl, `${E.pname(st, it.ctrl)} discards ${shortName(E.cname(st, iid))}`, { auto: true }); E.move(st, iid, 'graveyard'); },
    exileCost: iid => { E.log(st, it.ctrl, `${E.pname(st, it.ctrl)} exiles ${shortName(E.cname(st, iid))}`, { auto: true }); E.move(st, iid, 'exile'); },
  };
  return ctx;
}

function runCtx(st, it, answers) {
  const ctx = baseCtx(st, it);
  let k = 0;
  const me = it.ctrl;
  const L = (msg, p = me) => E.log(st, p, msg, { auto: true });
  Object.assign(ctx, {
    log: L,
    random: n => Math.floor(rand(st) * n),
    // ---- asking
    ask(who, spec) { if (k < answers.length) return answers[k++]; throw new Pause(who, spec); },
    may(prompt, who = me, show, priv) {
      // a question that names a card others can't see (top of a library, a hand, a face-down card) is shown only to the chooser
      if (priv == null) priv = Object.values(st.cards).some(c => c.owner === who && !c.revealed && (c.zone === 'library' || c.zone === 'hand' || (c.zone === 'exile' && c.exiledFaceDown)) && shortName(def(c).name).length > 2 && prompt.includes(shortName(def(c).name)) && !(show || []).includes(c.iid));
      return !!ctx.ask(who, { type: 'yesno', prompt, ...(show && show.length ? { show } : {}), ...(priv ? { private: true } : {}) });
    },
    pick(prompt, options, who = me) { const v = ctx.ask(who, { type: 'pick', prompt, options }); return options.some(o => o.v === v) ? v : options[0]?.v; },
    chooseCards(o) {
      const opts = o.options.filter(i => C(st, i));
      if (!opts.length) return [];
      const min = Math.min(o.min ?? 1, opts.length); const max = Math.min(o.max ?? 1, opts.length);
      if (!o.always && min === opts.length && max === opts.length) return opts.slice();
      const v = ctx.ask(o.who ?? me, { type: 'cards', prompt: o.prompt, options: opts, min, max, private: !!o.private, preselect: o.preselect, zone: o.zone });
      const picked = (Array.isArray(v) ? v : []).filter(i => opts.includes(i));
      return picked.slice(0, max).length >= min ? picked.slice(0, max) : opts.slice(0, min);
    },
    chooseOne(o) { const r = ctx.chooseCards({ ...o, min: o.min ?? 1, max: 1 }); return r[0] ?? null; },
    number(prompt, min, max, who = me) { if (max <= min) return min; const v = +ctx.ask(who, { type: 'number', prompt, min, max }); return Math.max(min, Math.min(max, isNaN(v) ? min : v)); },
    // ---- targets (as announced, minus any that became illegal)
    t(i = 0) { const live = ctx._live ? ctx._live[i] || [] : (it.tg ? it.tg[i] || [] : []); return live.map(t => t.kind === 'player' ? { player: t.id, kind: 'player', id: t.id } : t.kind === 'spell' ? { ...st.stack.find(s => s.id === t.id), kind: 'spell' } : C(st, t.id)).filter(Boolean); },
    t1(i = 0) { return ctx.t(i)[0] || null; },
    // ---- effects
    draw(p = me, n = 1) { if (n > 0) E.draw(st, p, n); },
    discard(p, iids) { if (!iids.length) return; E.log(st, p, `${E.pname(st, p)} discards ${iids.map(i => shortName(E.cname(st, i))).join(', ')}`, { auto: true }); for (const i of iids) E.move(st, i, 'graveyard'); },
    gainLife(p, n) { if (n <= 0) return; const b = st.players[p].life; E.gainLife(st, p, n); if (st.players[p].life > b) L(`${E.pname(st, p)} gains ${n} life → ${st.players[p].life}`, p); },
    loseLife(p, n) { if (n <= 0) return; E.lifeLoss(st, p, n); L(`${E.pname(st, p)} loses ${n} life → ${st.players[p].life}`, p); },
    damage(target, n, srcIid = it.iid) {
      if (n <= 0 || target == null) return 0;
      const src = C(st, srcIid);
      const lifelink = src && E.kwOf(st, src).has('lifelink');
      if (typeof target === 'number' || target.kind === 'player') {
        const p = typeof target === 'number' ? target : target.id;
        if (st.preventAll?.[p] === st.turn.n) { L(`Damage to ${E.pname(st, p)} is prevented`); return 0; }
        E.lifeLoss(st, p, n); if (src) E.noteDamage(st, src, n, { player: p }); L(`${shortName(it.src)} deals ${n} damage to ${E.pname(st, p)} → ${st.players[p].life}`);
        if (lifelink) E.lifelinkGain(st, src.ctrl, n);
        return n;
      }
      const c = target.iid ? target : C(st, target.id);
      if (!c || c.zone !== 'battlefield') return 0;
      const dealt = E.dealDamageToCreature(st, src || c, c, n); if (dealt && src) E.noteDamage(st, src, dealt, { iid: c.iid });
      if (dealt) L(`${shortName(it.src)} deals ${dealt} damage to ${shortName(E.cname(st, c.iid))}`);
      if (dealt && lifelink) E.lifelinkGain(st, src.ctrl, dealt);
      return dealt;
    },
    counters(c, kinds) { const iid = c?.iid ?? c; return E.putCounters(st, iid, kinds, me); },
    addCounters(c, kind, n) { if (n > 0) return E.putCounters(st, c?.iid ?? c, { [kind]: n }, me)[kind] || 0; return 0; },
    removeCounters(c, kind, n) { return E.removeCounters(st, c?.iid ?? c, kind, n); },
    moveCounters(from, to, kind, n = 1) {
      const f = C(st, from?.iid ?? from), t = C(st, to?.iid ?? to); if (!f || !t || t.zone !== 'battlefield') return 0;
      const r = E.removeCounters(st, f.iid, kind, n); if (!r) return 0;
      L(`Moves ${r} ${kind} counter${r > 1 ? 's' : ''} from ${shortName(E.cname(st, f.iid))} to ${shortName(E.cname(st, t.iid))}`);
      E.putCounters(st, t.iid, { [kind]: r }, me, true); return r;
    },
    chooseCounterKind(c, prompt, who = me) {
      const kinds = Object.entries(ctx.ctrs(c)).filter(([, v]) => v > 0).map(([k]) => k);
      if (kinds.length <= 1) return kinds[0] || null;
      return ctx.pick(prompt || `Which kind of counter on ${ctx.name(c.iid)}?`, kinds.map(k => ({ v: k, label: `${k} (${c.counters[k]})` })), who);
    },
    proliferate(who = me) {
      const cands = ctx.bf(c => ctx.hasCounters(c)).map(c => c.iid);
      const pl = E.alive(st).filter(i => st.players[i].poison > 0);
      if (!cands.length && !pl.length) { L(`${E.pname(st, who)} proliferates: nothing has counters`); return; }
      const good = c => { const k = Object.keys(c.counters).filter(x => c.counters[x] > 0); const bad = k.every(x => ['stun', '-1/-1', 'vow'].includes(x)); return c.ctrl === who ? !bad : bad; };
      const pre = cands.filter(i => good(C(st, i)));
      const picked = ctx.chooseCards({ who, prompt: 'Proliferate: choose permanents to get another counter of each kind', options: cands, min: 0, max: cands.length, preselect: pre, always: true });
      E.proliferate(st, who, picked, pl.filter(i => i !== who));
    },
    support(n) { /* targets carry it */ },
    destroy(c) { return E.destroy(st, c?.iid ?? c, me); },
    exile(c, opts = {}) {
      const iid = c?.iid ?? c; const x = C(st, iid); if (!x) return;
      const was = x.zone;
      E.move(st, iid, 'exile', { faceDown: opts.faceDown });
      const y = C(st, iid);
      if (y && y.zone === 'exile') { if (opts.until) { const s = C(st, opts.until); y.exiledUntil = { src: opts.until, zc: s?.zc }; } if (opts.faceDown) y.exiledFaceDown = true; }
      if (!opts.quiet) L(`${shortName(it.src)} exiles ${opts.faceDown ? 'a card face down' : shortName(E.cname(st, iid))}${was === 'graveyard' ? ' from a graveyard' : ''}${opts.until ? ` until ${shortName(E.cname(st, opts.until))} leaves the battlefield` : ''}`);
    },
    bounce(c) { const iid = c?.iid ?? c; L(`${shortName(E.cname(st, iid))} returns to its owner's hand`); E.move(st, iid, 'hand'); },
    toHand(c) { const iid = c?.iid ?? c; L(`${shortName(E.cname(st, iid))} goes to ${E.pname(st, C(st, iid).owner)}'s hand`); E.move(st, iid, 'hand'); },
    toLibrary(c, pos) { const iid = c?.iid ?? c; L(`${shortName(E.cname(st, iid))} goes to the ${pos === 'bottom' ? 'bottom' : 'top'} of its owner's library`); E.move(st, iid, 'library', { pos }); },
    toBattlefield(c, opts = {}) { const iid = c?.iid ?? c; E.move(st, iid, 'battlefield', { ctrl: opts.ctrl ?? me, tapped: opts.tapped, extraCounters: opts.counters }); L(`${shortName(E.cname(st, iid))} enters the battlefield${opts.tapped ? ' tapped' : ''}`); },
    toGraveyard(c) { E.move(st, c?.iid ?? c, 'graveyard'); },
    // "You may pay {2}…": asked only if the player can pay; the site taps the mana (mana already in the pool is used first)
    mayPay(prompt, cost, who = me) {
      const pc = parseCost(cost); const find = () => { const p = E.autoPay(st, who, pc, 0, 0); return p && !p.short ? p : null; };
      if (!find()) { L(`${E.pname(st, who)} can't pay ${cost}`, who); return false; }
      if (!ctx.may(`${prompt} (The site taps your mana.)`, who)) return false;
      const pay = find(); if (!pay) return false; E.payManaPublic(st, who, pay); L(`${E.pname(st, who)} pays ${cost}`, who); return true;
    },
    canSacrifice(c) { return E.canSacrifice(st, C(st, c?.iid ?? c)); },
    sacrifice(c) { const iid = c?.iid ?? c; if (!E.canSacrifice(st, C(st, iid))) { L(`${shortName(E.cname(st, iid))} can't be sacrificed (Assault Suit)`); return; } L(`${E.pname(st, C(st, iid).ctrl)} sacrifices ${shortName(E.cname(st, iid))}`); E.move(st, iid, 'graveyard'); },
    tap(c) { const x = C(st, c?.iid ?? c); if (x) { x.tapped = true; L(`${shortName(E.cname(st, x.iid))} becomes tapped`); } },
    untap(c) { const x = C(st, c?.iid ?? c); if (x) x.tapped = false; },
    eot(c, mod) { const x = C(st, c?.iid ?? c); if (!x || x.zone !== 'battlefield') return; x.eot.push(mod); },
    pump(c, p, t, kw = []) { const x = C(st, c?.iid ?? c); if (!x || x.zone !== 'battlefield') return; x.eot.push({ p, t, kw }); L(`${shortName(E.cname(st, x.iid))} gets ${p >= 0 ? '+' : ''}${p}/${t >= 0 ? '+' : ''}${t}${kw.length ? ' and ' + kw.join(', ') : ''} until end of turn`); },
    grant(c, kw) { const x = C(st, c?.iid ?? c); if (!x || x.zone !== 'battlefield') return; x.eot.push({ kw }); L(`${shortName(E.cname(st, x.iid))} gains ${kw.map(k => k === 'unblockable' ? "can't be blocked" : k).join(', ')} until end of turn`); },
    fight(a, b) { const A = C(st, a?.iid ?? a), B = C(st, b?.iid ?? b); if (!A || !B || A.zone !== 'battlefield' || B.zone !== 'battlefield') return; L(`${shortName(E.cname(st, A.iid))} fights ${shortName(E.cname(st, B.iid))}`); const pa = E.pt(st, A)[0], pb = E.pt(st, B)[0]; const la = E.kwOf(st, A).has('lifelink'), lb = E.kwOf(st, B).has('lifelink'); const da = E.dealDamageToCreature(st, A, B, pa), db = E.dealDamageToCreature(st, B, A, pb); if (da) E.noteDamage(st, A, da, { iid: B.iid }); if (db) E.noteDamage(st, B, db, { iid: A.iid }); if (la) E.lifelinkGain(st, A.ctrl, da); if (lb) E.lifelinkGain(st, B.ctrl, db); },
    token(name, n = 1, opts = {}) { const id = E.tokenIdByName(name, opts.hint); if (!id) { L(`(couldn't find a ${name} token)`); return []; } return E.createToken(st, opts.ctrl ?? me, id, n, opts); },
    investigate(p = me, n = 1) { return ctx.token('Clue', n, { ctrl: p }); },
    treasure(p = me, n = 1, opts = {}) { return ctx.token('Treasure', n, { ctrl: p, ...opts }); },
    tokenById(id, n = 1, opts = {}) { return E.createToken(st, opts.ctrl ?? me, id, n, opts); },
    shuffle(p = me) { E.shuffleArr(st.z[p].library, (rand(st) * 4294967296) >>> 0); L(`${E.pname(st, p)} shuffles their library`, p); },
    mill(p, n) { return E.mill(st, p, n); },
    reveal(iids, p = me) { if (!iids.length) return; st.reveal = { by: p, iids, seq: st.seq }; iids.forEach(i => { const c = C(st, i); if (c) c.revealed = st.seq; }); L(`${E.pname(st, p)} reveals ${iids.map(i => shortName(def(C(st, i)).name)).join(', ')}`, p); },
    search(o) {
      const who = o.who ?? me;
      const opts = st.z[who].library.filter(i => o.filter(C(st, i)));
      L(`${E.pname(st, who)} searches their library${o.what ? ' for ' + o.what : ''}`, who);
      let got = [];
      if (opts.length) got = ctx.chooseCards({ who, prompt: o.prompt || `Search: choose ${o.max > 1 ? 'up to ' + o.max + ' cards' : 'a card'}${o.what ? ' (' + o.what + ')' : ''}`, options: [...new Set(opts.map(i => C(st, i).name))].length < opts.length ? dedupe(st, opts) : opts, min: 0, max: o.max ?? 1, private: true, zone: 'library', always: true });
      if (!got.length) L(`${E.pname(st, who)} doesn't find ${o.what ? 'a ' + o.what : 'anything'}`, who);
      for (const i of got) {
        if (o.reveal) ctx.reveal([i], who);
        if (o.to === 'battlefield') ctx.toBattlefield(i, { ctrl: who, tapped: o.tapped });
        else { E.move(st, i, o.to || 'hand'); L(`${E.pname(st, who)} puts ${o.reveal ? shortName(E.cname(st, i)) : 'a card'} into their hand`, who); }
      }
      if (o.shuffle !== false) ctx.shuffle(who);
      return got;
    },
    scry(n, who = me) {
      const lib = st.z[who].library; const top = lib.slice(-n).reverse(); if (!top.length) return;
      const v = ctx.ask(who, { type: 'arrange', prompt: `Scry ${n}: keep on top (in order) or put on the bottom`, cards: top, piles: ['top', 'bottom'], private: true });
      applyArrange(st, who, top, v, 'scry');
    },
    surveil(n, who = me) {
      const lib = st.z[who].library; const top = lib.slice(-n).reverse(); if (!top.length) return;
      const v = ctx.ask(who, { type: 'arrange', prompt: `Surveil ${n}: keep on top (in order) or put into your graveyard`, cards: top, piles: ['top', 'graveyard'], private: true });
      applyArrange(st, who, top, v, 'surveil');
    },
    explore(c) {
      const x = C(st, c?.iid ?? c); const p = x ? x.ctrl : me; const lib = st.z[p].library; if (!lib.length) return;
      const topId = lib[lib.length - 1]; const top = C(st, topId);
      ctx.reveal([topId], p);
      if (E.isLand(top)) { E.move(st, topId, 'hand'); L(`${shortName(def(top).name)} is a land, so it goes to ${E.pname(st, p)}'s hand`, p); return; }
      if (x && x.zone === 'battlefield') E.putCounters(st, x.iid, { '+1/+1': 1 }, p);
      if (ctx.may(`${shortName(def(x || {}).name || 'It')} explores: put ${shortName(def(top).name)} into your graveyard? (No keeps it on top)`, p)) { E.move(st, topId, 'graveyard'); L(`${E.pname(st, p)} puts ${shortName(def(top).name)} into their graveyard`, p); }
    },
    counterSpell(sp) { const idx = st.stack.findIndex(s => s.id === sp.id); if (idx < 0) return false; const [item] = st.stack.splice(idx, 1); if (item.kind === 'spell') { const c = C(st, item.iid); if (c) { c.zone = 'stack'; E.move(st, item.iid, item.flashback ? 'exile' : 'graveyard'); } } L(`${shortName(item.label || item.src)} is countered`); return true; },
    castFree(iid) { ctx._castN = (ctx._castN || 0) + 1; E.castSpell(st, { p: me, iid, free: true, sfx: 'f' + it.id + '.' + ctx._castN }); }, // each spell cast by one effect gets its own stack id
    // a copy of a card, cast as a spell (it stops existing when it leaves the stack)
    castCopy(name) { const iid = E.newCardPublic(st, { name, owner: me, ctrl: me, zone: 'exile', token: 'copy', copyOf: name }); st.z[me].exile.push(iid); ctx._castN = (ctx._castN || 0) + 1; E.castSpell(st, { p: me, iid, free: true, sfx: 'c' + it.id + '.' + ctx._castN }); },
    // Copy a spell on the stack (Reverberate, Tzaangor Shaman). A copy isn't cast: no cast triggers, no cascade, no spell count.
    // It keeps X, modes and kicker; its controller picks targets again (the same ones are fine).
    copySpell(spellId) {
      const orig = st.stack.find(s => s.id === spellId && s.kind === 'spell'); if (!orig) { L('The spell is gone, so there is nothing to copy'); return null; }
      const oc = C(st, orig.iid); const name = oc ? def(oc).name : orig.src;
      const iid = E.newCardPublic(st, { name, owner: me, ctrl: me, zone: 'stack', token: 'copy', copyOf: name });
      const cp = JSON.parse(JSON.stringify(orig)); cp.id = orig.id + 'c' + it.id; cp.iid = iid; cp.ctrl = me; cp.copy = true; cp.from = 'copy'; cp.costPaid = true; cp.free = true;
      delete cp.flashback; delete cp.rebound; delete cp.alt;
      if (cp.tg != null && cp.sc) { cp.tgWas = cp.tg; cp.tg = null; }
      st.stack.push(cp); st.passes = {};
      L(`${E.pname(st, me)} copies ${shortName(orig.label || name)}${orig.x != null ? ` (X=${orig.x})` : ''}`);
      return cp.id;
    },
    copyToken(name, n = 1, ctrl = me, except) { return E.tokenBatch(st, () => ctx.copyToken1(name, n, ctrl, except)); },
    copyToken1(name, n = 1, ctrl = me, except) { const made = []; for (let k = 0; k < n; k++) { const iid = E.newCardPublic(st, { name, owner: ctrl, ctrl, zone: 'none', token: 'copy', copyOf: name, copyExcept: except || null }); E.move(st, iid, 'battlefield', { ctrl, copyExcept: except || null }); made.push(iid); } if (made.length) L(`${E.pname(st, ctrl)} creates ${n > 1 ? n + ' tokens that are copies' : 'a token copy'} of ${shortName(name)}`); return made; },
    attach(eq, to) { const e = C(st, eq?.iid ?? eq), t = C(st, to?.iid ?? to); if (!e || !t || e.zone !== 'battlefield' || t.zone !== 'battlefield') return; e.attachedTo = t.iid; L(`${shortName(E.cname(st, e.iid))} is attached to ${shortName(E.cname(st, t.iid))}`); },
    phaseOut(c) { E.phaseOut(st, c?.iid ?? c); },
    winGame(p = me, why) { L(`${E.pname(st, p)} wins${why ? ' — ' + why : ''}`, p); E.endGame(st, p, why || 'card effect'); },
    preventDamageTo(p) { st.preventAll = st.preventAll || {}; st.preventAll[p] = st.turn.n; L(`All damage that would be dealt to ${E.pname(st, p)} this turn is prevented`, p); },
    planeswalk(why) { E.planeswalk(st, why); },
    becomeMonarch(p = me) { E.setMonarch(st, p); L(`${E.pname(st, p)} becomes the monarch`, p); },
    gainControl(c, p, opts = {}) { const x = C(st, c?.iid ?? c); if (!x || x.ctrl === p) return; const prev = x.ctrl; x.ctrl = p; x.sick = true; if (opts.whileSrc) { const w = C(st, opts.whileSrc); x.ctrlWhile = { src: opts.whileSrc, zc: w?.zc, ctrl: p, prev }; } L(`${E.pname(st, p)} gains control of ${shortName(E.cname(st, x.iid))}`); },
    reflexive(key, data = {}, text) { const c = C(st, it.iid) || { iid: it.iid, ctrl: me, owner: me, name: it.src }; E.pushTrigger(st, c, text || 'When you do…', shortName(it.src), { sc: { card: it.sc.card, key }, data: { ...ctx.data, ...data }, ctrl: me }); },
    bottomRandom(ids) { const arr = ids.filter(i => C(st, i)); for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } for (const i of arr) E.move(st, i, 'library', { pos: 'bottom' }); if (arr.length) L(`${arr.length} card${arr.length > 1 ? 's go' : ' goes'} to the bottom of the library in a random order`); },
    revealUntil(p, test) { const lib = st.z[p].library; const seen = []; let hit = null; while (lib.length) { const top = lib[lib.length - 1]; E.move(st, top, 'exile'); seen.push(top); if (test(C(st, top))) { hit = top; break; } } if (seen.length) L(`${E.pname(st, p)} reveals ${seen.map(i => shortName(def(C(st, i)).name)).join(', ')}`, p); return { hit, rest: seen.filter(i => i !== hit) }; },
    atNextEnd(key, data = {}, text, why) { st.delayedEnd = st.delayedEnd || []; st.delayedEnd.push({ iid: it.iid, card: it.sc.card, key, data, ctrl: me, text: text || 'Delayed trigger', why }); },
    delayed(c, key, data = {}, text, why) { const x = C(st, c?.iid ?? c) || { iid: c, ctrl: me, owner: me }; E.pushTrigger(st, x, text || 'Delayed trigger', why || shortName(it.src), { sc: { card: it.sc.card, key }, data, ctrl: me }); },
  });
  return ctx;
}
function dedupe(st, opts) { return opts; }
function applyArrange(st, who, cards, v, verb) {
  const piles = v && typeof v === 'object' ? v : { top: cards };
  const top = (piles.top || []).filter(i => cards.includes(i));
  const rest = cards.filter(i => !top.includes(i));
  const bottom = (piles.bottom || []).filter(i => rest.includes(i));
  const gy = (piles.graveyard || []).filter(i => rest.includes(i));
  const unplaced = rest.filter(i => !bottom.includes(i) && !gy.includes(i));
  const lib = st.z[who].library;
  for (const i of cards) { const k = lib.indexOf(i); if (k >= 0) lib.splice(k, 1); }
  const finalTop = [...top, ...unplaced];
  lib.push(...finalTop.slice().reverse());
  lib.unshift(...bottom);
  for (const i of gy) { const c = E.getCard(st, i); c.zone = 'library'; lib.push(i); E.move(st, i, 'graveyard'); }
  const parts = [];
  if (finalTop.length) parts.push(`${finalTop.length} on top`);
  if (bottom.length) parts.push(`${bottom.length} on the bottom`);
  if (gy.length) parts.push(`${gy.map(i => shortName(E.cname(st, i))).join(', ')} into the graveyard`);
  E.log(st, who, `${E.pname(st, who)} ${verb === 'scry' ? 'scries' : 'surveils'} ${cards.length}: ${parts.join(', ')}`, { auto: true });
}

// ---------------------------------------------------------------- what the UI shows
// The decision currently waiting, if any: { who, kind:'announce'|'resolve', itemId, title, spec }
export function currentDecision(st) {
  if (!st.auto) return null;
  if (st.decision) return { who: st.decision.who, kind: 'resolve', itemId: st.decision.id, title: st.decision.label, iid: st.decision.iid, spec: st.decision.spec };
  const pa = pendingAnnounce(st);
  if (pa) return { who: pa.who, kind: 'announce', step: pa.step, itemId: pa.item.id, title: pa.item.label || pa.item.src, iid: pa.item.iid, spec: pa.spec };
  return null;
}
// Attack requirements and restrictions the declared attack misses (shown as a reminder; the player can still go ahead).
export function attackReminders(st, p, attacks) {
  if (!st.auto) return [];
  const out = []; const nm = c => shortName(E.cname(st, c.iid));
  const able = c => c.ctrl === p && E.isCreature(st, c) && !c.tapped && (!c.sick || E.kwOf(st, c).has('haste')) && !/Defender/.test(def(c).text || '') && !E.kwOf(st, c).has("can't attack");
  const mine = st.bf.map(a => E.getCard(st, a)).filter(c => c && able(c));
  for (const c of mine) {
    const at = attacks[c.iid];
    if (c.mustAttack && c.mustAttack.turn === st.turn.n && !E.alive(st).includes(c.mustAttack.p)) continue;
    if (c.mustAttack && c.mustAttack.turn === st.turn.n && String(at) !== String(c.mustAttack.p)) out.push(`${nm(c)} must attack ${E.pname(st, c.mustAttack.p)} this combat if able.`);
    else if (def(c).name === 'Khârn the Betrayer' && at == null) out.push(`${nm(c)} attacks each combat if able.`);
    else if (E.isGoaded(st, c) && at == null) out.push(`${nm(c)} is goaded, so it attacks each combat if able.`);
    else if (E.isGoaded(st, c) && E.goaders(st, c).includes(+at) && E.alive(st).some(o => o !== p && !E.goaders(st, c).includes(o))) out.push(`${nm(c)} is goaded, so it attacks a player other than ${E.pname(st, +at)} if able.`);
    if (at != null && def(c).name === 'Bloodthirster' && c.attackedWho?.turn === st.turn.n && c.attackedWho.ps.includes(String(at))) out.push(`${nm(c)} can't attack a player it already attacked this turn.`);
    if (at != null && st.bf.some(x => { const e = E.getCard(st, x); return e && e.attachedTo === c.iid && def(e).name === 'Assault Suit' && e.ctrl === +at; })) out.push(`${nm(c)} can't attack ${E.pname(st, +at)} (Assault Suit).`);
  }
  const seeker = st.bf.some(a => { const e = E.getCard(st, a); return e && e.ctrl !== p && def(e).name === 'Seeker of Slaanesh'; });
  if (seeker && mine.length && !Object.keys(attacks).length) out.push('Seeker of Slaanesh: you must attack with at least one creature if able.');
  return out;
}
// Can a creature block an attacker? Returns null if fine, else the reason.
export function blockProblem(st, blocker, attacker) {
  const kb = E.kwOf(st, blocker), ka = E.kwOf(st, attacker);
  if (E.planeName(st) === 'Tazeem') return "Creatures can't block (Tazeem)";
  if (ka.has('unblockable')) return `${shortName(def(attacker).name)} can't be blocked`;
  if (E.protectedFrom(st, attacker, blocker)) return `${shortName(def(attacker).name)} has protection from ${E.protectionOf(st, attacker).label}`;
  if (ka.has('flying') && !kb.has('flying') && !kb.has('reach')) return `${shortName(def(attacker).name)} has flying`;
  if (ka.has('islandwalk') && st.bf.some(a => { const e = E.getCard(st, a); return e.ctrl === blocker.ctrl && /Island/.test(def(e).type || ''); })) return `${shortName(def(attacker).name)} has islandwalk`;
  const ownText = (def(blocker).text || '').replace(/"[^"]*"/g, ''); // ignore abilities quoted for tokens it makes
  if (/can't block/i.test(ownText) && !/can't block (?:creatures|this turn)/.test(ownText)) return `${shortName(def(blocker).name)} can't block`;
  if (st.bf.some(x => { const e = E.getCard(st, x); return e && e.attachedTo === blocker.iid && /can't attack or block/.test(def(e).text || ''); })) return `${shortName(def(blocker).name)} can't block (Observed Stasis)`;
  if (/can't be blocked by creatures with greater power/.test(def(attacker).text || '') && E.pt(st, blocker)[0] > E.pt(st, attacker)[0]) return `${shortName(def(attacker).name)} can't be blocked by creatures with greater power`;
  if (kb.has("can't block")) return `${shortName(def(blocker).name)} can't block this turn`;
  const eqA = st.bf.map(x => E.getCard(st, x)).filter(e => e && e.attachedTo === attacker.iid).map(e => def(e).name);
  if (/can't be blocked by creatures with power 2 or less/.test(def(attacker).text || '') && !/^Equipped/m.test(def(attacker).text || '') && E.pt(st, blocker)[0] <= 2) return `${shortName(def(attacker).name)} can't be blocked by creatures with power 2 or less`;
  if (eqA.includes('Wrecking Ball Arm') && E.pt(st, blocker)[0] <= 2) return `${shortName(def(attacker).name)} can't be blocked by creatures with power 2 or less`;
  if (eqA.includes("Trailblazer's Boots") && st.bf.some(x => { const e = E.getCard(st, x); return e.ctrl === blocker.ctrl && E.isLand(e) && !/Basic/.test(def(e).type || ''); })) return `${shortName(def(attacker).name)} has nonbasic landwalk`;
  if (ka.has('intimidate') && !isType(def(blocker), 'Artifact') && !E.colorsOf(st, blocker).some(x => E.colorsOf(st, attacker).includes(x))) return `${shortName(def(attacker).name)} has intimidate`;
  return null;
}
