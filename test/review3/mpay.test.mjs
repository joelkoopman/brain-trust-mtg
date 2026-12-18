// Side effects of ctx.mayPay (optional "pay {N}" costs tapped by the site, asked only when affordable).
import { E, A, cards as CARDS, game, put, toHand, toGy, resolveAll, check, report, AN, BOB, CAT, tgt, zone, logTail, attack, named, find, goTo, passTurn } from './common.mjs';
const Bot = await import('../../app/src/bot.js');
const { def } = CARDS;
const tappedN = (g, ids) => ids.filter(i => g.st.cards[i].tapped).length;
const poolSum = (g, p) => Object.values(g.st.players[p].pool || {}).reduce((a, b) => a + b, 0);
const castPay = (g, p, iid, extra = {}) => g.act({ t: 'cast', p, iid, pay: E.autoPay(g.st, p, E.spellCost(g.st, p, g.st.cards[iid], {}), 0, 0), ...extra });

// 1. Ward, person, enough lands: asked, yes → two more lands tapped, Path resolves
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian');
  const lands = ['Plains', 'Plains', 'Plains'].map(n => put(g, AN, n));
  const pte = toHand(g, AN, 'Path to Exile'); castPay(g, AN, pte);
  const seen = resolveAll(g, [true]);
  check('ward, person with 2 spare lands: asked once', seen.filter(s => /Ward/.test(s.prompt)).length === 1, seen.map(s => s.prompt));
  check('ward paid: all three Plains tapped, Bronze Guardian exiled', tappedN(g, lands) === 3 && zone(g, bg) === 'exile', { tapped: tappedN(g, lands), bg: zone(g, bg) }); }

// 2. Ward paid from mana already floating in the pool (no extra land tapped)
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian');
  const lands = ['Plains', 'Plains', 'Plains'].map(n => put(g, AN, n));
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, pay: { sources: [{ iid: lands[0], color: 'W', amount: 1 }], pool: {} } });
  // before the ward trigger resolves, Ann taps her other two Plains into the pool
  g.act({ t: 'addMana', p: AN, iid: lands[1], color: 'W' }); g.act({ t: 'addMana', p: AN, iid: lands[2], color: 'W' });
  const p0 = poolSum(g, AN);
  const seen = resolveAll(g, [true]);
  check('ward from the pool: asked and paid with the floating {W}{W}', p0 === 2 && poolSum(g, AN) === 0 && zone(g, bg) === 'exile', { poolBefore: p0, poolAfter: poolSum(g, AN), bg: zone(g, bg), prompts: seen.map(s => s.prompt), log: logTail(g, 6) }); }

// 3. Ward: one land + one floating mana
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian');
  const lands = ['Plains', 'Plains', 'Plains'].map(n => put(g, AN, n));
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, pay: { sources: [{ iid: lands[0], color: 'W', amount: 1 }], pool: {} } });
  g.act({ t: 'addMana', p: AN, iid: lands[1], color: 'W' });
  resolveAll(g, [true]);
  check('ward from pool + land: pool emptied, last Plains tapped, Path resolves', poolSum(g, AN) === 0 && g.st.cards[lands[2]].tapped && zone(g, bg) === 'exile', { pool: poolSum(g, AN), bg: zone(g, bg) }); }

