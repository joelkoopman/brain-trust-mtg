// The game table: top bar, seats, battlefield, hand, stack, combat, log, overlays.
import { useState, useEffect, useRef, useLayoutEffect, useMemo } from 'preact/hooks';
import { html, Card, CardImg, Preview, Menu, openMenu, PickBanner, pickClick, isPicked, pick, openDialog, closeDialog, SEAT_COLORS, DECK_ACCENT, blip, richText, manaText, hover, unhover } from './ui_parts.js';
import { ui, useStore, useSel } from './store.js';
import { Dialogs, setG, startCast, playLand, activate, tapForMana, keywordAbility, openSearch, dealDamageFrom } from './ui_dialogs.js';
import { def, DB, isType, isPermanentCard, shortName, activatedAbilities, manaAbilities, parseCost } from './cards.js';
import * as E from './engine.js';
import { net } from './net.js';
import { ResolveHelper } from './ui_helper.js';
import { JudgePanel } from './ui_judge.js';
import { DecisionPanel, decisionClick, isLegalTarget, isChosenTarget, autoTag } from './ui_auto.js';
import * as A from './auto.js';
import { KwKeyButton } from './ui_kw.js';
import { canPlayNow, canActivate } from './able.js';
import { TipLine, setTips } from './ui_tips.js';

let G = null;
const send = a => G.send(a);

export function GameView({ g, onLeave }) {
  G = g; setG(g);
  const { st, meta, undo } = useStore(g.store);
  const u = useSel(ui, s => { const { preview, menu, toast, ...rest } = s; return rest; }); // hover zooms, menus and toasts don't redraw the table
  const me = g.mySeat();
  useKeys(st, me);
  useTurnCues(st, me);
  if (!st.players.length) return html`<div class="loading">Setting up the table…</div>`;
  const n = st.players.length;
  const others = []; for (let k = 1; k < n; k++) others.push((Math.max(me, 0) + k) % n);
  const seatOrder = me >= 0 ? others : st.players.map((_, i) => i).slice(1);
  const mySeatIdx = me >= 0 ? me : 0;
  return html`<div class=${'game' + (u.logOpen ? ' log-open' : '') + (u.pick ? ' picking' : '')} style=${{ '--me': SEAT_COLORS[mySeatIdx] }}>
    <${TopBar} st=${st} me=${me} meta=${meta} onLeave=${onLeave} />
    <div class="tablewrap">
      <div class="table">
        <div class=${'opps n' + seatOrder.length}>${seatOrder.map(i => html`<${Seat} st=${st} i=${i} me=${me} compact />`)}</div>
        ${st.planes?.cur ? html`<${PlaneBar} st=${st} me=${me} />` : ''}
        <div class="mine"><${Seat} st=${st} i=${mySeatIdx} me=${me} /></div>
        ${me >= 0 && !st.players[me].lost && !st.over ? html`<${TipLine} g=${g} st=${st} me=${me} />` : ''}
      </div>
      <${StackPanel} st=${st} me=${me} />
      <${CombatBar} st=${st} me=${me} />
      <${ResolveHelper} st=${st} me=${me} />
      <${DecisionPanel} g=${g} st=${st} me=${me} />
      <${ArrowLayer} st=${st} />
    </div>
    ${me >= 0 ? html`<${Hand} st=${st} me=${me} />` : html`<div class="hand spectator">Spectating</div>`}
    ${u.logOpen ? html`<${LogPanel} st=${st} />` : ''}
    ${u.judgeOpen ? html`<${JudgePanel} g=${g} st=${st} me=${me} onClose=${() => ui.set({ judgeOpen: false })} />` : ''}
    <${Preview} st=${st} />
    <${Menu} />
    <${Dialogs} />
    <${PickBanner} />
    <${UndoBanner} g=${g} undo=${undo} st=${st} me=${me} />
    <${RevealToast} st=${st} />
    ${st.phase === 'mulligan' ? html`<${MulliganView} st=${st} me=${me} />` : ''}
    ${st.over ? html`<${GameOver} st=${st} onLeave=${onLeave} />` : ''}
  </div>`;
}

// ---------------------------------------------------------------- hotkeys & cues
function useKeys(st, me) {
  useEffect(() => {
    const k = e => {
      if (/INPUT|TEXTAREA/.test(e.target.tagName) || ui.get().dialog) return;
      if (e.key === ' ' || e.key === 'Enter') { if (G.state.stack.length) { e.preventDefault(); if (!e.repeat && !G.state.passes[me] && !A.currentDecision(G.state)) send({ t: 'pass' }); } } // not while someone is choosing, and not when the key is held down
      if (e.key === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); doWalkBack(); }
      if (e.key === 'l') ui.set(s => ({ logOpen: !s.logOpen }));
    };
    document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k);
  }, [me]);
}
function useTurnCues(st, me) {
  const last = useRef({ turn: 0, stack: 0, life: null });
  useEffect(() => {
    const L = last.current;
    if (st.turn.n !== L.turn && st.turn.active === me && st.phase === 'play') { blip('turn'); ui.set({ toast: { text: 'Your turn', ts: Date.now() } }); }
    if (st.stack.length > L.stack && !st.passes[me]) blip('stack');
    const life = st.players[me]?.life;
    if (L.life != null && life < L.life) blip('hit');
    L.turn = st.turn.n; L.stack = st.stack.length; L.life = life;
  });
}

