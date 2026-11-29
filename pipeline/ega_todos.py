#!/usr/bin/env python3
"""Europeos por equipos de la EGA (Girls y Ladies, 2018-2026) para TODOS los países, no solo España.

De los mismos PDF que pipeline/ega.py (en .cache/ega) saca:
  - clasificación final de cada edición
  - fase stroke play: puesto, golpes del equipo y vueltas de cada jugadora de cada país
  - todas las eliminatorias entre países (cualquier flight), partido a partido
Salida: .cache/ega/todos.json (lo usa pipeline/rivales.py). No se publica tal cual.
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ega as G

PAIS_RE = G.PAIS_RE
CAB = re.compile(r"^\s*(" + PAIS_RE + r")\s{3,}(" + PAIS_RE + r")\s*$", re.I)
EQ = re.compile(r"^\s*(?P<pos>T?\d+)\s+(?P<c>" + PAIS_RE + r")\s+(?P<tp>Par|[+-]\d+)\s+(?P<nums>(?:\d{3}\s*)+)$", re.I)
JUG = re.compile(r"^\s*(?P<pos>T?\d+|RTD|WD|DQ|NR|DNS)?\s+(?P<n>[^\d,]+,\s*[^\d]+?)\s{2,}(?P<c>" + PAIS_RE + r")(?:\s*\(a\))?\s+(?:[+-]?\d+\.\d\s+)?(?P<tp>Par|[+-]\d+)?\s*(?P<nums>(?:\d{2,3}\s*)+)$", re.I)
FILA = G.FILA


def final_ranking(L):
    out = []
    for i, l in enumerate(L):
        if "FINAL RANKING" in l.upper():
            for l2 in L[i + 1:i + 80]:
                m = re.match(r"^\s*(\d+)\s+(" + PAIS_RE + r")\s*$", l2, re.I)
                if m:
                    out.append({"pos": int(m.group(1)), "c": G.pais(m.group(2))})
                elif out and "European Golf Association" in l2:
                    break
            break
    return out


def qualifying(L):
    teams, players, cur = {}, [], None
    for l in L:
        m = EQ.match(l)
        if m:
            c = G.pais(m.group("c"))
            r = G.cifras(m.group("nums"))
            if c not in teams:
                teams[c] = {"c": c, "pos": m.group("pos"), "tp": m.group("tp"), "rounds": r}
            cur = c
            continue
        m = JUG.match(l)
        if m:
            c = G.pais(m.group("c"))
            n = G.nombre(m.group("n").strip())
            r = [x for x in G.cifras(m.group("nums")) if 55 <= x <= 110]
            if r:
                players.append({"n": n, "c": c, "r": r, "pos": m.group("pos")})
    # una jugadora puede salir dos veces (lista por equipos y lista individual): se queda una
    seen, uniq = set(), []
    for p in players:
        k = (" ".join(G.norm(p["n"])), p["c"])
        if k in seen:
            continue
        seen.add(k)
        uniq.append(p)
    return list(teams.values()), uniq


def matches(L, anio):
    out, ronda, fecha, flight, i = [], None, None, None, 0
    while i < len(L):
        l = L[i]
        mf = re.search(r"Flight\s+([A-D])\b", l)
        if mf:
            flight = mf.group(1)
        md = G.DIA.match(l)
        if md:
            fecha = f"{anio}-{G.MES.get(md.group(2), 1):02d}-{int(md.group(3)):02d}"
            j = i - 1
            while j >= 0 and not L[j].strip():
                j -= 1
            prev = L[j].strip()
            if prev and not CAB.match(L[j]) and len(prev) < 40:
                ronda = prev
        mc = CAB.match(l)
        if mc:
            A, B = G.pais(mc.group(1)), G.pais(mc.group(2))
            bloque, j = [], i + 1
            while j < len(L) and j - i < 40:
                fl = L[j]
                if re.match(r"^\s*[\d.½]+\s+[\d.½]+\s*$", fl) and any(FILA.match(x) for x in bloque):
                    break
                if CAB.match(fl) or G.DIA.match(fl):
                    break
                bloque.append(fl)
                j += 1
            filas = [k for k, x in enumerate(bloque) if FILA.match(x)]
            if not filas:
                i += 1
                continue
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
            clean = lambda s: [re.sub(r"-\s+", "-", re.sub(r"\s+", " ", x)).strip() for x in s.split("/")]
            for pt in partes:
                mm = pt["m"]
                Ls, Rs = " ".join(t for t in pt["L"] if t), " ".join(t for t in pt["R"] if t)
                res = (mm.group("res") or "").strip()
                games.append({"t": "f" if "/" in Ls or "/" in Rs else "s", "a": clean(Ls), "b": clean(Rs),
                              "pa": G.PTS[mm.group("lp")], "pb": G.PTS[mm.group("rp")], "r": "" if res.lower() == "halved" else res})
            tot = L[j] if j < len(L) else ""
            mt = re.match(r"^\s*([\d.½]+)\s+([\d.½]+)\s*$", tot)
            if mt:
                sa, sb = [float(x.replace("½", ".5")) for x in mt.groups()]
            else:
                sa, sb = sum(g["pa"] for g in games), sum(g["pb"] for g in games)
            out.append({"rd": ronda, "d": fecha, "fl": flight, "A": A, "B": B, "sa": sa, "sb": sb, "g": games})
            i = j
        i += 1
    # foursomes e individuales publicados por separado (2024): se juntan
    junt = []
    for m in out:
        base = re.sub(r"\s*(Foursomes?|Singles)\s*$", "", m["rd"] or "", flags=re.I)
        prev = next((x for x in junt if {x["A"], x["B"]} == {m["A"], m["B"]} and x["d"] == m["d"] and x["rd"] == base), None)
        if prev:
            if prev["A"] == m["A"]:
                prev["g"] += m["g"]; prev["sa"] += m["sa"]; prev["sb"] += m["sb"]
            else:
                prev["g"] += [dict(g, a=g["b"], b=g["a"], pa=g["pb"], pb=g["pa"]) for g in m["g"]]; prev["sa"] += m["sb"]; prev["sb"] += m["sa"]
        else:
            m["rd"] = base
            junt.append(m)
    return junt


def main():
    out = []
    for fid, tipo, anio, sede, url in G.FUENTES:
        p = os.path.join(G.CACHE, fid + ".txt")
        if not os.path.exists(p):
            print(fid, "sin texto", file=sys.stderr)
            continue
        L = open(p, encoding="utf-8", errors="replace").read().splitlines()
        fr = final_ranking(L)
        tq, pq = qualifying(L)
        ms = matches(L, anio)
        fechas = sorted({m["d"] for m in ms if m["d"]})
        out.append({"id": fid, "kind": tipo, "year": anio, "venue": sede, "src": url, "date": fechas[0] if fechas else f"{anio}-07-10",
                    "final": fr, "teams": tq, "players": pq, "ties": ms})
        print(f"{fid}: {len(fr)} países en la final, {len(tq)} equipos en stroke play, {len(pq)} jugadoras, {len(ms)} eliminatorias, "
              f"{sum(len(m['g']) for m in ms)} partidos")
    json.dump(out, open(os.path.join(G.CACHE, "todos.json"), "w"), ensure_ascii=False)


if __name__ == "__main__":
    main()
