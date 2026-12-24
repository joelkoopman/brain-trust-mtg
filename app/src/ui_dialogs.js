// Dialogs and action flows: casting, abilities, library tools, zones, tokens, counters, modifiers.
import { useState, useMemo } from 'preact/hooks';
import { html, Modal, closeDialog, openDialog, pick, CardImg, manaText, richText, NumberPrompt, Confirm, TextPrompt, blip, hover, unhover } from './ui_parts.js';
import { ui, useStore } from './store.js';
import { def, DB, isType, shortName, parseCost, activatedAbilities, manaAbilities, COLORS } from './cards.js';
import * as E from './engine.js';
import { payAbility } from './able.js';
import * as A from './auto.js';
import { ReportDialog } from './ui_report.js';

let G = null; export const setG = g => { G = g; };
export const getG = () => G;
const send = a => G.send(a);
const st = () => G.state;
const me = () => G.mySeat();

// ================= casting =================
export function castOptions(c) {
  const d = def(c); const t = d.text || ''; const opts = [];
  const z = c.zone;
  if (z === 'hand' || z === 'command' || z === 'exile' || z === 'graveyard') opts.push({ key: 'normal', label: z === 'graveyard' ? 'Cast from graveyard' : z === 'exile' ? 'Cast from exile' : 'Cast', face: d.layout === 'adventure' ? 0 : undefined });
  if (d.layout === 'adventure' && d.faces) opts.push({ key: 'adventure', label: `Cast ${d.faces[1].name} (adventure)`, face: 1 });
  if (/Flashback/.test(t) && z === 'graveyard') opts.unshift({ key: 'flashback', label: 'Flashback', alt: 'flashback' });
  else if (z === 'graveyard' && st().auto && st().pastInFlames?.[c.owner] === st().turn.n && /Instant|Sorcery/.test(d.type || '')) opts.unshift({ key: 'flashback', label: 'Flashback (Past in Flames)', alt: 'flashback' });
  else if (z === 'graveyard' && E.planeName(st()) === 'Otaria' && /Instant|Sorcery/.test(d.type || '')) opts.unshift({ key: 'flashback', label: 'Flashback (Otaria)', alt: 'flashback' });
  if (/Blitz/.test(t) && (z === 'hand' || (z === 'graveyard' && /cast this card from your graveyard using its blitz/.test(t)))) opts.push({ key: 'blitz', label: 'Blitz (haste, sacrifice at end step, draw when it dies)', alt: 'blitz' });
  if (/Foretell/.test(t) && z === 'exile' && c.exiledFaceDown) opts.unshift({ key: 'foretell', label: 'Cast foretold card', alt: 'foretell' });
  if (/Overload/.test(t)) opts.push({ key: 'overload', label: 'Overload', alt: 'overload' });
  if (/^Miracle \{/m.test(t) && z === 'hand' && (!st().auto || c.miracleDraw === st().turn.n)) opts.unshift({ key: 'miracle', label: 'Miracle (first card you drew this turn: reveal it and cast it for its miracle cost)', alt: 'miracle' });
  if (/Kicker/.test(t) && !/Multikicker/.test(t)) opts.push({ key: 'kicked', label: 'Cast kicked', kicker: (t.match(/Kicker (\{[^ ]+\})/) || [])[1] });
  return opts;
}

export function startCast(c, preferred) {
  const opts = castOptions(c);
  openDialog('cast', { iid: c.iid, opts, sel: preferred || opts[0]?.key });
}

export function CastDialog({ iid, opts, sel: sel0 }) {
  const s = st(); const p = me(); const c = s.cards[iid];
  const [sel, setSel] = useState(sel0 || 'normal');
  const [x, setX] = useState(0);
  const [kicks, setKicks] = useState(0);
  const [targets, setTargets] = useState([]);
  const [helpers, setHelpers] = useState([]);
  if (!c) return null;
  const d = def(c); const o = opts.find(o => o.key === sel) || opts[0] || { key: 'normal' };
  const cost = E.spellCost(s, p, c, { face: o.face, alt: o.alt });
  if (o.kicker) { const k = parseCost(o.kicker); for (const kk of ['W', 'U', 'B', 'R', 'G', 'C']) cost[kk] += k[kk]; cost.generic += k.generic; }
  const multikick = /Multikicker \{(\d)\}/.exec(d.text || '');
  const squadM = c.zone === 'hand' || c.zone === 'command' ? /^Squad \{(\d)\}/m.exec(d.text || '') : null;
  const extra = (multikick ? kicks * +multikick[1] : 0) + (squadM ? kicks * +squadM[1] : 0);
  // convoke, improvise and delve: chosen permanents or graveyard cards pay part of the cost
  const helpKind = /\bConvoke\b/.test(d.text || '') ? 'convoke' : /\bDelve\b/.test(d.text || '') ? 'delve' : (/\bImprovise\b/.test(d.text || '') || (!isType(d, 'Artifact') && s.bf.some(i => s.cards[i].ctrl === p && def(s.cards[i]).name === 'Inspiring Statuary'))) ? 'improvise' : null;
  const helperOpts = helpKind === 'convoke' ? s.bf.filter(i => s.cards[i].ctrl === p && E.isCreature(s, s.cards[i]) && !s.cards[i].tapped) : helpKind === 'improvise' ? s.bf.filter(i => s.cards[i].ctrl === p && isType(def(s.cards[i]), 'Artifact') && !s.cards[i].tapped) : helpKind === 'delve' ? s.z[p].graveyard.filter(i => i !== iid) : [];
  const used = helpers.filter(h => helperOpts.includes(h));
  for (const h of used) { if (cost.generic > 0) cost.generic--; else if (helpKind === 'convoke') { const col = (def(s.cards[h]).colors || []).find(k => cost[k] > 0); if (col) cost[col]--; } }
  const sPay = used.length && helpKind !== 'delve' ? { ...s, cards: Object.fromEntries(Object.entries(s.cards).map(([k, v]) => [k, used.includes(k) ? { ...v, tapped: true } : v])) } : s;
  const pay = E.autoPay(sPay, p, cost, x, extra);
  const face = o.face != null && d.faces ? d.faces[o.face] : null;
  const tl = face ? face.type_line : d.type;
  const instantish = /Instant/.test(tl || '') || /^Flash$/m.test(d.text || '') || (d.kw || []).includes('Flash') || o.alt === 'miracle' || (E.planeName(s) === 'Akoum' && /Enchantment/.test(tl || ''));
  const sorceryOk = s.turn.active === p && ['main1', 'main2'].includes(s.turn.step) && !s.stack.length;
  const warn = !instantish && !sorceryOk;
  const tprob = A.targetProblem(s, p, c, { face: o.face, alt: o.alt });
  const total = cost.generic + cost.W + cost.U + cost.B + cost.R + cost.G + cost.C + cost.X * x + extra;
  const doCast = (withPay) => {
    closeDialog();
    const help = used.length ? (helpKind === 'delve' ? { t: 'move', iids: used, to: 'exile', verb: 'exiles (delve)' } : { t: 'tap', iids: used, v: true }) : null;
    const a = { t: 'cast', iid, x: cost.X ? x : undefined, face: o.face, alt: o.alt, pay: withPay ? pay : undefined, extraCounters: multikick && kicks ? { charge: kicks } : undefined, kicked: o.key === 'kicked' ? true : undefined, squad: squadM && kicks ? kicks : undefined };
    if (targets.length) a.target = targets[0].kind === 'card' ? targets[0].id : undefined, a.targets = targets;
    send(help ? { t: 'batch', acts: [help, a] } : a); blip('card');
  };
  const chooseTargets = async () => {
    ui.set(u => ({ dialog: { ...u.dialog, hidden: true } }));
    const r = await pick({ prompt: `Targets for ${shortName(d.name)} (click cards or players)`, max: 6, players: true });
    ui.set(u => ({ dialog: u.dialog ? { ...u.dialog, hidden: false } : null }));
    if (r) setTargets(r);
  };
  const tgtName = t => t.kind === 'player' ? s.players[t.id].name : shortName(def(s.cards[t.id]).name);
  return html`<${Modal} title=${'Cast ' + (face ? face.name : d.name)} onClose=${closeDialog} cls="cast">
    <div class="cast-grid">
      <div class="cast-card"><${CardImg} c=${c} d=${d} /></div>
      <div>
        ${opts.length > 1 ? html`<div class="seg">${opts.map(op => html`<button class=${op.key === sel ? 'on' : ''} onClick=${() => setSel(op.key)}>${op.label}</button>`)}</div>` : ''}
        <div class="costline">Cost ${manaText(cost.text)}${o.kicker ? html` + kicker ${manaText(o.kicker)}` : ''}${cost.tax ? html` <span class="tag">+${cost.tax} commander tax</span>` : ''}${total !== parseCost(cost.text).generic + ['W', 'U', 'B', 'R', 'G', 'C'].reduce((a, k) => a + parseCost(cost.text)[k], 0) && !cost.X ? html` <span class="tag">total ${total}</span>` : ''}</div>
        ${cost.X ? html`<label class="row">X = <div class="stepper"><button onClick=${() => setX(Math.max(0, x - 1))}>−</button><input type="number" value=${x} onInput=${e => setX(Math.max(0, +e.target.value))} /><button onClick=${() => setX(x + 1)}>+</button></div></label>` : ''}
        ${squadM ? html`<label class="row">Squad copies (+{${squadM[1]}} each) <div class="stepper"><button onClick=${() => setKicks(Math.max(0, kicks - 1))}>−</button><input type="number" value=${kicks} onInput=${e => setKicks(Math.max(0, +e.target.value))} /><button onClick=${() => setKicks(kicks + 1)}>+</button></div></label>` : ''}
        ${multikick ? html`<label class="row">Times kicked <div class="stepper"><button onClick=${() => setKicks(Math.max(0, kicks - 1))}>−</button><input type="number" value=${kicks} onInput=${e => setKicks(Math.max(0, +e.target.value))} /><button onClick=${() => setKicks(kicks + 1)}>+</button></div></label>` : ''}
        ${warn ? html`<div class="warn">Normally sorcery speed: your main phase, with an empty stack.</div>` : ''}
        ${tprob ? html`<div class="warn">${tprob} Normally you can't cast it.</div>` : ''}
        ${helpKind ? html`<div class="helpers"><div class="note">${helpKind === 'delve' ? 'Delve: click graveyard cards to exile. Each pays {1}.' : helpKind === 'convoke' ? 'Convoke: click creatures to tap. Each pays {1} or one mana of its color.' : 'Improvise: click artifacts to tap. Each pays {1}.'}</div><div class="helper-list">${helperOpts.map(h => html`<button class=${'chip' + (used.includes(h) ? ' on' : '')} onMouseEnter=${e => hover(e, { iid: h, c: s.cards[h], d: def(s.cards[h]) })} onMouseLeave=${() => unhover()} onClick=${() => setHelpers(used.includes(h) ? used.filter(x => x !== h) : [...used, h])}>${shortName(def(s.cards[h]).name)}</button>`)}</div></div>` : ''}
        ${!helpKind && /Escalate|additional cost|As an additional cost/.test(d.text || '') && !(s.auto && A.cardIsScripted(d.name)) ? html`<div class="note">This card has extra or alternative costs (escalate, discard…). Handle those by hand, then cast without auto-pay if needed.</div>` : ''}
        <div class="paybox">${pay ? html`<div class="pay-ok">Will tap: ${pay.sources.map(sx => html`<span class="chip">${shortName(def(s.cards[sx.iid]).name)}<small>${sx.filter ? sx.filter.join('') : sx.color}${sx.sacrifice ? ' · sac' : ''}${sx.pain ? ' · 1 dmg' : ''}</small></span>`)}${Object.values(pay.pool || {}).some(v => v) ? html`<span class="chip">mana pool</span>` : ''}${!pay.sources.length && !Object.values(pay.pool || {}).some(v => v) ? 'nothing (free)' : ''}</div>` : html`<div class="warn">Not enough untapped mana sources for this cost.</div>`}</div>
        ${s.auto && A.castIsScripted(d.name, d) ? html`<div class="note auto-note">Automatic: after you cast it, the site asks for any modes and targets, then does what the card says.</div>` : html`<div class="targets">${targets.length ? html`Targets: ${targets.map(t => html`<span class="chip">${tgtName(t)}</span>`)}` : ''}<button class="btn small" onClick=${chooseTargets}>${targets.length ? 'Change targets' : 'Choose targets (optional)'}</button></div>`}
        <div class="oracle">${richText(face ? face.oracle_text : d.text)}</div>
      </div>
    </div>
    <div class="actions">
      <button class="btn" onClick=${closeDialog}>Cancel</button>
      <button class="btn" onClick=${() => doCast(false)} title="Put it on the stack without tapping anything; tap your sources yourself.">Cast, I'll pay by hand</button>
      <button class=${'btn' + (tprob ? '' : ' primary')} disabled=${!pay} onClick=${() => doCast(true)}>${tprob ? 'Pay & cast anyway' : 'Pay & cast'}</button>
    </div>
  </${Modal}>`;
}

export function playLand(c) {
  const s = st(); const p = me();
  const go = () => { send({ t: 'playLand', iid: c.iid }); blip('card'); };
  if (s.players[p].landDrops >= E.landLimit(s, p)) openDialog('confirm', { title: 'Extra land?', text: `You've already played ${s.players[p].landDrops} land this turn. Play another?`, ok: 'Play it', onOk: go });
  else if (s.turn.active !== p) openDialog('confirm', { title: 'Not your turn', text: 'Lands are normally played on your own turn. Play it anyway?', ok: 'Play it', onOk: go });
  else go();
}

// ================= activated abilities =================
export async function activate(c, ab, opts = {}) {
  const s = st(); const p = me(); const d = def(c);
  if (ab.mana) return tapForMana(c);
  if (!opts.force && !ab.keyword) { const tprob = A.targetProblem(s, p, c, { actText: ab.text, via: ab.via }); if (tprob) return openDialog('confirm', { title: 'Activate ' + shortName(d.name), text: tprob, ok: 'Activate anyway', onOk: () => activate(c, ab, { force: true }) }); }
  const costStr = ab.cost || '';
  const manaPart = (costStr.match(/\{[^T}][^}]*\}/g) || []).filter(x => x !== '{T}' && x !== '{Q}').join('');
  const pc = parseCost(manaPart);
  const selfNames = [d.name, shortName(d.name), ...(ab.via ? [ab.via, shortName(ab.via)] : [])].map(escRe).join('|');
  const sacSelf = /Sacrifice (this|it|~|[A-Z])/.test(costStr) && (new RegExp('Sacrifice (this|' + selfNames + ')').test(costStr));
  const exileSelf = /Exile (this|it)/.test(costStr);
  const removeCtr = (costStr.match(/Remove (?:a|an|one) ([+\-\w\/]+) counter from (?:this|it|[A-Z])/) || [])[1];
  const life = +((costStr.match(/Pay (\d+) life/) || [])[1] || 0);
  let extraNote = !(s.auto && A.actIsScripted(ab.via || d.name, ab.text)) && /Discard|Exile .* from your graveyard|Tap an untapped|Return an unblocked|Mill a card|Sacrifice a/.test(costStr) ? 'Handle the non-mana part of the cost by hand.' : '';
  const base = { t: 'activate', iid: c.iid, text: ab.text, tap: /\{T\}/.test(costStr), sacrifice: sacSelf, removeCounter: removeCtr, ...(ab.via ? { via: ab.via } : {}) };
  if (ab.keyword === 'Equip') {
    const legendOnly = /^Equip legendary/.test(ab.text || '');
    const r = await pick({ prompt: `Equip ${shortName(d.name)} to which ${legendOnly ? 'legendary ' : ''}creature?`, filter: (k, id) => k === 'card' && s.cards[id]?.zone === 'battlefield' && E.isCreature(s, s.cards[id]) && s.cards[id].ctrl === p && !(s.auto && E.cantTarget(s, s.cards[id], p)) && (!legendOnly || /Legendary/.test(def(s.cards[id]).type || '')) });
    if (!r?.length) return;
    const pay = E.autoPay(s, p, E.equipCost(s, p, c, r[0].id, pc), 0);
    return send({ ...base, tap: false, equip: true, target: r[0].id, pay: pay || undefined });
  }
  if (ab.keyword === 'Crew') {
    const r = await pick({ prompt: `Crew ${ab.crew}: choose untapped creatures to tap`, max: 6, filter: (k, id) => k === 'card' && s.cards[id]?.ctrl === p && E.isCreature(s, s.cards[id]) && !s.cards[id].tapped && id !== c.iid });
    if (!r?.length) return;
    return send({ ...base, tap: false, crewWith: r.map(x => x.id) });
  }
  if (['Ninjutsu', 'Unearth', 'Flashback', 'Foretell'].includes(ab.keyword) || /cycling$/i.test(ab.keyword || '')) return keywordAbility(c, ab.keyword, ab.cost);
  const pay = payAbility(s, p, c, ab);
  const go = (withPay) => { const act = { ...base, pay: withPay && pay ? { ...pay, life } : (life ? { life } : undefined) }; send(exileSelf ? { t: 'batch', acts: [act, { t: 'move', iids: [c.iid], to: 'exile', verb: 'exiles' }] } : act); };
  if (!pay || pc.X || extraNote) {
    openDialog('confirm', { title: 'Activate ' + shortName(d.name), text: html`<div><div class="oracle">${richText(ab.text)}</div>${!pay ? html`<div class="warn">Not enough untapped mana for ${manaText(manaPart)}.</div>` : ''}${pc.X ? html`<div class="note">X costs: tap the extra sources by hand.</div>` : ''}${extraNote ? html`<div class="note">${extraNote}</div>` : ''}</div>`, ok: pay ? 'Pay & activate' : 'Activate anyway', onOk: () => go(!!pay) });
  } else go(true);
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function tapForMana(c) {
  const s = st(); const p = me(); const d = def(c);
  const abs = E.manaAbilitiesOf(s, c).filter(a => a.tap && (a.amount ?? 1) > 0);
  const cmdCi = DB.cards[s.players[p].commander]?.ci || [];
  const opts = [];
  abs.forEach(ab => { if (ab.payGeneric) return; const cols = ab.identity ? cmdCi : ab.colors.length ? ab.colors : ['C']; cols.forEach(col => opts.push({ col, ab })); });
  const uniq = []; const seen = new Set(); for (const o of opts) { const k = o.col + (o.ab.pain && o.col !== 'C' ? 'p' : ''); if (!seen.has(k)) { seen.add(k); uniq.push(o); } }
  const fire = o => send({ t: 'addMana', iid: c.iid, color: o.col, amount: o.ab.amount || 1, sacrifice: o.ab.sacrifice, pain: o.ab.pain && o.col !== 'C' });
  // {1}, {T}: Add {G}{W} and the like: the site pays the first part from your other sources
  const filt = abs.filter(a => a.payGeneric).flatMap(ab => { c.tapped = true; let pay = null; try { for (const k of ab.payHybrid || [null]) { pay = E.autoPay(s, p, parseCost(k ? `{${k}}` : `{${ab.payGeneric}}`), 0); if (pay) break; } } finally { c.tapped = false; } return (ab.outs || (ab.pair ? [ab.pair] : (ab.identity ? cmdCi : ab.colors).map(k => Array(ab.amount || 1).fill(k)))).map(out => ({ out, pay, cost: ab.payHybrid ? `{${ab.payHybrid.join('/')}}` : `{${ab.payGeneric}}`, sac: ab.sacrifice })); });
  const fireF = f => send({ t: 'addMana', iid: c.iid, color: f.out[0], amount: f.out.length, filter: f.out, pay: f.pay, sacrifice: f.sac });
  if (filt.length) { if (!uniq.length && filt.length === 1 && filt[0].pay) return fireF(filt[0]); return openDialog('choice', { title: 'Tap ' + shortName(d.name) + ' for…', choices: [...uniq.map(o => ({ label: html`${manaText('{' + o.col + '}')}`, onClick: () => fire(o) })), ...filt.map(f => ({ label: html`Pay ${manaText(f.cost)}: ${manaText(f.out.map(k => '{' + k + '}').join(''))}${f.pay ? '' : ' (nothing to pay it with)'}`, onClick: () => f.pay && fireF(f) }))] }); }
  if (!uniq.length) return ui.set({ toast: { text: `${shortName(d.name)} can't make mana right now`, ts: Date.now() } });
  if (uniq.length === 1) return fire(uniq[0]);
  openDialog('choice', { title: 'Tap ' + shortName(d.name) + ' for…', choices: uniq.map(o => ({ label: html`${manaText('{' + o.col + '}')}${o.ab.amount > 1 ? ' ×' + o.ab.amount : ''}${o.ab.pain && o.col !== 'C' ? ' (1 damage to you)' : ''}`, onClick: () => fire(o) })) });
}

