"""The admission rules themselves, for Rådgiver: data/regelverk.json.

    python3 tools/regelverk.py            fetch and rebuild
    python3 tools/regelverk.py --dir DIR  use archives already downloaded
    python3 tools/regelverk.py --report F say in F (markdown) what changed

.github/workflows/radgiver-sources.yml runs it every week. The file is written
only when the wording differs, and never when a law in it was not found.

Lovdata gives away the current acts and national regulations, and everything
announced in Norsk Lovtidend, as daily archives (https://api.lovdata.no, no
key). From them this keeps the chapters on admission in opplæringslova and
opplæringsforskrifta, the general rules on appeals, and every county's own
regulation on inntak.

County regulations come as announced: the first text, then each change. The
changes are worked in here (whole paragraphs, numbered ledd, renumbering,
repeals); one that cannot be placed for certain is kept beside the paragraph
with its date. Lovdata is where to check the wording, and each paragraph
links there. What could not be read at all is printed, so look at the output
before committing.
"""
import argparse
import datetime
import difflib
import json
import re
import sys
import tarfile
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "regelverk.json"
LIST = "https://api.lovdata.no/v1/publicData/list"
API = "https://api.lovdata.no/v1/publicData/get/"
NOW = ["gjeldende-lover.tar.bz2", "gjeldende-sentrale-forskrifter.tar.bz2"]

# file, short name, and the paragraphs to keep
NATIONAL = [
    ("nl-20230609-030.xml", "Opplæringslova", r"(5|6|9|16)-\d+|18-3|24-5|29-[12]"),
    ("sf-20240603-0900.xml", "Opplæringsforskrifta", r"(4|5|8|10|13)-\d+|6-([5-9]|1[0-2])|9-([1-9]|[1-4]\d|5[0-4])"),
    ("nl-19670210-000.xml", "Forvaltningsloven", r"2[4-9]|3[0-6]"),
]
COUNTIES = ["Agder", "Akershus", "Buskerud", "Finnmark", "Innlandet", "Møre og Romsdal", "Nordland", "Oslo",
            "Rogaland", "Telemark", "Troms", "Trøndelag", "Vestfold", "Vestland", "Østfold"]
NUM = r"\d+(?:-\d+)?(?: ?[a-z]\b)?"
# the closing line of a change, which is not part of the paragraph before it
IN_FORCE = r"[^.]{0,120}(i kraft|gjeld(er)? fr[aå]) "
ORDER = r"skal (lyde|lyda|lyd)|\bblir\b|opphev|slett|gjøres følg|gjort følg|får følg|utgår|tilføy"


def squash(text):
    return re.sub(r"\s+", " ", text.replace("\u00ad", "").replace("\u00a0", " ")).strip()


def meta(doc, cls):
    """A field of the document head; a list gives its items."""
    dd = doc.find(f".//dd[@class='{cls}']")
    if dd is None:
        return []
    return [squash("".join(li.itertext())) for li in dd.iter("li")] or [squash("".join(dd.itertext()))]


def paragraphs(article):
    """The ledd of a paragraph, one string each, list items on their own lines."""
    out = []
    for el in article:
        if el.tag == "span" or el.tag in ("h2", "h3", "h4") or el.get("class") in ("legalArticleHeader", "futureLegalArticleHeader", "changesToParent"):
            continue
        for li in el.iter("li"):
            li.text = f"\n- {li.get('data-name') or ''} {li.text or ''}"
        for td in list(el.iter("td")) + list(el.iter("th")):
            td.tail = " | " + (td.tail or "")
        t = "\n".join(filter(None, map(squash, "".join(el.itertext()).split("\n"))))
        if t:
            out.append(t)
    return out


def article(el):
    n = squash("".join(el.find(".//span[@class='legalArticleValue']").itertext())).replace("§", "").strip(" .")
    t = el.find(".//span[@class='legalArticleTitle']")
    return n, squash("".join(t.itertext())) if t is not None else "", paragraphs(el)


def articles(doc, cls="legalArticle"):
    return [article(a) for a in doc.iter("article") if a.get("class") == cls]


