// Version 2 UI: the panel where a player answers what the automation needs (modes, targets, special costs,
// "you may" questions, choosing cards, arranging scry cards...). Everyone else sees who is deciding.
import { useState, useEffect } from 'preact/hooks';
import { html, CardImg, hover, unhover, SEAT_COLORS, richText } from './ui_parts.js';
import { ui, useStore } from './store.js';
import { def, shortName } from './cards.js';
import * as A from './auto.js';

let G = null;
const send = a => G.send(a);

// Clicking a card or player on the table while choosing targets toggles it. Returns true if the click was used.
export function decisionClick(kind, id) {
  const sel = ui.get().tsel; if (!sel || !G) return false;
  const st = G.state; const d = A.currentDecision(st); if (!d || d.who !== G.mySeat() || d.spec.type !== 'targets') return false;
  const g = d.spec.groups[sel.gi]; if (!g) return false;
  const opt = g.options.find(o => o.kind === kind && o.id === id && !blockedByDistinct(d, sel, sel.gi, o));
  if (!opt) return true; // a click on something that isn't a legal choice does nothing while choosing
  toggleTarget(d, sel, opt);
  return true;
}
// Which cards/players are legal right now (used to highlight them on the table)
export function isLegalTarget(kind, id) {
  const sel = ui.get().tsel; if (!sel || !G) return false;
  const d = A.currentDecision(G.state); if (!d || d.spec.type !== 'targets') return false;
  const g = d.spec.groups[sel.gi]; return !!g && g.options.some(o => o.kind === kind && o.id === id);
}
export function isChosenTarget(kind, id) { const sel = ui.get().tsel; return !!sel && sel.tg.some(gr => gr.some(t => t.kind === kind && t.id === id)); }
function blockedByDistinct(d, sel, gi, o) { const g = d.spec.groups[gi]; return g.distinct != null && (sel.tg[g.distinct] || []).some(t => t.kind === o.kind && t.id === o.id); }
function toggleTarget(d, sel, o) {
  const gi = sel.gi; const g = d.spec.groups[gi]; const cur = sel.tg[gi] || [];
  const has = cur.some(t => t.kind === o.kind && t.id === o.id);
  let next = has ? cur.filter(t => !(t.kind === o.kind && t.id === o.id)) : [...cur, { kind: o.kind, id: o.id }];
  if (next.length > g.max) next = next.slice(-g.max);
  const tg = sel.tg.slice(); tg[gi] = next;
  ui.set({ tsel: { ...sel, tg } });
}

export function DecisionPanel({ g, st, me }) {
  G = g;
  const u = useStore(ui);
  const d = A.currentDecision(st);
  const key = d ? d.kind + d.itemId + (d.step || '') + JSON.stringify(st.decision?.answers || []) : '';
  useEffect(() => { ui.set({ tsel: d && d.spec.type === 'targets' && d.who === me ? { key, gi: 0, tg: d.spec.groups.map(() => []) } : null }); }, [key, me]);
  if (!d) return null;
  const who = st.players[d.who]?.name || '?';
  const head = html`<div class="dp-h"><span class="dp-who" style=${{ color: SEAT_COLORS[d.who] }}>${who}</span><b>${d.title ? shortName(d.title) : ''}</b>${d.kind === 'announce' ? html`<small>${{ mode: 'choosing a mode', cost: 'paying a cost', targets: 'choosing targets' }[d.step] || ''}</small>` : html`<small>resolving</small>`}</div>`;
  if (d.who !== me) return html`<div class="decision waiting-on">${head}<div class="dp-wait">Waiting for ${who} to choose${d.spec.private ? '' : ': ' + (d.spec.prompt || (d.spec.groups || []).map(x => x.prompt).join(' · '))}</div></div>`;
  return html`<div class=${'decision dp-mine dp-' + d.spec.type}>${head}<${Body} d=${d} st=${st} me=${me} u=${u} /></div>`;
}

function answer(d, v) {
  if (d.kind === 'announce') {
    if (d.step === 'mode') send({ t: 'announce', id: d.itemId, mode: v });
    else if (d.step === 'cost') send({ t: 'announce', id: d.itemId, cost: v });
    else send({ t: 'announce', id: d.itemId, tg: v });
  } else send({ t: 'choose', v });
  ui.set({ tsel: null, preview: null });
}

