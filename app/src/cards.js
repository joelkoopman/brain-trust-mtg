// Card database access and oracle-text parsing helpers.
export let DB = { cards: {}, tokens: {}, decks: {} };
export function setDB(db) { DB = db; }

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export const COLORS = ['W', 'U', 'B', 'R', 'G'];

// Definition (static card data) for a card instance: real card, token, or copy.
export function def(c) {
  if (!c) return null;
  if (c.faceDown) return FACE_DOWN;
  if (c.copyOf) { const base = DB.cards[c.copyOf] || DB.tokens[c.copyOf] || FACE_DOWN; return c.copyExcept ? copyExcept(base, c.copyExcept) : base; }
  if (c.token) return DB.tokens[c.token] || CUSTOM[c.token] || FACE_DOWN;
  return DB.cards[c.name] || FACE_DOWN;
}
const COPY_CACHE = new Map();
function copyExcept(base, ex) {
  const key = base.name + '|' + ex.name + '|' + (ex.type || ''); if (COPY_CACHE.has(key)) return COPY_CACHE.get(key);
  const d = { ...base, name: ex.name || base.name, text: (base.text || '') + (ex.text ? '\n' + ex.text : ''), kw: [...new Set([...(base.kw || []), ...(ex.kw || [])])], copiedFrom: base.name };
  if (ex.type) d.type = ex.type;
  COPY_CACHE.set(key, d); return d;
}
const FACE_DOWN = { name: 'Face-down card', type: 'Creature', text: '', power: '2', toughness: '2', kw: [], colors: [] };
export const CUSTOM = {};

export function isType(d, t) { return !!d && (d.type || '').includes(t); }
export function isPermanentCard(d) {
  return ['Creature', 'Artifact', 'Enchantment', 'Land', 'Planeswalker', 'Battle'].some(t => isType(d, t));
}
export function shortName(n) { return (n || '').split(' // ')[0].split(',')[0]; }

export function parseCost(cost) {
  const r = { generic: 0, W: 0, U: 0, B: 0, R: 0, G: 0, C: 0, X: 0 };
  (cost || '').replace(/\{([^}]+)\}/g, (_, s) => {
    if (/^\d+$/.test(s)) r.generic += +s;
    else if (s === 'X') r.X++;
    else if (r[s] !== undefined) r[s]++;
    else if (s.includes('/')) { const [a] = s.split('/'); if (r[a] !== undefined) r[a]++; else r.generic += 2; }
    return '';
  });
  return r;
}
export function costTotal(c, x = 0) { return c.generic + c.W + c.U + c.B + c.R + c.G + c.C + c.X * x; }

// Oracle text lines with reminder text stripped.
const lineCache = new Map();
export function lines(d) {
  if (!d) return [];
  const key = d.name + '|' + (d.text || '').length;
  if (lineCache.has(key)) return lineCache.get(key);
  const ls = (d.text || '').split('\n').map(s => s.replace(/\([^)]*\)/g, '').trim()).filter(Boolean);
  lineCache.set(key, ls);
  return ls;
}

