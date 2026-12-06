// Card scripts (version 2). Each card lists what its abilities do; auto.js runs them.
// Keys: spell (instants/sorceries), enters (replacement as a permanent spell resolves), act (activated abilities),
// and trigger events from cards.js (etb, dies, attack, beginCombat, endStep, upkeep, castAny, oppCast, anyCast,
// youDraw, counters, creatureEnters, yourCreatureDies, landfall, sacClue, attackedYou, youAttack,
// yourCombatDamage, combatDamagePlayer, yourPermLeaves, evolve, hideaway, saga1..saga4) plus custom keys for
// reflexive/delayed triggers.
// Entry fields: targets (list or ctx => list), modes, random (n modes, chosen at random), cost {spec, pay},
// cond (intervening "if": checked when it triggers and again on resolution), trigIf (checked only when it triggers),
// optional (targets may be skipped: choosing none means "no"), text, run(ctx).
export const SCRIPTS = {};

// ---------------------------------------------------------------- target shorthands
const T = {
  creature: (o = {}) => ({ type: 'creature', min: 1, max: 1, prompt: 'Choose target creature', ...o }),
  perm: (o = {}) => ({ type: 'permanent', min: 1, max: 1, prompt: 'Choose target permanent', ...o }),
  player: (o = {}) => ({ type: 'player', min: 1, max: 1, prompt: 'Choose target player', ...o }),
  any: (o = {}) => ({ type: 'any', min: 1, max: 1, prompt: 'Choose any target', ...o }),
  spell: (o = {}) => ({ type: 'spell', min: 1, max: 1, prompt: 'Choose target spell', ...o }),
  gy: (o = {}) => ({ type: 'card', zone: 'graveyard', min: 1, max: 1, prompt: 'Choose target card in a graveyard', ...o }),
};
const hasCtr = (ctx, c) => ctx.hasCounters(c);
const isPermCard = (ctx, c) => ['Creature', 'Artifact', 'Enchantment', 'Land', 'Planeswalker', 'Battle'].some(t => ctx.type(c, t));
const basicLand = (ctx, c) => /Basic/.test(ctx.def(c).type || '') && ctx.type(c, 'Land');
function card(name, obj) {
  SCRIPTS[name] = obj;
  if (obj.act) obj.act.forEach((a, i) => { obj['act' + i] = a; });
  for (const k of Object.keys(obj)) if (k !== 'act' && Array.isArray(obj[k])) obj[k].forEach((a, i) => { obj[k + '#' + i] = a; });
}
function share(names, obj) { for (const n of names) card(n, obj); }
// counters on each chosen target
const supportRun = ctx => { for (const c of ctx.t(0)) ctx.addCounters(c, '+1/+1', 1); };
const evolve = {
  cond: ctx => { const e = ctx.c(ctx.data.subject), me = ctx.card; if (!e || !me || !ctx.isCreature(e) || !ctx.isCreature(me)) return false; const [ep, et] = ctx.pt(e), [mp, mt] = ctx.pt(me); return ep > mp || et > mt; },
  run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); },
};
function counterKindPick(ctx, prompt, filterCards) {
  const opts = [];
  for (const c of filterCards) for (const [k, v] of Object.entries(c.counters || {})) if (v > 0) opts.push({ v: c.iid + '|' + k, label: `${ctx.name(c.iid)}: ${k} (${v})` });
  return opts.length ? { type: 'pick', prompt, options: opts } : null;
}
function payRemoveCounter(ctx, v) { if (typeof v !== 'string') return false; const [iid, kind] = v.split('|'); const c = ctx.c(iid); if (!c || !(c.counters?.[kind] > 0)) return false; ctx.st.cards[iid].counters[kind]--; if (!ctx.st.cards[iid].counters[kind]) delete ctx.st.cards[iid].counters[kind]; return true; }

