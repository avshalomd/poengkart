#!/usr/bin/env python3
"""Turn scrape.py's raw folder into one row per school: programmes named on the
site, how admission ranks applicants, any cutoff wording, and the passages
behind each finding (for a human to check).

    python3 docs/research/private-schools/extract.py RAW_DIR [--csv out.csv] [--excerpts out.md]

PDFs are read with `pdftotext` (poppler) when it is on PATH.
"""
import argparse, csv, glob, json, os, re, shutil, subprocess

PROGRAMMES = {   # LK20 utdanningsprogram, as schools write them
    'ST': r'studiespesialisering|studieførebuande|studieforberedende',
    'IDR': r'idrettsfag',
    'MDD': r'musikk,? dans,? drama|musikk/dans/drama|\bmusikklinje',
    'KDA': r'kunst,? design og arkitektur',
    'MK': r'medier og kommunikasjon|media og kommunikasjon',
    'BA': r'bygg- og anleggsteknikk|bygg og anlegg',
    'EL': r'elektro og datateknologi|elektrofag',
    'HO': r'helse- og oppvekstfag|helse og oppvekst',
    'NA': r'naturbruk',
    'RM': r'restaurant- og matfag|restaurant og mat',
    'SR': r'salg,? service og reiseliv',
    'TP': r'teknologi- og industrifag|teknikk og industriell',
    'HDS': r'håndverk,? design og produktutvikling|frisør',
    'IM': r'informasjonsteknologi og medieproduksjon',
    'PB': r'påbygg',
}
SIGNALS = {
    'points': r'karakterpoeng|poengsum|inntakspoeng|skolepoeng|(rangert|rangering|prioritert|prioritering) (ut fr[ao]|etter) (beste )?karakter|karaktersnitt',
    'lottery': r'loddtrek|loddtrekning|trekning',
    'first_come': r'førstemann|først til mølla|først-til-mølla|i den rekkefølge søknad|etter ankomst|mottatt dato',
    'interview': r'intervju|inntakssamtale|opptakssamtale',
    'test': r'opptaksprøve|prøvespill|audition|idrettsfaglig (test|vurdering)|fysisk test|uttakstest|testdag',
    'bonus_points': r'tilleggspoeng',
    'priority_group': r'barn av ansatte|medlem(mer)? av|søsken|foresatte .{0,40}medlem|misjon|eierorganisasjon',
    'cutoff': r'poenggrense|laveste poeng|nedre grense|inntaksgrense|sist inntatte|lavest(e)? inntatt',
    'vigo': r'\bvigo\b',
}
DEADLINE = re.compile(r'søknadsfrist(en)?[^.\n]{0,40}?(\d{1,2}\.\s?(januar|februar|mars|april|mai|juni|[01]?\d\.))', re.I)
MINPTS = re.compile(r'(minst|minimum|over|ha)\s+(\d{2}([,.]\d+)?)\s*poeng', re.I)


def pdf_text(path):
    if not shutil.which('pdftotext'):
        return ''
    try:
        return subprocess.run(['pdftotext', '-layout', path, '-'], capture_output=True,
                              timeout=60).stdout.decode('utf-8', 'replace')
    except Exception:
        return ''


def window(t, m, n=220):
    return re.sub(r'\s+', ' ', t[max(0, m.start() - n):m.end() + n]).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('raw')
    ap.add_argument('--csv', default='admission-extract.csv')
    ap.add_argument('--excerpts', default='admission-excerpts.md')
    a = ap.parse_args()
    rows, md = [], []
    for d in sorted(glob.glob(os.path.join(a.raw, '*', 'meta.json'))):
        meta = json.load(open(d))
        sd = os.path.dirname(d)
        docs = []   # (url, text)
        pj = os.path.join(sd, 'pages.jsonl')
        if os.path.exists(pj):
            for line in open(pj, encoding='utf-8'):
                p = json.loads(line)
                if 'text' in p:
                    docs.append((p['url'], p['text']))
                elif p.get('pdf'):
                    docs.append((p['url'], pdf_text(os.path.join(sd, 'pdf', p['pdf']))))
        allt = '\n'.join(t for _, t in docs)
        row = dict(orgnr=meta['orgnr'], name=meta['name'], pages=meta.get('pages', 0),
                   pdfs=meta.get('pdfs', 0), reachable=int(bool(docs)),
                   programmes=' '.join(k for k, rx in PROGRAMMES.items() if re.search(rx, allt, re.I)))
        ex = []
        reg = [u for u, t in docs if re.search(r'(inntak|opptak)s?[-_ ]?reglement', u + ' ' + t[:600], re.I)]
        row['reglement_url'] = reg[0] if reg else ''
        for k, rx in SIGNALS.items():
            hit = None
            for u, t in docs:
                m = re.search(rx, t, re.I)
                if m:
                    hit = (u, window(t, m))
                    break
            row[k] = int(bool(hit))
            if hit and k in ('points', 'lottery', 'first_come', 'test', 'cutoff', 'priority_group', 'interview'):
                ex.append(f'- **{k}** ({hit[0]}): {hit[1]}')
        m = DEADLINE.search(allt)
        row['deadline'] = m.group(2) if m else ''
        mins = sorted({x.group(2) for x in MINPTS.finditer(allt)})
        row['min_points_mentioned'] = ' '.join(mins)
        row['errors'] = '; '.join(meta.get('errors', []))[:200]
        rows.append(row)
        # the ranking rules themselves: the passage after "more applicants than places"
        prio = ''
        for u, t in sorted(docs, key=lambda d: not re.search(r'(inntak|opptak)', d[0], re.I)):
            m = re.search(r'oversøk|flere søkere enn|fleire søkjarar enn|fleire søkarar enn|'
                          r'prioritering (av søkere|ved inntak|ved oversøk)|prioriteringar? ved', t, re.I)
            if m:
                prio = f"({u}) " + re.sub(r'\s+', ' ', t[max(0, m.start() - 150):m.start() + 1800])
                break
        row['has_priority_passage'] = int(bool(prio))
        md.append(f"## {meta['name']} ({meta['orgnr']})\n{meta.get('final') or meta.get('start')}\n"
                  + ('\n'.join(ex) if ex else '_nothing found_') + '\n'
                  + (f"\n> {prio}\n" if prio else ''))
    with open(a.csv, 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    open(a.excerpts, 'w', encoding='utf-8').write('\n'.join(md))
    print(f'{len(rows)} schools -> {a.csv}, {a.excerpts}')


if __name__ == '__main__':
    main()
