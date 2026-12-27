"""The admission rules behind Rådgiver (tools/regelverk.py -> data/regelverk.json)."""
import json
import os
import sys
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from regelverk import COUNTIES, County    # noqa: E402

LAWS = json.load(open(os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'regelverk.json'), encoding='utf-8'))['laws']


def par(n, title, *ledd, cls='legalArticle'):
    body = ''.join(f'<article class="legalP">{x}</article>' for x in ledd)
    return (f'<article class="{cls}"><h3 class="legalArticleHeader"><span class="legalArticleValue">§ {n}</span>'
            f'<span class="legalArticleTitle">{title}</span></h3>{body}</article>')


def order(text):
    return f'<article class="defaultP">{text}</article>'


def doc(*parts):
    return ET.fromstring(f'<html><body><main>{"".join(parts)}</main></body></html>')


def county():
    return County(doc(par(1, 'Formål', '(1) En.', '(2) To.'), par(2, 'Klage', '(1) Tre uker.'), par(3, 'Omvalg', '(1) Ja.')))


def test_a_ledd_with_a_number_takes_the_old_ones_place():
    c = county()
    c.change(doc(order('§ 1 (2) skal lyde:'), '<article class="legalP">(2) Ny to.</article>'), '2026-01-01')
    assert c.sections['1']['ledd'] == ['(1) En.', '(2) Ny to.'] and not c.unread


def test_repeal_and_renumbering_go_by_the_numbers_from_before():
    c = county()
    c.change(doc(order('§ 1 oppheves.'), order('§ 2 blir § 1'), order('§ 3 blir § 2')), '2026-01-01')
    assert [(n, s['title']) for n, s in c.sections.items()] == [('1', 'Klage'), ('2', 'Omvalg')]


def test_a_whole_paragraph_is_replaced():
    c = county()
    c.change(doc(order('§ 2 skal lyde:'), par(2, 'Klagefrist', '(1) Seks uker.', cls='futureLegalArticle')), '2026-01-01')
    assert c.sections['2'] == {'title': 'Klagefrist', 'ledd': ['(1) Seks uker.'], 'later': []}


def test_what_cannot_be_placed_is_kept_with_its_date():
    c = county()
    c.change(doc(order('§ 1 siste setning skal lyde:'), '<article class="legalP">Noe nytt.</article>'), '2026-01-01')
    assert '2026-01-01' in c.sections['1']['later'][0] and 'Noe nytt.' in c.sections['1']['later'][0]


def test_every_county_has_its_own_regulation_and_the_law_is_there():
    assert sorted(x['fylke'] for x in LAWS if x.get('fylke')) == sorted(COUNTIES)
    assert {x['law'] for x in LAWS if not x.get('fylke')} == {'Opplæringslova', 'Opplæringsforskrifta', 'Forvaltningsloven'}
    for x in LAWS:
        assert len(x['sections']) >= 8, x['law']
        numbers = [s[0] for s in x['sections']]
        assert len(numbers) == len(set(numbers)), x['law']
        assert all(text.strip() for _, _, text in x['sections']), x['law']
