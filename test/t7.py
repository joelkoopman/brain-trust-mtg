import asyncio
from playwright.async_api import async_playwright
URL='http://localhost:8765/index.html?local=1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = await ctx.new_page()
        await pg.goto(URL); await pg.evaluate("localStorage.clear()"); await pg.goto(URL); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/home/claude/mtg/test/40_m_lobby.png')
        await pg.tap('text=Create'); await pg.wait_for_timeout(400)
        for i in range(3):
            await (await pg.query_selector_all('text=Sit here'))[0].tap(); await pg.wait_for_timeout(200)
        await pg.tap('text=Shuffle up'); await pg.wait_for_timeout(1000)
        for i in range(3):
            await pg.evaluate(f"__bt.ui.set({{hotseat:{i}}})"); await pg.wait_for_timeout(150)
            await pg.tap('.mull-box button:has-text("Keep")'); await pg.wait_for_timeout(200)
        a = await pg.evaluate("__bt.getG().state.turn.active"); await pg.evaluate(f"__bt.ui.set({{hotseat:{a}}})"); await pg.wait_for_timeout(500)
        await pg.screenshot(path='/home/claude/mtg/test/41_m_table.png')
        await b.close()
asyncio.run(main())
