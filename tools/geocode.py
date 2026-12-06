#!/usr/bin/env python3
"""Attach coordinates to every school in the dataset, nationally.

NSR (Nasjonalt skoleregister) has no server-side filters, so we page the whole
register once, keep active upper-secondary schools, and cache them with their
fylkesnummer. Matching is scoped to the school's own county — school names
repeat across counties (St. Olav exists in both Stavanger and Sarpsborg).
Schools NSR lists without coordinates (lat 0.0) fall back to Kartverket's open
address API.
"""

import json
import os
import re
import time
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'web', 'public', 'data', 'schools.json')
CACHE = os.path.join(HERE, 'nsr-vgs.json')
UA = {'User-Agent': 'poengkart/0.1 (prototype)', 'Accept': 'application/json'}

# schools NSR cannot place and whose address does not geocode either
MANUAL = {
    ('11', 'stavanger offshore tekniske skole'): (58.9271, 5.7052),
    ('11', 'øksnevad'): (58.80082, 5.67142),   # NSR says "Jærveien", matrikkelen "Jærvegen"
    # Merged into Førde vidaregåande skule in 2023 and dropped out of NSR with
    # it, so nothing was left to geocode and the school fell off the map
    # entirely. Kartverket places its registered address, Movegen 30 (the Mo
    # campus), here.
    ('46', 'mo og øyrane vidaregåande skule'): (61.43390, 5.98465),
    # NSR spells the street "Frydenborgveien 9-11" and carries lat 0.0; the
    # matrikkel has Frydensborgveien 11, 3772 Kragerø, which is this point.
    ('40', 'kragerø videregående skole'): (58.87144, 9.39281),
    # Møre og Romsdal's two closed campuses are gone from NSR, and the merged
    # Ålesund vgs's NSR address is the Fagerlia site — which would stack its
    # dot exactly on Fagerlia's historical one. Kartverket still names the
    # Fagerlia building; Ålesund vgs gets its own Volsdalsberga lokalitet
    # (NSR: Sjømannsvegen 47); the Vanylven campus stood in Syvde, which the
    # place register keeps as a tettsted (the school itself was dropped when
    # it closed in 2019).
    ('15', 'fagerlia videregående skole'): (62.4741, 6.2279),
    ('15', 'ålesund videregående skole'): (62.46859, 6.18485),
    ('15', 'herøy vidaregåande skule, avd. vanylven'): (62.08897, 5.73953),
    # Nord-Gudbrandsdal's two former campuses share the parent's NSR address
    # in Otta, 40-50 km away from where they stood; the place register keeps
    # the Lom school and the Dombås tettsted
    ('34', 'nord-gudbrandsdal vgs, avd. dombås'): (62.07554, 9.12785),
    ('34', 'nord-gudbrandsdal vgs, avd. lom'): (61.84065, 8.56306),
    # NSR lists only these Agder schools' campuses, so the substring match
    # took whatever came first: "Arendal" matched Smi-Skolen i Arendal, and
    # Eilert Sundt a branch 20 km from its Farsund main site. Each pin is the
    # campus NSR itself places (Tyholmen; Farsund; Flekkefjord).
    ('42', 'arendal videregående skole'): (58.45801, 8.76405),
    ('42', 'eilert sundt videregående skole'): (58.09324, 6.80465),
    ('42', 'flekkefjord videregående skole'): (58.3041, 6.66541),
    # Sortland vgs's two closed campuses (Nordland 2013 only) are gone from
    # NSR and Brønnøysund; as for Dombås above, the pin is the place
    # register's point for the village they stood in (Lødingen; Vinje, the
    # tettsted of Bø i Vesterålen)
    ('18', 'sortland videregående skole avd. lødingen'): (68.41373, 15.99626),
    ('18', 'sortland videregående skole avd. bø'): (68.61961, 14.44969),
    # closed schools that only the historical years (2012-2016) bring back;
    # NSR, the address register and the place register have none of them, so
    # the pin is the school's own Wikipedia article's coordinate (no.wikipedia,
    # 26.09.2026), and for Midt-Østerdal, which has none, the Koppang tettsted
    ('03', 'manglerud videregående skole'): (59.89390, 10.82408),
    ('03', 'sofienberg videregående skole'): (59.92203, 10.76975),
    # closed in 2013 and inactive in NSR, so the name match fell on Heltberg
    # private gymnas (Sognsveien 75B) and Berg wore its pin, orgnr and website;
    # the pin is the address register's point for John Colletts allé 106
    ('03', 'berg videregående skole'): (59.94929, 10.74146),
    ('46', 'fana gymnas'): (60.33916, 5.34221),
    ('46', 'garnes vidaregåande skule'): (60.44600, 5.46550),
    ('46', 'u. pihl videregående skole'): (60.46771, 5.32159),
    ('34', 'midt-østerdal videregående skole'): (61.57219, 11.04659),
}

