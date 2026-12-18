// At-a-glance ability icons for creatures on the battlefield. Icons show what the creature has right now
// (printed, from equipment, from other permanents, or until end of turn); borrowed ones are drawn in gold.
import { h } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import htm from 'htm';
import { def, shortName, keywords, grantsFromAttachment, printedUnblockable } from './cards.js';
import * as E from './engine.js';
const html = htm.bind(h);

// 16×16 glyphs, drawn for this app.
const P = {
  flying: 'M1 12.5C4.5 12.8 7.4 10.8 9.2 6.8 10.3 4.4 12.2 2.3 15.2 1c-.6 3.2-1.9 5.4-3.6 7h2.1c-1.2 2-3.1 3.2-5.3 3.4l1.9.9C8.2 13.8 4.8 14.4 1 12.5z',
  reach: 'M1.5 1.5h13v2.2h-13zM8 5l4.6 5H9.6v5H6.4v-5H3.4z',
  menace: 'M8 7.2a3.9 3.9 0 1 1 0 7.8 3.9 3.9 0 1 1 0-7.8zM2.8 1c-.2 3.6 1 6 3.4 7.2L5 9.5C2.3 8.3 1.2 5.2 2.8 1zM13.2 1c.2 3.6-1 6-3.4 7.2L11 9.5c2.7-1.2 3.8-4.3 2.2-8.5z',
  unblockable: 'M6.6 1h2.2v4.4H6.6zM6.6 10.6h2.2V15H6.6zM1 6.9h9.4V4.4L15 8l-4.6 3.6V9.1H1z',
  deathtouch: 'M8 1C4.3 1 2 3.5 2 6.8c0 1.9.8 3.3 2 4.1V14h2v-1.6h1.1V14h1.8v-1.6H10V14h2v-3.1c1.2-.8 2-2.2 2-4.1C14 3.5 11.7 1 8 1zM5.6 5.6a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 1 1 0-3.2zM10.4 5.6a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 1 1 0-3.2z',
  sword: 'M15 1l-.4 3.1-7 7-2.7-2.7 7-7zM2.6 8.3l1.2-1.2 5.1 5.1-1.2 1.2-1.3-1.3-2.6 2.6c-.5.5-1.3.5-1.8 0s-.5-1.3 0-1.8l2.6-2.6z',
  trample: 'M8 6.9c2.5 0 4.4 1.8 4.4 4.1S10.7 15 8 15s-4.4-1.7-4.4-4 1.9-4.1 4.4-4.1zM3.3 3.6a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 1 1 0-3.5zM6.4 1.2a1.85 1.85 0 1 1 0 3.7 1.85 1.85 0 1 1 0-3.7zM9.6 1.2a1.85 1.85 0 1 1 0 3.7 1.85 1.85 0 1 1 0-3.7zM12.7 3.6a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 1 1 0-3.5z',
  lifelink: 'M8 14.6 2.3 8.9C.6 7.2.6 4.4 2.4 2.9 4 1.6 6.4 1.9 7.6 3.5l.4.5.4-.5c1.2-1.6 3.6-1.9 5.2-.6 1.8 1.5 1.8 4.3.1 6z',
  vigilance: 'M8 3C4 3 1.5 6 .5 8c1 2 3.5 5 7.5 5s6.5-3 7.5-5C14.5 6 12 3 8 3zm0 2a3 3 0 1 1 0 6 3 3 0 1 1 0-6zm0 1.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6z',
  shield: 'M8 1l6 2.1v4.4c0 3.6-2.5 6.2-6 7.5-3.5-1.3-6-3.9-6-7.5V3.1z',
  shroud: 'M8 1l6 2.1v4.4c0 3.6-2.5 6.2-6 7.5-3.5-1.3-6-3.9-6-7.5V3.1zm0 2.1L4 4.5v3c0 2.4 1.5 4.3 4 5.4 2.5-1.1 4-3 4-5.4v-3z',
  indestructible: 'M4.2 2h7.6L15 6.1 8 15 1 6.1z',
  sick: 'M3 1h10v1.8c0 2.6-1.9 4.1-3.6 5.2 1.7 1.1 3.6 2.6 3.6 5.2V15H3v-1.8c0-2.6 1.9-4.1 3.6-5.2C4.9 6.9 3 5.4 3 2.8zm2 1.6v.4c0 1.4 1.3 2.6 3 3.6 1.7-1 3-2.2 3-3.6v-.4z',
};
function Glyph({ k, n }) {
  if (k === 'double strike') return html`<svg viewBox="0 0 16 16"><path d=${P.sword} /><path d=${P.sword} transform="matrix(-1 0 0 1 16 0)" /></svg>`;
  if (k === 'first strike') return html`<svg viewBox="0 0 16 16"><path d=${P.sword} /></svg>`;
  if (k === 'hexproof') return html`<svg viewBox="0 0 16 16"><path d=${P.shield} /></svg>`;
  if (k === 'goaded') return html`<svg viewBox="0 0 16 16"><path d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zm0 2a5 5 0 1 0 0 10A5 5 0 0 0 8 3zm0 2.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6z" fill-rule="evenodd" /></svg>`;
  if (k === 'protection') return html`<svg viewBox="0 0 16 16"><path d=${P.shield} /><path d="M7 4.2h2v2.6h2.6v2H9v2.6H7V8.8H4.4v-2H7z" fill="#11151f" /></svg>`;
  if (k === 'ward') return html`<svg viewBox="0 0 16 16"><path d=${P.shield} /><text x="8" y="11.2" text-anchor="middle" font-size="8.5" font-weight="800" fill="#11151f" font-family="system-ui,sans-serif">${n || ''}</text></svg>`;
  return html`<svg viewBox="0 0 16 16"><path d=${P[k]} fill-rule="evenodd" /></svg>`;
}

