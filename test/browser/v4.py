# Version 4 in the browser: computer styles in the lobby and mid-game, tips, "What am I missing?" (with a stand-in for Claude), life changes.
import asyncio, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ui import *
fails = []
def ok(name, c, info=''):
    print(('PASS ' if c else 'FAIL ') + name + ('' if c else f'  {info}')); 
    if not c: fails.append(name)
async def main():
    W, H = (int(x) for x in os.environ.get('SIZE', '1440x900').split('x'))
    t = await open_browser(viewport=(W, H)); pg = t.pg; sent = []
    async def fake(route):
        sent.append(route.request.post_data_json)
        await route.fulfill(status=200, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=json.dumps({'content': [{'type': 'thinking', 'thinking': ''}, {'type': 'text', 'text': '- **Fathom Mage** draws a card for each +1/+1 counter it gets.\n- Hold a blocker back.'}]}))
    await pg.route('https://api.anthropic.com/**', fake)
    await pg.click('button:has-text("Create")'); await pg.wait_for_timeout(500)
    for i, (k, deck) in enumerate([('h', 'Counter Blitz'), ('b', 'Tyranid Swarm'), ('b', 'Necron Dynasties')]):
        c = (await pg.query_selector_all('.seat-card'))[i]
        await (await c.query_selector('button:has-text("Sit here")' if k == 'h' else 'button:has-text("Computer")')).click(); await pg.wait_for_timeout(250)
        c = (await pg.query_selector_all('.seat-card'))[i]; sel = await c.query_selector_all('select'); await sel[0].select_option(deck); await pg.wait_for_timeout(200)
    c = (await pg.query_selector_all('.seat-card'))[1]; sel = await c.query_selector_all('select'); ok('computer seats have a style picker', len(sel) == 3, len(sel)); await sel[2].select_option('aggressive'); await pg.wait_for_timeout(250)
    ok('people have no style picker', len(await (await pg.query_selector_all('.seat-card'))[0].query_selector_all('select')) == 2)
    await t.shot('v4_lobby'); await pg.click('button:has-text("Shuffle up")'); await pg.wait_for_timeout(1000)
    ok('styles reach the game', await t.st("st.players.map(p => p.style || null)") == [None, 'aggressive', 'normal'], await t.st("st.players.map(p => p.style || null)"))
    await pg.evaluate("window.__bt.getG().pauseBots('test')")
    for i in range(3):
        if not await t.st(f"st.players[{i}].kept"): await t.send({'t': 'keep', 'p': i, 'bottom': []})
    for k in range(40):
        if await t.st("st.turn.active === 0 && st.turn.step === 'main1' && !st.stack.length"): break
        a = await t.st('st.turn.active'); step = await t.st('st.turn.step')
        d = await t.dec()
        if d: await human(t, d['who']); await pg.wait_for_timeout(150); continue
        await t.send({'t': 'toStep', 'p': a, 'step': 'main1'} if a == 0 and step in ('untap', 'upkeep', 'draw') else {'t': 'endTurn' if step in ('main1', 'main2') else 'next', 'p': a})
        for j in range(3):
            if await t.st('st.stack.length'): await t.send({'t': 'forceResolve', 'p': 0})
    ok('my main phase', await t.st("st.turn.active === 0 && st.turn.step === 'main1'"), await t.st("[st.turn.active, st.turn.step, st.stack.length]"))
    f = await put(t, 'Fathom Mage', 0); ids = []
    for n in ['Forest', 'Island', 'Plains']:
        iid = await put(t, n, 0); ids.append(iid)
    for k in range(4):
        if await t.st('st.stack.length'): await t.send({'t': 'forceResolve', 'p': 0})
    await t.send({'t': 'setLife', 'p': 0, 'target': 1, 'v': 1}); 
    await t.send({'t': 'life', 'p': 0, 'target': 0, 'delta': 5}); await pg.wait_for_timeout(200)
    fl = await pg.evaluate("[...document.querySelectorAll('.life-flash')].map(e => e.textContent)"); ok('life change floats up', '+5' in fl, fl); await t.shot('v4_life')
    await pg.wait_for_timeout(2800); ok('and goes away', not await pg.query_selector('.life-flash'))
    tips = await pg.evaluate("document.querySelector('.tip')?.innerText || ''"); print('tip:', tips); ok('a tip shows', bool(tips)); await t.shot('v4_tip')
    ok('a tip shows or the button is there', bool(await pg.query_selector('.tip-ask')))
    ov = await pg.evaluate("""(() => { const r = q => document.querySelector(q).getBoundingClientRect(); const a = r('.tipline'), h = r('.hand'), m = r('.mine'), t = r('.tip'); return { lineTop: Math.round(a.top), lineBottom: Math.round(a.bottom), handTop: Math.round(h.top), mineBottom: Math.round(m.bottom), tipRight: Math.round(t.right), lineRight: Math.round(a.right) }; })()""")
    print('layout', ov); ok('the tips line sits between the table and the hand', ov['mineBottom'] <= ov['lineTop'] + 3 and ov['lineBottom'] <= ov['handTop'] + 1 and ov['tipRight'] <= ov['lineRight'] + 1, ov)
    # private advice
    await pg.click('.tip-ask'); await pg.wait_for_timeout(900); a = await pg.evaluate("document.querySelector('.advice')?.innerText || ''"); print('advice without a key:', a.replace('\n', ' | ')[:120]); ok('says so without a key', 'No API key' in a, a)
    await pg.click('.advice .iconbtn')
    await pg.evaluate("window.__bt.net && window.__bt.net.setSecret && window.__bt.net.setSecret('anthropicKey', 'test-key')"); await pg.wait_for_timeout(200)
    await pg.click('.tip-ask'); await pg.wait_for_timeout(1200); a = await pg.evaluate("document.querySelector('.advice')?.innerText || ''"); print('advice:', a.replace('\n', ' | ')[:200])
    if sent:
        ok('advice shows', 'Fathom Mage draws a card' in a and '**' not in a, a); m = sent[0]['messages'][0]['content']; ok('my hand is sent', 'Your hand:' in m)
        opp = await t.st("st.z[1].hand.map(i => st.cards[i].name)"); pub = await t.st("[...st.bf, ...st.z[1].graveyard, ...st.z[1].command, ...st.z[0].hand, ...st.z[0].command].map(i => st.cards[i].name)")
        ok("opponents' hands are not sent", not [n for n in opp if n not in pub and n in m], [n for n in opp if n in m]); ok('nothing is written to the shared judge', not await pg.evaluate("document.querySelectorAll('.jq').length"))
    else: ok('a request went out', False)
    await t.shot('v4_advice'); await pg.click('.advice .iconbtn')
    # attackers: a creature nobody can block, and the danger tip
    await t.send({'t': 'toStep', 'p': 0, 'step': 'attackers'}); await pg.wait_for_timeout(700); print('attack tip:', await pg.evaluate("document.querySelector('.tip')?.innerText || ''")); await t.shot('v4_attack')
    n = await pg.evaluate("document.querySelectorAll('.tip').length")
    if n: await pg.click('.tip .iconbtn'); await pg.wait_for_timeout(200)
    await pg.click('.topbar .iconbtn[title="Game menu"]'); await pg.wait_for_timeout(200); await t.menu('Turn tips off'); await pg.wait_for_timeout(500); ok('tips can be turned off', not await pg.query_selector('.tip') and not await pg.query_selector('.card.tip-card'))
    await t.send({'t': 'botStyle', 'p': 0, 'target': 1, 'style': 'timid'}); ok('style can change mid-game', await t.st('st.players[1].style') == 'timid' and 'timid' in await pg.evaluate("document.querySelector('.plate[data-seat=\"1\"]').innerText"))
    ok('no page errors', not t.errs, t.errs[:4]); print('notes', t.notes); await finish(t); print(f'{len(fails)} failed'); sys.exit(1 if fails else 0)
asyncio.run(main())
