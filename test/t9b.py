import asyncio
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1500,'height':900})
        await pg.route('https://cards.scryfall.io/**', lambda r: r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="#556"/></svg>'))
        await pg.goto(URL); await pg.wait_for_timeout(800); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(800)
        await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
        for i in range(3):
            await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(200)
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1000)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'keep', p:i, bottom:[]}); const st=g.state; const a=st.turn.active; for (const i of st.z[a].hand.slice(0,2)) await g.send({t:'cast',p:a,iid:i});})()"); await pg.wait_for_timeout(800)
        arts = await pg.query_selector_all('.st-item .st-art')
        print('arts', len(arts))
        await arts[1].hover(); await pg.wait_for_timeout(400)
        print(await pg.evaluate("(()=>{const p=window.__bt.ui.get().preview; return p?{iid:p.iid, conn:p.el&&p.el.isConnected, cls:p.el&&p.el.className}:null})()"))
        print('zoom', await pg.evaluate("!!document.querySelector('.zoom')"))
        await pg.mouse.move(700, 400); await pg.wait_for_timeout(100)
        await arts[0].hover(); await pg.wait_for_timeout(400)
        print('zoom2', await pg.evaluate("!!document.querySelector('.zoom')"), await pg.evaluate("(()=>{const p=window.__bt.ui.get().preview; return p?{iid:p.iid, d:!!p.d}:null})()"))
        await b.close()
asyncio.run(main())
