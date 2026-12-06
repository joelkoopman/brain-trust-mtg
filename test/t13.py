import asyncio, json
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
OUT='/home/claude/mtg/test/'
JS_FIND = """(name, p, zones) => { const st = window.__bt.getG().state; for (const z of zones) for (const i of st.z[p][z]) if (st.cards[i].name === name) return i; return null; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1500,'height':900})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await pg.route('https://cards.scryfall.io/**', lambda r: r.fulfill(status=200, content_type='image/svg+xml', body='<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="488" height="680" fill="#556"/></svg>'))
        await pg.goto(URL); await pg.wait_for_timeout(800); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(1000)
        await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(600)
        for i in range(3):
            await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(200)
        await pg.click('.auto-toggle input'); await pg.wait_for_timeout(300)
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'keep', p:i, bottom:[]});})()"); await pg.wait_for_timeout(500)
        decks = await pg.evaluate("window.__bt.getG().state.players.map(p=>p.deck)")
        print('decks', decks)
        if 'Limit Break' not in decks: print('no LB'); await b.close(); return
        lb = decks.index('Limit Break')
        await pg.evaluate(f"window.__bt.ui.set({{hotseat:{lb}}})"); await pg.wait_for_timeout(300)
        cc = await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND};
          for (const n of ['Zack Fair','Bastion Protector']) await g.send({{t:'move', p:{lb}, iids:[f(n,{lb},['library','hand'])], to:'battlefield'}});
          for (let k=0;k<6 && g.state.stack.length;k++) for (const i of [0,1,2]) await g.send({{t:'pass', p:i}});
          const cc=f('Clever Concealment',{lb},['library','hand']); await g.send({{t:'move', p:{lb}, iids:[cc], to:'hand'}}); return cc; }})()""")
        await pg.wait_for_timeout(400)
        await pg.click(f'.hand [data-iid="{cc}"]'); await pg.wait_for_timeout(300)
        item = await pg.query_selector('.menu button:has-text("Cast")') or await pg.query_selector('.menu :text("Cast")')
        if item: await item.click(); await pg.wait_for_timeout(400)
        print('helpers:', (await pg.inner_text('.helpers'))[:200].replace('\n',' | ') if await pg.query_selector('.helpers') else 'none')
        chips = await pg.query_selector_all('.helper-list .chip')
        for c in chips[:2]: await c.click(); await pg.wait_for_timeout(150)
        print('costline:', await pg.inner_text('.costline') if await pg.query_selector('.costline') else '', '| pay:', (await pg.inner_text('.paybox'))[:150] if await pg.query_selector('.paybox') else '')
        await pg.screenshot(path=OUT+'42_convoke.png')
        btn = await pg.query_selector('.actions button:has-text("Cast, I\'ll pay by hand")')
        if btn: await btn.click(); await pg.wait_for_timeout(500)
        st = await pg.evaluate(f"(()=>{{const st=window.__bt.getG().state; return {{tapped: st.bf.filter(i=>st.cards[i].ctrl==={lb} && st.cards[i].tapped).map(i=>st.cards[i].name), stack: st.stack.map(s=>s.src), log: st.log.slice(-4).map(l=>l.msg)}}}})()")
        print(json.dumps(st))
        print('ERRORS:', '\n'.join(errs[:20]))
        await b.close()
asyncio.run(main())
