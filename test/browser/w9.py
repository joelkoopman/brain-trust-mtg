import asyncio, json, sys
import drv
from drv import *
P = lambda *a: (print(*a), sys.stdout.flush())
async def main():
    p = await drv.async_playwright().start()
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for W, H in [(1280, 800), (1440, 900)]:
        ctx = await b.new_context(viewport={'width': W, 'height': H}); pg = await ctx.new_page()
        t = T(pg); t.p = p; t.b = b
        pg.on('pageerror', lambda e: t.errs.append('PAGEERROR ' + str(e)))
        await pg.goto(drv.URL); await pg.wait_for_timeout(700); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(900)
        await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
        for k in range(2): await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(200)
        await (await pg.query_selector_all('button:has-text("Computer player")'))[0].click(); await pg.wait_for_timeout(200)
        await (await pg.query_selector_all('button:has-text("Computer player")'))[0].click(); await pg.wait_for_timeout(200)
        await pg.click('label:has-text("Planechase") input'); await pg.wait_for_timeout(200)
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1500)
        for k in range(4):
            if await pg.query_selector('.overlay.mull button:has-text("Keep")'): await t.click('.overlay.mull button:has-text("Keep")', wait=500)
        await pg.wait_for_timeout(2500)
        # measure phase labels overlap
        ov = await t.js("""(() => { const els = [...document.querySelectorAll('.phases button, .phase button, .steps button, .pb button')]; const r = els.map(e => [e.textContent.trim(), e.getBoundingClientRect()]); const bad = []; for (let i = 1; i < r.length; i++) if (r[i][1].left < r[i-1][1].right - 1 && Math.abs(r[i][1].top - r[i-1][1].top) < 4) bad.push(r[i-1][0] + '/' + r[i][0]); return [els.length, bad]; })()""")
        P(W, 'phase buttons/overlaps', ov)
        await t.shot(f'w9_{W}')
        await ctx.close()
    P('errors', t.errs[:3])
    await b.close(); await p.stop()
asyncio.run(main())
