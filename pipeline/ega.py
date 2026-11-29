#!/usr/bin/env python3
"""Histórico de España en los Europeos por equipos de la EGA (Girls y Ladies).

Lee los PDF de resultados que publica la EGA (ega-golf.ch, archivo de resultados) y saca, solo para España:
  - puesto final del equipo y puesto/golpes del equipo en la clasificación stroke play
  - cada jugadora: vueltas medal, puesto individual
  - cada eliminatoria: ronda, fecha, rival, resultado del equipo y cada partido
    (foursomes con la pareja española y la rival, individuales con la rival y el resultado)
y lo enlaza con las jugadoras del área privada cuando el nombre coincide.

Salida: lib/ega.json. Se sirve SOLO con sesión iniciada (/api/ega), no como archivo público.
Uso: python3 pipeline/ega.py            (necesita pdftotext; descarga los PDF a .cache/ega)
"""
import json, os, re, subprocess, sys, unicodedata, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, ".cache", "ega")
OUT = os.path.join(ROOT, "lib", "ega.json")

B = "https://www.ega-golf.ch/sites/ega/files/"
FUENTES = [
    # (id, tipo, año, sede, url) — del archivo https://www.ega-golf.ch/events/results-archive
    ("egtc2026", "girls", 2026, "Golf & Country Club Zürich (Suiza)", B + "ckeditor/EGTC%20FINAL%20RESULTS.pdf"),
    ("egtc2025", "girls", 2025, "Slaley Hall (Inglaterra)", B + "ckeditor/results_4.pdf"),
    ("egtc2024", "girls", 2024, "Göteborgs Golf Klubb (Suecia)", B + "results_egtc_2024_0.pdf"),
    ("egtc2023", "girls", 2023, "Hossegor Golf Club (Francia)", B + "egtc2023_complete_results_0.pdf"),
    ("egtc2022", "girls", 2022, "Oddur Golf Club (Islandia)", B + "complete_results_11.pdf"),
    ("egtc2021", "girls", 2021, "Montado Golf Resort (Portugal)", B + "egtc_2021_complete_results.pdf"),
    ("egtc2020", "girls", 2020, "Green Resort Hrubá Borša (Eslovaquia)", B + "egtc_2020_complete_results.pdf"),
    ("egtc2019", "girls", 2019, "Parador de El Saler (España)", B + "egtc_19_complete_results_0.pdf"),
    ("egtc2018", "girls", 2018, "Forsgårdens GK (Suecia)", B + "egtc_18_swe_complete_results_0.pdf"),
    ("eltc2026", "ladies", 2026, "PGA National Slieve Russell (Irlanda)", B + "ckeditor/ELTC%20FINAL%20RESULTS.pdf"),
    ("eltc2025", "ladies", 2025, "Golf de Chantilly (Francia)", B + "ckeditor/results_3_0.pdf"),
    ("eltc2024", "ladies", 2024, "RSHE Club de Campo (España)", B + "results_eltc_2024_0.pdf"),
    ("eltc2023", "ladies", 2023, "Tawast Golf & Country Club (Finlandia)", B + "eltc_complete_results_0.pdf"),
    ("eltc2022", "ladies", 2022, "Conwy Golf Club (Gales)", B + "complete_results_14.pdf"),
    ("eltc2021", "ladies", 2021, "Royal County Down (Irlanda del Norte)", B + "eltc_2021_complete_results.pdf"),
    ("eltc2020", "ladies", 2020, "Upsala Golfklubb (Suecia)", B + "2020_european_ladies_team_championship.pdf"),
    ("eltc2019", "ladies", 2019, "Is Molas (Italia)", B + "eltc_19_complete_results_3.pdf"),
    ("eltc2018", "ladies", 2018, "GC Murhof (Austria)", B + "eltc_18_aut_complete_results_0.pdf"),
]
NOMBRE = {"girls": "Europeo Sub-18 Femenino por Equipos", "ladies": "Europeo Absoluto Femenino por Equipos"}

