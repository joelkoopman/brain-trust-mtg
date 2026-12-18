import asyncio, json, sys, time
import drv
from drv import *
P = lambda *a: (print(*a), sys.stdout.flush())
async def main():
    p = await drv.async_playwright().start()
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = await b.new_context(viewport={'width': 1600, 'height': 950}); pg = await ctx.new_page()
    t = T(pg); t.p = p; t.b = b
    pg.on('console', lambda m: t.errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: t.errs.append('PAGEERROR ' + str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await pg.goto(drv.URL); await pg.wait_for_timeout(700); await pg.evaluate("localStorage.clear()"); await pg.reload(); await pg.wait_for_timeout(900)
    await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
    await (await pg.query_selector_all('button:has-text("Sit here")'))[0].click(); await pg.wait_for_timeout(200)
    for k in range(2):
        await (await pg.query_selector_all('button:has-text("Computer player")'))[0].click(); await pg.wait_for_timeout(250)
    cards = await pg.query_selector_all('.seat-card.filled')
    for card, d in zip(cards, ['Counter Blitz', 'Tyranid Swarm', 'The Ruinous Powers']):
        sel = await card.query_selector('select'); await sel.select_option(d); await pg.wait_for_timeout(200)
    await t.shot('w7_seating')
    await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1500)
    P('players', await t.st("st.players.map(p => [p.name, p.deck, !!p.bot])"))
    # Joel keeps; computers decide on their own
    await t.click('.overlay.mull button:has-text("Keep")', wait=600)
    for k in range(20):
        if await t.st("st.phase") == 'play': break
        await pg.wait_for_timeout(500)
    P('phase', await t.st("st.phase"), await t.log(6))
    start = time.time(); rounds = 0; last_turn = 0
    while time.time() - start < 150:
        s = await t.st("({n: st.turn.n, a: st.turn.active, step: st.turn.step, stack: st.stack.length, passed: !!st.passes[0], over: st.over, decision: (window.__bt.A.currentDecision(st)||{}).who, defenders: window.__bt.E.defenders ? window.__bt.E.defenders(st) : [], bd: st.combat ? st.combat.blocksDone : null, declared: st.combat ? st.combat.declared : null})")
        if s['over']: break
        if s['n'] >= 10: break
        if s['decision'] == 0: await answer(t); continue
        if s['stack'] and not s['passed']: await t.send({'t': 'pass', 'p': 0}); await pg.wait_for_timeout(150); continue
        if s['step'] == 'blockers' and 0 in (s['defenders'] or []) and not (s['bd'] or {}).get('0'):
            await t.send({'t': 'declareBlockers', 'p': 0, 'blocks': {}}); await pg.wait_for_timeout(150); continue
        if s['a'] == 0 and not s['stack'] and s['decision'] is None:
            if s['step'] == 'attackers' and not s['declared']: await t.send({'t': 'declareAttackers', 'p': 0, 'attacks': {}}); await pg.wait_for_timeout(150); continue
            if s['step'] == 'main1':
                land = await t.st("st.z[0].hand.find(i => /Land/.test(window.__bt.cardType(st.cards[i])))")
                if land and await t.st("st.players[0].landDrops") == 0: await t.send({'t': 'playLand', 'p': 0, 'iid': land}); await pg.wait_for_timeout(150); continue
            await t.send({'t': 'next', 'p': 0}); await pg.wait_for_timeout(150); continue
        await pg.wait_for_timeout(300)
    P('turn', await t.st("st.turn.n"), 'life', await life(t))
    await t.shot('w7_board_cpu')
    cpu_lines = [l for l in await t.log(400) if 'Computer' in l]
    P('computer log lines', len(cpu_lines)); P('\n'.join(cpu_lines[:40]))
    await check(t, 'Computers kept their hands and took turns', len(cpu_lines) > 15)
    # undo pauses the computer
    await pg.wait_for_timeout(1500)
    n0 = await t.st("window.__bt.getG().actions.length")
    await t.click('button:has-text("Undo")', wait=900)
    paused = await t.js("!!document.querySelector('.bot-resume')")
    await t.shot('w7_paused')
    n1 = await t.st("window.__bt.getG().actions.length"); await pg.wait_for_timeout(2500); n2 = await t.st("window.__bt.getG().actions.length")
    await check(t, 'Undo pauses the computer (banner shows, no new moves)', paused and n2 == n1, (paused, n0, n1, n2))
    await t.click('.bot-resume', wait=400)
    await pg.wait_for_timeout(3500); n3 = await t.st("window.__bt.getG().actions.length")
    await check(t, 'Let the computer continue resumes it', not await t.js("!!document.querySelector('.bot-resume')"), (n2, n3))
    print('NOTES', t.notes); print('ERR', t.errs[:6])
    await b.close(); await p.stop()
asyncio.run(main())
