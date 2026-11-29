#!/usr/bin/env python3
"""Geometría de un campo de golf para la vista «Recorrido» del Calendario 2027.

Descarga de la API de OpenStreetMap la zona del campo y saca, en metros locales:
hoyos (línea de juego con par), calles, greens, tees, búnkeres, agua, rough, caminos,
vegetación, edificios y la costa. Los datos de OpenStreetMap son © OpenStreetMap contributors (ODbL).

Uso: python3 pipeline/recorrido.py buenavista -16.879 28.363 -16.849 28.381 [prefijo del nombre de los hoyos]
  Campos de 2027 hechos: buenavista, hilversum, rungsted, lausanne, morfontaine ("Grand Parcours").
  Pendientes de dibujar en OpenStreetMap (guía preparada en nov 2026). Prefijo del name de los hoyos:
    santaelena "Santa Elena", woburn "Duchess", waterloo "La Marache", rabat "Rouge".
    Al terminar: python3 pipeline/recorrido.py <id> w s e n "<prefijo>", añadir <id> a REC en site/privado/cal.js
    y comprobar cada hoyo contra la tarjeta (diferencia > 25 m = revisar tee o número).
Salida: site/privado/rec/<id>.js  (window.REC.<id>)
"""
import json, math, os, sys, urllib.request
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def main(cid, w, s, e, n, only=None):
    cache = os.path.join(ROOT, ".cache", f"osm_{cid}.xml")
    os.makedirs(os.path.dirname(cache), exist_ok=True)
    if not os.path.exists(cache):
        url = f"https://api.openstreetmap.org/api/0.6/map?bbox={w},{s},{e},{n}"
        req = urllib.request.Request(url, headers={"User-Agent": "golf-espanolas/1.0 (recorrido)"})
        open(cache, "wb").write(urllib.request.urlopen(req, timeout=120).read())
    t = ET.parse(cache).getroot()
    nodes = {x.get("id"): (float(x.get("lat")), float(x.get("lon"))) for x in t.iter("node")}
    lat0, lon0 = (s + n) / 2, (w + e) / 2
    kx, ky = math.cos(math.radians(lat0)) * 111320, 110540
    P = lambda la, lo: [round((lo - lon0) * kx, 1), round(-(la - lat0) * ky, 1)]

    out = {k: [] for k in ("fairway", "green", "tee", "bunker", "water", "rough", "path", "scrub", "heath", "rock", "building", "pool", "beach", "coast")}
    holes = []
    for wy in t.iter("way"):
        tg = {x.get("k"): x.get("v") for x in wy.findall("tag")}
        pts = [P(*nodes[r.get("ref")]) for r in wy.findall("nd") if r.get("ref") in nodes]
        if len(pts) < 2: continue
        g = tg.get("golf")
        if g == "hole":
            if only and not (tg.get("name") or "").startswith(only): continue
            if not (tg.get("ref") or "").isdigit(): continue
            holes.append({"n": int(tg.get("ref", 0) or 0), "par": int(tg.get("par", 0) or 0), "line": pts})
        elif g in ("fairway", "green", "tee", "bunker", "rough"): out[g].append(pts)
        elif g in ("water_hazard", "lateral_water_hazard") or tg.get("natural") == "water" or tg.get("leisure") == "swimming_pool":
            out["pool" if tg.get("leisure") == "swimming_pool" else "water"].append(pts)
        elif g == "cartpath" or tg.get("highway") in ("path", "footway", "track", "service", "residential", "unclassified"): out["path"].append(pts)
        elif tg.get("natural") == "heath": out["heath"].append(pts)
        elif tg.get("natural") in ("scrub", "wood") or tg.get("landuse") in ("forest", "orchard"): out["scrub"].append(pts)
        elif tg.get("natural") in ("bare_rock", "cliff"): out["rock"].append(pts)
        elif tg.get("natural") == "beach": out["beach"].append(pts)
        elif "building" in tg: out["building"].append(pts)
        elif tg.get("natural") == "coastline": out["coast"].append(pts)
    holes.sort(key=lambda h: h["n"])
    # algunas líneas de juego están dibujadas del green al tee: se orientan para que acaben en el green
    def dgreen(q):
        best = 1e9
        for P in out["green"]:
            cx = sum(a[0] for a in P) / len(P); cy = sum(a[1] for a in P) / len(P)
            best = min(best, math.hypot(q[0] - cx, q[1] - cy))
        return best
    for h in holes:
        if out["green"] and dgreen(h["line"][0]) < dgreen(h["line"][-1]):
            h["line"] = h["line"][::-1]; h["flip"] = True
    # solo lo que está en el campo o a su alrededor (margen de 200 m)
    gp = [q for k in ("fairway", "green", "tee", "bunker") for poly in out[k] for q in poly] + [q for h in holes for q in h["line"]]
    x0, x1 = min(q[0] for q in gp) - 200, max(q[0] for q in gp) + 200
    y0, y1 = min(q[1] for q in gp) - 200, max(q[1] for q in gp) + 200
    near = lambda poly: any(x0 <= q[0] <= x1 and y0 <= q[1] <= y1 for q in poly)
    for k in out:
        if k != "coast": out[k] = [poly for poly in out[k] if near(poly)]
    # el mar solo se dibuja cuando la costa forma parte del campo (Buenavista); en los demás se ignora
    out["coast"] = [[q for q in poly if x0 - 400 <= q[0] <= x1 + 400 and y0 - 400 <= q[1] <= y1 + 400] for poly in out["coast"]] if cid == "buenavista" else []
    box = [round(x0), round(y0), round(x1), round(y1)]
    res = {"id": cid, "box": box, "inland": cid != "buenavista", "attribution": os.environ.get("REC_ATTR", "© OpenStreetMap contributors (ODbL)"), "holes": holes, "f": out}
    path = os.path.join(ROOT, "site", "privado", "rec", f"{cid}.js")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write("/* generado por pipeline/recorrido.py · " + res["attribution"] + " */\n"
                f"(window.REC=window.REC||{{}})[{json.dumps(cid)}]=" + json.dumps(res, separators=(",", ":")) + ";\n")
    print(cid, len(holes), "hoyos", "girados", [h["n"] for h in holes if h.get("flip")], {k: len(v) for k, v in out.items()}, os.path.getsize(path) // 1024, "KB")

if __name__ == "__main__":
    main(sys.argv[1], *map(float, sys.argv[2:6]), *(sys.argv[6:7]))
