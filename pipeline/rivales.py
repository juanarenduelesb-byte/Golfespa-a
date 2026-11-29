#!/usr/bin/env python3
"""Datos para el análisis de rivales del área privada (Rivales).

Todo sale de fuentes públicas y reales, nada estimado a mano:
  - WAGR (ranking mundial amateur femenino): ranking de esta semana, de hace 13 y 52 semanas, puntos, victorias,
    top 20, mejor ranking, torneos que cuentan y, de cada jugadora analizada, sus torneos de los dos últimos años
    (puesto, fuerza del campo y puntos de cada torneo).
  - EGA (lib/ega.json, ya generado por pipeline/ega.py): cruces de España en los Europeos por equipos.
Con los cruces de la EGA se comprueba el modelo de probabilidad usando el ranking que tenía cada jugadora la semana
del partido (no el de hoy), y se elige la combinación de ranking y forma que mejor acierta.

Salida: lib/rivales.json. Se sirve SOLO con sesión (/api/rivales): contiene datos de jugadoras menores.
Uso: python3 pipeline/rivales.py
"""
import json, math, re, sys, time, urllib.parse, concurrent.futures as cf
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import actualizar as A  # fetch_json, strict_person, WAGR_API

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "lib" / "rivales.json"
CACHE = ROOT / ".cache" / "rivales"
CACHE.mkdir(parents=True, exist_ok=True)
TODAY = date.today()

EUROPA = {"Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "England", "Estonia", "Finland", "France",
          "Germany", "Greece", "Hungary", "Iceland", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta",
          "Netherlands", "Northern Ireland", "Norway", "Poland", "Portugal", "Romania", "Scotland", "Serbia", "Slovakia",
          "Slovenia", "Spain", "Sweden", "Switzerland", "Turkey", "Turkiye", "Ukraine", "Wales", "Israel", "Monaco", "Andorra",
          "Liechtenstein", "San Marino", "Jersey", "Russia"}
ES = json.loads((Path(__file__).resolve().parent / "paises_es.json").read_text(encoding="utf-8"))


def log(*a):
    print(*a, flush=True)


def ranking(week=0, year=0, stats=True):
    """Ranking femenino completo (todas las páginas) de una semana; 0/0 = esta semana."""
    key = CACHE / f"rk_{year}_{week}.json"
    if week and key.exists():
        return json.loads(key.read_text())
    out, page = [], 1
    while True:
        q = urllib.parse.urlencode({"rankingsType": 1, "pageNumber": page, "week": week, "year": year, "region": 0, "countries": 0,
                                    "playerName": "", "county": "", "pageSize": 3000, "playerIDs": "", "age": "", "asOfDate": "",
                                    "includeFirstStats": "true" if stats else "false", "sortString": "", "isRangeUnder": "false",
                                    "isRangeOver": "false", "isThisAgeOnly": "false"})
        L = A.fetch_json(f"{A.WAGR_API}/rankings/getRankings?{q}")["rankingLandingModels"]
        out += L
        if len(L) < 3000:
            break
        page += 1
    if week:
        key.write_text(json.dumps(out))
    return out


def wk_date(s):
    try:
        w, y = s.split("/")
        return date.fromisocalendar(int(y), int(w), 1)
    except Exception:
        return None


def events_of(pid):
    try:
        r = A.fetch_json(f"{A.WAGR_API}/playerprofile/getPlayerEvents?profileId={pid}&tab=All&pageSize=120&pageNumber=1")
        return pid, r.get("playerProfileEvents", [])
    except Exception:
        return pid, None


def posn(p):
    m = re.match(r"^T?(\d+)$", str(p or "").strip())
    return int(m.group(1)) if m else None


def form_at(evs, when, short=183, long=730):
    """Forma: puntos WAGR por torneo en los 6 meses antes de 'when' frente a su propia media de 2 años.
    1,0 = como siempre; 1,2 = un 20 % mejor de lo habitual. Sin datos suficientes, None (cuenta solo el ranking)."""
    w = when.isoformat()
    s6 = [e["pt"] for e in evs if e["pt"] is not None and (when - timedelta(days=short)).isoformat() <= e["d"] < w]
    s24 = [e["pt"] for e in evs if e["pt"] is not None and (when - timedelta(days=long)).isoformat() <= e["d"] < w]
    if len(s6) < 2 or len(s24) < 4 or sum(s24) <= 0:
        return None, len(s6)
    fi = (sum(s6) / len(s6)) / (sum(s24) / len(s24))
    return max(0.6, min(1.5, fi)), len(s6)


