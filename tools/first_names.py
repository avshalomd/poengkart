"""The first names in use in Norway, for the check that keeps pupils' names out
of Rådgiver (web/src/identity.ts): web/src/first-names.ts.

    python3 tools/first_names.py

SSB table 10501 has every first name with some 200 bearers or more, no key
needed (CC BY 4.0). Rebuild it when it feels old; names change slowly.
"""
import json
import urllib.request
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web" / "src" / "first-names.ts"


def main():
    with urllib.request.urlopen("https://data.ssb.no/api/v0/no/table/10501", timeout=60) as r:
        names = next(v for v in json.load(r)["variables"] if v["code"] == "Fornavn")["valueTexts"]
    words = sorted({w for n in names for w in n.lower().replace("-", " ").split() if len(w) > 1})
    OUT.write_text("/* Made by tools/first_names.py from SSB table 10501 (CC BY 4.0): do not edit. */\n"
                   f"export const FIRST_NAMES = '{' '.join(words)}';\n", encoding="utf-8")
    print(len(words), "names")


if __name__ == "__main__":
    main()
