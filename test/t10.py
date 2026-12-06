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
        await pg.screenshot(path=OUT+'20_seating_auto.png')
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'keep', p:i, bottom:[]});})()"); await pg.wait_for_timeout(500)
        info = await pg.evaluate("(()=>{const st=window.__bt.getG().state; return {auto: st.auto, decks: st.players.map(p=>p.deck), active: st.turn.active, me: window.__bt.getG().mySeat()}})()")
        print('game', info)
        cb = info['decks'].index('Counter Blitz'); other = (cb + 1) % 3
        await pg.evaluate(f"window.__bt.ui.set({{hotseat:{cb}}})"); await pg.wait_for_timeout(300)
        # put cards onto the battlefield for the Counter Blitz player
        await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND};
          for (const n of ['Hardened Scales','Gyre Sage']) await g.send({{t:'move', p:{cb}, iids:[f(n,{cb},['library','hand'])], to:'battlefield'}});
          const opp = f('Bastion Protector',{other},['library','hand']) || f('Helitrooper',{other},['library','hand']) || f('Morbid Opportunist',{other},['library','hand']);
          if (opp) await g.send({{t:'move', p:{other}, iids:[opp], to:'battlefield'}});
          const pat = f('Generous Patron',{cb},['library','hand']); await g.send({{t:'move', p:{cb}, iids:[pat], to:'hand'}}); await g.send({{t:'cast', p:{cb}, iid:pat}});
          for (const i of [0,1,2]) await g.send({{t:'pass', p:i}});
        }})()""")
        await pg.wait_for_timeout(800)
        print('decision visible:', await pg.is_visible('.decision.dp-mine'), await pg.inner_text('.decision') if await pg.query_selector('.decision') else '')
        await pg.screenshot(path=OUT+'21_targets.png')
        # click two creatures in the panel
        chips = await pg.query_selector_all('.decision .dp-card')
        print('target chips:', len(chips))
        for c in chips[:2]: await c.click(); await pg.wait_for_timeout(150)
        await pg.click('.decision button:has-text("Confirm targets")'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=OUT+'22_after_targets.png')
        # resolve everything left (evolve etc.)
        for k in range(6):
            dec = await pg.evaluate("(()=>{const d=window.__bt.A && null; return null})()")
            await pg.evaluate("(async()=>{const g=window.__bt.getG(); if (g.state.stack.length) for (const i of [0,1,2]) await g.send({t:'pass', p:i});})()"); await pg.wait_for_timeout(300)
            if await pg.is_visible('.decision.dp-mine'):
                btn = await pg.query_selector('.decision .btn.primary:not([disabled])')
                if btn: await btn.click(); await pg.wait_for_timeout(300)
        st = await pg.evaluate(f"""(()=>{{const st=window.__bt.getG().state; return {{stack: st.stack.length, bf: st.bf.map(i=>st.cards[i]).map(c=>c.name+' '+JSON.stringify(c.counters)), log: st.log.slice(-8).map(l=>l.msg)}}}})()""")
        print(json.dumps(st, indent=1))
        # Path to Exile with opponent's yes/no, chosen by clicking the table
        await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND}; const pe=f('Path to Exile',{cb},['library','hand']); await g.send({{t:'move', p:{cb}, iids:[pe], to:'hand'}}); await g.send({{t:'cast', p:{cb}, iid:pe}}); }})()""")
        await pg.wait_for_timeout(500)
        print('path decision:', await pg.inner_text('.decision') if await pg.query_selector('.decision') else 'none')
        legal = await pg.query_selector_all('.card.legal-tgt')
        print('legal targets highlighted on table:', len(legal))
        oppcard = await pg.query_selector(f'.seat .card.legal-tgt')
        if oppcard: await oppcard.click(); await pg.wait_for_timeout(200)
        await pg.screenshot(path=OUT+'23_path_target.png')
        await pg.click('.decision button:has-text("Confirm targets")'); await pg.wait_for_timeout(300)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'pass', p:i});})()"); await pg.wait_for_timeout(500)
        print('waiting text:', await pg.inner_text('.decision') if await pg.query_selector('.decision') else 'none')
        await pg.evaluate(f"window.__bt.ui.set({{hotseat:{other}}})"); await pg.wait_for_timeout(300)
        await pg.screenshot(path=OUT+'24_opp_yesno.png')
        await pg.click('.decision button:has-text("Yes")'); await pg.wait_for_timeout(400)
        print('search panel:', (await pg.inner_text('.decision'))[:200] if await pg.query_selector('.decision') else 'none')
        c = await pg.query_selector('.decision .dp-card')
        if c: await c.click(); await pg.wait_for_timeout(400)
        st = await pg.evaluate("(()=>{const st=window.__bt.getG().state; return {stack: st.stack.length, decision: !!st.decision, log: st.log.slice(-6).map(l=>l.msg)}})()")
        print(json.dumps(st, indent=1))
        print('ERRORS:', '\n'.join(errs[:20]))
        await b.close()
asyncio.run(main())
