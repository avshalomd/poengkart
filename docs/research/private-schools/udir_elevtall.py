#!/usr/bin/env python3
"""Pupil numbers per private upper-secondary school, per programme area and level.

Source: Udir "Statistikkportalen" report VGO_Elev_FylkSkol ("Elever - fylker og
skoler"), the table behind statistikkbanken's "Elevtall i videregaende skole".
API (open, no login): https://statistikkportalen.udir.no/api/rapportering/rest/v1/
  Statistikk/VGO/ElevV/3/2/{filterVerdier,data}
Filter syntax: Name(v1_v2)_Name2(v)...; radSti=** returns county and school rows.
Pupil counts are per 1 October. Small counts are suppressed by Udir (blank cell).

Stdlib only. Raw responses are cached under RAW; re-runs do not re-fetch.
Run: python3 -I udir_elevtall.py
"""
import csv
import json
import os
import subprocess
import sys
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.expanduser("~/poengkart-private-raw/udir")
CACHE = os.path.join(RAW, "cache")
BASE = "https://statistikkportalen.udir.no/api/rapportering/rest/v1/Statistikk/VGO/ElevV/3/2/"
YEARS = [202010, 202110, 202210, 202310, 202410, 202510]
PRIVATE = 2  # EierformID "Privat eiet"
DELAY = 1.5
UA = "poengkart-research/1.0 (public statistics, polite)"


def get(url, cache_name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, cache_name)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    time.sleep(DELAY)
    # curl, not urllib: the python.org build here lacks the system CA store
    body = subprocess.run(["curl", "-sS", "-m", "120", "-A", UA, url], check=True,
                          capture_output=True).stdout.decode("utf-8")
    data = json.loads(body)
    if isinstance(data, dict) and data.get("kode") and "metadata" not in data and "TidID" not in data:
        raise RuntimeError(f"API error for {url}: {body[:300]}")
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    return data


def data_url(prog_id):
    flt = "EierformID(%d)_TidID(%s)_EnhetID(-12)_ProgramomraadeID(%d)_KjoennID(-10)" % (
        PRIVATE, "_".join(str(y) for y in YEARS), prog_id)
    return BASE + "data?" + urllib.parse.urlencode({"filter": flt, "radSti": "**"})


def num(s):
    s = (s or "").replace("\xa0", "").replace(" ", "")
    return int(s) if s.isdigit() else None


def parse(d, prog_label, source_url, schools, out, blanks):
    if not d["metadata"]["columns"] or not d.get("rows"):
        return  # no private pupils in this programme area in any selected year
    # header levels: year > level (trinn) > gender > measure; the set of level columns
    # differs per response, so expand each header level to one name per data cell.
    def expand(level):
        names = []
        for c in level:
            names += [c["name"]] * int(c["columnCount"])
        return names
    cols = d["metadata"]["columns"]
    years, levels, genders = expand(cols[0]), expand(cols[1]), expand(cols[3])
    n_cols = len(d["rows"][0]["data"])
    assert len(years) == len(levels) == len(genders) == n_cols, (len(years), len(levels), len(genders), n_cols)
    for row in d["rows"]:
        parts = row["id"].split(".")
        if len(parts) != 3:
            continue
        enhet_id = int(parts[2])
        s = schools.get(enhet_id)
        if not s:
            continue
        for i, cell in enumerate(row["data"]):
            lvl, yr = levels[i], years[i]
            if lvl == "Alle trinn" or genders[i] != "Alle kjønn":
                continue
            n = num(cell)
            if n is None:
                blanks.append((s["kode"], yr, lvl, prog_label))
                continue
            out.append({"orgnr": s["kode"], "name": s["navn"], "school_year": yr, "level": lvl,
                        "programme": prog_label, "pupils": n,
                        "source_table": "Udir Statistikkportalen VGO_Elev_FylkSkol (Elever - fylker og skoler), private, per 1 Oct",
                        "source_url": source_url})


def main():
    fv = get(BASE + "filterVerdier", "filterVerdier.json")
    schools = {x["id"]: x for x in fv["EnhetID"] if x["nivaa"] == 3}
    progs = [x for x in fv["ProgramomraadeID"] if x["nivaa"] == 3]
    print(len(schools), "units,", len(progs), "programme areas", file=sys.stderr)
    out, blanks = [], []
    # total per school (all programmes) kept in cache only, used for checks
    tot = get(data_url(-10), "prog_-10.json")
    totals = []
    parse(tot, "TOTAL", data_url(-10), schools, totals, [])
    json.dump(totals, open(os.path.join(RAW, "totals_per_school.json"), "w"), ensure_ascii=False)
    for p in progs:
        url = data_url(p["id"])
        d = get(url, "prog_%d.json" % p["id"])
        if "rows" not in d:
            print("no rows", p["id"], p["navn"], file=sys.stderr)
            continue
        parse(d, p["navn"], url, schools, out, blanks)
    # which of the in-scope schools appear
    with open(os.path.join(HERE, "private-vgs.csv"), encoding="utf-8") as f:
        scope = [r for r in csv.DictReader(f) if r["in_scope"] == "1"]
    out.sort(key=lambda r: (r["orgnr"], r["school_year"], r["level"], r["programme"]))
    with open(os.path.join(HERE, "udir-elevtall.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["orgnr", "name", "school_year", "level", "programme", "pupils", "source_table", "source_url"])
        w.writeheader()
        w.writerows(out)
    have = {r["orgnr"] for r in out}
    all_private = {s["kode"]: s["navn"] for s in schools.values()}
    json.dump({"rows": len(out), "suppressed_cells": len(blanks),
               "in_scope": len(scope), "matched": sum(1 for r in scope if r["orgnr"] in have),
               "missing": [(r["orgnr"], r["name"], r["orgnr"] in all_private) for r in scope if r["orgnr"] not in have]},
              open(os.path.join(RAW, "summary.json"), "w"), ensure_ascii=False, indent=1)
    print(len(out), "rows", file=sys.stderr)


if __name__ == "__main__":
    main()
