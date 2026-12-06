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
        print('label:', (await pg.inner_text('.auto-toggle'))[:220])
        await pg.click('.auto-toggle input'); await pg.wait_for_timeout(300)
        await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1200)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'keep', p:i, bottom:[]});})()"); await pg.wait_for_timeout(500)
        info = await pg.evaluate("(()=>{const st=window.__bt.getG().state; return {auto: st.auto, decks: st.players.map(p=>p.deck), active: st.turn.active}})()")
        print('game', info)
        if 'Limit Break' not in info['decks']:
            print('no LB seat'); await b.close(); return
        lb = info['decks'].index('Limit Break'); opp = (lb + 1) % 3
        await pg.evaluate(f"window.__bt.ui.set({{hotseat:{lb}}})"); await pg.wait_for_timeout(300)
        # Cloud's Limit Break: mode panel, then target by clicking the table
        await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND}; const st=g.state;
          const oc = st.z[{opp}].library.find(i => st.cards[i].name && /Creature/.test(window.__bt.cardType(st.cards[i])||''));
          await g.send({{t:'move', p:{opp}, iids:[oc], to:'battlefield'}}); await g.send({{t:'tap', p:{opp}, iids:[oc], v:true}}); window.__oc = oc;
          const cl=f("Cloud's Limit Break",{lb},['library','hand']); await g.send({{t:'move', p:{lb}, iids:[cl], to:'hand'}}); await g.send({{t:'cast', p:{lb}, iid:cl}}); }})()""")
        await pg.wait_for_timeout(600)
        print('mode panel:', (await pg.inner_text('.decision'))[:300].replace('\n',' | ') if await pg.query_selector('.decision') else 'none')
        await pg.screenshot(path=OUT+'40_limit_break_modes.png')
        btn = await pg.query_selector('.decision button:has-text("Cross-Slash")')
        if btn: await btn.click(); await pg.wait_for_timeout(200)
        conf = await pg.query_selector('.decision button:has-text("Confirm")')
        if conf: await conf.click(); await pg.wait_for_timeout(400)
        print('target panel:', (await pg.inner_text('.decision'))[:200].replace('\n',' | ') if await pg.query_selector('.decision') else 'none')
        legal = await pg.query_selector_all('.card.legal-tgt'); print('legal targets on table:', len(legal))
        if legal: await legal[0].click(); await pg.wait_for_timeout(200)
        c2 = await pg.query_selector('.decision button:has-text("Confirm targets")')
        if c2: await c2.click(); await pg.wait_for_timeout(300)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'pass', p:i});})()"); await pg.wait_for_timeout(600)
        print('after:', await pg.evaluate("(()=>{const st=window.__bt.getG().state; return {zone: st.cards[window.__oc].zone, stack: st.stack.length, log: st.log.slice(-4).map(l=>l.msg)}})()"))
        # Hojo + equip: reduced cost and the draw trigger; then Clever Concealment phasing tag
        res = await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND}; const st=()=>g.state; const E=window.__bt.E;
          for (const n of ['Professor Hojo','Zack Fair','Summoning Materia']) await g.send({{t:'move', p:{lb}, iids:[f(n,{lb},['library','hand'])], to:'battlefield'}});
          for (let k=0;k<6 && st().stack.length;k++) for (const i of [0,1,2]) await g.send({{t:'pass', p:i}});
          const z=st().bf.find(i=>st().cards[i].name==='Zack Fair'); const sm=st().bf.find(i=>st().cards[i].name==='Summoning Materia');
          const h0=st().z[{lb}].hand.length;
          await g.send({{t:'activate', p:{lb}, iid:sm, text:'Equip {{2}}', tap:false, equip:true, target:z}});
          for (let k=0;k<6 && st().stack.length;k++) for (const i of [0,1,2]) await g.send({{t:'pass', p:i}});
          return {{ attached: st().cards[sm].attachedTo===z, drew: st().z[{lb}].hand.length-h0, log: st().log.slice(-5).map(l=>l.msg) }}; }})()""")
        print('hojo/equip:', json.dumps(res))
        await pg.evaluate(f"""(async()=>{{ const g=window.__bt.getG(); const f={JS_FIND}; const st=()=>g.state;
          const cc=f('Clever Concealment',{lb},['library','hand']); await g.send({{t:'move', p:{lb}, iids:[cc], to:'hand'}}); await g.send({{t:'cast', p:{lb}, iid:cc}}); }})()""")
        await pg.wait_for_timeout(500)
        chips = await pg.query_selector_all('.decision .dp-card')
        legal = await pg.query_selector_all('.card.legal-tgt'); print('concealment legal:', len(legal))
        z = await pg.query_selector('.card.legal-tgt')
        for c in legal[:1]: await c.click(force=True); await pg.wait_for_timeout(150)
        c2 = await pg.query_selector('.decision button:has-text("Confirm targets")')
        if c2: await c2.click(); await pg.wait_for_timeout(300)
        await pg.evaluate("(async()=>{const g=window.__bt.getG(); for (const i of [0,1,2]) await g.send({t:'pass', p:i});})()"); await pg.wait_for_timeout(600)
        tags = [await t.inner_text() for t in await pg.query_selector_all('.pl-tag')]
        print('phased tag:', [t for t in tags if 'Phased' in t])
        await pg.screenshot(path=OUT+'41_phased.png')
        print('ERRORS:', '\n'.join(errs[:20]))
        await b.close()
asyncio.run(main())