PAISES = {"spain": "España", "france": "Francia", "italy": "Italia", "germany": "Alemania", "england": "Inglaterra", "ireland": "Irlanda",
          "sweden": "Suecia", "denmark": "Dinamarca", "norway": "Noruega", "finland": "Finlandia", "scotland": "Escocia", "wales": "Gales",
          "netherlands": "Países Bajos", "belgium": "Bélgica", "switzerland": "Suiza", "austria": "Austria", "czech republic": "Chequia", "czech rep": "Chequia",
          "slovakia": "Eslovaquia", "slovenia": "Eslovenia", "iceland": "Islandia", "portugal": "Portugal", "poland": "Polonia",
          "hungary": "Hungría", "russia": "Rusia", "luxembourg": "Luxemburgo", "estonia": "Estonia", "lithuania": "Lituania",
          "latvia": "Letonia", "turkey": "Turquía", "greece": "Grecia", "croatia": "Croacia", "serbia": "Serbia", "ukraine": "Ucrania",
          "northern ireland": "Irlanda del Norte", "great britain": "Gran Bretaña", "romania": "Rumanía", "bulgaria": "Bulgaria"}
PAIS_RE = "|".join(sorted([re.escape(k) for k in PAISES] + [r"czech rep\."], key=len, reverse=True))

def norm(s):
    s = unicodedata.normalize("NFD", s or "")
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z ]", " ", s.lower()).split()

def pais(s):
    return PAISES.get(" ".join(norm(s)), s.strip().title())

def texto(fid, url):
    os.makedirs(CACHE, exist_ok=True)
    pdf, txt = os.path.join(CACHE, fid + ".pdf"), os.path.join(CACHE, fid + ".txt")
    if not os.path.exists(pdf):
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (historico-espanolas)"})
        with urllib.request.urlopen(req, timeout=90) as r, open(pdf, "wb") as f:
            f.write(r.read())
    if not os.path.exists(txt):
        subprocess.run(["pdftotext", "-layout", pdf, txt], check=True)
    return open(txt, encoding="utf-8", errors="replace").read().splitlines()

DIA = re.compile(r"^\s*(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),\s*([A-Z][a-z]{2})\s+(\d{1,2})\s*$")
MES = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
CAB = re.compile(r"^\s*(" + PAIS_RE + r")\s{3,}(" + PAIS_RE + r")\s*$", re.I)
FILA = re.compile(r"^\s*(?P<L>\S.*?)?\s{2,}(?P<lp>1|0|½)\s+(?P<res>\d+\s+Holes?|\d+\s*&\s*\d+|\d+(?:st|nd|rd|th)|Halved|W/?O|A/?S|Conceded|Retired|DQ)\s+(?P<rp>1|0|½)(?:\s{2,}(?P<R>\S.*?))?\s*$")
PTS = {"1": 1.0, "0": 0.0, "½": 0.5}
INDIV = re.compile(r"^\s*(?P<pos>T?\d+|RTD|WD|DQ|NR|DNS)?\s+(?P<n>[^\d,]+,\s*[^\d]+?)\s{2,}Spain\s+(?:[+-]?\d+\.\d\s+)?(?P<tp>Par|[+-]\d+)?\s*(?P<nums>(?:\d{2,3}\s*)+)$", re.I)
EQUIPO = re.compile(r"^\s*(?P<pos>T?\d+)\s+Spain\s+(?P<tp>Par|[+-]\d+)\s+(?P<nums>(?:\d{3}\s*)+)$", re.I)

def nombre(n):
    """'REVUELTA GOICOECHEA, Amanda' -> 'Amanda Revuelta Goicoechea'"""
    ap, _, no = n.partition(",")
    ap = " ".join(w if any(c.islower() for c in w) else w.capitalize() if "-" not in w else "-".join(x.capitalize() for x in w.split("-")) for w in ap.split())
    return f"{no.strip()} {ap}".strip()

def cifras(nums):
    v = [int(x) for x in nums.split()]
    if len(v) >= 3 and v[-1] == sum(v[:-1]):
        v = v[:-1]
    return v

