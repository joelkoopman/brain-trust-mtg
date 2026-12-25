// App shell: sign-in, lobby, seating, records, admin.
import { render } from 'preact';
import { useState, useEffect, useMemo } from 'preact/hooks';
import { html, Modal, SEAT_COLORS, DECK_ACCENT, CardImg, deckSeries } from './ui_parts.js';
import { setDB, DB, legalCommanders, shortName } from './cards.js';
import { initNet, net } from './net.js';
import { GameController, ui, useStore, rand32 } from './store.js';
import { GameView } from './ui_table.js';
import { getG } from './ui_dialogs.js';
import { suggestions } from './ui_helper.js';
import { APP_NAME } from './config.js';
import { ReportsList } from './ui_report.js';
import * as Eng from './engine.js';
import * as Auto from './auto.js';

function route() { const h = location.hash.replace(/^#/, ''); if (h.startsWith('g-')) return { view: 'game', id: h.slice(2) }; if (h === 'records') return { view: 'records' }; if (h === 'admin') return { view: 'admin' }; return { view: 'lobby' }; }

function App() {
  const [user, setUser] = useState(undefined);
  const [r, setR] = useState(route());
  useEffect(() => net.onUser(setUser), []);
  useEffect(() => { const f = () => setR(route()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  if (user === undefined) return html`<div class="loading">Loading…</div>`;
  if (!user) return html`<${SignIn} />`;
  if (!user.allowed && user.checkFailed) return html`<div class="center-screen"><div class="card-box"><h1>${APP_NAME}</h1><p>Signed in as <b>${user.email}</b>, but the site couldn't reach the server to check the guest list.</p><p class="hint">Check your connection and reload the page.</p><button class="btn" onClick=${() => location.reload()}>Reload</button></div></div>`;
  if (!user.allowed) return html`<div class="center-screen"><div class="card-box"><h1>${APP_NAME}</h1><p>Signed in as <b>${user.email}</b>, but this account isn't on the guest list yet.</p><p class="hint">Ask Joel to add this email.</p><button class="btn" onClick=${() => net.signOut()}>Sign out</button></div></div>`;
  if (r.view === 'game') return html`<${GameRoute} id=${r.id} user=${user} />`;
  return html`<div class="shell"><${Header} user=${user} view=${r.view} />${r.view === 'records' ? html`<${Records} />` : r.view === 'admin' && user.admin ? html`<${Admin} />` : html`<${Lobby} user=${user} />`}</div>`;
}

function SignIn() {
  const [err, setErr] = useState('');
  return html`<div class="center-screen"><div class="card-box hero">
    <div class="crest">♛</div><h1>${APP_NAME}</h1><p>The table for our Commander nights.</p>
    <button class="btn big primary" onClick=${() => net.signIn().catch(e => setErr(e.message))}>Sign in with Google</button>
    ${err ? html`<p class="warn">${err}</p>` : ''}
  </div></div>`;
}

function Header({ user, view }) {
  const [editing, setEditing] = useState(false); const [name, setName] = useState(user.name);
  return html`<header class="shell-h">
    <a class="brand" href="#">♛ ${APP_NAME}</a>
    <nav><a class=${view === 'lobby' ? 'on' : ''} href="#">Tables</a><a class=${view === 'records' ? 'on' : ''} href="#records">Records</a>${user.admin ? html`<a class=${view === 'admin' ? 'on' : ''} href="#admin">Players & reports</a>` : ''}</nav>
    <div class="who">${editing ? html`<input value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') { net.setMyName(name); setEditing(false); } }} />` : html`<span title="Click to change your display name" onClick=${() => setEditing(true)}>${user.name}</span>`}<button class="btn small ghost" onClick=${() => net.signOut()}>Sign out</button></div>
  </header>`;
}

function Lobby({ user }) {
  const [games, setGames] = useState([]);
  const [name, setName] = useState('');
  useEffect(() => net.watchGames(setGames), []);
  const create = async () => { const id = await net.createGame(name || defaultName()); location.hash = 'g-' + id; };
  return html`<main class="lobby">
    <section class="newgame">
      <h2>Start a table</h2>
      <div class="row"><input placeholder=${defaultName()} value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => e.key === 'Enter' && create()} /><button class="btn primary" onClick=${create}>Create</button></div>
      <p class="hint">Everyone opens the same table, sits down, and picks a deck. Any number of players can use the same deck.</p>
    </section>
    <section class="decks">${Object.values(DB.decks).map(d => html`<div class="deck-tile" style=${{ '--accent': DECK_ACCENT[d.name] }}>
      <img src=${DB.cards[d.commander]?.art} alt="" /><div><b>${d.name}</b><small>${d.game} · ${shortName(d.commander)}</small></div></div>`)}</section>
    <section class="games"><h2>Tables</h2>
      ${games.length ? '' : html`<p class="hint">No tables yet.</p>`}
      ${games.map(g => html`<a class="game-row" href=${'#g-' + g.id}>
        <b>${g.name}</b><span class=${'status ' + g.status}>${{ lobby: 'Seating', playing: 'In progress', over: 'Finished' }[g.status] || g.status}</span>
        <span>${g.players || ''}</span><span>${g.status === 'over' && g.winnerName ? '♛ ' + g.winnerName : ''}</span><small>${new Date(g.created).toLocaleDateString()}</small>
        <button class="btn small ghost" title="Delete this table for everyone" onClick=${e => { e.preventDefault(); e.stopPropagation(); if (confirm(g.status === 'playing' ? 'Delete this table? The game in progress is lost for everyone.' : 'Delete this table?')) net.deleteGame(g.id); }}>Delete</button>
      </a>`)}
    </section>
  </main>`;
}
const defaultName = () => 'Game night ' + new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function GameRoute({ id, user }) {
  const g = useMemo(() => new GameController(id), [id]);
  useEffect(() => () => g.close(), [g]);
  const { meta, st } = useStore(g.store);
  useEffect(() => { if (meta && meta.status !== 'lobby') net.setPresence(id, g.mySeat()).catch(() => { }); }, [meta?.status]);
  useEffect(() => () => { net.clearPresence(id).catch(() => { }); }, [id]);
  const leave = () => { location.hash = ''; };
  if (meta === undefined) return html`<div class="loading">Opening table…</div>`;
  if (!meta) return html`<div class="center-screen"><div class="card-box"><p>That table doesn't exist anymore.</p><a class="btn" href="#">Back</a></div></div>`;
  if (meta.status !== 'lobby' && !st.players.length) return html`<div class="loading">Dealing…</div>`;
  if (meta.status === 'lobby') return html`<div class="shell"><${Header} user=${user} view="game" /><${Seating} g=${g} meta=${meta} user=${user} /></div>`;
  return html`<${GameView} g=${g} onLeave=${leave} />`;
}

function Seating({ g, meta, user }) {
  const seats = meta.seats || {};
  const local = net.isLocal();
  const taken = Object.entries(seats).filter(([, s]) => s);
  const mine = taken.filter(([, s]) => s.uid === user.uid);
  // computers are named after their commander, so the log is easy to follow; a name you type yourself is kept
  const botName = (cmd, i) => { const used = new Set(taken.filter(([k, x]) => +k !== i).map(([, x]) => x.name)); let nm = shortName(cmd).split(/ (?:the|of|with) /)[0]; if (nm.length > 14) nm = nm.split(' ').slice(-2).join(' '); if (nm.length > 14) nm = nm.split(' ').pop(); const base = `${nm} (CPU)`; let k = 1; while (used.has(k === 1 ? base : base.replace(')', ` ${k})`))) k++; return k === 1 ? base : base.replace(')', ` ${k})`); };
  const reName = (s, i, cmd) => s.bot && (/\(CPU(?: \d)?\)$/.test(s.name) || /^Computer(?: \d)?$/.test(s.name)) ? { name: botName(cmd, i) } : {};
  const addBot = (i) => { const deck = Object.keys(DB.decks)[(i + 4) % Object.keys(DB.decks).length]; const cmd = DB.decks[deck].commander; net.setSeat(g.id, i, { bot: true, uid: 'bot-' + i, name: botName(cmd, i), style: 'normal', deck, commander: cmd }); };
  const sit = (i) => { const deck = Object.keys(DB.decks)[i % 4]; net.setSeat(g.id, i, { uid: user.uid, name: local ? ['Joel', 'Sam', 'Alex', 'Pat'][i] : user.name, deck, commander: DB.decks[deck].commander }); };
  const [dealing, setDealing] = useState(false);
  const start = async () => {
    if (dealing || g.state.players.length || g.actions.length) return; setDealing(true);
    const list = Object.keys(seats).sort().map(k => seats[k]).filter(Boolean);
    const first = rand32() % list.length;
    await g.send({ t: 'setup', p: 0, seats: list.map(s => ({ uid: s.uid, name: s.name, deck: s.deck, commander: s.commander, ...(s.bot ? { bot: true, style: s.style || 'normal' } : {}) })), seed: rand32(), first, auto: meta.auto !== false, quick: true, planechase: !!meta.planechase });
    await net.setMeta(g.id, { status: 'playing', startedAt: Date.now(), players: list.map(s => s.name).join(', '), botsPaused: false, botsWhy: '' });
  };
  return html`<main class="seating">
    <div class="seating-h"><a href="#" class="btn ghost small">‹ Tables</a><h2>${meta.name}</h2><span class="hint">Share this page's link with the others. Up to 4 seats.</span></div>
    <div class="seats">${[0, 1, 2, 3].map(i => { const s = seats[i]; const isMine = s && (s.uid === user.uid || (s.bot && (mine.length > 0 || local))); const deck = s && DB.decks[s.deck];
      return html`<div class=${'seat-card' + (s ? ' filled' : '')} style=${{ '--accent': deck ? DECK_ACCENT[deck.name] : '#555', '--seat': SEAT_COLORS[i] }}>
        ${s ? html`
          <div class="sc-art"><img src=${DB.cards[s.commander]?.art} alt="" /></div>
          <div class="sc-body">
            <div class="sc-name"><i class="dot" style=${{ background: SEAT_COLORS[i] }}></i>${isMine && (local || s.bot) ? html`<input value=${s.name} onInput=${e => net.setSeat(g.id, i, { ...s, name: e.target.value })} />` : s.name}${s.bot ? html`<span class="bot-tag" title="Played by the site">computer</span>` : ''}</div>
            ${isMine ? html`
              <label>Deck<select value=${s.deck} onChange=${e => { const d = e.target.value; net.setSeat(g.id, i, { ...s, deck: d, commander: DB.decks[d].commander, ...reName(s, i, DB.decks[d].commander) }); }}>${[...new Set(Object.values(DB.decks).map(deckSeries))].map(ser => html`<optgroup label=${ser}>${Object.keys(DB.decks).filter(d => deckSeries(DB.decks[d]) === ser).map(d => html`<option value=${d} selected=${d === s.deck}>${d}</option>`)}</optgroup>`)}</select></label>
              <label>Commander<select value=${s.commander} onChange=${e => net.setSeat(g.id, i, { ...s, commander: e.target.value, ...reName(s, i, e.target.value) })}>${legalCommanders(DB.decks[s.deck]).map(c => html`<option value=${c}>${c}</option>`)}</select></label>
              ${s.bot ? html`<label>Style<select value=${s.style || 'normal'} title="Every style plays carefully. Timid holds back more, aggressive takes more risks and sticks with one target." onChange=${e => net.setSeat(g.id, i, { ...s, style: e.target.value })}>${[['timid', 'Timid'], ['normal', 'Normal'], ['aggressive', 'Aggressive']].map(([k, l]) => html`<option value=${k} selected=${k === (s.style || 'normal')}>${l}</option>`)}</select></label><div class="hint style-hint">${{ timid: 'Guards itself and attacks when it\'s safe.', normal: 'A balance of attack and defense.', aggressive: 'Attacks hard and sticks with one target.' }[s.style || 'normal']}</div>` : ''}
              <button class="btn small ghost" onClick=${() => net.setSeat(g.id, i, null)}>${s.bot ? 'Remove computer' : 'Leave seat'}</button>`
            : html`<div>${s.deck}</div><div class="hint">${s.commander}</div>`}
          </div>` : html`<div class="seat-empty"><button class="btn" disabled=${!local && mine.length > 0} onClick=${() => sit(i)}>Sit here</button><button class="btn ghost small" title="Fill this seat with a computer player" onClick=${() => addBot(i)}>+ Computer player</button></div>`}
      </div>`; })}</div>
    <label class="auto-toggle"><input type="checkbox" checked=${meta.auto !== false} onChange=${e => net.setMeta(g.id, { auto: e.target.checked })} /> <span><b>Automate cards</b> — the site does what cards say and asks you for choices. Untick it to play everything by hand. Either way, anything can still be done or fixed by hand.</span></label>
    <label class="auto-toggle"><input type="checkbox" checked=${!!meta.planechase} onChange=${e => net.setMeta(g.id, { planechase: e.target.checked })} /> <span><b>Planechase</b> — play on a shared plane that changes the rules. On your turn you can roll the planar die in a main phase: the first roll each turn is free, then {1}, {2} and so on. A chaos roll triggers the plane's chaos ability, and a planeswalk roll moves everyone to the next plane.</span></label>
    <div class="actions center"><button class="btn big primary" disabled=${taken.length < 2 || dealing} onClick=${start}>${dealing ? 'Dealing…' : `Shuffle up & deal (${taken.length} players)`}</button></div>
    <p class="hint center">Turn order: whoever is picked at random goes first, then clockwise by seat.</p>
  </main>`;
}

function Records() {
  const [recs, setRecs] = useState([]);
  useEffect(() => net.watchRecords(setRecs), []);
  const byPlayer = {}; const byDeck = {}; const byCmd = {};
  // a player is their account (so a name change doesn't split their record); every computer seat counts as "Computer"
  const nameOf = {}; const seenAt = {};
  for (const r of recs) for (const p of r.players || []) {
    const id = /^bot-/.test(p.uid || '') ? 'bot' : (p.uid || p.name); if (!(seenAt[id] > (r.ended || 0))) { seenAt[id] = r.ended || 0; nameOf[id] = id === 'bot' ? 'Computer' : p.name; }
  }
  const byId = {};
  for (const r of recs) for (const p of r.players || []) {
    const id = /^bot-/.test(p.uid || '') ? 'bot' : (p.uid || p.name); byId[id] = byId[id] || { g: 0, w: 0 }; byId[id].g++; if (r.winnerName === p.name && r.winnerUid === p.uid) byId[id].w++;
    byDeck[p.deck] = byDeck[p.deck] || { g: 0, w: 0 }; byDeck[p.deck].g++; if (r.winnerName === p.name && r.winnerUid === p.uid) byDeck[p.deck].w++;
    byCmd[p.commander] = byCmd[p.commander] || { g: 0, w: 0 }; byCmd[p.commander].g++; if (r.winnerName === p.name && r.winnerUid === p.uid) byCmd[p.commander].w++;
  }
  for (const [id, v] of Object.entries(byId)) { const k = nameOf[id] || id; byPlayer[k] = byPlayer[k] ? { g: byPlayer[k].g + v.g, w: byPlayer[k].w + v.w } : v; }
  const T = (title, obj) => html`<div class="rec-tbl"><h3>${title}</h3><table><tr><th></th><th>Wins</th><th>Games</th><th>Win %</th></tr>${Object.entries(obj).sort((a, b) => b[1].w - a[1].w || b[1].g - a[1].g).map(([k, v]) => html`<tr><td>${k}</td><td class="num">${v.w}</td><td class="num">${v.g}</td><td class="num">${v.g ? Math.round(100 * v.w / v.g) : 0}%</td></tr>`)}</table></div>`;
  return html`<main class="records">
    <h2>Records</h2>
    ${recs.length ? html`<div class="rec-grid">${T('Players', byPlayer)}${T('Decks', byDeck)}${T('Commanders', byCmd)}</div>` : html`<p class="hint">No finished games yet.</p>`}
    <h3>Games</h3>
    <table class="games-tbl"><tr><th>Date</th><th>Table</th><th>Winner</th><th>How</th><th>Turns</th><th>Players</th></tr>
    ${recs.map(r => html`<tr><td>${new Date(r.ended).toLocaleDateString()}</td><td>${r.name}</td><td><b>${r.winnerName || '—'}</b></td><td>${r.how}</td><td class="num">${r.turns}</td><td>${(r.players || []).map(p => `${p.name} (${shortName(p.commander)})`).join(', ')}</td></tr>`)}</table>
  </main>`;
}

function Admin() {
  const [list, setList] = useState([]); const [email, setEmail] = useState('');
  const [hasKey, setHasKey] = useState(null); const [key, setKey] = useState('');
  useEffect(() => net.watchAllowed(setList), []);
  useEffect(() => { net.getSecret('anthropicKey').then(k => setHasKey(!!k)); }, []);
  return html`<main class="records"><h2>Who can sign in</h2>
    <p class="hint">Add your friends' Google account emails. Only these accounts (and yours) can open tables.</p>
    <div class="row"><input placeholder="name@example.com" value=${email} onInput=${e => setEmail(e.target.value)} /><button class="btn primary" disabled=${!/@/.test(email)} onClick=${() => { net.allow(email.trim(), true); setEmail(''); }}>Add</button></div>
    <ul class="allow">${list.map(e => html`<li>${e}<button class="btn small ghost" onClick=${() => net.allow(e, false)}>Remove</button></li>`)}</ul>
    <h2>Problem reports</h2>
    <${ReportsList} />
    <h2>Rules judge</h2>
    <p class="hint">The ⚖ Judge panel calls Claude Haiku with your Anthropic API key. It's stored in your database where only signed-in players can read it. ${hasKey ? 'A key is saved.' : hasKey === false ? 'No key saved yet.' : ''}</p>
    <div class="row"><input type="password" placeholder="sk-ant-…" value=${key} onInput=${e => setKey(e.target.value)} autocomplete="off" /><button class="btn primary" disabled=${!key.trim()} onClick=${async () => { await net.setSecret('anthropicKey', key.trim()); setKey(''); setHasKey(true); }}>Save key</button>${hasKey ? html`<button class="btn small ghost" onClick=${async () => { await net.setSecret('anthropicKey', null); setHasKey(false); }}>Remove key</button>` : ''}</div>
  </main>`;
}

(async () => {
  const ver = (() => { try { return new URL(import.meta.url).searchParams.get('v') || ''; } catch { return ''; } })();
  const db = await fetch('carddb.json' + (ver ? '?v=' + ver : '')).then(r => r.json());
  setDB(db);
  await initNet();
  window.__bt = { ui, getG, net, suggestions, E: Eng, A: Auto, cardType: c => (DB.cards[c.name] || {}).type || '' };
  render(html`<${App} />`, document.getElementById('app'));
})();
