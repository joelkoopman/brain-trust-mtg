import asyncio, json, sys
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
OUT='/home/claude/mtg/test/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1500,'height':900})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.route('https://cards.scryfall.io/**', lambda r: r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="#556"/><text x="40" y="80" font-size="40" fill="#fff">CARD</text></svg>'))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(1200)
        async def newtable():
            await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(700)
            for i in range(3):
                await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(250)
            await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
        await newtable()
        # 1. mulligan zoom
        cards = await pg.query_selector_all('.mull-card')
        await cards[2].hover(); await pg.wait_for_timeout(350)
        z = await pg.evaluate("(()=>{const z=document.querySelector('.zoom'); if(!z) return null; const r=z.getBoundingClientRect(); return {w:r.width,h:r.height,z:getComputedStyle(z).zIndex}})()")
        print('mulligan zoom:', z)
        await pg.screenshot(path=OUT+'09_mull_zoom.png')
        # topbar still reachable during mulligans
        print('undo visible in mulligan:', await pg.is_visible('button:has-text("Undo")'))
        # keep all
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'keep', p:i, bottom:[]});})()"); await pg.wait_for_timeout(800)
        # 2. stack: cast two cards for the active player
        info = await pg.evaluate("""(async()=>{const g=window.__bt.getG(); const st=g.state; const a=st.turn.active; const h=st.z[a].hand.filter(i=>!/Land/.test(st.cards[i].name)&&!/Land/.test((window.__bt.def?window.__bt.def(st.cards[i]):{}).type||'')); 
          const ids=st.z[a].hand.slice(0,7); let n=0; for (const i of ids){ const c=st.cards[i]; if(n<2){ await g.send({t:'cast', p:a, iid:i}); n++; } }
          return {a, me:g.mySeat(), stack:g.state.stack.length};})()""")
        print('cast:', info); await pg.wait_for_timeout(700)
        print('stack centered items:', len(await pg.query_selector_all('.stack.centered .st-item')))
        await pg.screenshot(path=OUT+'10_stack_center.png')
        arts = await pg.query_selector_all('.st-item .st-art')
        await arts[1].hover(); await pg.wait_for_timeout(300)
        print('stack zoom:', await pg.evaluate("!!document.querySelector('.zoom')"), await pg.evaluate("(()=>{const p=window.__bt.ui.get(); return {pv: p.preview?{iid:p.preview.iid, conn:p.preview.el&&p.preview.el.isConnected}:null, drag:p.dragging}})()"))
        await pg.mouse.move(5,5)
        await pg.click('button:has-text("Move to side")'); await pg.wait_for_timeout(300)
        print('stack docked items:', len(await pg.query_selector_all('.stack.docked .st-item')))
        await pg.screenshot(path=OUT+'11_stack_side.png')
        await pg.click('button:has-text("Center")'); await pg.wait_for_timeout(200)
        # resolve both
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for(let k=0;k<6;k++){ for (const i of [0,1,2]) await g.send({t:'pass', p:i}); }})()"); await pg.wait_for_timeout(700)
        print('stack after passes:', await pg.evaluate("window.__bt.getG().state.stack.length"))
        # 3. hand drag reorder (my seat)
        before = await pg.evaluate("[...document.querySelectorAll('.hand .card')].map(e=>e.dataset.iid)")
        slots = await pg.query_selector_all('.hand .hslot')
        await pg.drag_and_drop('.hand .hslot:nth-child(1)', '.hand .hslot:nth-child(4)', target_position={'x':60,'y':40})
        await pg.wait_for_timeout(400)
        after = await pg.evaluate("[...document.querySelectorAll('.hand .card')].map(e=>e.dataset.iid)")
        print('hand before', before); print('hand after ', after)
        # 4. battlefield drag reorder: put three hand cards on battlefield for me
        me = await pg.evaluate("window.__bt.getG().mySeat()")
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); const me=g.mySeat(); const st=g.state; const lands=st.z[me].library.filter(i=>/Land/.test(window.__bt.cardType(st.cards[i]))).slice(0,3); await g.send({t:'move', p:me, iids:lands, to:'battlefield'});})()")
        await pg.wait_for_timeout(500)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for(let k=0;k<6;k++){ if(!g.state.stack.length) break; await g.send({t:'forceResolve', p:0}); }})()"); await pg.wait_for_timeout(500)
        bfb = await pg.evaluate("[...document.querySelectorAll('.seat.me .r-lands .card')].map(e=>e.dataset.iid)")
        if len(bfb) >= 2:
            await pg.drag_and_drop('.seat.me .r-lands .host:nth-child(1)', '.seat.me .r-lands .host:nth-child(%d)' % len(bfb), target_position={'x':70,'y':30})
            await pg.wait_for_timeout(400)
        bfa = await pg.evaluate("[...document.querySelectorAll('.seat.me .r-lands .card')].map(e=>e.dataset.iid)")
        print('lands before', bfb); print('lands after ', bfa)
        # battlefield zoom
        c = await pg.query_selector('.seat.me .r-lands .card')
        if c:
            await c.hover(); await pg.wait_for_timeout(300); print('bf zoom:', await pg.evaluate("!!document.querySelector('.zoom')"))
            await pg.screenshot(path=OUT+'12_bf_zoom.png')
        # 5. restart table
        await pg.click('.topbar .iconbtn[title="Game menu"]'); await pg.wait_for_timeout(200)
        await pg.click('text=Restart this table'); await pg.wait_for_timeout(200)
        await pg.click('.modal button:has-text("Restart")'); await pg.wait_for_timeout(1200)
        print('back at seating:', await pg.is_visible('button:has-text("Shuffle up")'))
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
        print('mulligan again:', await pg.is_visible('.mull-box'))
        # 6. cancel game from mulligan screen
        await pg.click('.mull-cancel button:has-text("Cancel game")'); await pg.wait_for_timeout(200)
        await pg.click('.modal button:has-text("Cancel game")'); await pg.wait_for_timeout(1200)
        print('in lobby:', await pg.is_visible('text=Start a table'), 'tables:', len(await pg.query_selector_all('.game-row')))
        # 7. lobby delete of a playing table
        await newtable()
        await pg.goto(URL); await pg.wait_for_timeout(1000)
        rows = await pg.query_selector_all('.game-row'); print('tables before delete:', len(rows))
        await pg.click('.game-row button:has-text("Delete")'); await pg.wait_for_timeout(800)
        print('tables after delete:', len(await pg.query_selector_all('.game-row')))
        print('ERRORS:', '\n'.join(errs[:20]))
        await b.close()
asyncio.run(main())
