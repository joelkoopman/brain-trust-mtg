// Deterministic, event-sourced game engine. State = reduce(actions). Never uses Math.random or Date.
import { DB, def, isType, isPermanentCard, parseCost, manaAbilities, keywords, grantsFromAttachment, entersTapped, entersWithCounters, triggers, sagaChapters, shortName, COLORS, activatedAbilities } from './cards.js';
import * as A from './auto.js';

export const STEPS = ['untap', 'upkeep', 'draw', 'main1', 'combat', 'attackers', 'blockers', 'damage', 'endcombat', 'main2', 'end', 'cleanup'];
export const STEP_LABEL = { untap: 'Untap', upkeep: 'Upkeep', draw: 'Draw', main1: 'Main 1', combat: 'Begin combat', attackers: 'Attack', blockers: 'Block', damage: 'Damage', endcombat: 'End combat', main2: 'Main 2', end: 'End step', cleanup: 'Cleanup' };

export function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function shuffleArr(arr, seed) { const r = rng(seed); for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }

// ---------------- state helpers ----------------
export function newState() {
  return { seq: 0, players: [], cards: {}, z: {}, bf: [], stack: [], turn: { n: 0, active: 0, step: 'setup' }, passes: {}, combat: null, log: [], nextId: 1, over: false, winner: null, phase: 'setup', reveal: null, spells: {}, events: [], auto: false, decision: null };
}
const C = (st, iid) => st.cards[iid];
export const getCard = C;
export const alive = st => st.players.map((p, i) => i).filter(i => !st.players[i].lost);
export function pname(st, i) { return st.players[i]?.name || 'Player ' + (i + 1); }
export function cname(st, iid) { const c = C(st, iid); if (!c) return 'a card'; const d = def(c); return c.token && !c.copyOf ? d.name + ' token' : c.copyOf && c.token ? d.name + ' (copy)' : d.name; }
export function log(st, p, msg, extra) { st.log.push({ s: st.seq, p, msg, ...extra }); }
function zoneArr(st, c, zone) { if (zone === 'battlefield') return st.bf; if (zone === 'stack') return null; return st.z[c.owner]?.[zone]; }
export function zoneOf(st, p, zone) { return st.z[p][zone]; }

export function isCreature(st, c) {
  const d = def(c); if (!d) return false;
  if (c.zone === 'battlefield' && c.animated) return true;
  if (/Vehicle/.test(d.type || '') && !c.animated) return false;
  if (d.name === 'The Warring Triad') return (st.z[c.ctrl]?.graveyard.length || 0) >= 8;
  return isType(d, 'Creature');
}
export function isLand(c) { return isType(def(c), 'Land'); }

export function kwOf(st, c) {
  const d = def(c); const k = new Set(keywords(d));
  if (c.zone !== 'battlefield') return k;
  for (const a of st.bf) { const e = C(st, a); if (e && e.attachedTo === c.iid) { const g = grantsFromAttachment(def(e)); g.kw.forEach(x => k.add(x)); if (g.loseFlying) k.delete('flying'); } }
  for (const m of c.eot || []) (m.kw || []).forEach(x => k.add(x));
  for (const m of c.mods || []) (m.kw || []).forEach(x => k.add(x));
  if (c.counters?.flying) k.add('flying');
  if (c.counters?.shield) k.add('shield');
  if (st.auto && protectionOf(st, c)) k.add('protection');
  if (st.planes && k.has('flying') && c.ctrl === st.turn.active && planeName(st) === 'Phoenix Nest') k.add('lifelink');
  // simple statics from other permanents
  for (const a of st.bf) {
    const e = C(st, a); if (!e || e.ctrl !== c.ctrl || e.iid === c.iid) continue;
    const ed = def(e);
    if (ed.name === 'Red XIII, Proud Warrior' && isModified(st, c)) { k.add('vigilance'); k.add('trample'); }
    if (ed.name === 'Sphere Grid' && c.counters?.['+1/+1']) { k.add('reach'); k.add('trample'); }
    if (ed.name === 'Duskshell Crawler' && c.counters?.['+1/+1']) k.add('trample');
    if (ed.name === 'Bastion Protector' && c.isCmd) k.add('indestructible');
    if (ed.name === 'Swiftfoot Boots') { /* via attachment */ }
    if (ed.name === 'Darksteel Plate' && e.attachedTo === c.iid) k.add('indestructible');
    if (ed.name === 'Interceptor, Shadow\'s Hound' && /Assassin/.test(def(c).type || '')) k.add('menace');
    if (ed.name === 'Anger' ) {}
  }
  if (c.ctrl != null) {
    const gy = st.z[c.ctrl]?.graveyard || [];
    if (gy.some(i => C(st, i)?.name === 'Anger') && st.bf.some(i => { const e = C(st, i); return e.ctrl === c.ctrl && /Mountain/.test(def(e).type || ''); })) k.add('haste');
  }
  if (d.name === 'Kefka, Dancing Mad' && st.turn.active === c.ctrl) k.add('indestructible');
  if (st.planes && c.zone === 'battlefield') { const pn = planeName(st); if (pn === 'Gavony') k.add('vigilance'); else if (pn === 'Onakke Catacomb') k.add('deathtouch'); else if (pn === 'Sokenzan') k.add('haste'); } // plane statics apply with or without automation
  if (st.auto && c.zone === 'battlefield') {
    for (const m of c.mods || []) if (m.whileSrc) { const s = C(st, m.whileSrc); if (s && s.zone === 'battlefield' && s.ctrl === c.ctrl) (m.whileKw || []).forEach(x => k.add(x)); }
    for (const a of st.bf) { const e = C(st, a); if (!e) continue; const en = def(e).name;
      if (en === 'Eye of Nidhogg' && e.attachedTo === c.iid) { k.add('flying'); k.add('deathtouch'); }
      if (en === "Dancer's Chakrams" && c.isCmd && e.ctrl === c.ctrl && e.attachedTo && e.attachedTo !== c.iid) k.add('lifelink');
      if (e.attachedTo === c.iid) {
        if (en === "Champion's Helm" && /Legendary/.test(d.type || '')) k.add('hexproof');
        if (en === "Hero's Heirloom" && /Legendary/.test(d.type || '')) { k.add('trample'); k.add('haste'); }
        if (en === 'Lightning Greaves') k.add('shroud');
        if (en === "Drach'Nyen") k.add('menace');
        if (en === 'Assault Suit') k.add('haste');
        if (en === 'Summoning Materia') k.add('vigilance');
      }
      if (en === 'Triarch Stalker' && e.chosenOpp != null && c.attacking != null && +c.attacking === e.chosenOpp) k.add('menace');
      if (e.ctrl === c.ctrl && e.iid !== c.iid && isCreature(st, c)) {
        if (en === 'Old One Eye') k.add('trample');
        if (en === 'Bloodcrusher of Khorne') k.add('trample');
        if (en === 'Inquisitor Greyfax') k.add('vigilance');
        if (en === 'Herald of Slaanesh' && /\bDemon\b/.test(d.type || '')) k.add('haste');
        if (en === 'Winged Hive Tyrant' && Object.values(c.counters || {}).some(v => v > 0)) { k.add('flying'); k.add('haste'); }
        if (en === 'Skorpekh Lord' && e.ctrl === c.ctrl && e.iid !== c.iid && isArtifactNow(st, c)) k.add('menace');
        if (en === 'Cryptothrall' && e.ctrl === c.ctrl && e.iid !== c.iid && isArtifactNow(st, c)) k.add('hexproof');
        if (en === 'Tyranid Prime') k.add('evolve');
        if (en === 'Deathleaper, Terror Weapon' && c.enteredTurn === st.turn.n) k.add('double strike');
      } }
    if (d.name === 'Deathleaper, Terror Weapon' && c.enteredTurn === st.turn.n) k.add('double strike');
    if (st.auto && c.loseIndEot === st.turn.n) k.delete('indestructible');
    if (lostAbilities(st, c)) return new Set();
  }
  if (d.name === 'Cid, Freeflier Pilot' && st.turn.active === c.ctrl) k.add('flying');
  if (d.name === 'Lyse Hext' && (st.spells[c.ctrl]?.noncreature || 0) >= 2) k.add('double strike');
  return k;
}
export function isArtifactNow(st, c) {
  if (!c) return false; const d = def(c); if (isType(d, 'Artifact')) return true;
  if (!st.auto) return false;
  if (c.necrodermis) return true;
  if (c.zone === 'battlefield' && (c.counters?.['+1/+1'] || 0) > 0 && st.bf.some(a => { const e = C(st, a); return e && e.ctrl === c.ctrl && def(e).name === 'The Flesh Is Weak'; })) return true;
  if (isType(d, 'Creature') && st.bf.some(a => { const e = C(st, a); return e && def(e).name === 'Biotransference' && e.ctrl === (c.zone === 'battlefield' ? c.ctrl : c.owner); })) return true;
  return false;
}
export function isModified(st, c) { return Object.values(c.counters || {}).some(v => v > 0) || st.bf.some(a => C(st, a)?.attachedTo === c.iid && C(st, a).ctrl === c.ctrl); }

export function pt(st, c) {
  const d = def(c);
  let p = parseInt(d.power), t = parseInt(d.toughness);
  if (isNaN(p)) p = starPower(st, c, d); if (isNaN(t)) t = starTough(st, c, d);
  if (c.base) { p = c.base[0]; t = c.base[1]; }
  let bp = 0, bt = 0;
  for (const a of st.bf) { const e = C(st, a); if (e && e.attachedTo === c.iid) { const g = grantsFromAttachment(def(e)); if (g.base) { p = g.base[0]; t = g.base[1]; } bp += g.p; bt += g.t; if (def(e).name === "Reaper's Scythe") { bp += e.counters?.soul || 0; bt += e.counters?.soul || 0; } if (def(e).name === "Conqueror's Flail") { const n = colorsAmong(st, c.ctrl); bp += n; bt += n; } } }
  for (const m of c.eotBase || []) { p = m[0]; t = m[1]; }
  p += bp; t += bt;
  const cn = c.counters || {};
  p += (cn['+1/+1'] || 0) - (cn['-1/-1'] || 0); t += (cn['+1/+1'] || 0) - (cn['-1/-1'] || 0);
  for (const m of [...(c.eot || []), ...(c.mods || [])]) { p += m.p || 0; t += m.t || 0; }
  // anthems from permanents on the battlefield
  for (const a of st.bf) {
    const e = C(st, a); if (!e || e.ctrl !== c.ctrl) continue; const n = def(e).name;
    if (n === 'Bastion Protector' && c.isCmd) { p += 2; t += 2; }
    if (n === 'Hildibrand Manderville // Gentleman\'s Rise' && c.token && e.iid !== c.iid) { p += 1; t += 1; }
    if (n === "Dancer's Chakrams" && c.isCmd && e.attachedTo && e.attachedTo !== c.iid) { p += 2; t += 2; }
    if (st.auto && n === 'Clamavus') { const k = cn['+1/+1'] || 0; p += k; t += k; }
    if (st.auto && n === 'Skorpekh Lord' && e.iid !== c.iid && isArtifactNow(st, c)) p += 1;
    if (st.auto && n === "Drach'Nyen" && e.attachedTo === c.iid) p += e.drachPower || 0;
    if (st.auto && n === 'Ultramarines Honour Guard' && e.iid !== c.iid) { p += 1; t += 1; }
    if (st.auto && n === 'Inquisitor Greyfax' && e.iid !== c.iid) p += 1;
    if (st.auto && n === 'Caged Sun' && e.chosenColor && colorsOf(st, c).includes(e.chosenColor)) { p += 1; t += 1; }
    if (st.auto && n === 'Cranial Plating' && e.attachedTo === c.iid) p += st.bf.filter(b => { const x = C(st, b); return x && x.ctrl === e.ctrl && isArtifactNow(st, x); }).length;
    if (st.auto && n === 'Icon of Ancestry' && e.chosenType && new RegExp('\\b' + e.chosenType + '\\b').test(d.type || '')) { p += 1; t += 1; }
  }
  if (st.auto && st.bf.some(a => def(C(st, a))?.name === 'The Flesh Is Weak') && !isArtifactNow(st, c)) { p -= 1; t -= 1; }
  if (st.planes && c.zone === 'battlefield') { const pn = planeName(st);
    if (pn === 'Krosa') { p += 2; t += 2; } else if (pn === 'Sokenzan') { p += 1; t += 1; }
    else if (pn === 'Megaflora Jungle' && mvOf(c) <= 2) { p += 2; t += 2; }
    else if (pn === 'The Zephyr Maze') p += kwOf(st, c).has('flying') ? 2 : -2; }
  return [p, t];
}
function colorsAmong(st, pl) { const s = new Set(); for (const a of st.bf) { const e = C(st, a); if (e.ctrl === pl) (def(e).colors || []).forEach(x => s.add(x)); } return s.size; }
function starPower(st, c, d) {
  if (d.name === 'Avalanche of Sector 7') return st.bf.filter(a => { const e = C(st, a); return e.ctrl !== c.ctrl && isType(def(e), 'Artifact'); }).length;
  if (d.name === 'Bronze Guardian') return st.bf.filter(a => { const e = C(st, a); return e.ctrl === c.ctrl && isType(def(e), 'Artifact'); }).length;
  return 0;
}
function starTough(st, c, d) { return 0; }

export function mvOf(c) { const d = def(c); return c.token && !c.copyOf ? 0 : (d.cmc || 0); }

// ---------------- card movement ----------------
export function newCardPublic(st, props) { return newCard(st, props); }
function newCard(st, props) { const iid = 'c' + (st.nextId++); st.cards[iid] = { iid, tapped: false, counters: {}, attachedTo: null, damage: 0, dt: false, sick: true, eot: [], mods: [], ...props }; return iid; }

function removeFrom(st, c) {
  if (c.zone === 'stack') { st.stack = st.stack.filter(s => s.iid !== c.iid || s.kind !== 'spell'); return; }
  const arr = zoneArr(st, c, c.zone); if (arr) { const i = arr.indexOf(c.iid); if (i >= 0) arr.splice(i, 1); }
}

// Move a card. opts: {ctrl, pos:'top'|'bottom'|index, tapped, quiet, by, noCmdRedirect, faceDown}
export function move(st, iid, to, opts = {}) {
  const c = C(st, iid); if (!c) return;
  const from = c.zone;
  // replacement effects on leaving the battlefield: the card never goes where it was headed, so nothing "dies"
  if (st.auto && from === 'battlefield' && to !== 'battlefield' && !c.token) {
    if (to === 'graveyard' && c.exileIfDies === st.turn.n) { to = 'exile'; log(st, c.ctrl, `${shortName(cname(st, iid))} is exiled instead`, { auto: true }); }
    else if (c.unearthed && to !== 'exile') { to = 'exile'; log(st, c.ctrl, `${shortName(cname(st, iid))} is exiled instead (unearth)`, { auto: true }); }
  }
  const asked = to;
  if (c.isCmd && !opts.noCmdRedirect && (['graveyard', 'exile'].includes(to) || (st.auto && to === 'library' && opts.by !== 'owner')) && from !== 'command') {
    log(st, c.owner, `${cname(st, iid)} goes to the command zone instead`, { auto: true });
    to = 'command';
  }
  if (from === 'battlefield' && to !== 'battlefield') leaveBattlefield(st, c, st.auto ? asked : to);
  removeFrom(st, c);
  if (st.auto && from === 'graveyard' && to !== 'graveyard' && !c.token) {
    st.leftGy = st.leftGy || {}; st.leftGy[c.owner] = true;
    for (const b of st.bf.slice()) { const e = C(st, b); if (!e || e.ctrl !== c.owner || e.lastLeaveGy === st.seq) continue; for (const tr of triggers(def(e))) if (tr.ev === 'leaveGraveyard' && (/artifact card/.test(tr.text) ? isArtifactNow(st, c) : isType(def(c), 'Creature'))) { e.lastLeaveGy = st.seq; pushTrigger(st, e, tr, `${shortName(def(c).name)} left the graveyard`); } }
  }
  if (c.token && from === 'battlefield' && to !== 'battlefield') { delete st.cards[iid]; return; }
  if (c.token && to !== 'battlefield' && to !== 'stack') { delete st.cards[iid]; return; }
  c.zone = to; c.revealed = false; c.zc = (c.zc || 0) + 1;
  if (st.auto) { c.onAdventure = false; if (from === 'battlefield' && to !== 'battlefield' && !c.token && c.copyOf) { c.copyOf = null; c.copyExcept = null; c.copyEot = null; c.origCopyOf = null; } } // a card that was a copy is itself again
  if (to === 'battlefield') {
    c.enteredTurn = st.turn.n; c.monstrous = false; c.copyOf = opts.copyOf ?? (c.token ? c.copyOf : null); c.copyExcept = opts.copyExcept ?? (c.token ? c.copyExcept : null);
    c.ctrl = opts.ctrl ?? c.ctrl ?? c.owner; c.tapped = !!opts.tapped; c.sick = true; c.damage = 0; c.dt = false; c.eot = []; c.mods = c.mods || [];
    if (st.auto) { c.enteredFrom = opts.enteredFrom ?? from; if (c.grantOnEnter) { c.eot.push({ kw: c.grantOnEnter.kw || [] }); if (c.grantOnEnter.sacEot) c.sacEot = true; c.grantOnEnter = null; } }
    c.faceDown = !!opts.faceDown;
    st.bf.push(iid);
    enterBattlefield(st, c, opts);
  } else {
    c.ctrl = c.owner; c.faceDown = false; c.attacking = null; c.blocking = null;
    if (to === 'stack') return;
    const arr = st.z[c.owner][to];
    if (to === 'library' && opts.pos === 'bottom') arr.unshift(iid);
    else if (to === 'library' && typeof opts.pos === 'number') arr.splice(Math.max(0, arr.length - opts.pos), 0, iid);
    else arr.push(iid); // end of array = top of library / top of graveyard
  }
}