async function doWalkBack(confirmedKey) {
  const a = G.lastAction(); if (!a || a.t === 'setup') return toast('Nothing to undo');
  if (confirmedKey && confirmedKey !== a.key) return toast('Someone did something else just now, so nothing was undone');
  const d = G.describe(a); const short = d.length > 70 ? d.slice(0, 68) + '…' : d;
  const st = G.state; const me = G.mySeat(); const by = st.players[a.p];
  const own = a.p === me || a.bot || by?.bot || (by && st.players[me] && by.uid === st.players[me].uid);
  if (!own && !confirmedKey) return openDialog('confirm', { title: `Undo ${by?.name || 'someone else'}'s move?`, text: `The last thing done was ${by?.name || 'another player'}'s: “${short}”. Undo it anyway? Everyone sees a notice.`, ok: 'Undo it', onOk: () => doWalkBack(a.key) });
  const r = await G.walkBack(a.key);
  if (r && r.ok === false) return toast(r.why || 'Nothing was undone');
  G.noteUndo(`undid “${short}”${own ? '' : ` (${by?.name}'s move)`}`);
}
export function openRewind() { openDialog('rewind'); }
function restartTable() { openDialog('confirm', { title: 'Restart this table?', text: 'Everyone goes back to seating with the same seats and decks. This game is thrown away and nothing goes in the records.', ok: 'Restart', danger: true, onOk: () => G.restart() }); }
function cancelGame() { openDialog('confirm', { title: 'Cancel this game?', text: 'The game and its table are deleted for everyone. Nothing goes in the records.', ok: 'Cancel game', danger: true, onOk: async () => { await G.cancel(); location.hash = ''; } }); }

// ---------------------------------------------------------------- your own card order (hand and battlefield; only on your screen)
let ORD = { g: null, o: {} };
function ordersAll() { if (ORD.g !== G.id) { let o = {}; try { o = JSON.parse(localStorage.getItem('bt-order-' + G.id) || '{}'); } catch (e) { } ORD = { g: G.id, o }; } return ORD.o; }
function applyOrder(ids, k) { const ord = ordersAll()[k] || []; const pos = new Map(ord.map((x, i) => [x, i])); const at = x => pos.has(x) ? pos.get(x) : 1e6 + ids.indexOf(x); return ids.slice().sort((a, b) => at(a) - at(b)); }
function dropReorder(k, ids, moving, targetId, after) {
  const cur = applyOrder(ids, k).filter(x => !moving.includes(x));
  let i = cur.indexOf(targetId); if (i < 0) return; if (after) i++;
  cur.splice(i, 0, ...moving);
  ORD.o = { ...ordersAll(), [k]: cur.slice(-200) };
  try { localStorage.setItem('bt-order-' + G.id, JSON.stringify(ORD.o)); } catch (e) { }
  ui.set({ ordersV: (ui.get().ordersV || 0) + 1, dragging: null, dropOver: null });
}
function dragProps(k, ids, iid, group) {
  return {
    draggable: true,
    onDragStart: e => { try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', iid); } catch (x) { } ui.set({ dragging: { k, iids: group || [iid] }, preview: null, menu: null }); },
    onDragOver: e => { const d = ui.get().dragging; if (d && d.k === k) { e.preventDefault(); if (ui.get().dropOver !== iid) ui.set({ dropOver: iid }); } },
    onDrop: e => { e.preventDefault(); const d = ui.get().dragging; if (!d || d.k !== k || d.iids.includes(iid)) return ui.set({ dragging: null, dropOver: null }); const r = e.currentTarget.getBoundingClientRect(); dropReorder(k, ids, d.iids, iid, e.clientX > r.left + r.width / 2); },
    onDragEnd: () => ui.set({ dragging: null, dropOver: null }),
  };
}

// ---------------------------------------------------------------- top bar
const STEP_SHORT = { main1: 'Main 1', combat: 'Begin', endcombat: 'End cbt', end: 'End', cleanup: 'Clean' };
const PHASE_GROUPS = [['Beginning', ['untap', 'upkeep', 'draw']], ['Main 1', ['main1']], ['Combat', ['combat', 'attackers', 'blockers', 'damage', 'endcombat']], ['Main 2', ['main2']], ['End', ['end', 'cleanup']]];
function TopBar({ st, me, meta, onLeave }) {
  const active = st.turn.active; const mine = active === me;
  const step = st.turn.step;
  const u = useStore(ui);
  const menuItems = [
    { label: 'Create token…', onClick: () => openDialog('tokens') },
    { label: 'Roll a die / flip a coin', sub: [2, 6, 20].map(sides => ({ label: sides === 2 ? 'Flip a coin' : 'Roll a d' + sides, onClick: () => send({ t: 'roll', sides }) })) },
    { label: 'Set the monarch…', sub: st.players.map((p, i) => ({ label: p.name, onClick: () => send({ t: 'monarch', target: i }) })) },
    { label: 'Add a note to the log…', onClick: () => openDialog('text', { title: 'Note', label: 'Shows in the game log for everyone', onOk: t => send({ t: 'note', text: t }) }) },
    { sep: true },
    st.stack.length ? { label: 'Force-resolve top of stack', hint: 'Resolve without waiting for everyone', onClick: () => send({ t: 'forceResolve' }) } : null,
    { label: 'Report a problem…', onClick: () => openDialog('report') },
    { label: 'Call the game / declare winner…', onClick: () => openDialog('winner') },
    { label: 'Restart this table…', hint: 'Back to seating with the same seats', onClick: restartTable },
    { label: 'Cancel game & delete table…', danger: true, onClick: cancelGame },
    me >= 0 && !st.players[me]?.lost ? { label: 'Concede', danger: true, onClick: () => openDialog('confirm', { title: 'Concede?', text: 'You leave the game and your cards are removed.', ok: 'Concede', danger: true, onOk: () => send({ t: 'concede' }) }) } : null,
    { sep: true },
    { label: (u.sound ? 'Turn sound off' : 'Turn sound on'), onClick: () => { localStorage.setItem('bt-sound', u.sound ? '0' : '1'); ui.set({ sound: !u.sound }); } },
    { label: (u.logOpen ? 'Hide' : 'Show') + ' game log', onClick: () => ui.set({ logOpen: !u.logOpen }) },
    G.hasBots() && !st.over ? { label: meta?.botsPaused ? 'Let the computer continue' : 'Pause the computer', onClick: () => meta?.botsPaused ? G.resumeBots() : G.pauseBots('Paused from the menu.') } : null,
    G.hasBots() && !st.over ? { label: 'Computer style…', sub: st.players.flatMap((p, i) => !p.bot || p.lost ? [] : ['timid', 'normal', 'aggressive'].map(k => ({ label: `${p.name}: ${STYLE_LABEL[k]}${(p.style || 'normal') === k ? ' ✓' : ''}`, onClick: () => send({ t: 'botStyle', target: i, style: k }) }))) } : null,
    { label: u.tips === false ? 'Turn tips on' : 'Turn tips off', hint: 'Private hints by your hand', onClick: () => setTips(u.tips === false) },
    net.isLocal() ? { label: 'Play as…', sub: st.players.map((p, i) => p.bot ? null : ({ label: p.name, onClick: () => ui.set({ hotseat: i }) })).filter(Boolean) } : null,
    { label: 'Back to lobby', onClick: onLeave },
  ];
  const jump = s => { if (!mine || st.stack.length) return; const order = E.STEPS; if (order.indexOf(s) > order.indexOf(step)) send({ t: 'toStep', step: s }); };
  return html`<header class="topbar">
    <div class="tb-left">
      <button class="iconbtn" title="Back to lobby" onClick=${onLeave}>‹</button>
      <div class="turninfo"><small>${meta?.name || ''}${st.auto ? html` <span class="tag auto" title="Card automation is on for this table">auto</span>` : ''}</small><b>${st.phase === 'mulligan' ? html`Opening hands · <span style=${{ color: SEAT_COLORS[st.first ?? active] }}>${st.players[st.first ?? active]?.name} goes first</span>` : html`Turn ${st.turn.n || '–'} · <span style=${{ color: SEAT_COLORS[active] }}>${mine ? 'Your turn' : (st.players[active]?.name || '').replace(/ \(CPU( \d)?\)$/, '$1') + "'s turn"}</span>`}</b></div>
    </div>
    <nav class="phases">${PHASE_GROUPS.map(([lbl, steps]) => html`<div class=${'pg' + (steps.includes(step) ? ' cur' : '')}>
      <span class="pg-l">${lbl}</span><div class="pg-steps">${steps.map(s => html`<button class=${'step' + (s === step ? ' on' : '') + (E.STEPS.indexOf(s) < E.STEPS.indexOf(step) ? ' past' : '')} disabled=${!mine || E.STEPS.indexOf(s) <= E.STEPS.indexOf(step)} onClick=${() => jump(s)} title=${E.STEP_LABEL[s]}><span class="sl">${E.STEP_LABEL[s]}</span><span class="ss">${STEP_SHORT[s] || E.STEP_LABEL[s]}</span></button>`)}</div></div>`)}</nav>
    <div class="tb-right">
      ${meta?.botsPaused && G.hasBots() && !st.over ? html`<button class="btn bot-resume" title=${meta.botsWhy || 'The computer is paused.'} onClick=${() => G.resumeBots()}>⏸<span class="tbt2"> Computer paused ·</span> Continue it</button>` : ''}
      <${MainButton} st=${st} me=${me} />
      <button class="btn ghost" title="Undo the last action (Ctrl+Z)" onClick=${() => doWalkBack()}>↶<span class="tbt"> Undo</span></button>
      <button class="btn ghost" title="See this turn's actions and rewind to any point" onClick=${openRewind}>⟲<span class="tbt"> Rewind</span></button>
      <button class=${'btn ghost' + (u.judgeOpen ? ' on' : '')} title="Ask Claude a rules question" onClick=${() => ui.set({ judgeOpen: !u.judgeOpen })}>⚖<span class="tbt"> Judge</span></button>
      <button class="btn ghost" title="Something didn't work? Save a report with a screenshot and the game history" onClick=${() => openDialog('report')}>🐞</button>
      <button class="iconbtn" title="Game menu" onClick=${e => openMenu(e, 'Game', menuItems)}>⋯</button>
    </div>
  </header>`;
}

function nextPlayer(st) { const n = st.players.length; let p = st.turn.active; for (let i = 0; i < n; i++) { p = (p + 1) % n; if (!st.players[p].lost) return p; } return p; }
const NEXT_LABEL = { untap: 'Upkeep', upkeep: 'Draw', draw: 'Main 1', main1: 'Combat', combat: 'Attack', endcombat: 'Main 2', main2: 'End step', end: 'Cleanup' };
function MainButton({ st, me }) {
  if (st.over || st.phase !== 'play' || me < 0) return null;
  const mine = st.turn.active === me; const step = st.turn.step;
  const holds = Object.keys(st.holds || {}).map(Number).filter(i => !st.players[i]?.lost);
  if (st.stack.length) {
    const dec = A.currentDecision(st);
    if (dec) return html`<div class="waiting">${dec.who === me ? 'Your choice — see the panel' : `${st.players[dec.who]?.name} is choosing…`}</div>`;
    const waiting = E.alive(st).filter(i => !st.passes[i]).map(i => st.players[i].name);
    if (!st.passes[me]) return html`<button class="btn big primary pulse" onClick=${() => send({ t: 'pass' })} title="Space">Continue</button>`;
    return html`<div class="waiting">Waiting on ${waiting.join(', ')}</div>`;
  }
  if (!mine) {
    const holding = holds.includes(me);
    if (st.players[st.turn.active]?.bot && G.meta?.botsPaused && !holding) return html`<div class="waiting">${st.players[st.turn.active].name} · ${E.STEP_LABEL[step]}</div>`; // a paused computer won't move, so no need to ask it to hold on
    return html`<div class="waiting">${st.players[st.turn.active].name} · ${E.STEP_LABEL[step]}</div>
      <button class=${'btn big ' + (holding ? 'hold-on' : '')} title="Ask the active player to wait before moving to the next step" onClick=${() => send({ t: 'hold', v: !holding })}>${holding ? '✓ I\'m ready' : '✋ Hold on'}</button>`;
  }
  const handSize = st.z[me].hand.length; const vessel = st.bf.some(a => st.cards[a].ctrl === me && def(st.cards[a]).name === 'Thought Vessel');
  const discard = ['main2', 'end', 'cleanup'].includes(step) && handSize > 7 && !vessel ? html`<span class="tag warn">Discard to 7 (${handSize})</span>` : '';
  const holdTag = holds.length ? html`<span class="tag hold">✋ ${holds.map(i => st.players[i].name).join(', ')} holding</span>` : '';
  const go = (a) => {
    if (holds.length) return openDialog('confirm', { title: 'Someone asked you to wait', text: `${holds.map(i => st.players[i].name).join(' and ')} pressed "Hold on". Move on anyway?`, ok: 'Move on', onOk: () => send(a) });
    send(a);
  };
  const btn = (label, a, cls = 'primary') => html`<button class=${'btn big ' + cls} onClick=${() => go(a)}>${label}</button>`;
  if (step === 'attackers') {
    if (!st.combat?.declared) return html`${holdTag}<div class="waiting">Choose attackers below</div>`;
    return html`${holdTag}${btn(Object.keys(st.combat.attackers).length ? 'Next: Blocks ›' : 'Next: End combat ›', { t: 'next' })}`;
  }
  if (step === 'blockers') { const d = E.defenders(st); const pending = d.filter(x => !st.combat.blocksDone[x]); return html`${holdTag}${pending.length ? html`<div class="waiting">Waiting for blocks: ${pending.map(x => st.players[x].name).join(', ')}</div>` : ''}${btn(pending.length ? 'Damage anyway' : 'Next: Damage ›', { t: 'next' }, pending.length ? '' : 'primary')}`; }
  if (step === 'damage') return html`${holdTag}${btn(st.combat?.needsRegular ? 'Next: Regular damage ›' : 'Next: End combat ›', { t: 'next' })}`;
  if (step === 'cleanup') return html`${holdTag}${discard}${btn('Pass turn to ' + st.players[nextPlayer(st)].name + ' ›', { t: 'next' })}`;
  return html`${holdTag}${discard}${btn('Next: ' + (NEXT_LABEL[step] || 'next step') + ' ›', { t: 'next' })}${step === 'main1' ? btn(html`<span class="skip-l">Skip to end step</span><span class="skip-s" title="Skip to end step">Skip ⏭</span>`, { t: 'endTurn' }, 'ghost') : ''}`;
}

// ---------------------------------------------------------------- seat (player area)
// ---------- Planechase: the shared plane, its text and the planar die ----------
function PlaneBar({ st, me }) {
  const P = st.planes; const c = st.cards[P.cur]; if (!c) return null; const d = def(c);
  const lines = (d.text || '').split('\n').filter(Boolean);
  const chaos = lines.filter(l => /^Whenever chaos ensues/i.test(l)); const rest = lines.filter(l => !chaos.includes(l));
  const counters = Object.entries(c.counters || {}).filter(([, v]) => v > 0);
  const canRoll = me >= 0 && E.canRollPlanar(st, me); const cost = E.planarRollCost(st);
  let pay = null; if (canRoll && cost > 0) { try { pay = E.autoPay(st, me, parseCost(`{${cost}}`), 0); } catch { pay = null; } }
  const afford = cost === 0 || !!pay;
  const last = P.last && P.last.turn === st.turn.n ? P.last : null;
  const lastText = last ? `${st.players[last.by]?.name} rolled ${last.res === 'planeswalk' ? 'Planeswalk' : last.res === 'chaos' ? 'Chaos' : 'a blank'}` : '';
  const zoom = e => hover(e, { iid: c.iid, c, d });
  return html`<div class="planebar">
    <div class="pb-art" onMouseEnter=${zoom} onMouseLeave=${() => unhover()}><img src=${d.art || d.img} alt="" /></div>
    <div class="pb-name"><b>${d.name}</b><i>${(d.type || '').replace(/^Plane — /, '')}</i>${counters.length ? html`<span class="pb-ctr">${counters.map(([k, v]) => `${v} ${k}`).join(' · ')}</span>` : ''}</div>
    <div class="pb-text">${rest.length ? html`<div class="pb-static">${richText(rest.join('\n'))}</div>` : ''}${chaos.length ? html`<div class="pb-chaos"><span class="pb-sym" title="Chaos: when the planar die shows chaos">✺</span>${richText(chaos.join('\n').replace(/^Whenever chaos ensues, (.)/i, (m, x) => x.toUpperCase()))}</div>` : ''}</div>
    <div class="pb-roll">
      ${canRoll ? html`<button class="btn small pb-btn" disabled=${!afford} title=${afford ? 'Roll the planar die: ✺ chaos (1 in 6), planeswalk (1 in 6), otherwise blank' : `Not enough untapped mana to pay {${cost}}`} onClick=${() => afford && send({ t: 'planarRoll', ...(pay ? { pay } : {}) })}>🎲 Roll planar die <span class="pb-cost">${cost ? html`pay ${manaText(`{${cost}}`)}` : 'free'}</span></button>` : html`<span class="pb-hint">${st.players[st.turn.active]?.name} can roll the planar die in a main phase</span>`}
      ${lastText ? html`<span class=${'pb-last ' + last.res} key=${last.seq}>${lastText}</span>` : ''}
    </div>
  </div>`;
}

// "+5" or "−3" floats up beside a life total whenever it changes, so gains from lifelink and the like don't slip by
function LifeFlash({ life }) {
  const was = useRef(life); const [d, setD] = useState(null);
  useLayoutEffect(() => {
    const n = life - was.current; was.current = life; if (!n) return;
    setD(x => ({ n: (x && Date.now() - x.t < 700 ? x.n : 0) + n, t: Date.now() }));
  }, [life]);
  useEffect(() => { if (!d) return; const t = setTimeout(() => setD(null), 2600); return () => clearTimeout(t); }, [d]);
  return d && d.n ? html`<span class=${'life-flash ' + (d.n > 0 ? 'up' : 'down')} key=${d.t}>${d.n > 0 ? '+' + d.n : '−' + -d.n}</span>` : null;
}
const STYLE_LABEL = { timid: 'Timid', normal: 'Normal', aggressive: 'Aggressive' };
function Seat({ st, i, me, compact }) {
  const p = st.players[i]; const z = st.z[i];
  const accent = DECK_ACCENT[p.deck] || '#888';
  const isMe = i === me;
  const bf = st.bf.map(a => st.cards[a]).filter(c => c && c.ctrl === i);
  const attachedIds = new Set(bf.filter(c => c.attachedTo && st.cards[c.attachedTo]?.zone === 'battlefield').map(c => c.iid));
  const hosts = {}; st.bf.forEach(a => { const c = st.cards[a]; if (c?.attachedTo) (hosts[c.attachedTo] = hosts[c.attachedTo] || []).push(c); });
  const free = bf.filter(c => !attachedIds.has(c.iid));
  const creatures = free.filter(c => E.isCreature(st, c));
  const lands = free.filter(c => !E.isCreature(st, c) && E.isLand(c));
  const others = free.filter(c => !E.isCreature(st, c) && !E.isLand(c));
  const inCombat = ['attackers', 'blockers', 'damage'].includes(st.turn.step);
  const size = compact ? 's' : 'm';
  const plateClick = e => { if (decisionClick('player', i)) return; if (pickClick('player', i)) return; openMenu(e, p.name, plateMenu(st, i, me)); };
  const isActive = st.turn.active === i;
  const pinged = Object.values(ui.get().pings || {}).some(x => x.player === i && Date.now() - x.ts < 6000);
  return html`<section class=${'seat' + (compact ? ' compact' : ' me') + (isActive ? ' active' : '') + (p.lost ? ' out' : '')} style=${{ '--accent': accent, '--seat': SEAT_COLORS[i] }}>
    <div class=${'plate' + (isPicked('player', i) || isChosenTarget('player', i) ? ' picked' : '') + (isLegalTarget('player', i) ? ' legal-tgt' : '') + (pinged ? ' pinged' : '')} data-seat=${i} onClick=${plateClick}>
      <div class="pl-name"><i class="dot" style=${{ background: SEAT_COLORS[i] }}></i><span class="pl-n" title=${p.name}>${p.bot ? p.name.replace(/ \(CPU( \d)?\)$/, '$1') : p.name}</span>${p.monarch ? html`<span class="crown" title="Monarch">♛</span>` : ''}${isActive ? html`<span class="turnflag">turn</span>` : ''}</div>
      <div class="pl-deck" title=${(p.bot ? 'Computer player, ' + (p.style || 'normal') + ' style · ' : '') + p.deck}>${p.bot ? html`<b class="bot-style">CPU, ${(p.style || 'normal')}</b> · ` : ''}${p.deck} · ${shortName(p.commander)}</div>
      <div class="pl-life" onClick=${e => { e.stopPropagation(); if (pickClick('player', i)) return; openDialog('life', { target: i }); }}><b>${p.life}</b><small>life</small><${LifeFlash} life=${p.life} /></div>
      <div class="pl-quick" onClick=${e => e.stopPropagation()}><button onClick=${() => send({ t: 'life', target: i, delta: -1 })}>−</button><button onClick=${() => send({ t: 'life', target: i, delta: 1 })}>+</button></div>
      ${p.poison ? html`<div class="pl-tag poison">☠ ${p.poison}</div>` : ''}
      ${Object.entries(p.cmdDmg).filter(([, v]) => v > 0).map(([src, v]) => html`<div class=${'pl-tag cmd' + (v >= 15 ? ' hot' : '')} title="Commander damage taken">★ ${shortName(def(st.cards[src] || { name: '?' })?.name || '?')} ${v}/21</div>`)}
      <div class="pl-zones" onClick=${e => e.stopPropagation()}>
        <button class="zone" title="Library" onClick=${e => openMenu(e, p.name + "'s library", libraryMenu(st, i, me))}>📚 ${z.library.length}</button>
        <button class="zone" title="Hand">✋ ${z.hand.length}</button>
        <button class="zone" title="Graveyard" onClick=${() => openZone(st, i, 'graveyard', me)}>🪦 ${z.graveyard.length}</button>
        <button class="zone" title="Exile" onClick=${() => openZone(st, i, 'exile', me)}>⊘ ${z.exile.length}</button>
      </div>
      ${isMe && Object.values(p.pool || {}).some(v => v) ? html`<div class="pool" title="Mana pool (empties between steps)">${Object.entries(p.pool).filter(([, v]) => v).map(([k, v]) => html`<span>${manaText('{' + k + '}')}×${v}</span>`)}<button class="x" onClick=${() => send({ t: 'clearPool' })}>✕</button></div>` : ''}
      ${(() => { const ph = Object.values(st.cards).filter(x => x.zone === 'phased' && x.phasedCtrl === i); return ph.length ? html`<div class="pl-tag" title="Phased out until this player's next turn">Phased out: ${ph.map(x => shortName(def(x).name)).join(', ')}</div>` : ''; })()}
      ${p.lost ? html`<div class="pl-out">Out — ${p.why}</div>` : ''}
      <div class="cmdzone" onClick=${e => e.stopPropagation()}>${z.command.map(iid => html`<${Card} st=${st} c=${st.cards[iid]} size="xs" onClick=${(e, c) => onCardClick(e, c, st, me)} label=${(p.tax[iid] ? '+' + 2 * p.tax[iid] : '')} extraClass=${isMe && canPlayNow(st, me, st.cards[iid]) ? 'playable' : ''} />`)}</div>
    </div>
    <div class="bf">
      <${Row} cls="r-creatures" cards=${creatures} st=${st} me=${me} hosts=${hosts} size=${size} group=${!inCombat} />
      <div class="r-split">
        <${Row} cls="r-other" cards=${others} st=${st} me=${me} hosts=${hosts} size=${size} group=${true} />
        <${Row} cls="r-lands" cards=${lands} st=${st} me=${me} hosts=${hosts} size=${size} group=${true} />
      </div>
    </div>
    ${!isMe ? html`<div class="opp-hand">${z.hand.slice(0, 12).map(() => html`<div class="mini-back" />`)}</div>` : ''}
  </section>`;
}

function groupKey(st, c) {
  if (!c.token && !E.isLand(c)) return null;
  if (Object.values(c.counters || {}).some(v => v) || c.damage || c.attacking != null || c.blocking || (c.mods || []).length || (c.eot || []).length || c.isCmd) return null;
  return [c.name, c.token, c.copyOf, c.tapped, c.sick && E.isCreature(st, c), c.ctrl].join('|');
}
function Row({ cards, st, me, hosts, size, cls, group }) {
  const out = []; const idx = {};
  const mineRow = cards.length && cards[0].ctrl === me;
  const okey = 'bf:' + cls;
  if (mineRow) { const ord = applyOrder(cards.map(c => c.iid), okey); cards = ord.map(i => st.cards[i]).filter(Boolean); }
  for (const c of cards) {
    const k = group && !hosts[c.iid] ? groupKey(st, c) : null;
    if (k && idx[k] != null) { out[idx[k]].n++; out[idx[k]].ids.push(c.iid); continue; }
    if (k) idx[k] = out.length;
    out.push({ c, n: 1, ids: [c.iid] });
  }
  const atk = st.combat?.attackers || {};
  return html`<div class=${'row ' + cls}>${out.map(({ c, n, ids }) => {
    const att = hosts[c.iid] || [];
    const label = c.attacking != null ? '→ ' + st.players[c.attacking]?.name : c.blocking && st.cards[c.blocking] ? '⛨ ' + shortName(def(st.cards[c.blocking]).name).split(/[ ,]/)[0] : pendingLabel(st, c, me);
    const dp = mineRow ? dragProps(okey, cards.map(x => x.iid), c.iid, ids) : {};
    return html`<div class=${'host' + (att.length ? ' has-att' : '') + (ui.get().dropOver === c.iid ? ' drop-over' : '')} style=${{ '--att': att.length }} key=${c.iid} ...${dp}>
      ${att.map((a, k) => html`<div class="att" style=${{ '--k': k }}><${Card} st=${st} c=${a} size=${size} onClick=${(e, x) => onCardClick(e, x, st, me)} extraClass=${[(isPicked('card', a.iid) || isChosenTarget('card', a.iid)) && 'picked', isLegalTarget('card', a.iid) && 'legal-tgt'].filter(Boolean).join(' ')} /></div>`)}
      <${Card} st=${st} c=${c} size=${size} group=${n} label=${label} onClick=${(e, x) => onCardClick(e, x, st, me, ids)} extraClass=${[(isPicked('card', c.iid) || isChosenTarget('card', c.iid)) && 'picked', isLegalTarget('card', c.iid) && 'legal-tgt', isAttackPick(c) && 'atk-pick', isBlockPick(c) && 'blk-pick', ui.get().pendingBlocker === c.iid && 'blk-pending', c.ctrl === me && canActivate(st, me, c) && 'can-act', isTip(c.iid) && 'tip-card'].filter(Boolean).join(' ')} />
    </div>`;
  })}</div>`;
}
const isTip = iid => (ui.get().tipCards || []).includes(iid);
const isAttackPick = c => ui.get().attack[c.iid] != null;
const isBlockPick = c => ui.get().block[c.iid] != null;
function pendingLabel(st, c, me) {
  const a = ui.get().attack[c.iid]; if (a != null) return '→ ' + st.players[a]?.name;
  const b = ui.get().block[c.iid]; if (b) return 'blocks ' + shortName(def(st.cards[b]).name);
  return '';
}

// ---------------------------------------------------------------- card clicks & menus
function onCardClick(e, c, st, me, groupIds) {
  if (decisionClick('card', c.iid)) return;
  if (pickClick('card', c.iid)) return;
  const u = ui.get();
  // attack declaration
  if (st.turn.step === 'attackers' && st.turn.active === me && st.combat && !st.combat.declared && c.zone === 'battlefield' && c.ctrl === me && E.isCreature(st, c)) {
    const atk = { ...u.attack };
    if (atk[c.iid] != null) { delete atk[c.iid]; } else {
      if (c.tapped) return toast('That creature is tapped.');
      if (c.sick && !E.kwOf(st, c).has('haste')) return toast("Summoning sick — it can't attack yet.");
      if (/can't attack/i.test(def(c).text || '') && !/can't attack you/.test(def(c).text || '')) toast('Check the card: it may not be able to attack.');
      atk[c.iid] = u.attackTarget ?? E.alive(st).find(i => i !== me);
    }
    ui.set({ attack: atk }); return;
  }
  // block declaration
  if (st.turn.step === 'blockers' && st.combat && E.defenders(st).includes(me) && !st.combat.blocksDone[me] && c.zone === 'battlefield') {
    const blk = { ...u.block };
    if (c.ctrl === me && E.isCreature(st, c) && st.combat.attackers[c.iid] == null) {
      if (blk[c.iid]) { delete blk[c.iid]; ui.set({ block: blk, pendingBlocker: null }); return; }
      if (c.tapped) return toast("Tapped creatures can't block.");
      ui.set({ pendingBlocker: c.iid }); return;
    }
    if (st.combat.attackers[c.iid] === me && u.pendingBlocker) {
      const b = st.cards[u.pendingBlocker]; const k = E.kwOf(st, c);
      if (st.auto) { const prob = A.blockProblem(st, b, c); if (prob) return toast(new RegExp("can't block|can't be blocked|has ").test(prob) ? prob : `${prob}: ${shortName(def(b).name)} can't block it`); }
      if (k.has('flying') && !E.kwOf(st, b).has('flying') && !E.kwOf(st, b).has('reach')) toast(`${shortName(def(c).name)} has flying — ${shortName(def(b).name)} needs flying or reach to block it.`);
      blk[u.pendingBlocker] = c.iid; ui.set({ block: blk, pendingBlocker: null }); return;
    }
  }
  const items = c.zone === 'hand' ? handMenu(st, c, me) : c.zone === 'battlefield' ? bfMenu(st, c, me, groupIds) : zoneCardMenu(st, c, me);
  openMenu(e, def(c).name, items);
}
export function toast(text) { ui.set({ toast: { text, ts: Date.now() } }); }

function handMenu(st, c, me) {
  const d = def(c); const land = isType(d, 'Land');
  const items = [];
  if (land) items.push({ label: 'Play land', primary: true, onClick: () => playLand(c) });
  else items.push({ label: 'Cast…', primary: true, onClick: () => startCast(c) });
  if (d.layout === 'adventure') items.push({ label: `Cast ${d.faces[1].name} (adventure)…`, onClick: () => startCast(c, 'adventure') });
  for (const ab of activatedAbilities(d)) if (['Ninjutsu', 'Foretell'].includes(ab.keyword) || /cycling$/i.test(ab.keyword || '')) items.push(ab.keyword === 'Foretell' ? { label: 'Foretell ({2}, exile face down)', onClick: () => keywordAbility(c, 'Foretell', '{2}') } : { label: `${ab.keyword} ${ab.cost}`, onClick: () => keywordAbility(c, ab.keyword, ab.cost) });
  if (/Foretell/.test(d.text || '') && !items.some(i => /Foretell/.test(i.label))) items.push({ label: 'Foretell ({2}, exile face down)', onClick: () => keywordAbility(c, 'Foretell', '{2}') });
  items.push({ sep: true },
    { label: 'Discard', onClick: () => send({ t: 'move', iids: [c.iid], to: 'graveyard', verb: 'discards' }) },
    { label: 'Reveal to everyone', onClick: () => send({ t: 'reveal', iids: [c.iid] }) },
    { label: 'Put onto battlefield (no cast)', onClick: () => send({ t: 'move', iids: [c.iid], to: 'battlefield' }) },
    { label: 'More', sub: [
      { label: 'Exile', onClick: () => send({ t: 'move', iids: [c.iid], to: 'exile' }) },
      { label: 'Exile face down', onClick: () => send({ t: 'move', iids: [c.iid], to: 'exile', faceDown: true }) },
      { label: 'Put on top of library', onClick: () => send({ t: 'move', iids: [c.iid], to: 'library', pos: 'top' }) },
      { label: 'Put on bottom of library', onClick: () => send({ t: 'move', iids: [c.iid], to: 'library', pos: 'bottom' }) },
      { label: 'Point at it', onClick: () => net.ping(G.id, { iid: c.iid, seat: me }) },
    ] });
  return items;
}

function bfMenu(st, c, me, groupIds) {
  const d = def(c); const mine = c.ctrl === me;
  const items = [];
  const abil = activatedAbilities(d);
  const manaAbs = E.manaAbilitiesOf(st, c).filter(a => a.tap);
  if (manaAbs.length && !c.tapped) items.push({ label: 'Tap for mana', primary: true, onClick: () => tapForMana(c) });
  items.push({ label: c.tapped ? 'Untap' : 'Tap', primary: !manaAbs.length, onClick: () => send({ t: 'tap', iids: [c.iid], v: !c.tapped }) });
  if (groupIds && groupIds.length > 1) items.push({ label: `${c.tapped ? 'Untap' : 'Tap'} all ${groupIds.length}`, onClick: () => send({ t: 'tap', iids: groupIds, v: !c.tapped }) });
  const acts = abil.filter(a => !a.mana && !['Ninjutsu', 'Mountaincycling', 'Plainscycling', 'Basic landcycling', 'Foretell', 'Flashback', 'Unearth'].includes(a.keyword)).concat(E.borrowedAbilities(st, c));
  if (acts.length) items.push({ label: 'Activate', sub: acts.map(ab => { const t = (ab.via ? shortName(ab.via) + ': ' : '') + ab.text; return { label: t.length > 70 ? t.slice(0, 68) + '…' : t, hint: t, onClick: () => activate(c, ab) }; }) });
  const borrowedMana = c.tapped ? [] : E.borrowedAbilities(st, c, { mana: true }).filter(ab => ab.tap);
  for (const ab of borrowedMana) for (const col of (ab.colors.length ? ab.colors : ['C'])) items.push({ label: `Tap for ${'{' + col + '}'}${ab.amount > 1 ? ' ×' + ab.amount : ''} (${shortName(ab.via)})`, onClick: () => send({ t: 'addMana', iid: c.iid, color: col, amount: ab.amount || 1 }) });
  items.push({ label: 'Counters…', onClick: () => openDialog('counters', { iid: c.iid }) });
  if (E.isCreature(st, c)) items.push({ label: '+1/+1 counter', onClick: () => send({ t: 'counter', iid: c.iid, kind: '+1/+1', delta: 1 }) });
  items.push({ label: 'Modify P/T or abilities…', onClick: () => openDialog('mod', { iid: c.iid }) });
  items.push({ sep: true });
  items.push({ label: E.isCreature(st, c) ? 'Destroy / dies' : 'Destroy', onClick: () => send({ t: 'move', iids: [c.iid], to: 'graveyard', verb: 'puts into the graveyard:' }) },
    { label: 'Sacrifice', onClick: () => send({ t: 'move', iids: [c.iid], to: 'graveyard', verb: 'sacrifices' }) },
    { label: 'Exile', onClick: () => send({ t: 'move', iids: [c.iid], to: 'exile', verb: 'exiles' }) },
    { label: "Return to owner's hand", onClick: () => send({ t: 'move', iids: [c.iid], to: 'hand', verb: 'returns to hand:' }) });
  const more = [
    { label: 'Deal damage from this…', onClick: () => dealDamageFrom(c) },
    { label: 'Point at it', onClick: () => net.ping(G.id, { iid: c.iid, seat: me }) },
    /Equipment|Aura/.test(d.type || '') ? { label: c.attachedTo ? 'Unattach' : 'Attach to…', onClick: async () => { if (c.attachedTo) return send({ t: 'attach', iid: c.iid, to: null }); const r = await pick({ prompt: 'Attach to which permanent?', filter: (k, id) => k === 'card' && st.cards[id]?.zone === 'battlefield' && id !== c.iid }); if (r?.length) send({ t: 'attach', iid: c.iid, to: r[0].id }); } } : null,
    { label: 'Put on top of library', onClick: () => send({ t: 'move', iids: [c.iid], to: 'library', pos: 'top' }) },
    { label: 'Put on bottom of library', onClick: () => send({ t: 'move', iids: [c.iid], to: 'library', pos: 'bottom' }) },
    { label: 'Give control to…', sub: st.players.map((p, i) => i === c.ctrl || p.lost ? null : { label: p.name, onClick: () => send({ t: 'control', iid: c.iid, to: i }) }).filter(Boolean) },
    { label: 'Create a token copy', onClick: () => send({ t: 'token', copyOf: c.iid }) },
    { label: c.faceDown ? 'Turn face up' : 'Turn face down', onClick: () => send({ t: 'faceDown', iid: c.iid, v: !c.faceDown }) },
    { label: 'Put a trigger reminder on the stack', onClick: () => openDialog('text', { title: 'Trigger', label: 'What happens?', init: (d.text || '').split('\n').find(l => /^(When|Whenever|At)/.test(l)) || '', onOk: t => send({ t: 'trigger', iid: c.iid, text: t }) }) },
    c.damage ? { label: 'Remove damage', onClick: () => send({ t: 'damageReset', iid: c.iid }) } : null,
    { label: c.noUntap ? 'Untaps normally' : "Doesn't untap", onClick: () => send({ t: 'noUntap', iid: c.iid, v: !c.noUntap }) },
    { label: c.sacEot ? 'Cancel end-step sacrifice' : 'Sacrifice at next end step', onClick: () => send({ t: 'sacEot', iid: c.iid, v: !c.sacEot }) },
    E.isCreature(st, c) ? (c.goaded ? { label: 'Remove goad', onClick: () => send({ t: 'goad', iid: c.iid, v: false }) } : { label: 'Goad…', sub: E.alive(st).filter(i => i !== c.ctrl).map(i => ({ label: `Goaded by ${st.players[i].name}`, onClick: () => send({ t: 'goad', iid: c.iid, v: true, by: i }) })) }) : null,
    st.combat && E.isCreature(st, c) && c.ctrl === st.turn.active && c.attacking == null ? { label: 'Mark as attacking…', sub: st.players.map((p, i) => i === c.ctrl || p.lost ? null : { label: p.name, onClick: () => send({ t: 'markAttack', iid: c.iid, d: i }) }).filter(Boolean) } : null,
  ].filter(Boolean);
  items.push({ label: 'More', sub: more });
  return items;
}

function zoneCardMenu(st, c, me) {
  const d = def(c); const z = c.zone; const mineOwner = c.owner === me;
  const items = [];
  if (z === 'command') items.push({ label: `Cast ${shortName(d.name)}`, primary: true, note: st.players[c.owner].tax[c.iid] ? `+${2 * st.players[c.owner].tax[c.iid]} tax` : '', onClick: () => { closeDialog(); startCast(c); } });
  if (z === 'graveyard' || z === 'exile') {
    if (!isType(d, 'Land')) items.push({ label: 'Cast it…', primary: true, onClick: () => { closeDialog(); startCast(c); } });
    else items.push({ label: 'Play land', onClick: () => { closeDialog(); playLand(c); } });
    for (const ab of activatedAbilities(d)) if (['Unearth'].includes(ab.keyword) && z === 'graveyard') items.push({ label: `Unearth ${ab.cost}`, onClick: () => { closeDialog(); keywordAbility(c, 'Unearth', ab.cost); } });
    if (z === 'graveyard' && st.auto && st.ghostArk?.[c.owner] === st.turn.n && isType(d, 'Creature') && E.isArtifactNow(st, c)) items.push({ label: 'Unearth {3}', note: 'Ghost Ark', onClick: () => { closeDialog(); keywordAbility(c, 'Unearth', '{3}'); } });
    if (z === 'graveyard' && mineOwner) for (const ab of activatedAbilities(d)) if (!ab.keyword && /from your graveyard/.test(ab.effect || ab.text)) items.push({ label: `Activate: ${ab.cost}`, note: 'return it', onClick: () => { closeDialog(); activate(c, ab); } });
    items.push({ label: 'Return to hand', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'hand', verb: 'returns to hand:' }); } },
      { label: 'Put onto the battlefield', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'battlefield', ctrl: me }); } },
      { label: 'Put onto the battlefield tapped', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'battlefield', ctrl: me, tapped: true }); } });
    if (z === 'graveyard') items.push({ label: 'Exile', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'exile' }); } });
    if (z === 'exile') { items.push({ label: 'Put into graveyard', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'graveyard' }); } }); if (c.exiledFaceDown) items.push({ label: 'Turn face up', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'exile' }); } }); }
    items.push({ label: 'Put on top of library', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'library', pos: 'top' }); } },
      { label: 'Put on bottom of library', onClick: () => { closeDialog(); send({ t: 'move', iids: [c.iid], to: 'library', pos: 'bottom' }); } });
  }
  return items;
}