// Pay a keyword ability's mana cost automatically. When it can't be paid (or it's the wrong time), ask first instead of doing it for free.
function payThen(cost, what, go, { sorcery = false } = {}) {
  const s = st(); const p = me();
  let pay = null; try { pay = E.autoPay(s, p, parseCost(cost), 0); } catch { pay = null; }
  const probs = [];
  if (!pay) probs.push(html`<span>You don't have the untapped mana to pay ${manaText(cost)}. If you go ahead nothing gets tapped, so tap mana by hand.</span>`);
  if (sorcery && !(s.turn.active === p && ['main1', 'main2'].includes(s.turn.step) && !s.stack.length)) probs.push(html`<span>${what} is normally only done in your own main phase with nothing on the stack.</span>`);
  if (!probs.length) return go(pay);
  openDialog('confirm', { title: what + '?', text: html`<span>${probs.map((x, i) => html`${i ? ' ' : ''}${x}`)}</span>`, ok: what + ' anyway', onOk: () => go(pay || undefined) });
}
export async function keywordAbility(c, kw, cost) {
  const s = st(); const p = me(); const d = def(c);
  if (kw === 'Ninjutsu') {
    const r = await pick({ prompt: 'Return which unblocked attacker to hand?', filter: (k, id) => k === 'card' && s.cards[id]?.attacking != null && s.cards[id].ctrl === p });
    if (!r?.length) return;
    const def_ = st().cards[r[0].id].attacking;
    payThen(cost, 'Ninjutsu', pay => send({ t: 'batch', acts: [{ t: 'move', iids: [r[0].id], to: 'hand', verb: 'returns an unblocked attacker (ninjutsu)', pay }, { t: 'move', iids: [c.iid], to: 'battlefield', tapped: true, attacking: def_ }] }));
    return;
  }
  if (kw === 'Unearth') { payThen(cost, 'Unearth', pay => send({ t: 'move', iids: [c.iid], to: 'battlefield', unearth: true, pay, verb: 'unearths' }), { sorcery: true }); return; }
  if (/cycling$/i.test(kw)) {
    payThen(cost, kw, pay => {
      const cyc = { t: 'move', iids: [c.iid], to: 'graveyard', verb: 'cycles', pay };
      if (kw === 'Cycling') return send({ t: 'batch', acts: [cyc, { t: 'draw', target: p, n: 1 }] });
      send(cyc); openSearch(p, kw === 'Basic landcycling' ? 'Basic' : kw === 'Landcycling' ? 'Land' : kw.replace(/cycling$/, ''));
    });
    return;
  }
  if (kw === 'Foretell') { payThen('{2}', 'Foretell', pay => send({ t: 'move', iids: [c.iid], to: 'exile', faceDown: true, verb: 'foretells', pay })); return; }
}

