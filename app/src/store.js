// Shared UI store + game controller (turns the action log into state, sends actions, handles walk-backs).
import { useEffect, useState, useRef } from 'preact/hooks';
import { net } from './net.js';
import * as E from './engine.js';
import { def } from './cards.js';
import * as A from './auto.js';
import { botMove, PACE } from './bot.js';

export function createStore(init) {
  let s = init; const subs = new Set();
  return {
    get: () => s,
    set(patch) { s = { ...s, ...(typeof patch === 'function' ? patch(s) : patch) }; subs.forEach(f => f(s)); },
    sub(f) { subs.add(f); return () => subs.delete(f); },
  };
}
export const ui = createStore({ menu: null, dialog: null, preview: null, pick: null, toast: null, attack: {}, block: {}, pendingBlocker: null, logOpen: true, sound: localStorage.getItem('bt-sound') !== '0', hotseat: 0, pings: {}, stackCenter: localStorage.getItem('bt-stack-center') !== '0', tips: localStorage.getItem('bt-tips') !== '0', tipCards: [], dragging: null, dropOver: null });
export function useStore(store) { const [s, set] = useState(store.get()); useEffect(() => store.sub(set), [store]); return s; }
// Re-render only when the selected part changes (a hover or a toast shouldn't redraw the whole table).
const shallowEq = (a, b) => { if (a === b) return true; if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false; const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every(k => a[k] === b[k]); };
export function useSel(store, sel) {
  const selRef = useRef(sel); selRef.current = sel;
  const [v, set] = useState(() => sel(store.get()));
  useEffect(() => store.sub(s => { const nv = selRef.current(s); set(old => shallowEq(old, nv) ? old : nv); }), [store]);
  return shallowEq(v, sel(store.get())) ? v : sel(store.get());
}

export const rand32 = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; };