function leaveBattlefield(st, c, to) {
  const d = def(c);
  const had = Object.fromEntries(Object.entries(c.counters || {}).filter(([, v]) => v > 0));
  const hadAny = Object.keys(had).length > 0;
  const subj = { subject: c.iid, counters: had, zc: (c.zc || 0) + 1, wasCreature: isCreature(st, c), token: !!c.token, name: d.name, ...(st.auto && isCreature(st, c) ? { power: pt(st, c)[0], type: d.type } : {}) };
  if (st.auto && c.luciusReturn) { const lu = C(st, c.luciusReturn); if (lu && lu.zone === 'exile') pushTrigger(st, lu, 'Return Lucius the Eternal from exile to the battlefield under its owner\'s control.', `${shortName(cname(st, c.iid))} left the battlefield`, { sc: { card: 'Lucius the Eternal', key: 'return' }, data: { lucius: lu.iid }, ctrl: lu.owner }); c.luciusReturn = null; }
  if (st.planes && isCreature(st, c)) planeTrig(st, 'creatureLeaves', `${shortName(cname(st, c.iid))} left the battlefield`, c.ctrl, { ...subj, ctrl: c.ctrl });
  if (st.auto && (to === 'graveyard' || to === 'exile') && isArtifactNow(st, c)) fireAll(st, 'artifactLeaves', () => true, `${shortName(cname(st, c.iid))} ${to === 'exile' ? 'was exiled' : 'went to a graveyard'}`, { ...subj, ctrl: c.ctrl });
  if (st.auto && to === 'graveyard' && isCreature(st, c)) { const dt = st.deaths && st.deaths.n === st.turn.n ? st.deaths.k : 0; st.deaths = { n: st.turn.n, k: dt + 1 }; }
  if (st.auto && to === 'graveyard' && isCreature(st, c) && c.cryptek && c.cryptek.turn === st.turn.n) pushTrigger(st, c, 'When that creature dies this turn, return it to the battlefield tapped under your control.', 'Cryptek', { sc: { card: 'Cryptek', key: 'delayed' }, data: { ...subj, ctrl: c.cryptek.ctrl }, ctrl: c.cryptek.ctrl });
  // dies triggers
  if (to === 'graveyard' && isCreature(st, c)) {
    fireCard(st, c, 'dies');
    for (const a of st.bf) { const e = C(st, a); if (!e || e.iid === c.iid) continue; for (const tr of triggers(def(e))) {
      if (tr.ev === 'yourCreatureDies' && e.ctrl === c.ctrl && (!tr.other || e.iid !== c.iid)) {
        if (def(e).name === 'Luminous Broodmoth' && kwOf(st, c).has('flying')) continue;
        pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} died`, { data: subj });
      }
      if (tr.ev === 'anyCreatureDies') pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} died`, { oncePerTurn: /only once each turn/.test(tr.text), data: subj });
    } }
    if (st.auto && kwOf(st, c).has('undying') && !(c.counters?.['+1/+1'] > 0)) pushTrigger(st, c, 'Undying — return it to the battlefield with a +1/+1 counter on it.', 'died', { sc: { card: '__generic', key: 'undying' }, data: subj });
    if (st.auto) fireAll(st, 'oppCreatureDies', e => e.ctrl !== c.ctrl, `${shortName(cname(st, c.iid))} died`, { ...subj, player: c.ctrl });
    if (st.auto && (c.counters?.infection || 0) > 0) fireAll(st, 'infectedDies', e => e.iid !== c.iid, `${shortName(cname(st, c.iid))} died with an infection counter`, subj);
    if (st.auto) for (const a of st.bf) { const e = C(st, a); if (e && e.attachedTo === c.iid) for (const tr of triggers(def(e))) if (tr.ev === 'equippedDies') pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} died`, { data: subj }); }
    if (st.auto && c.blitzed) pushTrigger(st, c, 'Blitz — when this creature dies, draw a card.', 'died', { sc: { card: '__generic', key: 'blitzDraw' }, data: subj });
    if (st.auto && c.returnOnDeath === st.turn.n) pushTrigger(st, c, 'When that creature dies this turn, return that card to its owner\'s hand.', 'Together Forever', { sc: { card: 'Together Forever', key: 'delayed' }, data: subj });
  }
  if (hadAny) for (const a of st.bf) { const e = C(st, a); if (e && e.iid !== c.iid && e.ctrl === c.ctrl) for (const tr of triggers(def(e))) if (tr.ev === 'yourPermLeaves' && /had counters|Resourceful/.test(tr.text + def(e).name)) pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} left with counters: ${fmtCounters(c.counters)}`, { data: subj }); }
  if (to === 'graveyard' && (st.auto || !c.token)) for (const a of st.bf) { const e = C(st, a); if (e && e.iid !== c.iid && e.ctrl === c.ctrl) for (const tr of triggers(def(e))) if (tr.ev === 'yourPermLeaves' && /put into a graveyard/.test(tr.text)) { if (st.auto && /if it had one or more counters/.test(tr.text) && !hadAny) continue; pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} went to the graveyard`, { data: subj }); } }
  if (st.auto && to === 'graveyard') fireCard(st, c, 'toGraveyardSelf', 'put into a graveyard');
  // detach things attached to it
  for (const a of st.bf) { const e = C(st, a); if (e && e.attachedTo === c.iid) e.attachedTo = null; }
  c.attachedTo = null; c.tapped = false; c.counters = {}; c.damage = 0; c.dt = false; c.eot = []; c.mods = []; c.base = null; c.animated = false; c.attacking = null; c.blocking = null; c.eotBase = null; c.preventToCounters = false; c.monstrous = false;
  if (st.auto) for (const k of ['exileEot', 'unearthed', 'sacEot', 'blitzed', 'exileIfDies', 'necrodermis', 'attackedTurn', 'attackedWho', 'mustAttack']) if (k in c) delete c[k]; // a new object once it leaves
  if (c.goaded) c.goaded = false; // goad ends when it leaves, with or without automation
  if (st.combat) { delete st.combat.attackers[c.iid]; delete st.combat.blocks[c.iid]; for (const k in st.combat.blocks) if (st.combat.blocks[k] === c.iid) delete st.combat.blocks[k]; }
  // "until this leaves the battlefield" exiles come back
  const back = Object.values(st.cards).filter(x => x.zone === 'exile' && x.exiledUntil && x.exiledUntil.src === c.iid && x.exiledUntil.zc === c.zc);
  if (back.length) st.pendingReturns = (st.pendingReturns || []).concat(back.map(x => x.iid));
}
function flushReturns(st) {
  while (st.pendingReturns && st.pendingReturns.length) {
    const iid = st.pendingReturns.shift(); const x = C(st, iid); if (!x || x.zone !== 'exile') continue;
    if (st.players[x.owner]?.lost) { x.exiledUntil = null; continue; } // its owner has left the game
    x.exiledUntil = null; move(st, iid, 'battlefield', { ctrl: x.owner });
    log(st, x.owner, `${shortName(cname(st, iid))} returns to the battlefield`, { auto: true });
  }
}

function enterBattlefield(st, c, opts) {
  const d = def(c);
  const ctx = {
    controlsType: t => st.bf.some(a => { const e = C(st, a); return e.ctrl === c.ctrl && e.iid !== c.iid && (def(e).type || '').includes(t); }),
    basicCount: () => st.bf.filter(a => { const e = C(st, a); return e.ctrl === c.ctrl && /Basic/.test(def(e).type || ''); }).length,
    landCount: () => st.bf.filter(a => { const e = C(st, a); return e.ctrl === c.ctrl && e.iid !== c.iid && isLand(e); }).length,
    anyLife13: () => st.players.some(p => !p.lost && p.life <= 13),
    opponents: () => alive(st).length - 1,
    handHasType: (a, b) => st.z[c.ctrl].hand.some(i => { const t = def(C(st, i)).type || ''; return t.includes(a) || t.includes(b); }),
  };
  if (!opts.tapped && opts.entersTapped !== false && entersTapped(d, ctx)) c.tapped = true;
  if (st.bf.some(a => { const e = C(st, a); return e.ctrl !== c.ctrl && def(e).name === 'Authority of the Consuls'; }) && isCreature(st, c)) c.tapped = true;
  const ec = entersWithCounters(d, opts.x || 0);
  const add = {};
  for (const k in ec) add[k] = (add[k] || 0) + ec[k];
  if (opts.extraCounters) for (const k in opts.extraCounters) add[k] = (add[k] || 0) + opts.extraCounters[k];
  if (!c.token && isCreature(st, c) && c.iid) for (const a of st.bf) { const e = C(st, a); if (e.ctrl === c.ctrl && e.iid !== c.iid && def(e).name === "Tromell, Seymour's Butler") add['+1/+1'] = (add['+1/+1'] || 0) + 1; }
  if (st.auto && d.name === 'Sautekh Immortal' && st.deaths && st.deaths.n === st.turn.n) add['+1/+1'] = (add['+1/+1'] || 0) + st.deaths.k;
  if (st.auto && d.name === 'The Swarmlord') { const casts = Object.values(st.players[c.ctrl]?.tax || {}).reduce((x, y) => x + y, 0); if (casts) add['+1/+1'] = (add['+1/+1'] || 0) + 2 * casts; }
  if (isCreature(st, c) && add['+1/+1']) add['+1/+1'] += hasHardenedScales(st, c.ctrl);
  if (c.kicks) add.charge = c.kicks;
  for (const k in add) if (add[k] > 0) c.counters[k] = (c.counters[k] || 0) + add[k];
  c.xPaid = opts.x || 0;
  if (opts.quiet) return;
  const put = Object.fromEntries(Object.entries(add).filter(([k, v]) => v > 0 && k !== 'lore'));
  if (st.auto && Object.keys(put).length) notePut(st, c, put, c.ctrl);
  if (st.auto && c.token) { if (st.tokenBatch) st.tokenBatch.made.push(c.ctrl); else fireAll(st, 'tokensEnter', e => e.ctrl === c.ctrl, 'tokens entered', { subject: c.iid }); }
  if (st.auto && isCreature(st, c)) { st.creatureEntered = st.creatureEntered || {}; st.creatureEntered[c.ctrl] = st.turn.n; c.enteredTurn = st.turn.n; }
  // triggers
  fireCard(st, c, 'etb');
  if (st.auto) fireCard(st, c, 'partnerWith', 'entered');
  if (st.auto && (d.kw || []).includes('Ravenous') && (opts.x || 0) >= 5) pushTrigger(st, c, 'Ravenous — X was 5 or more, so draw a card.', 'entered', { sc: { card: '__generic', key: 'ravenousDraw' } });
  if (st.auto && isLand(c)) for (const gi of st.z[c.ctrl].graveyard.slice()) { const gc = C(st, gi); if (gc && A.hasScript(def(gc).name, 'gyLandfall')) pushTrigger(st, gc, 'Whenever a land you control enters, you may pay to return this card from your graveyard to your hand.', 'a land entered', { sc: { card: def(gc).name, key: 'gyLandfall' } }); }
  if (st.planes && isCreature(st, c)) planeTrig(st, 'creatureEnters', `${shortName(d.name)} entered`, c.ctrl, { subject: c.iid, token: !!c.token });
  if (st.planes && isLand(c)) planeTrig(st, 'landEnters', `${shortName(d.name)} entered`, c.ctrl, { subject: c.iid });
  if (st.auto) {
    const hm = (d.text || '').match(/Hideaway (\d)/); if (hm) pushTrigger(st, c, `Hideaway ${hm[1]} — look at the top ${hm[1]} cards of your library, exile one face down, then put the rest on the bottom in a random order.`, 'entered', { ev: 'hideaway' });
    if (/^Job select/m.test(d.text || '')) pushTrigger(st, c, 'Job select — create a 1/1 colorless Hero creature token, then attach this Equipment to it.', 'entered', { sc: { card: '__generic', key: 'jobSelect' } });
    if (isLand(c)) fireAll(st, 'oppLandEnters', e => e.ctrl !== c.ctrl, `${shortName(d.name)} entered`, { player: c.ctrl, subject: c.iid });
    if (c.isCmd && isCreature(st, c)) fireAll(st, 'cmdEntersOrAttacks', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered`, { subject: c.iid });
    if (isCreature(st, c) && /Legendary/.test(d.type || '')) fireAll(st, 'legendaryEnters', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered`, { subject: c.iid });
    if (isLand(c) && c.enteredFrom !== 'hand') fireAll(st, 'landNotFromHand', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered`, { subject: c.iid });
    if (isArtifactNow(st, c)) fireAll(st, 'artifactEnters', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered`, { subject: c.iid, token: !!c.token, creature: isCreature(st, c), vehicle: /Vehicle/.test(d.type || '') });
    if (c.enteredFrom === 'graveyard' && isCreature(st, c)) fireAll(st, 'fromGyEnters', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered from the graveyard`, { subject: c.iid });
  }
  const sg = sagaChapters(d); if (sg && c.counters.lore) pushTrigger(st, c, `Chapter ${roman(c.counters.lore)} — ${sg.ch[c.counters.lore] || ''}`, 'Saga', { ev: 'saga' + c.counters.lore });
  const subj = { subject: c.iid, zc: c.zc };
  if (isLand(c)) fireAll(st, 'landfall', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered`, subj);
  if (isCreature(st, c)) {
    const [cp, ct] = pt(st, c);
    for (const a of st.bf) { const e = C(st, a); if (!e) continue; for (const tr of triggers(def(e))) {
      if (tr.ev === 'creatureEnters' && e.ctrl === c.ctrl && (!tr.other || e.iid !== c.iid) && !(e.iid === c.iid && /^Whenever another|other/.test(tr.text) )) { if (e.iid === c.iid && tr.other) continue; pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} entered`, { data: subj }); }
      if (tr.ev === 'oppCreatureEnters' && e.ctrl !== c.ctrl) pushTrigger(st, e, tr, `${shortName(cname(st, c.iid))} entered`, { data: subj });
    }
      // evolve
      if (st.auto && e.iid !== c.iid && e.ctrl === c.ctrl && isCreature(st, e) && kwOf(st, e).has('evolve')) { const [ep, et] = pt(st, e); if (cp > ep || ct > et) pushTrigger(st, e, 'Evolve — put a +1/+1 counter on this creature (a bigger creature entered).', `${shortName(cname(st, c.iid))} entered`, A.hasScript(def(e).name, 'evolve') ? { ev: 'evolve', data: subj } : { sc: { card: '__generic', key: 'evolve' }, data: subj }); }
    }
  }
  if (/Equipment/.test(d.type || '')) fireAll(st, 'equipmentEnters', e => e.ctrl === c.ctrl, `${shortName(d.name)} entered`, st.auto ? { subject: c.iid } : undefined);
}
// Counters were put on a permanent (as it entered or later): record it and fire "counters" triggers.
function notePut(st, c, kinds, by) {
  st.counterPut = st.counterPut || {};
  if (isCreature(st, c)) st.counterPut[by] = true;
  c.ctrTurn = st.turn.n;
  const total = Object.values(kinds).reduce((x, y) => x + y, 0); if (!total) return;
  for (const a of st.bf) { const e = C(st, a); if (!e) continue; for (const tr of triggers(def(e))) {
    if (tr.ev !== 'counters') continue;
    if (/^Whenever a \+1\/\+1 counter is put on this creature/.test(tr.text)) { if (e.iid === c.iid && kinds['+1/+1']) for (let k = 0; k < kinds['+1/+1']; k++) pushTrigger(st, e, tr, 'a +1/+1 counter was put on it', { data: { subject: c.iid } }); continue; }
    if (e.ctrl !== by || !isCreature(st, c)) continue;
    if (/creature you don't control/.test(tr.text)) { if (c.ctrl !== by) pushTrigger(st, e, tr, `counters on ${shortName(cname(st, c.iid))}`, { data: { subject: c.iid } }); continue; }
    if (/Whenever you put one or more counters on a creature/.test(tr.text)) pushTrigger(st, e, tr, `counters on ${shortName(cname(st, c.iid))}`, { data: { subject: c.iid } });
  } }
}
// Put counters on a permanent: applies Hardened Scales and fires triggers. kinds: {kind: n}. Returns what was added.
export function putCounters(st, iid, kinds, by, quiet) {
  const c = C(st, iid); if (!c || c.zone !== 'battlefield') return {};
  const add = {};
  for (const [k, n0] of Object.entries(kinds)) { let n = n0; if (n <= 0) continue; if (k === '+1/+1' && isCreature(st, c)) n += hasHardenedScales(st, c.ctrl); add[k] = n; c.counters[k] = (c.counters[k] || 0) + n; }
  if (!Object.keys(add).length) return add;
  if (!quiet) log(st, by, `${shortName(cname(st, iid))} gets ${fmtCounters(add)} counter${Object.values(add).reduce((x, y) => x + y, 0) > 1 ? 's' : ''}`, { auto: true });
  notePut(st, c, add, by);
  return add;
}
export function removeCounters(st, iid, kind, n) { const c = C(st, iid); if (!c) return 0; const have = c.counters[kind] || 0; const r = Math.min(have, n); c.counters[kind] = have - r; if (!c.counters[kind]) delete c.counters[kind]; return r; }
export function proliferate(st, by, iids, players) {
  const names = [];
  for (const i of iids) { const c = C(st, i); if (!c || c.zone !== 'battlefield') continue; const kinds = {}; for (const k of Object.keys(c.counters)) if (c.counters[k] > 0) kinds[k] = 1; if (Object.keys(kinds).length) { putCounters(st, i, kinds, by, true); names.push(shortName(cname(st, i))); } }
  for (const pi of players) { if (st.players[pi].poison > 0) { st.players[pi].poison++; names.push(pname(st, pi) + ' (poison)'); } }
  log(st, by, `${pname(st, by)} proliferates: ${names.join(', ') || 'nothing'}`);
}
// Destroy: indestructible survives; a shield counter is removed instead.
export function destroy(st, iid, by) {
  const c = C(st, iid); if (!c || c.zone !== 'battlefield') return false;
  if (kwOf(st, c).has('indestructible')) { log(st, by, `${shortName(cname(st, iid))} is indestructible`, { auto: true }); return false; }
  if (c.counters?.shield) { c.counters.shield--; if (!c.counters.shield) delete c.counters.shield; log(st, by, `${shortName(cname(st, iid))} loses a shield counter instead of being destroyed`, { auto: true }); return false; }
  move(st, iid, 'graveyard'); return true;
}
function hasHardenedScales(st, p) { return st.bf.filter(a => { const e = C(st, a); return e.ctrl === p && def(e).name === 'Hardened Scales'; }).length; }
const roman = n => ['', 'I', 'II', 'III', 'IV', 'V', 'VI'][n] || n;
export const fmtCounters = cn => Object.entries(cn || {}).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`).join(', ');

// ---------------- triggers (reminders on the stack) ----------------
export function pushTrigger(st, c, text, why, extra = {}) {
  let ev = extra.ev; if (text && typeof text === 'object') { if (text.v2 && !st.auto) return; ev = ev || text.ev; text = text.text; }
  if (st.auto && !extra.sc && c.zone === 'battlefield' && lostAbilities(st, c)) return;
  if (extra.oncePerTurn) { st.once = st.once || {}; const k = c.iid + text; if (st.once[k] === st.turn.n) return; st.once[k] = st.turn.n; }
  if (st.auto && st.phase === 'play' && st.players[extra.ctrl ?? c.ctrl ?? c.owner]?.lost) return; // nothing triggers for a player who has left
  st.trigN = (st.trigN || 0) + 1;
  const item = { id: 't' + st.trigN, kind: 'trigger', iid: c.iid, src: def(c).name, img: def(c).img, ctrl: extra.ctrl ?? c.ctrl ?? c.owner, text, why, ev };
  if (extra.data) item.data = extra.data;
  if (st.auto && A.prepareTrigger(st, item, c, extra) === false) return;
  st.stack.push(item);
  st.passes = {};
}
// Triggers that went on the stack at the same time: the active player's go on first (so they resolve last), then
// each other player's in turn order. Each player's own stay in the order they triggered (they can move them).
function apnapOrder(st, trig0) {
  if (!st.auto || st.phase !== 'play') return;
  const isNew = it => it.kind === 'trigger' && +String(it.id).slice(1) > trig0 && !(st.decision && st.decision.id === it.id);
  let k = st.stack.length; while (k > 0 && isNew(st.stack[k - 1])) k--;
  const fresh = st.stack.slice(k); if (fresh.length < 2) return;
  const N = st.players.length; const a = st.turn.active;
  const ord = fresh.map((it, i) => ({ it, i, r: ((it.ctrl ?? a) - a + N) % N }));
  ord.sort((x, y) => x.r - y.r || x.i - y.i);
  if (ord.every((o, i) => o.i === i)) return;
  st.stack.splice(k, fresh.length, ...ord.map(o => o.it));
}
export function lostAbilities(st, c) { return st.bf.some(a => { const e = C(st, a); return e && e.attachedTo === c.iid && /loses all abilities/.test(def(e).text || ''); }); }
function fireCard(st, c, ev, why, data) { const seen = new Set(); for (const tr of triggers(def(c))) if (tr.ev === ev) { if (st.auto) { if (seen.has(tr.text)) continue; seen.add(tr.text); } pushTrigger(st, c, tr, why, { data }); } }
function fireAll(st, ev, filter, why, data) { for (const a of st.bf.slice()) { const e = C(st, a); if (!e || !filter(e)) continue; for (const tr of triggers(def(e))) if (tr.ev === ev) pushTrigger(st, e, tr, why, { data }); } }

// ---------------- setup ----------------
export const BOT_STYLES = ['timid', 'normal', 'aggressive']; // how a computer seat plays
function setup(st, a) {
  st.players = a.seats.map((s, i) => ({ uid: s.uid, name: s.name, deck: s.deck, commander: s.commander, ...(s.bot ? { bot: true, style: BOT_STYLES.includes(s.style) ? s.style : 'normal' } : {}), life: 40, poison: 0, cmdDmg: {}, lost: false, why: '', landDrops: 0, mull: 0, kept: false, pool: {}, monarch: false, emptyDraw: false, tax: {}, seat: i }));
  st.z = {};
  st.players.forEach((p, i) => {
    st.z[i] = { library: [], hand: [], graveyard: [], exile: [], command: [] };
    const deck = DB.decks[p.deck];
    for (const [name, n] of deck.cards) for (let k = 0; k < n; k++) {
      const iid = newCard(st, { name, owner: i, ctrl: i, zone: name === p.commander ? 'command' : 'library' });
      if (name === p.commander) { st.cards[iid].isCmd = true; st.z[i].command.push(iid); } else st.z[i].library.push(iid);
    }
    shuffleArr(st.z[i].library, (a.seed + i * 7919) >>> 0);
  });
  st.first = a.first % st.players.length;
  st.auto = !!a.auto; st.quick = !!(a.auto && a.quick);
  if (a.planechase && (DB.planes || []).length) { // a shared planar deck, shuffled; the first plane flips when play begins
    const ids = DB.planes.filter(n => DB.cards[n]).map(n => newCard(st, { name: n, owner: 0, ctrl: 0, zone: 'planar' }));
    shuffleArr(ids, (a.seed ^ 0x5eed) >>> 0);
    st.planes = { deck: ids, cur: null, rolls: { turn: 0, n: 0 }, last: null };
  }
  st.players.forEach((p, i) => draw(st, i, 7, true));
  st.phase = 'mulligan';
  log(st, null, `Game set up. ${pname(st, st.first)} goes first. Everyone draws seven.`);
}

export function draw(st, p, n, quiet) {
  const lib = st.z[p].library; let drawn = 0; let tombs = 0;
  for (let i = 0; i < n; i++) {
    if (!lib.length) {
      // Out of the Tombs: instead return a creature card from your graveyard; you lose only if you can't
      const oot = st.auto && st.phase === 'play' && st.bf.map(a => C(st, a)).find(e => e && e.ctrl === p && def(e).name === 'Out of the Tombs');
      if (oot && st.z[p].graveyard.filter(g => isType(def(C(st, g)), 'Creature')).length > tombs) { tombs++; pushTrigger(st, oot, 'Instead of drawing from an empty library, return a creature card from your graveyard to the battlefield.', 'draw from an empty library', { sc: { card: 'Out of the Tombs', key: 'emptyDraw' }, ctrl: p }); continue; }
      st.players[p].emptyDraw = true; break;
    }
    const iid = lib.pop(); const c = C(st, iid); c.zone = 'hand'; st.z[p].hand.push(iid); drawn++;
    if (st.phase === 'play') {
      st.drawsThisTurn = st.drawsThisTurn || {}; st.drawsThisTurn[p] = (st.drawsThisTurn[p] || 0) + 1;
      if (st.auto && st.drawsThisTurn[p] === 1 && /^Miracle \{/m.test(def(c).text || '')) c.miracleDraw = st.turn.n; // only its owner's screen shows the miracle chance
      if (st.auto && st.drawsThisTurn[p] === 1 && /Instant|Sorcery/.test(def(c).type || '')) { const eh = st.bf.map(b => C(st, b)).find(e => e && e.ctrl === p && def(e).name === 'Inquisitor Eisenhorn'); if (eh) { st.reveal = { by: p, iids: [iid], seq: st.seq }; c.revealed = st.seq; log(st, p, `${pname(st, p)} reveals ${cname(st, iid)} as they draw it (Inquisitor Eisenhorn)`); pushTrigger(st, eh, 'Whenever you reveal an instant or sorcery card this way, create Cherubael, a legendary 4/4 black Demon creature token with flying.', `revealed ${shortName(cname(st, iid))}`, { sc: { card: 'Inquisitor Eisenhorn', key: 'cherubael' }, ctrl: p }); } }
      if (st.auto && st.drawsThisTurn[p] === 3) for (const a of st.bf.slice()) { const e = C(st, a); if (e && e.attachedTo && A.hasScript(def(e).name, 'equippedCast') && C(st, e.attachedTo)?.ctrl === p) pushTrigger(st, e, 'Third card this turn: put a +1/+1 counter on the equipped creature.', 'you drew your third card', { ev: 'equippedCast', data: { subject: e.attachedTo } }); }
      for (const a of st.bf) { const e = C(st, a); for (const tr of triggers(def(e))) {
        if (tr.ev === 'youDraw' && e.ctrl === p) pushTrigger(st, e, tr, 'you drew a card', { data: { player: p } });
        if (tr.ev === 'oppDraw' && e.ctrl !== p && st.turn.active !== p) pushTrigger(st, e, tr, `${pname(st, p)} drew off-turn`, { oncePerTurn: true });
      } }
    }
  }
  if (!quiet) log(st, p, `${pname(st, p)} draws ${drawn === 1 ? 'a card' : drawn + ' cards'}${drawn < n ? ' (library empty!)' : ''}`);
  return drawn;
}

function allKept(st) { return st.players.every(p => p.kept); }
// Phasing (version 2): phased-out permanents sit outside the battlefield until their controller's next turn.
export function phaseOut(st, iid) {
  const c = C(st, iid); if (!c || c.zone !== 'battlefield') return;
  const all = [c, ...st.bf.map(a => C(st, a)).filter(e => e && e.attachedTo === c.iid)];
  for (const x of all) { removeFrom(st, x); x.zone = 'phased'; x.phasedCtrl = c.ctrl; x.attacking = null; x.blocking = null; if (st.combat) { delete st.combat.attackers[x.iid]; delete st.combat.blocks[x.iid]; } }
  log(st, c.ctrl, `${shortName(cname(st, iid))} phases out${all.length > 1 ? ' (with what is attached to it)' : ''} until ${pname(st, c.ctrl)}'s next turn`, { auto: true });
}
function phaseIn(st, p) {
  const back = Object.values(st.cards).filter(x => x.zone === 'phased' && x.phasedCtrl === p);
  for (const x of back) { x.zone = 'battlefield'; x.phasedCtrl = null; st.bf.push(x.iid); }
  if (back.length) log(st, p, `${back.map(x => shortName(cname(st, x.iid))).join(', ')} phase${back.length > 1 ? '' : 's'} in`, { auto: true });
}