// Activated abilities: lines with "cost: effect" (excluding mana abilities handled separately).
export function activatedAbilities(d) {
  const out = [];
  for (const raw of lines(d)) {
    const l = raw.replace(/^[A-Z][\w' !—-]* — /, ''); // strip ability words / flavor names
    const m = l.match(/^((?:(?:\{[^}]+\})+|[A-Za-z][^:"]*?)(?:, [^:"]+)*): (.+)$/);
    if (!m) continue;
    if (/^(Equip|Crew|Ninjutsu|Unearth|Flashback|Blitz|Foretell|Overload|Kicker|Multikicker|Escalate|Mountaincycling|Plainscycling|Basic landcycling)/.test(l) && !/^Equip legendary/.test(l)) {
      out.push({ cost: m[1], effect: m[2], text: l, keyword: l.split(/[ —{]/)[0] });
      continue;
    }
    if (/^(As |When|Whenever|At |If |Each |Choose)/.test(m[1])) continue;
    out.push({ cost: m[1], effect: m[2], text: l, mana: /^Add /.test(m[2]) && !/Sacrifice another|Sacrifice a creature|Remove X/.test(m[1]) });
  }
  // keyword-only lines like "Equip {2}" / "Crew 2" / "Ninjutsu {1}{R}"
  for (const raw of (d.text || '').split('\n')) {
    const l = raw.replace(/\([^)]*\)/g, '').trim().replace(/^[A-Z][\w'’ !-]* — (?=Equip \{)/, ''); // "Krishna — Equip {3}"
    let m;
    if ((m = l.match(/^Equip( legendary creature)? (\{[^ ]+\})$/))) out.push({ cost: m[2], effect: m[1] ? 'Attach to target legendary creature you control.' : 'Attach to target creature you control.', text: l, keyword: 'Equip', sorcery: true });
    else if ((m = l.match(/^Crew (\d+)$/))) out.push({ cost: 'Tap creatures with total power ' + m[1], effect: 'This Vehicle becomes an artifact creature until end of turn.', text: l, keyword: 'Crew', crew: +m[1] });
    else if ((m = l.match(/^(Ninjutsu|Unearth|Flashback|Foretell|Cycling|[A-Z][a-z]*cycling|Basic landcycling|Adapt|Monstrosity) (\{[^ ]+\}|\d+)/))) {
      if (!out.some(a => a.text === l)) out.push({ cost: m[2], effect: m[1], text: l, keyword: m[1] });
    }
  }
  return out;
}

// Mana abilities: [{tap, sacrifice, payGeneric, pain, mill, colors:[...], amount, anyColor, identity}]
export function manaAbilities(d, c) {
  const out = [];
  const src = (d.text || '').split('\n').map(s => s.replace(/^\(|\)$/g, '').trim()).filter(s => !/^[^:]*["(]/.test(s)); // not reminder text, and not abilities it gives to something else
  for (const l of src) {
    const m = l.match(/^(.*?): Add (.+?)\.(.*)$/);
    if (!m) continue;
    const cost = m[1], what = m[2], rest = m[3] || '';
    if (/Tap an untapped|Sacrifice another|Sacrifice a creature|Remove X/.test(cost)) continue;
    const ab = { tap: /\{T\}/.test(cost), sacrifice: /Sacrifice/.test(cost), pain: /deals 1 damage to you/.test(rest), mill: /Mill a card/.test(cost), payGeneric: 0, colors: [], amount: 1, text: l };
    const pg = cost.match(/\{(\d)\}/); if (pg) ab.payGeneric = +pg[1]; const pl = cost.match(/Pay (\d) life/); if (pl) ab.pain = true;
    const hy = cost.match(/\{([WUBRG])\/([WUBRG])\}/); if (hy) { const [x, y] = [hy[1], hy[2]]; out.push({ ...ab, payGeneric: 1, payHybrid: [x, y], pair: [x, y], outs: [[x, x], [x, y], [y, y]], colors: [x, y], amount: 2 }); continue; } // {G/U}, {T}: Add {G}{G}, {G}{U}, or {U}{U}
    if (/one mana of any color in your commander/.test(what)) { ab.identity = true; }
    else if (/one mana of any color|any type that a land you control could produce/.test(what)) { ab.colors = COLORS.slice(); if (/add three mana of that type instead/.test(rest) && c?.counters?.['+1/+1'] > 0) ab.amount = 3; }
    else if (/three mana of any one color/.test(what)) { ab.colors = COLORS.slice(); ab.amount = 3; }
    else if (/for each/.test(what)) {
      const sym = (what.match(/\{([WUBRGC])\}/) || [])[1] || 'C';
      ab.colors = [sym];
      ab.amount = /charge counter/.test(what) ? (c?.counters?.charge || 0) : /\+1\/\+1 counter/.test(what) ? (c?.counters?.['+1/+1'] || 0) : 1;
    } else {
      const syms = [...what.matchAll(/\{([WUBRGC])\}/g)].map(x => x[1]);
      if (/ or /.test(what)) ab.colors = [...new Set(syms)];
      else { ab.colors = [syms[0]]; ab.amount = syms.length; if (new Set(syms).size > 1) ab.pair = syms; } // pair: one of each, like {G}{W}
    }
    out.push(ab);
  }
  if (!out.length && isType(d, 'Land') && d.produced?.length && !/Add/.test(d.text || '')) {
    out.push({ tap: true, colors: d.produced.slice(), amount: 1, text: '' });
  }
  return out;
}

const unblockCache = new Map();
// "This creature can't be blocked." on its own line (also after an ability word, e.g. "Wraith Form — …")
export function printedUnblockable(d) {
  if (unblockCache.has(d.name)) return unblockCache.get(d.name);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = [d.name, shortName(d.name)].filter(Boolean).map(esc).join('|');
  const re = new RegExp(`^(?:This creature|${names}) can't be blocked\\.$`);
  const v = lines(d).some(l => re.test(l.replace(/^[A-Z][^—.]{0,40} — /, '').trim()));
  unblockCache.set(d.name, v); return v;
}
export function keywords(d) {
  const k = new Set((d.kw || []).map(s => s.toLowerCase()));
  for (const l of lines(d)) {
    if (/^[A-Z][a-z]+(?: [a-z]+)?(?:, [a-z]+(?: [a-z]+)?)*$/.test(l)) l.split(', ').forEach(x => k.add(x.toLowerCase()));
  }
  if (printedUnblockable(d)) k.add('unblockable');
  return k;
}

// Keywords granted by an attached equipment/aura: "Equipped creature ... has flying and haste"
export function grantsFromAttachment(d) {
  const r = { p: 0, t: 0, kw: [], base: null };
  for (const l of lines(d)) {
    let m = l.match(/^(?:Equipped|Enchanted) creature gets ([+-]\d+)\/([+-]\d+)/);
    if (m && !/for each/.test(l)) { r.p += +m[1]; r.t += +m[2]; }
    m = l.match(/^(?:Equipped|Enchanted) creature has base power and toughness (\d+)\/(\d+)/) || l.match(/base power and toughness (\d+)\/(\d+)/);
    if (m && /^(Equipped|Enchanted)/.test(l)) r.base = [+m[1], +m[2]];
    m = l.match(/^(?:Equipped|Enchanted) creature (?:gets [^,]+, )?(?:and )?has ([a-z ,]+?)(?:\.|$| and ")/);
    if (m) m[1].split(/, | and /).forEach(x => { x = x.replace(/^and /, '').trim(); if (/^(flying|trample|lifelink|vigilance|haste|hexproof|indestructible|deathtouch|first strike|double strike|menace|reach)$/.test(x)) r.kw.push(x); });
    m = l.match(/^(?:Equipped|Enchanted) creature gets [^.]*? and has ([a-z ,]+?)(?:\.|$)/);
    if (m) m[1].split(/, | and /).forEach(x => { x = x.trim(); if (/^(flying|trample|lifelink|vigilance|haste|hexproof|indestructible|deathtouch|first strike|double strike|menace|reach)$/.test(x)) r.kw.push(x); });
    if (/loses flying/.test(l) && /^Equipped/.test(l)) r.loseFlying = true;
  }
  return r;
}

export function entersTapped(d, ctx) {
  const t = (d.text || '');
  if (/(This land|This artifact|It|this creature) enters tapped\.?$/m.test(t) && !/unless|If you don't/.test(t)) return true;
  let m = t.match(/enters tapped unless you control (?:a|an) ([A-Z][a-z]+) or (?:a|an) ([A-Z][a-z]+)/);
  if (m) return !ctx.controlsType(m[1]) && !ctx.controlsType(m[2]);
  if (/enters tapped unless you control two or more basic lands/.test(t)) return ctx.basicCount() < 2;
  if (/enters tapped unless you control two or more other lands/.test(t)) return ctx.landCount() < 2;
  if (/enters tapped unless you control two or fewer other lands/.test(t)) return ctx.landCount() > 2;
  if (/enters tapped unless a player has 13 or less life/.test(t)) return !ctx.anyLife13();
  if (/enters tapped unless you have two or more opponents/.test(t)) return ctx.opponents() < 2;
  m = t.match(/you may reveal an? ([A-Z][a-z]+) or ([A-Z][a-z]+) card from your hand. If you don't, (?:this land|it) enters tapped/);
  if (m) return !ctx.handHasType(m[1], m[2]);
  if (/enters tapped/.test(t) && isType(d, 'Land')) return true;
  return false;
}

export function entersWithCounters(d, x) {
  const out = {};
  for (const l of lines(d)) {
    let m = l.match(/(?:This creature|This artifact|[A-Z][\w' ]+) enters with (a|an|one|two|three|four|five|X) ([+\-\w\/]+) counters? on it/);
    if (m && !/Each other|another|additional|for each (?:time (?:it was kicked|you.ve cast)|creature that died)/.test(l)) {
      const n = m[1] === 'X' ? x : NUM[m[1]] || 1;
      out[m[2]] = (out[m[2]] || 0) + n;
    }
  }
  if ((d.kw || []).includes('Ravenous')) out['+1/+1'] = (out['+1/+1'] || 0) + x;
  if (/^Saga|Saga/.test(d.type || '')) out.lore = (out.lore || 0) + 1;
  return out;
}

// ---------- trigger detection (reminders) ----------
// Each card's lines are classified into event triggers. Returns [{ev, text, scope}]
const trigCache = new Map();
export function triggers(d) {
  if (!d) return [];
  if (trigCache.has(d.name + d.text?.length)) return trigCache.get(d.name + d.text?.length);
  const out = [];
  const nm = d.name.split(' // ')[0];
  const sn = shortName(d.name);
  const self = `(?:${esc(nm)}|${esc(sn)}|this creature|this artifact|this enchantment|this Vehicle|this land|it)`;
  const first = nm.split(' ')[0];
  const self2 = `(?:${esc(nm)}|${esc(sn)}|${esc(first)}|this creature|this artifact|this enchantment|this Aura|this Equipment|this Vehicle|this land|it)`;
  const add = (ev, text, extra = {}) => out.push({ ev, text, ...extra });
  // v2: abilities version 1 didn't spot. They only fire when card automation is on, so older games replay unchanged.
  const add2 = (ev, text, extra = {}) => { if (!out.some(o => o.ev === ev && o.text === text)) out.push({ ev, text, v2: true, ...extra }); };
  for (const raw of lines(d)) {
    const l = raw.replace(/^[A-Z][\w' !—-]*? — /, '');
    if (/^Equipped creature .*"Whenever this creature attacks/.test(l)) { add2('equippedAttack', raw); continue; }
    if (/^Whenever equipped creature dies/.test(l)) { add2('equippedDies', raw); continue; }
    if (/^Whenever a legendary creature you control enters/.test(l)) { add2('legendaryEnters', raw); continue; }
    if (/^Partner with /.test(l)) { add2('partnerWith', (raw.match(/\((When this creature enters[^)]*)\)/) || [])[1] || raw); continue; }
    if (/^Whenever this Vehicle becomes crewed/.test(l)) { add2('crewed', raw); continue; }
    if (/^Whenever one or more tokens you control enter/.test(l)) { add2('tokensEnter', raw); continue; }
    if (/^Whenever a creature an opponent controls dies/.test(l)) { add2('oppCreatureDies', raw); continue; }
    if (/^When this creature is put into your graveyard from the battlefield/.test(l)) { add2('toGraveyardSelf', raw); continue; }
    if (/^Whenever a land you control enters from anywhere other than your hand or you cast a spell from anywhere other than your hand/.test(l)) { add2('castNotFromHand', raw); add2('landNotFromHand', raw); continue; }
    if (/^Whenever you cast a spell from anywhere other than your hand, (?:this creature|it) deals/.test(l)) { add2('castNotFromHand', raw); continue; }
    if (/^Whenever another Demon you control enters/.test(l)) { add2('creatureEnters', raw, { other: true }); continue; }
    if (/^When enchanted creature dies/.test(l)) { add2('equippedDies', raw); continue; }
    if (/^At the beginning of each opponent's upkeep/.test(l)) { add2('upkeep', raw, { whose: 'opp' }); continue; }
    if (/is put into a graveyard from the battlefield or is put into exile from the battlefield/.test(l) && /^Whenever (?:this creature or another nontoken artifact you control|an artifact)/.test(l)) { add2('artifactLeaves', raw); continue; }
    if (/^Whenever (?:another nontoken artifact creature or Vehicle you control|an artifact you control) enters/.test(l)) { add2('artifactEnters', raw); continue; }
    if (/^Whenever you cast an artifact spell/.test(l)) { add2('castArtifact', raw); continue; }
    if (/^When this creature deals combat damage to a player/.test(l)) { add2('combatDamagePlayer', raw); continue; }
    if (/^Whenever an opponent activates an ability of an artifact they control/.test(l)) { add2('oppArtifactAbility', raw); continue; }
    if (/^Whenever one or more creatures you control become the target of an activated ability/.test(l)) { add2('targetedByActivated', raw); continue; }
    if (/^Whenever a creature you control with a counter on it dies/.test(l)) { add2('yourCreatureDies', raw); continue; }
    if (/^Whenever another creature dies/.test(l)) { add2('anyCreatureDies', raw, { other: true }); continue; }
    if (/^Whenever a creature with an infection counter on it dies/.test(l)) { add2('infectedDies', raw); continue; }
    if (/^Whenever a red source you control deals damage/.test(l)) { add2('redSourceDamage', raw); continue; }
    if (/^Whenever another source you control deals exactly 1 damage/.test(l)) { add2('oneDamage', raw); continue; }
    if (/^Whenever you cast a creature spell with mana value 5 or greater/.test(l)) { add2('castBigCreature', raw); continue; }
    if (/^Whenever an opponent casts their first noncreature spell each turn/.test(l)) { add2('oppFirstNoncreature', raw); continue; }
    if (/^Whenever this creature or another \w+ you control deals combat damage to a player/.test(l)) { add2('yourCombatDamage', raw); continue; }
    if (/^As this (?:artifact|creature|enchantment) enters, choose a (?:creature type|color)/.test(l)) { add2('etb', raw); continue; }
    if (/^You may have this (?:artifact|creature) enter(?: tapped)? as a copy of/.test(l)) { add2('etb', raw); continue; }
    if (!/^(When|Whenever|At the beginning)/.test(l)) continue;
    let m;
    if (new RegExp(`^When(?:ever)? ${self} enters(?: or (?:attacks|dies))?`).test(l)) add('etb', raw);
    if (new RegExp(`^Whenever ${self} (?:enters or )?attacks`).test(l)) add('attack', raw);
    if (/^Whenever (?:this creature|[A-Z][\w' ,]+) enters or attacks/.test(l)) add('attack', raw);
    if (/^Whenever equipped creature attacks/.test(l) || /"Whenever this creature attacks/.test(raw)) add('equippedAttack', raw);
    if (/^Whenever you attack/.test(l)) add('youAttack', raw);
    if (/^Whenever you attack with one or more legendary creatures/.test(l)) add('youAttackLegend', raw);
    if (/^Whenever an opponent attacks you/.test(l) || /^Whenever one or more creatures an opponent controls attack you/.test(l)) add('attackedYou', raw);
    if (new RegExp(`^When(?:ever)? ${self} (?:enters or )?dies`).test(l)) add('dies', raw);
    if (new RegExp(`^Whenever ${self} deals combat damage to (?:a player|an opponent)`).test(l)) add('combatDamagePlayer', raw);
    if (/^Whenever equipped creature deals combat damage/.test(l)) add('equippedCombatDamage', raw);
    if (/^Whenever (?:a|one or more) creatures? you control(?: with [^,]+?)? deals? combat damage to a player/.test(l) || /^Whenever one or more creatures you control (?:with [^,]+? )?deal combat damage to a player/.test(l) || /^Whenever a Vehicle you control deals combat damage/.test(l)) add('yourCombatDamage', raw);
    if (/^Whenever you cast a noncreature spell/.test(l)) add('castNoncreature', raw);
    else if (/^Whenever you cast an instant or sorcery spell/.test(l) || /^Magecraft/.test(raw)) add('castInstantSorcery', raw);
    else if (/^Whenever you cast a historic spell/.test(l)) add('castHistoric', raw);
    else if (/^Whenever you cast a white spell/.test(l)) add('castWhite', raw);
    else if (/^Whenever you cast a black spell/.test(l)) add('castBlack', raw);
    else if (/^Whenever you cast your second spell each turn/.test(l)) add('castSecond', raw);
    else if (/^Whenever you cast a spell/.test(l)) add('castAny', raw);
    if (/^Whenever an opponent casts a spell/.test(l)) add('oppCast', raw);
    if (/^Whenever a player casts a spell/.test(l)) add('anyCast', raw);
    if (/^At the beginning of your upkeep/.test(l)) add('upkeep', raw, { whose: 'you' });
    else if (/^At the beginning of each upkeep/.test(l)) add('upkeep', raw, { whose: 'each' });
    if (/^At the beginning of combat on your turn/.test(l)) add('beginCombat', raw);
    if (/^At the beginning of your end step/.test(l)) add('endStep', raw, { whose: 'you' });
    else if (/^At the beginning of each opponent's end step/.test(l)) add('endStep', raw, { whose: 'opp' });
    else if (/^At the beginning of (?:each|the) end step|^At the beginning of the next end step/.test(l)) add('endStep', raw, { whose: 'each' });
    if (/^At the beginning of your second main phase/.test(l)) add('main2', raw);
    if (/^At the beginning of your draw step/.test(l)) add('drawStep', raw);
    if (/^(?:Landfall — )?Whenever a land you control enters/.test(l) || /^Landfall/.test(raw)) add('landfall', raw);
    if (/^Whenever (?:a|another) (?:nontoken )?creature you control enters/.test(l) || /^Whenever one or more (?:other )?creatures you control enter/.test(l) || /^Whenever another creature you control enters/.test(l)) add('creatureEnters', raw, { other: /another|other/.test(l) });
    if (/^Whenever a creature an opponent controls enters/.test(l)) add('oppCreatureEnters', raw);
    if (/^Whenever an Equipment you control enters/.test(l) || /^Avalanche!/.test(raw)) add('equipmentEnters', raw);
    if (/^Whenever (?:another )?creature you control dies/.test(l) || /^Whenever a creature you control (?:without flying )?dies/.test(l)) add('yourCreatureDies', raw, { other: /another/.test(l) });
    if (/^Whenever one or more other creatures die/.test(l) || /^Whenever a creature dies/.test(l)) add('anyCreatureDies', raw);
    if (/^Whenever you draw a card/.test(l)) add('youDraw', raw);
    if (/^Whenever an opponent draws a card/.test(l)) add('oppDraw', raw);
    if (/^Whenever you put one or more counters on a creature|^Whenever a \+1\/\+1 counter is put on this creature/.test(l)) add('counters', raw);
    if (/^Whenever you win a coin flip/.test(l)) add('coinWin', raw);
    if (/^Whenever .*?becomes the target/.test(l)) add('targeted', raw);
    if (/^Whenever .*? leave your graveyard/.test(l)) add('leaveGraveyard', raw);
    if (/^Whenever you sacrifice a Clue/.test(l)) add('sacClue', raw);
    if (/^Whenever you gain life/.test(l)) add('gainLife', raw);
    if (/^Whenever one or more opponents lose life/.test(l)) add('oppLoseLife', raw);
    if (!out.some(o => o.text === raw && o.ev === 'etb') && new RegExp(`^When(?:ever)? ${self2} enters`).test(l)) add2('etb', raw);
    if (/ and whenever you cast a noncreature spell/.test(l) && !out.some(o => o.text === raw && o.ev === 'castNoncreature')) add2('castNoncreature', raw);
    if (/^Whenever a land an opponent controls enters/.test(l)) add2('oppLandEnters', raw);
    if (/^Whenever your commander enters or attacks/.test(l)) add2('cmdEntersOrAttacks', raw);
    if (new RegExp(`^When(?:ever)? ${self2} is put into a graveyard from the battlefield`).test(l)) add2('toGraveyardSelf', raw);
    if (/^Whenever you play a land from exile or cast a spell from exile/.test(l)) add2('fromExile', raw);
    if (/^Whenever one or more creatures an opponent controls attack you and aren't blocked/.test(l)) add2('unblockedVsYou', raw);
    if (/^Whenever you attack with one or more Birds/.test(l)) add2('attackBirds', raw);
    if (/^Whenever this creature or another creature enters from your graveyard/.test(l)) add2('fromGyEnters', raw);
    if (/^Whenever a permanent you control leaves the battlefield|^Whenever another permanent you control is put into a graveyard/.test(l)) add('yourPermLeaves', raw);
  }
  trigCache.set(d.name + d.text?.length, out);
  return out;
}
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// Saga chapters: {1:'text', 2:'text'...}, final chapter number
export function sagaChapters(d) {
  if (!/Saga/.test(d.type || '')) return null;
  const ch = {}; let max = 0;
  const R = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6 };
  for (const l of (d.text || '').split('\n')) {
    const m = l.match(/^((?:I|II|III|IV|V|VI)(?:, (?:I|II|III|IV|V|VI))*) — (.+)$/);
    if (m) for (const r of m[1].split(', ')) { ch[R[r]] = m[2]; max = Math.max(max, R[r]); }
  }
  const sm = (d.text || '').match(/Sacrifice after (VI|IV|V|III|II|I)\b/);
  return { ch, max: sm ? R[sm[1]] : max };
}

export function legalCommanders(deck) {
  const need = deck.colors.split('');
  return deck.legendOptions.filter(n => {
    const d = DB.cards[n];
    return d && need.every(c => (d.ci || []).includes(c));
  });
}
