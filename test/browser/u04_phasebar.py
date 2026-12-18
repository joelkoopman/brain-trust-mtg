# Phase bar + top bar at laptop widths in main phase 1 (c1). 3 people, local; also a 4-seat Planechase table with computers.
import asyncio, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui import *
MEASURE = """() => {
  const boxes = [...document.querySelectorAll('.phases .step')].map(b => { const s = b.querySelector('.sl'), q = b.querySelector('.ss'); const vis = [s, q].filter(x => x && getComputedStyle(x).display !== 'none').map(x => { const rr = x.getBoundingClientRect(); return [x.textContent, Math.round(rr.left), Math.round(rr.right)]; }); return { t: b.title, vis, clip: b.scrollWidth > b.clientWidth + 1 }; });
  const flat = boxes.flatMap(b => b.vis); const ov = []; for (let i = 0; i < flat.length - 1; i++) if (flat[i][2] > flat[i + 1][1] + 1) ov.push(flat[i][0] + '|' + flat[i + 1][0]);
  const grp = [...document.querySelectorAll('.phases .pg')].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }); const gov = []; for (let i = 0; i < grp.length - 1; i++) if (grp[i][1] > grp[i + 1][0] + 1) gov.push(i);
  const n = document.querySelector('.phases'); const nr = n.getBoundingClientRect();
  const right = document.querySelector('.tb-right'); const rr = right.getBoundingClientRect();
  const left = document.querySelector('.topbar > :first-child'); const lr = left ? left.getBoundingClientRect() : null;
  const btns = [...right.querySelectorAll('button')].map(b => { const r = b.getBoundingClientRect(); return { txt: b.innerText.trim().slice(0, 24), l: Math.round(r.left), r: Math.round(r.right), title: !!b.title }; });
  const bov = []; for (let i = 0; i < btns.length - 1; i++) if (btns[i].r > btns[i + 1].l + 1) bov.push(btns[i].txt + '|' + btns[i + 1].txt);
  const tb = document.querySelector('.topbar');
  return { ov, groupOverlap: gov, nav: [Math.round(nr.left), Math.round(nr.right), n.scrollWidth, n.clientWidth], navHitsRight: nr.right > rr.left + 1, rightOffscreen: rr.right > window.innerWidth + 1, topbarOverflow: tb.scrollWidth > tb.clientWidth + 1, clipped: boxes.filter(b => b.clip).map(b => b.t), labels: flat.map(f => f[0]).join(' '), btns: btns.map(b => b.txt + (b.title ? '' : '(no title)')).join(' · '), btnOverlap: bov };
}"""
async def main():
    bad = 0
    for W, H in [(1280, 800), (1366, 768), (1440, 900), (1600, 900), (1920, 1080)]:
        t = await open_browser(viewport=(W, H))
        await table(t, ['h:Limit Break', 'h:Tyranid Swarm', 'h:Necron Dynasties'])
        for i in range(3): await t.seat(i); await t.click('.overlay.mull button:has-text("Keep")', wait=300)
        a = await t.st("st.turn.active"); await t.seat(a)
        await t.send({'t': 'toStep', 'p': a, 'step': 'main1'}); await t.pg.wait_for_timeout(400)
        await t.pg.screenshot(path=SHOTS + f'u04_topbar_{W}.png', clip={'x': 0, 'y': 0, 'width': W, 'height': 60})
        m = await t.pg.evaluate(MEASURE)
        ok = not m['ov'] and not m['groupOverlap'] and m['nav'][2] <= m['nav'][3] + 1 and not m['navHitsRight'] and not m['rightOffscreen'] and not m['clipped'] and not m['btnOverlap']
        bad += not ok
        print(W, 'OK' if ok else 'PROBLEM', m); sys.stdout.flush()
        # same width, draw step (no Skip button) and with a hold tag
        await t.send({'t': 'toStep', 'p': a, 'step': 'draw'}); await t.pg.wait_for_timeout(300)
        m2 = await t.pg.evaluate(MEASURE); print('   draw step:', 'OK' if not m2['ov'] and not m2['groupOverlap'] and not m2['navHitsRight'] else 'PROBLEM', m2['nav'], m2['ov'], m2['groupOverlap'])
        if t.errs: print('   errors', t.errs[:3])
        await finish(t)
    # 4 seats with computers + Planechase at 1280 (busier top bar: paused banner)
    t = await open_browser(viewport=(1280, 800))
    await table(t, ['h:Limit Break', 'b:Tyranid Swarm', 'b:Necron Dynasties', 'b:Counter Blitz'], planechase=True)
    await t.pg.wait_for_timeout(1500)
    await t.pg.evaluate("window.__bt.getG().pauseBots('test')"); await t.pg.wait_for_timeout(400)
    for i in range(4):
        if not await t.st(f"st.players[{i}].kept"): await t.send({'t': 'keep', 'p': i, 'bottom': []})
    a = await t.st("st.turn.active"); await t.seat(0)
    await t.send({'t': 'toStep', 'p': a, 'step': 'main1'}); await t.pg.wait_for_timeout(600)
    await t.pg.screenshot(path=SHOTS + 'u04_topbar_1280_4p_paused.png', clip={'x': 0, 'y': 0, 'width': 1280, 'height': 60})
    m = await t.pg.evaluate(MEASURE); print('1280 4p+PC, computers paused, main1:', m)
    await finish(t)
    print('widths with problems:', bad)
if __name__ == "__main__": asyncio.run(main())
