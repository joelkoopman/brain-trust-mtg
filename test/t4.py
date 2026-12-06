import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = await b.new_page()
        await pg.goto('http://localhost:8765/index.html?local=1'); await pg.wait_for_timeout(1500)
        res = await pg.evaluate("""(async()=>{const db=await fetch('carddb.json').then(r=>r.json()); const st={cards:{},bf:[],players:[{},{},{}],z:{0:{hand:[]}},turn:{}}; const out={yes:[],no:[]};
          const E={alive:()=>[0,1,2]};
          for (const [n,c] of Object.entries(db.cards)) { if (/Land/.test(c.type)) continue; let s=[]; try { s=__bt.suggestions({...st, players:[{name:'a',life:40},{name:'b',life:40},{name:'c',life:40}]}, {text:c.text, iid:null, targets:[]}, 0);} catch(e){ s=['ERR '+e.message]; }
            (s.length? out.yes: out.no).push(n+' :: '+(s.map? s.map(x=>x.label||x).join(' | '):'')); }
          return out; })()""")
        print('with suggestions:', len(res['yes']), 'without:', len(res['no']))
        print('\n'.join(res['yes'][:40]))
        await b.close()
asyncio.run(main())
