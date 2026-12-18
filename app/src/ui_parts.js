// Reusable UI pieces: cards, menus, preview, modal dialogs, selection ("pick") mode, sounds.
import { h } from 'preact';
import { useState, useEffect, useRef } from 'preact/hooks';
import htm from 'htm';
import { ui, useStore, useSel } from './store.js';
import { def, DB, isType, shortName, parseCost, activatedAbilities, manaAbilities, sagaChapters } from './cards.js';
import * as E from './engine.js';
import { KwStrip, KwLegend, kwIcons, KW_NAME } from './ui_kw.js';
export const html = htm.bind(h);

export const SEAT_COLORS = ['#e8b04b', '#5fc4e8', '#d06be0', '#7fd67a'];
export const DECK_ACCENT = { 'Revival Trance': '#c4467d', 'Limit Break': '#3fbf8f', 'Counter Blitz': '#3fa6e0', 'Scions & Spellcraft': '#c9a34a', 'Forces of the Imperium': '#e6dcb8', 'Necron Dynasties': '#9be34f', 'The Ruinous Powers': '#d64541', 'Tyranid Swarm': '#a66bd6' };
export const deckSeries = d => /^FF/.test(d?.game || '') ? 'Final Fantasy' : (d?.game || 'Other');

// ---------- sound (synthesised, no assets) ----------
let actx = null;
export function blip(kind) {
  if (!ui.get().sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination);
    const t = actx.currentTime; const f = { turn: [523, 784], stack: [440, 660], hit: [180, 120], card: [700, 900], win: [523, 1046] }[kind] || [600, 600];
    o.type = kind === 'hit' ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime(f[0], t); o.frequency.exponentialRampToValueAtTime(f[1], t + .18);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.12, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + .35);
    o.start(t); o.stop(t + .4);
  } catch { }
}

// ---------- card ----------
export function CardImg({ c, d, back }) {
  if (back || !d || c?.faceDown) return html`<div class="cardback"><span>BT</span></div>`;
  if (!d.img) return html`<div class="cardtext"><b>${d.name}</b><i>${d.type}</i><p>${d.text}</p>${d.power != null ? html`<em>${d.power}/${d.toughness}</em>` : ''}</div>`;
  return html`<img src=${d.img} alt=${d.name} loading="lazy" draggable="false" crossorigin="anonymous" />`;
}

export function Card({ st, c, size = 'm', onClick, onContext, group, extraClass = '', label, showPT = true }) {
  const d = def(c);
  const onBf = c.zone === 'battlefield';
  const creature = onBf && E.isCreature(st, c);
  const [p, t] = creature ? E.pt(st, c) : [0, 0];
  const basePT = creature ? [parseInt(d.power), parseInt(d.toughness)] : null;
  const changed = creature && (p !== basePT[0] || t !== basePT[1]);
  const counters = Object.entries(c.counters || {}).filter(([, v]) => v > 0);
  const kwi = creature && !c.faceDown ? kwIcons(st, c) : [];
  const pings = useSel(ui, s => s.pings);
  const pinged = Object.values(pings || {}).some(x => x.iid === c.iid && Date.now() - x.ts < 6000);
  const cls = ['card', 'sz-' + size, c.tapped && 'tapped', onBf && c.attacking != null && 'attacking', onBf && c.blocking && 'blocking', creature && c.sick && !E.kwOf(st, c).has('haste') && st.turn.active === c.ctrl && 'sick', pinged && 'pinged', c.token && 'token', kwi.length && 'has-kws', extraClass].filter(Boolean).join(' ');
  const enter = e => hover(e, { iid: c.iid, d, c });
  const leave = () => unhover(c.iid);
  return html`<div class=${cls} data-iid=${c.iid} onClick=${e => { e.stopPropagation(); onClick && onClick(e, c); }} onContextMenu=${e => { e.preventDefault(); (onContext || onClick) && (onContext || onClick)(e, c); }} onMouseEnter=${enter} onMouseLeave=${leave}>
    <div class="face"><${CardImg} c=${c} d=${d} />
      ${counters.length ? html`<div class="ctrs">${counters.map(([k, v]) => html`<span class=${'ctr ctr-' + k.replace(/[^a-z]/gi, '')} title=${k}>${k === '+1/+1' ? '+' + v : k === '-1/-1' ? '−' + v : v + ' ' + k}</span>`)}</div>` : ''}
      ${creature && showPT ? html`<div class=${'pt' + (changed ? (p > basePT[0] || t > basePT[1] ? ' up' : ' down') : '')}>${p}/${t - (c.damage || 0) !== t ? html`<s>${t}</s>${t - c.damage}` : t}</div>` : ''}
      ${c.damage ? html`<div class="dmg">${c.damage}</div>` : ''}
      ${group > 1 ? html`<div class="grp">×${group}</div>` : ''}
      ${c.isCmd ? html`<div class="cmdmark" title="Commander">★</div>` : ''}
    </div>
    ${kwi.length ? html`<${KwStrip} st=${st} c=${c} size=${size} labelled=${!!label} icons=${kwi} />` : ''}
    ${label ? html`<div class="clabel">${label}</div>` : ''}
  </div>`;
}