def main():
    t0 = time.time()
    now = ranking()
    log(f"WAGR hoy: {len(now)} jugadoras")
    iso = TODAY.isocalendar()
    w13 = (TODAY - timedelta(weeks=13)).isocalendar()
    w52 = (TODAY - timedelta(weeks=52)).isocalendar()
    r13 = {x["playerId"]: x["rankThisWeek"] for x in ranking(w13[1], w13[0], stats=False)}
    r52 = {x["playerId"]: x["rankThisWeek"] for x in ranking(w52[1], w52[0], stats=False)}

    by = {}
    for x in now:
        by.setdefault(x["nationality"], []).append(x)
    for c in by:
        by[c].sort(key=lambda x: x["rankThisWeek"])
    pick = []
    for c, l in by.items():
        pick += l if c == "Spain" else l[:15] if c in EUROPA else l[:8]

    # --- cruces de la EGA: jugadoras rivales que hay que buscar también (para comprobar el modelo)
    ega = json.loads((ROOT / "lib" / "ega.json").read_text(encoding="utf-8"))
    inv = {v: k for k, v in ES.items()}
    games = []
    for e in ega["events"]:
        for m in e.get("matches", []):
            if not m.get("date"):
                continue
            for g in m.get("games", []):
                if g.get("pts") is None:
                    continue
                games.append({"d": m["date"], "t": g["type"], "es": g["esp"], "op": g["opp"], "c": inv.get(m["opp"], m["opp"]), "y": g["pts"]})
    weeks = sorted({date.fromisoformat(g["d"]).isocalendar()[:2] for g in games})
    hist = {}
    for (y, w) in weeks:
        try:
            hist[(y, w)] = ranking(w, y, stats=False)
        except Exception as ex:
            log("ranking", y, w, ex)
    def find(name, country, L):
        c = [x for x in L if (x["nationality"] == country) and A.strict_person(name, x["playerFullName"])]
        return c[0] if len(c) == 1 else None
    ids = {x["playerId"] for x in pick}
    for g in games:
        L = hist.get(date.fromisoformat(g["d"]).isocalendar()[:2], [])
        g["es_ids"] = [(find(n, "Spain", L) or {}).get("playerId") for n in g["es"]]
        g["op_ids"] = [(find(n, g["c"], L) or {}).get("playerId") for n in g["op"]]
        g["es_pts"] = [(find(n, "Spain", L) or {}).get("pointsAverage") for n in g["es"]]
        g["op_pts"] = [(find(n, g["c"], L) or {}).get("pointsAverage") for n in g["op"]]
        ids |= {i for i in g["es_ids"] + g["op_ids"] if i}

    # --- torneos de cada jugadora (en paralelo)
    with cf.ThreadPoolExecutor(16) as ex:
        EV = dict(ex.map(events_of, sorted(ids)))
    log(f"Torneos leídos de {len(EV)} jugadoras ({sum(1 for v in EV.values() if v is None)} fallidas) · {time.time()-t0:.0f}s")
    evdict, pev = {}, {}
    for pid, L in EV.items():
        out = []
        for e in L or []:
            dd = wk_date(e.get("weekYear", ""))
            if not dd or dd < TODAY - timedelta(days=760):
                continue
            k = str(e["eventId"])
            evdict.setdefault(k, [e.get("eventName", "").strip(), dd.isoformat(), e.get("country") or "", e.get("type") or "",
                                  e.get("format") or "", round(float(e.get("power") or 0), 1)])
            pt = e.get("points")
            out.append({"e": k, "d": dd.isoformat(), "p": str(e.get("finishPosition") or "").strip(),
                        "pt": round(float(pt), 3) if pt not in (None, "") else None})
        out.sort(key=lambda x: x["d"], reverse=True)
        pev[pid] = out

    # --- comprobación del modelo con los cruces reales (ranking y forma de la semana del partido)
    samples = []
    for g in games:
        if None in g["es_pts"] or None in g["op_pts"] or not g["es_pts"] or not g["op_pts"]:
            continue
        when = date.fromisoformat(g["d"])
        fe = [form_at(pev.get(i, []), when) for i in g["es_ids"]]
        fo = [form_at(pev.get(i, []), when) for i in g["op_ids"]]
        mean = lambda v: sum(v) / len(v)
        s = {"t": g["t"], "y": g["y"], "d": g["d"], "pe": mean(g["es_pts"]), "po": mean(g["op_pts"]),
             "fe": mean([f[0] for f in fe]) if all(f[0] is not None for f in fe) else None,
             "fo": mean([f[0] for f in fo]) if all(f[0] is not None for f in fo) else None}
        samples.append(s)

    def fit(rows, feat):
        best = None
        for sc in [x * 25 for x in range(2, 81)]:
            ll = 0
            for r in rows:
                p = 1 / (1 + 10 ** (-feat(r) / sc))
                p = min(max(p, 1e-3), 1 - 1e-3)
                ll += r["y"] * math.log(p) + (1 - r["y"]) * math.log(1 - p)
            if not best or ll > best[1]:
                best = (sc, ll)
        return best

    def score(rows, feat, sc):
        ll, ok, n = 0, 0, 0
        for r in rows:
            p = min(max(1 / (1 + 10 ** (-feat(r) / sc)), 1e-3), 1 - 1e-3)
            ll += -(r["y"] * math.log(p) + (1 - r["y"]) * math.log(1 - p))
            if r["y"] != 0.5 and feat(r) != 0:
                n += 1
                ok += (p > 0.5) == (r["y"] == 1)
        return {"logloss": round(ll / max(1, len(rows)), 4), "acierto": round(ok / max(1, n), 3), "n": len(rows), "decididos": n}

    with_form = [r for r in samples if r["fe"] is not None and r["fo"] is not None]
    models = {}
    for name, wf in [("ranking", 0.0), ("mezcla_25", 0.25), ("mezcla_50", 0.5), ("forma", 1.0)]:
        feat = (lambda wf: lambda r: r["pe"] * (1 + wf * ((r["fe"] or 1) - 1)) - r["po"] * (1 + wf * ((r["fo"] or 1) - 1)))(wf)
        rows = samples if wf == 0 else with_form
        sc, _ = fit(rows, feat)
        models[name] = {"peso_forma": wf, "escala": sc, "todas": score(rows, feat, sc)}
        sc2, _ = fit(with_form, feat)
        models[name]["con_forma"] = score(with_form, feat, sc2)
        models[name]["escala_cf"] = sc2
    bestm = min(models, key=lambda m: models[m]["con_forma"]["logloss"])
    halves = sum(1 for r in samples if r["y"] == 0.5) / max(1, len(samples))
    log("Modelos:", json.dumps(models, ensure_ascii=False))
    log("Mejor:", bestm)

    # --- salida compacta
    used = set()
    def P(x):
        pid = x["playerId"]
        evs = pev.get(pid, [])
        f6, n6 = form_at(evs, TODAY)
        last12 = [e for e in evs if e["d"] >= (TODAY - timedelta(days=365)).isoformat()]
        poss = [posn(e["p"]) for e in last12 if posn(e["p"])]
        for e in evs:
            used.add(e["e"])
        return {"id": pid, "n": x["playerFullName"], "c": x["nationality"], "rk": x["rankThisWeek"], "pts": round(x["pointsAverage"], 1),
                "r13": r13.get(pid), "r52": r52.get(pid), "prof": x["playerProfileLink"],
                "f": round(f6, 3) if f6 is not None else None, "fn": n6,
                "s12": len(last12), "w12": sum(1 for p in poss if p == 1), "t10": sum(1 for p in poss if p <= 10),
                "ev": [[e["e"], e["p"], e["pt"]] for e in evs]}
    players = [P(x) for x in pick]
    # indicio de categoría (el WAGR no publica la edad): torneos junior y universitarios del último año
    y1 = (TODAY - timedelta(days=365)).isoformat()
    for pl in players:
        tps = [evdict[e[0]][3] for e in pl["ev"] if evdict[e[0]][1] >= y1]
        pl["jr"], pl["col"] = tps.count("Junior"), tps.count("Collegiate")
    # nuestras jugadoras: enlace con la ficha de la web (NCAA o Nacional) y año de nacimiento si lo tenemos
    jtxt = (ROOT / "site" / "privado" / "jugadoras.js").read_text(encoding="utf-8")
    J = json.loads(jtxt[jtxt.index("{"):jtxt.rindex("}") + 1])
    ours = [dict(q, mode="ncaa") for q in J["ncaa"]] + [dict(q, mode="nac") for q in J["nac"]]
    for pl in players:
        if pl["c"] != "Spain":
            continue
        m = next((q for q in ours if A.strict_person(q["n"], pl["n"])), None)
        if m:
            pl["web"] = {"mode": m["mode"], "id": m["id"], "n": m["n"], "by": m.get("by"), "g": m.get("uni") or m.get("cat")}
    countries = []
    for c, l in by.items():
        top = sorted(l, key=lambda x: -x["pointsAverage"])
        t6 = [x["pointsAverage"] for x in top[:6]]
        countries.append({"c": c, "es": ES.get(c, c), "n": len(l), "eu": c in EUROPA, "t6": round(sum(t6) / len(t6), 1),
                          "t10": len([x for x in l if x["rankThisWeek"] <= 100]), "t500": len([x for x in l if x["rankThisWeek"] <= 500])})
    countries.sort(key=lambda x: -x["t6"])
    out = {"upd": TODAY.isoformat(), "src": "WAGR (wagr.com) y archivo de resultados de la EGA",
           "players": players, "countries": countries, "ev": {k: v for k, v in evdict.items() if k in used},
           "model": {"best": bestm, "models": models, "halves": round(halves, 3),
                     "n_games": len(games), "n_samples": len(samples), "n_form": len(with_form)},
           "games": [{k2: g[k2] for k2 in ("d", "t", "es", "op", "c", "y", "es_pts", "op_pts")} for g in games]}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"lib/rivales.json: {OUT.stat().st_size // 1024} KB · {len(players)} jugadoras · {len(out['ev'])} torneos · {time.time()-t0:.0f}s")


if __name__ == "__main__":
    main()