// ================= library =================
export function LookDialog({ owner, n, mode }) {
  // mode: scry | surveil | look | reveal | exileTop
  const s = st(); const lib = s.z[owner].library;
  const top = lib.slice(-n).reverse();
  const [order, setOrder] = useState(top);
  const [dest, setDest] = useState(Object.fromEntries(top.map(i => [i, 'top'])));
  const can = { scry: ['top', 'bottom'], surveil: ['top', 'graveyard'], look: ['top', 'bottom', 'graveyard', 'hand', 'exile'], reveal: ['top', 'bottom', 'graveyard', 'hand', 'exile'] }[mode] || ['top', 'bottom', 'graveyard', 'hand', 'exile'];
  const mv = (i, dlt) => { const o = order.slice(); const k = o.indexOf(i); const j = k + dlt; if (j < 0 || j >= o.length) return; [o[k], o[j]] = [o[j], o[k]]; setOrder(o); };
  const ok = () => {
    closeDialog();
    const by = k => order.filter(i => dest[i] === k);
    send({ t: 'arrangeTop', target: owner, n: top.length, top: by('top'), bottom: by('bottom'), graveyard: by('graveyard'), hand: by('hand'), exile: by('exile'), verb: { scry: 'scries', surveil: 'surveils', look: 'looks at the top', reveal: 'reveals the top' }[mode], reveal: mode === 'reveal' });
  };
  const label = { top: 'Top', bottom: 'Bottom', graveyard: 'Graveyard', hand: 'Hand', exile: 'Exile' };
  return html`<${Modal} title=${{ scry: 'Scry ' + n, surveil: 'Surveil ' + n, look: 'Look at the top ' + n, reveal: 'Reveal the top ' + n }[mode]} onClose=${ok} wide>
    <p class="hint">${mode === 'reveal' ? 'Everyone sees these.' : 'Only you see these.'} Leftmost = top of library.</p>
    <div class="look-row">${order.map((i, k) => html`<div class="look-card">
      <div class="look-img" onMouseEnter=${e => hover(e, { iid: i, c: s.cards[i], d: def(s.cards[i]), peek: true })} onMouseLeave=${() => unhover()}><${CardImg} c=${s.cards[i]} d=${def(s.cards[i])} /></div>
      <div class="seg small">${can.map(dd => html`<button class=${dest[i] === dd ? 'on' : ''} onClick=${() => setDest({ ...dest, [i]: dd })}>${label[dd]}</button>`)}</div>
      ${dest[i] === 'top' || dest[i] === 'bottom' ? html`<div class="ord"><button onClick=${() => mv(i, -1)} disabled=${k === 0}>◀</button><button onClick=${() => mv(i, 1)} disabled=${k === order.length - 1}>▶</button></div>` : ''}
    </div>`)}</div>
    <div class="actions"><button class="btn primary" onClick=${ok}>Done</button></div>
  </${Modal}>`;
}

