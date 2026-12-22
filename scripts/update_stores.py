#!/usr/bin/env python3
"""Refresh the list of US stores for each brand in data/store_sources.json.

Source: All The Places (https://alltheplaces.xyz, CC0), which reads each chain's own store locator about once a week.
Writes app/data/stores/<slug>.json for each brand and app/data/stores/index.json. Safe to run every day:
a brand whose source file hasn't changed is skipped.

  python3 scripts/update_stores.py                 all brands
  python3 scripts/update_stores.py --only Popeyes  one brand
"""
import argparse, collections, datetime, json, math, os, re, sys, time, urllib.error, urllib.request, zoneinfo

from shapely import STRtree
from shapely.geometry import Point, shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "app", "data", "stores")
URL = "https://data.alltheplaces.xyz/runs/latest/output/{}.geojson"
RUNS = "https://data.alltheplaces.xyz/runs/history.json"
PARTIAL = 0.75     # under 75% of the brand's own unit count: look for a better crawl, else mark the list partial
REJECT = 0.40      # under 40%: don't publish it at all
LOOK_BACK = 100    # days of earlier crawls to look through
DROP = 0.80        # keep the old list if a brand suddenly has under 80% of its stores...
HOLD_DAYS = 28     # ...unless it stays that low for four weeks
CHURN = 0.15       # above this share of openings + closings, the source changed, not the stores
KEEP_DAYS = 180    # how long openings and closings stay listed
COAST = 0.03       # degrees; stores just outside a simplified coastline still count


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"['’.]", "", name.lower())).strip("-")


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return default


class Areas:
    def __init__(self, path):
        feats = load(path, None)["features"]
        self.sets = {}
        for kind, n in (("state", 2), ("metro", 5)):
            fs = [f for f in feats if len(f["properties"]["id"]) == n]
            geoms = [shape(f["geometry"]) for f in fs]
            self.sets[kind] = (STRtree(geoms), [f["properties"] for f in fs])

    def find(self, kind, lng, lat):
        tree, props = self.sets[kind]
        p = Point(lng, lat)
        hit = tree.query(p, predicate="intersects")
        if not len(hit) and kind == "state":
            hit = tree.query_nearest(p, max_distance=COAST)
        return props[int(hit[0])] if len(hit) else None


def get(url, tries=3):
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "franchise-break-even (github.com/RushilPrajapati1)"})
            return urllib.request.urlopen(req, timeout=180)
        except urllib.error.HTTPError as e:
            if e.code in (403, 404):
                raise
            err = e
        except OSError as e:
            err = e
        time.sleep(5 * (attempt + 1))
    raise err


def fetch(spider, seen_url):
    """(final url, features), or (url, None) when that file was already used."""
    with get(URL.format(spider)) as r:
        if r.url == seen_url:
            return r.url, None
        try:
            return r.url, json.loads(r.read())["features"]
        except ValueError:          # a crawl that was cut off; an earlier one may be whole
            return r.url, []


def run_of(url):
    m = re.search(r"/runs/(\d{4}-\d\d-\d\d)", url)
    return m[1] if m else ""


HISTORY = []


def earlier(url):
    """The same file from earlier crawls, newest first."""
    m = re.search(r"/runs/([^/]+)/", url)
    if not m:
        return
    if not HISTORY:
        with get(RUNS) as r:
            HISTORY.extend(sorted((x["run_id"] for x in json.loads(r.read())), reverse=True))
    oldest = (datetime.date.today() - datetime.timedelta(days=LOOK_BACK)).isoformat()
    for run in HISTORY:
        if oldest <= run < m[1]:
            u = url.replace(m[1], run)
            try:
                with get(u, tries=1) as r:
                    yield u, json.loads(r.read())["features"]
            except (OSError, ValueError):
                continue


def clean(text):
    return re.sub(r"\s+", " ", str(text or "")).strip(" ,")


def rows(features, only, areas):
    out, spots = [], set()
    for f in features:
        p, g = f["properties"], f.get("geometry")
        if p.get("end_date") or not g or not g.get("coordinates") or g["type"] != "Point":
            continue
        if only and p.get("brand:wikidata") not in only:
            continue
        lng, lat = g["coordinates"][:2]
        if p.get("addr:country", "US") not in ("US", "USA", "United States") or not (-180 <= lng < -60 and 18 < lat < 72):
            continue
        st = areas.find("state", lng, lat)
        if not st:
            continue
        m = areas.find("metro", lng, lat)
        street = clean(p.get("@addr:street_address") or p.get("addr:street_address") or " ".join(filter(None, [p.get("addr:housenumber"), p.get("addr:street")])) or p.get("addr:full"))
        spot = (round(lat, 4), round(lng, 4), street.lower())
        if spot in spots:
            continue
        spots.add(spot)
        out.append([str(f.get("id") or f"{spot}"), round(lat, 5), round(lng, 5), street, clean(p.get("addr:city")), st["st"],
                    clean(p.get("addr:postcode"))[:5], m["id"] if m else ""])
    return sorted(out, key=lambda r: (r[5], r[4].lower(), r[3].lower(), r[0]))


