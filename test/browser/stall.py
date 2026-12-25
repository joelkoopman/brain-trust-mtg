# Someone pressing Continue over and over while a computer chooses must not hold the computer up.
import sys, asyncio, time; import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui import *
async def one(i):
    t = await open_browser(); await table(t, ['h:Counter Blitz', 'b:Tyranid Swarm', 'b:The Ruinous Powers']); await t.click('.overlay.mull button:has-text("Keep")', wait=300)
    done = False; last = None; since = time.time(); t0 = time.time()
    while time.time() - t0 < 60:
        s = await t.st("({n: st.turn.n, seq: st.seq, len: window.__bt.getG().actions.length, ph: st.phase, a: st.turn.active, step: st.turn.step, stack: st.stack.map(x => [x.id, x.src, x.ctrl, !!x.sc]), passes: st.passes, d: window.__bt.A.currentDecision(st), paused: window.__bt.getG().meta.botsPaused, why: window.__bt.getG().meta.botsWhy, dropped: st.droppedSeq, tmr: !!window.__bt.getG().botT, holds: st.holds})")
        if not done and s['ph'] == 'play' and s['step'] == 'main1' and s['a'] in (1, 2):
            await t.pg.evaluate("(() => { const G = window.__bt.getG(), st = G.state, E = window.__bt.E, p = st.turn.active; const c = Object.values(st.cards).find(c => c.name.startsWith('Temple of') && c.owner === p && c.name !== 'Temple of the False God' && ['library','hand'].includes(c.zone)); if (!c) return; for (const i of st.z[p].hand.slice()) if (i !== c.iid) E.move(st, i, 'library'); if (c.zone !== 'hand') E.move(st, c.iid, 'hand'); G.botTick(); })()"); done = True
        if s['seq'] != last: last = s['seq']; since = time.time()
        elif time.time() - since > 6: print('STALL', i, json.dumps(s)[:1300], await t.log(4), t.errs[:4], flush=True); break
        if s['stack'] and not s['passes'].get('0') and not (s['d'] or {}).get('who') == 0: await t.send({'t': 'pass', 'p': 0})
        elif s['a'] == 0 or (s['d'] or {}).get('who') == 0: await human(t, 0)
        await t.pg.wait_for_timeout(40 + (i * 53) % 170)
        if done and s['n'] > 3: break
    print('done', i, done, s['n'], s['seq'], flush=True); await finish(t)
async def main():
    for r in range(4): await asyncio.gather(one(2 * r), one(2 * r + 1))
asyncio.run(main())