export function openSearch(owner, filter = '') { openDialog('search', { owner, filter }); }
export function SearchDialog({ owner, filter: f0 }) {
  const s = st(); const lib = s.z[owner].library;
  const [q, setQ] = useState(f0 || '');
  const [sel, setSel] = useState([]);
  const [to, setTo] = useState('hand');
  const [shuffle, setShuffle] = useState(true);
  const list = useMemo(() => lib.map(i => s.cards[i]).filter(c => { const d = def(c); const ql = q.toLowerCase(); return !ql || (ql === 'basic' ? /Basic Land/.test(d.type) : (d.name + ' ' + d.type).toLowerCase().includes(ql)); }).sort((a, b) => def(a).name.localeCompare(def(b).name)), [q, lib.length]);
  const toggle = i => setSel(sel.includes(i) ? sel.filter(x => x !== i) : [...sel, i]);
  const ok = () => {
    closeDialog();
    if (sel.length) send({ t: 'move', iids: sel, to: to === 'battlefield-tapped' ? 'battlefield' : to === 'top' ? 'library' : to, tapped: to === 'battlefield-tapped', pos: to === 'top' ? 'top' : undefined, verb: to === 'hand' ? 'searches for' : undefined, reveal: to === 'hand' });
    if (shuffle) send({ t: 'shuffle', target: owner });
    else send({ t: 'peek', what: 'their library' });
  };
  return html`<${Modal} title=${'Search library' + (owner !== me() ? ` (${s.players[owner].name})` : '')} onClose=${closeDialog} wide>
    <div class="row"><input placeholder="Filter by name or type…" value=${q} onInput=${e => setQ(e.target.value)} autofocus /><span class="hint">${list.length} of ${lib.length}</span></div>
    <div class="grid-cards">${list.map(c => html`<div class=${'gcard' + (sel.includes(c.iid) ? ' sel' : '')} onClick=${() => toggle(c.iid)} onMouseEnter=${e => hover(e, { iid: c.iid, c, d: def(c), peek: true })} onMouseLeave=${() => unhover()}><${CardImg} c=${c} d=${def(c)} /></div>`)}</div>
    <div class="row wrap">Put chosen into: <div class="seg">${[['hand', 'Hand'], ['battlefield', 'Battlefield'], ['battlefield-tapped', 'Battlefield (tapped)'], ['graveyard', 'Graveyard'], ['top', 'Top of library'], ['exile', 'Exile']].map(([k, l]) => html`<button class=${to === k ? 'on' : ''} onClick=${() => setTo(k)}>${l}</button>`)}</div>
      <label class="chk"><input type="checkbox" checked=${shuffle} onChange=${e => setShuffle(e.target.checked)} /> Shuffle afterward</label></div>
    <div class="actions"><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" onClick=${ok}>${sel.length ? `Take ${sel.length}` : 'Find nothing'}</button></div>
  </${Modal}>`;
}