// ================================================================ Counter Blitz
card("Tidus, Yuna's Guardian", {
  beginCombat: {
    optional: true,
    targets: [T.creature({ ctrl: 'you', where: hasCtr, prompt: 'Move a counter from which creature you control? (Skip to do nothing)' }), T.creature({ ctrl: 'you', distinct: 0, prompt: 'Onto which other creature you control?' })],
    run: ctx => { const from = ctx.t1(0), to = ctx.t1(1); if (!from || !to || from.iid === to.iid) return; const k = ctx.chooseCounterKind(from, `Move which kind of counter from ${ctx.name(from.iid)}?`); if (k) ctx.moveCounters(from, to, k, 1); },
  },
  yourCombatDamage: {
    trigIf: ctx => (ctx.data.hits || []).some(h => h.counters),
    run: ctx => { const st = ctx.st; st.once = st.once || {}; const key = 'cheer:' + ctx.src; if (st.once[key] === st.turn.n) { ctx.log('Cheer already happened this turn'); return; } if (!ctx.may('Cheer: draw a card and proliferate?')) return; st.once[key] = st.turn.n; ctx.draw(ctx.me, 1); ctx.proliferate(); },
  },
});
card('Yuna, Grand Summoner', {
  yourPermLeaves: {
    optional: true,
    trigIf: ctx => Object.values(ctx.data.counters || {}).some(v => v > 0),
    targets: ctx => [T.creature({ prompt: `Put ${Object.values(ctx.data.counters || {}).reduce((a, b) => a + b, 0)} +1/+1 counters on which creature? (Skip to decline)` })],
    run: ctx => { const t = ctx.t1(0); const n = Object.values(ctx.data.counters || {}).reduce((a, b) => a + b, 0); if (t && n) ctx.addCounters(t, '+1/+1', n); },
  },
});
card('Auron, Venerated Guardian', {
  attack: { run: ctx => { if (ctx.card?.zone !== 'battlefield') return; ctx.addCounters(ctx.card, '+1/+1', 1); ctx.reflexive('shootingStar', { defender: ctx.data.defender }, "Shooting Star — exile target creature defending player controls with power less than Auron's power until Auron leaves the battlefield."); } },
  shootingStar: {
    targets: [T.creature({ where: (ctx, c) => c.ctrl === ctx.data.defender && ctx.card?.zone === 'battlefield' && ctx.power(c) < ctx.power(ctx.card), prompt: "Exile which creature (defending player's, power less than Auron's)?" })],
    run: ctx => { const t = ctx.t1(0); if (!t || ctx.card?.zone !== 'battlefield') return; ctx.exile(t, { until: ctx.src }); },
  },
});
card('Chocobo Knights', { youAttack: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && ctx.hasCounters(c))) ctx.grant(c, ['double strike']); } } });
card('Gatta and Luzzu', {
  etb: { targets: [T.creature({ ctrl: 'you', prompt: 'Protect which creature you control this turn?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.cards[t.iid].preventToCounters = ctx.st.turn.n; ctx.log(`This turn, damage to ${ctx.name(t.iid)} becomes +1/+1 counters`); } },
});
card('Lord Jyscal Guado', { endStep: { cond: ctx => !!ctx.st.counterPut?.[ctx.me], run: ctx => ctx.investigate() } });
card('Protection Magic', { spell: { targets: [T.creature({ min: 0, max: 3, prompt: 'Up to three creatures get a shield counter' })], run: ctx => { for (const c of ctx.t(0)) ctx.addCounters(c, 'shield', 1); } } });
card('Summon: Ixion', {
  saga1: { targets: [T.creature({ ctrl: 'opp', prompt: 'Exile which creature an opponent controls (until Ixion leaves)?' })], run: ctx => { const t = ctx.t1(0); if (t && ctx.card?.zone === 'battlefield') ctx.exile(t, { until: ctx.src }); } },
  saga2: { targets: [T.creature({ ctrl: 'you', min: 0, max: 2, prompt: 'Up to two creatures you control get a +1/+1 counter' })], run: ctx => { supportRun(ctx); ctx.gainLife(ctx.me, 2); } },
  saga3: { targets: [T.creature({ ctrl: 'you', min: 0, max: 2, prompt: 'Up to two creatures you control get a +1/+1 counter' })], run: ctx => { supportRun(ctx); ctx.gainLife(ctx.me, 2); } },
});
card('Summon: Yojimbo', {
  saga1: { targets: [T.perm({ ctrl: 'opp', where: (ctx, c) => ctx.type(c, 'Artifact') || ctx.type(c, 'Enchantment') || (ctx.isCreature(c) && c.tapped), prompt: "Exile which opponent's artifact, enchantment, or tapped creature?" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.exile(t); } },
  saga2: { run: ctx => attackTax(ctx) },
  saga3: { run: ctx => attackTax(ctx) },
  saga4: { run: ctx => { const n = ctx.opps.filter(o => ctx.creatures(c => c.ctrl === o && ctx.power(c) >= 4).length).length; if (n) ctx.treasure(ctx.me, n); else ctx.log('No opponent controls a creature with power 4 or greater'); } },
});
function attackTax(ctx) { const st = ctx.st; st.attackTax = st.attackTax || {}; st.attackTax[ctx.me] = { n: 2, src: 'Summon: Yojimbo' }; ctx.log(`Until ${ctx.pname(ctx.me)}'s next turn, attacking them costs {2} for each creature`); }
card("Summoner's Sending", {
  endStep: {
    optional: true,
    targets: [T.gy({ where: (ctx, c) => ctx.type(c, 'Creature'), prompt: 'Exile a creature card from a graveyard? (Skip to decline)' })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; const mv = ctx.mv(t); ctx.exile(t); const [tok] = ctx.token('Spirit', 1, { hint: v => (v.colors || []).includes('W') }); if (tok && mv >= 4) ctx.addCounters(tok, '+1/+1', 1); },
  },
});
card('Blitzball Stadium', {
  etb: { targets: ctx => ctx.x > 0 ? [T.creature({ min: 0, max: ctx.x, prompt: `Support ${ctx.x}: up to ${ctx.x} creatures get a +1/+1 counter` })] : [], run: supportRun },
  act: [{ match: /^\{3\}, \{T\}/, targets: [T.creature({ prompt: "Which creature can't be blocked this turn and draws on hit?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.grant(t, ['unblockable']); ctx.eot(t, { grant: { card: 'Blitzball Stadium', key: 'granted' }, text: 'Whenever this creature deals combat damage to a player, draw a card for each kind of counter on it.' }); } }],
  granted: { run: ctx => { const c = ctx.card; const n = c ? Object.values(c.counters || {}).filter(v => v > 0).length : 0; if (n) ctx.draw(c.ctrl, n); else ctx.log('No counters on it, so no cards'); } },
});
card('Lulu, Stern Guardian', {
  attackedYou: { targets: [T.creature({ where: (ctx, c) => c.attacking === ctx.me, prompt: 'Put a stun counter on which creature attacking you?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, 'stun', 1); } },
  act: [{ match: /^\{3\}\{U\}/, run: ctx => ctx.proliferate() }],
});
card("O'aka, Traveling Merchant", {
  act: [{ match: /Remove a counter/, cost: { spec: ctx => counterKindPick(ctx, 'Remove a counter from which nonland permanent you control?', ctx.bf(c => ctx.mine(c) && !ctx.isLand(c) && ctx.hasCounters(c))), pay: payRemoveCounter }, run: ctx => ctx.draw(ctx.me, 1) }],
});
card('Rikku, Resourceful Guardian', {
  counters: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && ctx.isCreature(c)) ctx.grant(c, ['unblockable']); } },
  act: [{ match: /^\{1\}, \{T\}/, targets: [T.creature({ ctrl: 'opp', where: hasCtr, prompt: 'Steal a counter from which creature an opponent controls?' }), T.creature({ ctrl: 'you', prompt: 'Put it on which creature you control?' })], run: ctx => { const from = ctx.t1(0), to = ctx.t1(1); if (!from || !to) return; const k = ctx.chooseCounterKind(from); if (k) ctx.moveCounters(from, to, k, 1); } }],
});
card('Summon: Valefor', {
  saga1: {
    run: ctx => {
      const back = [];
      for (const o of apnap(ctx).filter(p => p !== ctx.me)) {
        const cs = ctx.creatures(c => c.ctrl === o); if (!cs.length) continue;
        const max = Math.max(...cs.map(c => ctx.mv(c))); const top = cs.filter(c => ctx.mv(c) === max).map(c => c.iid);
        const pick = ctx.chooseOne({ who: o, prompt: 'Sonic Wings: choose your creature with the greatest mana value to return to hand', options: top });
        if (pick) back.push(pick);
      }
      for (const i of back) ctx.bounce(i);
    },
  },
  saga2: stunOne(), saga3: stunOne(), saga4: stunOne(),
});
function stunOne() { return { targets: [T.creature({ min: 0, max: 1, prompt: 'Tap up to one creature and put a stun counter on it' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.tap(t); ctx.addCounters(t, 'stun', 1); } }; }
function apnap(ctx) { const n = ctx.st.players.length; const out = []; for (let k = 0; k < n; k++) { const p = (ctx.st.turn.active + k) % n; if (!ctx.st.players[p].lost) out.push(p); } return out; }
card('Maester Seymour', {
  beginCombat: { targets: [T.creature({ ctrl: 'you', other: true, prompt: "Put counters equal to Seymour's power on which other creature you control?" })], run: ctx => { const t = ctx.t1(0); const me = ctx.card; const n = me && me.zone === 'battlefield' ? ctx.power(me) : (ctx.lki.pt ? ctx.lki.pt[0] : 0); if (t && n > 0) ctx.addCounters(t, '+1/+1', n); } },
  act: [{ match: /^\{3\}\{G\}\{G\}/, run: ctx => { const me = ctx.card; if (!me || me.zone !== 'battlefield') return; if (me.monstrous) { ctx.log('Maester Seymour is already monstrous'); return; } const x = ctx.creatures(c => ctx.mine(c)).reduce((a, c) => a + ctx.countersTotal(c), 0); ctx.addCounters(me, '+1/+1', x); ctx.st.cards[me.iid].monstrous = true; ctx.log(`Maester Seymour becomes monstrous (X = ${x})`); } }],
});
card('Sphere Grid', { yourCombatDamage: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && ctx.isCreature(c)) ctx.addCounters(c, '+1/+1', 1); } } });
const magus = {
  random: 3,
  text: ctx => ['Combine Powers! — Put three +1/+1 counters on target creature.', 'Defense! — Put a shield counter on target creature. You gain 3 life.', 'Fight! — This creature fights up to one target creature an opponent controls.'][ctx.mode[0]] + ' (chosen at random)',
  targets: ctx => ctx.mode[0] === 2 ? [T.creature({ ctrl: 'opp', min: 0, max: 1, prompt: 'Fight! Magus Sisters fights up to one creature an opponent controls' })] : [T.creature({ prompt: ctx.mode[0] === 0 ? 'Combine Powers! Three +1/+1 counters on which creature?' : 'Defense! A shield counter on which creature?' })],
  run: ctx => { const t = ctx.t1(0); const m = ctx.mode[0]; if (m === 0 && t) ctx.addCounters(t, '+1/+1', 3); if (m === 1) { if (t) ctx.addCounters(t, 'shield', 1); ctx.gainLife(ctx.me, 3); } if (m === 2 && t && ctx.card?.zone === 'battlefield') ctx.fight(ctx.card, t); },
};
card('Summon: Magus Sisters', { saga1: magus, saga2: magus, saga3: magus });
card("Tromell, Seymour's Butler", {
  act: [{ match: /^\{1\}, \{T\}/, run: ctx => { const x = ctx.creatures(c => ctx.mine(c) && !c.token && c.enteredTurn === ctx.st.turn.n).length; if (!x) { ctx.log('No nontoken creatures entered this turn, so nothing happens'); return; } for (let k = 0; k < x; k++) ctx.proliferate(); } }],
});
card("Yuna's Decision", {
  spell: {
    modes: { list: ['Continue the Pilgrimage — sacrifice a creature; if you do, draw a card, then you may put a creature card and/or a land card from your hand onto the battlefield', 'Find Another Way — return one or two target permanent cards from your graveyard to your hand'] },
    targets: ctx => ctx.mode[0] === 1 ? [T.gy({ owner: 'you', min: 1, max: 2, where: isPermCard, prompt: 'Return one or two permanent cards from your graveyard' })] : [],
    run: ctx => {
      if (ctx.mode[0] === 1) { for (const c of ctx.t(0)) ctx.toHand(c); return; }
      const sac = ctx.chooseOne({ prompt: 'Sacrifice which creature?', options: ctx.creatures(c => ctx.mine(c)).map(c => c.iid) });
      if (!sac) { ctx.log('No creature to sacrifice'); return; }
      ctx.sacrifice(sac); ctx.draw(ctx.me, 1);
      const cr = ctx.chooseCards({ prompt: 'You may put a creature card from your hand onto the battlefield', options: ctx.hand().filter(i => ctx.type(ctx.c(i), 'Creature')), min: 0, max: 1, private: true, always: true });
      const ld = ctx.chooseCards({ prompt: 'You may put a land card from your hand onto the battlefield', options: ctx.hand().filter(i => ctx.type(ctx.c(i), 'Land') && !cr.includes(i)), min: 0, max: 1, private: true, always: true });
      for (const i of [...cr, ...ld]) ctx.toBattlefield(i);
    },
  },
});
card("Yuna's Whistle", {
  spell: {
    run: ctx => {
      const st = ctx.st; const lib = st.z[ctx.me].library; const seen = []; let hit = null;
      for (let i = lib.length - 1; i >= 0; i--) { const id = lib[i]; seen.push(id); if (ctx.type(ctx.c(id), 'Creature')) { hit = id; break; } }
      ctx.reveal(seen);
      if (hit) { ctx.toHand(hit); }
      const rest = seen.filter(i => i !== hit);
      for (const i of rest) { const k = lib.indexOf(i); if (k >= 0) lib.splice(k, 1); }
      for (let i = rest.length - 1; i > 0; i--) { const j = ctx.random(i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      lib.unshift(...rest);
      if (rest.length) ctx.log(`${rest.length} card${rest.length > 1 ? 's go' : ' goes'} to the bottom in a random order`);
      if (hit) ctx.reflexive('whistle', { n: ctx.mv(ctx.c(hit)) }, `Put ${ctx.mv(ctx.c(hit))} +1/+1 counters on target creature you control.`);
    },
  },
  whistle: { targets: [T.creature({ ctrl: 'you', prompt: 'Put the +1/+1 counters on which creature you control?' })], run: ctx => { const t = ctx.t1(0); if (t && ctx.data.n) ctx.addCounters(t, '+1/+1', ctx.data.n); } },
});
card('Kimahri, Valiant Guardian', {
  beginCombat: {
    targets: [T.creature({ ctrl: 'opp', prompt: 'Tap which creature an opponent controls?' })],
    run: ctx => {
      const me = ctx.card; if (me?.zone === 'battlefield') ctx.addCounters(me, '+1/+1', 1);
      const t = ctx.t1(0); if (!t) return; ctx.tap(t);
      if (me?.zone !== 'battlefield') return;
      if (ctx.may(`Have Kimahri become a copy of ${ctx.name(t.iid)}? (Keeps its name, vigilance and this ability)`)) {
        const x = ctx.st.cards[me.iid]; x.copyOf = t.copyOf || (t.token ? t.token : t.name); x.copyExcept = { name: 'Kimahri, Valiant Guardian', kw: ['Vigilance'], text: 'Vigilance\nRonso Rage — At the beginning of combat on your turn, put a +1/+1 counter on Kimahri and tap target creature an opponent controls. Then you may have Kimahri become a copy of that creature, except its name is Kimahri, Valiant Guardian and it has vigilance and this ability.' };
        ctx.log(`Kimahri becomes a copy of ${ctx.name(t.iid)}`);
      }
    },
  },
});
card('Shelinda, Yevon Acolyte', {
  creatureEnters: { run: ctx => { const e = ctx.c(ctx.data.subject), me = ctx.card; if (e && ctx.isCreature(e) && me && ctx.isCreature(me) && ctx.power(e) < ctx.power(me)) ctx.addCounters(e, '+1/+1', 1); else if (me && ctx.isCreature(me)) ctx.addCounters(me, '+1/+1', 1); } },
});
card('Sin, Unending Cataclysm', {
  enters: ctx => {
    const opts = ctx.bf(c => (ctx.type(c, 'Artifact') || ctx.isCreature(c) || ctx.type(c, 'Enchantment')) && ctx.hasCounters(c)).map(c => c.iid);
    const pick = ctx.chooseCards({ prompt: 'Sin: remove all counters from any number of artifacts, creatures and enchantments (Sin enters with twice that many +1/+1 counters)', options: opts, min: 0, max: opts.length, always: true });
    let n = 0; for (const i of pick) { const c = ctx.st.cards[i]; n += ctx.countersTotal(c); c.counters = {}; }
    if (pick.length) ctx.log(`Sin removes ${n} counter${n === 1 ? '' : 's'}`);
    return { counters: n ? { '+1/+1': 2 * n } : {} };
  },
  dies: {
    targets: [T.creature({ ctrl: 'you', prompt: "Put Sin's counters on which creature you control?" })],
    run: ctx => { const t = ctx.t1(0); const cn = Object.fromEntries(Object.entries(ctx.lki.counters || {}).filter(([, v]) => v > 0)); if (t && Object.keys(cn).length) ctx.counters(t, cn); const me = ctx.c(ctx.src); if (me && me.zone === 'graveyard') { ctx.toLibrary(me, 'top'); ctx.shuffle(me.owner); } },
  },
});
card('Wakka, Devoted Guardian', {
  combatDamagePlayer: { targets: [T.perm({ types: ['Artifact'], min: 0, max: 1, where: (ctx, c) => c.ctrl === ctx.data.player, prompt: 'Destroy up to one artifact that player controls' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
  endStep: { cond: ctx => ctx.card?.zone === 'battlefield' && ctx.card.ctrTurn === ctx.st.turn.n, run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src)) ctx.addCounters(c, '+1/+1', 1); } },
});
card('Collective Effort', {
  spell: {
    modes: { list: ['Destroy target creature with power 4 or greater', 'Destroy target enchantment', 'Put a +1/+1 counter on each creature target player controls'], min: 1, max: 3, prompt: 'Choose one or more (each extra mode costs tapping an untapped creature you control)' },
    cost: {
      spec: ctx => { const extra = ctx.mode.length - 1; if (extra <= 0) return null; const opts = ctx.creatures(c => ctx.mine(c) && !c.tapped).map(c => c.iid); return { type: 'cards', prompt: `Escalate: tap ${extra} untapped creature${extra > 1 ? 's' : ''} you control`, options: opts, min: Math.min(extra, opts.length), max: extra }; },
      pay: (ctx, v) => { const extra = ctx.mode.length - 1; const ids = (Array.isArray(v) ? v : []).filter(i => ctx.c(i) && !ctx.c(i).tapped); if (ids.length < extra) return false; for (const i of ids.slice(0, extra)) ctx.st.cards[i].tapped = true; return true; },
    },
    targets: ctx => ctx.mode.map(m => [T.creature({ where: (c2, c) => c2.power(c) >= 4, prompt: 'Destroy which creature with power 4 or greater?' }), T.perm({ types: ['Enchantment'], prompt: 'Destroy which enchantment?' }), T.player({ prompt: 'Which player gets a +1/+1 counter on each of their creatures?' })][m]),
    run: ctx => ctx.mode.forEach((m, gi) => { const t = ctx.t1(gi); if (!t) return; if (m === 0 || m === 1) ctx.destroy(t); if (m === 2) for (const c of ctx.creatures(c => c.ctrl === t.player)) ctx.addCounters(c, '+1/+1', 1); }),
  },
});
card('Damning Verdict', { spell: { run: ctx => { for (const c of ctx.creatures(c => !ctx.hasCounters(c))) ctx.destroy(c); } } });
card('Farewell', {
  spell: {
    modes: { list: ['Exile all artifacts', 'Exile all creatures', 'Exile all enchantments', 'Exile all graveyards'], min: 1, max: 4, prompt: 'Choose one or more' },
    run: ctx => {
      const m = new Set(ctx.mode);
      const hit = ctx.bf(c => (m.has(0) && ctx.type(c, 'Artifact')) || (m.has(1) && ctx.isCreature(c)) || (m.has(2) && ctx.type(c, 'Enchantment'))).map(c => c.iid);
      for (const i of hit) ctx.exile(i, { quiet: true });
      if (hit.length) ctx.log(`Farewell exiles ${hit.length} permanent${hit.length > 1 ? 's' : ''}`);
      if (m.has(3)) { let n = 0; for (const p of ctx.st.players.map((_, i) => i)) for (const i of ctx.graveyard(p)) { ctx.exile(i, { quiet: true }); n++; } ctx.log(`Farewell exiles every graveyard (${n} cards)`); }
    },
  },
});
card('Luminous Broodmoth', {
  yourCreatureDies: { trigIf: ctx => !ctx.data.token, run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'graveyard' && c.zc === ctx.data.zc) ctx.toBattlefield(c, { ctrl: c.owner, counters: { flying: 1 } }); else ctx.log('That card is no longer in the graveyard'); } },
});
card('Promise of Loyalty', {
  spell: {
    run: ctx => {
      const keep = {}; const st = ctx.st;
      for (const p of apnap(ctx)) { const cs = ctx.creatures(c => c.ctrl === p).map(c => c.iid); if (!cs.length) continue; keep[p] = ctx.chooseOne({ who: p, prompt: 'Promise of Loyalty: choose the creature you keep (it gets a vow counter). The rest are sacrificed.', options: cs }); }
      for (const p in keep) if (keep[p]) { ctx.addCounters(keep[p], 'vow', 1); st.cards[keep[p]].vowFrom = ctx.me; }
      for (const c of ctx.creatures(c => !Object.values(keep).includes(c.iid))) ctx.sacrifice(c);
    },
  },
});
card('Resourceful Defense', {
  yourPermLeaves: { targets: [T.perm({ ctrl: 'you', prompt: 'Put those counters on which permanent you control?' })], run: ctx => { const t = ctx.t1(0); const cn = Object.fromEntries(Object.entries(ctx.data.counters || {}).filter(([, v]) => v > 0)); if (t && Object.keys(cn).length) ctx.counters(t, cn); } },
  act: [{ match: /^\{4\}\{W\}/, targets: [T.perm({ ctrl: 'you', where: hasCtr, prompt: 'Move counters from which permanent you control?' }), T.perm({ ctrl: 'you', distinct: 0, prompt: 'Onto which other permanent you control?' })], run: ctx => { const from = ctx.t1(0), to = ctx.t1(1); if (!from || !to) return; for (const [k, v] of Object.entries({ ...from.counters })) { if (!(v > 0)) continue; const n = ctx.number(`Move how many ${k} counters (of ${v})?`, 0, v); if (n) ctx.moveCounters(from, to, k, n); } } }],
});
card('Scholar of New Horizons', {
  act: [{
    match: /Remove a counter/,
    cost: { spec: ctx => counterKindPick(ctx, 'Remove a counter from which permanent you control?', ctx.bf(c => ctx.mine(c) && ctx.hasCounters(c))), pay: payRemoveCounter },
    run: ctx => {
      const opts = ctx.library().filter(i => /Plains/.test(ctx.def(ctx.c(i)).type || ''));
      const got = ctx.chooseCards({ prompt: 'Search for a Plains card', options: opts, min: 0, max: 1, private: true, always: true, zone: 'library' })[0];
      if (got) {
        ctx.reveal([got]);
        const mine = ctx.bf(c => ctx.mine(c) && ctx.isLand(c)).length;
        const more = ctx.opps.some(o => ctx.bf(c => c.ctrl === o && ctx.isLand(c)).length > mine);
        if (more && ctx.may(`Put ${ctx.name(got)} onto the battlefield tapped? (No puts it into your hand)`)) ctx.toBattlefield(got, { tapped: true }); else ctx.toHand(got);
      } else ctx.log('No Plains card found');
      ctx.shuffle();
    },
  }],
});
card('Sunscorch Regent', { oppCast: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); ctx.gainLife(ctx.me, 1); } } });
card('Together Forever', {
  etb: { targets: [T.creature({ min: 0, max: 2, prompt: 'Support 2: up to two creatures get a +1/+1 counter' })], run: supportRun },
  act: [{ match: /^\{1\}:/, targets: [T.creature({ where: hasCtr, prompt: 'Which creature with a counter returns to hand if it dies this turn?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.cards[t.iid].returnOnDeath = ctx.st.turn.n; ctx.log(`If ${ctx.name(t.iid)} dies this turn, it returns to its owner's hand`); } }],
  delayed: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'graveyard') ctx.toHand(c); } },
});
card('Chasm Skulker', {
  youDraw: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
  dies: { run: ctx => { const n = ctx.lki.counters?.['+1/+1'] || 0; if (n) ctx.token('Squid', n); else ctx.log('It had no +1/+1 counters'); } },
});
card('Inexorable Tide', { castAny: { run: ctx => ctx.proliferate() } });
card('Pull from Tomorrow', { spell: { run: ctx => { ctx.draw(ctx.me, ctx.x); const d = ctx.chooseOne({ prompt: 'Discard a card', options: ctx.hand(), private: true }); if (d) ctx.discard(ctx.me, [d]); } } });
card('Bane of Progress', { etb: { run: ctx => { let n = 0; for (const c of ctx.bf(c => ctx.type(c, 'Artifact') || ctx.type(c, 'Enchantment'))) if (ctx.destroy(c)) n++; ctx.log(`Bane of Progress destroys ${n} permanent${n === 1 ? '' : 's'}`); if (n && ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', n); } } });
card('Fight Rigging', {
  hideaway: {
    run: ctx => {
      const lib = ctx.st.z[ctx.me].library; const top = lib.slice(-5).reverse(); if (!top.length) return;
      const keep = ctx.chooseOne({ prompt: 'Hideaway 5: exile one face down (you may play it later)', options: top, private: true, zone: 'library' });
      if (keep) { ctx.exile(keep, { faceDown: true, quiet: true }); if (ctx.card) ctx.st.cards[ctx.src].hidden = keep; ctx.log(`${ctx.pname(ctx.me)} exiles a card face down with Fight Rigging`); }
      const rest = top.filter(i => i !== keep);
      for (const i of rest) { const k = lib.indexOf(i); if (k >= 0) lib.splice(k, 1); }
      for (let i = rest.length - 1; i > 0; i--) { const j = ctx.random(i + 1); [rest[i], rest[j]] = [rest[j], rest[i]]; }
      lib.unshift(...rest);
    },
  },
  beginCombat: {
    targets: [T.creature({ ctrl: 'you', prompt: 'Put a +1/+1 counter on which creature you control?' })],
    run: ctx => {
      const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 1);
      const me = ctx.card; const h = me && me.hidden && ctx.c(me.hidden);
      if (!h || h.zone !== 'exile') return;
      if (!ctx.creatures(c => ctx.mine(c) && ctx.power(c) >= 7).length) return;
      if (!ctx.may(`You control a creature with power 7 or greater. Play the hidden card (${ctx.def(h).name}) without paying its mana cost?`)) return;
      ctx.st.cards[me.iid].hidden = null; ctx.st.cards[h.iid].exiledFaceDown = false;
      if (ctx.isLand(h)) ctx.toBattlefield(h); else ctx.castFree(h.iid);
    },
  },
});
card('Forgotten Ancient', {
  anyCast: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
  upkeep: {
    run: ctx => {
      const me = ctx.card; const n = me?.counters?.['+1/+1'] || 0; if (!n) return;
      const opts = ctx.creatures(c => c.iid !== me.iid).map(c => c.iid); if (!opts.length) return;
      const v = ctx.ask(ctx.me, { type: 'distribute', prompt: `Move any number of Forgotten Ancient's ${n} +1/+1 counters onto other creatures (leave all at 0 to keep them)`, options: opts, total: n });
      let left = n; for (const [iid, k0] of Object.entries(v || {})) { const k = Math.min(left, Math.max(0, +k0 || 0)); if (k && opts.includes(iid)) { ctx.moveCounters(me, iid, '+1/+1', k); left -= k; } }
    },
  },
});
card('Generous Patron', {
  etb: { targets: [T.creature({ other: true, min: 0, max: 2, prompt: 'Support 2: up to two other creatures get a +1/+1 counter' })], run: supportRun },
  counters: { run: ctx => ctx.draw(ctx.me, 1) },
});
card('Gyre Sage', { evolve });
card('Incubation Druid', { act: [{ match: /^\{3\}\{G\}\{G\}/, run: ctx => { const me = ctx.card; if (!me || me.zone !== 'battlefield') return; if (me.counters?.['+1/+1']) { ctx.log('It already has a +1/+1 counter, so adapt does nothing'); return; } ctx.addCounters(me, '+1/+1', 3); } }] });
card('Path of Discovery', { creatureEnters: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'battlefield') ctx.explore(c); } } });
card('Rampant Rejuvenator', { dies: { run: ctx => { const x = ctx.lki.pt ? ctx.lki.pt[0] : 0; if (x <= 0) { ctx.log('Its power was 0, so it finds nothing'); return; } ctx.search({ filter: c => basicLand(ctx, c), max: x, to: 'battlefield', what: `up to ${x} basic land${x > 1 ? 's' : ''}` }); } } });
card('Tireless Tracker', { landfall: { run: ctx => ctx.investigate() }, sacClue: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } } });
card('Altered Ego', {
  enters: ctx => {
    const opts = ctx.creatures().map(c => c.iid);
    if (!opts.length || !ctx.may(`Have Altered Ego enter as a copy of a creature (with ${ctx.x} extra +1/+1 counters)?`)) return {};
    const t = ctx.c(ctx.chooseOne({ prompt: 'Altered Ego copies which creature?', options: opts }));
    if (!t) return {};
    ctx.log(`Altered Ego enters as a copy of ${ctx.name(t.iid)}`);
    return { copyOf: t.copyOf || (t.token ? t.token : t.name), counters: ctx.x ? { '+1/+1': ctx.x } : {} };
  },
});
card('Endless Detour', {
  spell: {
    targets: [{ type: 'union', of: [T.spell({}), T.perm({ nonland: true }), T.gy({})], min: 1, max: 1, prompt: 'Choose a spell, a nonland permanent, or a card in a graveyard' }],
    run: ctx => {
      const t = ctx.t1(0); if (!t) return;
      if (t.kind === 'spell') {
        const owner = ctx.c(t.iid)?.owner ?? t.ctrl;
        const pos = ctx.pick(`Endless Detour: put ${t.label || t.src} on the top or bottom of your library?`, [{ v: 'top', label: 'Top' }, { v: 'bottom', label: 'Bottom' }], owner);
        const idx = ctx.st.stack.findIndex(s => s.id === t.id); if (idx >= 0) ctx.st.stack.splice(idx, 1);
        const c = ctx.c(t.iid); if (c) { c.zone = 'stack'; ctx.toLibrary(c, pos); }
        return;
      }
      const pos = ctx.pick(`Endless Detour: put ${ctx.name(t.iid)} on the top or bottom of your library?`, [{ v: 'top', label: 'Top' }, { v: 'bottom', label: 'Bottom' }], t.owner);
      ctx.toLibrary(t, pos);
    },
  },
});
card('Fathom Mage', { evolve, counters: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Walking Ballista', {
  act: [
    { match: /^\{4\}:/, run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
    { match: /^Remove a \+1\/\+1 counter/, targets: [T.any({ prompt: 'Deal 1 damage to which creature or player?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.damage(t.kind === 'player' ? t.player : t, 1); } },
  ],
});
card('Destroy Evil', {
  spell: {
    modes: { list: ['Destroy target creature with toughness 4 or greater', 'Destroy target enchantment'] },
    targets: ctx => [ctx.mode[0] === 0 ? T.creature({ where: (c2, c) => c2.pt(c)[1] >= 4, prompt: 'Destroy which creature with toughness 4 or greater?' }) : T.perm({ types: ['Enchantment'], prompt: 'Destroy which enchantment?' })],
    run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); },
  },
});
card('Grateful Apparition', { combatDamagePlayer: { run: ctx => ctx.proliferate() } });
card('Path to Exile', {
  spell: {
    targets: [T.creature({ prompt: 'Exile which creature?' })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; const who = t.ctrl; ctx.exile(t); if (ctx.may('Search your library for a basic land card and put it onto the battlefield tapped?', who)) ctx.search({ who, filter: c => basicLand(ctx, c), max: 1, to: 'battlefield', tapped: true, what: 'a basic land' }); },
  },
});
card("An Offer You Can't Refuse", {
  spell: {
    targets: [T.spell({ where: (ctx, s) => !ctx.type(ctx.c(s.iid), 'Creature'), prompt: 'Counter which noncreature spell?' })],
    run: ctx => { const sp = ctx.t1(0); if (!sp) return; const who = sp.ctrl; ctx.counterSpell(sp); ctx.treasure(who, 2); },
  },
});
card('Duskshell Crawler', { etb: { targets: [T.creature({ prompt: 'Put a +1/+1 counter on which creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 1); } } });
card('Farseek', { spell: { run: ctx => ctx.search({ filter: c => ctx.isLand(c) && /Plains|Island|Swamp|Mountain/.test(ctx.def(c).type || ''), to: 'battlefield', tapped: true, what: 'a Plains, Island, Swamp or Mountain card' }) } });
card('Three Visits', { spell: { run: ctx => ctx.search({ filter: c => /Forest/.test(ctx.def(c).type || ''), to: 'battlefield', what: 'a Forest card' }) } });
card('Inspiring Call', { spell: { run: ctx => { const cs = ctx.creatures(c => ctx.mine(c) && c.counters?.['+1/+1'] > 0); ctx.draw(ctx.me, cs.length); for (const c of cs) ctx.grant(c, ['indestructible']); } } });
card('Bred for the Hunt', { yourCombatDamage: { trigIf: ctx => (ctx.c(ctx.data.subject)?.counters?.['+1/+1'] || 0) > 0, run: ctx => ctx.draw(ctx.me, 1) } });

// ================================================================ lands and tokens shared by several decks
share(['Temple of Enlightenment', 'Temple of Mystery', 'Temple of Plenty', 'Temple of Abandon', 'Temple of Epiphany', 'Temple of Malice', 'Temple of Silence', 'Temple of Triumph', 'Temple of Deceit', 'Temple of Malady', 'Temple of Mystery'], { etb: { run: ctx => ctx.scry(1) } });
card('Evolving Wilds', { act: [{ match: /Sacrifice this land/, run: ctx => ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }) }] });
card('Terramorphic Expanse', { act: [{ match: /Sacrifice this land/, run: ctx => ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }) }] });
card('Forge of Heroes', { act: [{ match: /Choose target commander/, targets: [T.creature({ where: (ctx, c) => c.isCmd && c.enteredTurn === ctx.st.turn.n, prompt: 'Which commander that entered this turn?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 1); } }] });
card('Nesting Grounds', { act: [{ match: /Move a counter/, targets: [T.perm({ ctrl: 'you', where: hasCtr, prompt: 'Move a counter from which permanent you control?' }), T.perm({ distinct: 0, prompt: 'Onto which other permanent?' })], run: ctx => { const from = ctx.t1(0), to = ctx.t1(1); if (!from || !to) return; const k = ctx.chooseCounterKind(from); if (k) ctx.moveCounters(from, to, k, 1); } }] });
card('Clue', { act: [{ match: /Sacrifice/, run: ctx => ctx.draw(ctx.me, 1) }] });

// ================================================================ keyword mechanics shared by many cards
card('__generic', {
  prowess: { run: ctx => { if (ctx.card && ctx.isCreature(ctx.card)) ctx.pump(ctx.card, 1, 1); } },
  rebound: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'exile' || !c.rebound) return; ctx.st.cards[c.iid].rebound = false; if (ctx.may(`Rebound: cast ${ctx.name(c.iid)} from exile without paying its mana cost?`)) ctx.castFree(c.iid); else { ctx.toGraveyard(c); ctx.log(`${ctx.name(c.iid)} goes to the graveyard`); } } },
  jobSelect: { run: ctx => { const eq = ctx.card; const [hero] = ctx.token('Hero'); if (hero && eq && eq.zone === 'battlefield') { ctx.st.cards[eq.iid].attachedTo = hero; ctx.log(`${ctx.name(eq.iid)} is attached to the Hero`); } } },
});
const lostLifeThisTurn = (ctx, p) => (ctx.st.lifeLost?.[p] || 0) > 0;
const isNoncreatureSpell = (ctx, s) => s && !ctx.type(ctx.c(s.iid), 'Creature');
function castFromGraveyardExile(ctx, c) { ctx.st.cards[c.iid].exileOnResolve = true; ctx.castFree(c.iid); }
function copyTokenOf(ctx, c, n = 1, ctrl) { if (c.token && c.token !== 'copy' && !c.copyOf) return ctx.tokenById(c.token, n, { ctrl }); return ctx.copyToken(c.copyOf || c.name, n, ctrl); }

// ================================================================ Scions & Spellcraft
card("Y'shtola, Night's Blessed", {
  endStep: { cond: ctx => Object.values(ctx.st.lifeLost || {}).some(v => v >= 4), run: ctx => ctx.draw(ctx.me, 1) },
  castNoncreature: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 2); ctx.gainLife(ctx.me, 2); } },
});
card("G'raha Tia, Scion Reborn", {
  castNoncreature: { run: ctx => { const x = ctx.data.mv || 0; if (x > ctx.st.players[ctx.me].life) { ctx.log(`Not enough life to pay ${x}`); return; } if (!ctx.may(`Throw Wide the Gates: pay ${x} life to create a Hero token with ${x} +1/+1 counters?`)) return; ctx.loseLife(ctx.me, x); const [h] = ctx.token('Hero'); if (h && x) ctx.addCounters(h, '+1/+1', x); } },
});
card('Champions from Beyond', {
  etb: { run: ctx => { if (ctx.x > 0) ctx.token('Hero', ctx.x); } },
  youAttack: [
    { match: /four or more/, trigIf: ctx => (ctx.data.attackers || []).length >= 4, run: ctx => { ctx.scry(2); ctx.draw(ctx.me, 1); } },
    { match: /eight or more/, trigIf: ctx => (ctx.data.attackers || []).length >= 8, run: ctx => { for (const i of ctx.data.attackers || []) ctx.pump(i, 4, 4); } },
  ],
});
card('Summon: Good King Mog XII', {
  saga1: { run: ctx => ctx.token('Moogle', 2) },
  saga2: { run: ctx => mogTurn(ctx) }, saga3: { run: ctx => mogTurn(ctx) },
  saga4: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src && /Moogle/.test(ctx.def(c).type || ''))) ctx.addCounters(c, '+1/+1', 2); } },
  mogCopy: { run: ctx => { const opts = ctx.bf(c => ctx.mine(c) && c.token && !/Saga/.test(ctx.def(c).type || '')).map(c => c.iid); const t = ctx.chooseOne({ prompt: 'Copy which non-Saga token you control?', options: opts }); if (t) copyTokenOf(ctx, ctx.c(t)); } },
});
function mogTurn(ctx) { const st = ctx.st; st.mogCopy = st.mogCopy || {}; st.mogCopySrc = st.mogCopySrc || {}; st.mogCopy[ctx.me] = st.turn.n; st.mogCopySrc[ctx.me] = ctx.src; ctx.log('This turn, each noncreature spell you cast copies a non-Saga token you control'); }
card('Tataru Taru', {
  etb: { targets: [T.player({ ctrl: 'opp', prompt: 'Which opponent may draw a card?' })], run: ctx => { ctx.draw(ctx.me, 1); const t = ctx.t1(0); if (t && ctx.may('Tataru Taru: draw a card?', t.player)) ctx.draw(t.player, 1); } },
  oppDraw: { run: ctx => ctx.treasure(ctx.me, 1, { tapped: true }) },
});
card('Thancred Waters', {
  etb: { targets: [T.perm({ ctrl: 'you', other: true, where: (ctx, c) => /Legendary/.test(ctx.def(c).type || ''), prompt: 'Which other legendary permanent you control gains indestructible?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.cards[t.iid].mods.push({ whileSrc: ctx.src, whileKw: ['indestructible'] }); ctx.log(`${ctx.name(t.iid)} is indestructible while you control Thancred Waters`); } },
  castNoncreature: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.grant(ctx.card, ['indestructible']); } },
});
card('Alphinaud Leveilleur', { castSecond: { run: ctx => ctx.draw(ctx.me, 1) } });
card("Blue Mage's Cane", {
  equippedAttack: {
    optional: true,
    targets: [T.gy({ where: (ctx, c) => c.owner === ctx.data.defender && (ctx.type(c, 'Instant') || ctx.type(c, 'Sorcery')), prompt: "Exile an instant or sorcery from the defending player's graveyard? (Skip to decline)" })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; const name = t.name; ctx.exile(t); if (ctx.may(`Cast a copy of ${name} by paying {3}? (Tap the mana yourself.)`)) ctx.castCopy(name); },
  },
});
card('Hermes, Overseer of Elpis', {
  castNoncreature: { run: ctx => ctx.token('Bird', 1) },
  youAttack: { trigIf: ctx => (ctx.data.attackers || []).some(i => /Bird/.test(ctx.def(ctx.c(i)).type || '')), run: ctx => ctx.scry(2) },
});
const shivasAid = { targets: [T.creature({ prompt: "Shiva's Aid: which creature gets +1/+0 and can't be blocked this turn?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.pump(t, 1, 0); ctx.grant(t, ['unblockable']); } };
card('Hraesvelgr of the First Brood', { etb: shivasAid, castNoncreature: shivasAid });
card('Observed Stasis', {
  enters: { targets: [T.creature({ ctrl: 'opp', prompt: 'Enchant which creature an opponent controls?' })], aura: true },
  etb: { run: ctx => { const host = ctx.c(ctx.card?.attachedTo); if (!host) return; if (host.attacking != null || host.blocking) { const st = ctx.st; if (st.combat) { delete st.combat.attackers[host.iid]; delete st.combat.blocks[host.iid]; } st.cards[host.iid].attacking = null; st.cards[host.iid].blocking = null; ctx.log(`${ctx.name(host.iid)} is removed from combat`); } const n = ctx.creatures(c => c.ctrl === host.ctrl && c.tapped).length; ctx.draw(ctx.me, n); } },
});
card('Eye of Nidhogg', {
  enters: { targets: [T.creature({ prompt: 'Enchant which creature? (It becomes a 4/2 flying deathtouch Dragon and is goaded)' })], aura: true, after: ctx => { const h = ctx.c(ctx.card?.attachedTo); if (h) { ctx.st.cards[h.iid].goaded = true; ctx.log(`${ctx.name(h.iid)} is goaded`); } } },
  toGraveyardSelf: { run: ctx => { const c = ctx.c(ctx.src); if (c && c.zone === 'graveyard') ctx.toHand(c); } },
});
card('Fandaniel, Telophoroi Ascian', {
  castInstantSorcery: { run: ctx => ctx.surveil(1) },
  endStep: { run: ctx => { const n = ctx.graveyard(ctx.me).filter(i => ctx.type(ctx.c(i), 'Instant') || ctx.type(ctx.c(i), 'Sorcery')).length; for (const o of apnap(ctx).filter(p => p !== ctx.me)) { const opts = ctx.creatures(c => c.ctrl === o && !c.token).map(c => c.iid); const pick = opts.length ? ctx.chooseCards({ who: o, prompt: `Fandaniel: sacrifice a nontoken creature, or lose ${2 * n} life`, options: opts, min: 0, max: 1, always: true }) : []; if (pick.length) ctx.sacrifice(pick[0]); else ctx.loseLife(o, 2 * n); } } },
});
card("Astrologian's Planisphere", { equippedCast: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && ctx.isCreature(c)) ctx.addCounters(c, '+1/+1', 1); } } });
card("Reaper's Scythe", { endStep: { run: ctx => { const n = ctx.st.players.map((_, i) => i).filter(p => lostLifeThisTurn(ctx, p)).length; if (n && ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, 'soul', n); } } });
card('Transpose', { spell: { run: ctx => { ctx.draw(ctx.me, 1); const d = ctx.chooseOne({ prompt: 'Discard a card', options: ctx.hand(), private: true }); if (d) ctx.discard(ctx.me, [d]); ctx.loseLife(ctx.me, 1); if (ctx.it.from === 'hand') ctx.token('Wizard', 1); } } });
card('Wizard', { castNoncreature: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 1); } } });
const ardbert = kw => ({ run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && /Legendary/.test(ctx.def(c).type || ''))) { ctx.addCounters(c, '+1/+1', 1); ctx.grant(c, [kw]); } } });
card('Ardbert, Warrior of Darkness', { castWhite: ardbert('vigilance'), castBlack: ardbert('menace') });
card('Emet-Selch of the Third Seat', {
  oppLoseLife: {
    optional: true,
    cond: ctx => (ctx.st.once?.['emet:' + ctx.src]) !== ctx.st.turn.n,
    targets: [T.gy({ owner: 'you', where: (ctx, c) => ctx.type(c, 'Instant') || ctx.type(c, 'Sorcery'), prompt: 'Cast which instant or sorcery from your graveyard? (Skip to decline)' })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.once = ctx.st.once || {}; ctx.st.once['emet:' + ctx.src] = ctx.st.turn.n; ctx.st.cards[t.iid].exileOnResolve = true; ctx.log(`Cast ${ctx.name(t.iid)} from your graveyard now (graveyard → Cast it…). It costs {2} less and is exiled afterward.`); },
  },
});
card('Estinien Varlineau', {
  castNoncreature: { run: ctx => { const c = ctx.card; if (c?.zone !== 'battlefield') return; ctx.addCounters(c, '+1/+1', 1); ctx.grant(c, ['flying']); } },
  main2: { run: ctx => { const x = new Set((ctx.st.hitsThisTurn || []).filter(h => (h.src === ctx.src || h.dragon) && h.p !== ctx.me).map(h => h.p)).size; if (!x) { ctx.log('No opponent was dealt combat damage by Estinien or a Dragon'); return; } ctx.draw(ctx.me, x); ctx.loseLife(ctx.me, x); } },
});
card("Hildibrand Manderville // Gentleman's Rise", {
  dies: { run: ctx => { const c = ctx.c(ctx.src); if (c && c.zone === 'graveyard') { ctx.st.cards[c.iid].adventureUntil = ctx.st.turn.n; ctx.log("You may cast Gentleman's Rise from your graveyard until the end of your next turn (graveyard → Cast it…)"); } } },
  adventure: { run: ctx => ctx.token('Zombie', 1) },
});
card('Krile Baldesion', {
  castNoncreature: {
    optional: true,
    cond: ctx => (ctx.st.once?.['krile:' + ctx.src]) !== ctx.st.turn.n,
    targets: ctx => [T.gy({ owner: 'you', where: (c2, c) => c2.type(c, 'Creature') && c2.mv(c) === (ctx.data.mv || 0), prompt: `Return a creature card with mana value ${ctx.data.mv || 0} from your graveyard to your hand? (Skip to decline)` })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.once = ctx.st.once || {}; ctx.st.once['krile:' + ctx.src] = ctx.st.turn.n; ctx.toHand(t); },
  },
});
card('Papalymo Totolymo', {
  castNoncreature: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 1); ctx.gainLife(ctx.me, 1); } },
  act: [{ match: /Sacrifice Papalymo/, run: ctx => { for (const o of apnap(ctx).filter(p => p !== ctx.me && lostLifeThisTurn(ctx, p))) { const cs = ctx.creatures(c => c.ctrl === o); if (!cs.length) continue; const max = Math.max(...cs.map(c => ctx.power(c))); const top = cs.filter(c => ctx.power(c) === max).map(c => c.iid); const pick = ctx.chooseOne({ who: o, prompt: 'Sacrifice one of your creatures with the greatest power', options: top }); if (pick) ctx.sacrifice(pick); } } }],
});
card('Urianger Augurelt', {
  fromExile: { run: ctx => ctx.gainLife(ctx.me, 2) },
  act: [
    { match: /Look at the top card/, run: ctx => { const lib = ctx.st.z[ctx.me].library; if (!lib.length) return; const top = lib[lib.length - 1]; if (ctx.chooseCards({ prompt: 'Draw Arcanum: exile the top card face down? (Choose it to exile, None to leave it)', options: [top], min: 0, max: 1, private: true, always: true, zone: 'library' }).length) { ctx.exile(top, { faceDown: true, quiet: true }); ctx.st.cards[top].urianger = ctx.src; ctx.log(`${ctx.pname(ctx.me)} exiles the top card face down with Urianger`); } } },
    { match: /Until end of turn, you may play cards exiled/, run: ctx => { ctx.st.uriangerPlay = ctx.st.uriangerPlay || {}; ctx.st.uriangerPlay[ctx.me] = ctx.st.turn.n; ctx.log('This turn you may play the cards exiled with Urianger; spells cost {2} less (exile → Cast it…)'); } },
  ],
});
card("Archaeomancer's Map", {
  etb: { run: ctx => ctx.search({ filter: c => /Basic/.test(ctx.def(c).type || '') && /Plains/.test(ctx.def(c).type || ''), max: 2, to: 'hand', reveal: true, what: 'up to two basic Plains' }) },
  oppLandEnters: { cond: ctx => ctx.bf(c => c.ctrl === ctx.data.player && ctx.isLand(c)).length > ctx.bf(c => ctx.mine(c) && ctx.isLand(c)).length, run: ctx => { const opts = ctx.hand().filter(i => ctx.isLand(ctx.c(i))); const p = ctx.chooseCards({ prompt: "Archaeomancer's Map: put a land card from your hand onto the battlefield?", options: opts, min: 0, max: 1, private: true, always: true }); if (p.length) ctx.toBattlefield(p[0]); } },
});
card('Authority of the Consuls', { oppCreatureEnters: { run: ctx => ctx.gainLife(ctx.me, 1) } });
card('Cleansing Nova', { spell: { modes: { list: ['Destroy all creatures', 'Destroy all artifacts and enchantments'] }, run: ctx => { for (const c of ctx.bf(c => ctx.mode[0] === 0 ? ctx.isCreature(c) : (ctx.type(c, 'Artifact') || ctx.type(c, 'Enchantment')))) ctx.destroy(c); } } });
card('Final Judgment', { spell: { run: ctx => { const cs = ctx.creatures(); for (const c of cs) ctx.exile(c, { quiet: true }); ctx.log(`Final Judgment exiles ${cs.length} creature${cs.length === 1 ? '' : 's'}`); } } });
card('Archmage Emeritus', { castInstantSorcery: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Dig Through Time', { spell: { run: ctx => { const lib = ctx.st.z[ctx.me].library; const top = lib.slice(-7).reverse(); const keep = ctx.chooseCards({ prompt: 'Put two of these into your hand (the rest go on the bottom)', options: top, min: Math.min(2, top.length), max: 2, private: true, zone: 'library' }); for (const i of keep) ctx.toHand(i); const rest = top.filter(i => !keep.includes(i)); for (const i of rest) { const k = lib.indexOf(i); if (k >= 0) lib.splice(k, 1); } lib.unshift(...rest); if (rest.length) ctx.log(`${rest.length} cards go to the bottom`); } } });
card('Rite of Replication', { spell: { targets: [T.creature({ prompt: 'Copy which creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; copyTokenOf(ctx, t, ctx.it.kicked ? 5 : 1, ctx.me); } } });
card('Sublime Epiphany', {
  spell: {
    modes: { list: ['Counter target spell', 'Counter target activated or triggered ability', 'Return target nonland permanent to its owner\'s hand', 'Create a token that\'s a copy of target creature you control', 'Target player draws a card'], min: 1, max: 5, prompt: 'Choose one or more' },
    targets: ctx => ctx.mode.map(m => [T.spell({ prompt: 'Counter which spell?' }), { type: 'stackAbility', min: 1, max: 1, prompt: 'Counter which activated or triggered ability?' }, T.perm({ nonland: true, prompt: 'Return which nonland permanent to its owner\'s hand?' }), T.creature({ ctrl: 'you', prompt: 'Copy which creature you control?' }), T.player({ prompt: 'Which player draws a card?' })][m]),
    run: ctx => ctx.mode.forEach((m, gi) => { const t = ctx.t1(gi); if (!t) return; if (m === 0) ctx.counterSpell(t); if (m === 1) { const i = ctx.st.stack.findIndex(s => s.id === t.id); if (i >= 0) { ctx.st.stack.splice(i, 1); ctx.log(`${t.src}'s ability is countered`); } } if (m === 2) ctx.bounce(t); if (m === 3) copyTokenOf(ctx, t, 1, ctx.me); if (m === 4) ctx.draw(t.player, 1); }),
  },
});
card('Torrential Gearhulk', { etb: { optional: true, targets: [T.gy({ owner: 'you', where: (ctx, c) => ctx.type(c, 'Instant'), prompt: 'Cast which instant from your graveyard for free? (Skip to decline)' })], run: ctx => { const t = ctx.t1(0); if (t) castFromGraveyardExile(ctx, t); } } });
card('Crux of Fate', { spell: { modes: { list: ['Destroy all Dragon creatures', 'Destroy all non-Dragon creatures'] }, run: ctx => { const dragon = c => /Dragon/.test(ctx.def(c).type || '') || ctx.bf(e => e.attachedTo === c.iid && ctx.def(e).name === 'Eye of Nidhogg').length > 0; for (const c of ctx.creatures(c => ctx.mode[0] === 0 ? dragon(c) : !dragon(c))) ctx.destroy(c); } } });
card('Lethal Scheme', { spell: { targets: [T.perm({ types: ['Creature', 'Planeswalker'], prompt: 'Destroy which creature or planeswalker?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); ctx.log('Convoke: each creature that helped cast it connives (draw, then discard; nonland discard = +1/+1 counter) — do that by hand'); } } });
card('Murderous Rider // Swift End', {
  dies: { run: ctx => { const c = ctx.c(ctx.src); if (c && c.zone === 'graveyard') ctx.toLibrary(c, 'bottom'); } },
  adventure: { targets: [T.perm({ types: ['Creature', 'Planeswalker'], prompt: 'Destroy which creature or planeswalker?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); ctx.loseLife(ctx.me, 2); } },
});
card('Baleful Strix', { etb: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Vindicate', { spell: { targets: [T.perm({ prompt: 'Destroy which permanent?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Void Rend', { spell: { targets: [T.perm({ nonland: true, prompt: 'Destroy which nonland permanent?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Coveted Jewel', {
  etb: { run: ctx => ctx.draw(ctx.me, 3) },
  attackedYou: { cond: () => false },
  unblockedVsYou: { run: ctx => { const p = ctx.data.attacker; const j = ctx.card; if (j?.zone !== 'battlefield') return; ctx.draw(p, 3); ctx.gainControl(j, p); ctx.untap(j); } },
});
card('Tome of Legends', {
  cmdEntersOrAttacks: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, 'page', 1); } },
  act: [{ match: /Remove a page counter/, run: ctx => ctx.draw(ctx.me, 1) }],
});
card('White Auracite', { etb: { targets: [T.perm({ ctrl: 'opp', nonland: true, prompt: 'Exile which nonland permanent an opponent controls (until White Auracite leaves)?' })], run: ctx => { const t = ctx.t1(0); if (t && ctx.card?.zone === 'battlefield') ctx.exile(t, { until: ctx.src }); } } });
card("Sage's Nouliths", { equippedAttack: { targets: [T.creature({ where: (ctx, c) => c.attacking != null, prompt: 'Untap which attacking creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.untap(t); } } });
card('Circle of Power', { spell: { run: ctx => { ctx.draw(ctx.me, 2); ctx.loseLife(ctx.me, 2); ctx.token('Wizard', 1); for (const c of ctx.creatures(c => ctx.mine(c) && /Wizard/.test(ctx.def(c).type || ''))) { ctx.pump(c, 1, 0, ['lifelink']); } } } });
card('Cut a Deal', { spell: { run: ctx => { let n = 0; for (const o of apnap(ctx).filter(p => p !== ctx.me)) { const before = ctx.st.z[o].hand.length; ctx.draw(o, 1); if (ctx.st.z[o].hand.length > before) n++; } ctx.draw(ctx.me, n); } } });
card('Lingering Souls', { spell: { run: ctx => ctx.token('Spirit', 2, { hint: v => (v.colors || []).includes('W') }) } });
card('Swords to Plowshares', { spell: { targets: [T.creature({ prompt: 'Exile which creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const who = t.ctrl; const pw = ctx.power(t); ctx.exile(t); if (pw > 0) ctx.gainLife(who, pw); } } });
card('Hypnotic Sprite // Mesmeric Glare', { adventure: { targets: [T.spell({ where: (ctx, s) => ctx.mv(ctx.c(s.iid)) <= 3, prompt: 'Counter which spell with mana value 3 or less?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.counterSpell(t); } } });
card('Into the Story', { spell: { run: ctx => ctx.draw(ctx.me, 4) } });
card('Bastion of Remembrance', { etb: { run: ctx => ctx.token('Human Soldier', 1) }, yourCreatureDies: { run: ctx => { let lost = 0; for (const o of ctx.opps) { ctx.loseLife(o, 1); lost++; } ctx.gainLife(ctx.me, 1); } } });
card('Exsanguinate', { spell: { run: ctx => { let total = 0; for (const o of ctx.opps) { const before = ctx.st.players[o].life; ctx.loseLife(o, ctx.x); total += before - ctx.st.players[o].life; } ctx.gainLife(ctx.me, total); } } });
card('Snuff Out', { spell: { targets: [T.creature({ where: (ctx, c) => !(ctx.def(c).colors || []).includes('B'), prompt: 'Destroy which nonblack creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Syphon Mind', { spell: { run: ctx => { let n = 0; for (const o of apnap(ctx).filter(p => p !== ctx.me)) { const h = ctx.hand(o); if (!h.length) continue; const d = ctx.chooseOne({ who: o, prompt: 'Syphon Mind: discard a card', options: h, private: true }); if (d) { ctx.discard(o, [d]); n++; } } ctx.draw(ctx.me, n); } } });
card('Demolition Field', { act: [{ match: /Destroy target nonbasic land/, targets: [T.perm({ ctrl: 'opp', where: (ctx, c) => ctx.isLand(c) && !/Basic/.test(ctx.def(c).type || ''), prompt: 'Destroy which nonbasic land an opponent controls?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const who = t.ctrl; ctx.destroy(t); if (ctx.may('Search your library for a basic land and put it onto the battlefield?', who)) ctx.search({ who, filter: c => basicLand(ctx, c), to: 'battlefield', what: 'a basic land' }); if (ctx.may('Search your library for a basic land and put it onto the battlefield?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', what: 'a basic land' }); } }] });