// Display order: who can block what, then combat math, then protection.
const ORDER = ['flying', 'reach', 'menace', 'unblockable', 'deathtouch', 'double strike', 'first strike', 'trample', 'lifelink', 'vigilance', 'shroud', 'hexproof', 'ward', 'protection', 'indestructible', 'goaded'];
export const KW_NAME = { goaded: 'Goaded', protection: 'Protection', flying: 'Flying', reach: 'Reach', menace: 'Menace', unblockable: "Can't be blocked", deathtouch: 'Deathtouch', 'double strike': 'Double strike', 'first strike': 'First strike', trample: 'Trample', lifelink: 'Lifelink', vigilance: 'Vigilance', shroud: 'Shroud', hexproof: 'Hexproof', ward: 'Ward', indestructible: 'Indestructible', sick: 'Summoning sick' };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WARD_RE = /(?:^|, )[Ww]ard \{(\d+)\}/m;

// Where a borrowed ability comes from, as best the table can tell (for the hover card).
function sourceOf(st, c, k) {
  const word = k === 'unblockable' ? "can't be blocked" : k;
  const re = new RegExp('\\b' + esc(word) + '\\b', 'i');
  for (const a of st.bf) { const e = st.cards[a]; if (e && e.attachedTo === c.iid && (grantsFromAttachment(def(e)).kw.includes(k) || re.test(def(e).text || ''))) return shortName(def(e).name); }
  for (const m of c.mods || []) if (m.whileSrc && (m.whileKw || []).includes(k) && st.cards[m.whileSrc]) return shortName(def(st.cards[m.whileSrc]).name);
  if ((c.eot || []).some(m => (m.kw || []).includes(k))) return 'this turn';
  for (const a of st.bf) { const e = st.cards[a]; if (!e || e.iid === c.iid || e.ctrl !== c.ctrl) continue; const t = def(e).text || ''; if (/\b(?:have|has|gain|gains)\b/.test(t) && re.test(t)) return shortName(def(e).name); }
  return '';
}

// A keyword the card's own text gives it some of the time (Cid has flying on your turn, Kefka is indestructible on your turn)
// is its own, not borrowed. Lines that hand the keyword to other creatures don't count.
function selfKw(d, k) {
  if (k === 'protection' || k === 'sick') return false;
  const re = new RegExp('\\b' + esc(k) + '\\b', 'i');
  return (d.text || '').replace(/"[^"]*"/g, '').split('\n').some(l => re.test(l) && !/creatures you control|other creature|equipped creature|enchanted creature|target creature|creature tokens|each creature|all creatures/i.test(l));
}
// The icons a creature should show right now: [{ k, label, granted, n?, src? }]
export function kwIcons(st, c, withSource = false) {
  if (!c || c.zone !== 'battlefield' || !E.isCreature(st, c)) return [];
  const d = def(c); const now = E.kwOf(st, c); const printed = keywords(d);
  if (printedUnblockable(d)) { now.add('unblockable'); printed.add('unblockable'); }
  const wm = (d.text || '').match(WARD_RE); const wardN = wm ? +wm[1] : 0;
  if (wardN) { now.add('ward'); printed.add('ward'); }
  const out = [];
  if (c.sick && !now.has('haste') && st.turn.active === c.ctrl && st.phase === 'play') out.push({ k: 'sick', label: KW_NAME.sick, granted: false });
  if (E.isGoaded(st, c)) now.add('goaded');
  for (const k of ORDER) {
    if (!now.has(k)) continue;
    if (k === 'first strike' && now.has('double strike')) continue;
    if (k === 'hexproof' && now.has('shroud')) continue;
    const granted = !printed.has(k) && !selfKw(d, k);
    const prot = k === 'protection' ? E.protectionOf(st, c) : null;
    if (k === 'goaded') { const by = E.goaders(st, c).filter(x => x != null).map(x => st.players[x]?.name); out.push({ k, label: by.length ? `Goaded by ${by.join(', ')}` : 'Goaded', granted: true }); continue; }
    out.push({ k, label: prot ? `Protection from ${prot.label}` : KW_NAME[k] + (k === 'ward' ? ` {${wardN}}` : ''), granted: prot ? !!prot.all : granted, n: k === 'ward' ? wardN : undefined, src: granted && withSource ? sourceOf(st, c, k) : undefined });
  }
  return out;
}

