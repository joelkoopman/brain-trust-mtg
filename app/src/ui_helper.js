// Resolve helper: after your spell/ability resolves, read its text and offer one-click effects.
import { useState } from 'preact/hooks';
import { cardIsScripted } from './auto.js';
import { html, pick, openDialog, richText, SEAT_COLORS } from './ui_parts.js';
import { def, DB, shortName, isType } from './cards.js';
import * as E from './engine.js';
import { getG, openSearch } from './ui_dialogs.js';

const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const num = (w, x) => w === 'X' ? (x || 0) : NUM[(w || '').toLowerCase()] ?? (parseInt(w) || 1);
const send = a => getG().send(a);

export function suggestions(st, r, me) {
  const t = (r.text || '').replace(/\([^)]*\)/g, '');
  const out = [];
  const add = (label, run, key) => { if (!out.some(o => o.key === (key || label))) out.push({ label, run, key: key || label }); };
  const tgtCards = (r.targets || []).filter(x => x.kind === 'card' && st.cards[x.id]?.zone === 'battlefield').map(x => x.id);
  const tgtPlayers = (r.targets || []).filter(x => x.kind === 'player').map(x => x.id);
  const opps = E.alive(st).filter(i => i !== me);
  const pickCard = async (prompt, filter) => { const res = await pick({ prompt, filter: (k, id) => k === 'card' && st.cards[id]?.zone === 'battlefield' && (!filter || filter(st.cards[id])) }); return res?.[0]?.id; };
  let m;
  // drawing
  if ((m = t.match(/(?:you )?draws? (a|one|two|three|four|five|X|\d+) cards?/i)) && !/each opponent draws|target opponent may have you draw|opponent may draw/i.test(t.slice(Math.max(0, m.index - 30), m.index + 30))) { const n = num(m[1], r.x); add(`Draw ${n}`, () => send({ t: 'draw', n })); }
  if ((m = t.match(/each opponent draws (a|one|two) card/i))) add('Each opponent draws', () => opps.forEach(o => send({ t: 'draw', target: o, n: num(m[1]) })));
  // searching
  if (/Search your library for/i.test(t)) {
    const f = /basic land/i.test(t) ? 'Basic' : (m = t.match(/for (?:a|an|up to \w+) (Forest|Plains|Island|Swamp|Mountain) card/)) ? m[1] : /creature card/.test(t) ? 'Creature' : '';
    add('Search library' + (f ? ` (${f})` : ''), () => openSearch(me, f));
  }
  // destroy / exile / bounce targets
  const removal = [['Destroy', /\bDestroy (?:up to (?:one|two) )?target/i, 'graveyard', 'destroys'], ['Exile', /\bExile (?:up to (?:one|two) )?target/i, 'exile', 'exiles'], ['Return to hand', /Return (?:up to (?:one|two) )?target (?:nonland )?(?:creature|permanent|nonland permanent|artifact|enchantment)[^.]*? to (?:its|their) owner's hand/i, 'hand', 'returns to hand:']];
  for (const [lbl, re, to, verb] of removal) if (re.test(t)) {
    if (tgtCards.length) tgtCards.forEach(id => add(`${lbl} ${shortName(def(st.cards[id]).name)}`, () => send({ t: 'move', iids: [id], to, verb }), lbl + id));
    else add(`${lbl} a target…`, async () => { const id = await pickCard(`${lbl}: choose the target`); if (id) send({ t: 'move', iids: [id], to, verb }); });
  }
  if (/Destroy all creatures|Exile all creatures|Destroy all non-Dragon creatures/i.test(t)) add(/with no counters/.test(t) ? 'Destroy creatures with no counters' : 'Wipe all creatures', () => { const ids = st.bf.filter(a => E.isCreature(st, st.cards[a]) && (/Exile all/.test(t) || !E.kwOf(st, st.cards[a]).has('indestructible')) && !(/non-Dragon/.test(t) && /Dragon/.test(def(st.cards[a]).type)) && !(/with no counters/.test(t) && Object.values(st.cards[a].counters || {}).some(v => v > 0))); send({ t: 'move', iids: ids, to: /Exile all/.test(t) ? 'exile' : 'graveyard', verb: /Exile all/.test(t) ? 'exiles' : 'destroys' }); });
  if (/Tap target creature/i.test(t)) { if (tgtCards.length) tgtCards.forEach(id => add(`Tap ${shortName(def(st.cards[id]).name)}`, () => send({ t: 'tap', iids: [id], v: true }), 'tap' + id)); else add('Tap a target…', async () => { const id = await pickCard('Tap which creature?'); if (id) send({ t: 'tap', iids: [id], v: true }); }); }
  // graveyard recursion
  if (/from (?:your|a|any) graveyard to (?:the battlefield|your hand)|onto the battlefield under your control/i.test(t)) add('Open graveyard', () => openDialog('zone', { owner: me, zone: 'graveyard', cardMenu: window.__zoneMenu }));
  // tokens
  if ((m = t.match(/create (a|one|two|three|four|five|X|\d+) (?:tapped )?(.*?) tokens?/i))) {
    const n = num(m[1], r.x); const phrase = m[2];
    const tok = Object.values(DB.tokens).find(tk => tk.name !== 'Copy' && new RegExp('\\b' + tk.name + '\\b').test(phrase));
    if (tok && !/copy/i.test(phrase)) add(`Create ${n} ${tok.name}${n > 1 ? 's' : ''}`, () => send({ t: 'token', tokenId: tok.id, n, tapped: /tapped/.test(m[0]) }));
    else add('Create tokens…', () => openDialog('tokens'));
  }
  if (/\bInvestigate\b/.test(t)) { const clue = Object.values(DB.tokens).find(tk => tk.name === 'Clue'); if (clue) add('Investigate (Clue)', () => send({ t: 'token', tokenId: clue.id })); }
  // life
  if ((m = t.match(/you gain (\d+|X|one|two|three) life/i))) { const n = num(m[1], r.x); add(`Gain ${n} life`, () => send({ t: 'life', target: me, delta: n })); }
  if ((m = t.match(/each opponent loses (\d+|X|one|two) life/i))) { const n = num(m[1], r.x); add(`Each opponent loses ${n}`, () => opps.forEach(o => send({ t: 'life', target: o, delta: -n }))); }
  if ((m = t.match(/you lose (\d+|X|one|two) life/i))) { const n = num(m[1], r.x); add(`Lose ${n} life`, () => send({ t: 'life', target: me, delta: -n })); }
  // damage
  if ((m = t.match(/deals (\d+|X) damage to each opponent/i))) { const n = num(m[1], r.x); add(`${n} damage to each opponent`, () => opps.forEach(o => send({ t: 'damage', src: r.iid, toPlayer: o, n }))); }
  if ((m = t.match(/deals (\d+|X) damage to each creature/i))) { const n = num(m[1], r.x); add(`${n} damage to each creature`, () => st.bf.filter(a => E.isCreature(st, st.cards[a])).forEach(a => send({ t: 'damage', src: r.iid, iid: a, n }))); }
  if ((m = t.match(/deals (\d+|X) damage to (any target|target creature|target player|target opponent|each of up to two target creatures)/i))) {
    const n = num(m[1], r.x);
    const doIt = tg => tg.kind === 'player' ? send({ t: 'damage', src: r.iid, toPlayer: tg.id, n }) : send({ t: 'damage', src: r.iid, iid: tg.id, n });
    if (r.targets?.length) r.targets.forEach(tg => add(`${n} damage to ${tg.kind === 'player' ? st.players[tg.id].name : shortName(def(st.cards[tg.id]).name)}`, () => doIt(tg), 'dmg' + tg.id));
    else add(`${n} damage to a target…`, async () => { const res = await pick({ prompt: `${n} damage to…`, players: true }); if (res?.[0]) doIt(res[0]); });
  }
  // counters
  if ((m = t.match(/put (a|one|two|three|X|\d+) \+1\/\+1 counters? on (target creature|each creature you control|each of up to two target creatures|it)/i))) {
    const n = num(m[1], r.x);
    if (/each creature you control/i.test(m[2])) add(`+${n} counter on each of your creatures`, () => st.bf.filter(a => st.cards[a].ctrl === me && E.isCreature(st, st.cards[a])).forEach(a => send({ t: 'counter', iid: a, kind: '+1/+1', delta: n })));
    else if (/it/.test(m[2]) && r.iid && st.cards[r.iid]?.zone === 'battlefield') add(`+${n} counter on ${shortName(def(st.cards[r.iid]).name)}`, () => send({ t: 'counter', iid: r.iid, kind: '+1/+1', delta: n }));
    else add(`+${n} +1/+1 counter on a creature…`, async () => { const id = await pickCard('Put counters on which creature?', c => E.isCreature(st, c)); if (id) send({ t: 'counter', iid: id, kind: '+1/+1', delta: n }); });
  }
  if (/support (\d|X)/i.test(t)) { const n = num(t.match(/support (\d|X)/i)[1], r.x); add(`Support ${n}`, async () => { const res = await pick({ prompt: `Support ${n}: choose up to ${n} other creatures`, max: n, filter: (k, id) => k === 'card' && E.isCreature(st, st.cards[id]) && id !== r.iid }); (res || []).forEach(x => send({ t: 'counter', iid: x.id, kind: '+1/+1', delta: 1 })); }); }
  if (/shield counter on each of up to three target creatures/i.test(t)) add('Shield counters (up to 3)', async () => { const res = await pick({ prompt: 'Up to three creatures get a shield counter', max: 3, filter: (k, id) => k === 'card' && E.isCreature(st, st.cards[id]) }); (res || []).forEach(x => send({ t: 'counter', iid: x.id, kind: 'shield', delta: 1 })); });
  if (/\bproliferate\b/i.test(t)) add('Proliferate…', () => proliferate(st, me));
  // library manipulation
  if ((m = t.match(/\bscry (\d)/i))) add(`Scry ${m[1]}`, () => openDialog('look', { owner: me, n: +m[1], mode: 'scry' }));
  if ((m = t.match(/\bsurveil (\d)/i))) add(`Surveil ${m[1]}`, () => openDialog('look', { owner: me, n: +m[1], mode: 'surveil' }));
  if ((m = t.match(/\bmills? (a card|one|two|three|four|five|\w+ cards)/i)) && !/each player mills/i.test(t)) { const n = num(m[1].replace(/ cards?/, '').replace('card', 'a')); add(`Mill ${n}`, () => send({ t: 'mill', n })); }
  if (/each player mills a card/i.test(t)) add('Each player mills 1', () => E.alive(st).forEach(i => send({ t: 'mill', target: i, n: 1 })));
  if ((m = t.match(/Look at the top (\w+) cards of your library/i))) { const n = num(m[1]); add(`Look at top ${n}`, () => openDialog('look', { owner: me, n, mode: 'look' })); }
  if (/you become the monarch/i.test(t)) add('Become the monarch', () => send({ t: 'monarch', target: me }));
  if (/Each player may discard their hand and draw (five|seven) cards/i.test(t)) add('Wheel my hand', () => { const n = num(t.match(/draw (five|seven)/i)[1]); send({ t: 'move', iids: st.z[me].hand.slice(), to: 'graveyard', verb: 'discards' }); send({ t: 'draw', n }); });
  if (/flip a coin/i.test(t)) add('Flip a coin', () => send({ t: 'roll', sides: 2 }));
  if (/choose one at random/i.test(t)) add('Roll for the random mode (d3)', () => send({ t: 'roll', sides: 3 }));
  return out;
}

async function proliferate(st, me) {
  const res = await pick({ prompt: 'Proliferate: choose permanents (with counters) and players (with poison)', max: 30, players: true, filter: (k, id) => k === 'player' ? st.players[id].poison > 0 : Object.values(st.cards[id]?.counters || {}).some(v => v > 0) });
  if (!res) return;
  send({ t: 'proliferate', iids: res.filter(x => x.kind === 'card').map(x => x.id), players: res.filter(x => x.kind === 'player').map(x => x.id) });
}

export function ResolveHelper({ st, me }) {
  const [dismissed, setDismissed] = useState({});
  const [done, setDone] = useState({});
  if (me < 0) return null;
  const items = (st.resolved || []).filter(r => r.ctrl === me && !r.auto && !(st.auto && cardIsScripted(r.src)) && !dismissed[r.seq] && st.seq - r.seq < 40).slice(-3).reverse();
  const withSug = items.map(r => ({ r, sug: suggestions(st, r, me) })).filter(x => x.sug.length);
  if (!withSug.length) return null;
  return html`<div class="helper">${withSug.map(({ r, sug }) => html`<div class="hp-item">
    <div class="hp-h"><span>Resolved: <b>${shortName(r.label || r.src)}</b></span><button class="iconbtn" title="Dismiss" onClick=${() => setDismissed({ ...dismissed, [r.seq]: 1 })}>✕</button></div>
    <div class="hp-text">${richText((r.text || '').split('\n').slice(0, 4).join('\n'))}</div>
    <div class="hp-btns">${sug.map(sg => html`<button class=${'btn small' + (done[r.seq + sg.key] ? ' done' : '')} onClick=${() => { setDone({ ...done, [r.seq + sg.key]: 1 }); sg.run(); }}>${done[r.seq + sg.key] ? '✓ ' : ''}${sg.label}</button>`)}<button class="btn small ghost" onClick=${() => setDismissed({ ...dismissed, [r.seq]: 1 })}>Done</button></div>
  </div>`)}</div>`;
}
