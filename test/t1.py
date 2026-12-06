import asyncio, json, sys
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1500,'height':900})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await pg.route('https://cards.scryfall.io/**', lambda r: r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="#556"/></svg>'))
        await pg.goto(URL); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/home/claude/mtg/test/01_lobby.png')
        await pg.click('text=Create'); await pg.wait_for_timeout(800)
        sits = await pg.query_selector_all('text=Sit here')
        for i in range(3):
            btn = (await pg.query_selector_all('text=Sit here'))[0]; await btn.click(); await pg.wait_for_timeout(300)
        await pg.screenshot(path='/home/claude/mtg/test/02_seating.png')
        await pg.click('text=Shuffle up'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/home/claude/mtg/test/03_mull.png')
        print('\n'.join(errs[:30]))
        await b.close()
asyncio.run(main())