// ================= zone viewer =================
export function ZoneDialog({ owner, zone, cardMenu }) {
  const s = st(); const ids = (s.z[owner][zone] || []).slice().reverse();
  const title = `${s.players[owner].name} — ${{ graveyard: 'Graveyard', exile: 'Exile', command: 'Command zone', library: 'Library' }[zone]} (${ids.length})`;
  return html`<${Modal} title=${title} onClose=${closeDialog} wide>
    ${ids.length ? '' : html`<p class="hint">Empty.</p>`}
    <div class="grid-cards">${ids.map(i => { const c = s.cards[i]; const hide = c.exiledFaceDown && c.owner !== me(); return html`<div class="gcard" data-iid=${i} onClick=${e => cardMenu(e, c)} onMouseEnter=${e => !hide && hover(e, { iid: i, c, d: def(c) })} onMouseLeave=${() => unhover()}><${CardImg} c=${c} d=${def(c)} back=${hide} />${c.exiledFaceDown ? html`<span class="fd">face down</span>` : ''}</div>`; })}</div>
    <p class="hint">Click a card for options. Newest first.</p>
  </${Modal}>`;
}

// ================= tokens =================
export function TokenDialog() {
  const s = st(); const p = me(); const deck = DB.decks[s.players[p].deck];
  const all = Object.values(DB.tokens).filter(t => !t.name.startsWith('custom') && t.name !== 'Copy');
  const mine = (deck?.tokens || []).map(id => DB.tokens[id]).filter(t => t && t.name !== 'Copy');
  const others = all.filter(t => !mine.includes(t));
  const [sel, setSel] = useState(mine[0]?.id || all[0]?.id);
  const [n, setN] = useState(1);
  const [tapped, setTapped] = useState(false);
  const [plus, setPlus] = useState(0);
  const [custom, setCustom] = useState({ name: '', power: 1, toughness: 1, kw: '' });
  const make = () => {
    closeDialog();
    if (sel === 'custom') send({ t: 'token', n, tapped, custom: { name: custom.name || 'Token', power: custom.power, toughness: custom.toughness, kw: custom.kw.split(',').map(x => x.trim().toLowerCase()).filter(Boolean) }, counters: plus ? [['+1/+1', plus]] : undefined });
    else send({ t: 'token', tokenId: sel, n, tapped, counters: plus ? [['+1/+1', plus]] : undefined });
  };
  const copy = async () => {
    closeDialog();
    const r = await pick({ prompt: 'Create a token copy of which permanent?', filter: (k, id) => k === 'card' && s.cards[id]?.zone === 'battlefield' });
    if (r?.length) send({ t: 'token', copyOf: r[0].id, n, tapped });
  };
  const T = t => html`<div class=${'tok' + (sel === t.id ? ' sel' : '')} onClick=${() => setSel(t.id)} onMouseEnter=${e => hover(e, { d: t })} onMouseLeave=${() => unhover()}><${CardImg} d=${t} /></div>`;
  return html`<${Modal} title="Create tokens" onClose=${closeDialog} wide>
    <h4>Your deck makes</h4><div class="tok-row">${mine.map(T)}</div>
    <h4>Others</h4><div class="tok-row">${others.map(T)}<div class=${'tok custom' + (sel === 'custom' ? ' sel' : '')} onClick=${() => setSel('custom')}>Custom…</div></div>
    ${sel === 'custom' ? html`<div class="row wrap"><input placeholder="Name" value=${custom.name} onInput=${e => setCustom({ ...custom, name: e.target.value })} /><input type="number" class="short" value=${custom.power} onInput=${e => setCustom({ ...custom, power: +e.target.value })} />/<input type="number" class="short" value=${custom.toughness} onInput=${e => setCustom({ ...custom, toughness: +e.target.value })} /><input placeholder="Keywords (flying, haste)" value=${custom.kw} onInput=${e => setCustom({ ...custom, kw: e.target.value })} /></div>` : ''}
    <div class="row wrap">How many <div class="stepper"><button onClick=${() => setN(Math.max(1, n - 1))}>−</button><input type="number" value=${n} onInput=${e => setN(Math.max(1, +e.target.value))} /><button onClick=${() => setN(n + 1)}>+</button></div>
      With +1/+1 counters <div class="stepper"><button onClick=${() => setPlus(Math.max(0, plus - 1))}>−</button><input type="number" value=${plus} onInput=${e => setPlus(Math.max(0, +e.target.value))} /><button onClick=${() => setPlus(plus + 1)}>+</button></div>
      <label class="chk"><input type="checkbox" checked=${tapped} onChange=${e => setTapped(e.target.checked)} /> Tapped</label></div>
    <div class="actions"><button class="btn" onClick=${copy}>Copy of a permanent…</button><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" onClick=${make}>Create</button></div>
  </${Modal}>`;
}

