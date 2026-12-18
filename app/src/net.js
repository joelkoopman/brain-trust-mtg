// Sync layer. Firebase Realtime Database when configured; otherwise a local (single-browser) store for testing.
import { FIREBASE_CONFIG } from './config.js';

export const emailKey = e => (e || '').toLowerCase().replace(/\./g, ',');
let impl = null;

export function isFirebase() { return !!FIREBASE_CONFIG?.apiKey; }

export async function initNet() {
  if (isFirebase()) impl = await firebaseImpl(); else impl = localImpl();
  return impl;
}
export const net = new Proxy({}, { get: (_, k) => (...a) => impl[k](...a) });

// ---------------------------------------------------------------- Firebase
async function firebaseImpl() {
  const { initializeApp } = await import('firebase/app');
  const A = await import('firebase/auth');
  const D = await import('firebase/database');
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = A.getAuth(app);
  const db = D.getDatabase(app);
  const R = p => D.ref(db, p);
  let user = null; let presenceWatch = null;
  return {
    mode: 'firebase', isLocal: () => false,
    onUser(cb) {
      return A.onAuthStateChanged(auth, async u => {
        if (!u) { user = null; cb(null); return; }
        user = { uid: u.uid, name: (u.displayName || u.email || 'Player').split(' ')[0], fullName: u.displayName, email: u.email, photo: u.photoURL };
        // The database rules decide who is the admin (only the admin may read the whole allowlist) and who may play.
        let admin = false, allowed = false, failed = false;
        // "permission denied" means no; anything else (offline, a hiccup) is retried, and if it keeps failing we say so
        const tryGet = async path => { for (let k = 0; k < 3; k++) { try { return { ok: true, v: (await D.get(R(path))).val() }; } catch (e) { if (/permission/i.test(e?.message || e?.code || '')) return { ok: false, denied: true }; await new Promise(r => setTimeout(r, 600 * (k + 1))); } } return { ok: false, denied: false }; };
        const ad = await tryGet('allowed'); admin = ad.ok;
        if (!admin) { const al = await tryGet('allowed/' + emailKey(u.email)); allowed = al.ok && al.v === true; failed = !al.ok && !al.denied && !ad.denied; }
        else allowed = true;
        user.allowed = allowed; user.admin = admin; user.checkFailed = failed;
        if (allowed) { try { const pr = (await D.get(R('users/' + u.uid))).val(); if (pr?.name) user.name = pr.name; await D.update(R('users/' + u.uid), { email: u.email, name: user.name }); } catch { } }
        cb(user);
      });
    },
    async signIn() { const p = new A.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); await A.signInWithPopup(auth, p); },
    async signOut() { await A.signOut(auth); },
    me: () => user,
    async setMyName(name) { user.name = name; await D.update(R('users/' + user.uid), { name }); },
    watchGames(cb) { return D.onValue(D.query(R('gameIndex'), D.orderByChild('created'), D.limitToLast(30)), s => { const v = s.val() || {}; cb(Object.entries(v).map(([id, g]) => ({ id, ...g })).sort((a, b) => b.created - a.created)); }); },
    async createGame(name) {
      const r = D.push(R('games'));
      const meta = { name, created: Date.now(), host: user.uid, status: 'lobby', seats: {} };
      await D.set(r, { meta });
      await D.set(R('gameIndex/' + r.key), { name, created: meta.created, host: user.uid, status: 'lobby', players: '' });
      return r.key;
    },
    watchMeta(id, cb) { return D.onValue(R(`games/${id}/meta`), s => cb(s.val())); },
    async setSeat(id, i, seat) { await D.set(R(`games/${id}/meta/seats/${i}`), seat); },
    async setMeta(id, patch) {
      await D.update(R(`games/${id}/meta`), patch);
      const idx = {}; if (patch.status) idx.status = patch.status; if (patch.players != null) idx.players = patch.players; if (patch.winnerName != null) idx.winnerName = patch.winnerName;
      if (Object.keys(idx).length) await D.update(R('gameIndex/' + id), idx);
    },
    async deleteGame(id) { await D.remove(R('games/' + id)); await D.remove(R('gameIndex/' + id)); },
    watchActions(id, cb) {
      // cb(list) with [{key, ...action}] sorted by key
      const q = D.query(R(`games/${id}/actions`), D.orderByKey());
      const map = new Map(); let t = null;
      const emit = () => { t = null; cb([...map.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([key, v]) => ({ key, ...v }))); };
      const sched = () => { if (!t) t = setTimeout(emit, 0); };
      const u1 = D.onChildAdded(q, s => { map.set(s.key, s.val()); sched(); });
      const u2 = D.onChildRemoved(q, s => { map.delete(s.key); sched(); });
      return () => { u1(); u2(); };
    },
    async push(id, action) { const r = D.push(R(`games/${id}/actions`)); await D.set(r, { ...action, uid: user.uid, ts: D.serverTimestamp() }); return r.key; },
    async removeAction(id, key) { await D.remove(R(`games/${id}/actions/${key}`)); },
    async removeActions(id, keys) { const u = {}; keys.forEach(k => u[`games/${id}/actions/${k}`] = null); await D.update(D.ref(db), u); },
    watchJudge(id, cb) { return D.onValue(D.query(R(`games/${id}/judge`), D.orderByKey(), D.limitToLast(30)), s => { const v = s.val() || {}; cb(Object.entries(v).map(([k, x]) => ({ key: k, ...x }))); }); },
    async askJudge(id, q) { const r = D.push(R(`games/${id}/judge`)); await D.set(r, { ...q, uid: user.uid, ts: Date.now(), status: 'pending' }); return r.key; },
    async answerJudge(id, key, patch) { await D.update(R(`games/${id}/judge/${key}`), patch); },
    async getSecret(name) { try { return (await D.get(R('config/' + name))).val(); } catch { return null; } },
    async fileReport(rep) { const r = D.push(R('reports')); await D.set(r, { ...rep, uid: user.uid }); return r.key; },
    watchReports(cb) { return D.onValue(D.query(R('reports'), D.orderByKey(), D.limitToLast(50)), s => cb(Object.entries(s.val() || {}).map(([id, r]) => ({ id, ...r })).reverse())); },
    async deleteReport(id) { await D.remove(R('reports/' + id)); },
    async setSecret(name, v) { await D.set(R('config/' + name), v || null); },
    watchUndo(id, cb) { return D.onValue(R(`games/${id}/undo`), s => cb(s.val())); },
    async setUndo(id, v) { await D.set(R(`games/${id}/undo`), v); },
    async writeRecord(id, rec) { await D.set(R('records/' + id), rec); },
    async deleteRecord(id) { await D.remove(R('records/' + id)); },
    watchRecords(cb) { return D.onValue(R('records'), s => { const v = s.val() || {}; cb(Object.entries(v).map(([id, r]) => ({ id, ...r })).sort((a, b) => b.ended - a.ended)); }); },
    watchAllowed(cb) { return D.onValue(R('allowed'), s => cb(Object.keys(s.val() || {}).map(k => k.replace(/,/g, '.')))); },
    async allow(email, v) { await D.set(R('allowed/' + emailKey(email)), v ? true : null); },
    async ping(id, data) { await D.set(R(`games/${id}/ping/${user.uid}`), { ...data, ts: Date.now() }); },
    watchPings(id, cb) { return D.onValue(R(`games/${id}/ping`), s => cb(s.val() || {})); },
    async setPresence(id, seat) {
      const r = R(`games/${id}/presence/${user.uid}`);
      const mark = async () => { await D.onDisconnect(r).remove(); await D.set(r, { seat, ts: Date.now() }); };
      await mark();
      // after a network blip (laptop sleep, Wi-Fi change) Firebase drops the presence entry: put it back once reconnected
      if (presenceWatch && presenceWatch.id !== id) { presenceWatch.off(); presenceWatch = null; }
      if (!presenceWatch) { let first = true; const off = D.onValue(R('.info/connected'), s => { if (first) { first = false; return; } if (s.val() === true) mark().catch(() => { }); }); presenceWatch = { id, off }; }
    },
    // leaving a table: stop re-marking presence there and remove it, so this browser no longer counts as at the table
    async clearPresence(id) { if (presenceWatch && presenceWatch.id === id) { presenceWatch.off(); presenceWatch = null; } if (!user) return; const r = R(`games/${id}/presence/${user.uid}`); try { await D.onDisconnect(r).cancel(); } catch { } await D.remove(r); },
    watchPresence(id, cb) { return D.onValue(R(`games/${id}/presence`), s => cb(s.val() || {})); },
  };
}

