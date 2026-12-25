// "Something's wrong" reporter: notes + screenshot + the full game history, saved for Claude to replay.
import { useState, useEffect } from 'preact/hooks';
import { html, Modal, closeDialog } from './ui_parts.js';
import { net } from './net.js';
import { boardSummary } from './ui_judge.js';
import * as E from './engine.js';

// keep the last JS errors so a report carries them
const errs = [];
if (typeof window !== 'undefined') {
  window.addEventListener('error', e => { errs.push({ ts: Date.now(), msg: String(e.message || e.error), at: `${e.filename || ''}:${e.lineno || ''}` }); if (errs.length > 20) errs.shift(); });
  window.addEventListener('unhandledrejection', e => { errs.push({ ts: Date.now(), msg: 'promise: ' + String(e.reason?.message || e.reason) }); if (errs.length > 20) errs.shift(); });
}

let h2c = null;
async function loadHtml2Canvas() {
  if (h2c) return h2c;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  h2c = window.html2canvas; return h2c;
}
async function screenshot() {
  try {
    const f = await loadHtml2Canvas();
    const canvas = await f(document.body, { useCORS: true, scale: Math.min(1, 1400 / innerWidth), backgroundColor: '#0a1117', logging: false });
    return canvas.toDataURL('image/jpeg', 0.62);
  } catch (e) { return null; }
}

export function ReportDialog({ g, seat }) {
  const [note, setNote] = useState('');
  const [shot, setShot] = useState(true);
  const [state, setState] = useState('idle');
  const submit = async () => {
    setState('sending');
    ui_hide(true); const line = document.querySelector('.tipline'); if (line) line.style.visibility = 'hidden'; // private to this player
    await new Promise(r => setTimeout(r, 250));
    const img = shot ? await screenshot() : null;
    ui_hide(false); if (line) line.style.visibility = '';
    const st = g.state;
    const rep = {
      ts: Date.now(), gameId: g.id, gameName: g.meta?.name || '', by: st.players[seat]?.name || net.me()?.name || '?', seat,
      note: note.trim(), url: location.href, ua: navigator.userAgent, viewport: `${innerWidth}x${innerHeight}`,
      turn: st.turn.n, step: st.turn.step, active: st.players[st.turn.active]?.name || '', actionCount: g.actions.length,
      actions: JSON.stringify(g.actions), board: boardSummary(st, note), log: st.log.slice(-80).map(l => l.msg).join('\n'),
      errors: JSON.stringify(errs.slice(-20)), screenshot: img || '',
    };
    try { await net.fileReport(rep); setState('sent'); setTimeout(closeDialog, 1400); }
    catch (e) { setState('error:' + e.message); }
  };
  return html`<${Modal} title="Report a problem" onClose=${closeDialog}>
    ${state === 'sent' ? html`<p>Saved. Claude can replay the game up to this moment from the report.</p>` : html`
      <p class="hint">Say what you expected and what happened instead. The report saves a screenshot, the whole game history and the current board, so it can be replayed exactly.</p>
      <textarea class="report-note" rows="5" placeholder="e.g. Tidus's trigger moved the counter to the wrong creature" value=${note} onInput=${e => setNote(e.target.value)} autofocus></textarea>
      <label class="chk"><input type="checkbox" checked=${shot} onChange=${e => setShot(e.target.checked)} /> Include a screenshot of the table</label>
      ${state.startsWith('error') ? html`<p class="warn">Couldn't save: ${state.slice(6)}</p>` : ''}
      <div class="actions"><button class="btn" onClick=${closeDialog}>Cancel</button><button class="btn primary" disabled=${state === 'sending' || !note.trim()} onClick=${submit}>${state === 'sending' ? 'Saving…' : 'Save report'}</button></div>`}
  </${Modal}>`;
}
function ui_hide(v) { const el = document.querySelector('.modal-bg'); if (el) el.style.visibility = v ? 'hidden' : ''; }

export function ReportsList() {
  const [list, setList] = useState([]); const [view, setView] = useState(null);
  useEffect(() => net.watchReports(setList), []);
  return html`<div class="reports">
    ${list.length ? '' : html`<p class="hint">No problem reports yet.</p>`}
    ${list.map(r => html`<div class="rep-row">
      <div><b>${new Date(r.ts).toLocaleString()}</b> · ${r.by} · ${r.gameName} · turn ${r.turn} (${E.STEP_LABEL[r.step] || r.step})</div>
      <div class="rep-note">${r.note}</div>
      <div class="row">${r.screenshot ? html`<button class="btn small" onClick=${() => setView(r)}>Screenshot</button>` : ''}<button class="btn small ghost" onClick=${() => net.deleteReport(r.id)}>Delete</button></div>
    </div>`)}
    ${view ? html`<div class="modal-bg" onClick=${() => setView(null)}><img class="rep-shot" src=${view.screenshot} /></div>` : ''}
  </div>`;
}
