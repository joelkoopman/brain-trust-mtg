import asyncio
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1600,'height':920})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await pg.goto(URL); await pg.evaluate("localStorage.clear()"); await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.click('text=Create'); await pg.wait_for_timeout(500)
        for i in range(3):
            await (await pg.query_selector_all('text=Sit here'))[0].click(); await pg.wait_for_timeout(250)
        await pg.click('text=Shuffle up'); await pg.wait_for_timeout(1200)
        S="(()=>{const g=__bt.getG(); const s=g.state; return {seat:g.mySeat(), hs:__bt.ui.get().hotseat, actions:g.actions.map(a=>a.t+':'+a.p), players:s.players.map(p=>[p.kept,p.mull])}})()"
        print(await pg.evaluate(S))
        await pg.click('.mull-box >> text=Keep'); await pg.wait_for_timeout(500)
        print(await pg.evaluate(S))
        await pg.evaluate("__bt.ui.set({hotseat:1})"); await pg.wait_for_timeout(300)
        print(await pg.evaluate(S))
        print(await pg.inner_text('.mull-box'))
        print(errs)
        await b.close()
asyncio.run(main())
