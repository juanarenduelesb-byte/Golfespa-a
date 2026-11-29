#!/usr/bin/env python3
"""Trazado propio de un campo desde foto aérea para la vista «Recorrido».

Junta: (1) las líneas de juego de cada hoyo (de OpenStreetMap o trazadas a mano sobre la foto, con el
orden de una fuente oficial), (2) máscaras de césped, arena y agua sacadas de la foto aérea por color,
y (3) lo que ya haya en OpenStreetMap (greens, agua, calles). Escribe un .osm sintético en .cache/
para que pipeline/recorrido.py genere site/privado/rec/<id>.js exactamente igual que el resto de campos.

Uso: python3 pipeline/trazado/build.py <config.json>
"""
import json, math, os, sys
import cv2, numpy as np
import xml.etree.ElementTree as ET

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

class Geo:
    def __init__(s, z, X0, Y0): s.z, s.X0, s.Y0 = z, X0, Y0
    def ll(s, px, py):
        n = 2 ** s.z; x = px / 256 + s.X0; y = py / 256 + s.Y0
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))), x / n * 360 - 180
    def px(s, lat, lon):
        n = 2 ** s.z; x = (lon + 180) / 360 * n; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
        return (x - s.X0) * 256, (y - s.Y0) * 256

def polys(mask, minpx, eps):
    cs, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        if cv2.contourArea(c) < minpx: continue
        a = cv2.approxPolyDP(c, eps, True)[:, 0, :]
        if len(a) >= 3: out.append([(float(x), float(y)) for x, y in a])
    return out