# A MANUAL coordinate skips NSR matching entirely — but build_dataset carries
# address/url/orgnr across rebuilds, so whatever an EARLIER run matched
# survives under the hand-placed pin. The Vanylven campus wore its parent
# school's Fosnavåg address, 28 km across the fjord, and Ålesund printed the
# Fagerlia-campus street under a Volsdalsberga pin. Say what is true instead:
# the pin's own identity, or nothing.
MANUAL_IDENTITY = {
    # the Agder campuses pinned above, with NSR's own identity for each
    ('42', 'arendal videregående skole'):
        {'address': 'Kirkebakken 8, 4836, ARENDAL', 'orgnr': '974573873',
         'url': 'www.arendal.vgs.no'},
    ('42', 'eilert sundt videregående skole'):
        {'address': 'Skoleplassen 1, 4550, FARSUND', 'orgnr': '874595012',
         'url': 'eilertsundt.vgs.no'},
    ('42', 'flekkefjord videregående skole'):
        {'address': 'Tunveien 50, 4405, FLEKKEFJORD', 'orgnr': '974595141',
         'url': 'flekkefjord.vgs.no'},
    ('18', 'sortland videregående skole avd. lødingen'):
        {'address': '8410 Lødingen', 'url': None, 'orgnr': None},
    ('18', 'sortland videregående skole avd. bø'):
        {'address': '8470 Bø i Vesterålen', 'url': None, 'orgnr': None},
    ('03', 'manglerud videregående skole'): {'address': None, 'url': None, 'orgnr': '974590980'},
    ('03', 'sofienberg videregående skole'): {'address': None, 'url': None, 'orgnr': '974591049'},
    ('03', 'berg videregående skole'):
        {'address': 'John Colletts allé 106, 0870, OSLO', 'url': None, 'orgnr': '974590832'},
    ('46', 'fana gymnas'): {'address': None, 'url': None, 'orgnr': None},
    ('46', 'garnes vidaregåande skule'): {'address': None, 'url': None, 'orgnr': None},
    ('46', 'u. pihl videregående skole'): {'address': None, 'url': None, 'orgnr': None},
    ('34', 'midt-østerdal videregående skole'): {'address': '2480 Koppang', 'url': None, 'orgnr': None},
    # the campus closed in 2019 and left every register; the inherited
    # identity belonged to the parent school in another kommune
    # its own (now deleted) register unit; no website of its own
    ('15', 'herøy vidaregåande skule, avd. vanylven'):
        {'address': '6140 Syvde', 'url': None, 'orgnr': '974577011'},
    # closed into the 2022 merger; the building still stands but the school
    # is gone from NSR, and the parent's identity is not its own
    ('15', 'fagerlia videregående skole'):
        {'address': 'Gangstøvikvegen 27, 6009, ÅLESUND', 'url': None, 'orgnr': None},
    # the pin is deliberately the school's own Volsdalsberga lokalitet
    # (so it does not stack on Fagerlia's); print that address, not the
    # main record's Fagerlia-campus street
    ('15', 'ålesund videregående skole'):
        {'address': 'Sjømannsvegen 47, 6008, ÅLESUND'},
    # a manual pin skips the register match, so the register's own identity
    # is restated here (NSR 974568004; its address spelling kept as printed)
    ('40', 'kragerø videregående skole'):
        {'address': 'Frydenborgveien 9-11, 3772, KRAGERØ', 'url': 'telemarkfylke.no/no/skoler/kragero-vgs/',
         'orgnr': '974568004'},
    # the campuses' figures end in 2022 and the parent's Otta address is not
    # theirs; say where they stood and nothing more
    # their own register units (closed 2025), no website of their own
    ('34', 'nord-gudbrandsdal vgs, avd. dombås'): {'address': '2660 Dombås', 'url': None, 'orgnr': '916178360'},
    ('34', 'nord-gudbrandsdal vgs, avd. lom'): {'address': '2686 Lom', 'url': None, 'orgnr': '974597217'},
    # hand-placed pins skip the register match, so their identity is set here
    ('11', 'stavanger offshore tekniske skole'): {'orgnr': '919938331'},
    ('11', 'øksnevad'): {'orgnr': '974624451'},
}