function plateMenu(st, i, me) {
  const p = st.players[i];
  return [
    { label: 'Life, poison & commander damage…', primary: true, onClick: () => openDialog('life', { target: i }) },
    { label: 'Draw a card', onClick: () => send({ t: 'draw', target: i, n: 1 }) },
    { label: 'Graveyard', onClick: () => openZone(st, i, 'graveyard', me) },
    { label: 'Exile', onClick: () => openZone(st, i, 'exile', me) },
    { label: 'Command zone', onClick: () => openZone(st, i, 'command', me) },
    { label: 'Make monarch', onClick: () => send({ t: 'monarch', target: i }) },
    { label: 'Point at this player', onClick: () => net.ping(G.id, { player: i, seat: me }) },
  ];
}

function libraryMenu(st, i, me) {
  const mine = i === me;
  const num = (title, fn, init = 1) => () => openDialog('number', { title, label: 'How many?', init, min: 1, max: 99, onOk: fn });
  const items = [];
  if (mine) items.push(
    { label: 'Draw a card', primary: true, onClick: () => send({ t: 'draw', n: 1 }) },
    { label: 'Draw…', onClick: num('Draw cards', n => send({ t: 'draw', n }), 2) },
    { label: 'Scry…', onClick: num('Scry', n => openDialog('look', { owner: i, n, mode: 'scry' })) },
    { label: 'Surveil…', onClick: num('Surveil', n => openDialog('look', { owner: i, n, mode: 'surveil' })) },
    { label: 'Look at the top…', onClick: num('Look at top cards', n => { send({ t: 'peek', what: `the top ${n} card${n > 1 ? 's' : ''} of their library` }); openDialog('look', { owner: i, n, mode: 'look' }); }) },
    { label: 'Search library…', onClick: () => { send({ t: 'peek', what: 'their library (searching)' }); openSearch(i); } },
    { label: 'Shuffle', onClick: () => send({ t: 'shuffle' }) },
  );
  items.push(
    { label: 'Mill…', onClick: num('Mill', n => send({ t: 'mill', target: i, n })) },
    { label: 'Reveal the top…', onClick: num('Reveal top cards', n => openDialog('look', { owner: i, n, mode: 'reveal' })) },
    { label: 'Exile the top card', onClick: () => { const top = st.z[i].library.slice(-1); if (top.length) send({ t: 'move', iids: top, to: 'exile', verb: 'exiles from the top of the library:' }); } },
    { label: 'Exile the top card face down', onClick: () => { const top = st.z[i].library.slice(-1); if (top.length) send({ t: 'move', iids: top, to: 'exile', faceDown: true }); } },
  );
  if (!mine) items.push({ label: `Search ${st.players[i].name}'s library…`, onClick: () => { send({ t: 'peek', what: `${st.players[i].name}'s library` }); openSearch(i); } }, { label: `Shuffle ${st.players[i].name}'s library`, onClick: () => send({ t: 'shuffle', target: i }) });
  return items;
}