def parsear(lineas, anio):
    ev = {"pos": None, "flightFinal": None, "team": None, "players": [], "matches": []}
    # puesto final: primer bloque «FINAL RANKING»
    for i, l in enumerate(lineas):
        if "FINAL RANKING" in l.upper():
            for l2 in lineas[i + 1:i + 60]:
                m = re.match(r"^\s*(\d+)\s+SPAIN\s*$", l2, re.I)
                if m:
                    ev["pos"] = int(m.group(1)); break
            break
    # equipo en stroke play
    for l in lineas:
        m = EQUIPO.match(l)
        if m:
            r = cifras(m.group("nums"))
            ev["team"] = {"pos": m.group("pos"), "tp": m.group("tp"), "rounds": r[:-1] if len(r) > 1 and r[-1] == sum(r[:-1]) else r}
            break
    # jugadoras: líneas con «Spain»; la que trae puesto manda
    vistos = {}
    for l in lineas:
        m = INDIV.match(l)
        if not m:
            continue
        n = nombre(m.group("n").strip())
        k = " ".join(norm(n))
        p = {"n": n, "pos": m.group("pos"), "tp": m.group("tp"), "rounds": cifras(m.group("nums"))}
        if k not in vistos or (p["pos"] and not vistos[k]["pos"]):
            vistos[k] = p
    ev["players"] = list(vistos.values())
    # eliminatorias: cabecera «PAÍS   PAÍS» seguida de filas de partidos
    ronda, fecha, flight, i = None, None, None, 0
    while i < len(lineas):
        l = lineas[i]
        mf = re.search(r"Flight\s+([A-D])\b", l)
        if mf: flight = mf.group(1)
        md = DIA.match(l)
        if md:
            fecha = f"{anio}-{MES.get(md.group(2), 1):02d}-{int(md.group(3)):02d}"
            j = i - 1
            while j >= 0 and not lineas[j].strip(): j -= 1
            prev = lineas[j].strip()
            if prev and not CAB.match(lineas[j]) and len(prev) < 40: ronda = prev
        mc = CAB.match(l)
        if mc and ("spain" in (mc.group(1) + mc.group(2)).lower()):
            izq_es = mc.group(1).strip().lower() == "spain"
            rival = pais(mc.group(2) if izq_es else mc.group(1))
            # bloque hasta la línea de totales («6.5   0.5»); los nombres largos pueden partirse en la línea de antes y la de después
            bloque, j = [], i + 1
            while j < len(lineas) and j - i < 40:
                fl = lineas[j]
                if re.match(r"^\s*[\d.½]+\s+[\d.½]+\s*$", fl) and any(FILA.match(x) for x in bloque):
                    break
                if CAB.match(fl) or DIA.match(fl):
                    break
                bloque.append(fl); j += 1
            filas = [k for k, x in enumerate(bloque) if FILA.match(x)]
            if not filas:
                i += 1; continue
            partes = []
            for k in filas:
                mm = FILA.match(bloque[k])
                partes.append({"L": [(mm.group("L") or "").strip()], "R": [(mm.group("R") or "").strip()], "m": mm})
            corte = sum(p["m"].start("lp") for p in partes) / len(partes) + 12
            for k, x in enumerate(bloque):
                if k in filas or not x.strip():
                    continue
                for seg in re.finditer(r"\S(?:.*?\S)?(?=\s{3,}|\s*$)", x):
                    sd = "R" if seg.start() > corte else "L"
                    sig = next((n for n, f in enumerate(filas) if f > k), None)
                    ant = max((n for n, f in enumerate(filas) if f < k), default=None)
                    if sig is not None and not partes[sig]["m"].group(sd):
                        partes[sig][sd].insert(len(partes[sig][sd]) - 1, seg.group(0))
                    elif ant is not None:
                        partes[ant][sd].append(seg.group(0))
            games = []
            for pt in partes:
                mm = pt["m"]
                L, R = " ".join(t for t in pt["L"] if t), " ".join(t for t in pt["R"] if t)
                lp, rp = PTS[mm.group("lp")], PTS[mm.group("rp")]
                res = (mm.group("res") or "").strip()
                es, ot, ep = (L, R, lp) if izq_es else (R, L, rp)
                games.append({"type": "foursomes" if "/" in es else "singles",
                              "esp": [re.sub(r"-\s+", "-", re.sub(r"\s+", " ", x)).strip() for x in es.split("/")], "opp": [re.sub(r"-\s+", "-", re.sub(r"\s+", " ", x)).strip() for x in ot.split("/")],
                              "res": "" if res.lower() == "halved" else res, "pts": ep})
            tot = lineas[j] if j < len(lineas) else ""
            mt = re.match(r"^\s*([\d.½]+)\s+([\d.½]+)\s*$", tot)
            if mt:
                a_, b_ = [float(x.replace("½", ".5")) for x in mt.groups()]
            else:
                a_ = sum(PTS[p["m"].group("lp")] for p in partes); b_ = sum(PTS[p["m"].group("rp")] for p in partes)
            ev["matches"].append({"round": ronda, "date": fecha, "flight": flight, "opp": rival,
                                  "esp": a_ if izq_es else b_, "oppPts": b_ if izq_es else a_, "games": games})
            i = j
        i += 1
    # foursomes e individuales publicados por separado (p. ej. 2024): se juntan en una sola eliminatoria
    junt = []
    for m in ev["matches"]:
        base = re.sub(r"\s*(Foursomes?|Singles)\s*$", "", m["round"] or "", flags=re.I)
        prev = next((x for x in junt if x["opp"] == m["opp"] and x["date"] == m["date"] and x["round"] == base), None)
        if prev:
            prev["games"] += m["games"]; prev["esp"] += m["esp"]; prev["oppPts"] += m["oppPts"]
        else:
            m["round"] = base; junt.append(m)
    ev["matches"] = junt
    return ev