// ================= counters / modifiers =================
const KINDS = ['+1/+1', '-1/-1', 'shield', 'stun', 'lore', 'charge', 'soul', 'page', 'flying', 'vow', 'cell', 'loyalty', 'time', 'oil'];
export function CountersDialog({ iid }) {
  const s = useStore(G.store).st; const c = s.cards[iid]; const [other, setOther] = useState('');
  if (!c) return null;
  const kinds = [...new Set([...KINDS, ...Object.keys(c.counters || {})])];
  return html`<${Modal} title=${'Counters on ' + shortName(def(c).name)} onClose=${closeDialog}>
    <div class="ctr-list">${kinds.map(k => html`<div class="ctr-row"><span>${k}</span><div class="stepper"><button onClick=${() => send({ t: 'counter', iid, kind: k, delta: -1 })}>−</button><b>${c.counters[k] || 0}</b><button onClick=${() => send({ t: 'counter', iid, kind: k, delta: 1 })}>+</button></div></div>`)}</div>
    <div class="row"><input placeholder="Other counter kind" value=${other} onInput=${e => setOther(e.target.value)} /><button class="btn" disabled=${!other} onClick=${() => { send({ t: 'counter', iid, kind: other.toLowerCase(), delta: 1 }); setOther(''); }}>Add</button></div>
    <div class="actions"><button class="btn primary" onClick=${closeDialog}>Done</button></div>
  </${Modal}>`;
}
const KWS = ['flying', 'trample', 'haste', 'vigilance', 'lifelink', 'deathtouch', 'first strike', 'double strike', 'menace', 'reach', 'hexproof', 'indestructible'];
export function ModDialog({ iid }) {
  const s = st(); const c = s.cards[iid]; const [pw, setPw] = useState(0); const [tg, setTg] = useState(0);
  const [until, setUntil] = useState('eot'); const [base, setBase] = useState(false); const [kw, setKw] = useState([]);
  if (!c) return null;
  const [cp, ct] = E.pt(s, c);
  const ok = () => { closeDialog(); send({ t: 'mod', iid, pw: base ? (pw || cp) : pw, tg: base ? (tg || ct) : tg, until, setBase: base, kw }); };
  const tog = k => setKw(kw.includes(k) ? kw.filter(x => x !== k) : [...kw, k]);
  return html`<${Modal} title=${'Modify ' + shortName(def(c).name) + ` (now ${cp}/${ct})`} onClose=${closeDialog}>
    <div class="seg"><button class=${!base ? 'on' : ''} onClick=${() => setBase(false)}>Adjust ±</button><button class=${base ? 'on' : ''} onClick=${() => setBase(true)}>Set base P/T</button></div>
    <div class="row">${base ? 'Base' : 'Change'} <input type="number" class="short" value=${pw} onInput=${e => setPw(+e.target.value)} /> / <input type="number" class="short" value=${tg} onInput=${e => setTg(+e.target.value)} />
      ${!base ? html`<span class="quick">${[[1, 1], [2, 2], [3, 0], [-1, -1], [-2, -2]].map(([a, b]) => html`<button class="btn small" onClick=${() => { setPw(a); setTg(b); }}>${a >= 0 ? '+' : ''}${a}/${b >= 0 ? '+' : ''}${b}</button>`)}</span>` : ''}</div>
    <div class="kw-grid">${KWS.map(k => html`<label class="chk"><input type="checkbox" checked=${kw.includes(k)} onChange=${() => tog(k)} /> ${k}</label>`)}</div>
    <div class="seg"><button class=${until === 'eot' ? 'on' : ''} onClick=${() => setUntil('eot')}>Until end of turn</button><button class=${until === 'perm' ? 'on' : ''} onClick=${() => setUntil('perm')}>Ongoing</button></div>
    <div class="actions"><button class="btn" onClick=${() => { closeDialog(); send({ t: 'clearMods', iid }); }}>Clear all modifications</button><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" onClick=${ok}>Apply</button></div>
  </${Modal}>`;
}