// ---------- hover zoom: the card grows in place so it can be read ----------
let hoverTimer = null;
export function hover(e, payload) {
  const el = e && e.currentTarget; const r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
  const rect = r ? { left: r.left, top: r.top, width: r.width, height: r.height } : null;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => { if (!ui.get().dragging && (!el || el.isConnected)) ui.set({ preview: { ...payload, rect, el } }); }, 90);
}
// drop the zoom as soon as the pointer is no longer over the card it belongs to (or that card disappeared)
if (typeof document !== 'undefined') document.addEventListener('mousemove', e => { const p = ui.get().preview; if (p && p.el && (!p.el.isConnected || !p.el.contains(e.target))) ui.set({ preview: null }); }, { passive: true });
export function unhover(iid) { clearTimeout(hoverTimer); ui.set(s => !s.preview || iid == null || s.preview.iid === iid || s.preview.d?.name === iid ? { preview: null } : {}); }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function Preview({ st }) {
  const { preview, dragging } = useStore(ui);
  if (!preview || dragging || (preview.el && !preview.el.isConnected)) return null;
  const c = preview.iid ? (st.cards[preview.iid] || preview.c) : preview.c; const d = c ? def(c) : preview.d;
  if (!d) return null;
  const hidden = c?.faceDown || (c && c.zone === 'library' && !preview.peek) || (c && c.zone === 'hand' && preview.hidden);
  const counters = c ? Object.entries(c.counters || {}).filter(([, v]) => v > 0) : [];
  const creature = c && c.zone === 'battlefield' && E.isCreature(st, c);
  const kws = c && c.zone === 'battlefield' ? [...E.kwOf(st, c)].filter(k => !(d.kw || []).map(x => x.toLowerCase()).includes(k) && !(creature && KW_NAME[k])) : [];
  const sg = sagaChapters(d);
  const vw = window.innerWidth, vh = window.innerHeight;
  const planar = d.layout === 'planar';
  const W = planar ? Math.round(clamp(Math.min(vw * 0.4, (vh - 40) * 1.395), 380, 620)) : Math.round(clamp(Math.min(vw * 0.26, (vh - 40) / 1.395), 220, 340)), H = planar ? Math.round(W / 1.395) : Math.round(W * 1.395);
  const r = preview.rect;
  let left, top;
  if (r) { const cx = r.left + r.width / 2, cy = r.top + r.height / 2; left = clamp(cx - W / 2, 8, vw - W - 8); top = clamp(cy - H / 2, 8, vh - H - 8); }
  else { left = vw - W - 24; top = clamp(70, 8, vh - H - 8); }
  const info = !hidden && c ? [
    creature ? html`<div><b>${E.pt(st, c).join('/')}</b>${c.damage ? html` · ${c.damage} damage` : ''}</div>` : '',
    creature && kwIcons(st, c).length ? html`<${KwLegend} st=${st} c=${c} />` : '',
    counters.length ? html`<div>Counters: ${counters.map(([k, v]) => `${v} ${k}`).join(', ')}</div>` : '',
    kws.length ? html`<div>Also has: ${kws.map(k => k === 'unblockable' ? "can't be blocked" : k).join(', ')}</div>` : '',
    c.attachedTo && st.cards[c.attachedTo] ? html`<div>Attached to ${shortName(def(st.cards[c.attachedTo]).name)}</div>` : '',
    c.isCmd ? html`<div>Commander · cast ${st.players[c.owner]?.tax[c.iid] || 0}× from the command zone</div>` : '',
    sg && c.zone === 'battlefield' ? html`<div>Lore ${c.counters.lore || 0} of ${sg.max}</div>` : '',
    c.token ? html`<div>Token</div>` : '',
    c.ctrl !== c.owner && c.zone === 'battlefield' ? html`<div>Owned by ${st.players[c.owner]?.name}</div>` : '',
  ].filter(Boolean) : [];
  const infoRight = left + W + 230 < vw;
  return html`<div class=${'zoom' + (planar ? ' plane' : '')} style=${{ left: left + 'px', top: top + 'px', width: W + 'px' }}>
    ${hidden ? html`<div class="cardback big" style=${{ height: H + 'px' }}><span>BT</span></div>` : d.img ? (planar ? html`<div class="plane-rot" style=${{ width: W + 'px', height: H + 'px' }}><img src=${d.large || d.img} alt=${d.name} style=${{ width: H + 'px', height: W + 'px' }} /></div>` : html`<img src=${d.img} alt=${d.name} />`) : html`<div class="cardtext big" style=${{ minHeight: H + 'px' }}><b>${d.name}</b><i>${d.type}</i><p>${d.text}</p></div>`}
    ${info.length ? html`<div class=${'pv-info ' + (infoRight ? 'right' : 'left')}>${info}</div>` : ''}
  </div>`;
}