window.__zoneMenu = (e, c) => openMenu(e, def(c).name, zoneCardMenu(G.state, c, G.mySeat()));
const hiddenFrom = (c, me) => (c.exiledFaceDown || c.faceDown) && c.zone === 'exile' && c.owner !== me;
function openZone(st, i, zone, me) { openDialog('zone', { owner: i, zone, cardMenu: (e, c) => openMenu(e, hiddenFrom(c, me) ? 'Face-down card' : def(c).name, hiddenFrom(c, me) ? [{ label: "Only its owner can see or use a face-down card", disabled: true }] : zoneCardMenu(G.state, c, me)) }); }

// ---------------------------------------------------------------- hand
function Hand({ st, me }) {
  useSel(ui, s => { const { preview, menu, toast, ...rest } = s; return rest; });
  const ids = applyOrder(st.z[me].hand, 'hand');
  const n = ids.length;
  return html`<div class="hand"><div class="hand-cards" style=${{ '--n': n }}>
    ${ids.map((iid, k) => html`<div class=${'hslot' + (ui.get().dropOver === iid ? ' drop-over' : '')} style=${{ '--k': k }} key=${iid} ...${dragProps('hand', ids, iid)}><${Card} st=${st} c=${st.cards[iid]} size="l" onClick=${(e, c) => onCardClick(e, c, st, me)} extraClass=${[isPicked('card', iid) && 'picked', canPlayNow(st, me, st.cards[iid]) && 'playable', isTip(iid) && 'tip-card'].filter(Boolean).join(' ')} />${st.cards[iid].miracleDraw === st.turn.n ? html`<span class="miracle-badge" title="You drew this first this turn: Cast → Miracle casts it for its miracle cost">Miracle!</span>` : ''}</div>`)}
    ${!n ? html`<div class="hand-empty">No cards in hand</div>` : ''}
  </div><div class="hand-count"><${KwKeyButton} />${n} in hand · ${st.z[me].library.length} in library<small>Drag cards to rearrange</small></div></div>`;
}

