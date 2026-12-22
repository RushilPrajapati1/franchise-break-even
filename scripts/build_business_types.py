#!/usr/bin/env python3
"""Build app/data/business_types.json: how many firms of each kind each metro area has, and what they pay.

Sources: US Census County Business Patterns 2023 (firms with employees) and American Community Survey 2025 (households).
Both come out once a year. To refresh, update the years below, delete the JSON file and run this again.
"""
import csv, io, json, os, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CENSUS = "https://www2.census.gov/programs-surveys/"
CBP, ACS = "2023", "2025"
KINDS = {
    "Home and trade services": {"238220": "Plumbing and HVAC", "238210": "Electrical", "238160": "Roofing", "238320": "Painting", "561730": "Landscaping",
                                "561720": "Cleaning and janitorial", "561740": "Carpet cleaning", "561710": "Pest control", "484210": "Moving", "811412": "Appliance repair"},
    "Care": {"624120": "Senior and disability care", "621610": "Home health care", "623312": "Assisted living", "624410": "Child care"},
    "Health": {"621210": "Dentists", "621340": "Physical and speech therapy", "541940": "Veterinarians"},
    "Education": {"611691": "Tutoring", "611620": "Sports and swim lessons", "611610": "Art, music and dance schools"},
    "Auto": {"811111": "Auto repair", "811121": "Auto body", "811191": "Oil change", "811192": "Car washes"},
    "Personal services": {"812112": "Hair salons", "812113": "Nail salons", "812199": "Massage and other personal care", "812310": "Coin laundries",
                          "812320": "Dry cleaners", "812910": "Pet care", "713940": "Gyms"},
    "Food": {"722511": "Full-service restaurants", "722513": "Fast food and takeout", "722515": "Coffee and snack shops", "445110": "Grocery stores"},
    "Property and office": {"531311": "Residential property management", "541213": "Tax preparation", "721110": "Hotels"},
}


def get(path):
    req = urllib.request.Request(CENSUS + path, headers={"User-Agent": "franchise-break-even"})
    return urllib.request.urlopen(req, timeout=180).read()


def unzip(path):
    z = zipfile.ZipFile(io.BytesIO(get(path)))
    return csv.DictReader(io.TextIOWrapper(z.open(z.namelist()[0]), encoding="latin-1"))


def main():
    with open(os.path.join(ROOT, "data", "raw", "places.psv"), encoding="utf-8") as f:
        metros = [r["id"] for r in csv.DictReader(f, delimiter="|") if len(r["id"]) == 5]
    kinds = {c: (g, n) for g, d in KINDS.items() for c, n in d.items()}
    yy = CBP[2:]
    rows = []
    for r in unzip(f"cbp/datasets/{CBP}/cbp{yy}us.zip"):
        if r["naics"] in kinds and r["lfo"] == "-":
            rows.append(("US", r))
    for r in unzip(f"cbp/datasets/{CBP}/cbp{yy}msa.zip"):
        if r["naics"] in kinds and r["msa"][-5:] in metros:
            rows.append((r["msa"][-5:], r))
    homes = {}
    lines = get(f"acs/summary_file/{ACS}/table-based-SF/data/1YRData/acsdt1y{ACS}-b25003.dat").decode().splitlines()
    col = lines[0].split("|").index("B25003_E001")
    for line in lines[1:]:
        c = line.split("|")
        if c[0] == "0100000US":
            homes["US"] = int(c[col])
        elif c[0].startswith("310M") and c[0][-5:] in metros:
            homes[c[0][-5:]] = int(c[col])
    assert set(homes) == {"US", *metros}, set(metros) - set(homes)
    out = {}
    for place, r in rows:
        # firms, employees, average yearly pay; an empty pay means too few people to publish
        emp, ap = int(r["emp"]), int(r["ap"])
        out.setdefault(r["naics"], {})[place] = [int(r["est"]), emp, round(ap * 1000 / emp) if emp and ap else None]
    assert set(out) == set(kinds) and all("US" in v for v in out.values()), set(kinds) - set(out)
    with open(os.path.join(ROOT, "app", "data", "business_types.json"), "w") as f:
        f.write(json.dumps({"firms_year": CBP, "homes_year": ACS, "homes": homes})[:-1] + ',"types":[\n' + ",\n".join(
            json.dumps({"code": c, "name": n, "group": g, "in": out[c]}, separators=(",", ":")) for c, (g, n) in kinds.items()) + "\n]}\n")
    print(len(out), "business types,", sum(len(v) for v in out.values()), "rows")


if __name__ == "__main__":
    main()
