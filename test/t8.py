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
        S = lambda: pg.evaluate("(()=>{const s=__bt.getG().state; return [s.turn.n, s.turn.active, s.turn.step, s.stack.length, JSON.stringify(s.holds||{})]})()")
        a = (await S())[1]
        await pg.evaluate(f"__bt.ui.set({{hotseat:{a}}})"); await pg.wait_for_timeout(300)
        print('start', await S(), '| button:', await pg.inner_text('.tb-right .btn.big'))
        seq=[]
        for k in range(14):
            btn = await pg.query_selector('.tb-right .btn.big.primary')
            if not btn: 
                # attackers step: no attack
                nb = await pg.query_selector('.combatbar button:has-text("No attack")')
                if nb: await nb.click(); await pg.wait_for_timeout(250); continue
                cont = await pg.query_selector('.stack button:has-text("Continue")')
                if cont: await cont.click(); await pg.wait_for_timeout(200); continue
                break
            label = await btn.inner_text(); seq.append(label)
            if k==3:
                # other player holds
                other=(a+1)%3; await pg.evaluate(f"__bt.ui.set({{hotseat:{other}}})"); await pg.wait_for_timeout(200)
                await pg.click('.tb-right button:has-text("Hold on")'); await pg.wait_for_timeout(250)
                await pg.evaluate(f"__bt.ui.set({{hotseat:{a}}})"); await pg.wait_for_timeout(200)
                print('  hold tag:', await pg.inner_text('.tb-right'))
                await pg.screenshot(path='/home/claude/mtg/test/50_hold.png')
                await (await pg.query_selector('.tb-right .btn.big.primary')).click(); await pg.wait_for_timeout(200)
                print('  confirm dialog:', bool(await pg.query_selector('.modal')))
                await pg.click('.modal button:has-text("Move on")'); await pg.wait_for_timeout(250)
                continue
            await btn.click(); await pg.wait_for_timeout(250)
        print('labels:', seq)
        print('after', await S())
        # report
        await pg.click('.tb-right button:has-text("🐞")'); await pg.wait_for_timeout(300)
        await pg.fill('.report-note', 'Test report: checking screenshot and history capture')
        await pg.click('.modal button:has-text("Save report")'); await pg.wait_for_timeout(4000)
        rep = await pg.evaluate("(()=>{const r=JSON.parse(localStorage.getItem('ktmtg-local-v1')).reports; const x=Object.values(r)[0]; return {note:x.note, shot:x.screenshot.length, acts:JSON.parse(x.actions).length, board:x.board.slice(0,200)}})()")
        print('report:', rep)
        await pg.goto(URL+'#admin'); await pg.wait_for_timeout(800); await pg.screenshot(path='/home/claude/mtg/test/51_reports.png')
        print('ERR', errs[:8])
        await b.close()
asyncio.run(main())