// ---------------------------------------------------------------- stack
function StackPanel({ st, me }) {
  const u = useStore(ui);
  const [collapsed, setCollapsed] = useState(false);
  if (!st.stack.length) return null;
  const dec = A.currentDecision(st);
  const centered = u.stackCenter !== false && !(dec && dec.who === me); // step aside while you're choosing
  const items = st.stack.slice().reverse();
  const al = E.alive(st);
  const setMode = v => { try { localStorage.setItem('bt-stack-center', v ? '1' : '0'); } catch (e) { } ui.set({ stackCenter: v }); };
  const sIdx = it => st.stack.findIndex(s => s.id === it.id);
  const canMove = (it, dir) => { const j = sIdx(it) + (dir === 'up' ? 1 : -1); const y = st.stack[j]; return it.kind === 'trigger' && it.ctrl === me && y && y.kind === 'trigger' && y.ctrl === me && !(dec && [it.id, y.id].includes(dec.itemId)); };
  const itemMenu = (e, it) => openMenu(e, it.label || it.src, [
    canMove(it, 'up') ? { label: 'Move up (resolves sooner)', hint: 'Your triggers that went on the stack together can go in any order', onClick: () => send({ t: 'moveStack', id: it.id, dir: 'up' }) } : null,
    canMove(it, 'down') ? { label: 'Move down (resolves later)', onClick: () => send({ t: 'moveStack', id: it.id, dir: 'down' }) } : null,
    { label: it.kind === 'spell' ? 'Counter it (to graveyard)' : 'Remove from stack', danger: true, onClick: () => send({ t: 'removeStack', id: it.id, to: 'graveyard' }) },
    it.kind === 'spell' ? { label: "Return it to owner's hand", onClick: () => send({ t: 'removeStack', id: it.id, to: 'hand' }) } : null,
    it.kind === 'spell' ? { label: 'Exile it', onClick: () => send({ t: 'removeStack', id: it.id, to: 'exile' }) } : null,
    { label: 'Resolve the top item now (skip waiting)', onClick: () => send({ t: 'forceResolve' }) },
    st.auto && it.sc ? { label: 'Do this one by hand (stop the automation)', hint: 'Use this if the site is getting it wrong or someone is stuck choosing', onClick: () => send({ t: 'manual', id: it.id }) } : null,
  ]);
  const tname = t => t.kind === 'player' ? st.players[t.id]?.name : t.kind === 'spell' ? (s => s ? shortName(s.label || s.src) + ' (spell)' : 'a spell')(st.stack.find(x => x.id === t.id)) : t.kind === 'ability' || t.kind === 'stackAbility' ? (s => s ? shortName(s.src) + ' (ability)' : 'an ability')(st.stack.find(x => x.id === t.id)) : shortName(def(st.cards[t.id] || { name: '?' })?.name || '?');
  const kindLabel = it => it.kind === 'spell' ? 'spell' : it.kind === 'trigger' ? 'triggered ability' : 'activated ability';
  const Item = (it, k) => {
    const d = DB.cards[it.src] || DB.tokens[it.src];
    const zoom = e => hover(e, { iid: it.iid, d, c: st.cards[it.iid] });
    return html`<div class=${'st-item' + (k === 0 ? ' top' : '')} key=${it.id} onContextMenu=${e => { e.preventDefault(); itemMenu(e, it); }}>
      <div class="st-art" onMouseEnter=${zoom} onMouseLeave=${() => unhover()}>${it.img ? html`<img src=${it.img} alt="" />` : html`<div class="cardback"><span>♛</span></div>`}</div>
      <div class="st-body">
        <div class="st-kind"><span style=${{ color: SEAT_COLORS[it.ctrl] }}>${st.players[it.ctrl]?.name}</span> · ${kindLabel(it)}${k === 0 ? html` <b class="st-next">resolves next</b>` : ''} ${autoTag(st, it)}</div>
        <div class="st-name">${it.label || it.src}${it.x != null ? ` (X=${it.x})` : ''}</div>
        ${it.why ? html`<div class="st-why">${it.why}</div>` : ''}
        <div class="st-text">${richText(it.text)}</div>
        ${it.targets?.length ? html`<div class="st-tg">→ ${it.targets.map(tname).join(', ')}</div>` : ''}
      </div>
      <button class="iconbtn st-more" title="Counter, remove or resolve" onClick=${e => itemMenu(e, it)}>⋯</button>
    </div>`;
  };
  const picking = !!(dec && dec.who === me && dec.kind === 'announce' && dec.step === 'targets'); // keep the board clear while you click targets
  return html`<aside class=${'stack ' + (centered ? 'centered' : 'docked') + (collapsed || picking ? ' collapsed' : '')}>
    <div class="stack-h"><b>On the stack</b><span>${st.stack.length}</span>${st.stack.length > 1 ? html`<small>top resolves first</small>` : ''}
      <button class="btn small ghost" title=${centered ? 'Move the stack to the side' : 'Bring the stack to the center'} onClick=${() => setMode(!centered)}>${centered ? 'Move to side ⇥' : '⤢ Center'}</button>
      <button class="iconbtn" title=${collapsed ? 'Show' : 'Shrink'} onClick=${() => setCollapsed(!collapsed)}>${collapsed ? '▴' : '▾'}</button></div>
    ${!collapsed && !picking ? html`<div class="stack-list">${items.map(Item)}</div>` : ''}
    <div class="stack-foot">
      <div class="passes">${al.map(i => html`<span class=${'pass' + (st.passes[i] ? ' ok' : '')} style=${{ '--seat': SEAT_COLORS[i] }}>${st.passes[i] ? '✓ ' : '… '}${st.players[i].name}</span>`)}</div>
      ${dec ? html`<span class="hint">Waiting for ${st.players[dec.who]?.name} to choose…</span>` : !st.passes[me] && me >= 0 ? html`<button class="btn primary pulse" onClick=${() => send({ t: 'pass' })}>Continue</button>` : html`<span class="hint">Waiting on the others</span>`}
    </div>
  </aside>`;
}

