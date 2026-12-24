// Shared rules-judge panel: anyone asks, everyone sees the question and Claude's ruling.
import { useState, useEffect, useRef } from 'preact/hooks';
import { html, SEAT_COLORS } from './ui_parts.js';
import { def, DB, shortName } from './cards.js';
import * as E from './engine.js';
import { net } from './net.js';

const MODEL = 'claude-haiku-5-5';
const SYSTEM = `You are the rules judge for a casual Magic: The Gathering Commander game (two to four players, sometimes including computer-controlled seats) among friends, played on a private web table with eight Commander precon decks: four Final Fantasy and four Warhammer 40,000. Some games use Planechase; if so, the current plane is listed in the board state. Players ask quick mechanics questions mid-game.
Give a clear ruling in plain language: lead with the answer, then a short why. Keep it to 2-6 sentences. Cite a Comprehensive Rules number only when it settles a dispute. If the answer depends on something the board state doesn't show, say exactly what it depends on. Use the card text provided (it is current Oracle text). Commander basics: 40 starting life, 21 combat damage from a single commander eliminates a player, commander tax is {2} per previous cast from the command zone, the first mulligan in multiplayer is free.`;

export function boardSummary(st, question) {
  const L = [];
  const nm = c => def(c).name;
  L.push(`Turn ${st.turn.n}. Active player: ${st.players[st.turn.active]?.name}. Step: ${E.STEP_LABEL[st.turn.step] || st.turn.step}.`);
  if (st.planes?.cur && st.cards[st.planes.cur]) { const pd = def(st.cards[st.planes.cur]); L.push(`Planechase is on. Current plane: ${pd.name} (${pd.type}): ${(pd.text || '').replace(/\n/g, ' ')}`); }
  if (st.stack.length) { L.push('Stack (top first):'); st.stack.slice().reverse().forEach(s => L.push(`- ${st.players[s.ctrl]?.name}'s ${s.kind}: ${s.label || s.src}${s.why ? ` (${s.why})` : ''}${s.x != null ? ` X=${s.x}` : ''}`)); }
  if (st.combat && Object.keys(st.combat.attackers).length) {
    L.push('Combat: ' + Object.entries(st.combat.attackers).map(([a, d]) => `${shortName(nm(st.cards[a]))} attacking ${st.players[d]?.name}`).join('; '));
    const b = Object.entries(st.combat.blocks || {}); if (b.length) L.push('Blocks: ' + b.map(([x, y]) => `${shortName(nm(st.cards[x]))} blocks ${shortName(nm(st.cards[y]))}`).join('; '));
  }
  const names = new Set();
  st.players.forEach((p, i) => {
    const cmd = Object.entries(p.cmdDmg).filter(([, v]) => v).map(([s, v]) => `${shortName(nm(st.cards[s] || { name: '?' }))} ${v}`).join(', ');
    L.push(`\n${p.name} (${p.deck}, commander ${p.commander})${p.lost ? ' — OUT: ' + p.why : ''}: life ${p.life}${p.poison ? `, poison ${p.poison}` : ''}${cmd ? `, commander damage taken: ${cmd}` : ''}${p.monarch ? ', is the monarch' : ''}; hand ${st.z[i].hand.length}, library ${st.z[i].library.length}.`);
    const bf = st.bf.map(a => st.cards[a]).filter(c => c.ctrl === i);
    if (bf.length) L.push('  Battlefield: ' + bf.map(c => {
      names.add(nm(c)); const bits = [];
      if (E.isCreature(st, c)) bits.push(E.pt(st, c).join('/'));
      if (c.tapped) bits.push('tapped'); if (c.token) bits.push('token');
      const cn = Object.entries(c.counters || {}).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`); if (cn.length) bits.push(cn.join(', '));
      if (c.attachedTo && st.cards[c.attachedTo]) bits.push('attached to ' + shortName(nm(st.cards[c.attachedTo])));
      if (c.damage) bits.push(c.damage + ' damage');
      return nm(c) + (bits.length ? ` [${bits.join('; ')}]` : '');
    }).join(', '));
    const gy = st.z[i].graveyard.slice(-15).map(x => nm(st.cards[x])); if (gy.length) L.push('  Graveyard (recent): ' + gy.join(', '));
    const ex = st.z[i].exile.filter(x => !st.cards[x].exiledFaceDown).map(x => nm(st.cards[x])); if (ex.length) L.push('  Exile: ' + ex.join(', '));
    st.z[i].command.forEach(x => L.push(`  Command zone: ${nm(st.cards[x])} (cast ${p.tax[x] || 0} times)`));
  });
  st.stack.forEach(s => s.src && names.add(s.src));
  const q = (question || '').toLowerCase();
  for (const n of Object.keys(DB.cards)) { const s = shortName(n).toLowerCase(); if (s.length > 3 ? q.includes(s) : q.includes(n.toLowerCase())) names.add(n); }
  const texts = [...names].filter(n => DB.cards[n] || DB.tokens[n]).map(n => { const d = DB.cards[n] || Object.values(DB.tokens).find(t => t.name === n); return `${n} (${d.type}${d.power != null ? `, ${d.power}/${d.toughness}` : ''}): ${(d.text || '').replace(/\n/g, ' / ')}`; });
  const recent = st.log.slice(-25).map(l => l.msg);
  return `BOARD STATE\n${L.join('\n')}\n\nCARD TEXT\n${texts.join('\n').slice(0, 14000)}\n\nRECENT LOG\n${recent.join('\n')}`;
}

export async function callClaude(apiKey, { model, max_tokens, system, content }) {
  const stop = new AbortController(); const t = setTimeout(() => stop.abort(), 80000);
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: stop.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens, system, messages: [{ role: 'user', content }] }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j?.error?.message || res.status);
    return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  } catch (e) { throw e.name === 'AbortError' ? new Error('it took too long.') : e; } finally { clearTimeout(t); }
}

export async function askClaude(g, question, seat) {
  const st = g.state;
  const key = await g.judgeAsk({ q: question, by: st.players[seat]?.name || net.me().name, seat });
  const apiKey = await net.getSecret('anthropicKey');
  if (!apiKey) { await net.answerJudge(g.id, key, { status: 'error', a: 'No API key yet. Joel adds it on the Players page.' }); return; }
  try {
    const text = await callClaude(apiKey, { model: MODEL, max_tokens: 700, system: SYSTEM, content: `${boardSummary(st, question)}\n\nQUESTION from ${st.players[seat]?.name}:\n${question}` });
    await net.answerJudge(g.id, key, { status: 'done', a: text || '(no answer)' });
  } catch (e) {
    await net.answerJudge(g.id, key, { status: 'error', a: 'The judge could not answer: ' + e.message });
  }
}

export function JudgePanel({ g, st, me, onClose }) {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState('');
  const ref = useRef();
  useEffect(() => net.watchJudge(g.id, setItems), [g.id]);
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [items.length, items[items.length - 1]?.status]);
  const ask = () => { const t = q.trim(); if (!t) return; setQ(''); askClaude(g, t, me); };
  return html`<aside class="judge">
    <div class="judge-h"><b>⚖ Rules judge</b><small>Claude Haiku · everyone sees this</small><button class="iconbtn" onClick=${onClose}>✕</button></div>
    <div class="judge-b" ref=${ref}>
      ${!items.length ? html`<p class="hint">Ask a quick mechanics question, e.g. “Does Tidus’s counter move happen before blockers?” Claude sees the current board, the stack and the card text.</p>` : ''}
      ${items.map(it => html`<div class="jq">
        <div class="jq-q"><span class="dot" style=${{ background: SEAT_COLORS[it.seat] || '#999' }}></span><b>${it.by}:</b> ${it.q}</div>
        <div class=${'jq-a ' + it.status}>${it.status === 'pending' && Date.now() - (it.ts || 0) > 90000 ? html`<i>No answer came back (the page that asked may have closed).</i> <button class="btn small" onClick=${() => { net.answerJudge(g.id, it.key, { status: 'error', a: 'No answer came back.' }); askClaude(g, it.q, me); }}>Ask again</button>` : it.status === 'pending' ? html`<i>Claude is thinking…</i>` : (it.a || '').split('\n').filter(Boolean).map(p => html`<p>${p}</p>`)}</div>
      </div>`)}
    </div>
    <div class="judge-in"><textarea rows="2" placeholder="Ask the judge…" value=${q} onInput=${e => setQ(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(); } }}></textarea><button class="btn primary" disabled=${!q.trim()} onClick=${ask}>Ask</button></div>
  </aside>`;
}
