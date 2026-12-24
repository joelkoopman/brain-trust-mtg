# The attack/block bar sits on top of the tips line, at the moment the attack and block tips matter.
import asyncio, os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import drv; from drv import *
async def main():
    p = await drv.async_playwright().start(); b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for W, H in ((1280, 720), (1440, 900), (1920, 1080)):
        ctx = await b.new_context(viewport={'width': W, 'height': H}); pg = await ctx.new_page(); t = T(pg); await pg.goto(drv.URL); await pg.wait_for_timeout(700)
        await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(300)
        await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(100)
        for _ in range(2): await (await pg.query_selector_all('button:has-text("Computer player")'))[0].click(); await pg.wait_for_timeout(120)
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(700); await pg.evaluate("window.__bt.getG().pauseBots('test')")
        for i in range(3):
            if not await t.st(f"st.players[{i}].kept"): await t.send({'t': 'keep', 'p': i, 'bottom': []})
        for k in range(60):
            if await t.st("st.turn.active === 0 && st.turn.step === 'main1' && !st.stack.length"): break
            d = await dec(t)
            if d: await answer(t); await t.seat(0); continue
            if await t.st('st.stack.length'): await t.send({'t': 'forceResolve', 'p': 0}); continue
            await t.send({'t': 'next', 'p': await t.st('st.turn.active')})
        iid = await t.find('Grateful Apparition', 0) or await t.find('Sunscorch Regent', 0)
        await t.send({'t': 'move', 'p': 0, 'iids': [iid], 'to': 'battlefield'}); await t.send({'t': 'mod', 'p': 0, 'iid': iid, 'pw': 3, 'tg': 3, 'kw': ['haste'], 'until': 'perm'}); await t.send({'t': 'setLife', 'p': 0, 'target': 1, 'v': 2}); await t.send({'t': 'setLife', 'p': 0, 'target': 2, 'v': 3})
        await t.send({'t': 'toStep', 'p': 0, 'step': 'attackers'}); await pg.wait_for_timeout(900)
        r = await pg.evaluate("""() => { const q = s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }; const tp = document.querySelector('.tip-t'); if (!tp) return 'no tip'; const r = tp.getBoundingClientRect(); let hid = 0, n = 0; for (let x = r.left + 2; x < r.right; x += 6) { n++; const e = document.elementFromPoint(x, r.top + r.height / 2); if (!e || !e.closest('.tip')) hid++; } const x = document.querySelector('.tip .iconbtn').getBoundingClientRect(); const cx = document.elementFromPoint(x.left + 9, x.top + 9); return { bar: q('.combatbar'), tip: q('.tip'), coveredPct: Math.round(100 * hid / n), closeButtonCovered: !cx.closest('.tip') }; }""")
        print(W, json.dumps(r), '|', (await t.text('.tip-t'))); await t.shot(f'tip_hidden_{W}'); await ctx.close()
    await b.close(); await p.stop()
asyncio.run(main())
