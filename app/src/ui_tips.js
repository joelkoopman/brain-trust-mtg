// The tips line by your hand, and the private "What am I missing?" answer. Only you see either one.
import { useState, useEffect, useRef } from 'preact/hooks';
import { html } from './ui_parts.js';
import { ui, useSel } from './store.js';
import { def, shortName, isType } from './cards.js';
import * as E from './engine.js';
import { net } from './net.js';
import { tipsFor, canAttackNow } from './tips.js';
import { castWorks, usableAbilities, untappedMana } from './able.js';
import { boardSummary, callClaude } from './ui_judge.js';

export const tipsOn = () => ui.get().tips !== false;
export function setTips(on) { try { localStorage.setItem('bt-tips', on ? '1' : '0'); } catch (e) { } ui.set({ tips: on, tipCards: [] }); }

// One quiet line between your side of the table and your hand. Its height is always there, so the table doesn't jump.
export function TipLine({ g, st, me }) {
  const u = useSel(ui, s => ({ tips: s.tips, attack: s.attack }));
  const [tips, setT] = useState([]); const [gone, setGone] = useState({});
  const on = u.tips !== false; const v = g.store.get().v; const atk = JSON.stringify(u.attack || {});
  useEffect(() => {
    setT([]); if (!on) return; // an old tip must not linger after the board changes
    const t = setTimeout(() => { let r = []; try { r = tipsFor(g.state, me, { attacks: u.attack }); } catch (e) { console.error('tips failed', e); } setT(r); }, 250); // let quick changes settle first
    return () => clearTimeout(t);
  }, [v, me, atk, on]);
  const tip = on ? tips.find(t => !gone[t.key]) : null;
  const seen = useRef([]); if (tip && /^(?:trig|shroud):/.test(tip.key) && !seen.current.includes(tip.key)) seen.current.push(tip.key);
  useEffect(() => { if (seen.current.length) { const old = seen.current; seen.current = []; setGone(g0 => ({ ...g0, ...Object.fromEntries(old.map(k => [k, 1])) })); } }, [st.turn.n]); // these are worth saying once a game
  const cards = tip ? tip.iids.join() : '';
  useEffect(() => { ui.set({ tipCards: cards ? cards.split(',') : [] }); }, [cards]);
  useEffect(() => () => ui.set({ tipCards: [] }), []);
  return html`<div class="tipline"><${AdviceBox} g=${g} st=${st} me=${me} />${tip ? html`<div class=${'tip ' + (tip.level || '')} key=${tip.key}><span class="tip-i">💡</span><span class="tip-t" title=${tip.text}>${tip.text}</span><button class="iconbtn" title="Dismiss this tip" onClick=${() => setGone({ ...gone, [tip.key]: 1 })}>✕</button></div>` : ''}</div>`;
}

function AdviceBox({ g, st, me }) {
  const [advice, setAdvice] = useState(null); const ask = useRef(0);
  const close = () => { ask.current++; setAdvice(null); };
  useEffect(close, [me, st.turn.n]); // advice is about this turn's position
  if (st.over || st.phase !== 'play' || !st.players[me] || st.players[me].lost) return null;
  const go = async () => { const n = ++ask.current; setAdvice({ status: 'pending' }); const r = await askAdvice(g, me); if (ask.current === n) setAdvice(r); };
  return html`<div class="tipbox">
    <button class="btn small ghost tip-ask" title="Claude looks at the board and your hand and says what you might be overlooking. Only you see the answer." onClick=${() => advice ? close() : go()}>What am I missing?</button>
    ${advice ? html`<div class="advice"><div class="advice-h"><b>What am I missing?</b><small>Only you see this</small><button class="iconbtn" title="Close" onClick=${close}>✕</button></div>
      <div class="advice-b">${advice.status === 'pending' ? html`<i>Claude is looking at the board…</i>` : (advice.a || '').split('\n').filter(l => l.trim()).map(l => html`<p>${l.replace(/^\s*[-*•]\s+/, '• ').replace(/\*\*/g, '')}</p>`)}</div>
      ${advice.status !== 'pending' ? html`<button class="btn small" onClick=${go}>Look again</button>` : ''}</div>` : ''}
  </div>`;
}

const ADVICE_MODEL = 'claude-sonnet-5-6';
const ADVICE_SYSTEM = `You help one player in a casual Magic: The Gathering Commander game notice things they may be overlooking. You see the public board and that player's own hand; you don't know anyone else's hand, so never guess at specific cards in it.
Point out at most three things, most useful first, one line each starting with "- ". Good things to point out: a win or a loss that's close, a trigger or ability they could use, an order of plays that gets more value, an attack or block that's better or worse than it looks, a card in hand that fits this moment. Use only cards and abilities listed; read their text carefully and check mana, summoning sickness, tapped creatures and timing before suggesting a play. The site already pays costs, applies triggers and tracks life by itself, so don't remind them to do bookkeeping. If nothing important is being missed, say so in one line. Plain words, no preamble, under 110 words in total.`;

export function privateSummary(st, me) {
  const L = []; const hand = st.z[me].hand.map(i => st.cards[i]); const nm = c => def(c).name;
  L.push(`YOU ARE ${st.players[me].name}. It is ${st.turn.active === me ? 'your' : st.players[st.turn.active].name + "'s"} turn. Lands played this turn: ${st.players[me].landDrops} of ${E.landLimit(st, me)}. Mana you can still make: ${untappedMana(st, me)}.`);
  L.push(`Your hand: ${hand.map(c => `${nm(c)}${castWorks(st, me, c) ? ' [can play now]' : ''}`).join(', ') || 'empty'}.`);
  const cmd = st.z[me].command.map(i => st.cards[i]).filter(c => castWorks(st, me, c)); if (cmd.length) L.push(`You can cast from the command zone now: ${cmd.map(nm).join(', ')}.`);
  const mine = st.bf.map(i => st.cards[i]).filter(c => c.ctrl === me);
  const use = mine.flatMap(c => usableAbilities(st, me, c).map(({ ab }) => `${shortName(nm(c))}: ${ab.text}`)); if (use.length) L.push(`Abilities you can use now:\n${[...new Set(use)].slice(0, 15).join('\n')}`);
  const atk = mine.filter(c => canAttackNow(st, c)); if (atk.length) L.push(`Creatures able to attack this turn: ${atk.map(c => `${shortName(nm(c))} (${E.pt(st, c).join('/')}${[...E.kwOf(st, c)].length ? ', ' + [...E.kwOf(st, c)].join(', ') : ''})`).join('; ')}.`);
  const sick = mine.filter(c => E.isCreature(st, c) && !c.tapped && !canAttackNow(st, c)); if (sick.length) L.push(`Not able to attack this turn: ${sick.map(c => shortName(nm(c))).join(', ')}.`);
  return L.join('\n');
}
export async function askAdvice(g, me) {
  const st = g.state; const key = await net.getSecret('anthropicKey').catch(() => null);
  if (!key) return { status: 'error', a: 'No API key yet. Joel adds it on the Players page.' };
  const names = [...st.z[me].hand, ...st.z[me].command].map(i => def(st.cards[i]).name).join(' ');
  try {
    const a = await callClaude(key, { model: ADVICE_MODEL, max_tokens: 4000, system: ADVICE_SYSTEM, content: `${boardSummary(st, names)}\n\n${privateSummary(st, me)}\n\nWhat might I be missing right now?` });
    return { status: 'done', a: a || 'Nothing came back. Try again.' };
  } catch (e) { return { status: 'error', a: 'Couldn\'t get an answer: ' + e.message }; }
}