def get(url, timeout=30):
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout))


def fetch_nsr(refresh=False):
    if os.path.exists(CACHE) and not refresh:
        return json.load(open(CACHE))
    units, page, pages = [], 1, None
    while pages is None or page <= pages:
        d = get(f'https://data-nsr.udir.no/v4/enheter?sidenummer={page}&antallPerSide=1000')
        pages = d['AntallSider']
        units += [e for e in d['EnhetListe']
                  if e.get('ErVideregaaendeSkole') and e.get('ErAktiv')]
        print(f'  page {page}/{pages}: {len(units)} VGS so far')
        page += 1
        time.sleep(0.25)
    out = []
    for i, e in enumerate(units):
        try:
            det = get(f'https://data-nsr.udir.no/v3/enhet/{e["Organisasjonsnummer"]}')
        except Exception as ex:
            print(f'  detail failed {e["Navn"]}: {str(ex)[:50]}')
            continue
        k = det.get('Koordinat') or {}
        adr = det.get('Beliggenhetsadresse') or {}
        out.append({
            'orgnr': e['Organisasjonsnummer'], 'navn': det.get('Navn') or e['Navn'],
            'fylke': e.get('Fylkesnummer'), 'lat': k.get('Breddegrad'), 'lon': k.get('Lengdegrad'),
            'url': (det.get('Url') or '').strip(),
            'adresse': ', '.join(x for x in [adr.get('Adresse'), adr.get('Postnr'),
                                             adr.get('Poststed')] if x),
        })
        if i % 100 == 0:
            print(f'  details {i}/{len(units)}')
        time.sleep(0.12)
    json.dump(out, open(CACHE, 'w'), ensure_ascii=False, indent=1)
    return out


def simplify(name):
    n = (name or '').lower()
    n = re.sub(r'\bvid[ae]reg\w*\b', ' ', n)       # videregående/vidaregåande/videreg
    n = re.sub(r'\b(vgs|vg)\b', ' ', n)
    n = re.sub(r'\b(skole|skule|skulen|skolen|avdeling)\b', ' ', n)
    n = re.sub(r'\bavd\.?\b', ' ', n)
    n = n.replace('st.', 'st ')
    n = re.sub(r'[.,/()]', ' ', n).replace('-', ' ')
    return re.sub(r'\s+', ' ', n).strip()


def has_coords(u):
    return u.get('lat') and u.get('lon') and abs(u['lat']) > 1


def kartverket(address, fylke=None):
    """NSR stores addresses as "Street 16, 3629, NORE"; Kartverket's free-text
    search does not like the bare postcode in the middle, so try structured
    variants before giving up. Every hit is checked against the school's own
    county — a bare street name matches the same street anywhere in Norway
    (this put Numedal in Møre og Romsdal and Askøy in Vesterålen)."""
    if not address:
        return None
    parts = [p.strip() for p in address.split(',') if p.strip()]
    street = parts[0] if parts else ''
    street = re.sub(r'(\d+)\s*-\s*\d+$', r'\1', street)      # "Kabelgata 10-12"
    m = re.match(r'^(.*?)\s+(\d+)\s*[A-Za-z]?$', street)
    name, number = (m.group(1), m.group(2)) if m else (street, None)
    postnr = next((p for p in parts if re.fullmatch(r'\d{4}', p)), None)
    poststed = parts[-1] if len(parts) > 1 and parts[-1] != postnr else None
    # Kartverket matches a street name, not "street + number" free text
    tries = []
    if name and postnr:
        tries.append({'adressenavn': name, 'postnummer': postnr})
    if name and poststed:
        tries.append({'adressenavn': name, 'poststed': poststed})
    if name:
        tries.append({'sok': name})
    for params in tries:
        params['treffPerSide'] = 20
        try:
            hits = get('https://ws.geonorge.no/adresser/v1/sok?'
                       + urllib.parse.urlencode(params)).get('adresser', [])
        except Exception:
            continue
        hits = [h for h in hits
                if not fylke or str(h.get('kommunenummer', '')).startswith(fylke)]
        if not hits:
            continue
        exact = [h for h in hits if number and str(h.get('nummer')) == number]
        h = (exact or hits)[0]
        p = h['representasjonspunkt']
        return p['lat'], p['lon']
    return None


