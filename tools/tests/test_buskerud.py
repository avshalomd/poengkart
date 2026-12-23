import json
import os
import sys

HERE = os.path.dirname(__file__)
sys.path.insert(0, os.path.join(HERE, '..'))


def test_free_choice_across_the_county():
    # FOR-2025-11-27-2983 § 3: «I Buskerud fylkeskommune er det fritt
    # skolevalg … uavhengig av bosted». The app said its chances applied to
    # residents of an intake area until 22 Dec 2026.
    from extractors import buskerud
    assert buskerud.META['free_choice'] is True
    data = json.load(open(os.path.join(HERE, '..', '..', 'web', 'public', 'data', 'schools.json'),
                          encoding='utf-8'))
    assert next(c for c in data['counties'] if c['fylke'] == 'Buskerud')['free_choice'] is True
    schools = [s for s in data['schools'] if s['fylke'] == 'Buskerud']
    assert schools and not any(s.get('catchment') for s in schools)
