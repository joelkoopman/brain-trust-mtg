# Phase bar on a computer's turn (Hold on button, "Computer · Main 1"), with and without the paused banner, 4 seats + Planechase.
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui import *
from u04_phasebar import MEASURE
async def main():
    for W, H in [(1280, 800), (1366, 768), (1440, 900), (1600, 900)]:
        t = await open_browser(viewport=(W, H))
        await table(t, ['h:Limit Break', 'b:Tyranid Swarm', 'b:Necron Dynasties', 'b:Counter Blitz'], planechase=True)
        await t.pg.wait_for_timeout(800); await t.pg.evaluate("window.__bt.getG().pauseBots('test')"); await t.pg.wait_for_timeout(400)
        for i in range(4):
            if not await t.st(f"st.players[{i}].kept"): await t.send({'t': 'keep', 'p': i, 'bottom': []})
        # make it a computer's turn in main 1
        a = await t.st("st.turn.active")
        if a == 0:
            for _ in range(30):
                if await t.st("st.turn.active") != 0: break
                await t.send({'t': 'endTurn', 'p': 0}); await t.send({'t': 'next', 'p': 0})
        a = await t.st("st.turn.active"); await t.seat(0)
        await t.send({'t': 'toStep', 'p': a, 'step': 'main1'}); await t.pg.wait_for_timeout(500)
        for label in ['paused', 'running']:
            if label == 'running': await t.pg.evaluate("window.__bt.getG().meta.botsPaused = false; window.__bt.getG().store.set({meta: {...window.__bt.getG().meta, botsPaused: false}})"); await t.pg.wait_for_timeout(300)
            m = await t.pg.evaluate(MEASURE)
            hidden = m['nav'][2] - m['nav'][3]
            print(W, label, 'active', a, 'OK' if hidden <= 1 and not m['ov'] else f'NAV CLIPPED by {hidden}px', m['nav'], m['btns']); sys.stdout.flush()
            await t.pg.screenshot(path=SHOTS + f'u04b_{W}_{label}.png', clip={'x': 0, 'y': 0, 'width': W, 'height': 60})
        await finish(t)
asyncio.run(main())
