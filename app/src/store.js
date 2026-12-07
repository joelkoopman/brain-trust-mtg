// Shared UI store + game controller (turns the action log into state, sends actions, handles walk-backs).
import { useEffect, useState } from 'preact/hooks';
import { net } from './net.js';
import * as E from './engine.js';
import { def } from './cards.js';

export function createStore(init) {
  let s = init; const subs = new Set();
  return {
    get: () => s,
    set(patch) { s = { ...s, ...(typeof patch === 'function' ? patch(s) : patch) }; subs.forEach(f => f(s)); },
    sub(f) { subs.add(f); return () => subs.delete(f); },
  };
}
export const ui = createStore({ menu: null, dialog: null, preview: null, pick: null, toast: null, attack: {}, block: {}, pendingBlocker: null, logOpen: true, sound: localStorage.getItem('bt-sound') !== '0', hotseat: 0, pings: {}, stackCenter: localStorage.getItem('bt-stack-center') !== '0', dragging: null, dropOver: null });
export function useStore(store) { const [s, set] = useState(store.get()); useEffect(() => store.sub(set), [store]); return s; }

export const rand32 = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; };

export class GameController {
  constructor(id) {
    this.id = id; this.meta = null; this.keys = []; this.actions = []; this.state = E.newState(); this.undo = null;
    this.store = createStore({ st: this.state, meta: undefined, v: 0, undo: null, presence: {} });
    this.unsubs = [
      net.watchMeta(id, m => { this.meta = m; this.store.set({ meta: m }); }),
      net.watchActions(id, list => this.onActions(list)),
      net.watchUndo(id, u => { this.undo = u; this.store.set({ undo: u }); }),
      net.watchPings(id, p => ui.set({ pings: p })),
      net.watchPresence(id, p => this.store.set({ presence: p })),
    ];
    this.recorded = false;
  }
  close() { this.unsubs.forEach(u => u && u()); }
  onActions(list) {
    const keys = list.map(a => a.key);
    const prefixOk = this.keys.length <= keys.length && this.keys.every((k, i) => keys[i] === k);
    if (prefixOk) { for (let i = this.keys.length; i < list.length; i++) E.apply(this.state, list[i]); }
    else { this.state = E.replay(list); }
    this.keys = keys; this.actions = list;
    this.store.set({ st: this.state, v: this.store.get().v + 1 });
    this.afterChange();
  }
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
  async walkBack() {
    const a = this.lastAction(); if (!a || a.t === 'setup') return { ok: false, why: 'Nothing to walk back.' };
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
