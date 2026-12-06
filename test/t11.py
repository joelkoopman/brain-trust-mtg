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
        info = await pg.evaluate("(()=>{const st=window.__bt.getG().state; return {auto: st.auto, decks: st.players.map(p=>p.deck)}})()")
        print('game', info)
        if 'Revival Trance' not in info['decks']: print('no RT deck seated; decks', info['decks']); await b.close(); return
        rt = info['decks'].index('Revival Trance')
        await pg.evaluate(f"window.__bt.ui.set({{hotseat:{rt}}})"); await pg.wait_for_timeout(300)
        # Reanimate: put Sun Titan in graveyard, cast Reanimate
        await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND};
          await g.send({{t:'move', p:{rt}, iids:[f('Sun Titan',{rt},['library','hand'])], to:'graveyard'}});
          await g.send({{t:'move', p:{rt}, iids:[f("Stitcher's Supplier",{rt},['library','hand'])], to:'graveyard'}});
          const r=f('Reanimate',{rt},['library','hand']); await g.send({{t:'move', p:{rt}, iids:[r], to:'hand'}}); await g.send({{t:'cast', p:{rt}, iid:r}}); }})()""")
        await pg.wait_for_timeout(600)
        print('reanimate panel:', (await pg.inner_text('.decision'))[:200] if await pg.query_selector('.decision') else 'none')
        chips = await pg.query_selector_all('.decision .dp-card')
        print('graveyard chips:', len(chips))
        await pg.screenshot(path=OUT+'30_reanimate_targets.png')
        for c in chips:
            if 'Sun Titan' in (await c.inner_text() or '') or 'Sun Titan' in (await c.get_attribute('title') or ''): await c.click(); break
        else:
            if chips: await chips[0].click()
        await pg.wait_for_timeout(200)
        await pg.click('.decision button:has-text("Confirm targets")'); await pg.wait_for_timeout(300)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'pass', p:i});})()"); await pg.wait_for_timeout(600)
        print('after reanimate panel:', (await pg.inner_text('.decision'))[:200] if await pg.query_selector('.decision') else 'none')
        await pg.screenshot(path=OUT+'31_sun_titan_etb.png')
        # Sun Titan etb optional target: pick the Supplier chip
        chips = await pg.query_selector_all('.decision .dp-card')
        if chips: await chips[0].click(); await pg.wait_for_timeout(200); await pg.click('.decision button:has-text("Confirm targets")'); await pg.wait_for_timeout(300)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (let k=0;k<4;k++) if (g.state.stack.length && !g.state.decision) for (const i of [0,1,2]) await g.send({t:'pass', p:i});})()"); await pg.wait_for_timeout(600)
        # Snort: each player yes/no, switching hotseat as asked
        await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND}; const s=f('Snort',{rt},['library','hand']); await g.send({{t:'move', p:{rt}, iids:[s], to:'hand'}}); await g.send({{t:'cast', p:{rt}, iid:s}}); for (const i of [0,1,2]) await g.send({{t:'pass', p:i}}); }})()""")
        await pg.wait_for_timeout(500)
        for k in range(3):
            who = await pg.evaluate("(()=>{const d=window.__bt.getG().state.decision; return d ? d.who : null})()")
            if who is None: break
            await pg.evaluate(f"window.__bt.ui.set({{hotseat:{who}}})"); await pg.wait_for_timeout(250)
            txt = (await pg.inner_text('.decision'))[:120] if await pg.query_selector('.decision') else 'none'
            print('snort ask seat', who, ':', txt.replace('\n',' | '))
            await pg.click('.decision button:has-text("Yes")' if k < 2 else '.decision button:has-text("No")'); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'32_after_snort.png')
        st = await pg.evaluate("(()=>{const st=window.__bt.getG().state; return {stack: st.stack.length, decision: !!st.decision, life: st.players.map(p=>p.life), hands: Object.values(st.z).map(z=>z.hand.length), bf: st.bf.map(i=>st.cards[i].name), log: st.log.slice(-10).map(l=>l.msg)}})()")
        print(json.dumps(st, indent=1))
        print('ERRORS:', '\n'.join(errs[:20]))
        await b.close()
asyncio.run(main())