def enlazar(ev, jug):
    """pid de la jugadora del área privada: mismo nombre de pila y primer apellido."""
    def clave(n):
        t = norm(n)
        return t
    def buscar(n):
        t = clave(n)
        if not t: return None
        for p in jug:
            q = clave(p["n"])
            if q and q[0] == t[0] and len(t) > 1 and len(q) > 1 and (t[1] in q[1:] or q[1] in t[1:]):
                return p["id"]
        return None
    roster = {}
    for p in ev["players"]:
        p["pid"] = buscar(p["n"])
        roster[" ".join(norm(p["n"]))] = p
    R = [(norm(p["n"]), p) for p in ev["players"]]
    def mejor(part):
        t = norm(part)
        if not t: return None
        c = [(q, p) for q, p in R if q[0] == t[0]]
        if not c: c = R
        sc = sorted(((len(set(q[1:]) & set(t[1:])) + (2 if q[0] == t[0] else 0), p) for q, p in c), key=lambda x: -x[0])
        return sc[0][1] if sc and sc[0][0] >= 2 else None
    for m in ev["matches"]:
        for tipo in ("foursomes", "singles"):
            gs = [g for g in m["games"] if g["type"] == tipo]
            usados, huecos = set(), []
            todo = set(t for g in gs for n in g["esp"] for t in norm(n))
            for g in gs:
                for idx, n in enumerate(g["esp"]):
                    r = mejor(n)
                    if r and r["n"] not in usados:
                        g["esp"][idx] = r["n"]; usados.add(r["n"])
                    else:
                        huecos.append((g, idx))
            if huecos:
                # nombres cortados: el que falte y aparezca en el texto de esta ronda
                libres = [p for q, p in R if p["n"] not in usados and any(len(x) >= 4 and x in todo for x in q[1:])]
                for (g, idx), p in zip(huecos, libres if len(libres) == len(huecos) else []):
                    g["esp"][idx] = p["n"]
        for g in m["games"]:
            g["pid"] = [next((p.get("pid") for q, p in R if p["n"] == n), None) or buscar(n) for n in g["esp"]]

def main():
    jtxt = open(os.path.join(ROOT, "site", "privado", "jugadoras.js"), encoding="utf-8").read()
    J = json.loads(jtxt[jtxt.index("{"):jtxt.rindex("}") + 1])
    jug = [{"id": p["id"], "n": p["n"]} for k in ("ncaa", "nac") for p in J[k]]
    out = []
    for fid, tipo, anio, sede, url in FUENTES:
        try:
            ev = parsear(texto(fid, url), anio)
        except Exception as e:
            print(f"{fid}: no se pudo leer ({e})", file=sys.stderr); continue
        if not ev["players"]:
            print(f"{fid}: España no jugó o no se encontró", file=sys.stderr); continue
        if ev["pos"] is None and ev["matches"]:
            u = ev["matches"][-1]; gano = u["esp"] > u["oppPts"]
            mp = re.match(r"Position (\d+)\s*-\s*(\d+)", u["round"] or "")
            if mp: ev["pos"] = int(mp.group(1 if gano else 2))
            elif (u["round"] or "").lower() == "final": ev["pos"] = 1 if gano else 2
        enlazar(ev, jug)
        ev.update({"id": fid, "kind": tipo, "name": NOMBRE[tipo], "year": anio, "venue": sede, "src": url})
        fechas = sorted({m["date"] for m in ev["matches"] if m["date"]})
        ev["dateTo"] = fechas[-1] if fechas else f"{anio}-07-15"
        out.append(ev)
        print(f"{fid}: puesto {ev['pos']}, {len(ev['players'])} jugadoras, {len(ev['matches'])} eliminatorias, "
              f"{sum(len(m['games']) for m in ev['matches'])} partidos")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out.sort(key=lambda e: e["dateTo"], reverse=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"source": "European Golf Association (ega-golf.ch), archivo de resultados", "events": out}, f, ensure_ascii=False, separators=(",", ":"))

if __name__ == "__main__":
    main()
