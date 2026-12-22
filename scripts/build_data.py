#!/usr/bin/env python3
"""Merge the raw brand lists into app/data/franchises.json. Standard library only.

data/raw/disclosure_documents.psv wins where a brand is in both lists.
Run:  python3 scripts/build_data.py
"""
import csv, json, os, statistics

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FCS = "https://franchisecostsheet.com/en/"
NOTES = {
    "Chick-fil-A": "Chick-fil-A owns its restaurants and also takes 50% of profit. Operators can't buy or resell a store, so treat this as a comparison only.",
    "McDonald's": "McDonald's is usually also the landlord and charges rent on top of these fees. Replace the rent figure with the one in the lease.",
    "KFC": "The 10.8% covers royalty and advertising together.",
    "Visiting Angels": "The 6% covers royalty and advertising together.",
    "Culver's": "The top of the investment range includes buying land.",
    "Anytime Fitness": "Charges flat fees instead of a percentage; they are in the fixed franchise fees.",
    "Snap Fitness": "Charges flat fees instead of a percentage; they are in the fixed franchise fees.",
}
PRESS = {  # brands whose document gives no sales figure
    "Subway": "press estimate, 2023 (Technomic)",
    "Taco Bell": "press estimate, 2023 (QSR Magazine)",
    "Little Caesars": "QSR Magazine estimate, 2025",
    "KFC": "FranchiseVS, disclosure document",
    "Primrose Schools": "FranchiseVS, disclosure document",
}


def rows(name):
    with open(os.path.join(ROOT, "data", "raw", name), newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f, delimiter="|", quoting=csv.QUOTE_NONE))


def num(v):
    return None if v in ("", None) else (float(v) if "." in v else int(v))


def main():
    with open(os.path.join(ROOT, "data", "categories.json"), encoding="utf-8") as f:
        cats = {k: v for k, v in json.load(f).items() if not k.startswith("_")}
    out = []
    for r in rows("disclosure_documents.psv"):
        b = {k: num(r[k]) for k in ("lo", "hi", "fee", "roy", "ad", "fixed", "sales", "transfer")}
        b.update(name=r["name"], cat=r["cat"], src="Franchise Cost Sheet", url=FCS, fdd=r["fdd"],
                 salesNote=PRESS.get(r["name"], "disclosure document" if b["sales"] else ""))
        out.append(b)
    have = {b["name"] for b in out}
    for r in rows("franchisevs.psv"):
        assert r["name"] not in have, r["name"]
        b = {k: num(r[k]) for k in ("lo", "hi", "fee", "roy", "ad", "sales")}
        b.update(name=r["name"], cat=r["cat"], fixed=None, transfer=None, src="FranchiseVS",
                 url="https://franchisevs.com/franchise/" + r["slug"], fdd="", salesNote="disclosure document" if b["sales"] else "")
        out.append(b)
    for b in out:
        assert b["cat"] in cats and b["lo"] <= b["hi"], b
        b["note"] = NOTES.get(b["name"], "")
        if b["roy"] is None:
            b["note"] = "The royalty isn't a plain percentage of sales in our source, so it is set to 0. Enter it from the franchise agreement."
    for k, c in cats.items():
        s = [b["sales"] for b in out if b["cat"] == k and b["sales"]]
        c["medianSales"] = round(statistics.median(s), -3) if s else None
    out.sort(key=lambda b: b["name"].lower())
    wage = {r["st"]: float(r["rate"]) for r in rows("min_wage_2027.psv")}
    places = [{k: v if k in ("id", "name", "st") else float(v) for k, v in r.items()} for r in rows("places.psv")]
    for p in places:
        p["min"] = wage.get(p["st"])
        assert p["min"] or p["id"] == "US", p
    with open(os.path.join(ROOT, "app", "data", "franchises.json"), "w", encoding="utf-8") as f:
        f.write('{"updated":"2026-12-21","categories":' + json.dumps(cats) + ',\n"places":[\n' +
                ",\n".join(json.dumps(p, ensure_ascii=False) for p in places) + '\n],\n"brands":[\n' +
                ",\n".join(json.dumps(b, ensure_ascii=False) for b in out) + "\n]}\n")
    with open(os.path.join(ROOT, "data", "hvac_model.json"), encoding="utf-8") as f:
        model = {k: v for k, v in json.load(f).items() if not k.startswith("_")}
    metros = [{k: v if k == "id" else num(v) for k, v in r.items()} for r in rows("hvac_metros.psv")]
    assert {m["id"] for m in metros} == {p["id"] for p in places if len(p["id"]) == 5 or p["id"] == "US"}
    with open(os.path.join(ROOT, "app", "data", "hvac.json"), "w", encoding="utf-8") as f:
        f.write('{"model":' + json.dumps(model) + ',\n"metros":[\n' + ",\n".join(json.dumps(m) for m in metros) + "\n]}\n")
    print(len(out), "brands;", sum(1 for b in out if b["sales"]), "with sales;", {k: (sum(b["cat"] == k for b in out), c["medianSales"]) for k, c in cats.items()})


if __name__ == "__main__":
    main()