// ---------------------------------------------------------------- combat bar
function CombatBar({ st, me }) {
  const u = useStore(ui);
  const step = st.turn.step;
  useEffect(() => { if (step !== 'attackers') ui.set({ attack: {}, attackTarget: null }); if (step !== 'blockers') ui.set({ block: {}, pendingBlocker: null }); }, [step, st.turn.n]);
  if (st.stack.length) return null;
  if (step === 'attackers' && st.turn.active === me && st.combat && !st.combat.declared) {
    const opps = E.alive(st).filter(i => i !== me);
    const tgt = u.attackTarget ?? opps[0];
    const n = Object.keys(u.attack).length;
    const declare = attacks => { const go = () => { send({ t: 'declareAttackers', attacks }); ui.set({ attack: {} }); }; const warn = A.attackReminders(st, me, attacks); if (!warn.length) return go(); openDialog('confirm', { title: 'Attack anyway?', text: warn.join(' '), ok: 'Attack anyway', onOk: go }); };
    const allIn = () => { const atk = {}; st.bf.forEach(a => { const c = st.cards[a]; if (c.ctrl === me && E.isCreature(st, c) && !c.tapped && (!c.sick || E.kwOf(st, c).has('haste')) && !/Defender/.test(def(c).text || '')) atk[a] = tgt; }); ui.set({ attack: atk }); };
    return html`<div class="combatbar">
      <b>Declare attackers</b><span>Click your creatures. Attacking:</span>
      <div class="seg">${opps.map(i => html`<button class=${tgt === i ? 'on' : ''} style=${{ '--seat': SEAT_COLORS[i] }} onClick=${() => ui.set({ attackTarget: i })}>${st.players[i].name}</button>`)}</div>
      <button class="btn small" onClick=${allIn}>All at ${st.players[tgt]?.name}</button>
      <button class="btn" onClick=${() => declare({})}>No attack</button>
      <button class="btn primary" disabled=${!n} onClick=${() => declare(u.attack)}>Attack with ${n}</button>
    </div>`;
  }
  if (step === 'blockers' && st.combat && E.defenders(st).includes(me) && !st.combat.blocksDone[me]) {
    const mine = Object.entries(st.combat.attackers).filter(([, d]) => +d === me).map(([a]) => a);
    const n = Object.keys(u.block).length;
    const nb = a => Object.values(u.block).filter(x => x === a).length;
    const menaceWarn = mine.filter(a => E.kwOf(st, st.cards[a]).has('menace') && nb(a) === 1);
    const sixWarn = mine.filter(a => /can't be blocked except by six or more creatures/.test(def(st.cards[a]).text || '') && nb(a) > 0 && nb(a) < 6);
    return html`<div class="combatbar block">
      <b>${mine.length} attacker${mine.length === 1 ? '' : 's'} coming at you</b><span>${!st.bf.some(i => { const c = st.cards[i]; return c.ctrl === me && E.isCreature(st, c) && !c.tapped; }) ? 'You have no untapped creatures to block with.' : u.pendingBlocker ? `Now click the attacker ${shortName(def(st.cards[u.pendingBlocker]).name)} blocks` : 'Click one of your untapped creatures, then the attacker it blocks.'}</span>
      ${menaceWarn.length ? html`<span class="tag warn">Menace needs 2+ blockers</span>` : ''}${sixWarn.length ? html`<span class="tag warn">${shortName(def(st.cards[sixWarn[0]]).name)} needs 6+ blockers</span>` : ''}
      <button class="btn" onClick=${() => send({ t: 'declareBlockers', blocks: {} })}>No blocks</button>
      <button class="btn primary" disabled=${!n || (st.auto && (menaceWarn.length || sixWarn.length))} title=${st.auto && menaceWarn.length ? 'A creature with menace needs two or more blockers' : st.auto && sixWarn.length ? "It can't be blocked except by six or more creatures" : ''} onClick=${() => { const go = () => { send({ t: 'declareBlockers', blocks: u.block }); ui.set({ block: {} }); }; if (menaceWarn.length) return openDialog('confirm', { title: 'Block anyway?', text: 'A creature with menace can only be blocked by two or more creatures.', ok: 'Block anyway', onOk: go }); go(); }}>Block with ${n}</button>
    </div>`;
  }
  return null;
}

// ---------------------------------------------------------------- arrows
function ArrowLayer({ st }) {
  const ref = useRef(); const [lines, setLines] = useState([]);
  const u = useStore(ui);
  useLayoutEffect(() => {
    let raf = requestAnimationFrame(() => {
      const root = ref.current?.parentElement; if (!root) return;
      const R = root.getBoundingClientRect();
      const center = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2 - R.left, r.top + r.height / 2 - R.top]; };
      const out = [];
      const atk = st.combat?.declared ? st.combat.attackers : u.attack;
      for (const [a, d] of Object.entries(atk || {})) {
        const ea = root.querySelector(`.card[data-iid="${a}"]`); const ed = root.querySelector(`.plate[data-seat="${d}"]`);
        if (ea && ed) out.push({ from: center(ea), to: center(ed), kind: 'atk' });
      }
      const blk = st.combat?.blocks && Object.keys(st.combat.blocks).length ? st.combat.blocks : u.block;
      for (const [b, a] of Object.entries(blk || {})) {
        const eb = root.querySelector(`.card[data-iid="${b}"]`); const ea = root.querySelector(`.card[data-iid="${a}"]`);
        if (eb && ea) out.push({ from: center(eb), to: center(ea), kind: 'blk' });
      }
      for (const it of st.stack) for (const t of it.targets || []) {
        const src = root.querySelector('.stack-top'); const el = t.kind === 'player' ? root.querySelector(`.plate[data-seat="${t.id}"]`) : root.querySelector(`.card[data-iid="${t.id}"]`);
        if (src && el && it === st.stack[st.stack.length - 1]) out.push({ from: center(src), to: center(el), kind: 'tgt' });
      }
      const sig = JSON.stringify(out.map(o => [o.from.map(Math.round), o.to.map(Math.round), o.kind]));
      if (sig !== ref.current._sig) { ref.current._sig = sig; setLines(out); }
    });
    return () => cancelAnimationFrame(raf);
  });
  return html`<svg class="arrows" ref=${ref}><defs>
    <marker id="ah-atk" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#ff5a4e" /></marker>
    <marker id="ah-blk" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#5ab4ff" /></marker>
    <marker id="ah-tgt" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#ffd25a" /></marker></defs>
    ${lines.map(l => { const [x1, y1] = l.from, [x2, y2] = l.to; const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - Math.abs(x2 - x1) * .15 - 20; return html`<path class=${'arrow ' + l.kind} d=${`M${x1},${y1} Q${mx},${my} ${x2},${y2}`} marker-end=${`url(#ah-${l.kind})`} />`; })}
  </svg>`;
}