function Thumb({ st, iid, on, onClick, dim, label }) {
  const c = st.cards[iid]; if (!c) return null;
  return html`<button data-id=${iid} class=${'dp-card' + (on ? ' on' : '') + (dim ? ' dim' : '')} onClick=${onClick} onMouseEnter=${e => hover(e, { iid, c, d: def(c), peek: true })} onMouseLeave=${() => unhover()}>
    <${CardImg} c=${c} d=${def(c)} /><span>${label || shortName(def(c).name)}</span></button>`;
}

function Body({ d, st, me, u }) {
  const s = d.spec;
  if (s.type === 'mode') return html`<${Modes} d=${d} />`;
  if (s.type === 'targets') return html`<${Targets} d=${d} st=${st} u=${u} />`;
  if (s.type === 'yesno') return html`<div class="dp-q">${s.prompt}</div>${s.show && s.show.length ? html`<div class="dp-cards">${s.show.filter(i => st.cards[i]).map(i => html`<${Thumb} st=${st} iid=${i} on=${false} label=${shortName(def(st.cards[i]).name)} onClick=${() => { }} />`)}</div>` : ''}<div class="dp-btns"><button class="btn primary" onClick=${() => answer(d, true)}>Yes</button><button class="btn" onClick=${() => answer(d, false)}>No</button></div>`;
  if (s.type === 'pick') return html`<div class="dp-q">${s.prompt}</div><div class="dp-btns wrap">${s.options.map(o => html`<button class="btn" onClick=${() => answer(d, o.v)}>${o.label}</button>`)}</div>`;
  if (s.type === 'cards') return html`<${Cards} d=${d} st=${st} />`;
  if (s.type === 'number') return html`<${NumberQ} d=${d} />`;
  if (s.type === 'distribute') return html`<${Distribute} d=${d} st=${st} />`;
  if (s.type === 'arrange') return html`<${Arrange} d=${d} st=${st} />`;
  return html`<div class="dp-q">Unknown choice (${s.type}). Use ⋯ on the stack to resolve it by hand.</div>`;
}

function Modes({ d }) {
  const s = d.spec; const [sel, setSel] = useState([]);
  if (s.max === 1) return html`<div class="dp-q">${s.prompt}</div><div class="dp-modes">${s.options.map(o => html`<button class="btn dp-mode" onClick=${() => answer(d, [o.v])}>${o.label}</button>`)}</div>`;
  const tog = v => setSel(sel.includes(v) ? sel.filter(x => x !== v) : [...sel, v].slice(0, s.max));
  return html`<div class="dp-q">${s.prompt}</div><div class="dp-modes">${s.options.map(o => html`<button class=${'btn dp-mode' + (sel.includes(o.v) ? ' on' : '')} onClick=${() => tog(o.v)}>${sel.includes(o.v) ? '✓ ' : ''}${o.label}</button>`)}</div>
    <div class="dp-btns"><button class="btn primary" disabled=${sel.length < s.min} onClick=${() => answer(d, sel.slice().sort())}>Confirm ${sel.length ? `(${sel.length})` : ''}</button></div>`;
}

