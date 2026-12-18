import asyncio, json, sys, time
import drv
from drv import *
P = lambda *a: (print(*a), sys.stdout.flush())
async def main():
    p = await drv.async_playwright().start()
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': 1600, 'height': 950}); pg = await ctx.new_page()
    t = T(pg); t.p = p; t.b = b
    pg.on('console', lambda m: t.errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: t.errs.append('PAGEERROR ' + str(e)))
    await pg.goto(drv.URL); await pg.wait_for_timeout(700); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
    await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(200)
    await (await pg.query_selector_all('button:has-text("Computer player")'))[0].click(); await pg.wait_for_timeout(250)
    await (await pg.query_selector_all('button:has-text("Computer player")'))[0].click(); await pg.wait_for_timeout(250)
    cards = await pg.query_selector_all('.seat-card.filled')
    for card, d in zip(cards, ['Limit Break', 'Necron Dynasties', 'Forces of the Imperium']):
        sel = await card.query_selector('select'); await sel.select_option(d); await pg.wait_for_timeout(200)
    await pg.click('label:has-text("Planechase") input'); await pg.wait_for_timeout(300)
    await t.shot('w8_seating')
    await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1500)
    await t.click('.overlay.mull button:has-text("Keep")', wait=600)
    for k in range(20):
        if await t.st("st.phase") == 'play': break
        await pg.wait_for_timeout(500)
    plane = await t.st("st.cards[st.planes.cur].name")
    await check(t, 'A plane is face up when the game starts', bool(plane), plane)
    await check(t, 'The plane band shows its name', await t.js(f"!!document.querySelector('.planebar') && document.querySelector('.planebar .pb-name b').textContent === {json.dumps(plane)}"))
    # get Joel to his main phase
    for k in range(200):
        s = await t.st("({a: st.turn.active, step: st.turn.step, stack: st.stack.length, d: (window.__bt.A.currentDecision(st)||{}).who})")
        if s['d'] == 0: await answer(t); continue
        if s['a'] == 0 and s['step'] == 'main1' and not s['stack'] and s['d'] is None: break
        if s['a'] == 0 and not s['stack'] and s['d'] is None: await t.send({'t': 'next', 'p': 0}); await pg.wait_for_timeout(150); continue
        if s['stack'] and not await t.st("!!st.passes[0]"): await t.send({'t': 'pass', 'p': 0}); await pg.wait_for_timeout(150); continue
        if s['step'] == 'blockers' and await t.st("st.combat && window.__bt.E.defenders(st).includes(0) && !st.combat.blocksDone[0]"): await t.send({'t': 'declareBlockers', 'p': 0, 'blocks': {}}); await pg.wait_for_timeout(150); continue
        await pg.wait_for_timeout(300)
    P('turn', await t.st("st.turn.n"), 'active', await t.st("st.turn.active"), await t.st("st.turn.step"))
    btn = await t.js("(document.querySelector('.pb-btn')||{}).textContent || ''")
    await check(t, 'Roll button offers a free roll on your main phase', 'free' in btn, btn)
    await t.shot('w8_planebar')
    # hover the plane art: a landscape zoom
    await pg.hover('.pb-art'); await pg.wait_for_timeout(400)
    z = await t.js("(() => { const z = document.querySelector('.zoom.plane'); if (!z) return null; const r = z.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })()")
    await t.shot('w8_plane_zoom')
    await check(t, 'Hovering the plane shows it large', z is not None and z[0] > 300, z)
    await pg.mouse.move(800, 900); await pg.wait_for_timeout(200)
    s0 = await t.st("st.planes.last ? st.planes.last.seq : -1")
    await t.click('.pb-btn', wait=700)
    last = await t.st("st.planes.last"); tn = await t.st("st.turn.n")
    await check(t, 'Clicking rolls the planar die', last and last['seq'] != s0 and last['by'] == 0 and last['turn'] == tn and last['cost'] == 0, (s0, last))
    await check(t, 'The result shows in the band', await t.js("!!document.querySelector('.pb-last')"), await t.js("(document.querySelector('.pb-last')||{}).textContent"))
    for k in range(10):
        if await t.st("(window.__bt.A.currentDecision(st)||{}).who") == 0: await answer(t); continue
        if await t.st("st.stack.length") and not await t.st("!!st.passes[0]"): await t.send({'t': 'pass', 'p': 0}); await pg.wait_for_timeout(200); continue
        break
    await pg.wait_for_timeout(500)
    btn2 = await t.js("(document.querySelector('.pb-btn')||{}).textContent || ''")
    dis = await t.js("!!(document.querySelector('.pb-btn')||{}).disabled")
    lands = await t.st("st.bf.filter(i => st.cards[i].ctrl === 0 && !st.cards[i].tapped && /Land/.test(window.__bt.cardType(st.cards[i]))).length")
    await check(t, 'Next roll costs {1} (and is greyed out without mana)', 'pay' in btn2 and (dis == (lands == 0)), (btn2, dis, lands))
    await t.shot('w8_after_roll')
    P('log', '\n'.join((await t.log(12))))
    P('errors', t.errs[:5])
    await check(t, 'No console errors', not t.errs, t.errs[:3])
    await b.close(); await p.stop()
asyncio.run(main())