// ---------------------------------------------------------------- Local (one browser, hotseat)
function localImpl() {
  const KEY = 'ktmtg-local-v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { games: {}, records: {}, allowed: {} }; } catch { return { games: {}, records: {}, allowed: {} }; } };
  let S = load();
  const subs = new Set();
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(KEY) : null;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { } bc?.postMessage(1); notify(); };
  const notify = () => subs.forEach(f => f());
  if (bc) bc.onmessage = () => { S = load(); notify(); };
  const watch = (f) => { subs.add(f); f(); return () => subs.delete(f); };
  let n = 0; const key = () => Date.now().toString(36).padStart(10, '0') + (n++).toString(36).padStart(4, '0');
  const user = { uid: 'local', name: 'You', email: 'local@test', allowed: true, admin: true };
  return {
    mode: 'local', isLocal: () => true,
    onUser(cb) { setTimeout(() => cb(user)); return () => { }; },
    async signIn() { }, async signOut() { }, me: () => user, async setMyName(x) { user.name = x; },
    watchGames(cb) { return watch(() => cb(Object.entries(S.games).map(([id, g]) => ({ id, name: g.meta.name, created: g.meta.created, status: g.meta.status, players: g.meta.players || '', winnerName: g.meta.winnerName })).sort((a, b) => b.created - a.created))); },
    async createGame(name) { const id = 'g' + key(); S.games[id] = { meta: { name, created: Date.now(), host: user.uid, status: 'lobby', seats: {} }, actions: {} }; save(); return id; },
    watchMeta(id, cb) { return watch(() => cb(S.games[id]?.meta ? JSON.parse(JSON.stringify(S.games[id].meta)) : null)); },
    async setSeat(id, i, seat) { if (seat == null) delete S.games[id].meta.seats[i]; else S.games[id].meta.seats[i] = seat; save(); },
    async setMeta(id, patch) { Object.assign(S.games[id].meta, patch); save(); },
    async deleteGame(id) { delete S.games[id]; save(); },
    watchActions(id, cb) { let last = -1; return watch(() => { const a = S.games[id]?.actions || {}; const ks = Object.keys(a).sort(); const sig = ks.length + (ks[ks.length - 1] || ''); if (sig === last) return; last = sig; cb(ks.map(k => ({ key: k, ...a[k] }))); }); },
    async push(id, action) { const k = key(); S.games[id].actions[k] = { ...action, uid: user.uid, ts: Date.now() }; save(); return k; },
    async removeAction(id, k) { delete S.games[id].actions[k]; save(); },
    async removeActions(id, ks) { ks.forEach(k => delete S.games[id].actions[k]); save(); },
    watchJudge(id, cb) { return watch(() => cb(Object.entries(S.games[id]?.judge || {}).map(([k, x]) => ({ key: k, ...x })))); },
    async askJudge(id, q) { const k = key(); S.games[id].judge = { ...(S.games[id].judge || {}), [k]: { ...q, uid: user.uid, ts: Date.now(), status: 'pending' } }; save(); return k; },
    async answerJudge(id, k, patch) { Object.assign(S.games[id].judge[k], patch); save(); },
    async getSecret(name) { return S.config?.[name] || null; },
    async fileReport(rep) { const k = key(); S.reports = { ...(S.reports || {}), [k]: rep }; save(); return k; },
    watchReports(cb) { return watch(() => cb(Object.entries(S.reports || {}).map(([id, r]) => ({ id, ...r })).reverse())); },
    async deleteReport(id) { delete S.reports[id]; save(); },
    async setSecret(name, v) { S.config = { ...(S.config || {}), [name]: v }; save(); },
    watchUndo(id, cb) { return watch(() => cb(S.games[id]?.undo || null)); },
    async setUndo(id, v) { S.games[id].undo = v; save(); },
    async writeRecord(id, rec) { S.records[id] = rec; save(); },
    async deleteRecord(id) { delete S.records[id]; save(); },
    watchRecords(cb) { return watch(() => cb(Object.entries(S.records).map(([id, r]) => ({ id, ...r })).sort((a, b) => b.ended - a.ended))); },
    watchAllowed(cb) { return watch(() => cb(Object.keys(S.allowed))); },
    async allow(email, v) { if (v) S.allowed[email] = true; else delete S.allowed[email]; save(); },
    async ping(id, data) { S.games[id].ping = { ...(S.games[id].ping || {}), [data.seat]: { ...data, ts: Date.now() } }; save(); },
    watchPings(id, cb) { return watch(() => cb(S.games[id]?.ping || {})); },
    async setPresence() { }, async clearPresence() { }, watchPresence(id, cb) { cb({}); return () => { }; },
  };
}
