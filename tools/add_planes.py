# Adds the curated Planechase planes (and the tokens they make) to carddb.json. Run after build_data.py: python3 add_planes.py ../carddb.json
import json, sys, time, urllib.request, urllib.parse
PLANES = ['Krosa', 'Sokenzan', 'Gavony', 'Onakke Catacomb', 'Megaflora Jungle', 'The Zephyr Maze', 'Feeding Grounds', 'Turri Island',
  'Panopticon', 'Fields of Summer', 'Goldmeadow', 'Immersturm', 'Bloodhill Bastion', 'Takenuma', 'Undercity Reaches', 'Littjara',
  'Grove of the Dreampods', 'The Great Aerie', 'Paliano', 'Kilnspire District', 'Naya', 'Furnace Layer', 'Naar Isle', 'Orochi Colony',
  'Aretopolis', 'Tazeem',
  # second batch
  'Academy at Tolaria West', 'Akoum', 'Lethe Lake', 'Llanowar', 'Minamo', 'Nephalia', 'Lair of the Ashen Idol', 'The Fourth Sphere',
  'Sanctum of Serra', 'Stairs to Infinity', 'Phoenix Nest', 'Isle of Vesuva', 'Mount Keralia', 'Truga Jungle', 'Spectrox Mines', 'Otaria',
  'Horizon Boughs', 'Quicksilver Sea', 'Murasa']
db_path = sys.argv[1]
db = json.load(open(db_path))
def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'brain-trust-mtg/1.0', 'Accept': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=30))
# Scryfall data for the planes: a saved file if given (python3 add_planes.py carddb.json planes_raw.json), otherwise fetched by name
if len(sys.argv) > 2: raw = {c['name']: c for c in json.load(open(sys.argv[2]))}
else:
    raw = {}
    for n in PLANES: raw[n] = get('https://api.scryfall.com/cards/named?exact=' + urllib.parse.quote(n)); time.sleep(0.12)
tok_ids = set()
for n in PLANES:
    c = raw[n]
    iu = c.get('image_uris') or {}
    db['cards'][n] = {'name': n, 'cost': '', 'cmc': 0, 'type': c['type_line'], 'text': c['oracle_text'], 'power': None, 'toughness': None, 'loyalty': None,
        'colors': [], 'ci': [], 'kw': [], 'layout': 'planar', 'produced': [], 'img': iu.get('normal'), 'art': iu.get('art_crop'), 'large': iu.get('large'), 'sid': c['id'], 'tokens': []}
    for p in c.get('all_parts') or []:
        if p.get('component') == 'token': tok_ids.add(p['id']); db['cards'][n]['tokens'].append(p['id'])
for tid in sorted(tok_ids):
    if tid in db['tokens']: continue
    t = get('https://api.scryfall.com/cards/' + tid); time.sleep(0.12)
    iu = t.get('image_uris') or {}
    db['tokens'][tid] = {'id': tid, 'name': t['name'], 'type': t['type_line'], 'text': t.get('oracle_text', ''), 'power': t.get('power'), 'toughness': t.get('toughness'),
        'colors': t.get('colors', []), 'kw': t.get('keywords', []), 'img': iu.get('normal'), 'art': iu.get('art_crop'), 'produced': t.get('produced_mana', [])}
db['planes'] = PLANES
json.dump(db, open(db_path, 'w'), separators=(',', ':'))
print('planes', len(PLANES), 'tokens added', len(tok_ids), [db['tokens'][t]['name'] + ' ' + str(db['tokens'][t]['power']) + '/' + str(db['tokens'][t]['toughness']) for t in tok_ids])