// ---------------------------------------------------------------- log
function LogPanel({ st }) {
  const ref = useRef(); const stick = useRef(true);
  const [all, setAll] = useState(false); const [quiet, setQuiet] = useState(false);
  // follow new lines only while you're at the bottom, so reading back isn't interrupted
  useEffect(() => { if (ref.current && stick.current) ref.current.scrollTop = ref.current.scrollHeight; }, [st.log.length, all, quiet]);
  const onScroll = e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
  const lines = st.log.filter(l => quiet || !l.quiet); const shown = all ? lines : lines.slice(-300);
  return html`<aside class="log"><div class="log-h"><b>Game log</b><label class="log-q" title="Show mana taps, tapping and untapping"><input type="checkbox" checked=${quiet} onChange=${e => setQuiet(e.target.checked)} /> details</label><button class="iconbtn" onClick=${() => ui.set({ logOpen: false })}>✕</button></div>
    <div class="log-b" ref=${ref} onScroll=${onScroll}>${!all && lines.length > shown.length ? html`<button class="btn small ghost log-more" onClick=${() => { stick.current = false; setAll(true); }}>Show ${lines.length - shown.length} earlier lines</button>` : ''}${shown.map(l => html`<div class=${'ll' + (l.turnStart ? ' turn' : '') + (l.big ? ' big' : '') + (l.auto ? ' auto' : '') + (l.quiet ? ' quiet' : '')} style=${{ '--seat': l.p != null ? SEAT_COLORS[l.p] : '#999' }}>${l.msg}</div>`)}</div></aside>`;
}

