# Playtest driver: three seats in one local browser (hotseat), real UI clicks, screenshots, errors.
import asyncio, json, os
from playwright.async_api import async_playwright
URL = f"http://localhost:{os.environ.get('PORT', '8768')}/dist/index.html?local=1"
SHOTS = os.environ.get('SHOTS', '/tmp/bt-shots/'); os.makedirs(SHOTS, exist_ok=True)
FIND = """(name, p, zones) => { const st = window.__bt.getG().state; for (const z of zones) for (const i of st.z[p][z]) if (st.cards[i].name === name) return i; for (const i of st.bf) if (st.cards[i].name === name && st.cards[i].ctrl === p) return i; return null; }"""
class T:
    def __init__(s, pg): s.pg = pg; s.errs = []; s.notes = []
    async def js(s, code): return await s.pg.evaluate(code)
    async def st(s, expr): return await s.pg.evaluate(f"(()=>{{const st=window.__bt.getG().state; return {expr};}})()")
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
    async def card(s, iid, force=True): return await s.click(f'[data-iid="{iid}"]', force=force)
async def start(decks, auto, names=('Joel','Sam','Alex'), quick_keep=True, viewport=(1600, 950)):
    p = await async_playwright().start()
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': viewport[0], 'height': viewport[1]})
    pg = await ctx.new_page()
    t = T(pg); t.p = p; t.b = b
    pg.on('console', lambda m: t.errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: t.errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(URL); await pg.wait_for_timeout(700); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
    for i in range(len(decks)):
        await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(200)
    sels = await pg.query_selector_all('.seat-card.filled')
    for i, d in enumerate(decks):
        card = (await pg.query_selector_all('.seat-card.filled'))[i]
        sel = await card.query_selector('select')
        await sel.select_option(d); await pg.wait_for_timeout(200)
    if not auto: await pg.click('.auto-toggle input'); await pg.wait_for_timeout(200)
    await t.shot('00_seating')
    await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
    return t
async def finish(t):
    await t.b.close(); await t.p.stop()

# ---------- UI helpers (real clicks) ----------
async def dec(t):
    return await t.js("(()=>{const st=window.__bt.getG().state; const d=window.__bt.A.currentDecision(st); return d ? {kind:d.kind, who:d.who, type:d.spec.type, prompt:d.spec.prompt || (d.spec.groups||[]).map(g=>g.prompt).join(' / '), title:d.title, opts:(d.spec.options||[]).map(o=>typeof o==='object'?{v:o.v,label:o.label}:o), groups:(d.spec.groups||[]).map(g=>({min:g.min,max:g.max,options:g.options.map(o=>o.id)})), cards:d.spec.cards, min:d.spec.min, max:d.spec.max} : null})()")
async def panel(t): return await t.text('.decision')
async def answer(t, how=None, shot=None):
    """Answer the current decision through the panel as the deciding seat. how: list of labels/iids, True/False, or None for a sensible default."""
    d = await dec(t)
    if not d: return None
    await t.seat(d['who'])
    if shot: await t.shot(shot)
    ty = d['type']
    if ty == 'yesno':
        await t.click('.decision button:has-text("%s")' % ('Yes' if how is not False else 'No'))
    elif ty == 'mode':
        labels = how or [d['opts'][0]['label']]
        for l in labels:
            await t.click('.decision button:has-text("%s")' % l.split('(')[0].strip()[:30])
        btn = await t.pg.query_selector('.decision button:has-text("Confirm")')
        if btn and await btn.is_enabled(): await btn.click(); await t.pg.wait_for_timeout(250)
    elif ty == 'targets':
        ids = how if how is not None else [g['options'][0] for g in d['groups'] if g['options'] and g['min'] > 0]
        for i in ids:
            if isinstance(i, int):
                el = await t.pg.query_selector(f'.decision .dp-player[data-p="{i}"], .decision button:has-text("{["Joel","Sam","Alex"][i]}")')
                if el: await el.click(); await t.pg.wait_for_timeout(150)
                else: t.notes.append(f'no player chip {i}')
            else:
                el = await t.pg.query_selector(f'.decision [data-id="{i}"]') or await t.pg.query_selector(f'[data-iid="{i}"].legal-tgt')
                if el: await el.click(force=True); await t.pg.wait_for_timeout(150)
                else: t.notes.append(f'no target chip {i}')
        for lbl in ('Confirm targets', 'Confirm', 'Skip'):
            b = await t.pg.query_selector(f'.decision button:has-text("{lbl}")')
            if b and await b.is_enabled(): await b.click(); await t.pg.wait_for_timeout(300); break
    elif ty == 'cards':
        ids = how if how is not None else (d['opts'][:d['min']] if d.get('min') else [])
        for i in ids:
            el = await t.pg.query_selector(f'.decision [data-id="{i}"]') or await t.pg.query_selector(f'.decision [data-iid="{i}"]')
            if el: await el.click(force=True); await t.pg.wait_for_timeout(150)
            else: t.notes.append(f'no card chip {i}')
        b = await t.pg.query_selector('.decision .dp-btns button.primary:not([disabled])')
        if b and ((d['max'] or 0) != 1 or not ids): await b.click(); await t.pg.wait_for_timeout(300)
    elif ty == 'pick':
        lbl = how or d['opts'][0]['label']
        await t.click('.decision button:has-text("%s")' % lbl)
    else:
        b = await t.pg.query_selector('.decision button.primary:not([disabled])')
        if b: await b.click(); await t.pg.wait_for_timeout(300)
    return d
async def cont(t, max_rounds=30, answers=None, shot_prefix=None):
    """Everyone clicks Continue / answers until the stack is empty. answers: dict prompt-substring -> how."""
    answers = answers or {}
    seen = []
    for r in range(max_rounds):
        s = await t.st("({n: st.stack.length, passes: st.passes, alive: st.players.map((p,i)=>p.lost?null:i).filter(x=>x!==null)})")
        d = await dec(t)
        if d:
            how = None
            for k, v in answers.items():
                if k in (d['prompt'] or '') or k in (d['title'] or ''): how = v; break
            seen.append(d['prompt']); await answer(t, how); continue
        if not s['n']: break
        clicked = False
        for i in s['alive']:
            if not s['passes'].get(str(i)) and not s['passes'].get(i):
                await t.seat(i)
                b = await t.pg.query_selector('button.btn.big.primary:has-text("Continue")')
                if b: await b.click(); await t.pg.wait_for_timeout(200); clicked = True; break
                else: t.notes.append(f'no Continue button for seat {i}')
        if not clicked: break
    return seen
async def nxt(t):
    a = await t.st("st.turn.active"); await t.seat(a)
    b = await t.pg.query_selector('.topbar button.btn.big.primary, button.btn.big.primary')
    if not b: t.notes.append('no main button'); return False
    lab = await b.inner_text(); await b.click(); await t.pg.wait_for_timeout(250); return lab
async def goto(t, step, answers=None):
    for k in range(25):
        if await t.st("st.turn.step") == step and not await t.st("st.stack.length"): return True
        if await t.st("st.stack.length") or await dec(t): await cont(t, answers=answers); continue
        if await t.st("st.turn.step") == 'attackers' and not await t.st("st.combat && st.combat.declared"):
            await t.click('.combatbar button:has-text("No attack")'); continue
        if await t.st("st.turn.step") == 'blockers':
            for dd in await t.st("window.__bt.E.defenders(st).filter(x=>!st.combat.blocksDone[x])"):
                await t.seat(dd); await t.click('.combatbar button:has-text("No blocks")')
        await nxt(t)
    return False
async def cast_ui(t, iid, pay='auto', opt=None):
    p = await t.st(f"st.cards['{iid}'].owner"); await t.seat(p)
    z = await t.st(f"st.cards['{iid}'].zone")
    if z != 'hand': await t.send({'t': 'move', 'p': p, 'iids': [iid], 'to': 'hand'})
    await t.click(f'.hand [data-iid="{iid}"]', force=True, wait=300)
    ok = await t.menu('Cast')
    if not ok: return False
    if opt: await t.click(f'.cast .seg button:has-text("{opt}")')
    btn = '.actions button:has-text("Pay & cast")' if pay == 'auto' else '.actions button:has-text("pay by hand")'
    e = await t.pg.query_selector(btn)
    if not e or not await e.is_enabled():
        t.notes.append(f'cast: {btn} unavailable for {iid}'); e = await t.pg.query_selector('.actions button:has-text("pay by hand")')
    await e.click(); await t.pg.wait_for_timeout(350); return True
async def put(t, name, p, tapped=False):
    iid = await t.find(name, p)
    if iid is None: t.notes.append('cannot find ' + name); return None
    await t.send({'t': 'move', 'p': p, 'iids': [iid], 'to': 'battlefield', 'ctrl': p, 'tapped': tapped}); return iid
async def attack_ui(t, atk):
    """atk: {iid: defender}"""
    a = await t.st("st.turn.active"); await t.seat(a)
    for iid, d in atk.items():
        await t.click(f'.combatbar .seg button:has-text("{["Joel","Sam","Alex"][d]}")', wait=100)
        await t.card(iid)
    await t.click('.combatbar button:has-text("Attack with")', wait=400)
async def block_ui(t, d, blocks):
    await t.seat(d)
    for b, a in blocks.items():
        await t.card(b); await t.card(a)
    ub = await t.js("JSON.stringify(window.__bt.ui.get().block)")
    if blocks and json.loads(ub) != blocks: t.notes.append(f'block UI state {ub} != wanted {blocks}; toast={await t.text(".toast")}')
    if blocks: await t.click('.combatbar button:has-text("Block with")', wait=400)
    else: await t.click('.combatbar button:has-text("No blocks")', wait=300)
async def keep_all(t):
    for i in range(3): await t.seat(i); await t.click('.overlay.mull button:has-text("Keep")', wait=300)
async def life(t): return await t.st("st.players.map(p=>p.life)")
async def zone(t, iid): return await t.st(f"st.cards['{iid}'] && st.cards['{iid}'].zone")

async def start_first(decks, auto, first=0, tries=10):
    t = await start(decks, auto=auto)
    for k in range(tries):
        f = await t.st("st.first")
        if f == first: break
        # restart through the mulligan screen and deal again
        await t.click('.overlay.mull button:has-text("Restart table")', wait=500)
        b = await t.pg.query_selector('.modal button.primary, .modal button:has-text("Restart")')
        if b: await b.click(); await t.pg.wait_for_timeout(600)
        await t.click('button:has-text("Shuffle up")', wait=1000)
    await keep_all(t)
    return t
async def pass_to(t, who, fresh=True):
    """End turns until it's `who`'s main 1 (on a later turn than now when fresh)."""
    n0 = await t.st("st.turn.n")
    for k in range(14):
        a = await t.st("st.turn.active"); n = await t.st("st.turn.n")
        ok_turn = (n > n0) or not fresh
        if a == who and ok_turn and await t.st("st.turn.step") == 'main1': return True
        if a == who and ok_turn and await t.st("['untap','upkeep','draw'].includes(st.turn.step)"):
            await goto(t, 'main1'); continue
        await goto(t, 'cleanup'); await nxt(t); await cont(t)
    return False
async def check(t, label, cond, detail=''):
    t.results = getattr(t, 'results', [])
    t.results.append((label, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + label + ('' if cond else f'  -- {detail}'))
