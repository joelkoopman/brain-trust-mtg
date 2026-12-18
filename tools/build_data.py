import json
sc=json.load(open('scryfall_cards.json')); tk=json.load(open('scryfall_tokens.json'))
mins=json.load(open('cards_min.json')); decks=json.load(open('decks_min.json'))
byname={}
def img(c):
    iu=c.get('image_uris') or (c.get('card_faces') or [{}])[0].get('image_uris') or {}
    return iu.get('normal'), iu.get('art_crop'), iu.get('small')
def face(f):
    return {k:f.get(k) for k in ['name','mana_cost','type_line','oracle_text','power','toughness','loyalty'] if f.get(k) is not None}
for c in sc.values():
    n=c['name']
    norm,art,small=img(c)
    d={'name':n,'cost':c.get('mana_cost') or (c.get('card_faces') or [{}])[0].get('mana_cost',''),'cmc':c.get('cmc',0),
       'type':c.get('type_line'),'text':c.get('oracle_text') or '\n//\n'.join(f.get('oracle_text','') for f in c.get('card_faces',[])),
       'power':c.get('power'),'toughness':c.get('toughness'),'loyalty':c.get('loyalty'),
       'colors':c.get('colors') if c.get('colors') is not None else sorted(set(sum([f.get('colors',[]) for f in c.get('card_faces',[])],[]))),
       'ci':c.get('color_identity',[]),'kw':c.get('keywords',[]),'layout':c.get('layout'),
       'produced':c.get('produced_mana',[]),'img':norm,'art':art,'sid':c['id'],
       'tokens':[p['id'] for p in (c.get('all_parts') or []) if p['id'] in tk]}
    if c.get('card_faces') and c.get('layout') in ('adventure','split','modal_dfc','transform','flip'):
        d['faces']=[face(f) for f in c['card_faces']]
        if d['power'] is None: d['power']=c['card_faces'][0].get('power'); d['toughness']=c['card_faces'][0].get('toughness')
    byname[n]=d
# names in deck lists may differ (front face name) -> map
alias={}
for n in mins:
    if n not in byname:
        for k in byname:
            if k.split(' // ')[0]==n.split(' // ')[0]: alias[n]=k
print('aliases',alias)
tokens={}
for t in tk.values():
    norm,art,small=img(t)
    tokens[t['id']]={'id':t['id'],'name':t['name'],'type':t.get('type_line'),'text':t.get('oracle_text',''),'power':t.get('power'),'toughness':t.get('toughness'),'colors':t.get('colors',[]),'kw':t.get('keywords',[]),'img':norm,'art':art,'produced':t.get('produced_mana',[])}
out_decks={}
meta={'Revival Trance':{'colors':'RWB','game':'FF VI'},'Limit Break':{'colors':'RGW','game':'FF VII'},'Counter Blitz':{'colors':'GWU','game':'FF X'},'Scions & Spellcraft':{'colors':'WUB','game':'FF XIV'},'Forces of the Imperium':{'colors':'WUB','game':'Warhammer 40K'},'Necron Dynasties':{'colors':'B','game':'Warhammer 40K'},'The Ruinous Powers':{'colors':'UBR','game':'Warhammer 40K'},'Tyranid Swarm':{'colors':'GUR','game':'Warhammer 40K'}}
for dn,cs in decks.items():
    lst=[]; cmd=None; toks=set()
    for c in cs:
        nm=alias.get(c['name'],c['name'])
        lst.append([nm,c['count']])
        if c['section']=='commander': cmd=nm
        toks.update(byname[nm]['tokens'])
    legends=[nm for nm,_ in lst if 'Legendary' in (byname[nm]['type'] or '') and 'Creature' in (byname[nm]['type'] or '').split(' — ')[0]]
    out_decks[dn]={'name':dn,'commander':cmd,'legendOptions':legends,'cards':lst,'tokens':sorted(toks),**meta[dn]}
    print(dn, sum(x[1] for x in lst), cmd, len(legends), [tokens[t]['name'] for t in toks])
json.dump({'cards':byname,'tokens':tokens,'decks':out_decks},open('../carddb.json','w'),separators=(',',':'))
import os; print(os.path.getsize('../carddb.json'))