export async function dealDamageFrom(c) {
  const s = st();
  openDialog('number', { title: `Damage from ${shortName(def(c).name)}`, label: 'Amount', init: 1, onOk: async n => {
    const r = await pick({ prompt: `Deal ${n} damage to… (click a creature or a player)`, players: true });
    if (!r?.length) return;
    const t = r[0];
    if (t.kind === 'player') send({ t: 'damage', src: c.iid, toPlayer: t.id, n });
    else send({ t: 'damage', src: c.iid, iid: t.id, n });
  } });
}

export function ChoiceDialog({ title, text, choices }) {
  return html`<${Modal} title=${title} onClose=${closeDialog}>${text ? html`<p>${text}</p>` : ''}<div class="choices">${choices.map(ch => html`<button class="btn" onClick=${() => { closeDialog(); ch.onClick(); }}>${ch.label}</button>`)}</div></${Modal}>`;
}

export function DeclareWinnerDialog() {
  const s = st(); const [w, setW] = useState(null);
  return html`<${Modal} title="Call the game" onClose=${closeDialog}>
    <p>Pick the winner to record. The game ends and the win counts in your records. You can walk it back if it was a mistake.</p>
    <div class="choices">${s.players.map((p, i) => html`<button class=${'btn' + (w === i ? ' primary' : '')} onClick=${() => setW(i)}>${p.name}${p.lost ? ' (out)' : ''} — ${p.life} life</button>`)}<button class=${'btn' + (w === -1 ? ' primary' : '')} onClick=${() => setW(-1)}>No winner (draw)</button></div>
    <div class="actions"><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" disabled=${w == null} onClick=${() => { closeDialog(); send({ t: 'declareWinner', winner: w === -1 ? null : w }); }}>Record result</button></div>
  </${Modal}>`;
}

