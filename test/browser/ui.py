# Browser driver used by the phase-bar checks (local hot-seat table).
import asyncio, json, os, sys
from playwright.async_api import async_playwright
PORT = int(os.environ.get('PORT', '8768'))
URL = f'http://localhost:{PORT}/dist/index.html?local=1'
SHOTS = os.environ.get('SHOTS', '/tmp/bt-shots/'); os.makedirs(SHOTS, exist_ok=True)
FIND = """(name, p, zones) => { const st = window.__bt.getG().state; for (const z of zones) for (const i of st.z[p][z]) if (st.cards[i].name === name) return i; for (const i of st.bf) if (st.cards[i].name === name && st.cards[i].ctrl === p) return i; return null; }"""
class T:
    def __init__(s, pg): s.pg = pg; s.errs = []; s.notes = []
    async def js(s, code): return await s.pg.evaluate(code)
    async def st(s, expr): return await s.pg.evaluate(f"(()=>{{const st=window.__bt.getG().state; return {expr};}})()")
    async def meta(s, expr='m'): return await s.pg.evaluate(f"(()=>{{const m=window.__bt.getG().meta; return {expr};}})()")
    async def send(s, a): await s.pg.evaluate(f"window.__bt.getG().send({json.dumps(a)})"); await s.pg.wait_for_timeout(150)
    async def seat(s, i): await s.pg.evaluate(f"window.__bt.ui.set({{hotseat:{i}}})"); await s.pg.wait_for_timeout(200)
    async def find(s, name, p, zones=('library','hand','graveyard','exile','command')): return await s.pg.evaluate(f"({FIND})({json.dumps(name)}, {p}, {json.dumps(list(zones))})")
    async def shot(s, name, full=False): await s.pg.screenshot(path=SHOTS + name + '.png', full_page=full); return SHOTS + name + '.png'
    async def text(s, sel):
        e = await s.pg.query_selector(sel); return (await e.inner_text()) if e else None
    async def log(s, n=8): return await s.st(f"st.log.slice(-{n}).map(l=>l.msg)")
    async def click(s, sel, force=False, wait=250):
        e = await s.pg.query_selector(sel)
        if not e: s.notes.append('MISSING ' + sel); return False
        if not await e.is_enabled(): s.notes.append('DISABLED ' + sel); return False
        await e.click(force=force); await s.pg.wait_for_timeout(wait); return True
    async def menu(s, label):
        items = await s.pg.query_selector_all('.menu button, .menu .mi, .menu [role=menuitem]')
        for it in items:
            t = (await it.inner_text()).strip()
            if t.startswith(label) or label in t: await it.click(); await s.pg.wait_for_timeout(300); return True
        s.notes.append('NO MENU ITEM ' + label + ' in ' + str([ (await i.inner_text()).strip()[:30] for i in items])); return False
    async def dec(s):
        return await s.js("(()=>{const st=window.__bt.getG().state; const d=window.__bt.A.currentDecision(st); return d ? {kind:d.kind, who:d.who, type:d.spec.type, prompt:d.spec.prompt || (d.spec.groups||[]).map(g=>g.prompt).join(' / '), title:d.title} : null})()")
