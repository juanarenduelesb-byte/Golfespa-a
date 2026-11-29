#!/usr/bin/env python3
"""Datos para el análisis de rivales (prototipo aparte; no se publica en la web).

Todo sale de fuentes públicas y reales, nada estimado a mano:
  - WAGR (ranking mundial amateur femenino): ranking de esta semana, de hace 13 y 52 semanas, una foto por mes de
    los dos últimos años, la semana de cada Europeo desde 2018 y, de cada jugadora analizada, sus torneos de los
    dos últimos años (puesto, fuerza del campo y puntos de cada torneo).
  - EGA: resultados completos de los Europeos por equipos absoluto y sub-18 2018-2026 de TODOS los países
    (pipeline/ega_todos.py): clasificación final, stroke play con las vueltas de cada jugadora y cada eliminatoria.
Con los Europeos se comprueba el modelo usando el ranking que tenía cada jugadora la semana del torneo, y se calibra
también la fase stroke play (golpes del equipo según su nivel), que sirve para simular el campeonato entero.

Salida: lib/rivales.json (fuera del repositorio). Contiene datos de jugadoras menores.
Uso: python3 pipeline/ega_todos.py && python3 pipeline/rivales.py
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
EN = {v: k for k, v in ES.items()}
EN.update({"Chequia": "Czechia", "Turquía": "Turkey"})


def log(*a):
    print(*a, flush=True)


def ranking(week=0, year=0, stats=False):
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


def wk(d):
    i = d.isocalendar()
    return i[1], i[0]


def wk_date(s):
    try:
        w, y = s.split("/")
        return date.fromisocalendar(int(y), int(w), 1)
    except Exception:
        return None


def events_of(pid):
    key = CACHE / f"ev_{pid}.json"
    if key.exists() and key.stat().st_mtime > time.time() - 5 * 86400:
        return pid, json.loads(key.read_text())
    try:
        r = A.fetch_json(f"{A.WAGR_API}/playerprofile/getPlayerEvents?profileId={pid}&tab=All&pageSize=120&pageNumber=1")
        L = r.get("playerProfileEvents", [])
        key.write_text(json.dumps(L))
        return pid, L
    except Exception:
        return pid, None


def posn(p):
    m = re.match(r"^T?(\d+)$", str(p or "").strip())
    return int(m.group(1)) if m else None


def form_at(evs, when, short=183, long=730):
    """Forma: puntos WAGR por torneo en los 6 meses antes de 'when' frente a su propia media de 2 años (1 = lo habitual)."""
    w = when.isoformat()
    s6 = [e["pt"] for e in evs if e["pt"] is not None and (when - timedelta(days=short)).isoformat() <= e["d"] < w]
    s24 = [e["pt"] for e in evs if e["pt"] is not None and (when - timedelta(days=long)).isoformat() <= e["d"] < w]
    if len(s6) < 2 or len(s24) < 4 or sum(s24) <= 0:
        return None, len(s6)
    return max(0.6, min(1.5, (sum(s6) / len(s6)) / (sum(s24) / len(s24)))), len(s6)


def logistic_fit(rows, feat):
    best = None
    for sc in [x * 25 for x in range(2, 81)]:
        ll = 0
        for r in rows:
            p = min(max(1 / (1 + 10 ** (-feat(r) / sc)), 1e-3), 1 - 1e-3)
            ll += r["y"] * math.log(p) + (1 - r["y"]) * math.log(1 - p)
        if not best or ll > best[1]:
            best = (sc, ll)
    sc = best[0]
    ll, ok, n = 0, 0, 0
    for r in rows:
        p = min(max(1 / (1 + 10 ** (-feat(r) / sc)), 1e-3), 1 - 1e-3)
        ll += -(r["y"] * math.log(p) + (1 - r["y"]) * math.log(1 - p))
        if r["y"] != 0.5 and feat(r) != 0:
            n += 1
            ok += (p > 0.5) == (r["y"] == 1)
    return {"escala": sc, "logloss": round(ll / max(1, len(rows)), 4), "acierto": round(ok / max(1, n), 3), "n": len(rows), "decididos": n}


def main():
    t0 = time.time()
    now = ranking(stats=False)
    log(f"WAGR hoy: {len(now)} jugadoras")
    r13 = {x["playerId"]: x["rankThisWeek"] for x in ranking(*wk(TODAY - timedelta(weeks=13)))}
    r52 = {x["playerId"]: x["rankThisWeek"] for x in ranking(*wk(TODAY - timedelta(weeks=52)))}
    by = {}
    for x in now:
        by.setdefault(x["nationality"], []).append(x)
    for c in by:
        by[c].sort(key=lambda x: x["rankThisWeek"])
    pick = []
    for c, l in by.items():
        pick += l if c == "Spain" else l[:15] if c in EUROPA else l[:8]
    pick_ids = {x["playerId"] for x in pick}

    # --- una foto del ranking por mes, dos años
    months = []
    for i in range(24, -1, -1):
        d = TODAY - timedelta(days=round(30.44 * i))
        months.append((d.strftime("%Y-%m"), wk(d)))
    snaps = {}
    for lab, (w, y) in months:
        snaps[lab] = now if lab == months[-1][0] else ranking(w, y)
    log(f"Fotos mensuales: {len(snaps)} · {time.time()-t0:.0f}s")

    # --- Europeos de todos los países, con cada jugadora buscada en el ranking de esa semana
    T = json.loads((ROOT / ".cache" / "ega" / "todos.json").read_text(encoding="utf-8"))
    def nats(c):
        e = EN.get(c, c)
        return {"Ireland", "Northern Ireland"} if e == "Ireland" else {e}
    ids = set(pick_ids)
    samples = []
    for ed in T:
        L = ranking(*wk(date.fromisoformat(ed["date"]) - timedelta(days=3)))
        byn = {}
        for x in L:
            byn.setdefault(x["nationality"], []).append(x)
        def find(name, c):
            cand = [x for n in nats(c) for x in byn.get(n, []) if A.strict_person(name, x["playerFullName"])]
            if len(cand) > 1:
                cand = [x for x in cand if A.strict_person(name, x["playerFullName"], full=True)]
            return cand[0] if len(cand) == 1 else None
        roster = {}
        for p in ed["players"]:
            w = find(p["n"], p["c"])
            p["id"], p["pts"] = (w["playerId"], w["pointsAverage"]) if w else (None, None)
            roster.setdefault(p["c"], []).append(p)
            if w:
                ids.add(w["playerId"])
        def who(name, c):
            # primero entre las del equipo en ese Europeo (nombres cortados en los PDF); si no, en el ranking
            for p in roster.get(c, []):
                if A.strict_person(p["n"], name) or A.strict_person(name, p["n"]):
                    return p["id"], p["pts"], p["n"]
            w = find(name, c)
            return (w["playerId"], w["pointsAverage"], name) if w else (None, None, name)
        for t in ed["ties"]:
            for g in t["g"]:
                ga = [who(n, t["A"]) for n in g["a"] if n]
                gb = [who(n, t["B"]) for n in g["b"] if n]
                g["ia"], g["ib"] = [x[0] for x in ga], [x[0] for x in gb]
                if ga and gb and all(x[1] for x in ga + gb) and g["pa"] + g["pb"] == 1:
                    samples.append({"d": t["d"] or ed["date"], "y": g["pa"], "t": g["t"], "ia": g["ia"], "ib": g["ib"],
                                    "pa": sum(x[1] for x in ga) / len(ga), "pb": sum(x[1] for x in gb) / len(gb), "ed": ed["id"]})
    log(f"Europeos: {sum(len(t['g']) for ed in T for t in ed['ties'])} partidos, {len(samples)} con las dos jugadoras en el ranking de esa semana")

    # --- torneos de cada jugadora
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

    # --- comprobación del modelo (partidos)
    for s in samples:
        when = date.fromisoformat(s["d"])
        fa = [form_at(pev.get(i, []), when)[0] for i in s["ia"]]
        fb = [form_at(pev.get(i, []), when)[0] for i in s["ib"]]
        s["fa"] = sum(fa) / len(fa) if all(f is not None for f in fa) else None
        s["fb"] = sum(fb) / len(fb) if all(f is not None for f in fb) else None
    with_form = [s for s in samples if s["fa"] is not None and s["fb"] is not None]
    models = {}
    for name, wf in [("ranking", 0.0), ("mezcla_25", 0.25), ("mezcla_50", 0.5), ("forma", 1.0)]:
        feat = (lambda wf: lambda r: r["pa"] * (1 + wf * ((r.get("fa") or 1) - 1)) - r["pb"] * (1 + wf * ((r.get("fb") or 1) - 1)))(wf)
        models[name] = {"peso_forma": wf, "todas": logistic_fit(samples, feat) if wf == 0 else None, "con_forma": logistic_fit(with_form, feat)}
    models["ranking"]["individuales"] = logistic_fit([s for s in samples if s["t"] == "s"], lambda r: r["pa"] - r["pb"])
    models["ranking"]["foursomes"] = logistic_fit([s for s in samples if s["t"] == "f"], lambda r: r["pa"] - r["pb"])
    for m in models.values():
        m["escala"] = (m["todas"] or m["con_forma"])["escala"]
        m["escala_cf"] = m["con_forma"]["escala"]
    bestm = min(models, key=lambda m: models[m]["con_forma"]["logloss"])
    halves = sum(1 for r in samples if r["y"] == 0.5) / max(1, len(samples))
    # acierto por tramos de probabilidad (calibración), con el modelo de ranking
    sc = models["ranking"]["escala"]
    bins = []
    for lo in (0.5, 0.6, 0.7, 0.8, 0.9):
        rows = []
        for s in samples:
            p = 1 / (1 + 10 ** (-(s["pa"] - s["pb"]) / sc))
            fav, y = (p, s["y"]) if p >= 0.5 else (1 - p, 1 - s["y"])
            if lo <= fav < lo + 0.1:
                rows.append((fav, y))
        if rows:
            bins.append({"de": lo, "n": len(rows), "previsto": round(sum(r[0] for r in rows) / len(rows), 3), "real": round(sum(r[1] for r in rows) / len(rows), 3)})
    log("Modelos:", json.dumps({k: (v["todas"] or v["con_forma"]) for k, v in models.items()}))

    # --- fase stroke play: golpes del equipo frente a la media de su edición según su nivel
    qrows = []
    for ed in T:
        ros = {}
        for p in ed["players"]:
            ros.setdefault(p["c"], []).append(p)
        teams = []
        for tm in ed["teams"]:
            ps = [p["pts"] for p in ros.get(tm["c"], []) if p["pts"]]
            tot = sum(tm["rounds"][:2]) if len(tm["rounds"]) >= 2 else None
            if len(ps) >= 5 and tot:
                teams.append({"c": tm["c"], "lvl": sum(sorted(ps, reverse=True)[:6]) / min(6, len(ps)), "tot": tot, "pos": tm["pos"]})
        if len(teams) >= 6:
            ml, mt = sum(t["lvl"] for t in teams) / len(teams), sum(t["tot"] for t in teams) / len(teams)
            for t in teams:
                qrows.append({"x": t["lvl"] - ml, "y": t["tot"] - mt, "ed": ed["id"]})
    mx, my = sum(r["x"] for r in qrows) / len(qrows), sum(r["y"] for r in qrows) / len(qrows)
    qb = sum((r["x"] - mx) * (r["y"] - my) for r in qrows) / sum((r["x"] - mx) ** 2 for r in qrows)
    qsd = (sum((r["y"] - my - qb * (r["x"] - mx)) ** 2 for r in qrows) / (len(qrows) - 2)) ** 0.5
    qr = sum((r["x"] - mx) * (r["y"] - my) for r in qrows) / (sum((r["x"] - mx) ** 2 for r in qrows) * sum((r["y"] - my) ** 2 for r in qrows)) ** 0.5
    log(f"Stroke play: {len(qrows)} equipos · {qb*100:.1f} golpes por cada 100 puntos de nivel · error típico {qsd:.1f} golpes · r={qr:.2f}")

    # --- salida
    y1 = (TODAY - timedelta(days=365)).isoformat()
    jtxt = (ROOT / "site" / "privado" / "jugadoras.js").read_text(encoding="utf-8")
    J = json.loads(jtxt[jtxt.index("{"):jtxt.rindex("}") + 1])
    ours = [dict(q, mode="ncaa") for q in J["ncaa"]] + [dict(q, mode="nac") for q in J["nac"]]
    rank_series = {}
    for lab, _ in months:
        for x in snaps[lab]:
            if x["playerId"] in pick_ids:
                rank_series.setdefault(x["playerId"], {})[lab] = x["rankThisWeek"]
    # récord en Europeos de cada jugadora identificada
    rec, apps = {}, {}
    for ed in T:
        for p in ed["players"]:
            if p["id"]:
                apps.setdefault(p["id"], []).append([ed["id"], p["r"]])
        for t in ed["ties"]:
            for g in t["g"]:
                for side, pts in (("ia", g["pa"]), ("ib", g["pb"])):
                    for i in g[side]:
                        if i:
                            r = rec.setdefault(i, {"s": [0, 0, 0], "f": [0, 0, 0]})[g["t"]]
                            r[0 if pts == 1 else 1 if pts == 0.5 else 2] += 1
    used = set()
    players = []
    for x in pick:
        pid = x["playerId"]
        evs = pev.get(pid, [])
        f6, n6 = form_at(evs, TODAY)
        last12 = [e for e in evs if e["d"] >= y1]
        poss = [posn(e["p"]) for e in last12 if posn(e["p"])]
        tps = [evdict[e["e"]][3] for e in last12]
        mp = [e for e in last12 if evdict[e["e"]][4] in ("M/P", "Both")]
        pts12 = [e["pt"] for e in last12 if e["pt"] is not None]
        mean12 = sum(pts12) / len(pts12) if pts12 else None
        sd12 = (sum((v - mean12) ** 2 for v in pts12) / (len(pts12) - 1)) ** 0.5 if len(pts12) > 2 else None
        for e in evs:
            used.add(e["e"])
        p = {"id": pid, "n": x["playerFullName"], "c": x["nationality"], "rk": x["rankThisWeek"], "pts": round(x["pointsAverage"], 1),
             "r13": r13.get(pid), "r52": r52.get(pid), "prof": x["playerProfileLink"],
             "f": round(f6, 3) if f6 is not None else None, "fn": n6, "s12": len(last12), "w12": sum(1 for q in poss if q == 1),
             "t10": sum(1 for q in poss if q <= 10), "t3": sum(1 for q in poss if q <= 3), "mp": len(mp),
             "cv": round(sd12 / mean12, 2) if sd12 and mean12 else None, "jr": tps.count("Junior"), "col": tps.count("Collegiate"),
             "pro": tps.count("Pro"), "rs": [rank_series.get(pid, {}).get(lab) for lab, _ in months],
             "eg": apps.get(pid, []), "rec": rec.get(pid), "ev": [[e["e"], e["p"], e["pt"]] for e in evs]}
        if p["c"] == "Spain":
            m = next((q for q in ours if A.strict_person(q["n"], p["n"])), None)
            if m:
                p["web"] = {"mode": m["mode"], "id": m["id"], "n": m["n"], "by": m.get("by"), "g": m.get("uni") or m.get("cat")}
                rr = [v for e in J["res"].get(f"{m['mode']}:{m['id']}", []) if e["a"] >= y1 for v in e["r"]]
                if rr:
                    p["vp"] = [round(sum(rr) / len(rr), 2), len(rr)]  # media vs par en nuestra web (últimos 12 meses)
        players.append(p)
    countries = []
    for c, l in by.items():
        top = sorted(l, key=lambda x: -x["pointsAverage"])
        t6 = [x["pointsAverage"] for x in top[:6]]
        tr = []
        for lab, _ in months:
            v = sorted((x["pointsAverage"] for x in snaps[lab] if x["nationality"] == c), reverse=True)[:6]
            tr.append(round(sum(v) / len(v), 1) if len(v) >= 4 else None)
        countries.append({"c": c, "es": ES.get(c, c), "n": len(l), "eu": c in EUROPA, "t6": round(sum(t6) / len(t6), 1),
                          "t10": len([x for x in l if x["rankThisWeek"] <= 100]), "t500": len([x for x in l if x["rankThisWeek"] <= 500]), "tr": tr})
    countries.sort(key=lambda x: -x["t6"])
    eds = [{"id": ed["id"], "k": ed["kind"], "y": ed["year"], "v": ed["venue"], "d": ed["date"], "src": ed["src"],
            "fin": [[f["pos"], f["c"]] for f in ed["final"]],
            "q": [[t["c"], t["pos"], t["tp"], t["rounds"][:2]] for t in ed["teams"]],
            "pl": [[p["n"], p["c"], p["r"], p["id"]] for p in ed["players"]],
            "ties": [[t["rd"], t["fl"], t["d"], t["A"], t["B"], t["sa"], t["sb"], [[g["t"], g["a"], g["b"], g["pa"], g["r"], g.get("ia"), g.get("ib")] for g in t["g"]]] for t in ed["ties"]]}
           for ed in T]
    out = {"upd": TODAY.isoformat(), "src": "WAGR (wagr.com) y resultados oficiales de la EGA (ega-golf.ch)", "months": [m[0] for m in months],
           "players": players, "countries": countries, "ev": {k: v for k, v in evdict.items() if k in used}, "eds": eds, "es": ES,
           "model": {"best": bestm, "models": models, "halves": round(halves, 3), "n_samples": len(samples), "n_form": len(with_form),
                     "n_games": sum(len(t["g"]) for ed in T for t in ed["ties"]), "calib": bins,
                     "q": {"b": round(qb, 5), "sd": round(qsd, 2), "n": len(qrows), "r": round(qr, 3)}}}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    log(f"lib/rivales.json: {OUT.stat().st_size // 1024} KB · {len(players)} jugadoras · {len(out['ev'])} torneos · {time.time()-t0:.0f}s")


if __name__ == "__main__":
    main()