export function LifeDialog({ target }) {
  const s = st(); const p = s.players[target];
  const [n, setN] = useState(1);
  const cmdSrcs = s.players.flatMap((pl, i) => i === target ? [] : Object.values(s.cards).filter(c => c.isCmd && c.owner === i));
  return html`<${Modal} title=${p.name + ' — ' + p.life + ' life'} onClose=${closeDialog}>
    <div class="row">Amount <div class="stepper"><button onClick=${() => setN(Math.max(1, n - 1))}>−</button><input type="number" value=${n} onInput=${e => setN(Math.max(0, +e.target.value))} /><button onClick=${() => setN(n + 1)}>+</button></div></div>
    <div class="choices">
      <button class="btn" onClick=${() => { closeDialog(); send({ t: 'life', target, delta: -n }); }}>Lose ${n}</button>
      <button class="btn" onClick=${() => { closeDialog(); send({ t: 'life', target, delta: n }); }}>Gain ${n}</button>
      <button class="btn" onClick=${() => { closeDialog(); send({ t: 'setLife', target, v: n }); }}>Set to ${n}</button>
      <button class="btn" onClick=${() => { closeDialog(); send({ t: 'poison', target, delta: n }); }}>+${n} poison</button>
      <button class="btn" onClick=${() => { closeDialog(); send({ t: 'poison', target, delta: -n }); }}>−${n} poison</button>
    </div>
    ${cmdSrcs.length ? html`<h4>Commander damage</h4><div class="choices">${cmdSrcs.map(c => html`<div class="row"><span>${shortName(def(c).name)}: <b>${p.cmdDmg[c.iid] || 0}</b></span><button class="btn small" onClick=${() => send({ t: 'cmdDmg', target, src: c.iid, delta: n })}>+${n}</button><button class="btn small" onClick=${() => send({ t: 'cmdDmg', target, src: c.iid, delta: -n })}>−${n}</button></div>`)}</div><p class="hint">Commander damage also changes life. Combat damage from commanders is counted automatically.</p>` : ''}
  </${Modal}>`;
}

export function RewindDialog() {
  const g = G; const st = g.state;
  const [back, setBack] = useState(0);
  const starts = st.log.filter(l => l.turnStart).map(l => ({ s: l.s, n: l.turn ?? null, msg: l.msg }));
  const k = starts.length - 1 - back; const cur = starts[k];
  const start = cur ? Math.max(1, cur.s) : 1; const end = back === 0 || !starts[k + 1] ? g.actions.length : starts[k + 1].s;
  const rows = g.actions.slice(start, end).map((a, i) => ({ idx: start + i, a, d: g.describe(a), who: st.players[a.p]?.name }));
  const turnNo = st.turn.n - back;
  const tabs = starts.slice(-6).map((_, i, arr) => arr.length - 1 - i).reverse();
  return html`<${Modal} title=${'Rewind — turn ' + turnNo + (back ? ` (${back} turn${back > 1 ? 's' : ''} ago)` : '')} onClose=${closeDialog} wide>
    ${starts.length > 1 ? html`<div class="seg rw-turns">${tabs.map(b => html`<button class=${b === back ? 'on' : ''} onClick=${() => setBack(b)}>${b === 0 ? 'This turn' : `Turn ${st.turn.n - b}`}</button>`)}</div>` : ''}
    <p class="hint">${back ? 'Everything in that turn, oldest first. Rewinding removes that action and everything after it, including the turns since, for everyone.' : 'Everything that happened this turn, oldest first. Rewinding removes that action and everything after it, for everyone.'}</p>
    <div class="rewind">${rows.length ? rows.map(r => html`<div class="rw-row"><span class="rw-n">${r.idx - start + 1}</span><span class="rw-who">${r.who || ''}</span><span class="rw-d">${r.d}</span><button class="btn small" onClick=${() => { closeDialog(); g.rewindTo(r.idx); }}>Rewind to before this</button></div>`) : html`<p class="hint">Nothing has happened ${back ? 'in that turn' : 'this turn'} yet.</p>`}</div>
    <div class="actions">${rows.length ? html`<button class="btn danger" onClick=${() => { closeDialog(); g.rewindTo(start); }}>Rewind to the start of ${back ? 'turn ' + turnNo : 'this turn'}</button>` : ''}<button class="btn" onClick=${closeDialog}>Close</button></div>
  </${Modal}>`;
}

export function Dialogs() {
  const { dialog } = useStore(ui);
  useStore(G.store);
  if (!dialog || dialog.hidden) return null;
  const P = dialog;
  switch (P.type) {
    case 'cast': return html`<${CastDialog} ...${P} />`;
    case 'look': return html`<${LookDialog} ...${P} />`;
    case 'search': return html`<${SearchDialog} ...${P} />`;
    case 'zone': return html`<${ZoneDialog} ...${P} />`;
    case 'tokens': return html`<${TokenDialog} />`;
    case 'counters': return html`<${CountersDialog} ...${P} />`;
    case 'mod': return html`<${ModDialog} ...${P} />`;
    case 'number': return html`<${NumberPrompt} ...${P} />`;
    case 'text': return html`<${TextPrompt} ...${P} />`;
    case 'confirm': return html`<${Confirm} ...${P} />`;
    case 'choice': return html`<${ChoiceDialog} ...${P} />`;
    case 'winner': return html`<${DeclareWinnerDialog} />`;
    case 'life': return html`<${LifeDialog} ...${P} />`;
    case 'rewind': return html`<${RewindDialog} />`;
    case 'report': return html`<${ReportDialog} g=${G} seat=${G.mySeat()} />`;
    default: return null;
  }
}