const MAX = { xs: 2, s: 4, m: 5, l: 7 };
export function KwStrip({ st, c, size = 'm', labelled, icons }) {
  icons = icons || kwIcons(st, c);
  if (!icons.length) return null;
  let max = MAX[size] || 5; if (c.tapped) max = Math.min(max, 3);
  const shown = icons.length > max ? icons.slice(0, max - 1) : icons;
  const rest = icons.slice(shown.length);
  return html`<div class=${'kws' + (labelled ? ' under-label' : '') + (c.isCmd && c.tapped ? ' past-star' : '')}>
    ${shown.map(i => html`<span class=${'kw' + (i.granted ? ' granted' : '') + (i.k === 'sick' ? ' sick' : '')} title=${i.label}><${Glyph} k=${i.k} n=${i.n} /></span>`)}
    ${rest.length ? html`<span class="kw more" title=${rest.map(i => i.label).join(', ')}>+${rest.length}</span>` : ''}
  </div>`;
}

// One row per icon for the hover card, so the icons explain themselves.
export function KwLegend({ st, c }) {
  const icons = kwIcons(st, c, true);
  if (!icons.length) return null;
  return html`<div class="kw-legend">${icons.map(i => html`<span class="kwl"><span class=${'kw' + (i.granted ? ' granted' : '') + (i.k === 'sick' ? ' sick' : '')}><${Glyph} k=${i.k} n=${i.n} /></span><span>${i.k === 'sick' ? "Summoning sick (can't attack or tap yet)" : i.label}${i.granted ? html`<em>${i.src ? (i.src === 'this turn' ? ' · this turn' : ' · from ' + i.src) : ' · granted'}</em>` : ''}</span></span>`)}</div>`;
}

// The full key: a button by the hand that opens a list of every icon and what it means.
const MEANING = [
  ['flying', 'Flying', 'Only creatures with flying or reach can block it.'],
  ['reach', 'Reach', 'Can block creatures with flying.'],
  ['menace', 'Menace', 'Has to be blocked by two or more creatures.'],
  ['unblockable', "Can't be blocked", 'Nothing can block it.'],
  ['deathtouch', 'Deathtouch', 'Any damage it deals to a creature destroys that creature.'],
  ['first strike', 'First strike', 'Deals combat damage before creatures without it.'],
  ['double strike', 'Double strike', 'Deals combat damage twice: with first strikers, then again normally.'],
  ['trample', 'Trample', 'Combat damage beyond what kills its blockers goes to the player.'],
  ['lifelink', 'Lifelink', 'Damage it deals also gains its controller that much life.'],
  ['vigilance', 'Vigilance', "Attacking doesn't tap it, so it can still block."],
  ['hexproof', 'Hexproof', "Opponents' spells and abilities can't target it."],
  ['shroud', 'Shroud', "No spell or ability can target it, even its controller's."],
  ['ward', 'Ward {N}', "When an opponent targets it, their spell or ability is countered unless they pay {N}."],
  ['protection', 'Protection', "Can't be blocked, targeted, damaged, enchanted or equipped by what it's protected from (hover the card to see what)."],
  ['indestructible', 'Indestructible', "Damage and \"destroy\" effects don't kill it."],
  ['goaded', 'Goaded', 'Attacks each combat if able, and attacks a player other than the one who goaded it if it can.'],
  ['sick', 'Summoning sick', "Came under your control this turn: can't attack or use {T} abilities yet."],
];
export function KwKeyButton() {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const close = e => { if (!e.target.closest || !e.target.closest('.kw-key')) setOpen(false); }; const esc = e => { if (e.key === 'Escape') setOpen(false); }; setTimeout(() => document.addEventListener('click', close), 0); document.addEventListener('keydown', esc); return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', esc); }; }, [open]);
  return html`<div class="kw-key">
    <button class="kw-key-btn" onClick=${e => { e.stopPropagation(); setOpen(!open); }} title="What the little icons on creatures mean">
      <span class="kw"><${Glyph} k="flying" /></span><span class="kw"><${Glyph} k="deathtouch" /></span><span class="kw"><${Glyph} k="trample" /></span> Icon key
    </button>
    ${open ? html`<div class="kw-key-panel" onClick=${e => e.stopPropagation()}>
      <div class="kw-key-head"><b>Icon key</b><button class="x" onClick=${() => setOpen(false)}>×</button></div>
      ${MEANING.map(([k, name, what]) => html`<div class="kw-key-row"><span class=${'kw' + (k === 'sick' ? ' sick' : '')}><${Glyph} k=${k} n=${k === 'ward' ? 2 : undefined} /></span><div><b>${name}</b><span>${what}</span></div></div>`)}
      <div class="kw-key-row"><span class="kw granted"><${Glyph} k="trample" /></span><div><b>Gold ring</b><span>Borrowed: it comes from another card (equipment, another creature, or an effect this turn). Hover the creature to see where from.</span></div></div>
    </div>` : ''}
  </div>`;
}