def compare(old, new):
    """Openings and closings. The same id, or a spot within about 150 m, is the same store."""
    ids_old, ids_new = {r[0] for r in old}, {r[0] for r in new}
    gone, came = [r for r in old if r[0] not in ids_new], [r for r in new if r[0] not in ids_old]
    grid = collections.defaultdict(list)
    for r in gone:
        grid[(round(r[1] * 500), round(r[2] * 500))].append(r)
    opened, matched = [], set()
    for r in came:
        gy, gx = round(r[1] * 500), round(r[2] * 500)
        near = next((o for y in (gy - 1, gy, gy + 1) for x in (gx - 1, gx, gx + 1) for o in grid.get((y, x), [])
                     if o[0] not in matched and math.hypot((o[1] - r[1]) * 111000, (o[2] - r[2]) * 111000 * math.cos(math.radians(r[1]))) < 150), None)
        matched.add(near[0]) if near else opened.append(r)
    return opened, [r for r in gone if r[0] not in matched]


def update(name, src, areas, today, rec):
    path = os.path.join(OUT, slug(name) + ".json")
    old = load(path, None)
    url, feats = fetch(src["spider"], rec.get("url") if "asof" in rec else None)
    if feats is None:
        return rec, "same"
    new, asof, about = rows(feats, src.get("only"), areas), run_of(url), src.get("about", 0)
    if not new or len(new) < PARTIAL * about:
        seen = f"{len(new)} of {len(feats)}"
        for u, fs in earlier(url):
            better = rows(fs, src.get("only"), areas)
            if len(better) > 1.1 * len(new):
                new, asof = better, run_of(u)
            if new and len(new) >= PARTIAL * about:
                break
        if not new or len(new) < REJECT * about:
            p = feats[0]["properties"] if feats else {}
            raise ValueError(f"incomplete: latest {seen} features are US stores, best earlier {len(new)}, expected about {about}; sample {p.get('addr:country')} {p.get('brand:wikidata')} geometry {bool(feats and feats[0].get('geometry'))}")
    changes, note = (old or {}).get("changes", []), "first"
    if old:
        was = len(old["stores"])
        held = rec.get("held") if was and len(new) < DROP * was else None
        if was and len(new) < DROP * was:
            held = held or today
            if (datetime.date.fromisoformat(today) - datetime.date.fromisoformat(held)).days < HOLD_DAYS:
                return {**rec, "held": held}, f"held: {was} -> {len(new)}"
        opened, closed = compare(old["stores"], new)
        if len(opened) + len(closed) > max(20, CHURN * was):
            note = f"source changed: +{len(opened)} -{len(closed)} not logged"
        else:
            changes = [[today, "opened", *r[3:8]] for r in opened] + [[today, "closed", *r[3:8]] for r in closed] + changes
            note = f"+{len(opened)} -{len(closed)}"
    cut = (datetime.date.fromisoformat(today) - datetime.timedelta(days=KEEP_DAYS)).isoformat()
    changes = [c for c in changes if c[0] >= cut][:1000]
    with open(path, "w", encoding="utf-8") as f:
        f.write('{"brand":' + json.dumps(name) + ',"fields":["id","lat","lng","street","city","state","zip","metro"],\n"changes":[' +
                ",\n".join(json.dumps(c, ensure_ascii=False) for c in changes) + '],\n"stores":[\n' +
                ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in new) + "\n]}\n")
    n = collections.Counter(r[5] for r in new) + collections.Counter(r[7] for r in new if r[7])
    return {"file": slug(name) + ".json", "url": url, "updated": today, "since": rec.get("since", today), "asof": asof, "us": len(new), **({"partial": about} if len(new) < PARTIAL * about else {}), "in": dict(sorted(n.items()))}, note


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    a = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    sources = {k: v for k, v in load(os.path.join(ROOT, "data", "store_sources.json"), {}).items() if not k.startswith("_")}
    areas = Areas(os.path.join(ROOT, "data", "areas.geojson"))
    ix_path = os.path.join(OUT, "index.json")
    brands = load(ix_path, {}).get("brands", {})
    today = datetime.datetime.now(zoneinfo.ZoneInfo("America/Los_Angeles")).date().isoformat()
    failed = []
    for name, src in sources.items():
        if a.only and name != a.only:
            continue
        try:
            brands[name], note = update(name, src, areas, today, brands.get(name, {}))
            print(f"{name:45} {brands[name].get('us', 0):6}  {note}", flush=True)
        except Exception as e:
            failed.append(name)
            if "incomplete" in str(e) and "asof" not in brands.get(name, {}):
                brands.pop(name, None)      # never publish a list that was never complete
            print(f"{name:45} FAILED  {type(e).__name__}: {e}", flush=True)
    brands = {k: v for k, v in sorted(brands.items()) if v.get("us")}
    with open(ix_path, "w", encoding="utf-8") as f:
        f.write(json.dumps({"checked": today, "source": "https://alltheplaces.xyz"})[:-1] + ',"brands":{\n' +
                ",\n".join(json.dumps(k, ensure_ascii=False) + ":" + json.dumps(v, separators=(",", ":")) for k, v in brands.items()) + "\n}}\n")
    for f in set(os.listdir(OUT)) - {b["file"] for b in brands.values()} - {"index.json"}:
        os.remove(os.path.join(OUT, f))
    print(f"{len(brands)} brands, {sum(b['us'] for b in brands.values())} stores; {len(failed)} failed: {', '.join(failed)}")
    # one broken brand keeps its old list; if a third fail, something bigger is wrong, so make the job show red
    sys.exit(1 if not a.only and len(failed) > len(sources) / 3 else 0)


if __name__ == "__main__":
    main()