export class GameController {
  constructor(id) {
    this.id = id; this.meta = null; this.keys = []; this.actions = []; this.state = E.newState(); this.undo = null;
    this.store = createStore({ st: this.state, meta: undefined, v: 0, undo: null, presence: {} });
    this.unsubs = [
      net.watchMeta(id, m => { this.meta = m; this.store.set({ meta: m }); this.botTick(); }),
      net.watchActions(id, list => this.onActions(list)),
      net.watchUndo(id, u => { this.undo = u; this.store.set({ undo: u }); }),
      net.watchPings(id, p => ui.set({ pings: p })),
      net.watchPresence(id, p => { this.store.set({ presence: p }); this.botTick(); }),
    ];
    this.botAvoid = {}; this.botAvoidTurn = -1; this.botLast = null; this.botT = null;
    this.recorded = false;
  }
  close() { this.unsubs.forEach(u => u && u()); clearTimeout(this.botT); this.botT = null; this.closed = true; }
  onActions(list) {
    const keys = list.map(a => a.key);
    const prefixOk = this.keys.length <= keys.length && this.keys.every((k, i) => keys[i] === k);
    this.cps = this.cps || [];
    if (prefixOk) { for (let i = this.keys.length; i < list.length; i++) { E.apply(this.state, list[i]); this.checkpoint(i + 1); } }
    else {
      // an undo or rewind: start from the latest saved state before the change instead of replaying the whole game
      let m = 0; while (m < keys.length && m < this.keys.length && keys[m] === this.keys[m]) m++;
      this.cps = this.cps.filter(c => c.n <= m);
      const cp = this.cps[this.cps.length - 1];
      this.state = cp ? structuredClone(cp.st) : E.newState();
      for (let i = cp ? cp.n : 0; i < list.length; i++) { E.apply(this.state, list[i]); this.checkpoint(i + 1); }
    }
    this.keys = keys; this.actions = list;
    this.store.set({ st: this.state, v: this.store.get().v + 1 });
    this.afterChange();
    this.botCheckProgress();
    this.botTick();
  }
  checkpoint(n) { if (n % 100 === 0 && !this.cps.some(c => c.n === n)) this.cps.push({ n, st: structuredClone(this.state) }); }
  // ------------------------------------------------ computer seats
  // Exactly one client moves for the computer: the lowest-numbered person who is at the table (the only one when local).
  hasBots() { return this.state.players.some(x => x.bot); }
  isBotDriver() {
    if (net.isLocal()) return true;
    const me = net.me(); if (!me) return false;
    const pres = this.store.get().presence || {};
    const humans = this.state.players.map((x, i) => (!x.bot ? i : -1)).filter(i => i >= 0);
    const here = humans.filter(i => pres[this.state.players[i].uid]);
    const driver = here.length ? here[0] : humans.find(i => this.state.players[i].uid === this.meta?.host) ?? humans[0];
    return driver != null && this.state.players[driver].uid === me.uid;
  }
  botSig() { const st = this.state; return JSON.stringify([st.log.length, st.decision, st.stack, st.passes, st.turn, st.combat, st.players.map(q => [q.life, q.kept, q.mull]), Object.values(st.z).map(z => [z.hand.length, z.library.length, z.graveyard.length])]); }
  botCheckProgress() {
    const L = this.botLast; if (!L) return;
    const last = this.lastAction(); if (!last || last.key !== L.key) return;
    this.botLast = null;
    if (this.state.droppedSeq === this.actions.length) return; // someone else moved first, so this move was dropped: the next tick tries again
    if (this.botSig() !== L.sig) return;
    const a = L.a;
    if (a.iid && ['cast', 'playLand', 'activate', 'batch', 'move'].includes(a.t)) { (this.botAvoid[L.p] = this.botAvoid[L.p] || new Set()).add(a.iid); return; }
    if (this.isBotDriver()) net.setMeta(this.id, { botsPaused: true, botsWhy: 'The computer got stuck and stopped. Do its move by hand, or press Let the computer continue.' }).catch(() => { });
  }
  botTick() {
    clearTimeout(this.botT); this.botT = null;
    const st = this.state; if (this.closed || !st.players.length || st.over || !this.hasBots() || this.meta?.botsPaused || this.meta?.status === 'lobby') return;
    if (!this.isBotDriver()) return;
    if (st.turn.n !== this.botAvoidTurn) { this.botAvoid = {}; this.botAvoidTurn = st.turn.n; }
    const d = A.currentDecision(st);
    const order = d ? [d.who] : st.players.map((_, i) => (st.turn.active + i) % st.players.length);
    for (const p of order) {
      if (!st.players[p]?.bot || st.players[p].lost) continue;
      let m = null; try { m = botMove(st, p, this.botAvoid[p]); } catch (e) { console.error('computer move failed', e); this.pauseBots('The computer hit a problem and stopped. Do its move by hand, or press Continue it to let it try again.'); return; }
      if (!m) continue;
      const seq = st.seq;
      // the pause before a move runs once per move: other people's clicks in the meantime don't start it over
      const where = [st.turn.n, st.turn.step, st.stack.map(x => x.id), d ? [d.itemId, d.step, st.decision?.answers?.length] : null];
      const k = JSON.stringify([where, p, m.a]); const now = Date.now(); if (this.botDue?.k !== k) this.botDue = { k, at: now + (PACE[m.kind] || 800) };
      this.botT = setTimeout(async () => {
        this.botT = null;
        if (this.closed || this.state.seq !== seq || this.meta?.botsPaused) return this.botTick();
        this.botDue = null; const sig = this.botSig();
        let key; try { key = await this.send({ ...m.a, p, after: seq, bot: true }); } catch (e) { console.error('computer move not saved', e); if (!this.closed && !this.botT) this.botT = setTimeout(() => this.botTick(), 3000); return; }
        this.botLast = { key, p, a: m.a, sig };
        // the same move made over and over at the same point means it's stuck, even if the log keeps moving
        this.botSame = this.botSame?.same === k ? { same: k, n: this.botSame.n + 1 } : { same: k, n: 1 };
        if (this.botSame.n >= 6 && !['pass', 'next'].includes(m.a.t)) { this.botSame = null; this.pauseBots('The computer got stuck and stopped. Do its move by hand, or press Continue it to let it try again.'); return; }
        if (this.lastAction()?.key === key) this.botCheckProgress();
      }, Math.max(0, this.botDue.at - now));
      return;
    }
  }
  pauseBots(why) { if (this.hasBots()) return net.setMeta(this.id, { botsPaused: true, botsWhy: why || '' }).catch(() => { }); }
  resumeBots() { this.botAvoid = {}; return net.setMeta(this.id, { botsPaused: false, botsWhy: '' }).catch(() => { }); }
  afterChange() {
    const st = this.state;
    if (st.over && !this.recorded && this.meta && this.meta.status !== 'over') {
      this.recorded = true;
      const rec = { ended: Date.now(), started: this.meta.startedAt || this.meta.created, name: this.meta.name, how: st.how, turns: st.turn.n, winner: st.winner, winnerName: st.winner != null ? st.players[st.winner].name : null, winnerUid: st.winner != null ? st.players[st.winner].uid : null, players: st.players.map(p => ({ uid: p.uid, name: p.name, deck: p.deck, commander: p.commander, life: p.life, out: p.lost ? p.why : null })) };
      net.writeRecord(this.id, rec).catch(() => { });
      net.setMeta(this.id, { status: 'over', winnerName: rec.winnerName || '—' }).catch(() => { });
    }
    if (!st.over && this.meta?.status === 'over') { net.setMeta(this.id, { status: 'playing', winnerName: '' }).catch(() => { }); net.deleteRecord(this.id).catch(() => { }); this.recorded = false; }
  }
  mySeat() {
    const me = net.me(); const seats = this.state.players.length ? this.state.players : Object.values(this.meta?.seats || {});
    const mine = seats.map((s, i) => s.uid === me?.uid ? i : -1).filter(i => i >= 0);
    if (mine.length > 1) return mine.includes(ui.get().hotseat) ? ui.get().hotseat : mine[0];
    return mine.length ? mine[0] : -1;
  }
  async send(a) {
    const p = a.p ?? this.mySeat();
    const act = { ...a, p };
    act.seed = rand32(); // every action carries fresh randomness (shuffles, coin flips, "at random" effects); replays reuse it
    Object.keys(act).forEach(k => act[k] === undefined && delete act[k]);
    return net.push(this.id, JSON.parse(JSON.stringify(act)));
  }
  judgeAsk(q) { return net.askJudge(this.id, q); }
  lastAction() { return this.actions[this.actions.length - 1]; }
  describe(a) {
    if (!a) return '';
    const seq = this.actions.indexOf(a) + 1;
    const l = this.state.log.filter(x => x.s === seq && !x.turnStart).map(x => x.msg);
    const names = { pass: 'Continue', next: 'Next step', endTurn: 'End turn', toStep: 'Jump to step', tap: 'Tap/untap', addMana: 'Tap for mana', clearPool: 'Clear mana pool', declareAttackers: 'Declare attackers', declareBlockers: 'Declare blockers' };
    return l.slice(0, 2).join(' · ') || names[a.t] || a.t;
  }
  async walkBack(expectKey) {
    const a = this.lastAction(); if (!a || a.t === 'setup') return { ok: false, why: 'Nothing to walk back.' };
    if (expectKey && a.key !== expectKey) return { ok: false, why: 'Someone did something else just now, so nothing was undone.' };
    if (this.hasBots()) await this.pauseBots('Paused after an undo, so the computer doesn\'t just redo its move.');
    await net.removeAction(this.id, a.key); return { ok: true };
  }
  // index of the first action of the current turn (the action that began it), for the rewind list
  turnStartIndex() {
    const st = this.state; const ts = [...st.log].reverse().find(l => l.turnStart);
    return ts ? ts.s - 1 : 1; // keep setup
  }
  async rewindTo(idx) {
    // keep actions [0, idx); remove the rest
    const keys = this.actions.slice(Math.max(1, idx)).map(a => a.key);
    const d = this.describe(this.actions[Math.max(1, idx)]);
    if (keys.length && this.hasBots()) await this.pauseBots('Paused after a rewind, so the computer doesn\'t just redo its moves.');
    if (keys.length) await net.removeActions(this.id, keys);
    if (keys.length) this.noteUndo(`rewound ${keys.length} action${keys.length > 1 ? 's' : ''}, back to before “${d}”`);
  }
  // tell everyone at the table who walked something back (shown briefly as a banner)
  noteUndo(text) { const me = this.mySeat(); net.setUndo(this.id, { notice: true, byName: this.state.players[me]?.name || net.me()?.name || 'Someone', seat: me, text, ts: Date.now() }).catch(() => { }); }
  // back to seating with the same seats; the game so far is thrown away
  async restart() {
    await net.setMeta(this.id, { status: 'lobby', winnerName: '', startedAt: null });
    const keys = this.actions.map(a => a.key); if (keys.length) await net.removeActions(this.id, keys);
    await net.setUndo(this.id, null).catch(() => { }); await net.deleteRecord(this.id).catch(() => { });
    this.recorded = false;
  }
  async cancel() { await net.deleteRecord(this.id).catch(() => { }); await net.deleteGame(this.id); }
  async approveUndo() { const u = this.undo; if (!u) return; if (this.lastAction()?.key === u.key) await net.removeAction(this.id, u.key); await net.setUndo(this.id, null); }
  async declineUndo() { await net.setUndo(this.id, null); }
}

export function cardName(st, iid) { const c = st.cards[iid]; return c ? def(c).name : '?'; }