class County:
    """A county's regulation with its later changes worked in."""

    def __init__(self, doc):
        self.sections = {n: {"title": t, "ledd": ps, "later": []} for n, t, ps in articles(doc)}
        self.unread = []

    def change(self, doc, date):
        """Work one announced change in: first what is repealed and renumbered,
        all of it by the numbers from before, then the new wording."""
        steps = self.steps(doc)
        old, gone, moved = self.sections, set(), {}
        for step in steps:
            for a, b, c in re.findall(r"§§ (\d+)[–-](\d+) blir §§ (\d+)[–-]", step["text"]):
                moved.update({str(i): str(i - int(a) + int(c)) for i in range(int(a), int(b) + 1)})
            moved.update(re.findall(rf"§ ({NUM}) (?:blir|får nytt paragrafnummer) (?:ny )?(?:§ )?({NUM})", step["text"]))
            repeal = re.search(r"§§? ([\d ,og§–-]+?)(?: [a-zæøå]+)? (?:opphev|slett)", step["text"])
            gone.update(re.findall(NUM, repeal[1]) if repeal else [])
            step["done"] = bool(repeal) or " blir " in step["text"] or "nytt paragrafnummer" in step["text"]
        taken = {moved[n] for n in moved if n in old}
        self.sections = {moved.get(n, n): s for n, s in old.items() if n not in gone and (n in moved or n not in taken)}
        for step in steps:
            for n, title, ps in step["whole"]:
                # a county may name the paragraph by its number from before
                if n in moved and n in old and difflib.SequenceMatcher(None, old[n]["title"], title).ratio() > 0.6:
                    n = moved[n]
                self.sections[n] = {"title": title, "ledd": ps, "later": []}
            if step["ledd"] and not step["whole"] and "skal ly" in step["text"]:
                self.reword(step["text"], step["ledd"], date)
            elif not step["whole"] and not step["done"] and "§" in step["text"] and not re.match(r"I(kkje)? forskrift", step["text"]):
                self.unread.append(step["text"])
        self.sections = dict(sorted(self.sections.items(), key=lambda x: [int(i) for i in re.findall(r"\d+", x[0])]))

    def reword(self, text, ledd, date):
        n = re.findall(rf"§ ({NUM})", text)
        n = n[-1] if n else None
        s = self.sections.get(n)
        nums = [re.match(r"\(\d+\)", p) for p in ledd]
        if s and re.search(rf"§ {n} skal ly", text):
            s["ledd"], s["later"] = ledd, []
        elif s and all(nums) and all(any(q.startswith(m[0]) for q in s["ledd"]) for m in nums):
            new = {m[0]: p for m, p in zip(nums, ledd)}
            s["ledd"] = [new.get((re.match(r"\(\d+\)", q) or [""])[0], q) for q in s["ledd"]]
        elif s:
            s["later"].append(f"Endret {date}. {text}\n" + "\n".join(ledd))
        elif n and all(nums):
            self.sections[n] = {"title": "", "ledd": ledd, "later": []}
        else:
            self.unread.append(text)

    @staticmethod
    def steps(doc):
        """The orders of a change («§ 7 skal lyde:») with the wording under each."""
        kinds = ("defaultP", "legalP", "numberedLegalP", "futureLegalArticle")
        flat = [a for a in doc.find(".//main").iter("article") if a.get("class") in kinds]
        inside = {id(x) for a in flat for x in a.iter() if x is not a}
        steps = []
        for a in flat:
            if id(a) in inside:
                continue
            if a.get("class") == "futureLegalArticle":
                if steps:
                    steps[-1]["whole"].append(article(a))
                continue
            text = "\n".join(paragraphs(ET.fromstring(f"<x>{ET.tostring(a, encoding='unicode')}</x>")))
            if a.get("class") == "defaultP" and len(text) < 400 and re.search(ORDER, text):
                steps.append({"text": text, "whole": [], "ledd": []})
            elif steps and not re.match(IN_FORCE, text):
                steps[-1]["ledd"].append(text)
        return steps


def local_archives(names):
    """The archives of Lovtidend's local regulations: one of the years gone by
    and one of this year, whose names move on every January."""
    return sorted(n for n in names if re.fullmatch(r"lovtidend-avd2-[\d-]+\.tar\.bz2", n))


def fetch(folder):
    folder.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(LIST, timeout=60) as r:
        local = local_archives(x["filename"] for x in json.load(r))
    if not local:
        sys.exit("Lovdata lister ingen lokale forskrifter")
    for name in NOW + local:
        if not (folder / name).exists():
            print("henter", name)
            with urllib.request.urlopen(API + name, timeout=300) as r:
                (folder / name).write_bytes(r.read())
    return local