def stedsnavn(name, fylke=None):
    """Third tier: Kartverket's place-name register lists schools as named
    objects, which rescues schools NSR has dropped or renamed."""
    try:
        d = get('https://api.kartverket.no/stedsnavn/v1/navn?' + urllib.parse.urlencode(
            {'sok': name, 'treffPerSide': 20, 'utkoordsys': 4258}))
    except Exception:
        return None
    for n in d.get('navn', []):
        if n.get('navneobjekttype') != 'Skole':
            continue
        komm = (n.get('kommuner') or [{}])[0].get('kommunenummer', '')
        if fylke and not str(komm).startswith(fylke):
            continue
        p = n['representasjonspunkt']
        return p['nord'], p['øst']
    return None


def best_match(key, pool):
    exact = [u for u in pool if simplify(u['navn']) == key]
    if exact:
        return exact[0]
    subs = [u for u in pool if 'avd' not in u['navn'].lower()
            and (key in simplify(u['navn']) or simplify(u['navn']) in key)]
    if subs:
        return subs[0]
    # last resort: a branch ("avd") record — better a campus 2 km away than
    # no dot at all, and several counties list only the branch in NSR
    branch = [u for u in pool if key in simplify(u['navn'])]
    return branch[0] if branch else None


def main():
    nsr = fetch_nsr(refresh='--refresh' in os.sys.argv)
    print(f'NSR: {len(nsr)} active upper-secondary schools nationally')
    data = json.load(open(DATA))
    by_fylke = {}
    for u in nsr:
        by_fylke.setdefault(u['fylke'], []).append(u)

    unmatched = []
    for s in data['schools']:
        key = simplify(s['name'])
        # a human-verified coordinate always wins: the address fallback can
        # land on the wrong street inside the right county
        man = MANUAL.get((s.get('fylkesnummer'), key)) \
            or MANUAL.get((s.get('fylkesnummer'), s['name'].lower()))
        if man:
            s['lat'], s['lon'] = man
            s['nsr_name'] = '(manual)'
            fix = MANUAL_IDENTITY.get((s.get('fylkesnummer'), key)) \
                or MANUAL_IDENTITY.get((s.get('fylkesnummer'), s['name'].lower()))
            for f, v in (fix or {}).items():
                if v is None:
                    s.pop(f, None)
                else:
                    s[f] = v
            continue
        pool = by_fylke.get(s.get('fylkesnummer'), nsr)
        hit = best_match(key, pool)
        if hit and not has_coords(hit):
            pt = kartverket(hit.get('adresse'), s.get('fylkesnummer'))
            if pt:
                hit = dict(hit, lat=pt[0], lon=pt[1])
                print(f'  kartverket fallback: {s["name"]} -> {pt[0]:.4f},{pt[1]:.4f}')
        if hit:
            # identity first: the register knows who the school is even when
            # it does not know where (30 records carry lat 0.0)
            s['orgnr'] = hit['orgnr']
            if hit.get('adresse') and not s.get('address'):
                s['address'] = hit['adresse']
            if hit.get('url') and '@' not in hit['url'] and not s.get('url'):
                s['url'] = hit['url']
        if hit:
            # the register name is the match's, whichever service placed the pin
            s['nsr_name'] = hit['navn']
        if hit and has_coords(hit):
            s['lat'], s['lon'] = hit['lat'], hit['lon']
        else:
            man = MANUAL.get((s.get('fylkesnummer'), key)) or MANUAL.get((s.get('fylkesnummer'), s['name'].lower()))
            if man:
                s['lat'], s['lon'] = man
                s['nsr_name'] = '(manual)'
            else:
                # counties publish short names ("Numedal"); the register wants
                # the full one
                pt = None
                for cand in (s['name'], f'{s["name"]} videregående skole',
                             f'{s["name"]} vidaregåande skule',
                             (hit or {}).get('navn')):
                    if not cand:
                        continue
                    pt = stedsnavn(cand, s.get('fylkesnummer'))
                    if pt:
                        break
                if pt:
                    s['lat'], s['lon'] = pt
                    if not hit:
                        s['nsr_name'] = '(stedsnavn)'
                    print(f'  stedsnavn: {s["name"]} -> {pt[0]:.4f},{pt[1]:.4f}')
                else:
                    unmatched.append(f'{s["fylke"]}: {s["name"]}')

    json.dump(data, open(DATA, 'w'), ensure_ascii=False, indent=1)
    ok = sum(1 for s in data['schools'] if s.get('lat'))
    print(f'matched {ok}/{len(data["schools"])} schools with coordinates')
    for u in unmatched:
        print('  UNMATCHED:', u)


if __name__ == '__main__':
    main()
