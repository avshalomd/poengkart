"""Do the official pages Rådgiver opens and links to still answer?

    python3 tools/radgiver_links.py             open them all, print what is wrong
    python3 tools/radgiver_links.py --fix       and write the new address of a page that has moved
    python3 tools/radgiver_links.py --report F  and say in F (markdown) what was found

The counties' pages on applying (server/county-pages.json), and Lovdata's page
for each regulation in data/regelverk.json. A page is good when it answers 200
with a title about applying; many sites send a dead address to their front
page, which answers 200 too. A page that has moved is one whose redirect ends
at such a title. Exit 1 when a page is broken. The model reads the pages when
it is asked, so a change of text on one needs nothing from here.
.github/workflows/radgiver-sources.yml runs it every week.
"""
import argparse
import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = ROOT / "server" / "county-pages.json"
RULES = ROOT / "data" / "regelverk.json"
ABOUT = re.compile(r"inntak|søk|opptak", re.I)
AGENT = "Mozilla/5.0 (compatible; poengkart-check; +https://poengkart.no)"


def fetch(url, tries=3, wait=20):
    """(status, final address, title). A site that is down for a moment gets
    more tries, so that a hiccup is not reported as a dead link."""
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENT}), timeout=30) as r:
                text = r.read(400_000).decode("utf-8", "replace")
                t = re.search(r"<title[^>]*>(.*?)</title>", text, re.S | re.I)
                return r.status, r.url, " ".join(html.unescape(t[1]).split()) if t else ""
        except urllib.error.HTTPError as e:
            status = e.code
        except OSError as e:
            status = getattr(e, "reason", None) or type(e).__name__
        if status in (404, 410):
            break
        if i < tries - 1:
            time.sleep(wait)
    return status, url, ""


def plain(url):
    return re.sub(r"^https?://(www\.)?", "", url.split("#")[0]).rstrip("/")


def judge(url, status, final, title, about=ABOUT):
    """('ok' | 'moved' | 'broken', what to say)"""
    if status != 200:
        return "broken", f"svarer {status}"
    if not about.search(title):
        return "broken", f"åpner «{title or 'uten tittel'}» på {final}, som ikke handler om inntak"
    if plain(final) != plain(url):
        return "moved", final
    return "ok", title


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fix", action="store_true")
    ap.add_argument("--report", type=Path)
    args = ap.parse_args()
    pages = json.loads(PAGES.read_text(encoding="utf-8"))
    laws = {x["law"]: f"https://lovdata.no/{x['ref']}" for x in json.loads(RULES.read_text(encoding="utf-8"))["laws"]}
    # Lovdata sends the short address on to its document page: that is no move
    jobs = [(k, u, ABOUT) for k, u in pages.items()] + [(k, u, re.compile("lov|forskrift", re.I)) for k, u in laws.items()]
    with ThreadPoolExecutor(6) as pool:
        found = list(pool.map(lambda j: judge(j[1], *fetch(j[1]), about=j[2]), jobs))
    lines, broken = [], 0
    for (name, url, _), (state, what) in zip(jobs, found):
        if state == "moved" and name in laws:
            state = "ok"
        print(f"{state:7} {name:32} {url}{'' if state == 'ok' else '  ' + what}")
        if state == "moved":
            lines.append(f"- **{name}**: flyttet fra {url} til {what}")
            pages[name] = what
        elif state == "broken":
            broken += 1
            lines.append(f"- **{name}**: {url} {what}")
    if args.fix and any(s == "moved" for s, _ in found):
        PAGES.write_text(json.dumps(pages, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.report:
        args.report.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
    sys.exit(1 if broken else 0)


if __name__ == "__main__":
    main()