// ---------------- turn structure ----------------
function beginTurn(st, p) {
  st.turn.active = p; st.turn.n++; st.turn.step = 'untap';
  st.players.forEach(pl => { pl.landDrops = 0; pl.pool = {}; });
  st.spells = {}; st.drawsThisTurn = {}; st.leftGy = {}; st.lifeLost = {}; st.lifeGained = {}; st.counterPut = {}; st.hitsThisTurn = [];
  if (st.auto) { st.combatN = 0; st.extraCombats = 0; phaseIn(st, p); }
  if (st.attackTax && st.attackTax[p]) { delete st.attackTax[p]; log(st, p, `The attack tax on ${pname(st, p)} ends`, { auto: true }); }
  log(st, p, `— Turn ${st.turn.n}: ${pname(st, p)} —`, { turnStart: true });
  // untap
  for (const a of st.bf) { const c = C(st, a); if (c.ctrl !== p) continue; c.sick = false; if (c.noUntap || !c.tapped) continue; if (c.counters?.stun > 0) { c.counters.stun--; log(st, p, `${shortName(cname(st, a))} stays tapped (stun counter removed)`); continue; } c.tapped = false; if (st.auto && A.hasScript(def(c).name, 'untapped')) pushTrigger(st, c, 'Whenever this becomes untapped, you may pay {2}. If you do, draw a card.', 'untapped', { ev: 'untapped' }); }
  if (planeName(st) === 'Horizon Boughs') for (const a of st.bf) { const c = C(st, a); if (c && c.ctrl !== p && c.tapped && !c.noUntap && !(c.counters?.stun > 0)) c.tapped = false; } // all permanents untap
  st.holds = {};
}

function enterStep(st, step) {
  st.turn.step = step; st.passes = {}; st.holds = {};
  const p = st.turn.active;
  st.players.forEach(pl => pl.pool = {}); if (st.genomic) st.genomic = {};
  if (step === 'upkeep') {
    if (st.planes) planeTrig(st, 'upkeep', 'upkeep', p);
    for (const a of st.bf.slice()) { const e = C(st, a); if (!e) continue; for (const tr of triggers(def(e))) if (tr.ev === 'upkeep' && (tr.whose === 'each' || (tr.whose === 'opp' ? e.ctrl !== p : e.ctrl === p))) pushTrigger(st, e, tr, 'upkeep', tr.whose === 'opp' ? { data: { player: p } } : {}); }
    if (st.auto) for (const i of st.z[p].exile.slice()) { const x = C(st, i); if (x && x.rebound) pushTrigger(st, x, `Rebound — you may cast ${shortName(def(x).name)} from exile without paying its mana cost.`, 'rebound', { sc: { card: '__generic', key: 'rebound' } }); }
  }
  if (step === 'draw') {
    const twoPlayerFirst = st.turn.n === 1 && st.players.length === 2;
    if (!twoPlayerFirst) draw(st, p, 1);
    if (planeName(st) === 'Panopticon') { log(st, p, 'Panopticon: an additional card', { auto: true }); draw(st, p, 1); }
    for (const a of st.bf.slice()) { const e = C(st, a); if (!e || e.ctrl !== p) continue; for (const tr of triggers(def(e))) if (tr.ev === 'drawStep') pushTrigger(st, e, tr, 'draw step'); }
  }
  if (step === 'main1' && st.auto) for (const gi of st.z[p].graveyard.slice()) { const gc = C(st, gi); if (gc && A.hasScript(def(gc).name, 'gyMain1')) pushTrigger(st, gc, 'At the beginning of your first main phase, you may discard two cards. If you do, return this card from your graveyard to your hand.', 'first main phase', { sc: { card: def(gc).name, key: 'gyMain1' } }); }
  if (step === 'main1' && st.planes) planeTrig(st, 'main1', 'first main phase', p);
  if (step === 'main1') {
    // sagas: add lore counter after draw step
    for (const a of st.bf.slice()) { const e = C(st, a); if (!e || e.ctrl !== p) continue; const sg = sagaChapters(def(e)); if (sg) { e.counters.lore = (e.counters.lore || 0) + 1; pushTrigger(st, e, `Chapter ${roman(e.counters.lore)} — ${sg.ch[e.counters.lore] || ''}`, 'Saga', { ev: 'saga' + e.counters.lore }); } }
  }
  if (step === 'combat') {
    if (st.auto) st.combatN = (st.combatN || 0) + 1;
    for (const a of st.bf.slice()) { const e = C(st, a); if (!e || e.ctrl !== p) continue; for (const tr of triggers(def(e))) if (tr.ev === 'beginCombat') pushTrigger(st, e, tr, 'beginning of combat'); }
    st.combat = { attackers: {}, blocks: {}, blockOrder: {}, declared: false, blocksDone: {}, fsDone: false, regDone: false, blocked: {} };
  }
  if (step === 'damage') { combatDamage(st); }
  if (step === 'endcombat') { for (const a of st.bf) { const c = C(st, a); c.attacking = null; c.blocking = null; } st.combat = null; }
  if (step === 'main2') { for (const a of st.bf.slice()) { const e = C(st, a); if (!e || e.ctrl !== p) continue; for (const tr of triggers(def(e))) if (tr.ev === 'main2') pushTrigger(st, e, tr, 'second main phase'); } }
  if (step === 'end') {
    if (st.planes) planeTrig(st, 'endStep', 'end step', p);
    if (st.auto && st.delayedEnd && st.delayedEnd.length) { const q = st.delayedEnd; st.delayedEnd = []; for (const x of q) { const host = C(st, x.iid) || { iid: x.iid, ctrl: x.ctrl, owner: x.ctrl }; pushTrigger(st, host, x.text, x.why || 'next end step', { sc: { card: x.card, key: x.key }, data: x.data, ctrl: x.ctrl }); } }
    for (const a of st.bf.slice()) { const e = C(st, a); if (!e) continue; for (const tr of triggers(def(e))) if (tr.ev === 'endStep' && (tr.whose === 'each' || (tr.whose === 'you' && e.ctrl === p) || (tr.whose === 'opp' && e.ctrl !== p))) pushTrigger(st, e, tr, 'end step'); }
    { const m = st.players.findIndex(x => x.monarch && !x.lost); if (m === p) { st.trigN = (st.trigN || 0) + 1; st.stack.push({ id: 't' + st.trigN, kind: 'trigger', iid: null, src: 'The Monarch', ctrl: m, text: 'At the beginning of your end step, draw a card.', why: 'monarch', auto: { draw: 1, who: m } }); } }
    for (const a of st.bf.slice()) { const e = C(st, a); if (e && e.sacEot) pushTrigger(st, e, 'Sacrifice this creature at the beginning of the next end step.', 'end step', st.auto ? { sc: { card: '__generic', key: 'sacEot' }, data: { subject: e.iid, zc: e.zc } } : {}); if (e && e.exileEot) pushTrigger(st, e, 'Exile this creature (unearth/blitz).', 'end step', st.auto ? { sc: { card: '__generic', key: 'exileEot' }, data: { subject: e.iid, zc: e.zc } } : undefined); }
  }
  if (step === 'cleanup') {
    if (st.auto) { const hn = st.z[p].hand.length; const noMax = !!st.noMaxHand?.[p] || planeName(st) === 'Stairs to Infinity' || st.bf.some(a => { const e = C(st, a); return e && e.ctrl === p && /no maximum hand size/i.test(def(e).text || ''); }); if (hn > 7 && !noMax) { st.trigN = (st.trigN || 0) + 1; st.stack.push({ id: 't' + st.trigN, kind: 'trigger', iid: null, src: 'Hand size', ctrl: p, text: `Discard down to seven cards (${hn} in hand).`, why: 'cleanup', sc: { card: '__generic', key: 'handSize' } }); st.passes = {}; } }
    if (st.auto) for (const a of st.bf) { const c = C(st, a); if (c && c.ctrlUntilEot) { const b = c.ctrlUntilEot.back; c.ctrlUntilEot = null; if (c.ctrl !== b) { c.ctrl = b; log(st, b, `${shortName(cname(st, c.iid))} returns to ${pname(st, b)}'s control`, { auto: true }); } } }
    for (const a of st.bf) { const c = C(st, a); c.damage = 0; c.dt = false; c.eot = []; c.eotBase = null; if (c.animated === 'eot') c.animated = false; if (st.auto && c.copyEot) { c.copyOf = c.origCopyOf || null; c.copyExcept = null; c.copyEot = null; c.origCopyOf = null; } }
  }
}

// Move through steps that need no input; stop where players act or triggers wait.
function autoAdvance(st) {
  for (let guard = 0; guard < 20; guard++) {
    if (st.stack.length || st.over) return;
    const s = st.turn.step;
    if (s === 'untap') { enterStep(st, 'upkeep'); continue; }
    if (s === 'upkeep') { enterStep(st, 'draw'); continue; }
    if (s === 'draw') { enterStep(st, 'main1'); continue; }
    if (s === 'combat') { enterStep(st, 'attackers'); return; }
    if (s === 'endcombat') { if (st.auto && st.extraCombats > 0) { st.extraCombats--; log(st, st.turn.active, 'Additional combat phase', { auto: true }); enterStep(st, 'combat'); return; } enterStep(st, 'main2'); return; }
    if (s === 'end') { enterStep(st, 'cleanup'); continue; }
    if (s === 'cleanup') { nextTurn(st); return; }
    return;
  }
}
function nextTurn(st) {
  while (st.extraTurns?.length) { const q = st.extraTurns.shift(); if (st.players[q] && !st.players[q].lost) { log(st, q, `${pname(st, q)} takes an extra turn`, { auto: true }); beginTurn(st, q); return; } }
  const n = st.players.length; let p = st.turn.active;
  for (let i = 0; i < n; i++) { p = (p + 1) % n; if (!st.players[p].lost) break; }
  beginTurn(st, p);
}

function nextStep(st) {
  const s = st.turn.step;
  if (s === 'attackers' && st.combat && !Object.keys(st.combat.attackers).length) { enterStep(st, 'endcombat'); return; }
  if (s === 'damage' && st.combat && st.combat.needsRegular) { combatDamage(st); return; }
  if (s === 'cleanup') { nextTurn(st); return; }
  if (s === 'main2' && st.combatAfterMain2 === st.turn.n) { st.combatAfterMain2 = null; log(st, st.turn.active, 'Additional combat phase', { auto: true }); enterStep(st, 'combat'); return; }
  if (s === 'endcombat' && st.auto && st.extraCombats > 0) { st.extraCombats--; log(st, st.turn.active, 'Additional combat phase', { auto: true }); enterStep(st, 'combat'); return; }
  const i = STEPS.indexOf(s);
  enterStep(st, STEPS[i + 1] || 'cleanup');
}

// ---------------- Planechase ----------------
// The face-up plane is a pseudo-card (zone 'plane'). Its abilities belong to the active player (the planar controller);
// chaos abilities belong to whoever rolled. Its scripts live in scripts.js under the plane's name.
export function plane(st) { return st.planes && st.planes.cur ? C(st, st.planes.cur) : null; }
export function planeName(st) { const c = plane(st); return c ? def(c).name : null; }
function planeLine(d, key) {
  const ls = (d.text || '').split('\n');
  if (key === 'chaos') return ls.find(l => /chaos ensues/i.test(l)) || 'Chaos ensues.';
  const want = PLANE_WANT[key];
  return (want && ls.find(l => want.test(l) && !/chaos ensues/i.test(l))) || ls.find(l => !/chaos ensues/i.test(l)) || d.text || '';
}
const PLANE_WANT = { to: /planeswalk (?:here|to)/i, away: /planeswalk away/i, upkeep: /upkeep/i, endStep: /end step/i, main1: /main phase/i, roll: /roll the planar die/i, anyCast: /casts? a spell/i, creatureEnters: /creature enters/i, landEnters: /land enters/i, creatureLeaves: /leaves the battlefield/i, combatHit: /combat damage/i };
export function planeTrig(st, key, why, ctrl, data) {
  const c = plane(st); if (!c) return; const d = def(c);
  const scripted = st.auto && A.hasScript(d.name, key);
  if (!scripted && key !== 'chaos' && (st.auto || !(PLANE_WANT[key] && (d.text || '').split('\n').some(l => PLANE_WANT[key].test(l) && !/chaos ensues/i.test(l))))) return; // by hand: a reminder when the plane has that ability
  c.ctrl = ctrl;
  pushTrigger(st, c, planeLine(d, key), why, scripted ? { sc: { card: d.name, key }, ctrl, data } : { ctrl, data });
}
export function planeswalk(st, why) {
  const P = st.planes; if (!P || !P.deck.length) return;
  const p = st.turn.active;
  const old = plane(st);
  if (old) { planeTrig(st, 'away', `planeswalking away from ${def(old).name}`, p, { counters: { ...(old.counters || {}) } }); old.zone = 'planar'; old.counters = {}; P.deck.push(old.iid); }
  const next = P.deck.shift(); P.cur = next; const c = C(st, next); c.zone = 'plane'; c.counters = {}; c.ctrl = p;
  log(st, p, `${old ? 'Planeswalk' : 'The first plane'}: ${def(c).name}${why && old ? ` (${why})` : ''}`, { big: true, card: def(c).name });
  if (old) planeTrig(st, 'to', `planeswalked to ${def(c).name}`, p); // the starting plane's abilities don't trigger
}
// Protection (can't be damaged, enchanted/equipped, blocked or targeted by what it's protected from)
export function protectionOf(st, c) {
  if (!st.auto || !c || c.zone !== 'battlefield') return null;
  const n = def(c).name;
  if (c.isCmd && st.bf.some(b => { const e = C(st, b); return e && e.ctrl === c.ctrl && def(e).name === 'Vexilus Praetor'; })) return { all: true, label: 'everything' };
  if (n === 'Cybernetica Datasmith') return { test: s => /\bRobot\b/.test(def(s).type || ''), label: 'Robots' };
  if (n === 'Reaver Titan') return { test: s => (def(s).cmc || 0) <= 3, label: 'mana value 3 or less' };
  return null;
}
export function protectedFrom(st, c, src) { const pr = protectionOf(st, c); if (!pr || !src || src.iid === c.iid) return false; return !!(pr.all || pr.test(src)); }
// Trazyn the Infinite: "has all activated abilities of all artifact cards in your graveyard". Each comes back as { ...ability, via: cardName }.
export function borrowedAbilities(st, c, { mana = false } = {}) {
  if (!st.auto || !c || c.zone !== 'battlefield' || def(c).name !== 'Trazyn the Infinite') return [];
  const out = []; const seen = new Set();
  for (const g of st.z[c.ctrl]?.graveyard || []) {
    const gc = C(st, g); const gd = gc && def(gc); if (!gd || !isType(gd, 'Artifact') || seen.has(gd.name)) continue; seen.add(gd.name);
    if (mana) { for (const ab of manaAbilities(gd, gc)) out.push({ ...ab, via: gd.name }); continue; }
    for (const ab of activatedAbilities(gd)) if (!ab.keyword && !ab.mana) out.push({ ...ab, via: gd.name });
  }
  return out;
}
// A permanent's colors right now (Onakke Catacomb: all creatures are black)
export function colorsOf(st, c) { if (!c) return []; if (c.zone === 'battlefield' && st.planes && planeName(st) === 'Onakke Catacomb' && isCreature(st, c)) return ['B']; return def(c).colors || []; }
// Goad: by hand ("Goad" in the menu, remembered with who did it) or while Eye of Nidhogg is attached (its controller goads)
export function goaders(st, c) {
  if (!c || c.zone !== 'battlefield') return [];
  const out = []; if (c.goaded) out.push(typeof c.goaded === 'object' ? c.goaded.by : null);
  for (const b of st.bf) { const e = C(st, b); if (e && e.attachedTo === c.iid && def(e).name === 'Eye of Nidhogg') out.push(e.ctrl); }
  return out;
}
export function isGoaded(st, c) { return goaders(st, c).length > 0; }
// Assault Suit: "Equipped creature can't be sacrificed."
export function canSacrifice(st, c) { if (!st.auto || !c) return true; return !st.bf.some(b => { const e = C(st, b); return e && e.attachedTo === c.iid && def(e).name === 'Assault Suit'; }); }
export function landLimit(st, p) { return planeName(st) === 'Naya' ? Infinity : 1; }
export function planarRollCost(st) { const R = st.planes?.rolls; return R && R.turn === st.turn.n ? R.n : 0; }
export function canRollPlanar(st, p) { return !!st.planes && st.phase === 'play' && !st.over && st.turn.active === p && ['main1', 'main2'].includes(st.turn.step) && !st.stack.length && !A.currentDecision(st); }

