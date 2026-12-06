import asyncio
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1600,'height':920})
        errs=[]
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto(URL); await pg.evaluate("localStorage.clear()"); await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.click('text=Create'); await pg.wait_for_timeout(400)
        for i in range(3):
            await (await pg.query_selector_all('text=Sit here'))[0].click(); await pg.wait_for_timeout(200)
        await pg.click('text=Shuffle up'); await pg.wait_for_timeout(1000)
        for i in range(3):
            await pg.evaluate(f"__bt.ui.set({{hotseat:{i}}})"); await pg.wait_for_timeout(150)
            await pg.click('.mull-box button:has-text("Keep")'); await pg.wait_for_timeout(200)
        a = await pg.evaluate("__bt.getG().state.turn.active"); await pg.evaluate(f"__bt.ui.set({{hotseat:{a}}})"); await pg.wait_for_timeout(300)
        print('playable in hand:', await pg.eval_on_selector_all('.hand .card.playable', 'e=>e.length'))
        # play a land via menu
        el = await pg.query_selector('.hand .card.playable'); await el.click(); await pg.wait_for_timeout(150)
        await pg.click('.menu .menu-item.primary'); await pg.wait_for_timeout(300)
        await pg.click('.tb-right button:has-text("Next: Combat")'); await pg.wait_for_timeout(300)
        n1 = await pg.evaluate("__bt.getG().actions.length")
        await pg.click('.tb-right button:has-text("Undo")'); await pg.wait_for_timeout(400)
        n2 = await pg.evaluate("__bt.getG().actions.length"); print('undo', n1, '->', n2, await pg.evaluate("__bt.getG().state.turn.step"))
        await pg.click('.tb-right button:has-text("Rewind")'); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/home/claude/mtg/test/30_rewind.png')
        await pg.click('.modal button:has-text("Rewind the whole turn")'); await pg.wait_for_timeout(400)
        print('after rewind actions', await pg.evaluate("__bt.getG().actions.length"), 'hand', await pg.evaluate(f"__bt.getG().state.z[{a}].hand.length"))
        await pg.click('.tb-right button:has-text("Judge")'); await pg.wait_for_timeout(300)
        await pg.fill('.judge textarea', 'Can Terra attack the turn she comes in?'); await pg.click('.judge button:has-text("Ask")'); await pg.wait_for_timeout(1500)
        print('judge:', (await pg.inner_text('.judge-b'))[:300])
        await pg.screenshot(path='/home/claude/mtg/test/31_judge.png')
        print('summary sample:', (await pg.evaluate("import('/app.js').then(()=>1).catch(()=>0)")))
        print('ERR', errs[:10])
        await b.close()
asyncio.run(main())
