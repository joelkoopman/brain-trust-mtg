// Review: compare creature ability icons (ui_kw.kwIcons) with each creature's printed Oracle keywords, for every creature in all 8 decks.
import { E, A, cards as CARDS, game, put, resolveAll } from './common.mjs';
const { kwIcons } = await import('/home/claude/bt-work/app/src/ui_kw.js');
const DB = CARDS.DB;
const KW = ['flying', 'reach', 'menace', 'deathtouch', 'double strike', 'first strike', 'trample', 'lifelink', 'vigilance', 'hexproof', 'shroud', 'indestructible'];
const decks = Object.keys(DB.decks);
const out = [];
for (const dk of decks) {
  const names = DB.decks[dk].cards.map(c => c[0]).filter(n => /Creature/.test(DB.cards[n].type || ''));
  for (const n of names) {
    const g = game([dk, 'Limit Break', 'Counter Blitz']);
    let iid; try { iid = put(g, 0, n); } catch (e) { const cmd = g.st.z[0].command.find(i => g.st.cards[i].name === n); if (!cmd) { out.push(`${dk} | ${n} | not found`); continue; } E.move(g.st, cmd, 'battlefield', { ctrl: 0, quiet: true }); iid = cmd; }
    const c = g.st.cards[iid]; c.sick = false;
    const icons = kwIcons(g.st, c).map(i => i.k + (i.granted ? '*' : ''));
    // expected: keywords at the start of lines (keyword lines) in Oracle text
    const text = (DB.cards[n].text || '');
    const kwLines = text.split('\n').filter(l => /^(Flying|Reach|Menace|Deathtouch|Double strike|First strike|Trample|Lifelink|Vigilance|Hexproof|Shroud|Indestructible|Haste|Flash|Ward|Defender)(,| |$|\.)/i.test(l) && !/:/.test(l.split('—')[0]) );
    const exp = new Set(); for (const l of kwLines) for (const k of KW) if (new RegExp('(^|, )' + k + '(,|$| \\(|\\b)', 'i').test(l.replace(/\(.*\)/, ''))) exp.add(k);
    if (/^Ward \{\d\}|, ward \{\d\}/im.test(text)) exp.add('ward');
    if (/^This creature can't be blocked\.$/m.test(text) || new RegExp(`^${n.split(',')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} can't be blocked\\.$`, 'm').test(text)) exp.add('unblockable');
    const got = new Set(kwIcons(g.st, c).map(i => i.k).filter(k => k !== 'sick'));
    if (got.has('double strike')) got.add('first strike'), exp.has('double strike') && exp.add('first strike');
    const missing = [...exp].filter(k => !got.has(k) && !(k === 'first strike' && got.has('double strike')));
    const extra = [...got].filter(k => !exp.has(k) && k !== 'first strike');
    if (missing.length || extra.length) out.push(`${dk} | ${n} | icons: ${icons.join(',')} | missing: ${missing.join(',')} | extra: ${extra.join(',')}`);
  }
}
console.log(out.join('\n') || 'all match');