async def open_browser(viewport=(1600, 950)):
    p = await async_playwright().start()
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': viewport[0], 'height': viewport[1]})
    pg = await ctx.new_page()
    t = T(pg); t.p = p; t.b = b
    pg.on('console', lambda m: t.errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: t.errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(URL); await pg.wait_for_timeout(700); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(900)
    return t
async def table(t, seats, auto=True, planechase=False):
    """seats: list like ['h:Counter Blitz', 'b:Tyranid Swarm', ...] h = human, b = computer"""
    pg = t.pg
    await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
    for i, sdesc in enumerate(seats):
        kind, deck = sdesc.split(':', 1)
        cards = await pg.query_selector_all('.seat-card')
        c = cards[i]
        if kind == 'h': b = await c.query_selector('button:has-text("Sit here")')
        else: b = await c.query_selector('button:has-text("Computer")')
        await b.click(); await pg.wait_for_timeout(250)
        c = (await pg.query_selector_all('.seat-card'))[i]
        sel = await c.query_selector('select')
        if sel: await sel.select_option(deck); await pg.wait_for_timeout(200)
    toggles = await pg.query_selector_all('.auto-toggle input')
    if not auto: await toggles[0].click(); await pg.wait_for_timeout(200)
    if planechase: await toggles[1].click(); await pg.wait_for_timeout(200)
    await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
async def finish(t):
    await t.b.close(); await t.p.stop()
HUMAN_DEFAULT = """(p, stop) => { const G = window.__bt.getG(); const st = G.state; const A = window.__bt.A; const E = window.__bt.E;
  const d = A.currentDecision(st);
  if (d && d.who === p) { const s = d.spec;
    if (d.kind === 'announce') { let v = {};
      if (s.type === 'targets') v = { tg: s.groups.map(g => g.options.slice(0, Math.max(g.min, Math.min(g.max, 1))).map(o => ({ kind: o.kind, id: o.id }))) };
      else if (s.type === 'mode') v = { mode: s.options.slice(0, Math.max(1, s.min)).map(o => o.v) };
      else if (s.type === 'cards') v = { cost: s.options.slice(0, s.min) }; else if (s.type === 'pick') v = { cost: s.options[0].v };
      G.send({ t: 'announce', p, id: d.itemId, ...v }); return 'announce ' + (s.prompt || ''); }
    let v = null; if (s.type === 'yesno') v = false; else if (s.type === 'cards') v = (s.options || []).slice(0, s.min || 0); else if (s.type === 'pick') v = s.options[0].v; else if (s.type === 'number') v = s.min ?? 0; else if (s.type === 'distribute') v = { [s.options[0]]: s.total }; else if (s.type === 'arrange') v = { top: s.cards };
    G.send({ t: 'choose', p, v }); return 'choose ' + (s.prompt || ''); }
  if (d) return null;
  if (st.stack.length) { if (!st.passes[p]) { G.send({ t: 'pass', p }); return 'pass'; } return null; }
  if (st.turn.step === 'blockers' && st.combat && E.defenders(st).includes(p) && !st.combat.blocksDone[p]) { G.send({ t: 'declareBlockers', p, blocks: {} }); return 'noblock'; }
  if (st.turn.active === p && st.phase === 'play') {
    if (stop && st.turn.step === 'main1') return 'stop';
    if (stop && ['untap','upkeep','draw'].includes(st.turn.step)) { G.send({ t: 'toStep', p, step: 'main1' }); return 'toMain1'; }
    if (st.turn.step === 'attackers' && st.combat && !st.combat.declared) { G.send({ t: 'declareAttackers', p, attacks: {} }); return 'noattack'; }
    if (st.turn.step === 'blockers' && st.combat && E.defenders(st).some(x => !st.combat.blocksDone[x])) return null;
    G.send({ t: st.turn.step === 'cleanup' || st.turn.step === 'end' ? 'next' : 'endTurn', p }); return 'endTurn ' + st.turn.step; }
  return null; }"""
async def human(t, p=0, stop=False):
    return await t.pg.evaluate(f"({HUMAN_DEFAULT})({p}, {'true' if stop else 'false'})")
async def to_main1(t, p=0, secs=90, poll=300):
    n0 = await t.st("st.turn.n")
    for k in range(int(secs * 1000 / poll)):
        if await t.st(f"st.turn.active === {p} && st.turn.step === 'main1' && !st.stack.length && st.turn.n > {n0}") and not await t.dec(): return True
        for h in range(4):
            if await t.st(f"st.players[{h}] && !st.players[{h}].bot"): await human(t, h, stop=(h == {p}) if False else (h == p and await t.st(f"st.turn.n > {n0}")))
        await t.pg.wait_for_timeout(poll)
    return False
async def run_until(t, cond_js, humans=(0,), secs=60, poll=300):
    """Let the computers play; humans do minimal moves. Stops when cond_js (expression over st) is true."""
    for k in range(int(secs * 1000 / poll)):
        if await t.st(cond_js): return True
        for h in humans:
            await human(t, h)
        await t.pg.wait_for_timeout(poll)
    return False
async def to_zone(t, name, p, zone):
    iid = await t.find(name, p)
    if iid is None: t.notes.append('cannot find ' + name); return None
    await t.send({'t': 'move', 'p': p, 'iids': [iid], 'to': zone}); return iid
async def open_zone(t, p, zone):
    btn = 'button.zone[title="Graveyard"]' if zone == 'graveyard' else 'button.zone[title="Exile"]'
    el = await t.pg.query_selector(f'.plate[data-seat="{p}"] {btn}')
    if not el: t.notes.append(f'no zone button {zone} for {p}'); return False
    await el.click(); await t.pg.wait_for_timeout(300); return True
async def menu_items(t):
    return [ (await i.inner_text()).strip() for i in await t.pg.query_selector_all('.menu button, .menu .mi, .menu [role=menuitem], .menu .menu-item') ]
async def close_all(t):
    await t.pg.keyboard.press('Escape'); await t.pg.wait_for_timeout(150)
    await t.pg.evaluate("window.__bt.ui.set({menu:null, dialog:null, preview:null})"); await t.pg.wait_for_timeout(150)
async def put(t, name, p, tapped=False):
    iid = await t.find(name, p)
    if iid is None: t.notes.append('cannot find ' + name); return None
    await t.send({'t': 'move', 'p': p, 'iids': [iid], 'to': 'battlefield', 'ctrl': p, 'tapped': tapped}); return iid
async def keep_all(t, n=3):
    for i in range(n): await t.seat(i); await t.click('.overlay.mull button:has-text("Keep")', wait=300)
async def first_is(t, want, seats):
    # restart until `want` goes first (local)
    for k in range(12):
        if await t.st("st.first") == want: return True
        await t.click('.overlay.mull button:has-text("Restart table")', wait=500)
        b = await t.pg.query_selector('.modal button.primary, .modal button:has-text("Restart")')
        if b: await b.click(); await t.pg.wait_for_timeout(600)
        await t.click('button:has-text("Shuffle up")', wait=1000)
    return False