// ---------------------------------------------------------------- undo banner / reveal / toasts
function UndoBanner({ g, undo, st, me }) {
  const u = useStore(ui);
  const [, force] = useState(0);
  useEffect(() => { if (!u.toast) return; const t = setTimeout(() => { ui.set({ toast: null }); }, 2600); return () => clearTimeout(t); }, [u.toast]);
  useEffect(() => { const t = setInterval(() => force(x => x + 1), 2000); return () => clearInterval(t); }, []);
  const toastEl = u.toast ? html`<div class="toast">${u.toast.text}</div>` : '';
  if (!undo) return toastEl;
  if (undo.notice) return html`${toastEl}${Date.now() - undo.ts < 10000 ? html`<div class="undobar note"><span style=${{ color: SEAT_COLORS[undo.seat] }}><b>${undo.byName}</b></span><span>${undo.text}</span></div>` : ''}`;
  const meUid = net.me().uid;
  const authorIsMe = undo.author === meUid && (undo.authorSeat === me || net.isLocal());
  return html`${toastEl}<div class="undobar">${authorIsMe ? html`<span><b>${undo.byName}</b> wants to walk back your action: “${undo.text}”</span><button class="btn primary" onClick=${() => g.approveUndo()}>Allow</button><button class="btn" onClick=${() => g.declineUndo()}>Decline</button>` : html`<span>Walk-back requested by ${undo.byName}: “${undo.text}” — waiting for ${st.players[undo.authorSeat]?.name}</span>${undo.by === meUid ? html`<button class="btn" onClick=${() => g.declineUndo()}>Cancel</button>` : ''}`}</div>`;
}

function RevealToast({ st }) {
  const [shown, setShown] = useState(null);
  const seen = useRef(0);
  useEffect(() => { const r = st.reveal; if (r && r.seq > seen.current) { seen.current = r.seq; setShown(r); const t = setTimeout(() => setShown(null), 9000); return () => clearTimeout(t); } }, [st.reveal?.seq]);
  if (!shown) return null;
  return html`<div class="reveal" onClick=${() => setShown(null)}><div class="rv-h">${st.players[shown.by]?.name} reveals</div><div class="rv-cards">${shown.iids.map(i => st.cards[i] ? html`<div class="rv-card"><${CardImg} c=${{ ...st.cards[i], faceDown: false }} d=${def({ ...st.cards[i], faceDown: false })} /></div>` : '')}</div><small>click to dismiss</small></div>`;
}

// ---------------------------------------------------------------- mulligan
function MulliganView({ st, me }) {
  const p = st.players[me]; const [bottom, setBottom] = useState([]);
  if (!p) return null;
  const free = st.players.length >= 3 ? 1 : 0;
  const need = Math.max(0, p.mull - free);
  const hand = st.z[me].hand;
  const sel = bottom.filter(i => hand.includes(i)).slice(0, need); // a choice made for another seat (hotseat) doesn't carry over
  const toggle = i => setBottom(sel.includes(i) ? sel.filter(x => x !== i) : sel.length < need ? [...sel, i] : sel);
  return html`<div class="overlay mull"><div class="mull-box">
    <h2>${p.kept ? 'Waiting for the others' : p.mull ? `Mulligan ${p.mull}` : 'Your opening hand'}</h2>
    ${!p.kept ? html`<p>${need ? `Choose ${need} card${need > 1 ? 's' : ''} to put on the bottom (${sel.length}/${need}).` : p.mull && free ? 'Your first mulligan is free in multiplayer — keep all seven.' : 'Keep these seven, or shuffle and draw a new seven.'}</p>` : ''}
    <div class="mull-hand">${hand.map(i => html`<div class=${'mull-card' + (sel.includes(i) ? ' bottom' : '')} onClick=${() => !p.kept && need && toggle(i)} onMouseEnter=${e => hover(e, { iid: i, c: st.cards[i], d: def(st.cards[i]) })} onMouseLeave=${() => unhover(i)}><${CardImg} c=${st.cards[i]} d=${def(st.cards[i])} />${bottom.includes(i) ? html`<span>bottom</span>` : ''}</div>`)}</div>
    ${!p.kept ? html`<div class="actions center"><button class="btn big" onClick=${() => { setBottom([]); send({ t: 'mulligan' }); }}>Mulligan</button><button class="btn big primary" disabled=${sel.length !== need} onClick=${() => { send({ t: 'keep', bottom: sel }); setBottom([]); }}>Keep${need ? ` ${7 - need}` : ''}</button></div>` : ''}
    <div class="mull-status">${st.players.map((q, i) => html`<span style=${{ color: SEAT_COLORS[i] }}>${q.name}: ${q.kept ? `kept${q.mull ? ` (${q.mull} mull)` : ''}` : q.mull ? `deciding (${q.mull} mull)` : 'deciding'}</span>`)}</div>
    <p class="hint">${st.players[st.first]?.name} goes first. Point at a card to read it. You can walk back a mulligan or keep with ↶ Undo in the top bar.</p>
    <div class="mull-cancel"><button class="btn small ghost" onClick=${restartTable}>Restart table</button><button class="btn small ghost danger-text" onClick=${cancelGame}>Cancel game</button></div>
  </div></div>`;
}

// ---------------------------------------------------------------- game over
function GameOver({ st, onLeave }) {
  const [hide, setHide] = useState(false);
  useEffect(() => { blip('win'); }, []);
  if (hide) return html`<button class="btn over-pill" onClick=${() => setHide(false)}>Game over — show result</button>`;
  const w = st.winner;
  return html`<div class="overlay over"><div class="over-box">
    <div class="over-crown">♛</div>
    <h2>${w != null ? `${st.players[w].name} wins` : 'No winner'}</h2>
    <p>${st.how}${st.turn.n ? ` · turn ${st.turn.n}` : ''}</p>
    <table class="over-table"><tr><th>Player</th><th>Deck</th><th>Life</th><th>Result</th></tr>${st.players.map((p, i) => html`<tr><td style=${{ color: SEAT_COLORS[i] }}>${p.name}</td><td>${p.deck} (${shortName(p.commander)})</td><td>${p.life}</td><td>${i === w ? 'Winner' : p.lost ? p.why : '—'}</td></tr>`)}</table>
    <p class="hint">Recorded in your records. Called it by mistake? Walk it back from the top bar.</p>
    <div class="actions center"><button class="btn" onClick=${() => setHide(true)}>Look at the board</button><button class="btn" onClick=${() => doWalkBack()}>↶ Walk back</button><button class="btn primary" onClick=${onLeave}>Back to lobby</button></div>
  </div></div>`;
}