// ---------- context menu ----------
export function Menu() {
  const { menu } = useStore(ui);
  const ref = useRef();
  const [sub, setSub] = useState(null);
  useEffect(() => { setSub(null); }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const close = e => { if (ref.current && !ref.current.contains(e.target)) ui.set({ menu: null }); };
    const esc = e => { if (e.key === 'Escape') ui.set({ menu: null }); };
    setTimeout(() => { document.addEventListener('click', close); document.addEventListener('contextmenu', close); }, 0);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('click', close); document.removeEventListener('contextmenu', close); document.removeEventListener('keydown', esc); };
  }, [menu]);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom > innerHeight - 8) el.style.top = Math.max(8, innerHeight - r.height - 8) + 'px';
    if (r.right > innerWidth - 8) el.style.left = Math.max(8, innerWidth - r.width - 8) + 'px';
  });
  if (!menu) return null;
  const items = sub || menu.items;
  const run = it => { if (it.disabled) return; if (it.sub) { setSub([{ label: '‹ Back', back: true }, ...it.sub]); return; } if (it.back) { setSub(null); return; } ui.set({ menu: null }); it.onClick && it.onClick(); };
  return html`<div class="menu" ref=${ref} style=${{ left: menu.x + 'px', top: menu.y + 'px' }} onClick=${e => e.stopPropagation()}>
    ${menu.title && !sub ? html`<div class="menu-title">${menu.title}</div>` : ''}
    ${items.map(it => it.sep ? html`<div class="menu-sep" />` : it.header ? html`<div class="menu-h">${it.header}</div>` : html`<button class=${'menu-item' + (it.primary ? ' primary' : '') + (it.danger ? ' danger' : '')} disabled=${it.disabled} title=${it.hint || ''} onClick=${() => run(it)}>${it.label}${it.sub ? html`<span class="chev">›</span>` : ''}${it.note ? html`<small>${it.note}</small>` : ''}</button>`)}
  </div>`;
}
export function openMenu(e, title, items) { ui.set({ menu: { x: e.clientX, y: e.clientY, title, items: items.filter(Boolean) }, preview: null }); }

// ---------- modal ----------
export function Modal({ title, children, onClose, wide, cls = '' }) {
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose && onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  return html`<div class="modal-bg" onClick=${() => onClose && onClose()}><div class=${'modal ' + (wide ? 'wide ' : '') + cls} onClick=${e => e.stopPropagation()}>
    <div class="modal-h"><span>${title}</span>${onClose ? html`<button class="x" onClick=${onClose}>✕</button>` : ''}</div>
    <div class="modal-b">${children}</div></div></div>`;
}
export const closeDialog = () => ui.set({ dialog: null });
export const openDialog = (type, props = {}) => ui.set({ dialog: { type, ...props }, menu: null });