function Targets({ d, st, u }) {
  const s = d.spec; const sel = u.tsel; if (!sel) return null;
  const gi = sel.gi; const gr = s.groups[gi];
  const chosen = sel.tg[gi] || [];
  const opts = gr.options.filter(o => !blockedByDistinct(d, sel, gi, o));
  const need = Math.min(gr.min, opts.length);
  const last = gi === s.groups.length - 1;
  const next = () => { if (last) answer(d, sel.tg); else ui.set({ tsel: { ...sel, gi: gi + 1 } }); };
  const skip = () => answer(d, s.groups.map(() => []));
  const label = o => o.kind === 'player' ? st.players[o.id]?.name : o.label;
  const cards = opts.filter(o => o.kind === 'card' || o.kind === 'spell');
  const players = opts.filter(o => o.kind === 'player');
  return html`<div class="dp-q">${gr.prompt}${gr.max > 1 ? html` <small>(${gr.min ? `${gr.min}–` : 'up to '}${gr.max})</small>` : ''}${s.groups.length > 1 ? html` <small>· step ${gi + 1} of ${s.groups.length}</small>` : ''}</div>
    ${!opts.length ? html`<div class="dp-none">No legal choices.</div>` : ''}
    ${players.length ? html`<div class="dp-players">${players.map(o => { const on = chosen.some(t => t.kind === 'player' && t.id === o.id); return html`<button data-p=${o.id} class=${'btn dp-player' + (on ? ' on' : '')} style=${{ '--seat': SEAT_COLORS[o.id] }} onClick=${() => toggleTarget(d, sel, o)}>${on ? '✓ ' : ''}${label(o)}</button>`; })}</div>` : ''}
    ${cards.length ? html`<div class="dp-cards">${cards.map(o => { const on = chosen.some(t => t.kind === o.kind && t.id === o.id); const iid = o.kind === 'spell' ? st.stack.find(x => x.id === o.id)?.iid : o.id; return html`<${Thumb} st=${st} iid=${iid} on=${on} label=${(o.owner != null ? st.players[o.owner]?.name + ' · ' : '') + (o.zone === 'graveyard' ? 'graveyard · ' : o.kind === 'spell' ? 'spell · ' : '') + o.label} onClick=${() => toggleTarget(d, sel, o)} />`; })}</div>` : ''}
    <div class="dp-btns"><span class="hint">Click here or on the table.</span>
      ${gi > 0 ? html`<button class="btn ghost" onClick=${() => ui.set({ tsel: { ...sel, gi: gi - 1 } })}>‹ Back</button>` : ''}
      ${s.optional ? html`<button class="btn ghost" onClick=${skip}>Skip (don't use it)</button>` : ''}
      <button class="btn primary" disabled=${chosen.length < need} onClick=${next}>${last ? 'Confirm targets' : 'Next ›'}</button></div>`;
}

function Cards({ d, st }) {
  const s = d.spec; const [sel, setSel] = useState(s.preselect ? s.preselect.filter(i => s.options.includes(i)) : []);
  const tog = i => { if (s.max === 1) return answer(d, [i]); setSel(sel.includes(i) ? sel.filter(x => x !== i) : [...sel, i].slice(-s.max)); };
  // identical cards in a library search show once, with a count
  let shown = s.options; const counts = {};
  if (s.zone === 'library') { const seen = {}; shown = []; for (const i of s.options) { const n = st.cards[i]?.name; counts[n] = (counts[n] || 0) + 1; if (seen[n] == null || s.max > 1) { if (seen[n] == null) seen[n] = i; if (s.max === 1) shown.push(i); else shown.push(i); } } if (s.max === 1) shown = Object.values(seen); }
  const all = () => setSel(s.options.slice(0, s.max));
  return html`<div class="dp-q">${s.prompt}${s.max > 1 ? html` <small>(${s.min ? `${s.min}–` : 'up to '}${s.max})</small>` : ''}${s.private ? html` <small class="private">only you see these</small>` : ''}</div>
    <div class="dp-cards">${shown.map(i => html`<${Thumb} st=${st} iid=${i} on=${sel.includes(i)} label=${(st.cards[i]?.zone === 'battlefield' ? st.players[st.cards[i].ctrl]?.name + ' · ' : '') + shortName(def(st.cards[i]).name) + (s.zone === 'library' && s.max === 1 && counts[st.cards[i]?.name] > 1 ? ` ×${counts[st.cards[i].name]}` : '')} onClick=${() => tog(i)} />`)}</div>
    <div class="dp-btns">${s.max === 1 ? html`<span class="hint">Click a card to choose it.</span>` : ''}${s.max > 1 ? html`<button class="btn ghost" onClick=${all}>All</button><button class="btn ghost" onClick=${() => setSel([])}>None</button>` : ''}
      ${s.max === 1 && s.min === 0 ? html`<button class="btn" onClick=${() => answer(d, [])}>${s.zone === 'library' ? "Don't take one" : 'None'}</button>` : ''}
      ${s.max > 1 ? html`<button class="btn primary" disabled=${sel.length < s.min} onClick=${() => answer(d, sel)}>${sel.length ? 'Confirm' : s.min ? 'Choose' : 'None'}${sel.length ? ` (${sel.length})` : ''}</button>` : ''}</div>`;
}

function NumberQ({ d }) {
  const s = d.spec; const [n, setN] = useState(s.max);
  return html`<div class="dp-q">${s.prompt}</div><div class="dp-btns"><div class="stepper"><button onClick=${() => setN(Math.max(s.min, n - 1))}>−</button><input type="number" value=${n} min=${s.min} max=${s.max} onInput=${e => setN(Math.max(s.min, Math.min(s.max, +e.target.value || 0)))} /><button onClick=${() => setN(Math.min(s.max, n + 1))}>+</button></div><button class="btn primary" onClick=${() => answer(d, n)}>OK</button></div>`;
}

function Distribute({ d, st }) {
  const s = d.spec; const [v, setV] = useState({});
  const used = Object.values(v).reduce((a, b) => a + b, 0);
  const set = (i, k) => { const cur = v[i] || 0; const nk = Math.max(0, Math.min(k, cur + (s.total - used))); setV({ ...v, [i]: nk }); };
  return html`<div class="dp-q">${s.prompt} <small>(${s.total - used} left)</small></div>
    <div class="dp-dist">${s.options.map(i => html`<div class="dp-drow"><${Thumb} st=${st} iid=${i} label=${(st.players[st.cards[i]?.ctrl]?.name || '') + ' · ' + shortName(def(st.cards[i]).name)} /><div class="stepper"><button onClick=${() => set(i, (v[i] || 0) - 1)}>−</button><input type="number" value=${v[i] || 0} onInput=${e => set(i, +e.target.value || 0)} /><button onClick=${() => set(i, (v[i] || 0) + 1)}>+</button></div></div>`)}</div>
    <div class="dp-btns"><button class="btn ghost" onClick=${() => answer(d, {})}>${s.noneLabel || 'Keep them'}</button><button class="btn primary" onClick=${() => answer(d, v)}>${s.okLabel || 'Move'} ${used}</button></div>`;
}

function Arrange({ d, st }) {
  const s = d.spec; const [order, setOrder] = useState(s.cards); const [dest, setDest] = useState(Object.fromEntries(s.cards.map(i => [i, 'top'])));
  const mv = (i, dl) => { const o = order.slice(); const k = o.indexOf(i); const j = k + dl; if (j < 0 || j >= o.length) return; [o[k], o[j]] = [o[j], o[k]]; setOrder(o); };
  const label = { top: 'Top', bottom: 'Bottom', graveyard: 'Graveyard' };
  const ok = () => { const v = {}; for (const p of s.piles) v[p] = order.filter(i => dest[i] === p); answer(d, v); };
  return html`<div class="dp-q">${s.prompt} <small class="private">only you see these · leftmost = top</small></div>
    <div class="dp-arrange">${order.map((i, k) => html`<div class="dp-acard"><${Thumb} st=${st} iid=${i} />
      <div class="seg small">${s.piles.map(p => html`<button class=${dest[i] === p ? 'on' : ''} onClick=${() => setDest({ ...dest, [i]: p })}>${label[p]}</button>`)}</div>
      ${order.length > 1 ? html`<div class="ord"><button onClick=${() => mv(i, -1)} disabled=${k === 0}>◀</button><button onClick=${() => mv(i, 1)} disabled=${k === order.length - 1}>▶</button></div>` : ''}</div>`)}</div>
    <div class="dp-btns"><button class="btn primary" onClick=${ok}>Done</button></div>`;
}

// A tag for a stack item: whether the site will do it, or it's up to the players.
export function autoTag(st, it) {
  if (!st.auto) return null;
  if (it.scriptError) return html`<span class="tag warn" title=${it.scriptError}>by hand (automation failed)</span>`;
  if (it.sc) { const need = A.announceNeed(st, it); return need ? html`<span class="tag auto pending">needs ${need.step === 'targets' ? 'targets' : need.step}</span>` : html`<span class="tag auto">automatic</span>`; }
  if (it.kind === 'spell' && A.castIsScripted(it.src, def(st.cards[it.iid] || { name: it.src }))) return null; // an ordinary spell: nothing to do by hand
  return html`<span class="tag manual" title="This card isn't automated yet: do what it says with the card menus.">by hand</span>`;
}
