import json, time, urllib.request, sys
cards=json.load(open('cards_min.json'))
ids=[v['identifiers']['scryfallId'] for v in cards.values() if v['identifiers']['scryfallId']]
print('ids',len(ids), 'missing', [k for k,v in cards.items() if not v['identifiers']['scryfallId']])
out={}
def post(url, body):
    req=urllib.request.Request(url, data=json.dumps(body).encode(), headers={'Content-Type':'application/json','Accept':'application/json','User-Agent':'kitchen-table-mtg/0.1'})
    return json.load(urllib.request.urlopen(req, timeout=60))
for i in range(0,len(ids),75):
    r=post('https://api.scryfall.com/cards/collection',{'identifiers':[{'id':x} for x in ids[i:i+75]]})
    for c in r['data']: out[c['id']]=c
    if r.get('not_found'): print('not found', r['not_found'])
    time.sleep(0.2)
json.dump(out, open('scryfall_cards.json','w'))
# tokens
tok_ids=set()
for c in out.values():
    for p in c.get('all_parts',[]) or []:
        if p.get('component')=='token' or 'Token' in p.get('type_line','') or 'Emblem' in p.get('type_line',''):
            tok_ids.add(p['id'])
print('token parts', len(tok_ids))
toks={}
tl=list(tok_ids)
for i in range(0,len(tl),75):
    r=post('https://api.scryfall.com/cards/collection',{'identifiers':[{'id':x} for x in tl[i:i+75]]})
    for c in r['data']: toks[c['id']]=c
    time.sleep(0.2)
json.dump(toks, open('scryfall_tokens.json','w'))
print('cards',len(out),'tokens',len(toks))
print(sorted(set((t['name'], t.get('type_line'), t.get('power'), t.get('toughness')) for t in toks.values())))