// ---------------- combat ----------------
export function setMonarch(st, p) {
  st.players.forEach((pl, i) => pl.monarch = i === p);
  if (st.auto) for (const x of Object.values(st.cards)) if (x.zone === 'exile' && x.exiledUntilMonarch != null && x.exiledUntilMonarch !== p) { x.exiledUntilMonarch = null; st.pendingReturns = (st.pendingReturns || []).concat([x.iid]); }
}
export function attackTaxFor(st, d) {
  let n = 0; const src = [];
  if (st.attackTax && st.attackTax[d]) { n += st.attackTax[d].n; src.push(st.attackTax[d].src); }
  for (const a of st.bf) { const e = C(st, a); if (e && e.ctrl === d && def(e).name === 'Propaganda') { n += 2; src.push('Propaganda'); } }
  return { n, src };
}
function declareAttackers(st, a) {
  const atk = {}; if (a.pay) payMana(st, a.p, a.pay);
  for (const [iid, def_] of Object.entries(a.attacks || {})) {
    const c = C(st, iid); if (!c || c.zone !== 'battlefield') continue;
    if (st.auto && st.bf.some(x => { const e = C(st, x); return e && e.attachedTo === iid && /can't attack or block/.test(def(e).text || ''); })) { log(st, a.p, `${shortName(cname(st, iid))} can't attack`, { auto: true }); continue; }
    if (st.auto && c.counters?.vow && c.vowFrom === +def_) { log(st, a.p, `${shortName(cname(st, iid))} can't attack ${pname(st, +def_)} (vow counter)`, { auto: true }); continue; }
    atk[iid] = def_; c.attacking = def_; if (st.auto) { c.attackedTurn = st.turn.n; const prev = c.attackedWho && c.attackedWho.turn === st.turn.n ? c.attackedWho.ps : []; c.attackedWho = { turn: st.turn.n, ps: [...prev, String(def_)] }; }
    if (!kwOf(st, c).has('vigilance')) c.tapped = true;
  }
  st.combat.attackers = atk; st.combat.declared = true;
  const ids = Object.keys(atk);
  if (st.auto) for (const d of new Set(Object.values(atk).map(Number))) { const n = ids.filter(i => atk[i] === d).length; const t = attackTaxFor(st, d); if (n && t.n && a.pay) log(st, a.p, `${pname(st, a.p)} pays to attack ${pname(st, d)} (${t.src.join(', ')})`, { auto: true }); else if (n && t.n) log(st, a.p, `Attacking ${pname(st, d)} costs {${t.n}} per creature (${t.src.join(', ')}): pay {${t.n * n}} — tap that mana by hand`, { big: true }); }
  if (!ids.length) { log(st, a.p, `${pname(st, a.p)} attacks with nothing`); return; }
  if (st.auto) { const ds = [...new Set(Object.values(atk).map(Number))].filter(d => st.players[d]); st.players[a.p].hit = { ps: ds, turn: st.turn.n }; for (const d of ds) st.players[d].hitBy = { p: a.p, turn: st.turn.n }; } // used by the computer players
  const by = {}; ids.forEach(i => { (by[atk[i]] = by[atk[i]] || []).push(shortName(cname(st, i))); });
  log(st, a.p, `${pname(st, a.p)} attacks: ` + Object.entries(by).map(([d, l]) => `${l.join(', ')} → ${pname(st, +d)}`).join('; '));
  // attack triggers
  for (const i of ids) { const c = C(st, i); fireCard(st, c, 'attack', undefined, { defender: +atk[i] }); for (const b of st.bf) { const e = C(st, b); if (e.attachedTo === i) for (const tr of triggers(def(e))) if (tr.ev === 'equippedAttack') pushTrigger(st, e, tr, `${shortName(cname(st, i))} attacked`, { data: { subject: i, defender: +atk[i] } }); }
    if (st.auto && c.isCmd) fireAll(st, 'cmdEntersOrAttacks', e => e.ctrl === c.ctrl, `${shortName(cname(st, i))} attacked`, { subject: i }); }
  if (st.auto && ids.some(i => /\bBird\b/.test(def(C(st, i)).type || ''))) fireAll(st, 'attackBirds', e => e.ctrl === a.p, 'attacked with Birds');
  if (st.auto) for (const i of ids) { const c = C(st, i); if ((c.eot || []).some(m => m.launchFleet)) pushTrigger(st, c, 'Whenever this creature attacks, create a 1/1 white Soldier creature token that\'s tapped and attacking.', 'attacked', { sc: { card: 'Launch the Fleet', key: 'attackToken' }, data: { defender: +atk[i] } }); }
  if (st.auto) for (const b of st.bf) { const e = C(st, b); if (!e || def(e).name !== 'Genestealer Locus') continue; for (const i of ids) { const ac = C(st, i); const tp = /^\d+$/.test(String(atk[i])) ? +atk[i] : null; if (tp === e.ctrl) ac.eot.push({ p: -1, t: 0 }); else if (tp != null) ac.eot.push({ p: 0, t: 1 }); } log(st, e.ctrl, 'Neurotraumal Rod: creatures attacking ' + pname(st, e.ctrl) + ' get -1/-0, creatures attacking their opponents get +0/+1', { auto: true }); }
  if (st.auto) { const nOpp = new Set(Object.values(atk).map(Number)).size; for (const i of ids) { const c = C(st, i); if (kwOf(st, c).has('melee')) pushTrigger(st, c, `Melee — this creature gets +1/+1 until end of turn for each opponent you attacked (${nOpp}).`, 'attacked', { sc: { card: '__generic', key: 'melee' }, data: { n: nOpp, subject: i } }); } }
  for (const b of st.bf.slice()) { const e = C(st, b); if (e.ctrl !== a.p) continue; for (const tr of triggers(def(e))) {
    if (tr.ev === 'youAttack') pushTrigger(st, e, tr, 'you attacked', { data: { attackers: ids } });
    if (tr.ev === 'youAttackLegend' && ids.some(i => /Legendary/.test(def(C(st, i)).type || ''))) pushTrigger(st, e, tr, 'attacked with a legend');
  } }
  for (const d of new Set(Object.values(atk))) for (const b of st.bf.slice()) { const e = C(st, b); if (e.ctrl === +d) for (const tr of triggers(def(e))) if (tr.ev === 'attackedYou') pushTrigger(st, e, tr, `${pname(st, a.p)} attacked`, { data: { attacker: a.p, defender: +d } }); }
  // Graveyard: Interceptor
  for (const gi of st.z[a.p].graveyard.slice()) { const g = C(st, gi); if (st.auto && g.name === "Interceptor, Shadow's Hound" && ids.some(i => /Legendary/.test(def(C(st, i)).type || ''))) { pushTrigger(st, g, 'Whenever you attack with one or more legendary creatures, you may pay {2}{B}. If you do, return this card from your graveyard to the battlefield tapped and attacking.', 'from your graveyard', { sc: { card: "Interceptor, Shadow's Hound", key: 'gyAttack' }, data: { defenders: [...new Set(Object.values(atk).map(Number))] } }); continue; } if (g.name === "Interceptor, Shadow's Hound" && ids.some(i => /Legendary/.test(def(C(st, i)).type || ''))) st.stack.push({ id: 'g' + st.seq + gi, kind: 'trigger', iid: gi, src: g.name, img: def(g).img, ctrl: a.p, text: 'Whenever you attack with one or more legendary creatures, you may pay {2}{B}. If you do, return this card from your graveyard to the battlefield tapped and attacking.', why: 'from your graveyard' }); }
}
function declareBlockers(st, a) {
  for (const [b, at] of Object.entries(a.blocks || {})) {
    const c = C(st, b); if (!c || c.zone !== 'battlefield' || st.combat.attackers[at] == null) continue;
    st.combat.blocks[b] = at; c.blocking = at; st.combat.blocked[at] = true;
    (st.combat.blockOrder[at] = st.combat.blockOrder[at] || []).push(b);
  }
  if (st.auto) for (const at of Object.keys(st.combat.attackers)) { const bs = Object.keys(st.combat.blocks).filter(b => st.combat.blocks[b] === at && C(st, b)?.ctrl === a.p); if (bs.length === 1 && kwOf(st, C(st, at)).has('menace')) { const b = bs[0]; delete st.combat.blocks[b]; C(st, b).blocking = null; st.combat.blockOrder[at] = (st.combat.blockOrder[at] || []).filter(x => x !== b); if (!Object.values(st.combat.blocks).includes(at)) delete st.combat.blocked[at]; log(st, a.p, `${shortName(cname(st, b))} can't block ${shortName(cname(st, at))} alone (menace)`, { auto: true }); } }
  if (st.auto) for (const at of Object.keys(st.combat.attackers)) { const ac = C(st, at); if (!ac || !/can't be blocked except by six or more creatures/.test(def(ac).text || '')) continue; const bs = Object.keys(st.combat.blocks).filter(b => st.combat.blocks[b] === at); if (bs.length && bs.length < 6) { for (const b of bs) { delete st.combat.blocks[b]; C(st, b).blocking = null; } st.combat.blockOrder[at] = []; delete st.combat.blocked[at]; log(st, a.p, `${shortName(cname(st, at))} can't be blocked except by six or more creatures — blocks removed`, { auto: true }); } }
  st.combat.blocksDone[a.p] = true;
  if (st.auto) { const unbl = Object.keys(st.combat.attackers).filter(at => st.combat.attackers[at] === a.p && !st.combat.blocked[at]); if (unbl.length) fireAll(st, 'unblockedVsYou', e => e.ctrl === a.p, 'unblocked attackers', { attacker: st.turn.active }); }
  const mine = Object.entries(a.blocks || {});
  log(st, a.p, mine.length ? `${pname(st, a.p)} blocks: ` + mine.map(([b, at]) => `${shortName(cname(st, b))} blocks ${shortName(cname(st, at))}`).join('; ') : `${pname(st, a.p)} doesn't block`);
}
export function defenders(st) { return st.combat ? [...new Set(Object.values(st.combat.attackers).map(Number))].filter(d => !st.players[d].lost) : []; }

export function dealDamageToCreature(st, src, tgt, n, events) {
  if (n <= 0) return 0;
  if (tgt.counters?.shield) { tgt.counters.shield--; log(st, tgt.ctrl, `${shortName(cname(st, tgt.iid))}'s shield counter prevents the damage`); return 0; }
  if (tgt.preventToCounters && !st.auto) { tgt.counters['+1/+1'] = (tgt.counters['+1/+1'] || 0) + n; return 0; }
  if (tgt.preventToCounters === true || tgt.preventToCounters === st.turn.n) { log(st, tgt.ctrl, `Damage to ${shortName(cname(st, tgt.iid))} becomes +1/+1 counters`, { auto: true }); putCounters(st, tgt.iid, { '+1/+1': n }, tgt.ctrl); return 0; }
  if (st.auto && src && protectedFrom(st, tgt, src)) { log(st, tgt.ctrl, `${shortName(cname(st, tgt.iid))} has protection from ${protectionOf(st, tgt).label}: the damage is prevented`, { auto: true }); return 0; }
  if (st.auto && def(tgt).name === 'Khârn the Betrayer') { log(st, tgt.ctrl, `The Betrayer: damage to Khârn is prevented`, { auto: true }); if (tgt.betraySeq !== st.seq) { tgt.betraySeq = st.seq; pushTrigger(st, tgt, 'The Betrayer — an opponent of your choice gains control of Khârn.', 'damage prevented', { sc: { card: 'Khârn the Betrayer', key: 'betray' }, ctrl: tgt.ctrl }); } return 0; }
  tgt.damage += n; if (kwOf(st, src).has('deathtouch')) tgt.dt = true;
  return n;
}
export function lifeLoss(st, p, n, src) {
  if (n <= 0) return;
  st.players[p].life -= n; st.lifeLost = st.lifeLost || {}; st.lifeLost[p] = (st.lifeLost[p] || 0) + n;
  if (st.auto) for (const a of st.bf.slice()) { const e = C(st, a); if (!e || e.ctrl === p) continue; for (const tr of triggers(def(e))) if (tr.ev === 'oppLoseLife') { const k = e.iid + ':' + st.seq + ':' + (st.randN || 0) + ':' + (st.stack.length); if (e.lastOppLose === st.seq) continue; e.lastOppLose = st.seq; pushTrigger(st, e, tr, `${pname(st, p)} lost life`, { data: { player: p, n } }); } }
}
export function gainLife(st, p, n) { if (n <= 0) return; if (st.auto && st.bf.some(a => { const e = C(st, a); return e && e.ctrl !== p && def(e).name === 'Plague Drone' && !e.phased; })) { log(st, p, `Rot Fly: ${pname(st, p)} loses ${n} life instead of gaining it`, { auto: true }); lifeLoss(st, p, n); return; } st.players[p].life += n; st.lifeGained = st.lifeGained || {}; st.lifeGained[p] = (st.lifeGained[p] || 0) + n; for (const a of st.bf) { const e = C(st, a); if (e.ctrl === p) for (const tr of triggers(def(e))) if (tr.ev === 'gainLife') pushTrigger(st, e, tr, 'you gained life', { oncePerTurn: /once each turn/.test(tr.text) }); } }

// life from lifelink, with a line in the log so nobody has to notice it on their own
export function lifelinkGain(st, p, n) { if (n <= 0) return; const b = st.players[p].life; gainLife(st, p, n); const now = st.players[p].life; if (now > b) log(st, p, `${pname(st, p)} gains ${now - b} life (lifelink) → ${now}`, { auto: true }); }

function combatDamage(st) {
  const cb = st.combat; if (!cb) return;
  if (st.auto && st.preventCombat === st.turn.n) { if (!cb.prevented) log(st, st.turn.active, 'All combat damage this turn is prevented', { auto: true }); cb.prevented = true; cb.fsDone = true; cb.needsRegular = false; cb.regDone = true; return; }
  const atkIds = Object.keys(cb.attackers).filter(i => C(st, i)?.zone === 'battlefield');
  const anyFS = [...atkIds, ...Object.keys(cb.blocks)].some(i => { const c = C(st, i); if (!c) return false; const k = kwOf(st, c); return k.has('first strike') || k.has('double strike'); });
  let pass;
  if (anyFS && !cb.fsDone) { pass = 'fs'; cb.fsDone = true; cb.needsRegular = true; }
  else { pass = 'reg'; cb.needsRegular = false; cb.regDone = true; }
  const deals = c => { const k = kwOf(st, c); if (pass === 'fs') return k.has('first strike') || k.has('double strike'); return !anyFS || k.has('double strike') || !(k.has('first strike')); };
  const dmgCre = [], dmgPl = [], life = {};
  const playerHits = {};
  for (const ai of atkIds) {
    const A = C(st, ai); if (!deals(A)) continue;
    let pw = pt(st, A)[0]; if (pw <= 0) continue;
    const k = kwOf(st, A);
    const bl = (cb.blockOrder[ai] || []).filter(b => C(st, b)?.zone === 'battlefield' && cb.blocks[b] === ai);
    if (!cb.blocked[ai]) { dmgPl.push([A, +cb.attackers[ai], pw]); continue; }
    if (!bl.length) { if (k.has('trample')) dmgPl.push([A, +cb.attackers[ai], pw]); continue; }
    for (let j = 0; j < bl.length && pw > 0; j++) {
      const B = C(st, bl[j]); const [, bt] = pt(st, B);
      const lethal = k.has('deathtouch') ? 1 : Math.max(0, bt - B.damage);
      const give = (j === bl.length - 1 && !k.has('trample')) ? pw : Math.min(pw, lethal);
      dmgCre.push([A, B, give]); pw -= give;
    }
    if (pw > 0 && k.has('trample')) dmgPl.push([A, +cb.attackers[ai], pw]);
  }
  for (const [bi, ai] of Object.entries(cb.blocks)) {
    const B = C(st, bi), A = C(st, ai); if (!B || !A || B.zone !== 'battlefield' || A.zone !== 'battlefield' || !deals(B)) continue;
    const pw = pt(st, B)[0]; if (pw > 0) dmgCre.push([B, A, pw]);
  }
  const lines = [];
  for (const [S, T, n] of dmgCre) { const dealt = dealDamageToCreature(st, S, T, n); if (st.auto && dealt) noteDamage(st, S, dealt, { iid: T.iid }); if (dealt && kwOf(st, S).has('lifelink')) life[S.ctrl] = (life[S.ctrl] || 0) + dealt; if (dealt) lines.push(`${shortName(cname(st, S.iid))} deals ${dealt} to ${shortName(cname(st, T.iid))}`); }
  for (const [S, p, n] of dmgPl) {
    if (st.auto && st.preventAll?.[p] === st.turn.n) { lines.push(`${shortName(cname(st, S.iid))}'s damage to ${pname(st, p)} is prevented`); continue; }
    lifeLoss(st, p, n, S); if (st.auto) noteDamage(st, S, n, { player: p });
    if (S.isCmd) st.players[p].cmdDmg[S.iid] = (st.players[p].cmdDmg[S.iid] || 0) + n;
    if (kwOf(st, S).has('lifelink')) life[S.ctrl] = (life[S.ctrl] || 0) + n;
    lines.push(`${shortName(cname(st, S.iid))} deals ${n} to ${pname(st, p)}${S.isCmd ? ' (commander)' : ''}`);
    playerHits[S.ctrl] = playerHits[S.ctrl] || []; playerHits[S.ctrl].push([S, p, n]);
    st.hitsThisTurn = st.hitsThisTurn || []; st.hitsThisTurn.push({ src: S.iid, p, dragon: /Dragon/.test(def(S).type || '') || st.bf.some(x => C(st, x)?.attachedTo === S.iid && def(C(st, x)).name === 'Eye of Nidhogg') });
  }
  log(st, st.turn.active, (pass === 'fs' ? 'First-strike damage: ' : 'Combat damage: ') + (lines.join('; ') || 'none'));
  for (const p in life) lifelinkGain(st, +p, life[p]);
  if (st.auto) { const m = st.players.findIndex(x => x.monarch && !x.lost); const hit = m >= 0 && dmgPl.find(([S, p]) => p === m); if (hit && hit[0].ctrl !== m) { setMonarch(st, hit[0].ctrl); log(st, hit[0].ctrl, `${pname(st, hit[0].ctrl)} becomes the monarch (combat damage)`, { auto: true }); } }
  // combat damage triggers
  for (const [ctrl, hits] of Object.entries(playerHits)) {
    for (const [S, p, n] of hits) {
      fireCard(st, S, 'combatDamagePlayer', `hit ${pname(st, p)} for ${n}`, { player: p, n });
      if (st.planes) planeTrig(st, 'combatHit', `${shortName(cname(st, S.iid))} hit ${pname(st, p)}`, +ctrl, { subject: S.iid, player: p, n });
      for (const b of st.bf) { const e = C(st, b); if (e.attachedTo === S.iid) for (const tr of triggers(def(e))) if (tr.ev === 'equippedCombatDamage') pushTrigger(st, e, tr, `${shortName(cname(st, S.iid))} hit ${pname(st, p)}`, { data: { subject: S.iid, player: p, n } }); }
      if (st.auto) for (const g of S.eot || []) if (g.grant) pushTrigger(st, S, g.text, `${shortName(cname(st, S.iid))} hit ${pname(st, p)}`, { ev: 'granted', sc: g.grant, data: { player: p, n } });
    }
    const once = new Set();
    for (const b of st.bf.slice()) { const e = C(st, b); if (e.ctrl !== +ctrl) continue; for (const tr of triggers(def(e))) if (tr.ev === 'yourCombatDamage') {
      if (/Vehicle/.test(tr.text)) { hits.filter(h => /Vehicle/.test(def(h[0]).type || '')).forEach(h => pushTrigger(st, e, tr, `${shortName(cname(st, h[0].iid))} hit`)); continue; }
      if (/one or more/.test(tr.text)) { const k = e.iid + tr.text; if (!once.has(k)) { once.add(k); pushTrigger(st, e, tr, 'your creatures dealt combat damage', { data: { hits: hits.map(h => ({ subject: h[0].iid, player: h[1], n: h[2], counters: Object.values(h[0].counters || {}).some(v => v > 0) })) } }); } }
      else hits.forEach(h => pushTrigger(st, e, tr, `${shortName(cname(st, h[0].iid))} hit ${pname(st, h[1])}`, { data: { subject: h[0].iid, player: h[1], n: h[2] } }));
    } }
  }
}

// ---------------- state-based actions ----------------
function sba(st) {
  for (let loop = 0; loop < 30; loop++) {
    let changed = false;
    if (st.pendingReturns?.length) { flushReturns(st); changed = true; }
    st.players.forEach((p, i) => {
      if (p.lost) return;
      let why = null;
      if (p.life <= 0) why = 'life reached 0';
      else if (p.poison >= 10) why = '10 poison counters';
      else if (Object.values(p.cmdDmg).some(v => v >= 21)) why = '21 commander damage';
      else if (p.emptyDraw) why = 'drew from an empty library';
      if (why) { playerLoses(st, i, why); changed = true; }
    });
    for (const a of st.bf.slice()) {
      const c = C(st, a); if (!c) continue;
      if (isCreature(st, c)) {
        const [, t] = pt(st, c);
        if (t <= 0) { log(st, c.ctrl, `${shortName(cname(st, a))} dies (0 toughness)`); move(st, a, 'graveyard'); changed = true; continue; }
        if (c.damage > 0 && ((c.damage >= t) || c.dt) && !kwOf(st, c).has('indestructible')) { log(st, c.ctrl, `${shortName(cname(st, a))} dies`); move(st, a, 'graveyard'); changed = true; continue; }
      }
      const cn = c.counters;
      if (cn['+1/+1'] && cn['-1/-1']) { const m = Math.min(cn['+1/+1'], cn['-1/-1']); cn['+1/+1'] -= m; cn['-1/-1'] -= m; changed = true; }
      const d = def(c);
      if (st.auto && c.attachedTo && C(st, c.attachedTo) && protectedFrom(st, C(st, c.attachedTo), c)) { const host = c.attachedTo; log(st, c.ctrl, `${shortName(cname(st, a))} falls off ${shortName(cname(st, host))} (protection)`, { auto: true }); if (/Aura/.test(d.type || '')) { move(st, a, 'graveyard'); changed = true; continue; } c.attachedTo = null; changed = true; }
      if (c.attachedTo && !C(st, c.attachedTo)) { c.attachedTo = null; if (/Aura/.test(d.type || '')) { move(st, a, 'graveyard'); changed = true; continue; } }
      if (/Aura/.test(d.type || '') && !c.attachedTo && !c.faceDown && st.phase === 'play' && c.auraChecked) { move(st, a, 'graveyard'); changed = true; continue; }
      const sg = sagaChapters(d);
      if (sg && (c.counters.lore || 0) >= sg.max && !st.stack.some(s => s.iid === a)) { log(st, c.ctrl, `${shortName(d.name)} is sacrificed (final chapter)`); move(st, a, 'graveyard'); changed = true; continue; }
    }
    if (st.auto) for (const a of st.bf.slice()) { const c = C(st, a); const w = c && c.ctrlWhile; if (!w) continue; const s2 = C(st, w.src); if (s2 && s2.zone === 'battlefield' && s2.zc === w.zc && s2.ctrl === w.ctrl) continue; c.ctrlWhile = null; if (c.ctrl === w.ctrl) { c.ctrl = st.players[w.prev]?.lost ? c.owner : w.prev; c.sick = true; log(st, c.ctrl, `${pname(st, c.ctrl)} gets ${shortName(cname(st, a))} back`, { auto: true }); changed = true; } }
    const al = alive(st);
    if (!st.over && st.phase === 'play' && al.length <= 1) { endGame(st, al[0] ?? null, 'last player standing'); changed = true; }
    if (!changed) break;
  }
}
function playerLoses(st, i, why) {
  if (st.auto) { const gt = st.bf.map(a => C(st, a)).find(e => e && e.ctrl === i && def(e).name === 'The Golden Throne'); if (gt) { move(st, gt.iid, 'exile'); st.players[i].life = 1; st.players[i].emptyDraw = false; log(st, i, `Arcane Life-support: ${pname(st, i)} exiles The Golden Throne instead of losing; life becomes 1`, { big: true }); return; } }
  const p = st.players[i]; p.lost = true; p.why = why; p.monarch = false;
  log(st, i, `${p.name} is out — ${why}.`, { big: true });
  for (const a of st.bf.slice()) { const c = C(st, a); if (!c) continue; if (c.owner === i) { removeFrom(st, c); c.zone = 'gone'; } else if (c.ctrl === i) c.ctrl = c.owner; }
  st.stack = st.stack.filter(s => s.ctrl !== i);
  if (st.auto && st.decision) { if (st.decision.who === i) A.skipDecisionOf(st, i); else if (!st.stack.some(s => s.id === st.decision.id)) st.decision = null; }
  if (st.turn.active === i && st.phase === 'play' && alive(st).length > 1) { st.stack = []; nextTurn(st); }
}
export function endGame(st, winner, how) {
  st.over = true; st.winner = winner; st.how = how; st.phase = 'over';
  log(st, winner, winner == null ? 'Game over — no winner.' : `${pname(st, winner)} wins (${how})!`, { big: true });
}

// ---------------- stack resolution ----------------
export function resolveTop(st, answers) {
  const top = st.stack[st.stack.length - 1]; if (!top) return;
  if (st.auto && top.sc) return A.resolveScripted(st, answers || []);
  const it = st.stack.pop();
  st.passes = {};
  noteResolved(st, it);
  if (it.kind === 'spell') {
    const c = C(st, it.iid); if (!c) return;
    log(st, it.ctrl, `${shortName(it.label || def(c).name)} resolves`);
    if (spellIsPermanent(st, it)) spellToBattlefield(st, it);
    else spellAway(st, it);
  } else {
    log(st, it.ctrl, `${it.src ? shortName(it.src) + ': ' : ''}${it.kind === 'trigger' ? 'trigger' : 'ability'} resolves`);
    if (it.auto?.draw) draw(st, it.auto.who, it.auto.draw);
    if (it.equip && it.target && st.auto && protectedFrom(st, C(st, it.target), C(st, it.iid))) log(st, it.ctrl, `${shortName(cname(st, it.target))} has protection from ${protectionOf(st, C(st, it.target)).label}, so the equip does nothing`);
    else if (it.equip && it.target && st.auto && C(st, it.target) && cantTarget(st, C(st, it.target), it.ctrl)) log(st, it.ctrl, `${shortName(cname(st, it.target))} can't be targeted, so the equip does nothing`);
    else if (it.equip && it.target && C(st, it.iid)?.zone === 'battlefield' && C(st, it.target)?.zone === 'battlefield') { C(st, it.iid).attachedTo = it.target; log(st, it.ctrl, `${shortName(cname(st, it.iid))} attached to ${shortName(cname(st, it.target))}`); }
  }
}
export function cantTarget(st, c, by) { const k = kwOf(st, c); return k.has('shroud') || (c.ctrl !== by && k.has('hexproof')); }
export function noteResolved(st, it, auto) {
  st.resolved = (st.resolved || []).slice(-6);
  st.resolved.push({ seq: st.seq, id: it.id, kind: it.kind, ctrl: it.ctrl, src: it.src, label: it.label, text: it.text, x: it.x, targets: it.targets, iid: it.iid, why: it.why, auto: !!auto });
}
export function spellIsPermanent(st, it) {
  const c = C(st, it.iid); if (!c) return false;
  const d = def(c); const face = it.face != null && d.faces ? d.faces[it.face] : null;
  const tl = face ? (face.type_line || '') : (d.type || ''); // an adventure's creature half (face 0) is a permanent spell
  return ['Creature', 'Artifact', 'Enchantment', 'Land', 'Planeswalker', 'Battle'].some(t => tl.includes(t));
}
export function spellToBattlefield(st, it, extra = {}) {
  const c = C(st, it.iid); if (!c) return; const d = def(c);
  c.zone = 'stack';
  const ec = { ...(it.extraCounters || {}) }; for (const k in extra.counters || {}) ec[k] = (ec[k] || 0) + extra.counters[k];
  move(st, c.iid, 'battlefield', { ctrl: it.ctrl, x: it.x, extraCounters: ec, copyOf: extra.copyOf, tapped: extra.tapped, enteredFrom: it.from === 'graveyard' ? 'graveyard' : 'stack' });
  if (it.blitz) { c.sacEot = true; c.eot.push({ kw: ['haste'] }); if (st.auto) c.blitzed = true; }
  if (it.squad > 0 && c.zone === 'battlefield') pushTrigger(st, c, `Squad — create ${it.squad} token cop${it.squad > 1 ? 'ies' : 'y'} of this creature.`, 'squad cost paid', st.auto ? { sc: { card: '__generic', key: 'squad' }, data: { subject: c.iid, n: it.squad, name: def(c).name } } : {});
  if (/Aura/.test(d.type || '') && it.target) { c.attachedTo = it.target; if (st.auto) c.auraChecked = true; }
}
export function spellAway(st, it) {
  const c = C(st, it.iid); if (!c) return;
  c.zone = 'stack';
  if (c.exileOnResolve) { c.exileOnResolve = false; move(st, c.iid, 'exile', { noCmdRedirect: true }); return; }
  if (c.shuffleOnResolve) { c.shuffleOnResolve = false; move(st, c.iid, 'library'); shuffleArr(st.z[c.owner].library, ((st.actSeed >>> 0) ^ Math.imul(st.seq + 7, 2654435761)) >>> 0); log(st, c.owner, `${shortName(def(c).name)} is shuffled into ${pname(st, c.owner)}'s library`, { auto: true }); return; }
  if (it.adventure) { move(st, c.iid, 'exile'); c.onAdventure = c.zone === 'exile'; }
  else if (it.flashback || it.rebound === false) move(st, c.iid, 'exile', { noCmdRedirect: true });
  else if (it.rebound) { move(st, c.iid, 'exile'); c.rebound = true; }
  else move(st, c.iid, 'graveyard');
}

// ---------------- casting & mana ----------------
// A source dealt damage (version 2): The Red Terror (red sources) and Ghyrson Starn (exactly 1 damage).
export function noteDamage(st, src, n, tgt) {
  if (!st.auto || !src || n <= 0) return;
  const sd = def(src); if (st.dmgSeq !== st.seq) { st.dmgSeq = st.seq; st.dmgOnce = {}; }
  for (const a of st.bf.slice()) { const e = C(st, a); if (!e || e.ctrl !== src.ctrl) continue; for (const tr of triggers(def(e))) {
    if (tr.ev === 'redSourceDamage' && (sd.colors || []).includes('R')) { const k = e.iid + ':' + src.iid; if (st.dmgOnce[k]) continue; st.dmgOnce[k] = 1; pushTrigger(st, e, tr, `${shortName(sd.name)} dealt damage`, { data: { subject: src.iid } }); }
    if (tr.ev === 'oneDamage' && n === 1 && e.iid !== src.iid) pushTrigger(st, e, tr, `${shortName(sd.name)} dealt exactly 1 damage`, { data: { subject: src.iid, ...tgt } });
  } }
}
// Avalanche of Sector 7: an opponent activated an ability of an artifact they control (mana abilities included).
function artifactAbility(st, p, c) {
  if (!c || c.zone !== 'battlefield' || c.ctrl !== p || !isType(def(c), 'Artifact')) return;
  for (const a of st.bf) { const e = C(st, a); if (e && e.ctrl !== p) for (const tr of triggers(def(e))) if (tr.ev === 'oppArtifactAbility') pushTrigger(st, e, tr, `${pname(st, p)} activated ${shortName(cname(st, c.iid))}`, { data: { player: p, subject: c.iid } }); }
}
// Creatures became the target of an activated ability (Professor Hojo), and the first such activation each turn (its cost reduction).
export function noteTargeted(st, p, iids) {
  const cs = iids.map(i => C(st, i)).filter(x => x && x.zone === 'battlefield' && isCreature(st, x));
  if (cs.some(x => x.ctrl === p) && st.turn.active === p) { st.firstTgtAct = st.firstTgtAct || {}; st.firstTgtAct[p] = st.turn.n; }
  for (const a of st.bf) { const e = C(st, a); if (!e) continue; for (const tr of triggers(def(e))) if (tr.ev === 'targetedByActivated' && cs.some(x => x.ctrl === e.ctrl)) pushTrigger(st, e, tr, 'your creature became the target of an activated ability', { oncePerTurn: true }); }
}
export function payManaPublic(st, p, pay) { payMana(st, p, pay); }
// Mana from Biophagus (Genomic Enhancement) and Yuna (Grand Summon) gives the creature it pays for extra counters, whether tapped by hand or by autopay
function manaCreatureBonus(st, p, c, viaPay) { // viaPay: tapped by autopay for a specific spell or ability (Biophagus is then settled by castSpell)
  if (!viaPay && def(c).name === 'Biophagus') { st.genomic = st.genomic || {}; const g0 = st.genomic[p]; st.genomic[p] = { turn: st.turn.n, n: (g0 && g0.turn === st.turn.n ? g0.n : 0) + 1 }; log(st, p, 'Genomic Enhancement: if this mana is spent on a creature spell, it enters with an extra +1/+1 counter', { auto: true }); }
  if (def(c).name === 'Yuna, Grand Summoner') { st.nextCreatureBonus = st.nextCreatureBonus || {}; st.nextCreatureBonusN = st.nextCreatureBonusN || {}; st.nextCreatureBonusN[p] = st.nextCreatureBonus[p] === st.turn.n ? (st.nextCreatureBonusN[p] || 1) + 1 : 1; st.nextCreatureBonus[p] = st.turn.n; log(st, p, 'Grand Summon: your next creature spell this turn enters with two additional +1/+1 counters', { auto: true }); }
}
// Magus Lucea Kane's Psychic Stimulus: the next X spell this turn gets copied
function luceaTap(st, p, c) { if (def(c).name !== 'Magus Lucea Kane' || c.tapped) return; st.luceaCopy = { ...(st.luceaCopy || {}), [p]: st.turn.n }; log(st, p, 'Psychic Stimulus: the next spell with {X} you cast this turn gets copied', { auto: true }); }
function payMana(st, p, pay) {
  if (!pay) return;
  for (const s of pay.sources || []) {
    const c = C(st, s.iid); if (!c || c.zone !== 'battlefield') continue;
    if (st.auto) artifactAbility(st, p, c);
    if (st.auto) luceaTap(st, p, c);
    if (st.auto && s.tap !== false && !c.tapped) {
      if (s.ovgUsed) { if (s.ovgLeft) { const pl = st.players[p].pool; pl.G = (pl.G || 0) + s.ovgLeft; } } // autopay already spent the rest of Overgrowth's {G}{G}
      else manaExtras(st, p, c);
      manaCreatureBonus(st, p, c, true);
    }
    if (s.tap !== false) c.tapped = true;
    if (s.sacrifice) move(st, s.iid, 'graveyard');
    if (s.pain) lifeLoss(st, p, 1);
    if (s.mill) mill(st, p, 1, true);
  }
  const pool = st.players[p].pool;
  for (const k in pay.pool || {}) pool[k] = Math.max(0, (pool[k] || 0) - pay.pool[k]);
  if (pay.life) lifeLoss(st, p, pay.life);
  for (const k in pay.left || {}) pool[k] = (pool[k] || 0) + pay.left[k]; // what the sources made beyond the cost
}
export function mill(st, p, n, quiet) {
  const lib = st.z[p].library; const names = [];
  for (let i = 0; i < n && lib.length; i++) { const iid = lib[lib.length - 1]; names.push(cname(st, iid)); move(st, iid, 'graveyard'); }
  if (!quiet) log(st, p, `${pname(st, p)} mills ${names.length}: ${names.join(', ') || 'nothing'}`);
  return names;
}

export function castSpell(st, a) {
  const c = C(st, a.iid); if (!c) return;
  const d = def(c); const from = c.zone;
  if (from === 'command') { st.players[a.p].tax[a.iid] = (st.players[a.p].tax[a.iid] || 0) + 1; }
  // Biophagus: mana it makes gives an extra +1/+1 counter only if it's spent on a creature spell
  const bioPaid = st.auto ? (a.pay?.sources || []).filter(x => C(st, x.iid) && def(C(st, x.iid)).name === 'Biophagus' && !C(st, x.iid).tapped).length : 0;
  const poolUsed = !!(a.pay?.pool && Object.values(a.pay.pool).some(v => v > 0));
  const stack0 = st.stack.length; // triggers made while the spell was being cast (paying its mana, ward from auto-chosen targets) go above it
  payMana(st, a.p, a.pay);
  removeFrom(st, c); c.zone = 'stack'; c.ctrl = a.p; c.revealed = false; c.faceDown = false;
  const face = a.face != null && d.faces ? d.faces[a.face] : null;
  const label = face ? face.name : d.name;
  const spItem = { id: 'sp' + st.seq + (a.sfx || ''), kind: 'spell', iid: a.iid, src: d.name, label, img: d.img, ctrl: a.p, from, x: a.x, face: a.face, adventure: a.face === 1 && d.layout === 'adventure', flashback: a.alt === 'flashback', blitz: a.alt === 'blitz', rebound: /Rebound/.test(d.text || '') && from === 'hand' ? true : undefined, target: a.target, targets: a.targets, extraCounters: a.extraCounters, text: face ? face.oracle_text : d.text, kicked: a.kicked || undefined, free: a.free || undefined, ...(a.squad ? { squad: a.squad } : {}) };
  const how = a.alt ? ` (${a.alt})` : from !== 'hand' ? ` from ${from === 'command' ? 'the command zone' : 'their ' + from}` : '';
  log(st, a.p, `${pname(st, a.p)} casts ${label}${a.x != null ? ` (X=${a.x})` : ''}${how}`, { card: d.name });
  if (st.auto) {
    if (a.alt) spItem.alt = a.alt;
    const tlx = face ? face.type_line : d.type;
    if (/Creature/.test(tlx || '') && st.nextCreatureBonus?.[a.p] === st.turn.n) { spItem.extraCounters = { ...(spItem.extraCounters || {}), '+1/+1': ((spItem.extraCounters || {})['+1/+1'] || 0) + 2 * (st.nextCreatureBonusN?.[a.p] || 1) }; delete st.nextCreatureBonus[a.p]; }
    A.prepareSpell(st, spItem, c);
  }
  st.stack.push(spItem);
  if (!st.auto && st.planes) planeTrig(st, 'anyCast', `${pname(st, a.p)} cast ${shortName(label)}`, a.p, { spell: spItem.id, caster: a.p }); // a reminder when playing by hand
  st.passes = { [a.p]: true };
  if (from === 'graveyard') { st.leftGy[a.p] = true; }
  // cast triggers
  const tl = face ? face.type_line : d.type;
  const creature = /Creature/.test(tl || ''); const ins = /Instant|Sorcery/.test(tl || '');
  const sp = st.spells[a.p] = st.spells[a.p] || { all: 0, noncreature: 0 };
  sp.all++; if (!creature) sp.noncreature++;
  // mana value on the stack: an adventure has its own, and X counts (CR 202.3e)
  const pcm = parseCost((face ? face.mana_cost : d.cost) || ''); const mv = (face ? pcm.generic + pcm.W + pcm.U + pcm.B + pcm.R + pcm.G + pcm.C : (d.cmc || 0)) + (a.x ? a.x * pcm.X : 0);
  const colors = d.colors || [];
  const hist = /Artifact|Legendary|Saga/.test(tl || '');
  for (const b of st.bf.slice()) { const e = C(st, b); if (!e) continue; for (const tr of triggers(def(e))) {
    const mine = e.ctrl === a.p; let hit = false;
    if (mine && tr.ev === 'castNoncreature' && !creature) hit = !/mana value 3 or greater/.test(tr.text) || mv >= 3;
    if (mine && tr.ev === 'castInstantSorcery' && ins) hit = true;
    if (mine && tr.ev === 'castAny') hit = true;
    if (mine && tr.ev === 'castHistoric' && hist) hit = true;
    if (mine && tr.ev === 'castWhite' && colors.includes('W')) hit = true;
    if (mine && tr.ev === 'castBlack' && colors.includes('B')) hit = true;
    if (mine && tr.ev === 'castSecond' && sp.all === 2) hit = true;
    if (!mine && tr.ev === 'oppCast') hit = true;
    if (tr.ev === 'anyCast') hit = true;
    if (hit) pushTrigger(st, e, tr, `${pname(st, a.p)} cast ${shortName(label)}`, { oncePerTurn: /Do this only once each turn|only once each turn/.test(tr.text), data: { caster: a.p, spell: spItem.id, card: a.iid, mv } });
  } }
  if (st.auto) {
    const why = `${pname(st, a.p)} cast ${shortName(label)}`;
    if (!creature) for (const b of st.bf.slice()) { const e = C(st, b); if (!e || e.ctrl !== a.p) continue;
      if (isCreature(st, e) && kwOf(st, e).has('prowess')) pushTrigger(st, e, 'Prowess — this creature gets +1/+1 until end of turn.', why, { sc: { card: '__generic', key: 'prowess' } });
      if (e.attachedTo && A.hasScript(def(e).name, 'equippedCast') && C(st, e.attachedTo)?.ctrl === a.p) pushTrigger(st, e, 'Equipped creature: put a +1/+1 counter on it.', why, { ev: 'equippedCast', data: { subject: e.attachedTo } });
    }
    if (!creature && st.mogCopy && st.mogCopy[a.p] === st.turn.n) { const mog = { iid: 'mog', ctrl: a.p, owner: a.p, name: 'Summon: Good King Mog XII' }; pushTrigger(st, C(st, st.mogCopySrc?.[a.p]) || mog, 'Create a token that\'s a copy of a non-Saga token you control.', why, { sc: { card: 'Summon: Good King Mog XII', key: 'mogCopy' }, ctrl: a.p }); }
    if (from === 'exile') fireAll(st, 'fromExile', e => e.ctrl === a.p, why);
    if (st.planes) planeTrig(st, 'anyCast', why, a.p, { spell: spItem.id, caster: a.p });
    const mvx = mv;
    let casc = /^Cascade\b/m.test(d.text || '') || (d.kw || []).includes('Cascade') ? 1 : 0;
    if (from === 'hand' && st.turn.active === a.p && st.bf.some(b => { const e = C(st, b); return e && e.ctrl === a.p && def(e).name === 'Abaddon the Despoiler'; })) { const lost = alive(st).filter(o => o !== a.p).reduce((t, o) => t + (st.lifeLost?.[o] || 0), 0); if (mvx <= lost) { casc++; log(st, a.p, `Mark of Chaos Ascendant: ${shortName(label)} has cascade (opponents lost ${lost} life this turn)`, { auto: true }); } }
    const cn = st.cascadeNext?.[a.p]; if (cn && cn.turn === st.turn.n && (cn.kind === 'creature' ? creature : !creature)) { casc++; delete st.cascadeNext[a.p]; }
    for (let k = 0; k < casc; k++) pushTrigger(st, c, 'Cascade — exile cards from the top of your library until you exile a nonland card that costs less. You may cast it without paying its mana cost. Put the exiled cards on the bottom in a random order.', why, { sc: { card: '__generic', key: 'cascade' }, data: { mv: mvx, spell: spItem.id }, ctrl: a.p });
    if (from !== 'hand') { fireAll(st, 'castNotFromHand', e => e.ctrl === a.p, why, { mv: mvx, spell: spItem.id, caster: a.p }); for (const gi of st.z[a.p].graveyard.slice()) { const gc = C(st, gi); if (gc && A.hasScript(def(gc).name, 'gyCastNotFromHand')) pushTrigger(st, gc, 'Whenever you cast a spell from anywhere other than your hand, return this card from your graveyard to the battlefield tapped.', why, { sc: { card: def(gc).name, key: 'gyCastNotFromHand' }, ctrl: a.p }); } }
    if (from === 'exile' && c.ruinous && c.ruinous.turn === st.turn.n && c.ruinous.by === a.p) { delete c.ruinous; pushTrigger(st, c, "When you cast a spell this way, its owner loses life equal to its mana value.", why, { sc: { card: 'The Ruinous Powers', key: 'castThisWay' }, data: { owner: c.owner, mv: mvx }, ctrl: a.p }); }
    if (st.luceaCopy?.[a.p] === st.turn.n && /\{X\}/.test((face ? face.mana_cost : d.cost) || '')) { delete st.luceaCopy[a.p]; pushTrigger(st, c, 'Psychic Stimulus — copy that spell. You may choose new targets for the copy. (A copy of a permanent spell becomes a token.)', why, { sc: { card: 'Magus Lucea Kane', key: 'copy' }, data: { spell: spItem.id }, ctrl: a.p }); }
    if (ins && st.copyNextIS?.[a.p] === st.turn.n) { delete st.copyNextIS[a.p]; pushTrigger(st, c, 'Sorcerous Elixir — copy this spell. You may choose new targets for the copy.', why, { sc: { card: 'Tzaangor Shaman', key: 'copySpell' }, data: { name: d.name, spell: spItem.id }, ctrl: a.p }); }
    if (!creature && sp.noncreature === 1) fireAll(st, 'oppFirstNoncreature', e => e.ctrl !== a.p, why, { player: a.p });
    if (creature && mv >= 5) fireAll(st, 'castBigCreature', e => e.ctrl === a.p, why, { spell: spItem.id });
    if (isArtifactNow(st, c) || (creature && st.bf.some(b => { const e = C(st, b); return e && e.ctrl === a.p && def(e).name === 'Biotransference'; }))) fireAll(st, 'castArtifact', e => e.ctrl === a.p, why, { spell: spItem.id });
    { const pending = poolUsed && st.genomic?.[a.p]?.turn === st.turn.n ? st.genomic[a.p].n : 0; const n = creature ? bioPaid + pending : 0; if (poolUsed && st.genomic?.[a.p]) st.genomic[a.p].n = 0; if (n > 0) spItem.extraCounters = { ...(spItem.extraCounters || {}), '+1/+1': ((spItem.extraCounters || {})['+1/+1'] || 0) + n }; }
  }
  // triggers go above the spell on the stack: move spell to below new triggers
  const idx = st.stack.findIndex(s => s.id === spItem.id);
  if (idx > stack0) { const [sItem] = st.stack.splice(idx, 1); st.stack.splice(stack0, 0, sItem); }
  st.passes = { [a.p]: true };
}

// ---------------- reducer ----------------
export function apply(st, a) {
  // a computer move computed against an older state is dropped (another client already moved, or a person acted first)
  if (a.after != null && a.after !== st.seq) { st.seq++; st.droppedSeq = st.seq; return; }
  const trig0 = st.trigN || 0;
  if (a._sub) st.actSeed = (a.seed >>> 0); // part of a batch: same action number, ids keep counting
  else { st.seq++; st.actSeed = (a.seed != null ? a.seed : Math.imul(st.seq, 2654435761)) >>> 0; st.randN = 0; }
  // several steps that belong together (tap for convoke + cast, cycle + draw, ninjutsu's two moves): one action, one Undo
  if (a.t === 'batch') { (a.acts || []).forEach((sub, k) => apply(st, { ...sub, p: a.p, seed: ((st.actSeed + Math.imul(k + 1, 2654435761)) >>> 0), _sub: true })); return st; }
  const p = a.p;
  st.lastActor = p;
  try {
    switch (a.t) {
      case 'setup': if (st.players.length) break; setup(st, a); break; // a second deal (double click, two people at once) is ignored
      case 'mulligan': {
        const pl = st.players[p]; if (pl.kept) break;
        const z = st.z[p]; z.library.push(...z.hand); z.hand.forEach(i => C(st, i).zone = 'library'); z.hand = [];
        shuffleArr(z.library, a.seed); pl.mull++; draw(st, p, 7, true);
        log(st, p, `${pl.name} mulligans (${pl.mull})`); break;
      }
      case 'keep': {
        const pl = st.players[p]; if (pl.kept) break;
        for (const iid of a.bottom || []) { const z = st.z[p]; z.hand.splice(z.hand.indexOf(iid), 1); C(st, iid).zone = 'library'; z.library.unshift(iid); }
        pl.kept = true; log(st, p, `${pl.name} keeps ${7 - (a.bottom || []).length}${pl.mull ? ` after ${pl.mull} mulligan${pl.mull > 1 ? 's' : ''}` : ''}`);
        if (allKept(st)) { st.phase = 'play'; beginTurn(st, st.first); if (st.planes && !st.planes.cur) planeswalk(st, 'the game begins'); }
        break;
      }
      case 'next': if (st.stack.length) break; nextStep(st); break;
      case 'toStep': { if (st.stack.length) break; const target = STEPS.indexOf(a.step); const n0 = st.turn.n; for (let g = 0; g < 14 && STEPS.indexOf(st.turn.step) < target && !st.stack.length && st.turn.n === n0; g++) { if (st.turn.step === 'attackers' && st.combat && !st.combat.declared && target > STEPS.indexOf('attackers')) st.combat.declared = true; nextStep(st); } break; }
      case 'endTurn': {
        // explicit "skip ahead": move step by step to the end step, stopping if anything goes on the stack
        if (st.stack.length) break;
        for (let g = 0; g < 14 && !st.stack.length && !st.over && STEPS.indexOf(st.turn.step) < STEPS.indexOf('end'); g++) {
          if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) st.combat.declared = true;
          nextStep(st);
        }
        break;
      }
      case 'hold': { st.holds = st.holds || {}; if (a.v) st.holds[p] = true; else delete st.holds[p]; log(st, p, a.v ? `${pname(st, p)}: hold on!` : `${pname(st, p)} is ready`, { quiet: !a.v }); break; }
      case 'pass': {
        if (!st.stack.length || st.decision || A.pendingAnnounce(st)) break;
        st.passes[p] = true;
        if (alive(st).every(i => st.passes[i])) { resolveTop(st); }
        break;
      }
      case 'announce': A.announce(st, a); break;
      case 'manual': { const it = st.stack.find(x => x.id === a.id); if (it) { it.sc = null; it.manual = true; if (st.decision && st.decision.id === a.id) st.decision = null; log(st, p, `${pname(st, p)}: ${shortName(it.label || it.src)} will be done by hand`); } break; }
      case 'choose': A.choose(st, a); break;
      case 'moveStack': { // a player reorders their own triggers that are next to each other
        const i = st.stack.findIndex(s => s.id === a.id); const j = i + (a.dir === 'up' ? 1 : -1);
        const x = st.stack[i], y = st.stack[j];
        if (!x || !y || x.ctrl !== p || y.ctrl !== p || x.kind !== 'trigger' || y.kind !== 'trigger' || (st.decision && [x.id, y.id].includes(st.decision.id))) break;
        st.stack[i] = y; st.stack[j] = x; st.passes = {};
        log(st, p, `${pname(st, p)} puts ${shortName(x.src)}'s trigger ${a.dir === 'up' ? 'above' : 'below'} ${shortName(y.src)}'s`);
        break;
      }
      case 'forceResolve': if (st.stack.length && !st.decision && !A.pendingAnnounce(st)) { log(st, p, `${pname(st, p)} resolves the top of the stack`); resolveTop(st); } break;
      case 'removeStack': { const i = st.stack.findIndex(s => s.id === a.id); if (i >= 0) { const [it] = st.stack.splice(i, 1); st.passes = {}; if (it.kind === 'spell') { const c = C(st, it.iid); c.zone = 'stack'; move(st, it.iid, a.to || 'graveyard'); log(st, p, `${shortName(it.label || it.src)} is countered`); } else log(st, p, `${pname(st, p)} removes ${it.src ? shortName(it.src) + "'s " : ''}${it.kind} from the stack`); } break; }
      case 'cast': castSpell(st, a); break;
      case 'botStyle': { const q = st.players[a.target]; if (q?.bot && BOT_STYLES.includes(a.style)) { q.style = a.style; log(st, p, `${q.name} now plays ${a.style}`); } break; }
      case 'playLand': {
        const c = C(st, a.iid); if (!c) break; st.players[p].landDrops++;
        const from = c.zone; move(st, a.iid, 'battlefield', { ctrl: p });
        log(st, p, `${pname(st, p)} plays ${def(c).name}${c.tapped ? ' (tapped)' : ''}${from !== 'hand' ? ` from ${from}` : ''}`, { card: def(c).name });
        if (from === 'graveyard') st.leftGy[p] = true;
        if (st.auto && from === 'exile') fireAll(st, 'fromExile', e => e.ctrl === p, `${pname(st, p)} played a land from exile`);
        break;
      }
      case 'activate': {
        const c = C(st, a.iid); if (!c) break; const stack0 = st.stack.length; payMana(st, p, a.pay);
        if (st.auto && a.pay?.pool && Object.values(a.pay.pool).some(v => v > 0) && st.genomic?.[p]) st.genomic[p].n = 0;
        const d0 = def(c); const lki = { counters: { ...(c.counters || {}) }, pt: isCreature(st, c) ? pt(st, c) : null, zc: c.zc };
        if (st.auto) { lki.attached = st.bf.filter(x => C(st, x)?.attachedTo === c.iid); artifactAbility(st, p, c); }
        if (a.tap) c.tapped = true;
        if (a.removeCounter) { c.counters[a.removeCounter] = Math.max(0, (c.counters[a.removeCounter] || 0) - 1); }
        if (a.sacrifice) { move(st, a.iid, 'graveyard'); if (st.auto && d0.name === 'Clue') for (const b of st.bf) { const e = C(st, b); if (e.ctrl === p) for (const tr of triggers(def(e))) if (tr.ev === 'sacClue') pushTrigger(st, e, tr, 'you sacrificed a Clue'); } }
        if (a.crewWith) { a.crewWith.forEach(i => { const x = C(st, i); if (x) x.tapped = true; }); c.animated = 'eot'; log(st, p, `${pname(st, p)} crews ${shortName(def(c).name)}`); if (st.auto) fireCard(st, c, 'crewed', 'crewed'); break; }
        const abItem = { id: 'ab' + st.seq, kind: 'ability', iid: a.iid, src: d0.name, img: d0.img, ctrl: p, text: a.text, equip: a.equip, target: a.target, lki };
        if (st.auto && !a.equip) A.prepareActivated(st, abItem, c, a);
        st.stack.splice(stack0, 0, abItem); // triggers made while activating (paying its costs, ward on an auto-chosen target) go above it
        if (st.auto && a.target && C(st, a.target)) noteTargeted(st, p, [a.target]);
        st.passes = { [p]: true };
        log(st, p, `${pname(st, p)} activates ${shortName(def(c).name)}${a.via ? ` (${shortName(a.via)}'s ability)` : ''}: ${a.text}`);
        break;
      }
      case 'addMana': {
        const c = C(st, a.iid); if (!c) break; if (a.pay) payMana(st, p, a.pay); // {1}, {T}: Add {G}{W}
        if (st.auto) artifactAbility(st, p, c);
        if (st.auto) luceaTap(st, p, c);
        if (st.auto && a.tap !== false && !c.tapped) manaExtras(st, p, c);
        if (a.tap !== false) c.tapped = true; if (a.sacrifice) move(st, a.iid, 'graveyard'); if (a.pain) lifeLoss(st, p, 1);
        const pool = st.players[p].pool; if (Array.isArray(a.filter)) for (const k of a.filter) pool[k] = (pool[k] || 0) + 1; else pool[a.color] = (pool[a.color] || 0) + (a.amount || 1);
        if (st.auto && isLand(c)) for (const b of st.bf) { const e = C(st, b); if (e && e.ctrl === p && def(e).name === 'Caged Sun' && e.chosenColor === a.color) { pool[a.color] += 1; log(st, p, `Caged Sun adds an extra {${a.color}}`, { quiet: true }); } }
        if (st.auto) manaCreatureBonus(st, p, c);
        log(st, p, `${pname(st, p)} taps ${shortName(cname(st, a.iid))} for ${'{' + a.color + '}'.repeat(1)}${a.amount > 1 ? ' ×' + a.amount : ''}`, { quiet: true });
        break;
      }
      case 'clearPool': st.players[p].pool = {}; break;
      case 'trigger': { const c = C(st, a.iid); if (!c) break; pushTrigger(st, c, a.text, 'added by hand'); break; }
      case 'move': {
        if (a.pay) payMana(st, p, a.pay);
        const names = []; let hidden = 0;
        for (const iid of a.iids) {
          const c = C(st, iid); if (!c) continue;
          const pub = !['library', 'hand'].includes(c.zone) || !['library', 'hand'].includes(a.to) || a.reveal;
          if (a.faceDown) hidden++; else if (pub || a.to === 'battlefield' || a.to === 'graveyard' || a.to === 'exile') names.push(cname(st, iid)); else hidden++;
          if (c.zone === 'graveyard' && a.to !== 'graveyard') st.leftGy[c.owner] = true;
          if (!st.auto && c.zone === 'graveyard' && a.to !== 'graveyard') for (const b of st.bf) { const e = C(st, b); if (e.ctrl === c.owner) for (const tr of triggers(def(e))) if (tr.ev === 'leaveGraveyard' && (!/creature card/.test(tr.text) || isType(def(c), 'Creature'))) pushTrigger(st, e, tr, `${shortName(def(c).name)} left the graveyard`); }
          if (c.zone === 'battlefield' && a.to === 'graveyard' && a.verb === 'sacrifices' && def(c).name === 'Clue') for (const b of st.bf) { const e = C(st, b); if (e.ctrl === p) for (const tr of triggers(def(e))) if (tr.ev === 'sacClue') pushTrigger(st, e, tr, 'you sacrificed a Clue'); }
          move(st, iid, a.to, { ctrl: a.ctrl ?? (a.to === 'battlefield' ? p : undefined), pos: a.pos, tapped: a.tapped, faceDown: a.faceDown, x: a.x });
          const mc = C(st, iid);
          if (mc && a.to === 'exile' && a.faceDown) mc.exiledFaceDown = true;
          if (mc && a.to !== 'exile') mc.exiledFaceDown = false;
          if (mc && a.to === 'battlefield' && a.attacking != null && st.combat) { st.combat.attackers[iid] = a.attacking; mc.attacking = a.attacking; }
          if (mc && a.to === 'battlefield' && a.unearth) { mc.exileEot = true; mc.mods.push({ kw: ['haste'] }); if (st.auto) mc.unearthed = true; }
          if (st.auto && mc && a.verb === 'cycles' && A.hasScript(def(mc).name, 'cycled')) pushTrigger(st, mc, 'When you cycle this card…', 'cycled', { sc: { card: def(mc).name, key: 'cycled' }, ctrl: p });
        }
        const where = { graveyard: 'the graveyard', exile: 'exile', hand: 'hand', library: a.pos === 'bottom' ? 'the bottom of the library' : 'the top of the library', battlefield: 'the battlefield', command: 'the command zone' }[a.to];
        const verb = a.verb || 'moves';
        log(st, p, `${pname(st, p)} ${verb} ${[...names, ...(hidden ? [hidden + ' hidden card' + (hidden > 1 ? 's' : '')] : [])].join(', ')}${a.verb ? '' : ' to ' + where}${a.tapped ? ' (tapped)' : ''}`);
        if (a.shuffle) { shuffleArr(st.z[p].library, a.seed); log(st, p, `${pname(st, p)} shuffles`); }
        break;
      }
      case 'tap': for (const i of a.iids) { const c = C(st, i); if (c) c.tapped = a.v; } log(st, p, `${pname(st, p)} ${a.v ? 'taps' : 'untaps'} ${a.iids.map(i => shortName(cname(st, i))).join(', ')}`, { quiet: true }); break;
      case 'counter': {
        const c = C(st, a.iid); if (!c) break;
        if (!st.auto) { // version 1 behaviour, kept exactly so existing games replay the same
          let n = a.delta;
          if (n > 0 && a.kind === '+1/+1' && isCreature(st, c)) { n += hasHardenedScales(st, c.ctrl); st.counterPut = st.counterPut || {}; st.counterPut[p] = true;
            for (const b of st.bf) { const e = C(st, b); if (e.ctrl === p) for (const tr of triggers(def(e))) if (tr.ev === 'counters' && (e.iid === c.iid || /Whenever you put/.test(tr.text))) { if (/creature you don't control/.test(tr.text) && c.ctrl === p) continue; pushTrigger(st, e, tr, `counter on ${shortName(cname(st, c.iid))}`); } } }
          c.counters[a.kind] = Math.max(0, (c.counters[a.kind] || 0) + n);
          log(st, p, `${shortName(cname(st, a.iid))}: ${n > 0 ? '+' : ''}${n} ${a.kind} (now ${c.counters[a.kind]})`);
          break;
        }
        if (a.delta > 0 && c.zone === 'battlefield') { const added = putCounters(st, a.iid, { [a.kind]: a.delta }, p, true); log(st, p, `${shortName(cname(st, a.iid))}: +${added[a.kind] || 0} ${a.kind} (now ${c.counters[a.kind] || 0})`); break; }
        c.counters[a.kind] = Math.max(0, (c.counters[a.kind] || 0) + a.delta);
        log(st, p, `${shortName(cname(st, a.iid))}: ${a.delta > 0 ? '+' : ''}${a.delta} ${a.kind} (now ${c.counters[a.kind]})`);
        break;
      }
      case 'moveCounter': { const f = C(st, a.from), t = C(st, a.to); if (!f || !t || !(f.counters[a.kind] > 0)) break; f.counters[a.kind]--; log(st, p, `Moves a ${a.kind} counter from ${shortName(cname(st, a.from))} to ${shortName(cname(st, a.to))}`); if (st.auto) putCounters(st, a.to, { [a.kind]: 1 }, p, true); else t.counters[a.kind] = (t.counters[a.kind] || 0) + 1; break; }
      case 'proliferate': {
        if (!st.auto) {
          for (const i of a.iids || []) { const c = C(st, i); if (!c) continue; for (const k of Object.keys(c.counters)) if (c.counters[k] > 0) c.counters[k] += (k === '+1/+1' && isCreature(st, c) ? 1 + hasHardenedScales(st, c.ctrl) : 1); }
          for (const pi of a.players || []) { if (st.players[pi].poison > 0) st.players[pi].poison++; }
          log(st, p, `${pname(st, p)} proliferates: ${(a.iids || []).map(i => shortName(cname(st, i))).join(', ') || 'nothing'}`); break;
        }
        proliferate(st, p, a.iids || [], a.players || []); break;
      }
      case 'life': {
        const t = a.target; if (a.delta < 0) lifeLoss(st, t, -a.delta); else gainLife(st, t, a.delta);
        if (a.cmdSrc && a.delta < 0) st.players[t].cmdDmg[a.cmdSrc] = (st.players[t].cmdDmg[a.cmdSrc] || 0) - a.delta;
        log(st, p, `${pname(st, t)} ${a.delta < 0 ? 'loses' : 'gains'} ${Math.abs(a.delta)} life${a.reason ? ' (' + a.reason + ')' : ''} → ${st.players[t].life}`);
        break;
      }
      case 'setLife': st.players[a.target].life = a.v; log(st, p, `${pname(st, a.target)}'s life set to ${a.v}`); break;
      case 'poison': st.players[a.target].poison = Math.max(0, st.players[a.target].poison + a.delta); log(st, p, `${pname(st, a.target)} poison → ${st.players[a.target].poison}`); break;
      case 'cmdDmg': { const pl = st.players[a.target]; pl.cmdDmg[a.src] = Math.max(0, (pl.cmdDmg[a.src] || 0) + a.delta); if (a.delta > 0) lifeLoss(st, a.target, a.delta); else pl.life -= a.delta; log(st, p, `Commander damage to ${pl.name} from ${shortName(cname(st, a.src))}: ${pl.cmdDmg[a.src]}`); break; }
      case 'damage': {
        if (a.toPlayer != null) { lifeLoss(st, a.toPlayer, a.n); const s = C(st, a.src); if (s && kwOf(st, s).has('lifelink')) lifelinkGain(st, s.ctrl, a.n); log(st, p, `${a.src ? shortName(cname(st, a.src)) : pname(st, p)} deals ${a.n} damage to ${pname(st, a.toPlayer)}`); }
        else { const t = C(st, a.iid); const s = C(st, a.src) || t; if (t) { const d = dealDamageToCreature(st, s, t, a.n); if (s && s !== t && d && kwOf(st, s).has('lifelink')) lifelinkGain(st, s.ctrl, d); log(st, p, `${a.src ? shortName(cname(st, a.src)) : pname(st, p)} deals ${a.n} damage to ${shortName(cname(st, a.iid))}`); } }
        break;
      }
      case 'draw': draw(st, a.target ?? p, a.n || 1); break;
      case 'mill': mill(st, a.target ?? p, a.n || 1); break;
      case 'shuffle': shuffleArr(st.z[a.target ?? p].library, a.seed); log(st, p, `${pname(st, a.target ?? p)} shuffles their library`); break;
      case 'arrangeTop': {
        // a.top: iids in order, first = new top. a.bottom: iids to bottom. a.graveyard: to graveyard (surveil). a.hand: to hand.
        const lib = st.z[a.target ?? p].library; const all = [...(a.top || []), ...(a.bottom || []), ...(a.graveyard || []), ...(a.hand || []), ...(a.exile || [])];
        for (const i of all) { const k = lib.indexOf(i); if (k >= 0) lib.splice(k, 1); }
        lib.push(...[...(a.top || [])].reverse()); lib.unshift(...(a.bottom || []));
        for (const i of a.graveyard || []) { C(st, i).zone = 'library'; lib.push(i); move(st, i, 'graveyard'); }
        for (const i of a.hand || []) { C(st, i).zone = 'library'; lib.push(i); move(st, i, 'hand'); }
        for (const i of a.exile || []) { C(st, i).zone = 'library'; lib.push(i); move(st, i, 'exile', { faceDown: a.exileFaceDown }); if (a.exileFaceDown) C(st, i).exiledFaceDown = true; }
        const parts = [];
        if (a.top?.length) parts.push(`${a.top.length} on top`); if (a.bottom?.length) parts.push(`${a.bottom.length} on the bottom`);
        if (a.graveyard?.length) parts.push(`${a.graveyard.map(i => cname(st, i)).join(', ')} into the graveyard`);
        if (a.hand?.length) parts.push(`${a.reveal ? a.hand.map(i => cname(st, i)).join(', ') : a.hand.length + ' card' + (a.hand.length > 1 ? 's' : '')} into hand`);
        if (a.exile?.length) parts.push(`${a.exile.length} exiled${a.exileFaceDown ? ' face down' : ''}`);
        log(st, p, `${pname(st, p)} ${a.verb || 'looks at the top'}${a.n ? ' ' + a.n : ''}: ${parts.join(', ') || 'no change'}`);
        break;
      }
      case 'peek': log(st, p, `${pname(st, p)} looks at ${a.what}`); break;
      case 'reveal': { const names = a.iids.map(i => cname(st, i)); st.reveal = { by: p, iids: a.iids, seq: st.seq }; a.iids.forEach(i => { const c = C(st, i); if (c) c.revealed = st.seq; }); log(st, p, `${pname(st, p)} reveals ${names.join(', ')}${a.to != null ? ' to ' + pname(st, a.to) : ''}`, { reveal: a.iids, to: a.to }); break; }
      case 'token': {
        const n = a.n || 1; const made = [];
        for (let k = 0; k < n; k++) {
          const props = { name: a.copyOf ? (def(C(st, a.copyOf)) || DB.cards[a.copyOfName] || {}).name : (DB.tokens[a.tokenId]?.name || a.custom?.name || 'Token'), owner: p, ctrl: a.ctrl ?? p, zone: 'none', token: a.tokenId || (a.copyOf ? 'copy' : 'custom') };
          if (a.copyOf) props.copyOf = def(C(st, a.copyOf)).name;
          if (a.custom) { const key = 'custom:' + a.custom.name + ':' + a.custom.power + '/' + a.custom.toughness; CUSTOM_REG(key, a.custom); props.token = key; }
          const iid = newCard(st, props); st.cards[iid].zone = 'none';
          move(st, iid, 'battlefield', { ctrl: a.ctrl ?? p, tapped: a.tapped });
          if (a.attacking != null && st.combat) { st.combat.attackers[iid] = a.attacking; st.cards[iid].attacking = a.attacking; }
          if (a.counters) for (const [kk, vv] of (Array.isArray(a.counters) ? a.counters : Object.entries(a.counters))) st.cards[iid].counters[kk] = (st.cards[iid].counters[kk] || 0) + vv;
          made.push(iid);
        }
        log(st, p, `${pname(st, p)} creates ${n > 1 ? n + '× ' : ''}${cname(st, made[0])}${a.tapped ? ' (tapped)' : ''}`);
        break;
      }
      case 'attach': { const c = C(st, a.iid); if (!c) break; const to = C(st, a.to); if (to && protectedFrom(st, to, c)) { log(st, p, `${shortName(cname(st, a.to))} has protection from ${protectionOf(st, to).label}, so ${shortName(cname(st, a.iid))} can't be attached to it`); break; } c.attachedTo = a.to || null; log(st, p, a.to ? `${shortName(cname(st, a.iid))} attached to ${shortName(cname(st, a.to))}` : `${shortName(cname(st, a.iid))} unattached`); break; }
      case 'control': { const c = C(st, a.iid); if (!c) break; c.ctrl = a.to; c.sick = true; if (c.attachedTo && C(st, c.attachedTo)?.ctrl !== a.to && /Equipment/.test(def(c).type || '')) c.attachedTo = null; log(st, p, `${pname(st, a.to)} gains control of ${shortName(cname(st, a.iid))}`); break; }
      case 'mod': {
        const c = C(st, a.iid); if (!c) break;
        const m = { p: a.pw || 0, t: a.tg || 0, kw: a.kw || [] };
        if (a.setBase) { if (a.until === 'eot') c.eotBase = [a.pw, a.tg]; else c.base = [a.pw, a.tg]; }
        else (a.until === 'eot' ? c.eot : c.mods).push(m);
        log(st, p, `${shortName(cname(st, a.iid))} ${a.setBase ? `becomes ${a.pw}/${a.tg}` : `gets ${a.pw >= 0 ? '+' : ''}${a.pw}/${a.tg >= 0 ? '+' : ''}${a.tg}`}${m.kw.length ? (a.setBase || a.pw || a.tg ? ' and ' : ' gains ') + m.kw.join(', ') : ''}${a.until === 'eot' ? ' until end of turn' : ''}`);
        break;
      }
      case 'clearMods': { const c = C(st, a.iid); if (c) { c.mods = []; c.eot = []; c.base = null; c.eotBase = null; } log(st, p, `${shortName(cname(st, a.iid))}: modifications cleared`); break; }
      case 'faceDown': { const c = C(st, a.iid); if (c) { c.faceDown = a.v; } log(st, p, `${pname(st, p)} turns a card face ${a.v ? 'down' : 'up'}`); break; }
      case 'declareAttackers': if (st.combat && st.turn.step === 'attackers' && !st.combat.declared) declareAttackers(st, a); break;
      case 'declareBlockers': if (st.combat && st.turn.step === 'blockers' && !st.combat.blocksDone[p]) declareBlockers(st, a); break;
      case 'markAttack': { const c = C(st, a.iid); if (c && st.combat) { st.combat.attackers[a.iid] = a.d; c.attacking = a.d; log(st, p, `${shortName(cname(st, a.iid))} is attacking ${pname(st, a.d)}`); } break; }
      case 'reorderBlockers': if (st.combat) st.combat.blockOrder[a.attacker] = a.order; break;
      case 'monarch': setMonarch(st, a.target); log(st, p, `${pname(st, a.target)} becomes the monarch`); break;
      case 'planarRoll': {
        if (!canRollPlanar(st, p)) break;
        const R = st.planes.rolls; if (R.turn !== st.turn.n) { R.turn = st.turn.n; R.n = 0; }
        const cost = R.n; if (cost > 0) { if (!a.pay) break; payMana(st, p, a.pay); }
        R.n++;
        const r = Math.floor(rng(a.seed ?? st.actSeed)() * 6); const res = r === 0 ? 'planeswalk' : r === 1 ? 'chaos' : 'blank';
        st.planes.last = { by: p, res, seq: st.seq, cost, turn: st.turn.n };
        log(st, p, `${pname(st, p)} rolls the planar die${cost ? ` (pays {${cost}})` : ''}: ${res === 'planeswalk' ? 'Planeswalk!' : res === 'chaos' ? 'Chaos!' : 'blank'}`, { big: res !== 'blank' });
        planeTrig(st, 'roll', 'rolled the planar die', p);
        if (res === 'chaos') planeTrig(st, 'chaos', 'chaos ensues', p);
        if (res === 'planeswalk') planeswalk(st, `${pname(st, p)} rolled the planeswalker symbol`);
        break;
      }
      case 'roll': log(st, p, a.sides === 2 ? `${pname(st, p)} flips a coin: ${rng(a.seed)() < .5 ? 'heads' : 'tails'}` : `${pname(st, p)} rolls a d${a.sides}: ${1 + Math.floor(rng(a.seed)() * a.sides)}`, { big: true }); break;
      case 'concede': if (!st.players[p].lost) { playerLoses(st, p, 'conceded'); } break;
      case 'declareWinner': if (!st.over) endGame(st, a.winner, a.winner == null ? 'game called' : 'declared winner'); break;
      case 'note': log(st, p, `${pname(st, p)}: ${a.text}`); break;
      case 'landDrop': st.players[p].landDrops = Math.max(0, st.players[p].landDrops + a.delta); break;
      case 'damageReset': { const c = C(st, a.iid); if (c) { c.damage = 0; c.dt = false; } break; }
      case 'noUntap': { const c = C(st, a.iid); if (c) c.noUntap = a.v; break; }
      case 'sacEot': { const c = C(st, a.iid); if (c) c.sacEot = a.v; break; }
      case 'goad': { const c = C(st, a.iid); const by = a.by ?? p; if (c) c.goaded = a.v ? { by } : false; log(st, p, `${shortName(cname(st, a.iid))} is ${a.v ? `goaded by ${pname(st, by)}` : 'no longer goaded'}`); break; }
      case 'preventToCounters': { const c = C(st, a.iid); if (c) c.preventToCounters = true; break; }
      default: break;
    }
  } catch (e) { log(st, p, `⚠ engine error on ${a.t}: ${e.message}`); console.error(e); }
  if (st.phase === 'play' || st.phase === 'over') sba(st);
  apnapOrder(st, trig0);
  // Small triggers (no target, mode or cost) resolve right away instead of waiting for everyone's Continue.
  if (st.quick && st.phase === 'play') for (let g = 0; g < 60; g++) {
    const top = st.stack[st.stack.length - 1];
    if (!top || st.over || st.decision || A.pendingAnnounce(st) || !A.isQuick(st, top)) break;
    const t0 = st.trigN || 0;
    try { resolveTop(st); } catch (e) { log(st, p, `⚠ engine error resolving ${top.src}: ${e.message}`); break; }
    sba(st); apnapOrder(st, t0);
  }
  return st;
}
// Create n tokens by token name (e.g. 'Clue', 'Treasure', 'Spirit') for player p. Returns the new iids.
export function tokenIdByName(name, hint) {
  const all = Object.entries(DB.tokens).filter(([, v]) => v.name === name);
  if (hint) { const h = all.find(([, v]) => hint(v)); if (h) return h[0]; }
  return all.length ? all[0][0] : null;
}
export function tokenBatch(st, fn) { if (!st.auto || st.tokenBatch) return fn(); st.tokenBatch = { made: [] }; let r; try { r = fn(); } finally { const ps = [...new Set(st.tokenBatch.made)]; st.tokenBatch = null; for (const q of ps) fireAll(st, 'tokensEnter', e => e.ctrl === q, 'tokens entered', {}); } return r; }
export function createToken(st, p, tokenId, n = 1, opts = {}) { return tokenBatch(st, () => createToken1(st, p, tokenId, n, opts)); }
function createToken1(st, p, tokenId, n = 1, opts = {}) {
  const made = [];
  for (let k = 0; k < n; k++) {
    const props = { name: DB.tokens[tokenId]?.name || 'Token', owner: p, ctrl: p, zone: 'none', token: tokenId };
    if (opts.copyOf) { props.copyOf = opts.copyOf; props.token = 'copy'; props.name = opts.copyOf; }
    const iid = newCard(st, props);
    move(st, iid, 'battlefield', { ctrl: p, tapped: opts.tapped, extraCounters: opts.counters });
    if (opts.attacking != null && st.combat) { st.combat.attackers[iid] = opts.attacking; st.cards[iid].attacking = opts.attacking; }
    made.push(iid);
  }
  if (made.length) log(st, p, `${pname(st, p)} creates ${n > 1 ? n + '× ' : ''}${cname(st, made[0])}${opts.tapped ? ' (tapped)' : ''}`, { auto: true });
  return made;
}
const CUSTOM_REG = (k, v) => { if (!DB.tokens[k]) DB.tokens[k] = { name: v.name, type: 'Token Creature — ' + v.name, power: String(v.power), toughness: String(v.toughness), text: v.text || '', kw: v.kw || [], colors: v.colors || [] }; };

export function replay(actions) { const st = newState(); for (const a of actions) apply(st, a); return st; }

// ---------------- helpers for UI: mana sources & auto payment ----------------
// A permanent's mana abilities right now, including ones other cards give or take away.
const ANY = ['W', 'U', 'B', 'R', 'G'];
export function manaAbilitiesOf(st, c) {
  const d = def(c); let abs = manaAbilities(d, c);
  if (c.zone !== 'battlefield') return abs;
  if (!st.auto) return planeMana(st, c, abs);
  if (d.name === 'Sceptre of Eternal Glory') { const names = {}; for (const b of st.bf) { const e = C(st, b); if (e && e.ctrl === c.ctrl && isLand(e)) names[def(e).name] = (names[def(e).name] || 0) + 1; } if (!Object.values(names).some(n => n >= 3)) abs = abs.filter(a => (a.amount || 1) < 3); }
  if (d.name === 'Temple of the False God' && st.bf.filter(b => { const x = C(st, b); return x && x.ctrl === c.ctrl && isLand(x); }).length < 5) abs = [];
  if (d.name === 'Spire of Industry' && !st.bf.some(b => { const x = C(st, b); return x && x.ctrl === c.ctrl && isArtifactNow(st, x); })) abs = abs.filter(a => !a.pain);
  if (st.bf.some(b => { const x = C(st, b); return x && x.attachedTo === c.iid && def(x).name === 'Summoning Materia'; })) abs = [...abs, { tap: true, colors: ['G'], amount: 1 }];
  if (isLand(c)) {
    const bf = st.bf.map(b => C(st, b)).filter(Boolean);
    if (bf.some(e => def(e).name === 'Toxicrene')) return [{ tap: true, colors: ANY.slice(), amount: 1 }]; // all lands: any color, and nothing else
    if (bf.some(e => e.ctrl === c.ctrl && def(e).name === 'Chromatic Lantern') && !abs.some(a => a.tap && a.colors.length === 5 && (a.amount || 1) === 1)) abs = [...abs, { tap: true, colors: ANY.slice(), amount: 1 }];
    if (bf.some(e => e.attachedTo === c.iid && def(e).name === 'New Horizons')) abs = [...abs, { tap: true, colors: ANY.slice(), amount: 2 }];
  }
  return planeMana(st, c, abs);
}
function planeMana(st, c, abs) {
  if (!st.planes) return abs;
  if (planeName(st) === 'Truga Jungle' && isLand(c) && !abs.some(a => a.tap && a.colors.length === 5 && (a.amount || 1) === 1)) abs = [...abs, { tap: true, colors: ANY.slice(), amount: 1 }]; // all lands: any color
  if (planeName(st) === 'Llanowar' && isCreature(st, c)) abs = [...abs, { tap: true, colors: ['G'], amount: 2 }]; // all creatures: {T}: Add {G}{G}
  return abs;
}
// Overgrowth: whenever enchanted land is tapped for mana, add an extra {G}{G}
function manaExtras(st, p, c) { if (!st.auto) return; for (const b of st.bf) { const e = C(st, b); if (e && e.attachedTo === c.iid && def(e).name === 'Overgrowth') { const pool = st.players[p].pool; pool.G = (pool.G || 0) + 2; log(st, p, 'Overgrowth adds an extra {G}{G}', { auto: true }); } } }
export function manaSources(st, p) {
  const out = [];
  const pl = st.players[p]; const cmdCi = (DB.cards[pl.commander]?.ci) || [];
  for (const a of st.bf) {
    const c = C(st, a); if (c.ctrl !== p || c.tapped) continue;
    const d = def(c);
    if (isCreature(st, c) && c.sick && !kwOf(st, c).has('haste')) continue;
    manaAbilitiesOf(st, c).forEach((ab, k) => {
      if (!ab.tap) return;
      const colors = ab.identity ? cmdCi.slice() : ab.colors.slice();
      if (!colors.length) colors.push('C');
      const amount = ab.amount ?? 1; if (amount <= 0) return; // no counters yet: no mana
      const ovg = st.auto && isLand(c) && st.bf.some(b => { const e = C(st, b); return e && e.attachedTo === c.iid && def(e).name === 'Overgrowth'; }); // tapping it also adds {G}{G}
      out.push({ iid: a, k, colors, amount, ovg, sacrifice: ab.sacrifice, pain: ab.pain && false, painColored: ab.pain, mill: ab.mill, payGeneric: ab.payGeneric, payHybrid: ab.payHybrid, outs: ab.outs, pair: ab.pair, land: isLand(c), cre: isCreature(st, c), name: d.name });
    });
  }
  return out;
}

// Greedy+backtracking: returns {sources:[{iid,color,sacrifice,pain,mill}], pool:{}} or null.
const totalOf = o => ['W', 'U', 'B', 'R', 'G', 'C'].reduce((t, k) => t + (o[k] || 0), 0);
// Note what the sources make beyond the cost, so it goes to the pool ({C} from Sol Ring paying {1}).
function finishPay(cost, x, extra, r) {
  const gen = cost.generic + cost.X * x + extra + r.sources.reduce((t, s) => t + (s.fg || 0), 0); const made = r.sources.reduce((t, s) => t + (s.amount || 1), 0) + totalOf(r.pool);
  const over = made - totalOf(cost) - gen;
  if (over > 0) { // which colors are left: colored needs first, then generic from {C} and the biggest piles
    const have = { ...r.pool }; for (const s of r.sources) for (const k of s.filter || Array(s.amount || 1).fill(s.color)) have[k] = (have[k] || 0) + 1;
    for (const k of ['W', 'U', 'B', 'R', 'G', 'C']) have[k] = (have[k] || 0) - (cost[k] || 0);
    let g = gen; for (const s of r.sources) if (s.fc) { have[s.fc]--; g -= s.fg; } for (const k of ['C', 'W', 'U', 'B', 'R', 'G']) { const u = Math.min(Math.max(0, have[k]), k === 'C' ? g : 0); have[k] -= u; g -= u; }
    while (g > 0) { const k = ['W', 'U', 'B', 'R', 'G'].sort((a, b) => have[b] - have[a])[0]; if (!(have[k] > 0)) break; have[k]--; g--; }
    const left = Object.fromEntries(Object.entries(have).filter(([, v]) => v > 0)); if (Object.keys(left).length) r.left = left;
  }
  return r;
}
export function autoPay(st, p, cost, x = 0, extraGeneric = 0) {
  { const most = {}; let ovg = 0; for (const s of manaSources(st, p)) { most[s.iid] = Math.max(most[s.iid] || 0, s.amount - (s.payGeneric || 0)); if (s.ovg) ovg += 2; } if (Object.values(most).reduce((t, v) => t + v, 0) + ovg + totalOf(st.players[p].pool || {}) < totalOf(cost) + cost.generic + cost.X * x + extraGeneric) return null; } // can't possibly be enough
  payTries = 0; const r = payPlain(st, p, cost, x, extraGeneric, 5); if (r) {
    let best = finishPay(cost, x, extraGeneric, r); const over = totalOf(best.left || {});
    if (over) for (const s of best.sources.filter(s => (s.amount || 1) - (s.fg || 0) <= over)) { // something may have been tapped for nothing: can it do without it?
      const c = C(st, s.iid); c.tapped = true; let r2; try { payTries = 0; r2 = payPlain(st, p, cost, x, extraGeneric, 5); } finally { c.tapped = false; }
      if (r2 && r2.sources.length < best.sources.length) { best = finishPay(cost, x, extraGeneric, r2); break; }
    }
    return best;
  }
  if (!st.auto) return null;
  // Overgrowth: if the plain sources aren't enough, tap each enchanted land up front and count its extra {G}{G}
  const ovg = manaSources(st, p).filter(s => s.ovg); if (!ovg.length) return null;
  const c2 = { W: cost.W, U: cost.U, B: cost.B, R: cost.R, G: cost.G, C: cost.C, X: 0, generic: cost.generic + cost.X * x + extraGeneric }; const forced = [];
  for (const s of ovg) {
    if (forced.some(f => f.iid === s.iid)) continue;
    const col = s.colors.find(k => c2[k] > 0) || s.colors[0]; if (c2[col] > 0) c2[col]--; else if (c2.generic > 0) c2.generic--;
    let gg = 2; const uG = Math.min(gg, c2.G); c2.G -= uG; gg -= uG; const uGen = Math.min(gg, c2.generic); c2.generic -= uGen; gg -= uGen;
    forced.push({ iid: s.iid, color: col, amount: s.amount, sacrifice: s.sacrifice, pain: s.painColored && col !== 'C', mill: s.mill, ovgUsed: true, ovgLeft: gg });
  }
  const r2 = autoPayCore(st, p, c2, 0, 0, new Set(forced.map(f => f.iid)));
  return r2 ? { sources: [...forced, ...r2.sources], pool: r2.pool } : null;
}
// Ordinary sources first. If they can't do it, bring in ones that need mana themselves ({1}, {T}: Add {G}{W}), one at a time.
let payTries = 0; // a limit on how many combinations of filter lands are tried, so an odd board can't freeze the page
function payPlain(st, p, cost, x, extraGeneric, depth) {
  if (++payTries > 600) return null;
  const r = autoPayCore(st, p, cost, x, extraGeneric); if (r || !depth) return r;
  const tried = new Set();
  for (const f of manaSources(st, p).filter(s => s.payGeneric)) {
    const sig = f.payGeneric + ':' + !!f.payHybrid + ':' + (f.pair || f.colors).join('') + ':' + f.amount + ':' + !!f.sacrifice; if (tried.has(sig)) continue; tried.add(sig); // another just like one that didn't help
    const base = { W: cost.W, U: cost.U, B: cost.B, R: cost.R, G: cost.G, C: cost.C, X: 0, generic: cost.generic + cost.X * x + extraGeneric };
    const makes = f.outs || (f.pair ? [f.pair] : f.colors.filter((k, i) => base[k] > 0 || i === 0).map(k => Array(f.amount).fill(k)));
    for (const out of makes) for (const pc of f.payHybrid || [null]) {
      const c2 = { ...base }; let g = c2.generic; for (const k of out) { if (c2[k] > 0) c2[k]--; else if (g > 0) g--; } c2.generic = g + (pc ? 0 : f.payGeneric); if (pc) c2[pc]++;
      if (totalOf(c2) + c2.generic >= totalOf(base) + base.generic && !out.some(k => base[k] > 0)) continue; // it wouldn't help
      const c = C(st, f.iid); c.tapped = true; let r2; try { r2 = payPlain(st, p, c2, 0, 0, depth - 1); } finally { c.tapped = false; }
      if (r2) return { sources: [...r2.sources, { iid: f.iid, color: out[0], amount: out.length, filter: out, fg: f.payGeneric, ...(pc ? { fc: pc } : {}), sacrifice: f.sacrifice, pain: f.painColored && out[0] !== 'C', mill: f.mill }], pool: r2.pool };
    }
  }
  return null;
}
function autoPayCore(st, p, cost, x = 0, extraGeneric = 0, exclude = null) {
  const need = { W: cost.W, U: cost.U, B: cost.B, R: cost.R, G: cost.G, C: cost.C, generic: cost.generic + cost.X * x + extraGeneric };
  const pool = { ...st.players[p].pool }; const usePool = {};
  for (const k of ['W', 'U', 'B', 'R', 'G', 'C']) { const u = Math.min(pool[k] || 0, need[k]); need[k] -= u; pool[k] = (pool[k] || 0) - u; usePool[k] = (usePool[k] || 0) + u; }
  for (const k of ['W', 'U', 'B', 'R', 'G', 'C']) { const u = Math.min(pool[k] || 0, need.generic); need.generic -= u; usePool[k] = (usePool[k] || 0) + u; }
  let srcs = manaSources(st, p).filter(s => !s.payGeneric && !(exclude && exclude.has(s.iid)));
  // prefer: lands, fewer colors, non-sacrifice, non-pain
  const score = s => (s.land ? 0 : 10) + (s.sacrifice ? 50 : 0) + (s.mill ? 20 : 0) + s.colors.length + (s.painColored ? 3 : 0);
  srcs.sort((a, b) => score(a) - score(b) || b.amount - a.amount);
  const used = new Set(); const pay = [];
  const colored = []; for (const k of ['W', 'U', 'B', 'R', 'G', 'C']) for (let i = 0; i < need[k]; i++) colored.push(k);
  // sort colored needs by scarcity
  colored.sort((a, b) => srcs.filter(s => s.colors.includes(a)).length - srcs.filter(s => s.colors.includes(b)).length);
  function bt(i) {
    if (i === colored.length) return true;
    const col = colored[i];
    for (const s of srcs) {
      if (used.has(s.iid) || !s.colors.includes(col)) continue;
      used.add(s.iid); const entry = { iid: s.iid, color: col, amount: s.amount, sacrifice: s.sacrifice, pain: s.painColored && col !== 'C', mill: s.mill }; pay.push(entry);
      // multi-mana sources can cover additional same-colour needs
      let extra = s.amount - 1; let j = i + 1; const covered = [];
      while (extra > 0 && j < colored.length && colored[j] === col) { covered.push(j); extra--; j++; }
      if (bt(j)) { entry.spare = extra; return true; }
      used.delete(s.iid); pay.pop();
    }
    return false;
  }
  if (!bt(0)) return null;
  let g = need.generic; const forGen = s => score(s) + (s.cre ? 6 : 0) + (!s.land && !s.cre && !s.sacrifice && !s.mill && s.colors.every(k => k === 'C') ? -12 : 0); srcs = srcs.slice().sort((a, b) => forGen(a) - forGen(b) || b.amount - a.amount); const ci = DB.cards[st.players[p].commander]?.ci || []; // generic: colorless rocks first, creatures last
  for (const pp of pay) { const sp = pp.spare || 0; const u = Math.min(sp, g); g -= u; }
  for (const s of srcs) {
    if (g <= 0) break; if (used.has(s.iid)) continue;
    used.add(s.iid); const col = s.colors.includes('C') ? 'C' : s.colors.find(k => ci.includes(k)) || s.colors[0]; // what's left over should be a color it can use
    pay.push({ iid: s.iid, color: col, amount: s.amount, sacrifice: s.sacrifice, pain: s.painColored && col !== 'C', mill: s.mill, gen: true }); g -= s.amount;
  }
  if (g > 0) return null;
  let over = -g; for (const s of pay.filter(s => s.gen).sort((a, b) => a.amount - b.amount)) if (s.amount <= over) { over -= s.amount; pay.splice(pay.indexOf(s), 1); } // a later, bigger source made an earlier one unnecessary
  pay.forEach(s => { delete s.gen; });
  return { sources: pay, pool: usePool };
}

// Equip costs with the version 2 reducers: Puresteel Paladin (metalcraft: {0}), Helitrooper and Professor Hojo ({2} less).
export function equipCost(st, p, eq, target, pc) {
  if (!st.auto) return pc;
  const mine = st.bf.map(a => C(st, a)).filter(e => e && e.ctrl === p);
  if (mine.some(e => def(e).name === 'Puresteel Paladin') && mine.filter(e => isType(def(e), 'Artifact')).length >= 3) return { ...pc, generic: 0, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
  let red = 0; const t = C(st, target);
  if (t && def(t).name === 'Helitrooper') red += 2;
  if (t && t.ctrl === p && st.turn.active === p && st.firstTgtAct?.[p] !== st.turn.n) red += 2 * mine.filter(e => def(e).name === 'Professor Hojo').length;
  return { ...pc, generic: Math.max(0, (pc.generic || 0) - red) };
}
export function spellCost(st, p, c, opts = {}) {
  const d = def(c); let cost = opts.face != null && d.faces ? d.faces[opts.face].mana_cost : d.cost;
  if (opts.alt) { const m = (d.text || '').match(new RegExp(opts.alt.replace(/^./, s => s.toUpperCase()) + '\\s*[—-]?\\s*((?:\\{[^}]+\\})+)')); if (m) cost = m[1]; }
  const pc = parseCost(cost);
  let extra = 0;
  if (c.zone === 'command') extra += 2 * (st.players[p].tax[c.iid] || 0);
  // cost reducers
  const mine = st.bf.map(a => C(st, a)).filter(e => e.ctrl === p).map(e => def(e).name);
  const tl = d.type || '';
  if (mine.includes('Cid, Freeflier Pilot') && /Equipment|Vehicle/.test(tl)) extra -= 1;
  if (st.planes) { const pn = planeName(st); const cols = d.colors || []; if (pn === 'Feeding Grounds') extra -= (cols.includes('R') ? 1 : 0) + (cols.includes('G') ? 1 : 0); if (pn === 'Turri Island' && /Creature/.test(tl)) extra -= 2; }
  if (mine.includes('Lyse Hext') && !/Creature/.test(tl)) extra -= 1;
  if (mine.includes('Alisaie Leveilleur') && (st.spells[p]?.all || 0) === 1) extra -= 2;
  if (mine.includes('Emet-Selch of the Third Seat') && c.zone === 'graveyard') extra -= 2;
  if (d.name === 'Cyan, Vengeful Samurai') extra -= st.z[p].graveyard.filter(i => isType(def(C(st, i)), 'Creature')).length;
  if (d.name === 'Vanquish the Horde') extra -= st.bf.filter(a => isCreature(st, C(st, a))).length;
  if (d.name === 'Into the Story' && st.players.some((pl, i) => i !== p && st.z[i].graveyard.length >= 7)) extra -= 3;
  if (st.auto && c.zone === 'exile' && c.urianger && st.uriangerPlay && st.uriangerPlay[p] === st.turn.n) extra -= 2;
  if (st.auto && /Creature/.test(tl)) for (const a of st.bf) { const e = C(st, a); if (!e || e.ctrl !== p) continue; const en = def(e).name;
    if (en === "Herald's Horn" && e.chosenType && new RegExp('\\b' + e.chosenType + '\\b').test(tl)) extra -= 1;
    if (en === 'Shadow in the Warp' && ((st.spells[p]?.all || 0) - (st.spells[p]?.noncreature || 0)) === 0) extra -= 2; }
  if (st.auto) { const tl2 = opts.face != null && d.faces ? d.faces[opts.face].type_line || '' : tl;
    for (const a of st.bf) { const e = C(st, a); if (!e || e.ctrl !== p) continue; const en = def(e).name;
      if (en === 'Herald of Slaanesh' && /\bDemon\b/.test(tl2)) extra -= 2;
      if (en === 'Magnus the Red' && /Instant|Sorcery/.test(tl2)) extra -= st.bf.filter(b => { const x = C(st, b); return x && x.ctrl === p && x.token && isCreature(st, x); }).length; }
    if (d.name === 'Blasphemous Act') extra -= st.bf.filter(b => isCreature(st, C(st, b))).length;
    if (d.name === 'Blood for the Blood God!' && st.deaths && st.deaths.n === st.turn.n) extra -= st.deaths.k; }
  // reduce generic first
  let generic = pc.generic + extra; if (generic < 0) generic = 0;
  return { ...pc, generic, tax: c.zone === 'command' ? 2 * (st.players[p].tax[c.iid] || 0) : 0, text: cost };
}