def main(cfgp):
    C = json.load(open(cfgp)); g = Geo(*C["geo"]); mpp = g_mpp = 156543.03392 * math.cos(math.radians(C["lat"])) / 2 ** C["geo"][0]
    im = cv2.imread(C["image"]); h, w = im.shape[:2]
    turf = cv2.imread(C["turf"], 0); sand = cv2.imread(C["sand"], 0) if C.get("sand") else np.zeros((h, w), np.uint8)
    water = cv2.imread(C["water"], 0) if C.get("water") else np.zeros((h, w), np.uint8)
    nid = [-1]; nodes = []; ways = []
    def node(px, py):
        la, lo = g.ll(px, py); nid[0] -= 1; nodes.append((nid[0], la, lo)); return nid[0]
    def way(pts, tags, closed=True):
        ids = [node(*p) for p in pts]
        if closed: ids.append(ids[0])
        nid[0] -= 1; ways.append((nid[0], ids, tags))
    holes = C["holes"]   # [{"n":1,"par":4,"m":metros,"line":[[px,py],...]}]  (px de la imagen)
    # tee más atrasado: si la línea es más corta que la tarjeta, se alarga hacia atrás solo mientras siga habiendo
    # césped (los tees son césped); así nunca se pone un tee donde la foto no lo muestra
    if C.get("extend_tees", True):
        for H in holes:
            P = H["line"]; Lm = sum(math.dist(P[i], P[i + 1]) for i in range(len(P) - 1)) * mpp
            need = H["m"] - Lm
            if need <= 5: continue
            (ax, ay), (bx, by) = P[0], P[1]; d = math.dist(P[0], P[1]); ux, uy = (ax - bx) / d, (ay - by) / d
            step = 1 / mpp; k = 0; last = 0; off = 0
            while k * 1.0 < need:
                k += 1; x, y = ax + ux * step * k, ay + uy * step * k
                if not (0 <= int(x) < w and 0 <= int(y) < h): break
                if turf[int(y), int(x)] > 0: last = k; off = 0
                else:
                    off += 1
                    if off > 4: break
            if last >= 3:
                H["line"][0] = [ax + ux * step * last, ay + uy * step * last]; H["ext"] = last
    for H in holes:
        way(H["line"], {"golf": "hole", "ref": str(H["n"]), "par": str(H["par"]), "name": f'{C["name"]} {H["n"]}'}, closed=False)
    # greens: el que dé la config, o el que se detecta en la foto alrededor del final de la línea
    lab = cv2.cvtColor(cv2.GaussianBlur(im, (5, 5), 0), cv2.COLOR_BGR2LAB).astype(np.float32)
    gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32)
    mu = cv2.blur(gray, (9, 9)); sd = np.sqrt(np.maximum(cv2.blur(gray * gray, (9, 9)) - mu * mu, 0))
    greens = {}; report = []
    for H in holes:
        if str(H["n"]) in C.get("greens", {}):
            greens[H["n"]] = C["greens"][str(H["n"])]; continue
        ex, ey = H["line"][-1]; R = int(C.get("green_r", 28) / mpp)
        x0, y0, x1, y1 = max(0, int(ex - R)), max(0, int(ey - R)), min(w, int(ex + R)), min(h, int(ey + R))
        L = lab[y0:y1, x0:x1, 0]; S = sd[y0:y1, x0:x1]; T = turf[y0:y1, x0:x1] > 0
        if T.sum() < 50: report.append((H["n"], "sin césped al final de la línea")); continue
        thrS = np.percentile(S[T], C.get("green_sd_pct", 35)); thrL = np.percentile(L[T], C.get("green_l_pct", 40))
        m = (T & (S <= thrS) & (L >= thrL)).astype(np.uint8) * 255
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8)); m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        yy, xx = np.mgrid[y0:y1, x0:x1]; m[(xx - ex) ** 2 + (yy - ey) ** 2 > R * R] = 0
        n, lb, st, cen = cv2.connectedComponentsWithStats(m)
        best = None
        for i in range(1, n):
            a = st[i, 4] * mpp * mpp
            if not 180 <= a <= 1800: continue
            d = math.hypot(cen[i][0] + x0 - ex, cen[i][1] + y0 - ey) * mpp
            if best is None or d < best[0]: best = (d, i, a)
        if best is None or best[0] > C.get("green_d", 18): report.append((H["n"], "green no detectado")); continue
        cs, _ = cv2.findContours((lb == best[1]).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        c = max(cs, key=cv2.contourArea); hull = cv2.convexHull(c)[:, 0, :]
        greens[H["n"]] = [(float(x + x0), float(y + y0)) for x, y in hull]
        report.append((H["n"], f"green {round(best[2])} m², a {round(best[0])} m del final"))
    for n_, P in greens.items(): way(P, {"golf": "green"})
    # lo de OpenStreetMap que se quiere conservar (agua, caminos...), incluidas las multipolígonas de agua
    keep = C.get("osm_keep"); kept = []
    if keep:
        t = ET.parse(keep["file"]).getroot(); N = {x.get("id"): (float(x.get("lat")), float(x.get("lon"))) for x in t.iter("node")}
        WY = {wy.get("id"): wy for wy in t.iter("way")}
        want = lambda tg: any(tg.get(k) in v for k, v in keep["tags"].items())
        pts_of = lambda wy: [g.px(*N[r.get("ref")]) for r in wy.findall("nd") if r.get("ref") in N]
        for wy in t.iter("way"):
            tg = {x.get("k"): x.get("v") for x in wy.findall("tag")}
            if want(tg):
                P = pts_of(wy)
                if len(P) >= 2: kept.append((P, tg))
        for rel in t.iter("relation"):
            tg = {x.get("k"): x.get("v") for x in rel.findall("tag")}
            if not want(tg): continue
            segs = [pts_of(WY[m.get("ref")]) for m in rel.findall("member") if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("ref") in WY]
            segs = [q for q in segs if len(q) >= 2]
            while segs:   # une los trozos del anillo exterior
                ring = segs.pop(0); grown = True
                while grown and math.dist(ring[0], ring[-1]) > 0.5:
                    grown = False
                    for i, q in enumerate(segs):
                        if math.dist(ring[-1], q[0]) < 0.5: ring += q[1:]; segs.pop(i); grown = True; break
                        if math.dist(ring[-1], q[-1]) < 0.5: ring += q[::-1][1:]; segs.pop(i); grown = True; break
                t2 = {k: v for k, v in tg.items() if k != "type"}; kept.append((ring, t2))
    for P, tg in kept:
        if tg.get("natural") == "water" or "water" in tg.get("golf", ""):
            cv2.fillPoly(water, [np.array(P, np.int32)], 255)
    turf = turf.copy(); turf[water > 0] = 0
    # césped segado = calle; arena dentro del campo = búnker; agua
    for P in polys(turf, 400, 2.0): way(P, {"golf": "fairway"})
    for P in polys(sand, int(6 / mpp / mpp), 1.2): way(P, {"golf": "bunker"})
    if not keep:
        for P in polys(water, int(60 / mpp / mpp), 2.0): way(P, {"natural": "water"})
    else:
        own = water.copy()
        for P, tg in kept:
            if tg.get("natural") == "water" or "water" in tg.get("golf", ""): cv2.fillPoly(own, [np.array(P, np.int32)], 0)
        for P in polys(own, int(60 / mpp / mpp), 2.0): way(P, {"natural": "water"})
        for P, tg in kept: way(P, tg, closed=False)
    root = ET.Element("osm", version="0.6")
    for i, la, lo in nodes: ET.SubElement(root, "node", id=str(i), lat=f"{la:.7f}", lon=f"{lo:.7f}")
    for i, ids, tg in ways:
        e = ET.SubElement(root, "way", id=str(i))
        for r in ids: ET.SubElement(e, "nd", ref=str(r))
        for k, v in tg.items(): ET.SubElement(e, "tag", k=k, v=v)
    out = os.path.join(ROOT, ".cache", f'osm_{C["id"]}.xml'); os.makedirs(os.path.dirname(out), exist_ok=True)
    ET.ElementTree(root).write(out, encoding="utf-8")
    for r in report: print("hoyo", *r)
    # salida colocada sobre la línea de juego a la distancia oficial (cuando la foto no deja ver el tee)
    if C.get("fit_tees"):
        for H in holes:
            P = H["line"]; Lm = sum(math.dist(P[i], P[i + 1]) for i in range(len(P) - 1)) * mpp; d = (H["m"] - Lm) / mpp
            (ax, ay), (bx, by) = P[0], P[1]; seg = math.dist(P[0], P[1])
            if d < 0 and -d > seg - 20 / mpp: d = -(seg - 20 / mpp)
            ux, uy = (ax - bx) / seg, (ay - by) / seg
            H["line"][0] = [ax + ux * d, ay + uy * d]
        # reescribir las líneas de juego en el .osm
        for w in root.iter("way"):
            tg = {t.get("k"): t.get("v") for t in w.findall("tag")}
            if tg.get("golf") == "hole":
                H = next(h for h in holes if str(h["n"]) == tg["ref"]); first = w.find("nd").get("ref")
                for nd in root.iter("node"):
                    if nd.get("id") == first:
                        la, lo = g.ll(*H["line"][0]); nd.set("lat", f"{la:.7f}"); nd.set("lon", f"{lo:.7f}")
        ET.ElementTree(root).write(out, encoding="utf-8")
    # comprobación contra la tarjeta
    for H in holes:
        P = H["line"]; Lm = sum(math.dist(P[i], P[i + 1]) for i in range(len(P) - 1)) * mpp
        flag = "  <-- revisar" if abs(Lm - H["m"]) > 25 else ""
        ext = f'  (tee atrasado {H["ext"]} m)' if H.get("ext") else ""
        print(f'{H["n"]:>2} par {H["par"]}  línea {Lm:5.0f} m  tarjeta {H["m"]} m{ext}{flag}')
    json.dump({"holes": holes, "greens": {str(k): v for k, v in greens.items()}}, open(out + ".holes.json", "w"))
    print("escrito", out)

if __name__ == "__main__":
    main(sys.argv[1])
