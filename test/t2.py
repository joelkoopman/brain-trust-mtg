import asyncio, json, sys
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
SHOT='/home/claude/mtg/test/'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width':1600,'height':920})
        errs=[]
        pg.on('console', lambda m: errs.append(m.type+': '+m.text) if m.type in ('error',) else None)
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.evaluate("localStorage.clear()"); await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.click('text=Create'); await pg.wait_for_timeout(500)
        for i in range(3):
            await (await pg.query_selector_all('text=Sit here'))[0].click(); await pg.wait_for_timeout(250)
        await pg.click('text=Shuffle up'); await pg.wait_for_timeout(1200)
        async def seat(i): await pg.evaluate(f"__bt.ui.set({{hotseat:{i}}})"); await pg.wait_for_timeout(150)
        async def S(): return await pg.evaluate("(()=>{const s=__bt.getG().state; return {phase:s.phase, turn:s.turn, stack:s.stack.length, passes:s.passes, players:s.players.map(p=>({life:p.life,kept:p.kept,lost:p.lost})), log:s.log.slice(-6).map(l=>l.msg)}})()")
        # mulligan: seat 1 mulligans once then keeps
        for i in range(3):
            await seat(i)
            if i==1:
                await pg.click('.mull-box button:has-text("Mulligan")'); await pg.wait_for_timeout(300)
            await pg.click('.mull-box button:has-text("Keep")'); await pg.wait_for_timeout(300)
        st=await S(); print('after mull', st['phase'], st['turn'])
        await pg.screenshot(path=SHOT+'10_table.png')
        async def pass_all():
            for _ in range(12):
                s=await S()
                if not s['stack']: return
                for i in range(3):
                    if not s['passes'].get(str(i)) and not s['players'][i]['lost']:
                        await seat(i); await pg.keyboard.press('Space'); await pg.wait_for_timeout(120)
        async def act_turn(n):
            s=await S(); a=s['turn']['active']; await seat(a)
            # play a land
            land = await pg.evaluate(f"(()=>{{const s=__bt.getG().state; return s.z[{a}].hand.find(i=>/Land/.test((window.__db=window.__db||null, s.cards[i]) && document && true) && /Land/.test(JSON.stringify(s.cards[i].name)) )}})()")
            ids = await pg.evaluate(f"(()=>{{const g=__bt.getG(); const s=g.state; return s.z[{a}].hand.map(i=>[i, s.cards[i].name])}})()")
            db = await pg.evaluate("fetch('carddb.json').then(r=>r.json()).then(d=>Object.fromEntries(Object.entries(d.cards).map(([k,v])=>[k,[v.type,v.cmc]])))")
            lands=[i for i,nm in ids if 'Land' in db[nm][0]]
            if lands:
                await pg.click(f'.hand .card[data-iid="{lands[0]}"]'); await pg.wait_for_timeout(150)
                await pg.click('.menu >> text=Play land'); await pg.wait_for_timeout(250)
            # try to cast cheapest spell
            spells=sorted([(db[nm][1],i,nm) for i,nm in ids if 'Land' not in db[nm][0]])
            for cmc,i,nm in spells[:3]:
                await pg.click(f'.hand .card[data-iid="{i}"]'); await pg.wait_for_timeout(150)
                await pg.click('.menu >> text=Cast…'); await pg.wait_for_timeout(250)
                btn=await pg.query_selector('.modal >> text=Pay & cast')
                if btn and await btn.is_enabled():
                    await btn.click(); await pg.wait_for_timeout(300); print(f'  {a} casts {nm}')
                    if n==3: await pg.screenshot(path=SHOT+'11_stack.png')
                    await pass_all(); break
                else:
                    await pg.click('.modal >> text=Cancel'); await pg.wait_for_timeout(100)
            await pass_all()
            s=await S()
            if s['turn']['n']>=7:
                await seat(a)
                await pg.click('.tb-right button:has-text("Combat")'); await pg.wait_for_timeout(300); await pass_all()
                cre = await pg.evaluate(f"(()=>{{const s=__bt.getG().state; return s.bf.filter(i=>{{const c=s.cards[i]; return c.ctrl==={a} && !c.tapped && !c.sick}})}})()")
                for c in cre:
                    el=await pg.query_selector(f'.mine .card[data-iid="{c}"]')
                    if el: await el.click(); await pg.wait_for_timeout(80)
                await pg.screenshot(path=SHOT+f'12_attack_t{n}.png')
                b2=await pg.query_selector('.combatbar >> text=/Attack with/')
                if b2 and await b2.is_enabled(): await b2.click()
                else: await pg.click('.combatbar button:has-text("No attack")')
                await pg.wait_for_timeout(200)
                await pg.wait_for_timeout(300); await pass_all()
                s=await S()
                if s['turn']['step']=='attackers': await seat(a); await pg.click('.topbar .btn.big'); await pg.wait_for_timeout(300)
                s=await S()
                if s['turn']['step']=='blockers':
                    for d in range(3):
                        if d==a: continue
                        await seat(d)
                        nb=await pg.query_selector('.combatbar button:has-text("No blocks")')
                        if nb: await nb.click(); await pg.wait_for_timeout(200)
                    await seat(a); await pg.click('.topbar .btn.big'); await pg.wait_for_timeout(300); await pass_all()
                    await pg.screenshot(path=SHOT+f'13_damage_t{n}.png')
            await seat(a)
            for _ in range(5):
                s=await S()
                if s['turn']['active']!=a: break
                await pass_all()
                e=await pg.query_selector('.tb-right button:has-text("End turn")') or await pg.query_selector('.topbar button.big:has-text("Main 2")')
                if e: await e.click(); await pg.wait_for_timeout(300)
        for n in range(1,11):
            await act_turn(n)
            s=await S(); print('turn', s['turn'], 'life', [x['life'] for x in s['players']])
        await seat(0)
        await pg.screenshot(path=SHOT+'14_late.png')
        # walk back test
        before=await S()
        acts_before = await pg.evaluate("__bt.getG().actions.length")
        await pg.click('text=↶ Walk back'); await pg.wait_for_timeout(200); await pg.click('.modal button:has-text("Walk back")'); await pg.wait_for_timeout(400)
        after=await S(); print('walkback actions', acts_before, '->', await pg.evaluate("__bt.getG().actions.length"), before['turn'], after['turn'])
        await pg.screenshot(path=SHOT+'14b_after_undo.png')
        # declare winner
        await pg.click('.topbar .iconbtn[title="Game menu"]'); await pg.wait_for_timeout(150)
        await pg.click('.menu button:has-text("Call the game")'); await pg.wait_for_timeout(200)
        await pg.click('.modal .choices button >> nth=0'); await pg.click('.modal button:has-text("Record result")'); await pg.wait_for_timeout(800)
        await pg.screenshot(path=SHOT+'15_over.png')
        await pg.goto(URL+'#records'); await pg.wait_for_timeout(800); await pg.screenshot(path=SHOT+'16_records.png')
        print('ERRORS:', '\n'.join(errs[:30]))
        await b.close()
asyncio.run(main())
