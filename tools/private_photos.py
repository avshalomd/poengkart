#!/usr/bin/env python3
"""Photos for the private schools' info cards, through the same reviewed
pipeline as the public schools' (photo_hunt -> photo_stage -> photo_sheets,
then a person looks at the contact sheets).

    PHOTO_STAGE=<dir> .venv/bin/python3 tools/private_photos.py hunt
    PHOTO_STAGE=<dir> .venv/bin/python3 tools/photo_stage.py
    PHOTO_STAGE=<dir> .venv/bin/python3 tools/photo_sheets.py
    PHOTO_STAGE=<dir> .venv/bin/python3 tools/private_photos.py accept decisions.json

`hunt` proposes candidates for the schools in web/public/data/private.json
that have no reviewed photo yet. `accept` writes the reviewed picks to
tools/private-photos.json (by organisasjonsnummer), which
tools/private_schools.py lays onto the cards. decisions.json is
photo_accept.py's: {"accept": [index, ...], "alt": {"index": n}, "top": [index]}.
Nothing is published that was not looked at: no photo of the wrong building,
none with identifiable pupils.
"""
import concurrent.futures as cf
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PRIVATE = os.path.join(HERE, '..', 'web', 'public', 'data', 'private.json')
OUT = os.path.join(HERE, 'private-photos.json')
STAGE = os.environ.get('PHOTO_STAGE') or sys.exit('set PHOTO_STAGE to a working folder')


def cmd_hunt():
    sys.path.insert(0, HERE)
    import photo_hunt
    have = json.load(open(OUT)) if os.path.exists(OUT) else {}
    todo = [s for s in json.load(open(PRIVATE))['schools'] if s['orgnr'] not in have]
    print(f'{len(todo)} private schools without a reviewed photo')
    res = []
    with cf.ThreadPoolExecutor(max_workers=4) as ex:
        for s, r in zip(todo, ex.map(photo_hunt.hunt, todo)):
            r['orgnr'] = s['orgnr']
            good = [c for c in r['candidates'] if c.get('url')]
            tiers = ','.join(sorted({c['tier'] for c in good})) or 'NONE'
            print(f"  {r['fylke']:<10} {r['name'][:34]:<36} {len(good):>2} [{tiers}]")
            res.append(r)
    os.makedirs(STAGE, exist_ok=True)
    json.dump(res, open(os.path.join(STAGE, 'candidates.json'), 'w'), ensure_ascii=False, indent=1)
    print(f"{sum(1 for r in res if any(c.get('url') for c in r['candidates']))}/{len(res)} schools have a candidate")


def cmd_accept(path):
    dec = json.load(open(path))
    rows = json.load(open(os.path.join(STAGE, 'staged.json')))
    out = json.load(open(OUT)) if os.path.exists(OUT) else {}
    alt = {int(k): v for k, v in (dec.get('alt') or {}).items()}
    top = set(dec.get('top') or [])
    n = 0
    for i in dec['accept']:
        r = rows[i]
        c = r['alts'][alt[i] - 1] if i in alt else r['best']
        if not c:
            print(f'  !! index {i} ({r["name"]}) has no image, skipped')
            continue
        # Wikimedia's API adds ?utm_source=… and upload.wikimedia.org refuses the URL with it
        e = {'name': r['name'], 'photo': (c.get('final_url') or c['url']).split('?utm_')[0], 'source': c['tier']}
        if c['tier'] in ('wikipedia', 'commons'):
            e['page'] = c.get('page')
            e['credit'] = c.get('credit') or 'Wikimedia Commons'
            e['license'] = c.get('license') or 'se Commons'
        else:
            # the school's own picture of itself, off its own website
            site = str(r['site'] or '')
            e['page'] = site if site.startswith('http') else 'https://' + site.lstrip('/')
            e['credit'] = f"Foto: {r['name']}"
            e['license'] = f"© {r['name']}"
        if i in top:
            e['position'] = 'top'
        out[r['orgnr']] = e
        n += 1
    json.dump(dict(sorted(out.items())), open(OUT, 'w'), ensure_ascii=False, indent=1)
    print(f'{n} accepted this round; {len(out)} reviewed photos -> {os.path.relpath(OUT)}')


if __name__ == '__main__':
    cmd_hunt() if sys.argv[1] == 'hunt' else cmd_accept(sys.argv[2])