// 4. Ward, can't pay: not asked; Path countered
{ const g = game(['Counter Blitz', 'Limit Break', 'Tyranid Swarm']); const bg = put(g, BOB, 'Bronze Guardian'); put(g, AN, 'Plains');
  const pte = toHand(g, AN, 'Path to Exile'); castPay(g, AN, pte); const seen = resolveAll(g, [true]);
  check("ward, can't pay: not asked, Path countered", !seen.some(s => /Ward/.test(s.prompt)) && zone(g, bg) === 'battlefield' && g.st.log.some(l => /can't pay/.test(l.msg)), { prompts: seen.map(s => s.prompt), bg: zone(g, bg), log: logTail(g, 4) }); }

// 5. Ward on an activated ability whose only legal target is warded (Greyfax: tap target creature an opponent controls)
{ const g = game(['Forces of the Imperium', 'Limit Break', 'Tyranid Swarm']); const gf = g.st.z[AN].command[0]; E.move(g.st, gf, 'battlefield', { ctrl: AN, quiet: true }); g.st.cards[gf].sick = false;
  const bg = put(g, BOB, 'Bronze Guardian'); const pl = put(g, AN, 'Plains');
  const ab = CARDS.activatedAbilities(def(g.st.cards[gf])).find(a => /Tap target creature/.test(a.text));
  g.act({ t: 'activate', p: AN, iid: gf, text: ab.text, tap: true, pay: { sources: [{ iid: pl, color: 'W', amount: 1 }], pool: {} } });
  const order = g.st.stack.map(s => `${s.src}:${s.kind}`);
  const top = g.st.stack[g.st.stack.length - 1];
  check('ward vs an activated ability with one legal target: the ward trigger is above the ability', top && top.kind === 'trigger' && /Ward/.test(top.text || ''), order);
  resolveAll(g, [false]);
  check("…and unpaid ward counters it (Bronze Guardian stays untapped)", !g.st.cards[bg].tapped, { tapped: g.st.cards[bg].tapped, log: logTail(g, 6) }); }

// 6. Terra (person): 2 lands → asked, pays; 1 land → not asked
for (const nl of [2, 1]) { const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']);
  const terra = g.st.z[AN].command[0]; E.move(g.st, terra, 'battlefield', { ctrl: AN, quiet: true }); g.st.cards[terra].sick = false;
  const lands = ['Plains', 'Swamp'].slice(0, nl).map(n => put(g, AN, n)); const dead = toGy(g, AN, 'Mog, Moogle Warrior');
  const seen = []; const ans = d => { seen.push(d.spec.prompt || ''); if (d.spec.type === 'yesno') return true; return undefined; };
  attack(g, { [terra]: BOB }, Array(12).fill(ans));
  if (nl === 2) check('Terra, person, 2 lands: asked, both lands tapped, Mog returns', seen.some(p => /Pay \{2\}/.test(p)) && tappedN(g, lands) === 2 && zone(g, dead) === 'battlefield', { seen, tapped: tappedN(g, lands), mog: zone(g, dead) });
  else check("Terra, person, 1 land: not asked, nothing returns", !seen.some(p => /Pay \{2\}/.test(p)) && zone(g, dead) === 'graveyard', { seen, mog: zone(g, dead) }); }

// 7. Hormagaunt Horde: the land that just entered can help pay {2}{G}
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); const f = [put(g, AN, 'Forest'), put(g, AN, 'Forest')];
  const hh = toGy(g, AN, 'Hormagaunt Horde'); const nf = toHand(g, AN, 'Forest');
  g.act({ t: 'playLand', p: AN, iid: nf }); const seen = resolveAll(g, [true]);
  check('Hormagaunt Horde with exactly 3 lands (incl. the new one): asked, all 3 tapped, back to hand', zone(g, hh) === 'hand' && tappedN(g, [...f, nf]) === 3, { hh: zone(g, hh), tapped: tappedN(g, [...f, nf]), seen: seen.map(s => s.prompt) }); }
{ const g = game(['Tyranid Swarm', 'Counter Blitz', 'Limit Break']); put(g, AN, 'Island');
  const hh = toGy(g, AN, 'Hormagaunt Horde'); const nf = toHand(g, AN, 'Forest');
  g.act({ t: 'playLand', p: AN, iid: nf }); const seen = resolveAll(g, [true]);
  check("Hormagaunt Horde with 2 lands: not asked, stays in the graveyard", zone(g, hh) === 'graveyard' && !seen.some(s => /Hormagaunt/.test(s.prompt)), { hh: zone(g, hh), seen: seen.map(s => s.prompt) }); }

// 8. Key to the City: untaps at untap step; computer pays {2} and draws
{ const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']); g.st.players[AN].bot = true; const k = put(g, AN, 'Key to the City'); g.st.cards[k].tapped = true;
  const lands = [put(g, AN, 'Plains'), put(g, AN, 'Mountain')];
  passTurn(g); passTurn(g); passTurn(g);
  const h0 = g.st.z[AN].hand.length; const seen = [];
  for (let i = 0; i < 20 && g.st.turn.step !== 'main1'; i++) { const d = A.currentDecision(g.st); if (d) { seen.push(d.spec.prompt); const v = Bot.answerDecision(g.st, d.who, d); if (d.kind === 'announce') g.act({ t: 'announce', p: d.who, id: d.itemId, ...v }); else g.act({ t: 'choose', p: d.who, v }); continue; } if (g.st.stack.length) { for (const i2 of E.alive(g.st)) g.act({ t: 'pass', p: i2 }); continue; } g.act({ t: 'next', p: g.st.turn.active }); }
  check('Key to the City (computer): asked, pays {2} by tapping both lands, draws', seen.some(s => /Key to the City/.test(s || '')) && tappedN(g, lands) === 2 && g.st.log.some(l => /Key to the City/.test(l.msg)), { seen, tapped: tappedN(g, lands), log: g.st.log.filter(l => /Key|pays|draws/.test(l.msg)).slice(-4).map(l => l.msg) }); }

// 9. Banon: attack, 1 land + a card in hand → discard, pay {1}, draw
{ const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']); const b = put(g, AN, "Banon, the Returners' Leader"); const l = put(g, AN, 'Plains');
  const h = g.st.z[AN].hand[0]; const h0 = g.st.z[AN].hand.length;
  const seen = []; attack(g, { [b]: BOB }, Array(8).fill(d => { seen.push(d.spec.prompt); if (/Pay \{1\} and discard/.test(d.spec.prompt || '')) return [h]; return undefined; }));
  check('Banon: pays {1} (land tapped), discards, draws', g.st.cards[l].tapped && zone(g, h) === 'graveyard' && g.st.z[AN].hand.length === h0, { tapped: g.st.cards[l].tapped, h: zone(g, h), hand: [h0, g.st.z[AN].hand.length], seen }); }
{ const g = game(['Revival Trance', 'Counter Blitz', 'Limit Break']); const b = put(g, AN, "Banon, the Returners' Leader");
  const seen = []; attack(g, { [b]: BOB }, Array(8).fill(d => { seen.push(d.spec.prompt); return undefined; }));
  check("Banon with no mana: not asked", !seen.some(p => /Pay \{1\}/.test(p || '')), seen); }

// 10. Blue Mage's Cane: copy by paying {3}
{ const g = game(['Scions & Spellcraft', 'Counter Blitz', 'Limit Break']); const cr = put(g, AN, 'Alisaie Leveilleur');
  const cane = put(g, AN, "Blue Mage's Cane"); g.st.cards[cane].attachedTo = cr;
  const lands = ['Island', 'Island', 'Island', 'Plains'].map(n => put(g, AN, n));
  const inst = g.st.z[BOB].library.find(i => /Instant|Sorcery/.test(def(g.st.cards[i]).type || '') && /deal|draw|Draw/.test(def(g.st.cards[i]).text || '')); E.move(g.st, inst, 'graveyard');
  const seen = []; attack(g, { [cr]: BOB }, Array(12).fill(d => { seen.push(d.spec.prompt || (d.spec.groups || []).map(x => x.prompt).join('/')); if (d.spec.type === 'yesno') return true; return undefined; }));
  check("Blue Mage's Cane: exiles Bob's spell, asks, taps three lands to cast the copy", zone(g, inst) === 'exile' && tappedN(g, lands) >= 3 && seen.some(p => /paying \{3\}/.test(p)), { inst: def(g.st.cards[inst]).name, z: zone(g, inst), tapped: tappedN(g, lands), seen }); }

// 11. Ward for the computer with mana floating (Bot casts Path; has pool W + 1 untapped)
{ const g = game(['Counter Blitz', 'Scions & Spellcraft', 'Tyranid Swarm']); g.st.players[AN].bot = true;
  const hr = put(g, BOB, 'Hraesvelgr of the First Brood'); put(g, CAT, 'Lictor');
  const ls = [put(g, AN, 'Plains'), put(g, AN, 'Plains'), put(g, AN, 'Plains')];
  g.act({ t: 'addMana', p: AN, iid: ls[0], color: 'W' });
  const pte = toHand(g, AN, 'Path to Exile'); g.act({ t: 'cast', p: AN, iid: pte, pay: { sources: [{ iid: ls[1], color: 'W', amount: 1 }], pool: {} } });
  resolveAll(g, Array(10).fill(d => { if (d.kind === 'announce' && d.spec.type === 'targets' && d.who === AN) return { tg: [[{ kind: 'card', id: hr }]] }; return Bot.answerDecision(g.st, d.who, d); }));
  check('computer pays ward {2} from pool {W} + one Plains: Hraesvelgr exiled', zone(g, hr) === 'exile' && poolSum(g, AN) === 0 && g.st.cards[ls[2]].tapped, { hr: zone(g, hr), pool: poolSum(g, AN), log: logTail(g, 5) }); }

process.exit(report() ? 1 : 0);
