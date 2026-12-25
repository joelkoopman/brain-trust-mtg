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
    modes: ctx => ({ list: ['Destroy target creature with power 4 or greater', 'Destroy target enchantment', 'Put a +1/+1 counter on each creature target player controls'], min: 1, max: Math.min(3, 1 + ctx.creatures(c => ctx.mine(c) && !c.tapped).length), prompt: 'Choose one or more (each extra mode costs tapping an untapped creature you control)' }),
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
    targets: [T.spell({ where: (ctx, s) => !ctx.spellType(s, 'Creature'), prompt: 'Counter which noncreature spell?' })],
    run: ctx => { const sp = ctx.t1(0); if (!sp) return; const who = sp.ctrl; ctx.counterSpell(sp); ctx.treasure(who, 2); },
  },
});
card('Duskshell Crawler', { etb: { targets: [T.creature({ prompt: 'Put a +1/+1 counter on which creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 1); } } });
card('Farseek', { spell: { run: ctx => ctx.search({ filter: c => ctx.isLand(c) && /Plains|Island|Swamp|Mountain/.test(ctx.def(c).type || ''), to: 'battlefield', tapped: true, what: 'a Plains, Island, Swamp or Mountain card' }) } });
card('Three Visits', { spell: { run: ctx => ctx.search({ filter: c => /Forest/.test(ctx.def(c).type || ''), to: 'battlefield', what: 'a Forest card' }) } });
card('Inspiring Call', { spell: { run: ctx => { const cs = ctx.creatures(c => ctx.mine(c) && c.counters?.['+1/+1'] > 0); ctx.draw(ctx.me, cs.length); for (const c of cs) ctx.grant(c, ['indestructible']); } } });
card('Bred for the Hunt', { yourCombatDamage: { trigIf: ctx => (ctx.c(ctx.data.subject)?.counters?.['+1/+1'] || 0) > 0, run: ctx => { if (ctx.may('Bred for the Hunt: draw a card?')) ctx.draw(ctx.me, 1); } } });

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
// Partner with: when it enters, target player may put the partner into their hand from their library, then shuffle
const partnerWith = name => ({ targets: [T.player({ prompt: `Partner with: which player may search their library for ${name}?` })], run: ctx => { const t = ctx.t1(0); if (!t) return; const p = t.player; const hit = ctx.library(p).filter(i => ctx.def(ctx.c(i)).name === name); if (!hit.length) { ctx.log(`${ctx.pname(p)} has no ${name} in their library`); ctx.shuffle(p); return; } if (ctx.may(`Put ${name} into your hand from your library?`, p)) { ctx.toHand(hit[0]); ctx.log(`${ctx.pname(p)} puts ${name} into their hand`); } ctx.shuffle(p); } });
card('Alphinaud Leveilleur', { castSecond: { run: ctx => ctx.draw(ctx.me, 1) }, partnerWith: partnerWith('Alisaie Leveilleur') });
card('Alisaie Leveilleur', { partnerWith: partnerWith('Alphinaud Leveilleur') });
card("Blue Mage's Cane", {
  equippedAttack: {
    optional: true,
    targets: [T.gy({ where: (ctx, c) => c.owner === ctx.data.defender && (ctx.type(c, 'Instant') || ctx.type(c, 'Sorcery')), prompt: "Exile an instant or sorcery from the defending player's graveyard? (Skip to decline)" })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; const name = t.name; ctx.exile(t); if (ctx.mayPay(`Cast a copy of ${name} by paying {3}?`, '{3}')) ctx.castCopy(name); },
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
  enters: { targets: [T.creature({ prompt: 'Enchant which creature? (It becomes a 4/2 flying deathtouch Dragon and is goaded)' })], aura: true, after: ctx => { const h = ctx.c(ctx.card?.attachedTo); if (h) ctx.log(`${ctx.name(h.iid)} is goaded while Eye of Nidhogg is attached`); } },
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
card('Hypnotic Sprite // Mesmeric Glare', { adventure: { targets: [T.spell({ where: (ctx, s) => ctx.spellMv(s) <= 3, prompt: 'Counter which spell with mana value 3 or less?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.counterSpell(t); } } });
card('Into the Story', { spell: { run: ctx => ctx.draw(ctx.me, 4) } });
card('Bastion of Remembrance', { etb: { run: ctx => ctx.token('Human Soldier', 1) }, yourCreatureDies: { run: ctx => { let lost = 0; for (const o of ctx.opps) { ctx.loseLife(o, 1); lost++; } ctx.gainLife(ctx.me, 1); } } });
card('Exsanguinate', { spell: { run: ctx => { let total = 0; for (const o of ctx.opps) { const before = ctx.st.players[o].life; ctx.loseLife(o, ctx.x); total += before - ctx.st.players[o].life; } ctx.gainLife(ctx.me, total); } } });
card('Snuff Out', { spell: { targets: [T.creature({ where: (ctx, c) => !ctx.colors(c).includes('B'), prompt: 'Destroy which nonblack creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Syphon Mind', { spell: { run: ctx => { let n = 0; for (const o of apnap(ctx).filter(p => p !== ctx.me)) { const h = ctx.hand(o); if (!h.length) continue; const d = ctx.chooseOne({ who: o, prompt: 'Syphon Mind: discard a card', options: h, private: true }); if (d) { ctx.discard(o, [d]); n++; } } ctx.draw(ctx.me, n); } } });
card('Demolition Field', { act: [{ match: /Destroy target nonbasic land/, targets: [T.perm({ ctrl: 'opp', where: (ctx, c) => ctx.isLand(c) && !/Basic/.test(ctx.def(c).type || ''), prompt: 'Destroy which nonbasic land an opponent controls?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const who = t.ctrl; ctx.destroy(t); if (ctx.may('Search your library for a basic land and put it onto the battlefield?', who)) ctx.search({ who, filter: c => basicLand(ctx, c), to: 'battlefield', what: 'a basic land' }); if (ctx.may('Search your library for a basic land and put it onto the battlefield?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', what: 'a basic land' }); } }] });

// ================================================================ Revival Trance
card('__generic2', {});
SCRIPTS.__generic.undying = { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'graveyard') ctx.toBattlefield(c, { ctrl: c.owner, counters: { '+1/+1': 1 } }); } };
SCRIPTS.__generic.blitzDraw = { run: ctx => ctx.draw(ctx.me, 1) };
const powerOf = (ctx, c) => { const p = parseInt(ctx.def(c).power); return isNaN(p) ? 0 : p; };
const gyCreature = (pred = () => true) => (ctx, c) => ctx.type(c, 'Creature') && pred(ctx, c);
const reanimate = (ctx, c, opts = {}) => { if (c && c.zone === 'graveyard') ctx.toBattlefield(c, { ctrl: opts.ctrl ?? ctx.me, tapped: opts.tapped }); };
card('Terra, Herald of Hope', {
  beginCombat: { run: ctx => { ctx.mill(ctx.me, 2); if (ctx.card?.zone === 'battlefield') ctx.grant(ctx.card, ['flying']); } },
  combatDamagePlayer: { run: ctx => { if (ctx.mayPay('Pay {2} to return a creature card with power 3 or less from your graveyard to the battlefield tapped?', '{2}')) ctx.reflexive('terraReturn', {}, 'Return target creature card with power 3 or less from your graveyard to the battlefield tapped.'); } },
  terraReturn: { targets: [T.gy({ owner: 'you', where: gyCreature((ctx, c) => powerOf(ctx, c) <= 3), prompt: 'Return which creature card with power 3 or less?' })], run: ctx => reanimate(ctx, ctx.t1(0), { tapped: true }) },
});
card('Celes, Rune Knight', {
  etb: { run: ctx => { const h = ctx.hand(); const d = ctx.chooseCards({ prompt: 'Celes: discard any number of cards (then draw that many plus one)', options: h, min: 0, max: h.length, private: true, always: true }); ctx.discard(ctx.me, d); ctx.draw(ctx.me, d.length + 1); } },
  creatureEnters: { trigIf: ctx => { const c = ctx.c(ctx.data.subject); if (!c || c.enteredFrom !== 'graveyard') return false; const st = ctx.st; st.once = st.once || {}; const k = 'celes:' + ctx.src; if (st.once[k] === st.seq) return false; st.once[k] = st.seq; return true; }, run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.addCounters(c, '+1/+1', 1); } },
});
card('Coin of Fate', {
  etb: { run: ctx => ctx.surveil(1) },
  act: [{
    match: /Exile two creature cards/,
    cost: { spec: ctx => { const opts = ctx.graveyard().filter(i => ctx.type(ctx.c(i), 'Creature')); return opts.length >= 2 ? { type: 'cards', prompt: 'Exile two creature cards from your graveyard', options: opts, min: 2, max: 2 } : { type: 'cards', prompt: 'You need two creature cards in your graveyard (choose none to stop)', options: opts, min: 0, max: 0 }; }, pay: (ctx, v) => { const ids = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'graveyard'); if (ids.length !== 2) return ids.length === 0; for (const i of ids) ctx.exileCost(i); return true; } },
    run: ctx => { const ids = (ctx.it.costInfo || []).filter(i => ctx.c(i)?.zone === 'exile'); if (ids.length !== 2) return; const opp = ctx.opps[0]; const bottom = ctx.chooseOne({ who: opp, prompt: 'Coin of Fate: choose the card that goes to the bottom of their library (the other returns to the battlefield)', options: ids }); const other = ids.find(i => i !== bottom); if (bottom) ctx.toLibrary(bottom, 'bottom'); if (other) ctx.toBattlefield(other, { tapped: true }); ctx.becomeMonarch(ctx.me); },
  }],
});
card('Cyan, Vengeful Samurai', { leaveGraveyard: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } } });
card('General Leo Cristophe', { etb: { targets: [T.gy({ owner: 'you', min: 0, max: 1, where: gyCreature((ctx, c) => ctx.mv(c) <= 3), prompt: 'Return up to one creature card with mana value 3 or less from your graveyard' })], run: ctx => { reanimate(ctx, ctx.t1(0)); const n = ctx.creatures(c => ctx.mine(c)).length; if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', n); } } });
card('Espers to Magicite', {
  spell: { run: ctx => { const ex = []; for (const o of ctx.opps) for (const i of ctx.graveyard(o)) { ctx.exile(i, { quiet: true }); ex.push(i); } ctx.log(`Espers to Magicite exiles ${ex.length} cards from opponents' graveyards`); const cr = ex.filter(i => ctx.type(ctx.c(i), 'Creature')); if (cr.length) ctx.reflexive('magicite', { exiled: cr }, "Create a token that's a copy of up to one target creature card exiled this way, except it's an artifact."); } },
  magicite: { targets: ctx => [{ type: 'card', zone: 'exile', min: 0, max: 1, where: (c2, c) => (ctx.data.exiled || []).includes(c.iid), prompt: 'Copy which exiled creature card (as an artifact)?' }], run: ctx => { const t = ctx.t1(0); if (t) ctx.copyToken(t.name, 1, ctx.me, { type: 'Artifact' }); } },
});
card('The Falcon, Airship Restored', {
  combatDamagePlayer: { run: ctx => { const f = ctx.card; if (f?.zone !== 'battlefield') return; if (ctx.may('Sacrifice The Falcon to return a creature card from your graveyard to the battlefield?')) { ctx.sacrifice(f); ctx.reflexive('falconReturn', {}, 'Return target creature card from your graveyard to the battlefield.'); } } },
  falconReturn: { targets: [T.gy({ owner: 'you', where: gyCreature(), prompt: 'Return which creature card?' })], run: ctx => reanimate(ctx, ctx.t1(0)) },
});
card("Interceptor, Shadow's Hound", { gyAttack: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'graveyard') return; if (!ctx.mayPay('Pay {2}{B} to return Interceptor tapped and attacking?', '{2}{B}')) return; const ds = ctx.data.defenders || ctx.opps; const d = ds.length > 1 ? ctx.pick('Attacking which player?', ds.map(p => ({ v: p, label: ctx.pname(p) }))) : ds[0]; ctx.toBattlefield(c, { tapped: true }); const st = ctx.st; if (st.combat && d != null) { st.combat.attackers[c.iid] = d; st.cards[c.iid].attacking = d; } } } });
card('Rejoin the Fight', {
  spell: { run: ctx => { ctx.mill(ctx.me, 3); const chosen = []; const n = ctx.st.players.length; for (let k = 1; k < n; k++) { const o = (ctx.me + k) % n; if (ctx.st.players[o].lost) continue; const opts = ctx.graveyard().filter(i => ctx.type(ctx.c(i), 'Creature') && !chosen.includes(i)); if (!opts.length) break; const pick = ctx.chooseOne({ who: o, prompt: `Rejoin the Fight: choose a creature card in ${ctx.pname(ctx.me)}'s graveyard to return`, options: opts }); if (pick) chosen.push(pick); } for (const i of chosen) reanimate(ctx, ctx.c(i)); } },
});
card('Shadow, Mysterious Assassin', { combatDamagePlayer: { run: ctx => { const opts = ctx.bf(c => ctx.mine(c) && !ctx.isLand(c) && c.iid !== ctx.src).map(c => c.iid); const s = ctx.chooseCards({ prompt: 'Throw: sacrifice another nonland permanent to draw two (each opponent loses life equal to its mana value)?', options: opts, min: 0, max: 1, always: true }); if (!s.length) return; const mv = ctx.mv(ctx.c(s[0])); ctx.sacrifice(s[0]); ctx.draw(ctx.me, 2); for (const o of ctx.opps) ctx.loseLife(o, mv); } } });
card('Siegfried, Famed Swordsman', { etb: { run: ctx => { ctx.mill(ctx.me, 3); const x = 2 * ctx.graveyard().filter(i => ctx.type(ctx.c(i), 'Creature')).length; if (x && ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', x); } } });
card('Gau, Feral Youth', {
  attack: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
  endStep: { cond: ctx => !!ctx.st.leftGy?.[ctx.me], run: ctx => { const p = ctx.card?.zone === 'battlefield' ? ctx.power(ctx.card) : 0; if (p > 0) for (const o of ctx.opps) ctx.damage(o, p); } },
});
card('Gogo, Mysterious Mime', {
  beginCombat: {
    optional: true,
    targets: [T.creature({ ctrl: 'you', other: true, prompt: 'Have Gogo copy which other creature you control until end of turn? (Skip to decline)' })],
    run: ctx => { const t = ctx.t1(0), g = ctx.card; if (!t || g?.zone !== 'battlefield') return; const x = ctx.st.cards[g.iid]; x.origCopyOf = x.copyOf || null; x.copyOf = t.copyOf || (t.token ? t.token : t.name); x.copyExcept = { name: 'Gogo, Mysterious Mime' }; x.copyEot = ctx.st.turn.n; ctx.log(`Gogo becomes a copy of ${ctx.name(t.iid)} until end of turn`); for (const c of [g, t]) ctx.pump(c, 2, 0, ['haste']); ctx.log('Both attack this turn if able'); },
  },
});
card('Snort', {
  spell: { run: ctx => { const did = []; for (const p of apnap(ctx)) { if (ctx.may('Snort: discard your hand and draw five cards?', p)) { ctx.discard(p, ctx.hand(p)); ctx.draw(p, 5); did.push(p); } } for (const p of did) if (p !== ctx.me) ctx.damage(p, 5); } },
});
card('Strago and Relm', {
  act: [{
    match: /Target opponent exiles cards/,
    targets: [T.player({ ctrl: 'opp', prompt: 'Which opponent exiles cards from the top of their library?' })],
    run: ctx => { const t = ctx.t1(0); if (!t) return; const o = t.player; const lib = ctx.st.z[o].library; let hit = null; const ex = []; while (lib.length) { const id = lib[lib.length - 1]; ctx.exile(id, { quiet: true }); ex.push(id); const c = ctx.c(id); if (ctx.type(c, 'Instant') || ctx.type(c, 'Sorcery') || ctx.type(c, 'Creature')) { hit = id; break; } } ctx.log(`${ctx.pname(o)} exiles ${ex.length} card${ex.length === 1 ? '' : 's'}${hit ? `, ending with ${ctx.name(hit)}` : ''}`); if (!hit) return; if (!ctx.may(`Cast ${ctx.name(hit)} without paying its mana cost?`)) return; if (ctx.type(ctx.c(hit), 'Creature')) ctx.st.cards[hit].grantOnEnter = { kw: ['haste'], sacEot: true }; ctx.castFree(hit); },
  }],
});
card('Summon: Esper Valigarmanda', {
  saga1: { run: ctx => { for (const p of apnap(ctx)) { const opts = ctx.graveyard(p).filter(i => ctx.type(ctx.c(i), 'Instant') || ctx.type(ctx.c(i), 'Sorcery')); const pick = opts.length ? ctx.chooseOne({ prompt: `Exile an instant or sorcery card from ${ctx.pname(p)}'s graveyard`, options: opts }) : null; if (pick) { ctx.exile(pick); ctx.st.cards[pick].valigarmanda = ctx.src; } } } },
  saga2: valigarmandaMana(), saga3: valigarmandaMana(), saga4: valigarmandaMana(),
});
function valigarmandaMana() { return { run: ctx => { const n = ctx.card?.counters?.lore || 0; const pool = ctx.st.players[ctx.me].pool; pool.R = (pool.R || 0) + n; ctx.log(`Adds {R}×${n}. You may cast an instant or sorcery exiled with Esper Valigarmanda (exile → Cast it…); any mana works`); } }; }
card('Umaro, Raging Yeti', {
  beginCombat: {
    random: 3,
    text: ctx => ['Other creatures you control get +3/+0 and gain trample until end of turn.', 'Discard your hand, then draw four cards.', 'Umaro deals 5 damage to any target.'][ctx.mode[0]] + ' (chosen at random)',
    targets: ctx => ctx.mode[0] === 2 ? [T.any({ prompt: 'Umaro deals 5 damage to which target?' })] : [],
    run: ctx => { const m = ctx.mode[0]; if (m === 0) for (const c of ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src)) ctx.pump(c, 3, 0, ['trample']); if (m === 1) { ctx.discard(ctx.me, ctx.hand()); ctx.draw(ctx.me, 4); } if (m === 2) { const t = ctx.t1(0); if (t) ctx.damage(t.kind === 'player' ? t.player : t, 5); } },
  },
});
card("Banon, the Returners' Leader", { youAttack: { run: ctx => { if (!ctx.hand().length) return; if (!ctx.canPayGeneric(1)) return; const d = ctx.chooseCards({ prompt: 'Pay {1} and discard a card to draw a card? (The site taps your mana.)', options: ctx.hand(), min: 0, max: 1, private: true, always: true }); if (d.length && ctx.payGeneric(1)) { ctx.discard(ctx.me, d); ctx.draw(ctx.me, 1); } } } });
card('Edgar, Master Machinist', { attack: { run: ctx => { const x = Math.max(0, ...ctx.bf(c => ctx.mine(c) && ctx.type(c, 'Artifact')).map(c => ctx.mv(c))); if (x && ctx.card?.zone === 'battlefield') ctx.pump(ctx.card, x, 0); } } });
card('Kefka, Dancing Mad', {
  endStep: { run: ctx => { const ex = []; for (const o of ctx.opps) { const gy = ctx.graveyard(o); if (!gy.length) continue; const pick = gy[ctx.random(gy.length)]; ctx.exile(pick); ex.push(pick); } const castable = ex.filter(i => !ctx.isLand(ctx.c(i))); if (!castable.length) return; const cast = ctx.chooseCards({ prompt: 'Kefka: cast any of these without paying their mana costs (each owner loses life equal to its mana value)', options: castable, min: 0, max: castable.length, always: true }); for (const i of cast) { const c = ctx.c(i); const owner = c.owner, mv = ctx.mv(c); ctx.castFree(i); ctx.loseLife(owner, mv); } } },
});
card('Locke, Treasure Hunter', { attack: { run: ctx => { let land = false; const milled = []; for (const p of apnap(ctx)) { const lib = ctx.st.z[p].library; if (!lib.length) continue; const top = lib[lib.length - 1]; milled.push(top); if (ctx.isLand(ctx.c(top))) land = true; ctx.mill(p, 1); } if (land) ctx.treasure(ctx.me, 1); for (const i of milled) if (ctx.c(i) && !ctx.isLand(ctx.c(i))) ctx.st.cards[i].lockeTurn = ctx.st.turn.n; ctx.log('Until end of turn you may cast a spell from among the milled cards (graveyard → Cast it…)'); } } });
card('Mog, Moogle Warrior', {
  endStep: { run: ctx => { let cr = false, nonCr = false; for (const p of apnap(ctx)) { const h = ctx.hand(p); if (!h.length) continue; const d = ctx.chooseCards({ who: p, prompt: 'Dance: discard a card to draw a card?', options: h, min: 0, max: 1, private: true, always: true }); if (!d.length) continue; if (ctx.type(ctx.c(d[0]), 'Creature')) cr = true; else nonCr = true; ctx.discard(p, d); ctx.draw(p, 1); } if (cr) ctx.token('Moogle', 1); if (nonCr) for (const c of ctx.creatures(c => ctx.mine(c) && /Moogle/.test(ctx.def(c).type || ''))) ctx.addCounters(c, '+1/+1', 1); } },
});
card('Setzer, Wandering Gambler', {
  etb: { run: ctx => ctx.token('The Blackjack', 1) },
  yourCombatDamage: { run: ctx => { const win = ctx.random(2) === 0; ctx.log(`${ctx.pname(ctx.me)} flips a coin: ${win ? 'wins' : 'loses'}`); if (win) ctx.reflexive('coinWin', {}, 'Whenever you win a coin flip, create two tapped Treasure tokens.'); } },
  coinWin: { run: ctx => ctx.treasure(ctx.me, 2, { tapped: true }) },
});
const sunTitan = { optional: true, targets: [T.gy({ owner: 'you', where: (ctx, c) => isPermCard(ctx, c) && ctx.mv(c) <= 3, prompt: 'Return a permanent card with mana value 3 or less from your graveyard? (Skip to decline)' })], run: ctx => reanimate(ctx, ctx.t1(0)) };
card('Sun Titan', { etb: sunTitan, attack: sunTitan });
card('Tragic Arrogance', {
  spell: { run: ctx => { const keep = []; for (const p of apnap(ctx)) for (const ty of ['Artifact', 'Creature', 'Enchantment', 'Planeswalker']) { const opts = ctx.bf(c => c.ctrl === p && !ctx.isLand(c) && (ty === 'Creature' ? ctx.isCreature(c) : ctx.type(c, ty)) && !keep.includes(c.iid)).map(c => c.iid); if (!opts.length) continue; const k = ctx.chooseOne({ prompt: `Tragic Arrogance: choose ${ctx.pname(p)}'s ${ty.toLowerCase()} to keep`, options: opts }); if (k) keep.push(k); } for (const c of ctx.bf(c => !ctx.isLand(c) && !keep.includes(c.iid))) ctx.sacrifice(c); } },
});
card('Archfiend of Depravity', { endStep: { run: ctx => { const p = ctx.st.turn.active; if (p === ctx.me) return; const cs = ctx.creatures(c => c.ctrl === p).map(c => c.iid); if (cs.length <= 2) return; const keep = ctx.chooseCards({ who: p, prompt: 'Archfiend of Depravity: choose up to two creatures to keep (the rest are sacrificed)', options: cs, min: 0, max: 2, always: true }); for (const i of cs.filter(i => !keep.includes(i))) ctx.sacrifice(i); } } });
card('Reanimate', { spell: { targets: [T.gy({ where: gyCreature(), prompt: 'Put which creature card onto the battlefield under your control?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const mv = ctx.mv(t); reanimate(ctx, t); ctx.loseLife(ctx.me, mv); } } });
card('Rise of the Dark Realms', { spell: { run: ctx => { for (const p of ctx.st.players.map((_, i) => i)) for (const i of ctx.graveyard(p)) if (ctx.type(ctx.c(i), 'Creature')) reanimate(ctx, ctx.c(i)); } } });
card('Sepulchral Primordial', { etb: { targets: ctx => ctx.opps.map(o => T.gy({ min: 0, max: 1, where: (c2, c) => c.owner === o && c2.type(c, 'Creature'), prompt: `Up to one creature card from ${ctx.pname(o)}'s graveyard` })), run: ctx => { const groups = ctx.it.tg || []; groups.forEach((_, gi) => reanimate(ctx, ctx.t1(gi))); } } });
card('Combustible Gearhulk', { etb: { targets: [T.player({ ctrl: 'opp', prompt: 'Which opponent decides?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const o = t.player; if (ctx.may(`Combustible Gearhulk: let ${ctx.pname(ctx.me)} draw three cards? (If not, they mill three and you take damage equal to those cards' total mana value)`, o)) { ctx.draw(ctx.me, 3); return; } const lib = ctx.st.z[ctx.me].library; const top = lib.slice(-3); const total = top.reduce((a, i) => a + ctx.mv(ctx.c(i)), 0); ctx.mill(ctx.me, 3); ctx.damage(o, total); } } });
card('Flayer of the Hatebound', { fromGyEnters: { targets: [T.any({ prompt: 'That creature deals damage equal to its power to which target?' })], run: ctx => { const src = ctx.c(ctx.data.subject); const t = ctx.t1(0); if (!src || !t || src.zone !== 'battlefield') return; ctx.damage(t.kind === 'player' ? t.player : t, ctx.power(src), src.iid); } } });
card('Ruin Grinder', { dies: { run: ctx => { for (const p of apnap(ctx)) if (ctx.may('Ruin Grinder: discard your hand and draw seven cards?', p)) { ctx.discard(p, ctx.hand(p)); ctx.draw(p, 7); } } } });
card('Bedevil', { spell: { targets: [T.perm({ types: ['Artifact', 'Creature', 'Planeswalker'], prompt: 'Destroy which artifact, creature, or planeswalker?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Legions to Ashes', { spell: { targets: [T.perm({ ctrl: 'opp', nonland: true, prompt: 'Exile which nonland permanent an opponent controls (and their tokens with the same name)?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const n = ctx.def(t).name, o = t.ctrl; const same = ctx.bf(c => c.token && c.ctrl === o && ctx.def(c).name === n && c.iid !== t.iid); ctx.exile(t); for (const c of same) ctx.exile(c, { quiet: true }); if (same.length) ctx.log(`…and ${same.length} token${same.length > 1 ? 's' : ''} named ${n}`); } } });
card('Priest of Fell Rites', { act: [{ match: /Return target creature card/, targets: [T.gy({ owner: 'you', where: gyCreature(), prompt: 'Return which creature card to the battlefield?' })], run: ctx => reanimate(ctx, ctx.t1(0)) }] });
card('Ruinous Ultimatum', { spell: { run: ctx => { for (const c of ctx.bf(c => c.ctrl !== ctx.me && !ctx.isLand(c))) ctx.destroy(c); } } });
card('Key to the City', {
  act: [{ match: /Discard a card/, cost: { spec: ctx => ({ type: 'cards', prompt: 'Discard a card (the cost)', options: ctx.hand(), min: 1, max: 1, private: true }), pay: (ctx, v) => { const d = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'hand'); if (!d.length) return false; ctx.discardCost(d[0]); return true; } }, targets: [T.creature({ min: 0, max: 1, prompt: "Up to one creature can't be blocked this turn" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.grant(t, ['unblockable']); } }],
  untapped: { run: ctx => { if (ctx.mayPay('Key to the City: pay {2} to draw a card?', '{2}')) ctx.draw(ctx.me, 1); } },
});
card('Solemn Simulacrum', { etb: { run: ctx => { if (ctx.may('Search your library for a basic land and put it onto the battlefield tapped?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }); } }, dies: { run: ctx => ctx.draw(ctx.me, 1) } });
card('High Market', { act: [{ match: /Sacrifice a creature/, cost: { spec: ctx => ({ type: 'cards', prompt: 'Sacrifice which creature?', options: ctx.creatures(c => ctx.mine(c)).map(c => c.iid), min: 1, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } }, run: ctx => ctx.gainLife(ctx.me, 1) }] });
card('Phoenix Down', {
  act: [{ match: /Choose one/, modes: { list: ['Return target creature card with mana value 4 or less from your graveyard to the battlefield tapped', 'Exile target Skeleton, Spirit, or Zombie'] }, targets: ctx => [ctx.mode[0] === 0 ? T.gy({ owner: 'you', where: gyCreature((c2, c) => c2.mv(c) <= 4), prompt: 'Return which creature card?' }) : T.creature({ where: (c2, c) => /Skeleton|Spirit|Zombie/.test(c2.def(c).type || ''), prompt: 'Exile which Skeleton, Spirit, or Zombie?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; if (ctx.mode[0] === 0) reanimate(ctx, t, { tapped: true }); else ctx.exile(t); } }],
});
card('Laughing Mad', { spell: { cost: { spec: ctx => ({ type: 'cards', prompt: 'Discard a card (the cost)', options: ctx.hand(), min: 1, max: 1, private: true }), pay: (ctx, v) => { const d = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'hand'); if (!d.length) return false; ctx.discardCost(d[0]); return true; } }, run: ctx => ctx.draw(ctx.me, 2) } });
card('Angel of the Ruins', { etb: { targets: [T.perm({ types: ['Artifact', 'Enchantment'], min: 0, max: 2, prompt: 'Exile up to two artifacts and/or enchantments' })], run: ctx => { for (const c of ctx.t(0)) ctx.exile(c); } } });
card('Palace Jailer', {
  etb: [
    { match: /become the monarch/, run: ctx => ctx.becomeMonarch(ctx.me) },
    { match: /exile target creature/, targets: [T.creature({ ctrl: 'opp', prompt: 'Exile which creature an opponent controls (until an opponent becomes the monarch)?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.exile(t); const c = ctx.c(t.iid); if (c && c.zone === 'exile') ctx.st.cards[t.iid].exiledUntilMonarch = ctx.me; } },
  ],
});
card('Morbid Opportunist', { anyCreatureDies: { run: ctx => ctx.draw(ctx.me, 1) } });
card("Night's Whisper", { spell: { run: ctx => { ctx.draw(ctx.me, 2); ctx.loseLife(ctx.me, 2); } } });
card('Pitiless Plunderer', { yourCreatureDies: { run: ctx => ctx.treasure(ctx.me, 1) } });
card('Stitch Together', { spell: { targets: [T.gy({ owner: 'you', where: gyCreature(), prompt: 'Return which creature card?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; if (ctx.graveyard().length >= 7) reanimate(ctx, t); else ctx.toHand(t); } } });
const supplier = { run: ctx => ctx.mill(ctx.me, 3) };
card("Stitcher's Supplier", { etb: supplier, dies: supplier });
card('Big Score', { spell: { cost: { spec: ctx => ({ type: 'cards', prompt: 'Discard a card (the cost)', options: ctx.hand(), min: 1, max: 1, private: true }), pay: (ctx, v) => { const d = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'hand'); if (!d.length) return false; ctx.discardCost(d[0]); return true; } }, run: ctx => { ctx.draw(ctx.me, 2); ctx.treasure(ctx.me, 2); } } });
card('Crackling Doom', { spell: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 2); for (const o of apnap(ctx).filter(p => p !== ctx.me)) { const cs = ctx.creatures(c => c.ctrl === o); if (!cs.length) continue; const max = Math.max(...cs.map(c => ctx.power(c))); const top = cs.filter(c => ctx.power(c) === max).map(c => c.iid); const pick = ctx.chooseOne({ who: o, prompt: 'Crackling Doom: sacrifice one of your creatures with the greatest power', options: top }); if (pick) ctx.sacrifice(pick); } } } });
card('Mortify', { spell: { targets: [T.perm({ types: ['Creature', 'Enchantment'], prompt: 'Destroy which creature or enchantment?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Meteor Golem', { etb: { targets: [T.perm({ ctrl: 'opp', nonland: true, prompt: 'Destroy which nonland permanent an opponent controls?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card("Commander's Sphere", { act: [{ match: /Sacrifice this artifact: Draw a card/, run: ctx => ctx.draw(ctx.me, 1) }] });
card('Mind Stone', { act: [{ match: /Sacrifice this artifact: Draw a card/, run: ctx => ctx.draw(ctx.me, 1) }] });
card("Wayfarer's Bauble", { act: [{ match: /Sacrifice this artifact: Search/, run: ctx => ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }) }] });

// ================================================================ Limit Break
SCRIPTS.__generic.melee = { run: ctx => { const c = ctx.c(ctx.data.subject); const n = ctx.data.n || 0; if (c && c.zone === 'battlefield' && n) ctx.pump(c, n, n); } };
const isEquip = (ctx, c) => /Equipment/.test(ctx.def(c).type || '');
const equippedBy = (ctx, c) => ctx.bf(e => e.attachedTo === c.iid && isEquip(ctx, e));
const historic = (ctx, c) => ctx.type(c, 'Artifact') || /Legendary|Saga/.test(ctx.def(c).type || '');
const topOf = (ctx, p = ctx.me) => { const lib = ctx.st.z[p].library; return lib.length ? lib[lib.length - 1] : null; };
function destroyAll(ctx, cs) { const safe = cs.filter(c => ctx.kw(c).has('indestructible')); for (const c of cs) if (!safe.includes(c)) ctx.destroy(c); if (safe.length) ctx.log(`${safe.map(c => ctx.name(c.iid)).join(', ')} ${safe.length > 1 ? 'are' : 'is'} indestructible`); }
card('Cloud, Ex-SOLDIER', {
  etb: { targets: [T.perm({ ctrl: 'you', min: 0, max: 1, where: (ctx, c) => isEquip(ctx, c), prompt: 'Attach up to one Equipment you control to Cloud' })], run: ctx => { const e = ctx.t1(0); if (e && ctx.card?.zone === 'battlefield') ctx.attach(e, ctx.card); } },
  attack: { run: ctx => { const n = ctx.creatures(c => ctx.mine(c) && c.attacking != null && equippedBy(ctx, c).length > 0).length; if (n) ctx.draw(ctx.me, n); else ctx.log('No equipped attacking creatures, so no cards'); const cl = ctx.card; if (cl?.zone === 'battlefield' && ctx.power(cl) >= 7) ctx.treasure(ctx.me, 2); } },
});
card('Tifa, Martial Artist', { yourCombatDamage: {
  trigIf: ctx => (ctx.data.hits || []).some(h => { const c = ctx.c(h.subject); return c && c.zone === 'battlefield' && ctx.power(c) >= 7; }),
  run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && c.tapped)) ctx.untap(c); ctx.log('Tifa untaps all creatures you control'); if ((ctx.st.combatN || 1) === 1 && ctx.st.turn.active === ctx.me) { ctx.st.extraCombats = (ctx.st.extraCombats || 0) + 1; ctx.log('There is an additional combat phase after this one'); } },
} });
card('Cid, Freeflier Pilot', { act: [{ match: /Return target Equipment or Vehicle card/, targets: [T.gy({ owner: 'you', where: (ctx, c) => /Equipment|Vehicle/.test(ctx.def(c).type || ''), prompt: 'Return which Equipment or Vehicle card to your hand?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toHand(t); } }] });
card("Cloud's Limit Break", { spell: {
  modes: { prompt: 'Tiered: choose one (the site taps the extra mana)', can: (ctx, v) => v === 0 || ctx.canPay(v === 1 ? '{1}' : '{3}{W}'), pay: (ctx, v) => v[0] === 0 || ctx.payCost(v[0] === 1 ? '{1}' : '{3}{W}'), list: ['Cross-Slash (+{0}): destroy target tapped creature', 'Blade Beam (+{1}): destroy any number of target tapped creatures with different controllers', 'Omnislash (+{3}{W}): destroy all tapped creatures'] },
  targets: ctx => ctx.mode[0] === 0 ? [T.creature({ where: (c2, c) => c.tapped, prompt: 'Destroy which tapped creature?' })] : ctx.mode[0] === 1 ? ctx.players.map(p => T.creature({ min: 0, max: 1, where: (c2, c) => c.tapped && c.ctrl === p, prompt: `Up to one tapped creature ${ctx.pname(p)} controls` })) : [],
  run: ctx => { if (ctx.mode[0] === 2) { destroyAll(ctx, ctx.creatures(c => c.tapped)); return; } (ctx.it.tg || []).forEach((_, i) => { for (const c of ctx.t(i)) ctx.destroy(c); }); },
} });
card('Elena, Turk Recruit', {
  etb: { targets: [T.gy({ owner: 'you', where: (ctx, c) => historic(ctx, c) && !/Assassin/.test(ctx.def(c).type || ''), prompt: 'Return which non-Assassin historic card to your hand?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toHand(t); } },
  castHistoric: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
});
card('Heidegger, Shinra Executive', {
  beginCombat: { targets: [T.creature({ ctrl: 'you', prompt: 'Which creature you control gets +X/+0 (X = Soldiers you control)?' })], run: ctx => { const t = ctx.t1(0); const x = ctx.bf(c => ctx.mine(c) && /Soldier/.test(ctx.def(c).type || '')).length; if (t && x) ctx.pump(t, x, 0); } },
  endStep: { run: ctx => { const mine = ctx.creatures(c => ctx.mine(c)).length; const n = ctx.opps.filter(o => ctx.creatures(c => c.ctrl === o).length > mine).length; if (n) ctx.token('Soldier', n); else ctx.log('No opponent controls more creatures than you'); } },
});
card('Helitrooper', { attack: { targets: [T.creature({ other: true, where: (c2, c) => c.attacking != null, prompt: 'Which other attacking creature gains flying?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.grant(t, ['flying']); } } });
const hasCommander = ctx => ctx.bf(c => ctx.mine(c) && c.isCmd).length > 0;
card('SOLDIER Military Program', { beginCombat: {
  modes: ctx => ({ prompt: hasCommander(ctx) ? 'Choose one — or both, since you control a commander' : 'Choose one', list: ['Create a 1/1 white Soldier creature token', 'Put a +1/+1 counter on each of up to two Soldiers you control'], min: 1, max: hasCommander(ctx) ? 2 : 1 }),
  run: ctx => { if (ctx.mode.includes(0)) ctx.token('Soldier', 1); if (ctx.mode.includes(1)) { const so = ctx.creatures(c => ctx.mine(c) && /Soldier/.test(ctx.def(c).type || '')).map(c => c.iid); const pick = ctx.chooseCards({ prompt: 'Put a +1/+1 counter on each of up to two Soldiers you control', options: so, min: 0, max: 2, always: true }); for (const i of pick) ctx.addCounters(ctx.c(i), '+1/+1', 1); } },
} });
card('Ultimate Magic: Holy', { spell: { run: ctx => { for (const c of ctx.bf(c => ctx.mine(c))) ctx.eot(c, { kw: ['indestructible'] }); ctx.log('Permanents you control gain indestructible until end of turn'); if (ctx.it.from === 'exile') ctx.preventDamageTo(ctx.me); } } });
card('Avalanche of Sector 7', { oppArtifactAbility: { run: ctx => { const p = ctx.data.player; if (p != null) ctx.damage(p, 1); } } });
card('Cait Sith, Fortune Teller', {
  beginCombat: { run: ctx => { ctx.scry(1); const top = topOf(ctx); if (!top) return; const mv = ctx.mv(ctx.c(top)); ctx.exile(top); ctx.log(`${ctx.pname(ctx.me)} may play ${ctx.name(top)} this turn (from exile)`); ctx.reflexive('caitPump', { mv }, `Target creature you control gets +${mv}/+0 until end of turn.`); } },
  caitPump: { targets: [T.creature({ ctrl: 'you', prompt: 'Which creature you control gets +X/+0?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.pump(t, ctx.data.mv || 0, 0); } },
});
card('Summon: Kujata', {
  saga1: { targets: [T.creature({ min: 0, max: 2, prompt: 'Lightning: 3 damage to each of up to two target creatures' })], run: ctx => { for (const c of ctx.t(0)) ctx.damage(c, 3); } },
  saga2: { targets: [T.creature({ min: 0, max: 3, prompt: "Ice: up to three target creatures can't block this turn" })], run: ctx => { const ts = ctx.t(0); for (const c of ts) ctx.eot(c, { kw: ["can't block"] }); if (ts.length) ctx.log(`${ts.map(c => ctx.name(c.iid)).join(', ')} can't block this turn`); } },
  saga3: { run: ctx => { const h = ctx.hand(); let mv = null; if (h.length) { const d = ctx.chooseOne({ prompt: 'Fire: discard a card, then draw two', options: h, private: true }); if (d) { mv = ctx.mv(ctx.c(d)); ctx.discard(ctx.me, [d]); } } ctx.draw(ctx.me, 2); if (mv != null) ctx.reflexive('kujataFire', { mv }, `Kujata deals ${mv} damage to each opponent.`); } },
  kujataFire: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, ctx.data.mv || 0); } },
});
card('Ultimate Magic: Meteor', { spell: { run: ctx => { for (const c of ctx.creatures()) ctx.damage(c, 7); if (ctx.it.from !== 'exile') return; const pick = []; for (const o of ctx.opps) { const opts = ctx.bf(c => c.ctrl === o && (ctx.type(c, 'Artifact') || ctx.isLand(c))).map(c => c.iid); const k = opts.length ? ctx.chooseOne({ prompt: `Meteor: choose an artifact or land ${ctx.pname(o)} controls to destroy`, options: opts }) : null; if (k) pick.push(k); } for (const i of pick) ctx.destroy(i); } } });
card('Vincent, Vengeful Atoner', {
  yourCombatDamage: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
  combatDamagePlayer: { run: ctx => { const v = ctx.card; const pw = v && v.zone === 'battlefield' ? ctx.power(v) : ctx.lki.pt ? ctx.lki.pt[0] : 0; if (pw < 7) { ctx.log("Vincent's power is less than 7, so Chaos does nothing"); return; } const p = ctx.data.player, n = ctx.data.n || 0; for (const o of ctx.opps.filter(o => o !== p)) ctx.damage(o, n); } },
});
card('Yuffie, Materia Hunter', { etb: { targets: [T.perm({ types: ['Artifact'], where: (ctx, c) => !ctx.isCreature(c), prompt: 'Gain control of which noncreature artifact (for as long as you control Yuffie)?' })], run: ctx => { const t = ctx.t1(0), y = ctx.card; if (!y || y.zone !== 'battlefield') return; if (t && y.ctrl === ctx.me) ctx.gainControl(t, ctx.me, { whileSrc: y.iid }); const eqs = ctx.bf(c => ctx.mine(c) && isEquip(ctx, c) && c.attachedTo !== y.iid).map(c => c.iid); if (!eqs.length) return; const e = ctx.chooseCards({ prompt: 'You may attach an Equipment you control to Yuffie', options: eqs, min: 0, max: 1, always: true }); if (e.length) ctx.attach(e[0], y); } } });
card('Bugenhagen, Wise Elder', { upkeep: { cond: ctx => ctx.creatures(c => ctx.mine(c) && ctx.power(c) >= 7).length > 0, run: ctx => ctx.draw(ctx.me, 1) } });
card("Lifestream's Blessing", { spell: { onCast: ctx => { ctx.it.castX = Math.max(0, ...ctx.creatures(c => ctx.mine(c)).map(c => ctx.power(c))); }, run: ctx => { const x = ctx.it.castX ?? 0; ctx.draw(ctx.me, x); if (ctx.it.from === 'exile') ctx.gainLife(ctx.me, 2 * x); } } });
card('Professor Hojo', { targetedByActivated: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Aerith, Last Ancient', { endStep: { cond: ctx => (ctx.st.lifeGained?.[ctx.me] || 0) > 0, targets: [T.gy({ owner: 'you', where: (ctx, c) => ctx.type(c, 'Creature'), prompt: 'Return which creature card from your graveyard?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; if ((ctx.st.lifeGained?.[ctx.me] || 0) >= 7) ctx.toBattlefield(t); else ctx.toHand(t); } } });
card('Barret, Avalanche Leader', {
  equipmentEnters: { run: ctx => ctx.token('Rebel', 1) },
  beginCombat: { targets: [T.perm({ ctrl: 'you', min: 0, max: 1, where: (ctx, c) => isEquip(ctx, c), prompt: 'Attach up to one Equipment you control…' }), T.creature({ ctrl: 'you', where: (ctx, c) => /Rebel/.test(ctx.def(c).type || ''), prompt: '…to which Rebel you control?' })], run: ctx => { const e = ctx.t1(0), r = ctx.t1(1); if (e && r) ctx.attach(e, r); } },
});
card('Red XIII, Proud Warrior', { etb: { targets: [T.gy({ owner: 'you', where: (ctx, c) => /Aura|Equipment/.test(ctx.def(c).type || ''), prompt: 'Return which Aura or Equipment card to your hand?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toHand(t); } } });
card('Sephiroth, Fallen Hero', { attack: { targets: [T.creature({ min: 0, max: 1, prompt: 'You may put a cell counter on target creature' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, 'cell', 1); const mods = ctx.creatures(c => ctx.mine(c) && ctx.isModified(c)); for (const c of mods) { const x = ctx.st.cards[c.iid]; x.eotBase = [...(x.eotBase || []), [7, 5]]; } if (mods.length) ctx.log(`${mods.map(c => ctx.name(c.iid)).join(', ')} ${mods.length > 1 ? 'have' : 'has'} base power and toughness 7/5 until end of turn`); } } });
card('Conformer Shuriken', { equippedAttack: { targets: ctx => [T.creature({ where: (c2, c) => c.ctrl === ctx.data.defender, prompt: 'Tap which creature the defending player controls?' })], run: ctx => { const t = ctx.t1(0), m = ctx.c(ctx.data.subject); if (!t) return; ctx.tap(t); if (m && m.zone === 'battlefield') { const d = ctx.power(t) - ctx.power(m); if (d > 0) ctx.addCounters(m, '+1/+1', d); } } } });
card('Austere Command', { spell: { modes: { prompt: 'Choose two', list: ['Destroy all artifacts', 'Destroy all enchantments', 'Destroy all creatures with mana value 3 or less', 'Destroy all creatures with mana value 4 or greater'], min: 2, max: 2 }, run: ctx => { const m = ctx.mode; destroyAll(ctx, ctx.bf(c => (m.includes(0) && ctx.type(c, 'Artifact')) || (m.includes(1) && ctx.type(c, 'Enchantment')) || (ctx.isCreature(c) && ((m.includes(2) && ctx.mv(c) <= 3) || (m.includes(3) && ctx.mv(c) >= 4))))); } } });
card('Clever Concealment', { spell: { targets: [T.perm({ ctrl: 'you', nonland: true, min: 0, max: 99, prompt: 'Phase out any number of nonland permanents you control' })], run: ctx => { for (const c of ctx.t(0)) ctx.phaseOut(c); } } });
card('Puresteel Paladin', { equipmentEnters: { run: ctx => { if (ctx.may('Puresteel Paladin: draw a card?')) ctx.draw(ctx.me, 1); } } });
card('Unfinished Business', { spell: { targets: [T.gy({ owner: 'you', where: (ctx, c) => ctx.type(c, 'Creature'), prompt: 'Return which creature card to the battlefield?' }), T.gy({ owner: 'you', min: 0, max: 2, where: (ctx, c) => /Aura|Equipment/.test(ctx.def(c).type || ''), prompt: 'Up to two Aura and/or Equipment cards to return attached to it' })], run: ctx => { const cr = ctx.t1(0); if (!cr) return; ctx.toBattlefield(cr); const c = ctx.c(cr.iid); if (!c || c.zone !== 'battlefield') return; for (const e of ctx.t(1)) { ctx.toBattlefield(e); const x = ctx.c(e.iid); if (x && x.zone === 'battlefield') ctx.attach(x, c); } } } });
card('Vanquish the Horde', { spell: { run: ctx => destroyAll(ctx, ctx.creatures()) } });
card('Chaos Warp', { spell: { targets: [T.perm({ prompt: 'Which permanent does its owner shuffle into their library?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const o = t.owner; ctx.toLibrary(t, 'top'); ctx.shuffle(o); const top = topOf(ctx, o); if (!top) return; ctx.reveal([top], o); if (isPermCard(ctx, ctx.c(top))) ctx.toBattlefield(top, { ctrl: o }); } } });
card('Hellkite Tyrant', {
  combatDamagePlayer: { run: ctx => { const p = ctx.data.player; const arts = ctx.bf(c => c.ctrl === p && ctx.type(c, 'Artifact')); for (const a of arts) ctx.gainControl(a, ctx.me); if (!arts.length) ctx.log(`${ctx.pname(p)} controls no artifacts`); } },
  upkeep: { cond: ctx => ctx.bf(c => ctx.mine(c) && ctx.type(c, 'Artifact')).length >= 20, run: ctx => ctx.winGame(ctx.me, 'Hellkite Tyrant (twenty or more artifacts)') },
});
card('Professional Face-Breaker', {
  yourCombatDamage: { run: ctx => ctx.treasure(ctx.me, 1) },
  act: [{ match: /Sacrifice a Treasure/,
    cost: { spec: ctx => { const tr = ctx.bf(c => ctx.mine(c) && /Treasure/.test(ctx.def(c).type || '')).map(c => c.iid); return { type: 'cards', prompt: tr.length ? 'Sacrifice which Treasure?' : 'You control no Treasure (choose none to stop)', options: tr, min: tr.length ? 1 : 0, max: tr.length ? 1 : 0 }; }, pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!i) { ctx.it.costFailed = true; return true; } if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } },
    run: ctx => { if (ctx.it.costFailed) { ctx.log('No Treasure was sacrificed, so nothing happens'); return; } const top = topOf(ctx); if (!top) return; ctx.exile(top); ctx.log(`${ctx.pname(ctx.me)} may play ${ctx.name(top)} this turn (from exile)`); } }],
});
card('Decimate', { spell: { targets: [T.perm({ types: ['Artifact'], prompt: 'Destroy which artifact?' }), T.creature({ prompt: 'Destroy which creature?' }), T.perm({ types: ['Enchantment'], prompt: 'Destroy which enchantment?' }), T.perm({ where: (ctx, c) => ctx.isLand(c), prompt: 'Destroy which land?' })], run: ctx => { const seen = new Set(); for (const i of [0, 1, 2, 3]) { const c = ctx.t1(i); if (c && !seen.has(c.iid)) { seen.add(c.iid); ctx.destroy(c); } } } } });
const armory = { targets: [T.perm({ min: 0, max: 99, where: (ctx, c) => isEquip(ctx, c), prompt: 'Attach any number of target Equipment to Armory Automaton' })], run: ctx => { const a = ctx.card; if (a?.zone !== 'battlefield') return; for (const e of ctx.t(0)) ctx.attach(e, a); } };
card('Armory Automaton', { etb: armory, attack: armory });
card('Sword of the Animist', { equippedAttack: { run: ctx => { if (ctx.may('Sword of the Animist: search your library for a basic land and put it onto the battlefield tapped?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }); } } });
card('Zack Fair', { act: [{ match: /Sacrifice Zack Fair/, targets: [T.creature({ ctrl: 'you', prompt: "Which creature you control gains indestructible (and gets Zack's counters and Equipment)?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.grant(t, ['indestructible']); for (const [k, v] of Object.entries(ctx.lki.counters || {})) if (v > 0) ctx.addCounters(t, k, v); for (const e of ctx.lki.attached || []) { const x = ctx.c(e); if (x && x.zone === 'battlefield' && isEquip(ctx, x)) ctx.attach(x, t); } } }] });
card('Barret Wallace', { attack: { run: ctx => { const n = ctx.creatures(c => ctx.mine(c) && equippedBy(ctx, c).length > 0).length; const d = ctx.data.defender; if (n && d != null) ctx.damage(d, n); else ctx.log('No equipped creatures, so no damage'); } } });
card('Dispatch', { spell: { targets: [T.creature({ prompt: 'Tap which creature? (With three or more artifacts, exile it)' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.tap(t); if (ctx.bf(c => ctx.mine(c) && ctx.type(c, 'Artifact')).length >= 3) ctx.exile(t); } } });
card('Secret Rendezvous', { spell: { targets: [T.player({ ctrl: 'opp', prompt: 'Which opponent draws three cards with you?' })], run: ctx => { ctx.draw(ctx.me, 3); const t = ctx.t1(0); if (t) ctx.draw(t.player, 3); } } });
card('Furious Rise', { endStep: { cond: ctx => ctx.creatures(c => ctx.mine(c) && ctx.power(c) >= 4).length > 0, run: ctx => { const top = topOf(ctx); if (!top) return; for (const x of Object.values(ctx.st.cards)) if (x.furiousRise === ctx.src) x.furiousRise = null; ctx.exile(top); ctx.st.cards[top].furiousRise = ctx.src; ctx.log(`${ctx.pname(ctx.me)} may play ${ctx.name(top)} until Furious Rise exiles another card`); } } });
card('Vandalblast', { spell: { targets: ctx => ctx.it.alt === 'overload' ? [] : [T.perm({ types: ['Artifact'], ctrl: 'opp', prompt: "Destroy which artifact you don't control?" })], run: ctx => { if (ctx.it.alt === 'overload') { destroyAll(ctx, ctx.bf(c => !ctx.mine(c) && ctx.type(c, 'Artifact'))); return; } const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Cultivate', { spell: { run: ctx => { const got = ctx.search({ filter: c => basicLand(ctx, c), max: 2, to: 'hand', reveal: true, shuffle: false, what: 'up to two basic lands' }); if (got.length) { const b = got.length === 1 ? got[0] : ctx.chooseOne({ prompt: 'Put which land onto the battlefield tapped? (The other goes to your hand.)', options: got }); if (b) ctx.toBattlefield(b, { tapped: true }); } ctx.shuffle(ctx.me); } } });
card('Harmonize', { spell: { run: ctx => ctx.draw(ctx.me, 3) } });
card("Nature's Lore", { spell: { run: ctx => ctx.search({ filter: c => /Forest/.test(ctx.def(c).type || ''), to: 'battlefield', what: 'a Forest card' }) } });
card('Rampant Growth', { spell: { run: ctx => ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }) } });
card("Explorer's Scope", { equippedAttack: { run: ctx => { const top = topOf(ctx); if (!top) return; ctx.log(`${ctx.pname(ctx.me)} looks at the top card of their library`); if (!ctx.isLand(ctx.c(top))) return; if (ctx.may(`Explorer's Scope: put ${ctx.name(top)} onto the battlefield tapped?`)) ctx.toBattlefield(top, { tapped: true }); } } });
card("Hero's Blade", { legendaryEnters: { run: ctx => { const c = ctx.c(ctx.data.subject), b = ctx.card; if (c?.zone === 'battlefield' && b?.zone === 'battlefield' && ctx.may(`Attach Hero's Blade to ${ctx.name(c.iid)}?`)) ctx.attach(b, c); } } });
card('Mask of Memory', { equippedCombatDamage: { run: ctx => { if (!ctx.may('Mask of Memory: draw two cards, then discard a card?')) return; ctx.draw(ctx.me, 2); const h = ctx.hand(); if (h.length) ctx.discard(ctx.me, [ctx.chooseOne({ prompt: 'Discard a card', options: h, private: true })].filter(Boolean)); } } });
card('Skullclamp', { equippedDies: { run: ctx => ctx.draw(ctx.me, 2) } });

// ================================================================ cleanup: graveyard abilities, lands, ward, Birds
SCRIPTS.__generic.ward = { run: ctx => { const sp = ctx.st.stack.find(s => s.id === ctx.data.itemId); if (!sp) { ctx.log('The spell or ability is already gone'); return; } const n = ctx.data.n || 2; if (ctx.mayPay(`Ward: pay {${n}}, or ${ctx.name(sp.iid) || sp.src} is countered?`, `{${n}}`, sp.ctrl)) return; ctx.counterSpell(sp); } };
SCRIPTS["Interceptor, Shadow's Hound"].youAttack = { trigIf: () => false, run: () => {} };
SCRIPTS["Interceptor, Shadow's Hound"].youAttackLegend = { trigIf: () => false, run: () => {} };
SCRIPTS['Hermes, Overseer of Elpis'].attackBirds = { run: ctx => ctx.scry(2) };
{ const F = SCRIPTS['The Falcon, Airship Restored']; F.act = [{ match: /Return this card from your graveyard/, run: ctx => { const c = ctx.card; if (c && c.zone === 'graveyard') ctx.toBattlefield(c, { tapped: true }); } }]; F.act0 = F.act[0]; }
{ const S = SCRIPTS['Sephiroth, Fallen Hero']; S.act = [{ match: /Sacrifice a modified creature/,
  cost: { spec: ctx => { const o = ctx.creatures(c => ctx.mine(c) && ctx.isModified(c)).map(c => c.iid); return { type: 'cards', prompt: 'Sacrifice a modified creature (the cost)', options: o, min: 1, max: 1 }; }, pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } },
  run: ctx => { const c = ctx.card; if (c && c.zone === 'graveyard') ctx.toBattlefield(c, { tapped: true }); } }]; S.act0 = S.act[0]; }
card('The Warring Triad', { act: [{ match: /Mill a card: Target player adds/, cost: { auto: ctx => ctx.millCost(1) }, targets: [T.player({ prompt: 'Which player adds one mana of any color?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const col = ctx.pick('Which color of mana?', ['W', 'U', 'B', 'R', 'G'].map(k => ({ v: k, label: '{' + k + '}' }))); const pool = ctx.st.players[t.player].pool; pool[col] = (pool[col] || 0) + 1; ctx.log(`${ctx.pname(t.player)} adds {${col}}`); } }] });
card("Rogue's Passage", { act: [{ match: /Target creature can't be blocked/, targets: [T.creature({ prompt: "Which creature can't be blocked this turn?" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.grant(t, ['unblockable']); } }] });
card("Bonders' Enclave", { act: [{ match: /Draw a card/, run: ctx => ctx.draw(ctx.me, 1) }] });
card("Slayers' Stronghold", { act: [{ match: /Target creature gets \+2\/\+0/, targets: [T.creature({ prompt: 'Which creature gets +2/+0, vigilance and haste?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.pump(t, 2, 0, ['vigilance', 'haste']); } }] });
card('Scavenger Grounds', { act: [{ match: /Sacrifice a Desert: Exile all graveyards/,
  cost: { spec: ctx => { const o = ctx.bf(c => ctx.mine(c) && /Desert/.test(ctx.def(c).type || '')).map(c => c.iid); return { type: 'cards', prompt: 'Sacrifice a Desert (the cost)', options: o, min: 1, max: 1 }; }, pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } },
  run: ctx => { let n = 0; for (const p of ctx.st.players.map((_, i) => i)) for (const i of ctx.graveyard(p)) { ctx.exile(i, { quiet: true }); n++; } ctx.log(`Scavenger Grounds exiles all graveyards (${n} cards)`); } }] });

SCRIPTS.__generic.sacEot = { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'battlefield' && c.zc === ctx.data.zc) ctx.sacrifice(c); } };
SCRIPTS.__generic.evolve = evolve; // evolve granted or printed on cards without their own script (Tyranid Prime)
SCRIPTS.__generic.exileEot = { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'battlefield' && c.zc === ctx.data.zc) ctx.exile(c); } };
SCRIPTS.__generic.handSize = { run: ctx => { const h = ctx.hand(ctx.me); const n = h.length - 7; if (n <= 0) return; const d = ctx.chooseCards({ prompt: `Discard down to seven: choose ${n} card${n > 1 ? 's' : ''} to discard`, options: h, min: n, max: n, private: true, always: true }); ctx.discard(ctx.me, d); } };
SCRIPTS.__generic.squad = { run: ctx => { const n = ctx.data.n || 0; if (n > 0) ctx.copyToken(ctx.data.name, n, ctx.me); } };

// ================================================================ Warhammer 40,000 — Tyranid Swarm
SCRIPTS.__generic.ravenousDraw = { run: ctx => ctx.draw(ctx.me, 1) };
const hasAnyCtr = c => Object.values((c && c.counters) || {}).some(v => v > 0);
const xOf = ctx => ctx.card?.xPaid ?? ctx.it.x ?? 0;
const creatureTypesInPlay = ctx => { const set = new Set(); for (const i of [...ctx.st.bf, ...ctx.hand(), ...ctx.library().slice(-20)]) { const c = ctx.c(i); const t = c && ctx.def(c).type || ''; if (/Creature/.test(t) && t.includes('—')) t.split('—')[1].trim().split(/\s+/).forEach(x => set.add(x)); } return [...set]; };
const chooseType = { run: ctx => { const c = ctx.card; if (!c) return; const opts = creatureTypesInPlay(ctx); const pref = ['Tyranid', 'Necron', 'Astartes', 'Human', 'Demon'].filter(x => opts.includes(x)); const list = [...new Set([...pref, ...opts])].slice(0, 12); const v = ctx.pick(`${ctx.name(c.iid)}: choose a creature type`, list.map(x => ({ v: x, label: x }))); ctx.st.cards[c.iid].chosenType = v; ctx.log(`${ctx.name(c.iid)}: chosen type ${v}`); } };
const tyranidToken = (ctx, n) => ctx.token('Tyranid', n, { hint: t => t.power === '1' });
card('The Swarmlord', { yourCreatureDies: { trigIf: ctx => Object.values(ctx.data.counters || {}).some(v => v > 0), run: ctx => ctx.draw(ctx.me, 1) } });
card('Hull Breach', { spell: { modes: { list: ['Destroy target artifact', 'Destroy target enchantment', 'Destroy target artifact and target enchantment'] }, targets: ctx => ctx.mode[0] === 0 ? [T.perm({ types: ['Artifact'], prompt: 'Destroy which artifact?' })] : ctx.mode[0] === 1 ? [T.perm({ types: ['Enchantment'], prompt: 'Destroy which enchantment?' })] : [T.perm({ types: ['Artifact'], prompt: 'Destroy which artifact?' }), T.perm({ types: ['Enchantment'], prompt: 'Destroy which enchantment?' })], run: ctx => { for (const i of [0, 1]) { const t = ctx.t1(i); if (t) ctx.destroy(t); } } } });
card('Explore', { spell: { run: ctx => { ctx.st.players[ctx.me].landDrops = (ctx.st.players[ctx.me].landDrops || 0) - 1; ctx.log(`${ctx.pname(ctx.me)} may play an additional land this turn`); ctx.draw(ctx.me, 1); } } });
card('Starstorm', { spell: { run: ctx => { const x = ctx.x; for (const c of ctx.creatures()) ctx.damage(c, x); } } });
card('Aetherize', { spell: { run: ctx => { for (const c of ctx.creatures(c => c.attacking != null)) ctx.bounce(c); } } });
card('Harrow', { spell: {
  cost: { spec: ctx => { const o = ctx.bf(c => ctx.mine(c) && ctx.isLand(c)).map(c => c.iid); return { type: 'cards', prompt: 'Sacrifice a land (the cost)', options: o, min: 1, max: 1 }; }, pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } },
  run: ctx => ctx.search({ filter: c => basicLand(ctx, c), max: 2, to: 'battlefield', what: 'up to two basic lands' }) } });
card('Icon of Ancestry', { etb: chooseType, act: [{ match: /Look at the top three/, run: ctx => { const c = ctx.card; const ty = c?.chosenType; const lib = ctx.st.z[ctx.me].library; const top = lib.slice(-3).reverse(); if (!top.length) return; const ok = top.filter(i => ctx.type(ctx.c(i), 'Creature') && (!ty || new RegExp('\\b' + ty + '\\b').test(ctx.def(ctx.c(i)).type || ''))); const pick = ok.length ? ctx.chooseCards({ prompt: `Reveal a ${ty || 'creature'} card and put it into your hand?`, options: ok, min: 0, max: 1, private: true, zone: 'library', always: true }) : []; if (pick.length) { ctx.reveal(pick); ctx.toHand(pick[0]); } for (const i of top.filter(i => !pick.includes(i))) ctx.toLibrary(i, 'bottom'); } }] });
card("Herald's Horn", { etb: chooseType, upkeep: { run: ctx => { const ty = ctx.card?.chosenType; const top = topOf(ctx); if (!top) return; const c = ctx.c(top); ctx.log(`${ctx.pname(ctx.me)} looks at the top card of their library`); if (!ty || !ctx.type(c, 'Creature') || !new RegExp('\\b' + ty + '\\b').test(ctx.def(c).type || '')) return; if (ctx.may(`Herald's Horn: reveal ${ctx.name(top)} and put it into your hand?`)) { ctx.reveal([top]); ctx.toHand(top); } } } });
card("Death's Presence", { yourCreatureDies: { targets: [T.creature({ ctrl: 'you', prompt: 'Put +1/+1 counters (equal to its power) on which creature you control?' })], run: ctx => { const t = ctx.t1(0); const x = Math.max(0, ctx.data.power ?? 0); if (t && x) ctx.addCounters(t, '+1/+1', x); } } });
card('New Horizons', { enters: { targets: [T.perm({ types: ['Land'], prompt: 'Enchant which land?' })], aura: true }, etb: { targets: [T.creature({ ctrl: 'you', prompt: 'Put a +1/+1 counter on which creature you control?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 1); } } });
const scry1 = { run: ctx => ctx.scry(1) };
share(['Temple of Abandon', 'Temple of Epiphany', 'Temple of Mystery', 'Temple of Malice', 'Temple of Silence', 'Temple of Deceit', 'Temple of Enlightenment', 'Temple of Plenty', 'Temple of Triumph', 'Temple of Malady'], { etb: scry1 });
const gain1 = { run: ctx => ctx.gainLife(ctx.me, 1) };
share(['Rugged Highlands', 'Thornwood Falls', 'Dismal Backwater', 'Scoured Barrens', 'Swiftwater Cliffs', 'Jungle Hollow', 'Bloodfell Caves', 'Blossoming Sands', 'Wind-Scarred Crag', 'Tranquil Cove'], { etb: gain1 });
card('Cave of Temptation', { act: [{ match: /Put two \+1\/\+1 counters/, targets: [T.creature({ prompt: 'Put two +1/+1 counters on which creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 2); } }] });
card('Magus Lucea Kane', { beginCombat: { targets: [T.creature({ prompt: 'Spiritual Leader: put a +1/+1 counter on which creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 1); } }, copy: { run: ctx => { if (ctx.data.spell) ctx.copySpell(ctx.data.spell); } } });
card('Genestealer Patriarch', {
  attack: { targets: ctx => [T.creature({ where: (c2, c) => c.ctrl === ctx.data.defender, prompt: 'Put an infection counter on which creature the defending player controls?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, 'infection', 1); } },
  infectedDies: { run: ctx => { const n = ctx.data.name; if (!n || ctx.data.token) { ctx.log('A token copy of a token is made by hand'); return; } const ty = ctx.data.type || ''; ctx.copyToken(n, 1, ctx.me, /Tyranid/.test(ty) ? undefined : { type: ty + ' Tyranid' }); } },
});
card('Exocrine', { etb: { run: ctx => { const x = xOf(ctx); if (!x) return; for (const p of ctx.players) ctx.damage(p, x); for (const c of ctx.creatures(c => c.iid !== ctx.src)) ctx.damage(c, x); } } });
card('The Red Terror', { redSourceDamage: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } } });
card('Screamer-Killer', { castBigCreature: { targets: [T.any({ prompt: 'Screamer-Killer deals 5 damage to which target?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.damage(t.kind === 'player' ? t.player : t, 5); } } });
card('Bone Sabres', { equippedAttack: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'battlefield') ctx.addCounters(c, '+1/+1', 4); } } });
card('Broodlord', { etb: { run: ctx => { const x = xOf(ctx); const opts = ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src).map(c => c.iid); if (!x || !opts.length) return; const v = ctx.ask(ctx.me, { type: 'distribute', prompt: `Brood Telepathy: distribute ${x} +1/+1 counters among your other creatures`, options: opts, total: x, okLabel: 'Put', noneLabel: 'None' }); let left = x; for (const [iid, k0] of Object.entries(v || {})) { const k = Math.min(left, Math.max(0, +k0 || 0)); if (k && opts.includes(iid)) { ctx.addCounters(iid, '+1/+1', k); left -= k; } } } } });
card('Haruspex', {
  anyCreatureDies: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } },
  act: [{ match: /Remove X \+1\/\+1 counters/, run: ctx => { const c = ctx.card; const have = c?.counters?.['+1/+1'] || 0; if (!have) return; const x = ctx.number('Devouring Monster: remove how many +1/+1 counters (that much mana)?', 1, have); const col = ctx.pick('Add mana of which color?', ['W', 'U', 'B', 'R', 'G'].map(k => ({ v: k, label: '{' + k + '}' }))); ctx.removeCounters(c, '+1/+1', x); const pool = ctx.st.players[ctx.me].pool; pool[col] = (pool[col] || 0) + x; ctx.log(`${ctx.pname(ctx.me)} adds {${col}}×${x}`); } }],
});
card('Hormagaunt Horde', { landfall: { trigIf: () => false, run: () => { } }, gyLandfall: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'graveyard') return; if (ctx.mayPay('Hormagaunt Horde: pay {2}{G} to return it from your graveyard to your hand?', '{2}{G}')) ctx.toHand(c); } } });
card('Lictor', { etb: { cond: ctx => ctx.opps.some(o => ctx.st.creatureEntered?.[o] === ctx.st.turn.n), run: ctx => ctx.token('Tyranid Warrior', 1) } });
card('Old One Eye', { etb: { run: ctx => tyranidToken5(ctx) }, gyMain1: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'graveyard') return; const h = ctx.hand(); if (h.length < 2) return; const d = ctx.chooseCards({ prompt: 'Fast Healing: discard two cards to return Old One Eye to your hand? (choose none to skip)', options: h, min: 0, max: 2, private: true, always: true }); if (d.length !== 2) return; ctx.discard(ctx.me, d); ctx.toHand(c); } } });
function tyranidToken5(ctx) { return ctx.token('Tyranid', 1, { hint: t => t.power === '5' }); }
card('Sporocyst', { etb: { run: ctx => { const x = xOf(ctx); if (x > 0) ctx.search({ filter: c => basicLand(ctx, c), max: x, to: 'battlefield', tapped: true, what: `up to ${x} basic land${x > 1 ? 's' : ''}` }); } } });
card('Termagant Swarm', { dies: { run: ctx => { const p = ctx.lki.pt ? ctx.lki.pt[0] : 0; if (p > 0) tyranidToken(ctx, p); } } });
card('Tervigon', { combatDamagePlayer: { run: ctx => { const n = ctx.data.n || 0; if (n > 0) tyranidToken(ctx, n); } } });
card('Tyrant Guard', { act: [{ match: /Sacrifice this creature/, run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && hasAnyCtr(c))) ctx.grant(c, ['hexproof', 'indestructible']); } }] });
card('Atalan Jackal', { combatDamagePlayer: { run: ctx => { if (ctx.may('Skilled Outrider: search your library for a basic land and put it onto the battlefield tapped?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }); } } });
card('The First Tyrannic War', {
  saga1: { run: ctx => { const opts = ctx.hand().filter(i => ctx.type(ctx.c(i), 'Creature')); if (!opts.length) return; const pick = ctx.chooseCards({ prompt: 'You may put a creature card from your hand onto the battlefield', options: opts, min: 0, max: 1, private: true, always: true }); if (!pick.length) return; const c = ctx.c(pick[0]); const hasX = /\{X\}/.test(ctx.def(c).cost || ''); const lands = ctx.bf(x => ctx.mine(x) && ctx.isLand(x)).length; ctx.toBattlefield(c, { counters: hasX && lands ? { '+1/+1': lands } : undefined }); } },
  saga2: { targets: [T.creature({ ctrl: 'you', prompt: 'Double the counters on which creature you control?' })], run: ctx => doubleCounters(ctx) },
  saga3: { targets: [T.creature({ ctrl: 'you', prompt: 'Double the counters on which creature you control?' })], run: ctx => doubleCounters(ctx) },
});
function doubleCounters(ctx) { const t = ctx.t1(0); if (!t) return; const add = {}; for (const [k, v] of Object.entries(t.counters || {})) if (v > 0) add[k] = v; if (Object.keys(add).length) ctx.counters(t, add); }
card('Gargoyle Flock', { endStep: { cond: ctx => ctx.st.creatureEntered?.[ctx.me] === ctx.st.turn.n, run: ctx => ctx.token('Tyranid Gargoyle', 1) } });
card('Ghyrson Starn, Kelermorph', { oneDamage: { run: ctx => { const p = ctx.data.player; if (p != null) { ctx.damage(p, 2); return; } const c = ctx.c(ctx.data.iid); if (c && c.zone === 'battlefield') ctx.damage(c, 2); } } });
card('Malanthrope', { etb: { targets: [T.player({ prompt: "Exile which player's graveyard?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; const gy = ctx.graveyard(t.player); const n = gy.filter(i => ctx.type(ctx.c(i), 'Creature')).length; for (const i of gy) ctx.exile(i, { quiet: true }); ctx.log(`Malanthrope exiles ${ctx.pname(t.player)}'s graveyard (${gy.length} cards)`); if (n && ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', n); } } });
card('Mawloc', { etb: { targets: [T.creature({ ctrl: 'opp', min: 0, max: 1, prompt: 'Mawloc fights up to one creature an opponent controls' })], run: ctx => { const t = ctx.t1(0), m = ctx.card; if (!t || m?.zone !== 'battlefield') return; ctx.st.cards[t.iid].exileIfDies = ctx.st.turn.n; ctx.fight(m, t); } } });
card('Ravener', { etb: { targets: [T.creature({ prompt: 'Which creature attacks this turn if able?' }), T.player({ ctrl: 'opp', prompt: 'It attacks which opponent?' })], run: ctx => { const c = ctx.t1(0), p = ctx.t1(1); if (c && p) { ctx.st.cards[c.iid].mustAttack = { p: p.player, turn: ctx.st.turn.n }; ctx.log(`${ctx.name(c.iid)} attacks ${ctx.pname(p.player)} this turn if able`); } } } });
card('Shadow in the Warp', { oppFirstNoncreature: { run: ctx => { const p = ctx.data.player; if (p != null) ctx.damage(p, 2); } } });
card('Tyranid Harridan', { yourCombatDamage: { trigIf: ctx => { const c = ctx.c(ctx.data.subject); return !!c && (c.iid === ctx.src || /Tyranid/.test(ctx.def(c).type || '')); }, run: ctx => ctx.token('Tyranid Gargoyle', 1) } });
card('Zoanthrope', { etb: { targets: [T.any({ prompt: 'Warp Blast: X damage to which target?' })], run: ctx => { const t = ctx.t1(0); const x = xOf(ctx); if (t && x) ctx.damage(t.kind === 'player' ? t.player : t, x); } } });
card('Acolyte Hybrid', { attack: { targets: [T.perm({ types: ['Artifact'], min: 0, max: 1, prompt: 'Destroy up to one artifact (its controller draws a card)' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const o = t.ctrl; ctx.destroy(t); if (ctx.c(t.iid)?.zone !== 'battlefield') ctx.draw(o, 1); } } });
card('Aberrant', { combatDamagePlayer: { targets: ctx => [T.perm({ types: ['Artifact', 'Enchantment'], where: (c2, c) => c.ctrl === ctx.data.player, prompt: 'Destroy which artifact or enchantment that player controls?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Purestrain Genestealer', { attack: { run: ctx => { const c = ctx.card; if (!c || !(c.counters?.['+1/+1'] > 0)) return; if (!ctx.may('Vanguard Species: remove a +1/+1 counter to search for a basic land (onto the battlefield tapped)?')) return; ctx.removeCounters(c, '+1/+1', 1); ctx.search({ filter: x => basicLand(ctx, x), to: 'battlefield', tapped: true, what: 'a basic land' }); } } });
card('Tyranid Invasion', { spell: { run: ctx => ctx.token('Tyranid Warrior', ctx.opps.length) } });
card('Trygon Prime', { attack: { targets: [T.creature({ other: true, min: 0, max: 1, where: (c2, c) => c.attacking != null, prompt: 'Up to one other attacking creature gets a +1/+1 counter and can’t be blocked' })], run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); const t = ctx.t1(0); if (t) { ctx.addCounters(t, '+1/+1', 1); ctx.grant(t, ['unblockable']); } } } });
card('Goliath Truck', { attack: { targets: [T.creature({ other: true, where: (c2, c) => c.attacking != null, prompt: 'Stowage: two +1/+1 counters on which other attacking creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.addCounters(t, '+1/+1', 2); } } });

// ================================================================ Warhammer 40,000 — Necron Dynasties
const warrior = (ctx, n = 1, opts = {}) => ctx.token('Necron Warrior', n, opts);
const millIds = (ctx, p, n) => { const ids = ctx.library(p).slice(-n).reverse(); ctx.mill(p, n); return ids.filter(i => ctx.c(i)?.zone === 'graveyard'); };
const swamps = ctx => ctx.bf(c => ctx.mine(c) && /\bSwamp\b/.test(ctx.def(c).type || '')).length;
const eachSacrifices = (ctx, players, filter, what) => { for (const p of players) { const opts = ctx.bf(c => c.ctrl === p && filter(c) && ctx.canSacrifice(c)).map(c => c.iid); if (!opts.length) { ctx.log(`${ctx.pname(p)} has no ${what} to sacrifice`, p); continue; } const pick = ctx.chooseOne({ who: p, prompt: `Sacrifice ${/^[aeiou]/.test(what) ? 'an' : 'a'} ${what} of your choice`, options: opts }); if (pick) ctx.sacrifice(pick); } };
const artCreatureCard = (ctx, c) => ctx.type(c, 'Creature') && ctx.isArtifact(c);
card('Szarekh, the Silent King', { attack: { run: ctx => { const got = millIds(ctx, ctx.me, 3).filter(i => { const c = ctx.c(i); return artCreatureCard(ctx, c) || /Vehicle/.test(ctx.def(c).type || ''); }); if (!got.length) return; const pick = ctx.chooseCards({ prompt: 'My Will Be Done: put an artifact creature or Vehicle card milled this way into your hand?', options: got, min: 0, max: 1, always: true }); if (pick.length) ctx.toHand(pick[0]); } } });
card('Beacon of Unrest', { spell: { targets: [T.gy({ where: (c2, c) => ['Artifact', 'Creature'].some(t => c2.type(c, t)), prompt: 'Put which artifact or creature card from a graveyard onto the battlefield under your control?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toBattlefield(t); if (ctx.card) ctx.st.cards[ctx.card.iid].shuffleOnResolve = true; } } });
card('Living Death', { spell: { run: ctx => {
  const ex = {}; for (const p of ctx.players) { ex[p] = ctx.graveyard(p).filter(i => ctx.type(ctx.c(i), 'Creature')); for (const i of ex[p]) ctx.exile(i, { quiet: true }); ctx.log(`${ctx.pname(p)} exiles ${ex[p].length} creature card${ex[p].length === 1 ? '' : 's'} from their graveyard`, p); }
  for (const c of ctx.creatures()) ctx.sacrifice(c);
  for (const p of ctx.players) for (const i of ex[p]) if (ctx.c(i)?.zone === 'exile') ctx.toBattlefield(i, { ctrl: p });
} } });
card('Mutilate', { spell: { run: ctx => { const n = swamps(ctx); if (!n) { ctx.log('You control no Swamps'); return; } for (const c of ctx.creatures()) ctx.pump(c, -n, -n); } } });
card('Defile', { spell: { targets: [T.creature({ prompt: 'Which creature gets -1/-1 for each Swamp you control?' })], run: ctx => { const t = ctx.t1(0); const n = swamps(ctx); if (t && n) ctx.pump(t, -n, -n); } } });
card('Dread Return', { spell: {
  cost: { spec: ctx => ctx.it.flashback ? { type: 'cards', prompt: 'Flashback: sacrifice three creatures (the cost)', options: ctx.creatures(c => ctx.mine(c)).map(c => c.iid), min: 3, max: 3 } : null, pay: (ctx, v) => { if (!ctx.it.flashback) return true; const ids = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'battlefield'); if (ids.length < 3) return false; ids.forEach(i => ctx.sacrificeCost(i)); return true; } },
  targets: [T.gy({ owner: 'you', where: (c2, c) => c2.type(c, 'Creature'), prompt: 'Return which creature card from your graveyard to the battlefield?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toBattlefield(t); } } });
card('Darkness', { spell: { run: ctx => { ctx.st.preventCombat = ctx.st.turn.n; ctx.log('All combat damage that would be dealt this turn is prevented'); } } });
card('Go for the Throat', { spell: { targets: [T.creature({ where: (c2, c) => !c2.isArtifact(c), prompt: 'Destroy which nonartifact creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Their Name Is Death', { spell: { run: ctx => { for (const c of ctx.creatures(c => !ctx.isArtifact(c))) ctx.destroy(c); } } });
card('Their Number Is Legion', { spell: { run: ctx => { const x = ctx.x; if (x > 0) warrior(ctx, x, { tapped: true }); const n = ctx.bf(c => ctx.mine(c) && ctx.isArtifact(c)).length; ctx.gainLife(ctx.me, n); if (ctx.card) ctx.st.cards[ctx.card.iid].exileOnResolve = true; } } });
card('Caged Sun', { etb: { run: ctx => { const c = ctx.card; if (!c) return; const v = ctx.pick('Caged Sun: choose a color', [['B', 'Black'], ['W', 'White'], ['U', 'Blue'], ['R', 'Red'], ['G', 'Green']].map(([v, l]) => ({ v, label: l }))); ctx.st.cards[c.iid].chosenColor = v; ctx.log(`Caged Sun: chosen color ${({ W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' })[v]}`); } } });
const sameNameLands = (ctx, n) => { const cnt = {}; for (const c of ctx.bf(c => ctx.mine(c) && ctx.isLand(c))) { const k = ctx.def(c).name; cnt[k] = (cnt[k] || 0) + 1; } return Object.values(cnt).some(v => v >= n); };
card('Endless Atlas', { act: [{ match: /Draw a card/, run: ctx => { if (!sameNameLands(ctx, 3)) { ctx.log('Endless Atlas: you need three or more lands with the same name'); return; } ctx.draw(ctx.me, 1); } }] });
card('Mystic Forge', { act: [{ match: /Exile the top card/, run: ctx => { const top = ctx.library().slice(-1)[0]; if (top) ctx.exile(top); } }] });
card('Sculpting Steel', { etb: { run: ctx => { const c = ctx.card; if (!c) return; const opts = ctx.bf(x => x.iid !== c.iid && ctx.isArtifact(x) && !x.token).map(x => x.iid); if (!opts.length) return; const pick = ctx.chooseCards({ prompt: 'Sculpting Steel: enter as a copy of which artifact? (choose none to stay as itself)', options: opts, min: 0, max: 1, always: true }); if (!pick.length) return; const name = ctx.def(ctx.c(pick[0])).name; ctx.st.cards[c.iid].copyOf = name; ctx.log(`Sculpting Steel becomes a copy of ${ctx.name(pick[0])}`); } } });
card('Cranial Plating', { act: [{ match: /^\{B\}\{B\}/, targets: [T.creature({ ctrl: 'you', prompt: 'Attach Cranial Plating to which creature you control?' })], run: ctx => { const t = ctx.t1(0); if (t && ctx.card) ctx.attach(ctx.card, t); } }] });
card('Hedron Archive', { act: [{ match: /Draw two cards/, run: ctx => ctx.draw(ctx.me, 2) }] });
card('Unstable Obelisk', { act: [{ match: /Destroy target permanent/, targets: [T.perm({ prompt: 'Destroy which permanent?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } }] });
card('Myriad Landscape', { act: [{ match: /Search your library/, run: ctx => { const got = ctx.search({ filter: c => basicLand(ctx, c), max: 1, to: 'battlefield', tapped: true, what: 'a basic land', shuffle: false }); if (!got.length) { ctx.shuffle(); return; } const ty = (ctx.def(ctx.c(got[0])).type.split('—')[1] || '').trim(); ctx.search({ filter: c => basicLand(ctx, c) && ty && (ctx.def(c).type || '').includes(ty), max: 1, to: 'battlefield', tapped: true, what: `another basic ${ty || 'land'}` }); } }] });
card('Imotekh the Stormlord', {
  leaveGraveyard: { trigIf: ctx => true, run: ctx => warrior(ctx, 2) },
  beginCombat: { targets: [T.creature({ ctrl: 'you', other: true, where: (c2, c) => c2.isArtifact(c), prompt: 'Grand Strategist: which other artifact creature gets +2/+2 and menace?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.pump(t, 2, 2, ['menace']); } },
});
card('Anrakyr the Traveller', { attack: { run: ctx => {
  const life = ctx.st.players[ctx.me].life;
  const opts = [...ctx.hand(), ...ctx.graveyard()].filter(i => { const c = ctx.c(i); return ctx.isArtifact(c) && !ctx.isLand(c) && ctx.mv(c) <= life; });
  if (!opts.length) return;
  const pick = ctx.chooseCards({ prompt: 'Lord of the Pyrrhian Legions: cast an artifact spell from your hand or graveyard, paying life equal to its mana value?', options: opts, min: 0, max: 1, always: true });
  if (!pick.length) return; const c = ctx.c(pick[0]); const mv = ctx.mv(c);
  ctx.loseLife(ctx.me, mv); ctx.log(`${ctx.pname(ctx.me)} pays ${mv} life to cast ${ctx.name(c.iid)}`); ctx.castFree(c.iid);
} } });
card('Biotransference', { castArtifact: { run: ctx => { ctx.loseLife(ctx.me, 1); warrior(ctx, 1); } } });
card('Chronomancer', { act: [{ match: /Atomic Transmutation|Sacrifice another artifact/,
  cost: { spec: ctx => ({ type: 'cards', prompt: 'Sacrifice another artifact (the cost)', options: ctx.bf(c => ctx.mine(c) && c.iid !== ctx.src && ctx.isArtifact(c)).map(c => c.iid), min: 1, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } },
  run: ctx => ctx.draw(ctx.me, 1) }] });
card('Cryptek', { act: [{ match: /Choose another target artifact creature/, targets: [T.creature({ ctrl: 'you', other: true, where: (c2, c) => c2.isArtifact(c), prompt: 'Which other artifact creature returns if it dies this turn?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.cards[t.iid].cryptek = { turn: ctx.st.turn.n, ctrl: ctx.me }; ctx.log(`If ${ctx.name(t.iid)} dies this turn, it returns to the battlefield tapped`); } }],
  delayed: { run: ctx => { const c = ctx.c(ctx.data.subject); if (!c || c.zone !== 'graveyard' || (c.zc || 0) !== ctx.data.zc) return; ctx.toBattlefield(c, { tapped: true, ctrl: ctx.data.ctrl ?? ctx.me }); } } });
card('Illuminor Szeras', { act: [{ match: /Sacrifice another creature/,
  cost: { spec: ctx => ({ type: 'cards', prompt: 'Sacrifice another creature (the cost)', options: ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src).map(c => c.iid), min: 1, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; const c = ctx.c(i); if (!c || c.zone !== 'battlefield') return false; ctx.it.data = { ...(ctx.it.data || {}), mv: ctx.mv(c) }; ctx.sacrificeCost(i); return true; } },
  run: ctx => { const n = ctx.data.mv || 0; if (!n) { ctx.log('Secrets of the Soul: mana value 0, no mana'); return; } const pool = ctx.st.players[ctx.me].pool; pool.B = (pool.B || 0) + n; ctx.log(`${ctx.pname(ctx.me)} adds {B}×${n}`); } }] });
card('Lokhust Heavy Destroyer', { etb: { run: ctx => eachSacrifices(ctx, ctx.players, c => ctx.isCreature(c), 'creature') } });
card('Lychguard', { act: [{ match: /Return all legendary creature cards/, run: ctx => { const ids = ctx.graveyard().filter(i => { const c = ctx.c(i); return ctx.type(c, 'Creature') && /Legendary/.test(ctx.def(c).type || ''); }); if (!ids.length) { ctx.log('No legendary creature cards in your graveyard'); return; } for (const i of ids) ctx.toHand(i); } }] });
card('Necron Deathmark', { etb: { targets: [T.creature({ min: 0, max: 1, prompt: 'Destroy up to one target creature' }), T.player({ prompt: 'Which player mills three cards?' })], run: ctx => { const c = ctx.t1(0), p = ctx.t1(1); if (c) ctx.destroy(c); if (p) ctx.mill(p.player, 3); } } });
card('Necron Overlord', { act: [{ match: /Relentless March|Tap X untapped artifacts/,
  cost: { spec: ctx => ({ type: 'cards', prompt: 'Tap X untapped artifacts you control (X is how many you pick; you also pay {X})', options: ctx.bf(c => ctx.mine(c) && c.iid !== ctx.src && !c.tapped && ctx.isArtifact(c)).map(c => c.iid), min: 1, max: 20 }), pay: (ctx, v) => { const ids = (Array.isArray(v) ? v : []).filter(i => { const c = ctx.c(i); return c && c.zone === 'battlefield' && !c.tapped; }); if (!ids.length) return false; ids.forEach(i => { ctx.st.cards[i].tapped = true; }); if (!ctx.payGeneric(ids.length)) { ids.forEach(i => { ctx.st.cards[i].tapped = false; }); ctx.log(`not enough mana to pay {${ids.length}} besides those artifacts`); return false; } ctx.it.data = { ...(ctx.it.data || {}), x: ids.length }; return true; } },
  targets: [T.player({ ctrl: 'opp', prompt: 'Which opponent loses X life?' })], run: ctx => { const t = ctx.t1(0); const x = ctx.data.x || 0; if (t && x) ctx.loseLife(t.player, x); } }] });
card('Out of the Tombs', { upkeep: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'battlefield') return; ctx.addCounters(c, 'eon', 2); ctx.mill(ctx.me, ctx.c(c.iid).counters.eon || 0); } },
  emptyDraw: { run: ctx => { const opts = ctx.graveyard(ctx.me).filter(i => ctx.type(ctx.c(i), 'Creature')); if (!opts.length) { ctx.log(`${ctx.pname(ctx.me)} has no creature card to return, so they lose (Out of the Tombs)`); ctx.st.players[ctx.me].emptyDraw = true; return; } const pick = opts.length === 1 ? opts[0] : ctx.chooseOne({ prompt: 'Out of the Tombs: return which creature card from your graveyard to the battlefield (instead of drawing)?', options: opts }); if (pick) ctx.toBattlefield(pick); } } });
card('Royal Warden', { etb: { run: ctx => warrior(ctx, 2, { tapped: true }) } });
card('Shard of the Nightbringer', { etb: { cond: ctx => ctx.card?.enteredFrom === 'stack' || ctx.card?.enteredFrom === 'command', targets: [T.player({ ctrl: 'opp', prompt: 'Drain Life: which opponent loses half their life?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const n = Math.ceil(Math.max(0, ctx.st.players[t.player].life) / 2); ctx.loseLife(t.player, n); ctx.gainLife(ctx.me, n); } } });
card('Shard of the Void Dragon', {
  attack: { run: ctx => eachSacrifices(ctx, ctx.opps, c => !ctx.isLand(c), 'nonland permanent') },
  artifactLeaves: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 2); } },
});
card('Technomancer', { etb: { run: ctx => { millIds(ctx, ctx.me, 3); let left = 6; const chosen = []; for (let k = 0; k < 10; k++) { const opts = ctx.graveyard().filter(i => { const c = ctx.c(i); return !chosen.includes(i) && artCreatureCard(ctx, c) && ctx.mv(c) <= left; }); if (!opts.length) break; const pick = ctx.chooseCards({ prompt: `Return artifact creature cards with total mana value 6 or less (${left} left) — choose one, or none to stop`, options: opts, min: 0, max: 1, always: true }); if (!pick.length) break; chosen.push(pick[0]); left -= ctx.mv(ctx.c(pick[0])); } for (const i of chosen) ctx.toBattlefield(i); } } });
card('Tomb Blade', { combatDamagePlayer: { run: ctx => { const p = ctx.data.player; if (p == null) return; const mine = ctx.creatures(c => c.ctrl === p); const n = mine.length; if (!n) return; if (ctx.may(`Tomb Blade: sacrifice a creature? (If you don't, you lose ${n} life)`, p)) { const pick = ctx.chooseOne({ who: p, prompt: 'Sacrifice a creature of your choice', options: mine.map(c => c.iid) }); if (pick) { ctx.sacrifice(pick); return; } } ctx.loseLife(p, n); } } });
card('Triarch Stalker', { beginCombat: { run: ctx => { const c = ctx.card; if (!c) return; const opps = ctx.opps; if (!opps.length) return; const v = opps.length === 1 ? opps[0] : ctx.pick('Targeting Relay: choose an opponent (creatures attacking them have menace)', opps.map(o => ({ v: o, label: ctx.pname(o) }))); ctx.st.cards[c.iid].chosenOpp = +v; ctx.log(`Triarch Stalker chooses ${ctx.pname(+v)}: creatures attacking them have menace`); } } });
card('The War in Heaven', {
  saga1: { run: ctx => { ctx.draw(ctx.me, 3); ctx.loseLife(ctx.me, 3); } },
  saga2: { run: ctx => ctx.mill(ctx.me, 3) },
  saga3: { run: ctx => { let left = 8; const chosen = []; for (let k = 0; k < 3; k++) { const opts = ctx.graveyard().filter(i => { const c = ctx.c(i); return !chosen.includes(i) && ctx.type(c, 'Creature') && ctx.mv(c) <= left; }); if (!opts.length) break; const pick = ctx.chooseCards({ prompt: `Return up to three creature cards, total mana value 8 or less (${left} left) — choose one, or none to stop`, options: opts, min: 0, max: 1, always: true }); if (!pick.length) break; chosen.push(pick[0]); left -= ctx.mv(ctx.c(pick[0])); } for (const i of chosen) { ctx.toBattlefield(i, { counters: { necrodermis: 1 } }); const c = ctx.c(i); if (c && c.zone === 'battlefield') ctx.st.cards[i].necrodermis = true; } } },
});
card('Canoptek Scarab Swarm', { etb: { targets: [T.player({ prompt: "Exile which player's graveyard?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; const gy = ctx.graveyard(t.player); const n = gy.filter(i => { const c = ctx.c(i); return ctx.type(c, 'Artifact') || ctx.type(c, 'Land'); }).length; for (const i of gy) ctx.exile(i, { quiet: true }); ctx.log(`Canoptek Scarab Swarm exiles ${ctx.pname(t.player)}'s graveyard (${gy.length} cards)`); if (n) ctx.token('Insect', n, { hint: v => /Artifact/.test(v.type || '') && /Flying/.test(v.text || '') }); } } });
card('Canoptek Spyder', { artifactEnters: { trigIf: ctx => ctx.data.subject !== ctx.src && !ctx.data.token && (ctx.data.creature || ctx.data.vehicle), run: ctx => ctx.draw(ctx.me, 1) } });
card('Canoptek Tomb Sentinel', { etb: { cond: ctx => ctx.card?.enteredFrom === 'graveyard', targets: [T.perm({ nonland: true, min: 0, max: 1, prompt: 'Exile up to one target nonland permanent' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.exile(t); } } });
card('Canoptek Wraith', { combatDamagePlayer: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'battlefield') return; const lands = ctx.bf(x => ctx.mine(x) && ctx.isLand(x)); if (!lands.length) return; if (!ctx.may('Transdimensional Scout: pay {3} and sacrifice this creature to search for up to two basic lands with the same name as a land you control?')) return; if (!ctx.payGeneric(3)) { ctx.log('Not enough untapped mana to pay {3}'); return; } ctx.sacrifice(c); const names = [...new Set(lands.map(x => ctx.def(x).name))]; const nm = names.length === 1 ? names[0] : ctx.pick('Choose a land you control', names.map(n => ({ v: n, label: n }))); ctx.search({ filter: x => basicLand(ctx, x) && ctx.def(x).name === nm, max: 2, to: 'battlefield', tapped: true, what: `up to two basic ${nm}` }); } } });
card('Convergence of Dominion', { act: [{ match: /Mill three cards/, run: ctx => ctx.mill(ctx.me, 3) }] });
card('Ghost Ark', { crewed: { run: ctx => { ctx.st.ghostArk = { ...(ctx.st.ghostArk || {}), [ctx.me]: ctx.st.turn.n }; ctx.log('Repair Barge: artifact creature cards in your graveyard have unearth {3} this turn'); } } });
card('Necron Monolith', { attack: { run: ctx => { const ids = millIds(ctx, ctx.me, 3); const n = ids.filter(i => ctx.type(ctx.c(i), 'Creature')).length; if (n) warrior(ctx, n); } } });
card('Resurrection Orb', { equippedDies: { run: ctx => { const d = ctx.data; ctx.atNextEnd('returnAtEnd', { subject: d.subject, zc: d.zc }, 'Return that card to the battlefield under its owner\'s control.', `${d.name || 'it'} died`); ctx.log(`${d.name || 'It'} will return at the beginning of the next end step`); } },
  returnAtEnd: { run: ctx => { const c = ctx.c(ctx.data.subject); if (!c || c.zone !== 'graveyard' || (c.zc || 0) !== ctx.data.zc) return; ctx.toBattlefield(c, { ctrl: c.owner }); } } });
card('Tomb Fortress', { act: [{ match: /Mill four cards/, run: ctx => { ctx.mill(ctx.me, 4); const opts = ctx.graveyard().filter(i => ctx.type(ctx.c(i), 'Creature')); if (!opts.length) return; const pick = ctx.chooseOne({ prompt: 'Return a creature card from your graveyard to the battlefield', options: opts }); if (pick) ctx.toBattlefield(pick); } }] });
card('Flayed One', { etb: { run: ctx => ctx.mill(ctx.me, 3) } });
card('Plasmancer', { etb: { run: ctx => ctx.search({ filter: c => basicLand(ctx, c) && /\bSwamp\b/.test(ctx.def(c).type || ''), reveal: true, what: 'a basic Swamp' }) } });
card('Psychomancer', { artifactLeaves: { trigIf: ctx => ctx.data.subject === ctx.src || (!ctx.data.token && ctx.data.ctrl === ctx.me), targets: [T.player({ ctrl: 'opp', prompt: 'Harbinger of Despair: which opponent loses 1 life?' })], run: ctx => { const t = ctx.t1(0); if (t) { ctx.loseLife(t.player, 1); ctx.gainLife(ctx.me, 1); } } } });
card('Skorpekh Destroyer', { artifactEnters: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.grant(ctx.card, ['first strike']); } } });
card('Triarch Praetorian', { etb: { cond: ctx => ctx.card?.enteredFrom === 'graveyard', run: ctx => { ctx.draw(ctx.me, 2); ctx.loseLife(ctx.me, 2); } } });
card('Night Scythe', { etb: { run: ctx => warrior(ctx, 1) } });

// ================================================================ Warhammer 40,000 — The Ruinous Powers
SCRIPTS.__generic.cascade = { run: ctx => {
  const mv = ctx.data.mv || 0;
  const { hit, rest } = ctx.revealUntil(ctx.me, c => c && !ctx.isLand(c) && ctx.mv(c) < mv);
  let cast = false;
  if (hit && ctx.may(`Cascade: cast ${ctx.name(hit)} without paying its mana cost?`, ctx.me, [hit])) { ctx.castFree(hit); cast = true; }
  ctx.bottomRandom([...rest, ...(hit && !cast ? [hit] : [])]);
} };
const demonsYouControl = ctx => ctx.creatures(c => ctx.mine(c) && /\bDemon\b/.test(ctx.def(c).type || '')).length;
const anyTarget = prompt => [T.any({ prompt })];
const dmgT = (ctx, n, src) => { const t = ctx.t1(0); if (t && n > 0) ctx.damage(t.kind === 'player' ? t.player : t, n, src); };
const spawn = (ctx, n = 1) => ctx.token('Spawn', n);
const plaguebearer = (ctx, n = 1) => ctx.token('Plaguebearer of Nurgle', n);
card('Past in Flames', { spell: { run: ctx => { ctx.st.pastInFlames = { ...(ctx.st.pastInFlames || {}), [ctx.me]: ctx.st.turn.n }; ctx.log('Instant and sorcery cards in your graveyard have flashback this turn (cost: their mana cost)'); } } });
card('Decree of Pain', { spell: { run: ctx => { const cs = ctx.creatures(); let n = 0; for (const c of cs) { ctx.destroy(c); if (ctx.c(c.iid)?.zone !== 'battlefield') n++; } ctx.draw(ctx.me, n); } }, cycled: { run: ctx => { for (const c of ctx.creatures()) ctx.pump(c, -2, -2); } } });
card('Blasphemous Act', { spell: { run: ctx => { for (const c of ctx.creatures()) ctx.damage(c, 13); } } });
card('Deny Reality', { spell: { targets: [T.perm({ prompt: "Return which permanent to its owner's hand?" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.bounce(t); } } });
card('Reverberate', { spell: { targets: [T.spell({ where: (c2, s) => c2.spellType(s, 'Instant') || c2.spellType(s, 'Sorcery'), prompt: 'Copy which instant or sorcery spell?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.copySpell(t.id); } } });
card('Bile Blight', { spell: { targets: [T.creature({ prompt: 'Which creature (and all others with its name) gets -3/-3?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const nm = ctx.def(t).name; for (const c of ctx.creatures(c => ctx.def(c).name === nm)) ctx.pump(c, -3, -3); } } });
card('Bituminous Blast', { spell: { targets: [T.creature({ prompt: 'Bituminous Blast deals 4 damage to which creature?' })], run: ctx => dmgT(ctx, 4) } });
card('Brainstorm', { spell: { run: ctx => { ctx.draw(ctx.me, 3); const h = ctx.hand(); if (!h.length) return; const back = ctx.chooseCards({ prompt: 'Brainstorm: put two cards from your hand on top of your library (the second one you pick ends up on top)', options: h, min: Math.min(2, h.length), max: 2, private: true, always: true }); for (const i of back) E2.toTop(ctx, i); ctx.log(`${ctx.pname(ctx.me)} puts ${back.length} card${back.length > 1 ? 's' : ''} back on top`); } } });
const E2 = { toTop: (ctx, i) => { const st = ctx.st; const c = st.cards[i]; const h = st.z[c.owner].hand; const k = h.indexOf(i); if (k >= 0) h.splice(k, 1); c.zone = 'library'; st.z[c.owner].library.push(i); } };
card('Dark Ritual', { spell: { run: ctx => { const pool = ctx.st.players[ctx.me].pool; pool.B = (pool.B || 0) + 3; ctx.log(`${ctx.pname(ctx.me)} adds {B}{B}{B}`); } } });
card('Assault Suit', { upkeep: { run: ctx => { const suit = ctx.card; const eq = suit && suit.attachedTo && ctx.c(suit.attachedTo); const p = ctx.data.player; if (!eq || eq.zone !== 'battlefield' || p == null) return; if (!ctx.may(`Assault Suit: let ${ctx.pname(p)} control ${ctx.name(eq.iid)} until end of turn (and untap it)?`)) return; ctx.gainControl(eq, p); ctx.st.cards[eq.iid].ctrlUntilEot = { back: ctx.me, turn: ctx.st.turn.n }; ctx.untap(eq); ctx.log(`${ctx.name(eq.iid)} can't attack ${ctx.pname(ctx.me)} — it returns at end of turn`); } } });
card('Warstorm Surge', { creatureEnters: { targets: ctx => anyTarget(`${ctx.name(ctx.data.subject)} deals damage equal to its power to any target`), run: ctx => { const c = ctx.c(ctx.data.subject); if (!c || c.zone !== 'battlefield') return; dmgT(ctx, ctx.power(c), c.iid); } } });
card("Be'lakor, the Dark Master", {
  etb: { run: ctx => { const x = demonsYouControl(ctx); ctx.draw(ctx.me, x); ctx.loseLife(ctx.me, x); } },
  creatureEnters: { trigIf: ctx => { const c = ctx.c(ctx.data.subject); return !!c && c.iid !== ctx.src && /\bDemon\b/.test(ctx.def(c).type || ''); }, targets: ctx => anyTarget(`${ctx.name(ctx.data.subject)} deals damage equal to its power to any target`), run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'battlefield') dmgT(ctx, ctx.power(c), c.iid); } },
});
card('Lord of Change', { etb: { run: ctx => ctx.draw(ctx.me, 3) } });
card('Blight Grenade', { spell: { targets: [T.creature({ prompt: 'Destroy which creature?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); for (const c of ctx.creatures()) ctx.pump(c, -3, -3); } } });
card('Great Unclean One', { endStep: { run: ctx => { for (const o of ctx.opps) ctx.loseLife(o, 2); const mine = ctx.st.players[ctx.me].life; const n = ctx.opps.filter(o => ctx.st.players[o].life < mine).length; if (n) plaguebearer(ctx, n); } } });
card('Mandate of Abaddon', { spell: { targets: [T.creature({ ctrl: 'you', prompt: 'Choose a creature you control (creatures with less power are destroyed)' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const pw = ctx.power(t); for (const c of ctx.creatures(c => ctx.power(c) < pw)) ctx.destroy(c); } } });
card('Mortarion, Daemon Primarch', { endStep: { run: ctx => { const lost = ctx.st.lifeLost?.[ctx.me] || 0; if (!lost) return; const x = ctx.number(`Primarch of the Death Guard: pay {X} to create X 2/2 Astartes Warriors with menace (X up to ${lost}; 0 to skip)`, 0, lost); if (!x) return; if (!ctx.payGeneric(x)) { ctx.log(`Not enough untapped mana to pay {${x}}`); return; } ctx.token('Astartes Warrior', x, { hint: v => /Menace/.test(v.text || '') }); } } });
card("Nurgle's Conscription", { spell: { targets: [T.gy({ where: (c2, c) => c.owner !== c2.me && c2.type(c, 'Creature'), prompt: "Put which creature card from an opponent's graveyard onto the battlefield under your control?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; const o = t.owner; ctx.toBattlefield(t, { tapped: true }); const gy = ctx.graveyard(o); for (const i of gy) ctx.exile(i, { quiet: true }); ctx.log(`${ctx.pname(o)}'s graveyard is exiled (${gy.length} cards)`); } } });
card('Poxwalkers', { castAny: { trigIf: () => false, run: () => { } }, gyCastNotFromHand: { run: ctx => { const c = ctx.card; if (c && c.zone === 'graveyard') ctx.toBattlefield(c, { tapped: true }); } } });
card('Sloppity Bilepiper', { act: [{ match: /Sacrifice a creature/,
  cost: { spec: ctx => ({ type: 'cards', prompt: 'Sacrifice a creature (the cost)', options: ctx.creatures(c => ctx.mine(c)).map(c => c.iid), min: 1, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } },
  run: ctx => { ctx.st.cascadeNext = { ...(ctx.st.cascadeNext || {}), [ctx.me]: { turn: ctx.st.turn.n, kind: 'creature' } }; ctx.log('The next creature spell you cast this turn has cascade'); } }] });
card('Tallyman of Nurgle', { endStep: { cond: ctx => !!ctx.st.deaths && ctx.st.deaths.n === ctx.st.turn.n && ctx.st.deaths.k > 0, run: ctx => { const n = ctx.st.deaths.k >= 7 ? 7 : 1; ctx.draw(ctx.me, n); ctx.loseLife(ctx.me, n); } } });
card('Venomcrawler', { anyCreatureDies: { run: ctx => { if (ctx.card?.zone === 'battlefield') ctx.addCounters(ctx.card, '+1/+1', 1); } } });
card('Aspiring Champion', { combatDamagePlayer: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'battlefield') return; ctx.sacrifice(c); const { hit, rest } = ctx.revealUntil(ctx.me, x => ctx.type(x, 'Creature')); if (hit) ctx.toBattlefield(hit); for (const i of rest) ctx.st.cards[i] && (ctx.c(i).zone === 'exile') && E3.libShuffleIn(ctx, i); ctx.shuffle(); const h = hit && ctx.c(hit); if (h && h.zone === 'battlefield' && /\bDemon\b/.test(ctx.def(h).type || '')) { const pw = ctx.power(h); for (const o of ctx.opps) ctx.damage(o, pw, h.iid); } } } });
const E3 = { libShuffleIn: (ctx, i) => { const st = ctx.st; const c = st.cards[i]; const ex = st.z[c.owner].exile; const k = ex.indexOf(i); if (k >= 0) ex.splice(k, 1); c.zone = 'library'; st.z[c.owner].library.push(i); } };
card('Bloodthirster', { combatDamagePlayer: { run: ctx => { const c = ctx.card; if (c && c.zone === 'battlefield') ctx.untap(c); ctx.st.extraCombats = (ctx.st.extraCombats || 0) + 1; ctx.log(`Bloodthirster untaps — there's an additional combat phase after this one (it can't attack ${ctx.pname(ctx.data.player)} again this turn)`); } } });
card('Dark Apostle', { act: [{ match: /Gift of Chaos|next noncreature spell/, run: ctx => { ctx.st.cascadeNext = { ...(ctx.st.cascadeNext || {}), [ctx.me]: { turn: ctx.st.turn.n, kind: 'noncreature' } }; ctx.log('The next noncreature spell you cast this turn has cascade'); } }] });
card('Keeper of Secrets', { castNotFromHand: { targets: [T.player({ ctrl: 'opp', prompt: "Symphony of Pain: deal damage equal to that spell's mana value to which opponent?" })], run: ctx => { const t = ctx.t1(0); const n = ctx.data.mv || 0; if (t && n) ctx.damage(t.player, n); } } });
card('Khârn the Betrayer', { betray: { run: ctx => { const c = ctx.card; if (!c || c.zone !== 'battlefield') return; const opps = E4.alive(ctx).filter(o => o !== c.ctrl); if (!opps.length) return; const prev = c.ctrl; const v = opps.length === 1 ? opps[0] : ctx.pick('The Betrayer: which opponent gains control of Khârn?', opps.map(o => ({ v: o, label: ctx.pname(o) })), prev); ctx.gainControl(c, +v); ctx.log('Sigil of Corruption: ' + ctx.pname(prev) + ' draws two cards', prev); ctx.draw(prev, 2); } } });
const E4 = { alive: ctx => ctx.players };
card('Knight Rampager', {
  beginCombat: { run: ctx => { const o = ctx.opps; if (!o.length) return; const p = o[ctx.random(o.length)]; ctx.st.cards[ctx.src] && (ctx.st.cards[ctx.src].mustAttack = { p, turn: ctx.st.turn.n }); ctx.log(`Frenzied Rampage: Knight Rampager attacks ${ctx.pname(p)} this combat if able`); } },
  dies: { run: ctx => { const o = ctx.opps; if (!o.length) return; const p = o[ctx.random(o.length)]; ctx.log(`Knight Rampager picks ${ctx.pname(p)} at random`); ctx.damage(p, 4); } },
});
card('Let the Galaxy Burn', { spell: { run: ctx => { const n = ctx.x + 2; for (const c of ctx.creatures(c => c.enteredTurn !== ctx.st.turn.n)) ctx.damage(c, n); } } });
card('Blood for the Blood God!', { spell: { run: ctx => { const h = ctx.hand(); ctx.discard(ctx.me, h); ctx.draw(ctx.me, 8); for (const o of ctx.opps) ctx.damage(o, 8); if (ctx.card) ctx.st.cards[ctx.card.iid].exileOnResolve = true; } } });
const defilerRun = ctx => { const picks = []; for (const o of ctx.opps) { const opts = ctx.bf(c => c.ctrl === o && !ctx.isLand(c)).map(c => c.iid); if (!opts.length) continue; const p = ctx.chooseOne({ prompt: `Battle Cannon: choose a nonland permanent ${ctx.pname(o)} controls`, options: opts }); if (p) picks.push(p); } if (!picks.length) return; const k = picks[ctx.random(picks.length)]; ctx.log(`Battle Cannon picks ${ctx.name(k)} at random`); ctx.destroy(k); };
card('Chaos Defiler', { etb: { run: defilerRun }, dies: { run: defilerRun } });
card('Chaos Mutation', { spell: { targets: ctx => ctx.players.map(p => T.creature({ min: 0, max: 1, where: (c2, c) => c.ctrl === p, prompt: `Exile up to one creature ${ctx.pname(p)} controls (each target must have a different controller)` })), run: ctx => { for (let gi = 0; gi < 4; gi++) { const t = ctx.t1(gi); if (!t) continue; const q = t.ctrl; ctx.exile(t); const { hit, rest } = ctx.revealUntil(q, x => ctx.type(x, 'Creature')); if (hit) ctx.toBattlefield(hit, { ctrl: q }); ctx.bottomRandom(rest); } } } });
card("Drach'Nyen", { etb: { targets: [T.creature({ min: 0, max: 1, prompt: 'Exile up to one target creature' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const pw = parseInt(ctx.def(t).power, 10) || 0; ctx.exile(t); /* the exiled card's printed power */ if (ctx.card) { ctx.st.cards[ctx.card.iid].drachPower = Math.max(0, pw); ctx.log(`Daemon Sword: equipped creature gets +${Math.max(0, pw)}/+0`); } } } });
card('Exalted Flamer of Tzeentch', { upkeep: { run: ctx => { const opts = ctx.graveyard().filter(i => ctx.type(ctx.c(i), 'Instant') || ctx.type(ctx.c(i), 'Sorcery')); if (!opts.length) return; ctx.toHand(opts[ctx.random(opts.length)]); } }, castInstantSorcery: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 1); } } });
card('Helbrute', { spell: { cost: { spec: ctx => ctx.it.from === 'graveyard' ? { type: 'cards', prompt: 'Sarcophagus: exile another creature card from your graveyard (the extra cost)', options: ctx.graveyard().filter(i => i !== ctx.src && ctx.type(ctx.c(i), 'Creature')), min: 1, max: 1 } : null, pay: (ctx, v) => { if (ctx.it.from !== 'graveyard') return true; const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'graveyard') return false; ctx.exileCost(i); return true; } } } });
card('The Horus Heresy', {
  saga1: { targets: ctx => ctx.opps.map(o => T.creature({ min: 0, max: 1, where: (c2, c) => c.ctrl === o && !/Legendary/.test(c2.def(c).type || ''), prompt: `Gain control of up to one nonlegendary creature ${ctx.pname(o)} controls` })), run: ctx => { const saga = ctx.card; ctx.opps.forEach((o, i) => { const t = ctx.t1(i); if (t) ctx.gainControl(t, ctx.me, { whileSrc: saga && saga.zone === 'battlefield' ? saga.iid : undefined }); }); } },
  saga2: { run: ctx => { const n = ctx.creatures(c => ctx.mine(c) && c.owner !== ctx.me).length; ctx.draw(ctx.me, n); } },
  saga3: { run: ctx => { const N = ctx.st.players.length; const order = [ctx.me, ...ctx.opps.slice().sort((x, y) => (x - ctx.me + N) % N - (y - ctx.me + N) % N)]; const chosen = []; for (const p of order) { const opts = ctx.creatures().map(c => c.iid); if (!opts.length) break; const c = ctx.chooseOne({ who: p, prompt: 'The Horus Heresy: choose a creature to destroy', options: opts }); if (c) { chosen.push(c); ctx.log(`${ctx.pname(p)} chooses ${ctx.name(c)}`, p); } } for (const c of chosen) ctx.destroy(c); } },
});
card('Kill! Maim! Burn!', { spell: { modes: { list: ['Destroy target artifact', 'Destroy target creature', '3 damage to target player'], min: 1, max: 3 }, targets: ctx => ctx.mode.map(m => m === 0 ? T.perm({ types: ['Artifact'], prompt: 'Destroy which artifact?' }) : m === 1 ? T.creature({ prompt: 'Destroy which creature?' }) : T.player({ prompt: 'Deal 3 damage to which player?' })), run: ctx => { ctx.mode.forEach((m, i) => { const t = ctx.t1(i); if (!t) return; if (m === 2) ctx.damage(t.player, 3); else ctx.destroy(t); }); } } });
card('Lucius the Eternal', { dies: { targets: [T.creature({ ctrl: 'opp', prompt: 'Armour of Shrieking Souls: choose a creature an opponent controls (Lucius returns when it leaves)' })], run: ctx => { const lu = ctx.c(ctx.src); if (!lu || lu.zone !== 'graveyard') return; ctx.exile(lu); const t = ctx.t1(0); if (t) { ctx.st.cards[t.iid].luciusReturn = lu.iid; ctx.log(`When ${ctx.name(t.iid)} leaves the battlefield, Lucius returns`); } } },
  return: { run: ctx => { const lu = ctx.c(ctx.data.lucius); if (lu && lu.zone === 'exile') ctx.toBattlefield(lu, { ctrl: lu.owner }); } } });
card('Magnus the Red', { combatDamagePlayer: { run: ctx => spawn(ctx, 1) } });
card('Mutalith Vortex Beast', { etb: { run: ctx => { for (const o of ctx.opps) { const win = ctx.random(2) === 1; ctx.log(`Coin flip for ${ctx.pname(o)}: ${win ? 'won' : 'lost'}`); if (win) ctx.draw(ctx.me, 1); else ctx.damage(o, 3); } } } });
card('Pink Horror', { castInstantSorcery: { targets: anyTarget('Coruscating Flames: 2 damage to which target?'), run: ctx => dmgT(ctx, 2) }, dies: { run: ctx => ctx.token('Blue Horror', 2) } });
card('Blue Horror', { castInstantSorcery: { targets: anyTarget('Blue Horror: 1 damage to which target?'), run: ctx => dmgT(ctx, 1) } });
card('The Ruinous Powers', {
  upkeep: { run: ctx => { const o = ctx.opps; if (!o.length) return; const p = o[ctx.random(o.length)]; const top = ctx.library(p).slice(-1)[0]; if (!top) return; ctx.exile(top); ctx.st.cards[top].ruinous = { turn: ctx.st.turn.n, by: ctx.me }; ctx.log(`${ctx.pname(ctx.me)} may play ${ctx.name(top)} this turn (open ${ctx.pname(p)}'s exile; spend mana as any color — pay by hand if needed)`); } },
  castThisWay: { run: ctx => { const o = ctx.data.owner; if (o != null && ctx.data.mv) ctx.loseLife(o, ctx.data.mv); } },
});
card('Tzaangor Shaman', { combatDamagePlayer: { run: ctx => { ctx.st.copyNextIS = { ...(ctx.st.copyNextIS || {}), [ctx.me]: ctx.st.turn.n }; ctx.log('The next instant or sorcery you cast this turn gets copied'); } }, copySpell: { run: ctx => { if (ctx.data.spell) ctx.copySpell(ctx.data.spell); } } });
card("Nurgle's Rot", { enters: { targets: [T.creature({ ctrl: 'opp', prompt: 'Enchant which creature an opponent controls?' })], aura: true }, equippedDies: { run: ctx => { const r = ctx.c(ctx.src); if (r && (r.zone === 'graveyard' || r.zone === 'battlefield')) ctx.toHand(r); plaguebearer(ctx, 1); } } });
card('Chaos Terminator Lord', { beginCombat: { targets: [T.creature({ ctrl: 'you', other: true, prompt: 'Lord of Chaos: which other creature you control gains double strike?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.grant(t, ['double strike']); } } });
card('Noise Marine', { etb: { targets: anyTarget('Sonic Blaster: damage equal to spells you cast this turn to which target?'), run: ctx => dmgT(ctx, ctx.st.spells?.[ctx.me]?.all || 0) } });
card('The Lost and the Damned', { castNotFromHand: { run: ctx => spawn(ctx, 1) }, landNotFromHand: { run: ctx => spawn(ctx, 1) } });
card('Seeker of Slaanesh', {});

// ================================================================ Warhammer 40,000 — Forces of the Imperium
const soldier = (ctx, n = 1, opts = {}) => n > 0 ? ctx.token('Soldier', n, { hint: v => v.power === '1', ...opts }) : [];
const astartes = (ctx, n = 1, opts = {}) => ctx.token('Astartes Warrior', n, { hint: v => /Vigilance/.test(v.text || ''), ...opts });
const counterThing = (ctx, t) => { if (!t) return null; if (t.kind === 'spell' && t.id) { const it = ctx.st.stack.find(s => s.id === t.id); if (!it) return null; ctx.counterSpell(t); return it.ctrl; } return null; };
card('Inquisitor Greyfax', { act: [{ match: /Tap target creature an opponent controls/, targets: [T.creature({ ctrl: 'opp', prompt: 'Hunt for Heresy: tap which creature an opponent controls?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.tap(t); ctx.investigate(); } }] });
card('Deploy to the Front', { spell: { run: ctx => { const n = ctx.creatures().length; soldier(ctx, n); } } });
card('Fell the Mighty', { spell: { targets: [T.creature({ prompt: 'Destroy all creatures with power greater than which creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const pw = ctx.power(t); for (const c of ctx.creatures(c => ctx.power(c) > pw)) ctx.destroy(c); } } });
card('Hour of Reckoning', { spell: { run: ctx => { for (const c of ctx.creatures(c => !c.token)) ctx.destroy(c); } } });
card('Launch the Fleet', { spell: { targets: ctx => [T.creature({ min: 0, max: ctx.it.copy ? Math.max(1, (ctx.it.tgWas || [[]])[0].length) : ctx.it.tg ? 10 : [9, 8, 7, 6, 5, 4, 3, 2, 1].find(n => ctx.canPayGeneric(n)) + 1 || 1, prompt: 'Which creatures gain "whenever this attacks, create an attacking Soldier"? (Strive: {1} more for each target after the first)' })], onTargets: (ctx, tg) => { const n = tg[0].length - 1; if (n <= 0) return true; if (ctx.payCost(`{${n}}`)) return true; ctx.log(`not enough mana for ${n + 1} targets ({1} more for each after the first)`); return false; }, run: ctx => { for (const c of ctx.t(0)) { ctx.eot(c, { launchFleet: true }); ctx.log(`${ctx.name(c.iid)} makes an attacking Soldier whenever it attacks this turn`); } } }, attackToken: { run: ctx => soldier(ctx, 1, { tapped: true, attacking: ctx.data.defender }) } });
card('Martial Coup', { spell: { run: ctx => { const x = ctx.x; const made = soldier(ctx, x); if (x >= 5) for (const c of ctx.creatures(c => !made.includes(c.iid))) ctx.destroy(c); } } });
card('Entrapment Maneuver', { spell: { targets: [T.player({ where: (c2, o) => c2.creatures(c => c.ctrl === o.player && c.attacking != null).length > 0, prompt: 'Which player sacrifices an attacking creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const opts = ctx.creatures(c => c.ctrl === t.player && c.attacking != null).map(c => c.iid); if (!opts.length) return; const pick = ctx.chooseOne({ who: t.player, prompt: 'Sacrifice an attacking creature of your choice', options: opts }); if (!pick) return; const tough = ctx.pt(ctx.c(pick))[1]; ctx.sacrifice(pick); soldier(ctx, Math.max(0, tough)); } } });
card('Utter End', { spell: { targets: [T.perm({ nonland: true, prompt: 'Exile which nonland permanent?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.exile(t); } } });
card('Reconnaissance Mission', { yourCombatDamage: { run: ctx => { if (ctx.may('Reconnaissance Mission: draw a card?')) ctx.draw(ctx.me, 1); } } });
card('Memorial to Glory', { act: [{ match: /Create two 1\/1/, run: ctx => soldier(ctx, 2) }] });
card('Marneus Calgar', { tokensEnter: { run: ctx => ctx.draw(ctx.me, 1) }, act: [{ match: /Create two 2\/2/, run: ctx => astartes(ctx, 2) }] });
card('Celestine, the Living Saint', { endStep: { targets: ctx => [T.gy({ owner: 'you', min: 1, where: (c2, c) => c2.type(c, 'Creature') && c2.mv(c) <= (ctx.st.lifeGained?.[ctx.me] || 0), prompt: `Healing Tears: return a creature card with mana value ${ctx.st.lifeGained?.[ctx.me] || 0} or less` })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toBattlefield(t); } } });
card('Defenders of Humanity', { etb: { run: ctx => { const x = xOf(ctx); if (x > 0) astartes(ctx, x); } }, act: [{ match: /Exile this enchantment/, run: ctx => { const x = ctx.number('Defenders of Humanity: X is? (pay {X}{2}{W} yourself)', 0, 20); if (x > 0) astartes(ctx, x); } }] });
card('For the Emperor!', { spell: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.pump(c, 2, 2, ['vigilance', 'lifelink']); } } });
card('Space Marine Devastator', { etb: { targets: [T.perm({ types: ['Artifact', 'Enchantment'], min: 0, max: 1, prompt: 'Grav-cannon: destroy up to one artifact or enchantment' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Triumph of Saint Katherine', { toGraveyardSelf: { run: ctx => { const c = ctx.c(ctx.src); if (!c || c.zone !== 'graveyard' || c.owner !== ctx.me) return; const lib = ctx.st.z[ctx.me].library; const six = lib.slice(-6); const pile = [c.iid, ...six]; for (let i = pile.length - 1; i > 0; i--) { const j = ctx.random(i + 1); [pile[i], pile[j]] = [pile[j], pile[i]]; } const gy = ctx.st.z[ctx.me].graveyard; gy.splice(gy.indexOf(c.iid), 1); for (const i of six) lib.splice(lib.indexOf(i), 1); for (const i of pile) { ctx.st.cards[i].zone = 'library'; lib.push(i); } ctx.log('Praesidium Protectiva: Saint Katherine and the top six cards are shuffled and put back on top'); } } });
card('Sister of Silence', { etb: { targets: [{ type: 'union', of: [T.spell({ where: (c2, s) => c2.spellType(s, 'Instant') || c2.spellType(s, 'Sorcery') }), { type: 'stackAbility' }], min: 1, max: 1, prompt: 'Counter which instant, sorcery, or ability?' }], run: ctx => counterThing(ctx, ctx.t1(0)) } });
card('Deny the Witch', { spell: { targets: [{ type: 'union', of: [T.spell(), { type: 'stackAbility' }], min: 1, max: 1, prompt: 'Counter which spell or ability?' }], run: ctx => { const who = counterThing(ctx, ctx.t1(0)); if (who != null) ctx.loseLife(who, ctx.creatures(c => ctx.mine(c)).length); } } });
card('Vanguard Suppressor', { combatDamagePlayer: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Arco-Flagellant', { act: [{ match: /Pay 3 life/, run: ctx => { ctx.loseLife(ctx.me, 3); if (ctx.card?.zone === 'battlefield') ctx.grant(ctx.card, ['indestructible']); } }] });
card('Primaris Eliminator', { etb: { modes: { list: ['Executioner Round — destroy target creature', 'Hyperfrag Round — creatures target player controls get -2/-2'] }, targets: ctx => ctx.mode[0] === 0 ? [T.creature({ prompt: 'Destroy which creature?' })] : [T.player({ prompt: "Whose creatures get -2/-2?" })], run: ctx => { const t = ctx.t1(0); if (!t) return; if (ctx.mode[0] === 0) ctx.destroy(t); else for (const c of ctx.creatures(c => c.ctrl === t.player)) ctx.pump(c, -2, -2); } } });
card('Assault Intercessor', { oppCreatureDies: { run: ctx => { const p = ctx.data.player; if (p != null) ctx.loseLife(p, 2); } } });
card('Belisarius Cawl', { act: [
  { match: /Tap two untapped artifacts/, cost: { spec: ctx => ({ type: 'cards', prompt: 'Tap two untapped artifacts you control (the cost)', options: ctx.bf(c => ctx.mine(c) && c.iid !== ctx.src && !c.tapped && ctx.isArtifact(c)).map(c => c.iid), min: 2, max: 2 }), pay: (ctx, v) => { const ids = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'battlefield' && !ctx.c(i).tapped); if (ids.length < 2) return false; ids.forEach(i => { ctx.st.cards[i].tapped = true; }); return true; } }, run: ctx => astartes(ctx, 1) },
  { match: /Tap X untapped creatures/, cost: { spec: ctx => ({ type: 'cards', prompt: 'Tap X untapped creatures you control (X = how many you pick)', options: ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src && !c.tapped).map(c => c.iid), min: 1, max: 20 }), pay: (ctx, v) => { const ids = (Array.isArray(v) ? v : []).filter(i => ctx.c(i)?.zone === 'battlefield' && !ctx.c(i).tapped); if (!ids.length) return false; ids.forEach(i => { ctx.st.cards[i].tapped = true; }); ctx.it.data = { ...(ctx.it.data || {}), x: ids.length }; return true; } },
    run: ctx => { const x = ctx.data.x || 0; const top = ctx.library().slice(-x).reverse(); if (!top.length) return; const arts = top.filter(i => ctx.isArtifact(ctx.c(i))); const pick = arts.length ? ctx.chooseCards({ prompt: 'Master of Machines: reveal an artifact card and put it into your hand?', options: arts, min: 0, max: 1, private: true, zone: 'library', always: true }) : []; if (pick.length) { ctx.reveal(pick); ctx.toHand(pick[0]); } ctx.bottomRandom(top.filter(i => !pick.includes(i))); } },
] });
card('Birth of the Imperium', {
  saga1: { run: ctx => astartes(ctx, ctx.opps.length) },
  saga2: { run: ctx => eachSacrifices(ctx, ctx.opps, c => ctx.isCreature(c), 'creature') },
  saga3: { run: ctx => { const mine = ctx.creatures(c => ctx.mine(c)).length; const n = ctx.opps.filter(o => ctx.creatures(c => c.ctrl === o).length < mine).length; ctx.draw(ctx.me, 2 * n); } },
});
// Polymorphine: it enters as a copy (so the copied creature's own "enters" abilities happen), plus a targeted destroy trigger.
const callidusEnters = ctx => { const opts = ctx.creatures().map(c => c.iid); if (!opts.length) return {}; const pick = ctx.chooseCards({ prompt: 'Polymorphine: enter tapped as a copy of which creature? (choose none to enter as itself)', options: opts, min: 0, max: 1, always: true }); if (!pick.length) return {}; const nm = ctx.def(ctx.c(pick[0])).name; ctx.log(`Callidus Assassin enters tapped as a copy of ${nm.split(" // ")[0]}`); return { copyOf: nm, tapped: true }; };
callidusEnters.after = ctx => { const c = ctx.card; if (!c || c.zone !== 'battlefield' || !c.copyOf) return; ctx.delayed(c, 'polyKill', {}, 'When this creature enters, destroy up to one other target creature with the same name as this creature.', 'Polymorphine'); };
card('Callidus Assassin', { enters: callidusEnters, polyKill: { targets: [T.creature({ min: 0, max: 1, where: (c2, x) => x.iid !== c2.src && c2.def(x).name === c2.def(c2.c(c2.src)).name, prompt: 'Polymorphine: destroy up to one other creature with the same name?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Commissar Severina Raine', { attack: { run: ctx => { const x = ctx.creatures(c => c.attacking != null && c.iid !== ctx.src && c.ctrl === ctx.me).length; if (x) for (const o of ctx.opps) ctx.loseLife(o, x); } }, act: [{ match: /Sacrifice another creature/, cost: { spec: ctx => ({ type: 'cards', prompt: 'Sacrifice another creature (the cost)', options: ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src).map(c => c.iid), min: 1, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } }, run: ctx => { ctx.gainLife(ctx.me, 2); ctx.draw(ctx.me, 1); } }] });
card('Company Commander', { etb: { run: ctx => soldier(ctx, ctx.opps.length) }, attack: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.eot(c, { kw: ['deathtouch'] }); ctx.log('Creatures you control gain deathtouch until end of turn'); } } });
card('Cybernetica Datasmith', { act: [{ match: /Target player draws a card/, targets: [T.player({ prompt: 'Which player draws a card?' }), T.player({ prompt: 'Which other player creates a 4/4 Robot?', distinct: 0 })], run: ctx => { const a = ctx.t1(0), b = ctx.t1(1); if (a) ctx.draw(a.player, 1); if (b && (!a || b.player !== a.player)) ctx.token('Robot', 1, { ctrl: b.player }); } }] });
card('Epistolary Librarian', { attack: { run: ctx => { const x = ctx.creatures(c => c.attacking != null && c.ctrl === ctx.me).length; const opts = ctx.hand().filter(i => { const c = ctx.c(i); return !ctx.isLand(c) && ctx.mv(c) <= x; }); if (!opts.length) return; const pick = ctx.chooseCards({ prompt: `Veil of Time: cast a spell with mana value ${x} or less from your hand for free?`, options: opts, min: 0, max: 1, private: true, always: true }); if (pick.length) ctx.castFree(pick[0]); } } });
card('Exterminatus', { spell: { run: ctx => { for (const c of ctx.bf(c => !ctx.isLand(c) && c.ctrl !== ctx.me)) ctx.st.cards[c.iid].loseIndEot = ctx.st.turn.n; for (const c of ctx.bf(c => !ctx.isLand(c))) ctx.destroy(c); } } });
card('The Flesh Is Weak', { etb: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.addCounters(c, '+1/+1', 1); } } });
card('Inquisitor Eisenhorn', { combatDamagePlayer: { run: ctx => ctx.investigate(ctx.me, ctx.data.n || 1) }, cherubael: { run: ctx => ctx.token('Cherubael', 1) } });
card('Neyam Shai Murad', { combatDamagePlayer: { targets: ctx => [T.gy({ min: 0, max: 1, where: (c2, c) => c.owner === ctx.data.player && isPermCard(c2, c), prompt: `Rogue Trader: return a permanent card from ${ctx.pname(ctx.data.player)}'s graveyard to their hand? (then they pick one of yours for you)` })], run: ctx => { const t = ctx.t1(0); const p = ctx.data.player; if (!t || p == null) return; ctx.toHand(t); const mine = ctx.graveyard().filter(i => isPermCard(ctx, ctx.c(i))); if (!mine.length) return; const pick = ctx.chooseOne({ who: p, prompt: `Choose a permanent card in ${ctx.pname(ctx.me)}'s graveyard (they put it onto the battlefield)`, options: mine }); if (pick) ctx.toBattlefield(pick); } } });
card('Sister Hospitaller', { etb: { targets: [T.gy({ owner: 'you', where: (c2, c) => c2.type(c, 'Creature'), prompt: 'Return which creature card from your graveyard to the battlefield?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const n = ctx.mv(t); ctx.toBattlefield(t); ctx.gainLife(ctx.me, n); } } });
card('Sister Repentia', { dies: { run: ctx => { ctx.gainLife(ctx.me, 2); ctx.draw(ctx.me, 2); } } });
card('The Golden Throne', { act: [{ match: /Sacrifice a creature/, cost: { spec: ctx => ({ type: 'cards', prompt: 'Sacrifice a creature (the cost)', options: ctx.creatures(c => ctx.mine(c)).map(c => c.iid), min: 1, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (!ctx.c(i) || ctx.c(i).zone !== 'battlefield') return false; ctx.sacrificeCost(i); return true; } }, run: ctx => { const col = ctx.pick('Add three mana of which color? (any mix is allowed — fix the pool by hand if you need a mix)', ['W', 'U', 'B', 'R', 'G'].map(k => ({ v: k, label: '{' + k + '}{' + k + '}{' + k + '}' }))); const pool = ctx.st.players[ctx.me].pool; pool[col] = (pool[col] || 0) + 3; ctx.log(`${ctx.pname(ctx.me)} adds {${col}}×3`); } }] });
card('Inquisitorial Rosette', { equippedAttack: { run: ctx => { const eq = ctx.c(ctx.data.subject); const def0 = eq ? (eq.attacking ?? null) : null; astartes(ctx, 1, { attacking: def0 }); for (const c of ctx.creatures(c => c.attacking != null && c.ctrl === ctx.me)) ctx.eot(c, { kw: ['menace'] }); ctx.log('Attacking creatures gain menace until end of turn'); } } });
card('Knight Paladin', { etb: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 4); } } });
card('Reaver Titan', { attack: { run: ctx => { for (const o of ctx.opps) ctx.damage(o, 5); } } });
card('Redemptor Dreadnought', { spell: { cost: { spec: ctx => ({ type: 'cards', prompt: 'Fallen Warrior: you may exile a creature card from your graveyard (pick none to skip)', options: ctx.graveyard().filter(i => ctx.type(ctx.c(i), 'Creature')), min: 0, max: 1 }), pay: (ctx, v) => { const i = (Array.isArray(v) ? v : [])[0]; if (i && ctx.c(i)?.zone === 'graveyard') { const pw = parseInt(ctx.def(ctx.c(i)).power) || 0; ctx.exileCost(i); ctx.st.cards[ctx.src].fallenPower = pw; } return true; } } },
  attack: { run: ctx => { const c = ctx.card; const x = c && c.fallenPower; if (x) ctx.pump(c, x, x); } } });
card('Thunderhawk Gunship', { etb: { run: ctx => astartes(ctx, 2) }, attack: { run: ctx => { for (const c of ctx.creatures(c => c.attacking != null && c.ctrl === ctx.me)) ctx.eot(c, { kw: ['flying'] }); ctx.log('Attacking creatures you control gain flying until end of turn'); } } });
card('And They Shall Know No Fear', { spell: { run: ctx => { const types = [...new Set(ctx.creatures(c => ctx.mine(c)).flatMap(c => ((ctx.def(c).type || '').split('—')[1] || '').trim().split(/\s+/).filter(Boolean)))]; if (!types.length) return; const ty = types.length === 1 ? types[0] : ctx.pick('Choose a creature type', types.map(t => ({ v: t, label: t }))); for (const c of ctx.creatures(c => ctx.mine(c) && new RegExp('\\b' + ty + '\\b').test(ctx.def(c).type || ''))) ctx.pump(c, 1, 0, ['indestructible']); } } });
card('Grey Knight Paragon', { etb: { targets: [T.creature({ where: (c2, c) => c.attacking != null, prompt: 'Rites of Banishment: destroy which attacking creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; if (/\bDemon\b/.test(ctx.def(t).type || '')) ctx.exile(t); else ctx.destroy(t); } } });
card('Space Marine Scout', { etb: { cond: ctx => { const mine = ctx.bf(c => ctx.mine(c) && ctx.isLand(c)).length; return ctx.opps.some(o => ctx.bf(c => c.ctrl === o && ctx.isLand(c)).length > mine); }, run: ctx => { if (ctx.may('Concealed Position: search for a Plains card (onto the battlefield tapped)?')) ctx.search({ filter: c => /\bPlains\b/.test(ctx.def(c).type || ''), to: 'battlefield', tapped: true, what: 'a Plains card' }); } } });
card('Thunderwolf Cavalry', { combatDamagePlayer: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c) && c.iid !== ctx.src)) ctx.addCounters(c, '+1/+1', 1); } } });
card('Sicarian Infiltrator', { etb: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Sanguinary Priest', { yourCreatureDies: { trigIf: ctx => ctx.data.subject !== ctx.src, targets: anyTarget('Blood Chalice: 1 damage to which target?'), run: ctx => dmgT(ctx, 1) } });
card('Primaris Chaplain', { attack: { run: ctx => { for (const c of ctx.creatures(c => c.attacking != null && c.iid !== ctx.src && c.ctrl === ctx.me)) ctx.eot(c, { p: 1, t: 0 }); if (ctx.card?.zone === 'battlefield') ctx.grant(ctx.card, ['indestructible']); ctx.log('Battle cry: each other attacking creature gets +1/+0'); } } });

// ================================================================ Planechase planes
// Plane abilities belong to the active player (the planar controller); chaos abilities to whoever rolled.
// Keys: to (planeswalked here), upkeep, main1, anyCast, creatureEnters, landEnters, creatureLeaves, combatHit, chaos.
const blinkRun = ctx => { const t = ctx.t1(0); if (!t) return; const o = t.owner; ctx.exile(t); ctx.toBattlefield(t.iid, { ctrl: o }); };
const planeCtr = (ctx, k) => { const pc = ctx.card; if (!pc) return 0; pc.counters[k] = (pc.counters[k] || 0) + 1; return pc.counters[k]; };
const shapeshifter = { run: ctx => ctx.token('Shapeshifter', 1) };
const grove = { run: ctx => { const { hit, rest } = ctx.revealUntil(ctx.me, x => ctx.type(x, 'Creature')); if (hit) ctx.toBattlefield(hit); ctx.bottomRandom(rest); } };
const bolster3 = { run: ctx => { const cs = ctx.creatures(c => ctx.mine(c)); if (!cs.length) return; const minT = Math.min(...cs.map(c => ctx.pt(c)[1])); const opts = cs.filter(c => ctx.pt(c)[1] === minT).map(c => c.iid); const pick = opts.length === 1 ? opts[0] : ctx.chooseOne({ prompt: 'Bolster 3: put three +1/+1 counters on which creature with the least toughness?', options: opts }); if (pick) ctx.addCounters(pick, '+1/+1', 3); } };
const kiln = { run: ctx => { const n = planeCtr(ctx, 'charge'); const pool = ctx.st.players[ctx.me].pool; pool.R = (pool.R || 0) + n; ctx.log(`Kilnspire District: ${ctx.pname(ctx.me)} adds ${'{R}'.repeat(n)}`); } };
const furnace = { run: ctx => { const ps = ctx.players; const p = ps[ctx.random(ps.length)]; ctx.log(`Furnace Layer picks ${ctx.pname(p)} at random`); const h = ctx.st.z[p].hand.slice(); if (!h.length) return; const pick = ctx.chooseOne({ who: p, prompt: 'Furnace Layer: discard a card (a land costs you 3 life)', options: h, private: true }); if (!pick) return; const land = ctx.isLand(ctx.c(pick)); ctx.discard(p, [pick]); if (land) ctx.loseLife(p, 3); } };
const scroll = { run: ctx => { const n = planeCtr(ctx, 'scroll'); ctx.gainLife(ctx.me, n); if (n >= 10) ctx.planeswalk('Aretopolis has ten scroll counters'); } };
// Krosa's chaos and Fields of Summer say "may", but taking the mana or the life never hurts here, so they don't stop to ask
card('Krosa', { chaos: { run: ctx => { const pool = ctx.st.players[ctx.me].pool; for (const k of ['W', 'U', 'B', 'R', 'G']) pool[k] = (pool[k] || 0) + 1; ctx.log(`${ctx.pname(ctx.me)} adds {W}{U}{B}{R}{G}`); } } });
card('Sokenzan', { chaos: { run: ctx => { for (const c of ctx.creatures(c => c.attackedTurn === ctx.st.turn.n)) ctx.untap(c); const step = ctx.st.turn.step; if (step === 'main1' || step === 'main2') { ctx.st.combatAfterMain2 = ctx.st.turn.n; ctx.log('There will be an additional combat phase, followed by an additional main phase'); } } } });
card('Gavony', { chaos: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.grant(c, ['indestructible']); } } });
card('Onakke Catacomb', { chaos: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.pump(c, 1, 0, ['first strike']); } } });
card('Megaflora Jungle', { chaos: { run: ctx => ctx.token('Butterfly', 1) } });
card('The Zephyr Maze', { chaos: { targets: [T.creature({ prompt: 'The Zephyr Maze: which creature gains flying until end of turn?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.grant(t, ['flying']); } } });
card('Feeding Grounds', { chaos: { targets: [T.creature({ prompt: 'Feeding Grounds: put +1/+1 counters equal to its mana value on which creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const n = ctx.mv(t); if (n) ctx.addCounters(t, '+1/+1', n); } } });
card('Turri Island', { chaos: { run: ctx => { const top = ctx.library().slice(-3).reverse(); if (!top.length) return; ctx.reveal(top); const cr = top.filter(i => ctx.type(ctx.c(i), 'Creature')); for (const i of cr) ctx.toHand(i); const rest = top.length - cr.length; if (rest) ctx.mill(ctx.me, rest); } } });
card('Panopticon', { to: { run: ctx => ctx.draw(ctx.me, 1) }, chaos: { run: ctx => ctx.draw(ctx.me, 1) } });
card('Fields of Summer', { anyCast: { run: ctx => ctx.gainLife(ctx.me, 2) }, chaos: { run: ctx => ctx.gainLife(ctx.me, 10) } });
card('Goldmeadow', { landEnters: { run: ctx => ctx.token('Goat', 3) }, chaos: { run: ctx => ctx.token('Goat', 1) } });
card('Immersturm', {
  creatureEnters: { optional: true, targets: ctx => [T.any({ prompt: `Immersturm: ${ctx.name(ctx.data.subject)} may deal damage equal to its power to any target (skip to decline)` })], run: ctx => { const c = ctx.c(ctx.data.subject); const t = ctx.t1(0); if (!t || !c || c.zone !== 'battlefield') return; const n = ctx.power(c); if (n > 0) ctx.damage(t.kind === 'player' ? t.player : t, n, c.iid); } },
  chaos: { targets: [T.creature({ prompt: 'Immersturm: exile which creature, then return it to the battlefield?' })], run: blinkRun },
});
card('Bloodhill Bastion', { creatureEnters: { run: ctx => { const c = ctx.c(ctx.data.subject); if (c && c.zone === 'battlefield') ctx.grant(c, ['double strike', 'haste']); } }, chaos: { targets: [T.creature({ ctrl: 'you', where: (c2, c) => !c.token, prompt: 'Bloodhill Bastion: exile and return which nontoken creature you control?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.exile(t); ctx.toBattlefield(t.iid, { ctrl: ctx.me }); } } });
card('Takenuma', { creatureLeaves: { run: ctx => ctx.draw(ctx.me, 1) }, chaos: { targets: [T.creature({ ctrl: 'you', prompt: "Takenuma: return which creature you control to its owner's hand?" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.bounce(t); } } });
card('Undercity Reaches', { combatHit: { run: ctx => { if (ctx.may('Undercity Reaches: draw a card?')) ctx.draw(ctx.me, 1); } }, chaos: { run: ctx => { ctx.st.noMaxHand = { ...(ctx.st.noMaxHand || {}), [ctx.me]: true }; ctx.log(`${ctx.pname(ctx.me)} has no maximum hand size for the rest of the game`); } } });
card('Littjara', { to: shapeshifter, upkeep: shapeshifter, chaos: { run: ctx => { const types = [...new Set(ctx.creatures(c => ctx.mine(c)).flatMap(c => ((ctx.def(c).type || '').split('—')[1] || '').trim().split(/\s+/).filter(Boolean)))]; if (!types.length) { ctx.log('No creature types to choose'); return; } const ty = types.length === 1 ? types[0] : ctx.pick('Littjara: choose a creature type', types.map(t => ({ v: t, label: t }))); for (const c of ctx.creatures(c => ctx.mine(c) && (new RegExp('\\b' + ty + '\\b').test(ctx.def(c).type || '') || /changeling/i.test(ctx.def(c).text || '')))) ctx.addCounters(c, '+1/+1', 1); } } });
card('Grove of the Dreampods', { to: grove, upkeep: grove, chaos: { targets: [T.gy({ owner: 'you', where: (c2, c) => c2.type(c, 'Creature'), prompt: 'Grove of the Dreampods: return which creature card from your graveyard to the battlefield?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toBattlefield(t); } } });
card('The Great Aerie', { to: bolster3, upkeep: bolster3, chaos: { targets: [T.creature({ ctrl: 'you', min: 0, max: 1, prompt: 'The Great Aerie: up to one creature you control' }), T.creature({ ctrl: 'opp', min: 0, max: 1, prompt: 'The Great Aerie: up to one creature an opponent controls' })], run: ctx => { const a = ctx.t1(0), b = ctx.t1(1); if (!a || !b) return; const ta = ctx.pt(a)[1], tb = ctx.pt(b)[1]; ctx.damage(b, ta, a.iid); ctx.damage(a, tb, b.iid); } } });
card('Paliano', { combatHit: { trigIf: ctx => !ctx.st.players.some(x => x.monarch && !x.lost), run: ctx => { if (!ctx.st.players.some(x => x.monarch && !x.lost)) ctx.becomeMonarch(ctx.me); } }, chaos: { run: ctx => ctx.token('Assassin', 1) } });
card('Kilnspire District', { to: kiln, main1: kiln, chaos: { targets: [T.any({ prompt: 'Kilnspire District: pay {X} to deal X damage to which target?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const x = ctx.number('Kilnspire District: pay how much ({X})? 0 to skip', 0, 30); if (!x) return; if (!ctx.payGeneric(x)) { ctx.log(`Not enough untapped mana to pay {${x}}`); return; } ctx.damage(t.kind === 'player' ? t.player : t, x); } } });
card('Naya', { chaos: { targets: [T.creature({ ctrl: 'you', where: (c2, c) => ['R', 'G', 'W'].some(k => c2.colors(c).includes(k)), prompt: 'Naya: which red, green or white creature you control gets +1/+1 for each land you control?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const n = ctx.bf(c => ctx.mine(c) && ctx.isLand(c)).length; ctx.pump(t, n, n); } } });
card('Furnace Layer', { to: furnace, upkeep: furnace, chaos: { targets: [T.perm({ nonland: true, min: 0, max: 1, prompt: 'Furnace Layer: you may destroy which nonland permanent?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Naar Isle', { upkeep: { run: ctx => { const n = planeCtr(ctx, 'flame'); ctx.damage(ctx.me, n); } }, chaos: { targets: [T.player({ prompt: 'Naar Isle deals 3 damage to which player?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.damage(t.player, 3); } } });
card('Orochi Colony', { combatHit: { run: ctx => { if (ctx.may('Orochi Colony: search your library for a basic land (onto the battlefield tapped)?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, what: 'a basic land' }); } }, chaos: { targets: [T.creature({ prompt: "Orochi Colony: which creature can't be blocked this turn?" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.grant(t, ['unblockable']); } } });
card('Aretopolis', { to: scroll, upkeep: scroll, chaos: { run: ctx => { const n = planeCtr(ctx, 'scroll'); ctx.draw(ctx.me, n); if (n >= 10) ctx.planeswalk('Aretopolis has ten scroll counters'); } } });
card('Tazeem', { chaos: { run: ctx => ctx.draw(ctx.me, ctx.bf(c => ctx.mine(c) && ctx.isLand(c)).length) } });
// ---- second batch of planes
const zombie2 = { hint: v => v.power === '2' && v.toughness === '2' && (v.colors || []).includes('B') };
const sacOrWalk = (ctx, filter, what) => { const opts = ctx.creatures(c => ctx.mine(c) && filter(c) && ctx.canSacrifice(c)).map(c => c.iid); if (!opts.length) return false; const pick = opts.length === 1 ? opts[0] : ctx.chooseOne({ prompt: `Sacrifice ${what}`, options: opts }); if (pick) ctx.sacrifice(pick); return true; };
const spectrox = { run: ctx => { ctx.loseLife(ctx.me, 3); ctx.token('Treasure', 1); } };
const quicksilverScry = { run: ctx => ctx.scry(4) };
card('Academy at Tolaria West', { endStep: { run: ctx => { if (!ctx.hand(ctx.me).length) ctx.draw(ctx.me, 7); } }, chaos: { run: ctx => { const h = ctx.hand(ctx.me); if (h.length) ctx.discard(ctx.me, h); } } });
card('Akoum', { chaos: { targets: [T.creature({ where: (c2, c) => !c2.st.bf.some(b => { const e = c2.c(b); return e && e.attachedTo === c.iid && /Aura/.test(c2.def(e).type || ''); }), prompt: "Akoum: destroy which creature that isn't enchanted?" })], run: ctx => { const t = ctx.t1(0); if (t) ctx.destroy(t); } } });
card('Lethe Lake', { upkeep: { run: ctx => ctx.mill(ctx.me, 10) }, chaos: { targets: [T.player({ prompt: 'Lethe Lake: which player mills ten cards?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.mill(t.player, 10); } } });
card('Llanowar', { chaos: { run: ctx => { for (const c of ctx.creatures(c => ctx.mine(c))) ctx.untap(c); ctx.log('Llanowar: untap all creatures you control'); } } });
card('Minamo', { anyCast: { run: ctx => { const p = ctx.data.caster; if (p == null) return; if (ctx.may('Minamo: draw a card?', p)) ctx.draw(p, 1); } }, chaos: { run: ctx => { for (const p of ctx.players) { const opts = ctx.graveyard(p).filter(i => (ctx.def(ctx.c(i)).colors || []).includes('U')); if (!opts.length) continue; const pick = ctx.chooseCards({ who: p, prompt: 'Minamo: return a blue card from your graveyard to your hand?', options: opts, min: 0, max: 1, always: true }); if (pick.length) ctx.toHand(pick[0]); } } } });
card('Nephalia', { endStep: { run: ctx => { ctx.mill(ctx.me, 7); const gy = ctx.graveyard(ctx.me); if (!gy.length) return; const i = gy[ctx.random(gy.length)]; ctx.toHand(i); ctx.log(`Nephalia returns ${ctx.name(i)} at random to ${ctx.pname(ctx.me)}'s hand`); } }, chaos: { targets: [T.gy({ owner: 'you', prompt: 'Nephalia: return which card from your graveyard to your hand?' })], run: ctx => { const t = ctx.t1(0); if (t) ctx.toHand(t); } } });
card('Lair of the Ashen Idol', { upkeep: { run: ctx => { if (!sacOrWalk(ctx, () => true, 'a creature (Lair of the Ashen Idol)')) ctx.planeswalk('Lair of the Ashen Idol: no creature to sacrifice'); } }, chaos: { targets: [T.player({ min: 0, max: 4, prompt: 'Lair of the Ashen Idol: which players each create a 2/2 Zombie?' })], run: ctx => { for (const t of ctx.t(0)) ctx.token('Zombie', 1, { ctrl: t.player, ...zombie2 }); } } });
card('The Fourth Sphere', { upkeep: { run: ctx => { if (!sacOrWalk(ctx, c => !ctx.colors(c).includes('B'), 'a nonblack creature (The Fourth Sphere)')) ctx.log('The Fourth Sphere: no nonblack creature to sacrifice'); } }, chaos: { run: ctx => ctx.token('Zombie', 1, zombie2) } });
card('Sanctum of Serra', { away: { run: ctx => { const all = ctx.bf(c => !ctx.isLand(c)); ctx.log('Sanctum of Serra: destroy all nonland permanents'); for (const c of all) ctx.destroy(c); } }, chaos: { run: ctx => { if (!ctx.may('Sanctum of Serra: have your life total become 20?')) return; ctx.st.players[ctx.me].life = 20; ctx.log(`${ctx.pname(ctx.me)}'s life total becomes 20`); } } });
card('Stairs to Infinity', { roll: { run: ctx => ctx.draw(ctx.me, 1) }, chaos: { run: ctx => { const P = ctx.st.planes; const top = P && P.deck[0]; if (!top) return; const nm = ctx.def(ctx.c(top)).name; ctx.log(`The top card of the planar deck is ${nm}`); if (ctx.may(`Stairs to Infinity: put ${nm} on the bottom of the planar deck?`)) { P.deck.push(P.deck.shift()); ctx.log(`${nm} goes to the bottom of the planar deck`); } } } });
card('Phoenix Nest', { to: { run: ctx => { for (const c of ctx.creatures(c => !ctx.kw(c).has('flying'))) ctx.damage(c, 4); } }, chaos: { targets: [T.gy({ owner: 'you', min: 0, max: 3, where: (c2, c) => c2.type(c, 'Creature'), prompt: 'Phoenix Nest: return up to three creature cards from your graveyard (each with a flying counter)' })], run: ctx => { for (const t of ctx.t(0)) { ctx.toBattlefield(t); const c = ctx.c(t.iid); if (c && c.zone === 'battlefield') ctx.addCounters(c, 'flying', 1); } for (const c of ctx.creatures(c => ctx.mine(c))) ctx.grant(c, ['haste']); } } });
card('Isle of Vesuva', { creatureEnters: { trigIf: ctx => !ctx.data.token, run: ctx => { const c = ctx.c(ctx.data.subject); if (!c || c.zone !== 'battlefield' || c.token) return; ctx.copyToken(ctx.def(c).name, 1, c.ctrl); } }, chaos: { targets: [T.creature({ prompt: 'Isle of Vesuva: destroy which creature (and all others with its name)?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; const nm = ctx.def(t).name; for (const c of ctx.creatures(c => ctx.def(c).name === nm)) ctx.destroy(c); } } });
card('Mount Keralia', { endStep: { run: ctx => { const pc = ctx.card; if (!pc) return; pc.counters.pressure = (pc.counters.pressure || 0) + 1; ctx.log(`Mount Keralia: ${pc.counters.pressure} pressure counter${pc.counters.pressure > 1 ? 's' : ''}`); } }, away: { run: ctx => { const n = (ctx.data.counters || {}).pressure || 0; if (!n) return; const safe = ctx.st.keraliaShield || {}; ctx.log(`Mount Keralia erupts: ${n} damage to each creature and planeswalker`); for (const c of ctx.bf(c => (ctx.isCreature(c) || ctx.type(c, 'Planeswalker')) && !safe[c.ctrl])) ctx.damage(c, n); } }, chaos: { run: ctx => { ctx.st.keraliaShield = { ...(ctx.st.keraliaShield || {}), [ctx.me]: true }; ctx.log(`Mount Keralia won't damage ${ctx.pname(ctx.me)}'s permanents this game`); } } });
card('Truga Jungle', { chaos: { run: ctx => { const top = ctx.library().slice(-3).reverse(); if (!top.length) return; ctx.reveal(top); const lands = top.filter(i => ctx.isLand(ctx.c(i))); for (const i of lands) ctx.toHand(i); ctx.bottomRandom(top.filter(i => !lands.includes(i))); } } });
card('Spectrox Mines', { to: spectrox, upkeep: spectrox, chaos: { run: ctx => { ctx.token('Food', 1); ctx.token('Human Rogue', 1); } } });
card('Otaria', { chaos: { run: ctx => { ctx.st.extraTurns = [...(ctx.st.extraTurns || []), ctx.me]; ctx.log(`${ctx.pname(ctx.me)} will take an extra turn after this one`); } } });
card('Horizon Boughs', { chaos: { run: ctx => { if (ctx.may('Horizon Boughs: search your library for up to three basic lands (onto the battlefield tapped)?')) ctx.search({ filter: c => basicLand(ctx, c), to: 'battlefield', tapped: true, max: 3, what: 'basic lands' }); } } });
card('Quicksilver Sea', { to: quicksilverScry, upkeep: quicksilverScry, chaos: { run: ctx => { const top = ctx.library().slice(-1)[0]; if (!top) return; ctx.reveal([top]); const c = ctx.c(top); if (ctx.isLand(c)) { const pl = ctx.st.players[ctx.me]; if (ctx.st.turn.active !== ctx.me || pl.landDrops >= ctx.landLimit()) { ctx.log(`${ctx.pname(ctx.me)} has no land play left, so ${ctx.name(top)} stays on top`); return; } if (ctx.may(`Quicksilver Sea: play ${ctx.name(top)}?`)) { pl.landDrops++; ctx.toBattlefield(top); } return; } if (ctx.may(`Quicksilver Sea: cast ${ctx.name(top)} without paying its mana cost?`)) ctx.castFree(top); } } });
card('Murasa', { creatureEnters: { trigIf: ctx => !ctx.data.token, run: ctx => { const c = ctx.c(ctx.data.subject); const who = c ? c.ctrl : ctx.data.ctrl; if (who == null) return; if (ctx.may(`Murasa: search your library for a basic land (onto the battlefield tapped)?`, who)) ctx.search({ who, filter: x => basicLand(ctx, x), to: 'battlefield', tapped: true, what: 'a basic land' }); } }, chaos: { targets: [T.perm({ types: ['Land'], prompt: 'Murasa: which land becomes a 4/4 creature?' })], run: ctx => { const t = ctx.t1(0); if (!t) return; ctx.st.cards[t.iid].animated = true; ctx.st.cards[t.iid].base = [4, 4]; ctx.log(`${ctx.name(t.iid)} becomes a 4/4 creature that's still a land`); } } });