// ---------- pick mode (choose cards / players on the table) ----------
// pick({prompt, filter:(kind,id)=>bool, max, min, players:bool, cards:bool}) -> Promise<[{kind:'card'|'player', id}]>
export function pick(opts) {
  return new Promise(resolve => {
    ui.set({ pick: { ...opts, chosen: [], resolve }, menu: null, preview: null });
  });
}
export function pickClick(kind, id) {
  const p = ui.get().pick; if (!p) return false;
  if (p.filter && !p.filter(kind, id)) return true;
  if (kind === 'player' && !p.players) return true;
  if (kind === 'card' && p.cards === false) return true;
  const has = p.chosen.findIndex(x => x.kind === kind && x.id === id);
  let chosen = has >= 0 ? p.chosen.filter((_, i) => i !== has) : [...p.chosen, { kind, id }];
  if ((p.max || 1) === 1 && has < 0) { ui.set({ pick: null, dialogHidden: false }); p.resolve(chosen); return true; }
  if (p.max && chosen.length > p.max) chosen = chosen.slice(-p.max);
  ui.set({ pick: { ...p, chosen } });
  return true;
}
export function PickBanner() {
  const { pick: p } = useStore(ui);
  if (!p) return null;
  const done = () => { ui.set({ pick: null }); p.resolve(p.chosen); };
  const cancel = () => { ui.set({ pick: null }); p.resolve(null); };
  return html`<div class="pickbar"><span>${p.prompt}</span>${(p.max || 1) > 1 ? html`<b>${p.chosen.length} chosen</b><button class="btn primary" onClick=${done} disabled=${p.min && p.chosen.length < p.min}>Done</button>` : ''}<button class="btn" onClick=${cancel}>Cancel</button></div>`;
}
export function isPicked(kind, id) { const p = ui.get().pick; return !!p && p.chosen.some(x => x.kind === kind && x.id === id); }

// ---------- small inputs ----------
export function NumberPrompt({ title, label, init = 1, min = 0, max = 99, onOk }) {
  const [n, setN] = useState(init);
  return html`<${Modal} title=${title} onClose=${closeDialog}>
    <label class="row">${label}<div class="stepper"><button onClick=${() => setN(Math.max(min, n - 1))}>−</button><input type="number" value=${n} min=${min} max=${max} onInput=${e => setN(+e.target.value)} autofocus /><button onClick=${() => setN(Math.min(max, n + 1))}>+</button></div></label>
    <div class="actions"><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" onClick=${() => { closeDialog(); onOk(n); }}>OK</button></div>
  </${Modal}>`;
}
export function Confirm({ title, text, ok = 'OK', onOk, danger }) {
  return html`<${Modal} title=${title} onClose=${closeDialog}><p>${text}</p><div class="actions"><button class="btn" onClick=${closeDialog}>Cancel</button><button class=${'btn ' + (danger ? 'danger' : 'primary')} onClick=${() => { closeDialog(); onOk(); }}>${ok}</button></div></${Modal}>`;
}
export function TextPrompt({ title, label, onOk, init = '' }) {
  const [t, setT] = useState(init);
  return html`<${Modal} title=${title} onClose=${closeDialog}><label class="col">${label}<input value=${t} onInput=${e => setT(e.target.value)} autofocus onKeyDown=${e => e.key === 'Enter' && t && (closeDialog(), onOk(t))} /></label><div class="actions"><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" disabled=${!t} onClick=${() => { closeDialog(); onOk(t); }}>OK</button></div></${Modal}>`;
}

export function manaText(cost) {
  return html`<span class="mana">${[...(cost || '').matchAll(/\{([^}]+)\}/g)].map(m => html`<i class=${'ms ms-' + m[1].replace('/', '').toLowerCase()}>${m[1]}</i>`)}</span>`;
}
export function richText(t) {
  if (!t) return '';
  return t.split('\n').map(line => html`<p>${line.split(/(\{[^}]+\})/).map(seg => /^\{[^}]+\}$/.test(seg) ? html`<i class=${'ms ms-' + seg.slice(1, -1).replace('/', '').toLowerCase()}>${seg.slice(1, -1)}</i>` : seg)}</p>`);
}
