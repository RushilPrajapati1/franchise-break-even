#!/usr/bin/env python3
"""Build data/areas.geojson: outlines of the 50 states, D.C. and the metro areas in data/raw/places.psv.

Run once (the daily job runs it only if the file is missing). Source: US Census cartographic boundary files, 2023.
"""
import csv, io, json, os, urllib.request, zipfile

import shapefile
from shapely.geometry import mapping, shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www2.census.gov/geo/tiger/GENZ2023/shp/"


def read(name):
    req = urllib.request.Request(BASE + name + ".zip", headers={"User-Agent": "franchise-break-even"})
    z = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(req, timeout=120).read()))
    part = lambda ext: io.BytesIO(z.read(name + ext))
    return shapefile.Reader(shp=part(".shp"), dbf=part(".dbf"), shx=part(".shx"))


def rounded(c):
    return [rounded(x) for x in c] if isinstance(c[0], (list, tuple)) else [round(c[0], 4), round(c[1], 4)]


def main():
    with open(os.path.join(ROOT, "data", "raw", "places.psv"), encoding="utf-8") as f:
        places = {r["id"]: r for r in csv.DictReader(f, delimiter="|")}
    out = []
    for name, key in (("cb_2023_us_state_500k", "STATEFP"), ("cb_2023_us_cbsa_500k", "CBSAFP")):
        for sr in read(name).iterShapeRecords():
            i = sr.record[key]
            if i in places:
                g = mapping(shape(sr.shape.__geo_interface__).buffer(0).simplify(0.002))
                out.append({"type": "Feature", "properties": {"id": i, "st": places[i]["st"]},
                            "geometry": {"type": g["type"], "coordinates": rounded(g["coordinates"])}})
    missing = set(places) - {"US"} - {f["properties"]["id"] for f in out}
    assert not missing, f"no outline for {missing}"
    with open(os.path.join(ROOT, "data", "areas.geojson"), "w") as f:
        json.dump({"type": "FeatureCollection", "features": out}, f, separators=(",", ":"))
    print(len(out), "areas")


if __name__ == "__main__":
    main()