def changes(old, new):
    """What differs between two sets of laws, one line for each law."""
    before, lines = {x["law"]: x for x in old}, []
    for x in new:
        o = before.get(x["law"])
        if o == x:
            continue
        if not o or o["ref"] != x["ref"]:
            lines.append(f"**{x['law']}**: ny forskrift, {x['ref']}, i kraft {x['from']}")
            continue
        a, b = ({n: rest for n, *rest in y["sections"]} for y in (o, x))
        what = [f"{word} § " + ", ".join(ns) for word, ns in (
            ("endret", [n for n in b if n in a and a[n] != b[n]]), ("ny", [n for n in b if n not in a]),
            ("borte", [n for n in a if n not in b])) if ns]
        lines.append(f"**{x['law']}** ({x['ref']}): " + ("; ".join(what) or "bare datoene er endret"))
    return lines


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=ROOT / "tools" / ".cache" / "lovdata")
    ap.add_argument("--report", type=Path)
    args = ap.parse_args()
    folder = args.dir
    local_names = fetch(folder)
    laws, local = [], []
    want = {f: (name, keep) for f, name, keep in NATIONAL}
    for arch in NOW:
        with tarfile.open(folder / arch) as t:
            for m in t:
                hit = want.get(Path(m.name).name)
                if not hit:
                    continue
                doc = ET.fromstring(t.extractfile(m).read().decode("utf-8").replace("<!DOCTYPE html>", ""))
                ref = meta(doc, "refid")[0]
                laws.append({"law": hit[0], "ref": ref, "from": (meta(doc, "lastChangeInForce") or meta(doc, "dateInForce"))[0][:10],
                             "sections": [[n, title, "\n".join(ps)] for n, title, ps in articles(doc) if re.fullmatch(hit[1], n) and ps]})
    for arch in local_names:
        with tarfile.open(folder / arch) as t:
            for m in t:
                if not m.isfile() or Path(m.name).name < "lf-2020":
                    continue
                raw = t.extractfile(m).read()
                title = re.search(rb"<title>(.*?)</title>", raw[:3000], re.S)
                if not title or not re.search(r"inntak (og formidling )?til vid[ae]reg|for inntak", title[1].decode("utf-8")):
                    continue
                doc = ET.fromstring(raw.decode("utf-8").replace("<!DOCTYPE html>", ""))
                local.append((meta(doc, "refid")[0], title[1].decode("utf-8"), doc))
    local.sort(key=lambda x: x[0])
    trouble = []
    for c in COUNTIES:
        mine = [x for x in local if any(c in a for a in meta(x[2], "appliesTo"))]
        base = [x for x in mine if "endring" not in x[1] and "opphev" not in x[1]]
        if not base:
            trouble.append(f"{c}: ingen forskrift funnet")
            continue
        ref, _, doc = base[-1]
        reg, changed = County(doc), ""
        for r, title, d in mine:
            if r > ref and any(ref in x for x in meta(d, "changesToDocuments")) and articles(d, "futureLegalArticle") + list(d.iter("article")):
                if "Feil versjon" in "".join(d.itertext()):
                    continue
                changed = r.split("/")[1][:10]
                reg.change(d, changed)
        trouble += [f"{c}: {t[:150]}" for t in reg.unread]
        laws.append({"law": f"Inntaksforskrift for {c}", "fylke": c, "ref": ref, "from": meta(doc, "dateInForce")[0][:10],
                     **({"changed": changed} if changed else {}),
                     "sections": [[n, s["title"], "\n".join(s["ledd"] + s["later"])] for n, s in reg.sections.items() if s["ledd"]]})
    old = json.loads(OUT.read_text(encoding="utf-8"))["laws"] if OUT.exists() else []
    for x in laws:
        print(f"{x['law']:38}{x['ref']:32}{x['from']}  {x.get('changed', ''):12}{len(x['sections']):4} §§")
    for t in trouble:
        print("IKKE PLASSERT ", t, file=sys.stderr)
    gone = {x["law"] for x in old} - {x["law"] for x in laws if x["sections"]}
    if gone:
        sys.exit(f"Ikke funnet hos Lovdata, så ingenting er skrevet: {', '.join(sorted(gone))}")
    lines = changes(old, laws)
    if args.report:
        args.report.write_text("".join(f"- {x}\n" for x in lines) + (
            "\nIkke plassert, se på dem for hånd:\n\n" + "".join(f"- {t}\n" for t in trouble) if lines and trouble else ""), encoding="utf-8")
    if not lines:
        print("uendret")
        return
    print("\n".join(lines))
    out = {"source": "Lovdata, https://api.lovdata.no/publicData", "fetched": datetime.date.today().isoformat(), "laws": laws}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=0, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{OUT.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
