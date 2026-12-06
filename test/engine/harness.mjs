// Headless harness: build a game, place cards, cast, resolve with scripted choices, and check results.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '../../app/src/');
const cards = await import(SRC + 'cards.js');
const E = await import(SRC + 'engine.js');
const A = await import(SRC + 'auto.js');
cards.setDB(JSON.parse(fs.readFileSync(path.join(here, '../../carddb.json'), 'utf8')));
export { E, A, cards };
const { DB, def } = cards;

export function game(decks = ['Counter Blitz', 'Limit Break', 'Revival Trance'], auto = true, quick = false) {
  const st = E.newState(); const actions = []; let n = 0;
  const act = a => { a.seed = a.seed ?? ((++n) * 7919 + 13); actions.push(a); E.apply(st, a); return st; };
  act({ t: 'setup', p: 0, seats: decks.map((d, i) => ({ uid: 'u' + i, name: ['Ann', 'Bob', 'Cat', 'Dan'][i], deck: d, commander: DB.decks[d].commander })), seed: 42, first: 0, auto, quick });
  decks.forEach((_, i) => act({ t: 'keep', p: i, bottom: [] }));
  // move to main phase 1 of player 0
  act({ t: 'toStep', p: 0, step: 'main1' });
  const g = { st, act, actions };
  return g;
}
export function find(g, p, name, zones = ['library', 'hand', 'graveyard', 'exile', 'command']) {
  for (const z of zones) for (const iid of g.st.z[p][z]) if (g.st.cards[iid].name === name) return iid;
  for (const iid of g.st.bf) if (g.st.cards[iid].name === name && g.st.cards[iid].ctrl === p) return iid;
  throw new Error(`${name} not found for player ${p}`);
}
// place a card onto the battlefield quietly (no triggers), not summoning sick
export function put(g, p, name, counters) {
  const iid = find(g, p, name, ['library', 'hand', 'graveyard', 'command']);
  E.move(g.st, iid, 'battlefield', { ctrl: p, quiet: true });
  const c = g.st.cards[iid]; c.sick = false; c.tapped = false;
  if (counters) for (const k in counters) c.counters[k] = (c.counters[k] || 0) + counters[k];
  return iid;
}
export function toHand(g, p, name) { const iid = find(g, p, name, ['hand', 'library', 'graveyard', 'exile', 'command']); if (g.st.cards[iid].zone !== 'hand') E.move(g.st, iid, 'hand'); return iid; }
export function toGy(g, p, name) { const iid = find(g, p, name, ['library', 'hand']); E.move(g.st, iid, 'graveyard'); return iid; }
export function cast(g, p, name, extra = {}) { const iid = g.st.cards[name] ? name : find(g, p, name, ['hand', 'library', 'command', 'graveyard', 'exile']); if (g.st.cards[iid].zone === 'library') E.move(g.st, iid, 'hand'); g.act({ t: 'cast', p, iid, ...extra }); return iid; }
export function activate(g, p, iid, re, extra = {}) {
  const c = g.st.cards[iid]; const ab = cards.activatedAbilities(def(c)).find(a => re.test(a.text));
  if (!ab) throw new Error('no ability ' + re + ' on ' + def(c).name);
  const removeCounter = (ab.cost.match(/Remove (?:a|an|one) ([+\-\w\/]+) counter from (?:this|it)/) || [])[1];
  g.act({ t: 'activate', p, iid, text: ab.text, tap: /\{T\}/.test(ab.cost), sacrifice: /Sacrifice this/.test(ab.cost), removeCounter, ...extra });
}
// default chooser: sensible answers so tests only override what they care about
export function defaultAnswer(g, d) {
  const s = d.spec;
  if (d.kind === 'announce') {
    if (s.type === 'mode') return { mode: s.options.slice(0, s.min).map(o => o.v) };
    if (s.type === 'targets') { const tg = []; s.groups.forEach((gr, i) => { let opts = gr.options; if (gr.distinct != null) opts = opts.filter(o => !(tg[gr.distinct] || []).some(x => x.id === o.id)); tg.push(opts.slice(0, Math.min(gr.max, Math.max(gr.min, 1))).map(o => ({ kind: o.kind, id: o.id }))); }); return { tg }; }
    if (s.type === 'cards') return { cost: s.options.slice(0, s.min) };
    if (s.type === 'pick') return { cost: s.options[0].v };
  }
  if (s.type === 'yesno') return true;
  if (s.type === 'cards') return (s.preselect && s.preselect.length >= s.min ? s.preselect : s.options.slice(0, Math.max(s.min, Math.min(s.max, 1)))).slice(0, s.max);
  if (s.type === 'pick') return s.options[0].v;
  if (s.type === 'number') return s.max;
  if (s.type === 'distribute') return { [s.options[0]]: s.total };
  if (s.type === 'arrange') return { top: s.cards };
  return null;
}
// resolve everything; answers: list of functions/values consumed in order for decisions (announce or resolve)
export function resolveAll(g, answers = [], opts = {}) {
  const q = answers.slice(); const seen = [];
  for (let guard = 0; guard < 200; guard++) {
    const d = A.currentDecision(g.st);
    if (d) {
      seen.push({ kind: d.kind, type: d.spec.type, prompt: d.spec.prompt || (d.spec.groups || []).map(x => x.prompt).join(' / '), who: d.who, title: d.title });
      const isAnn = x => x && typeof x === 'object' && !Array.isArray(x) && ('tg' in x || 'mode' in x || 'cost' in x);
      while (q.length && d.kind === 'resolve' && isAnn(q[0])) q.shift(); // that announce was answered automatically
      let v = (q.length && !(d.kind === 'announce' && q[0] !== undefined && typeof q[0] !== 'function' && !isAnn(q[0]))) ? q.shift() : undefined;
      if (typeof v === 'function') v = v(d, g); if (v === undefined) v = defaultAnswer(g, d);
      if (d.kind === 'announce') g.act({ t: 'announce', p: d.who, id: d.itemId, ...v });
      else g.act({ t: 'choose', p: d.who, v });
      continue;
    }
    if (!g.st.stack.length || (opts.stopWhen && opts.stopWhen(g))) break;
    for (const i of E.alive(g.st)) g.act({ t: 'pass', p: i });
  }
  return seen;
}
export const names = (g, ids) => ids.map(i => def(g.st.cards[i]).name);
export const ctr = (g, iid, k = '+1/+1') => g.st.cards[iid].counters[k] || 0;
let fails = 0, passes = 0; const out = [];
export function check(name, cond, info) { if (cond) passes++; else { fails++; out.push(`✗ ${name}${info !== undefined ? ' — ' + JSON.stringify(info) : ''}`); } }
export function report() { for (const l of out) console.log(l); console.log(`${passes} passed, ${fails} failed`); return fails; }
export function errors(g) { return g.st.log.filter(l => /⚠/.test(l.msg)).map(l => l.msg); }
