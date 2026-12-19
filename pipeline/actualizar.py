#!/usr/bin/env python3
"""Actualización automática de la web de golfistas españolas.

Fuentes (todas públicas):
  - Clippd Scoreboard (NCAA): torneos de cada jugadora, futuros incluidos, y clasificación hoyo a hoyo.
  - Ladies European Tour (servicio de datos OCS): clasificación y horarios de salida. Los torneos del LET y de su
    Escuela se descubren solos: si una de nuestras jugadoras está inscrita, aparece en su calendario.
  - WAGR: puesto de esta semana de todas las españolas.
  - RFEG (livegolfscoring / mitarjeta.golf): clasificaciones de los torneos apuntados en fuentes.json.

Escribe site/auto.js, que la web mezcla con sus datos al cargar. No toca index.html.
Si una fuente falla, conserva lo que había, lo apunta en «errores» y sigue con las demás.

Uso: python3 pipeline/actualizar.py [--temporada] [--prueba]
  --temporada  repasa la NCAA desde agosto (para rellenar huecos; tarda más)
  --prueba     no escribe nada, solo enseña lo que haría
"""
import html, json, os, re, sys, time, unicodedata, urllib.parse, urllib.request
from datetime import datetime, date, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
SITE, PIPE = ROOT / "site", ROOT / "pipeline"
TZ = ZoneInfo("Europe/Madrid")
MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36",
      "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"}
CLIPPD = "https://scoreboard.clippd.com"
NOW = datetime.now(TZ)
TODAY = NOW.date()
ARGS = set(sys.argv[1:])
LOG = []


def log(*a):
    s = " ".join(str(x) for x in a)
    LOG.append(s)
    print(s, flush=True)


# ---------------------------------------------------------------- utilidades

def norm(s):
    s = unicodedata.normalize("NFD", html.unescape(s or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z ]+", " ", s).split()


def same_person(full_name, other):
    """Nombre y al menos un apellido iguales. Acepta «Apellido, Nombre» y «Nombre Apellido (ESP)»."""
    other = re.sub(r"\(.*?\)", "", other or "")
    if "," in other:
        sur, first = other.split(",", 1)
        other = first + " " + sur
    a, b = norm(full_name), norm(other)
    if len(a) < 2 or len(b) < 2 or a[0] != b[0]:
        return False
    # El primer apellido de una tiene que estar en el nombre de la otra (evita confundir «Daniela Campillo
    # Martínez» con «Daniela Carrión Martínez» por compartir el segundo apellido).
    return a[1] in b[1:] or b[1] in a[1:]


def fetch(url, tries=3):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=45) as r:
                return r.read().decode("utf-8", "replace")
        except Exception as e:  # reintenta errores de red pasajeros
            last = e
            time.sleep(3 * (i + 1))
    raise last


def fetch_json(url):
    return json.loads(fetch(url))


def d(s):
    return date.fromisoformat(s[:10])


def tp_from(s):
    s = str(s).strip().replace("−", "-")
    if s.upper() in ("E", "PAR", "0"):
        return 0
    return int(s) if re.fullmatch(r"[+-]?\d+", s) else None


def ties(rows, key="rank"):
    """Añade «T» al puesto cuando lo comparten varias."""
    cnt = {}
    for r in rows:
        if r.get(key):
            cnt[r[key]] = cnt.get(r[key], 0) + 1
    for r in rows:
        k = r.get(key)
        r["pos"] = ("T" if k and cnt.get(k, 0) > 1 else "") + str(k) if k else "—"


# ---------------------------------------------------------- datos de la web

def site_data():
    """Lee de index.html las jugadoras, los calendarios de cada universidad y los torneos nacionales."""
    t = (SITE / "index.html").read_text(encoding="utf-8")
    nac0 = t.index("const NAC_P=")
    pls = []
    for m in re.finditer(r'\{\s*"?id"?\s*:\s*"([a-z0-9]+)"\s*,\s*"?n"?\s*:\s*"([^"]+)"\s*,\s*"?(?:u|fed)"?\s*:\s*"([^"]*)"', t):
        mode = "nac" if m.start() > nac0 else "ncaa"
        pls.append({"id": m.group(1), "n": m.group(2), "u": m.group(3) if mode == "ncaa" else None, "mode": mode})
    sched = {}
    s0 = t.index("let S = {")
    s1 = t.index("};", s0)
    for m in re.finditer(r"\n\s*([a-z0-9]+):\[(.*)", t[s0:s1]):
        uni, body = m.group(1), m.group(2)
        sched[uni] = [{"id": e[0], "n": e[1], "a": e[2], "b": e[3] or e[2], "loc": e[4]}
                      for e in re.findall(r'E\("([^"]+)","([^"]*)","(\d{4}-\d\d-\d\d)","(\d{4}-\d\d-\d\d)?"(?:,"([^"]*)")?', body)]
    return pls, sched


# ------------------------------------------------------------- Clippd / NCAA

def clippd_tournaments(frm, to):
    out, seen, off = [], set(), 0
    while True:
        q = urllib.parse.urlencode({"gender": "Women", "division": "NCAA Division I", "startDate[from]": frm,
                                    "startDate[to]": to, "offset": off, "limit": 100,
                                    "sort[0][attribute]": "startDate", "sort[0][order]": "asc",
                                    "sort[1][attribute]": "tournamentId", "sort[1][order]": "asc"})
        res = fetch_json(f"{CLIPPD}/api/tournaments?{q}").get("results", [])
        new = [r for r in res if r["tournamentId"] not in seen]
        for r in new:
            seen.add(r["tournamentId"])
        out += new
        if len(res) < 100 or not new or off > 3000:
            return out
        off += 100


def clippd_board(tid):
    """Clasificación individual de un torneo de Clippd, sacada de los datos que trae la página."""
    u = fetch(f"{CLIPPD}/tournaments/{tid}/scoring/player").replace('\\"', '"')
    parts = u.split('"playerId":"')
    rows, seen = [], set()
    for i in range(1, len(parts)):
        ch = parts[i]
        m = re.match(r'(\d+)","playerName":"([^"]*)","playerType":"(\w+)"', ch)
        if not m or m.group(1) in seen:
            continue
        seen.add(m.group(1))

        def g(rx, default=None):
            mm = re.search(rx, ch)
            return mm.group(1) if mm else default

        def nums(s):
            return [None if x in ("null", "") else int(float(x)) for x in (s or "").split(",")] if s else []

        sch = re.findall(r'"schoolId":"(\d+)","schoolName":"([^"]*)"', parts[i - 1])
        rank = g(r'"currentRank":(\d+)')
        statuses = re.findall(r'"playerStatus":"(\w+)"', ch)
        rows.append({
            "cid": m.group(1), "name": m.group(2), "ind": m.group(3) != "team",
            "school": sch[-1][0] if sch else None,
            "toPar": nums(g(r'"scores":\[([^\]]*)\]')),
            "total": None if g(r'"totalScore":(-?\d+|null)') in (None, "null") else int(g(r'"totalScore":(-?\d+)')),
            "strokes": nums(g(r'"strokes":\[([^\]]*)\],"totalStrokes"')),
            "round": int(g(r'"currentRound":(\d+)', "0")),
            "thru": g(r'"holeThrough":"?([^",}]*)', ""),
            "rank": int(rank) if rank else None,
            "status": [s for s in statuses if s not in ("PLAYED", "PLAYING", "NOT_STARTED")],
        })
    ranked = [r for r in rows if r["rank"]]
    ties(ranked)
    for r in rows:
        r.setdefault("pos", "—")
    return rows, len(ranked)


def fmt_tp(n):
    return "E" if n == 0 else (f"+{n}" if n > 0 else f"−{abs(n)}")


def clippd_teams(tid):
    """Clasificación por equipos: filas de la página de equipos sin jugadora (playerId null)."""
    u = fetch(f"{CLIPPD}/tournaments/{tid}/scoring/team").replace('\\"', '"')
    out = {}
    for m in re.finditer(r'\{"schoolId":"(\d+)","schoolName":"([^"]*)"', u):
        seg = u[m.end():m.end() + 1500]
        if not re.match(r'.{0,600}?"playerId":null', seg, re.S) or m.group(1) in out:
            continue
        seg = seg[seg.index('"playerId":null'):]
        g = lambda rx: (re.search(rx, seg) or [None, None])[1]
        rank = g(r'"currentRank":(\d+)')
        out[m.group(1)] = {"name": m.group(2), "rank": int(rank) if rank else None,
                           "total": int(g(r'"totalScore":(-?\d+)')) if g(r'"totalScore":(-?\d+)') else None,
                           "round": int(g(r'"currentRound":(\d+)') or 0), "done": g(r'"holeThrough":"?([^",]*)') in ("18", "F")}
    rows = [x for x in out.values() if x["rank"]]
    ties(rows)
    for x in out.values():
        x.setdefault("pos", "—")
    return out


STOP_EV = {"invitational", "intercollegiate", "classic", "collegiate", "women", "womens", "championship",
           "presented", "university", "tournament", "golf", "fall", "spring", "2026", "2027"}
STOP_LOC = {"golf", "club", "country", "course", "resort", "links", "florida", "texas", "california"}


def _w(txt, stop):
    return {w for w in norm(txt or "") if len(w) > 3} - stop


def match_event(sched_uni, extra_uni, t, skip=None):
    """Busca en el calendario de la universidad el torneo de Clippd.
    Coincide si es la misma semana con nombre o sede parecidos, o si el nombre es claramente
    el mismo aunque la fecha del calendario manual esté desplazada (hasta 5 semanas)."""
    a = d(t["startDate"])
    words = _w(t["tournamentName"], STOP_EV)
    loc = _w(" ".join(str(t.get(k) or "") for k in ("venue", "city", "loc")), STOP_LOC)
    best = None
    for e in sched_uni + extra_uni:
        if e["id"] == skip:
            continue
        if e["id"] == "c" + str(t["tournamentId"]):
            return e["id"]
        gap = abs((d(e["a"]) - a).days)
        if gap > 35:
            continue
        n_ov = len(words & _w(e["n"], STOP_EV))
        l_ov = len(loc & _w(e.get("loc"), STOP_LOC))
        ok = (gap <= 3 and (n_ov or l_ov or gap == 0)) or n_ov >= 2 or (n_ov and l_ov)
        if ok:
            score = n_ov * 10 + l_ov * 5 - gap
            if not best or score > best[0]:
                best = (score, e["id"])
    return best[1] if best else None


def merge_dups(sched, auto):
    """Une torneos que Clippd creó aparte pero que ya estaban en el calendario manual."""
    ev_auto = auto["ev"].get("ncaa", {})
    for uni, lst in ev_auto.items():
        for e in list(lst):
            if not e["id"].startswith("c"):
                continue
            t = {"tournamentId": e["id"][1:], "tournamentName": e["n"], "startDate": e["a"], "loc": e.get("loc")}
            tgt = match_event(sched.get(uni, []), [x for x in lst if not x["id"].startswith("c")], t, skip=e["id"])
            if not tgt:
                continue
            lst.remove(e)
            for pid, r in auto["res"]["ncaa"].items():
                if e["id"] in r:
                    r.setdefault(tgt, r.pop(e["id"]))
            tm = auto.get("team", {}).get(uni, {})
            if e["id"] in tm:
                tm.setdefault(tgt, tm.pop(e["id"]))
            man = next((x for x in sched.get(uni, []) if x["id"] == tgt), None)
            if man and (man["a"], man["b"]) != (e["a"], e["b"]):
                auto.setdefault("fix", {}).setdefault(uni, {})[tgt] = {"a": e["a"], "b": e["b"]}
            log(f"  = {uni}: «{e['n']}» era el mismo torneo que {tgt}; unido")


def run_clippd(cfg, pls, sched, auto, estado):
    cids = cfg.get("clippd", {})
    ncaa = {p["id"]: p for p in pls if p["mode"] == "ncaa"}
    by_cid = {c: pid for pid, c in cids.items() if pid in ncaa}
    schools = estado.setdefault("escuelas", {})            # pid -> schoolId de Clippd
    if not estado.get("repaso_equipos"):                   # primera vez con resultados de equipo: repasa la temporada
        ARGS.add("--temporada")
        estado["repaso_equipos"] = TODAY.isoformat()
    frm = "2026-08-15" if "--temporada" in ARGS else (TODAY - timedelta(days=12)).isoformat()
    to = (TODAY + timedelta(days=120)).isoformat()
    tours = clippd_tournaments(frm, to)
    log(f"Clippd: {len(tours)} torneos NCAA femeninos entre {frm} y {to}")
    ev_auto = auto["ev"].setdefault("ncaa", {})
    res = auto["res"]["ncaa"]
    n_ev = n_res = 0
    for t in tours:
        tid = t["tournamentId"]
        cp, cs = set(t.get("competingPlayers") or []), set(t.get("competingSchools") or [])
        who = {pid for c, pid in by_cid.items() if c in cp} | {pid for pid, s in schools.items() if s in cs and pid in ncaa}
        if not who:
            continue
        a, b = t["startDate"][:10], (t.get("endDate") or t["startDate"])[:10]
        stroke = (t.get("eventType") or "Stroke Play").lower().startswith("stroke")
        url = f"{CLIPPD}/tournaments/{tid}/scoring/player"
        loc = " · ".join(x for x in [t.get("venue") or "", ", ".join(x for x in [t.get("city"), t.get("state")] if x)] if x)
        started = d(a) <= TODAY
        live = d(a) <= TODAY <= d(b) + timedelta(days=1) and not t.get("isComplete")
        fresh = d(b) >= TODAY - timedelta(days=4)
        rows, field = None, 0
        known = {p: match_event(sched.get(ncaa[p]["u"], []), ev_auto.get(ncaa[p]["u"], []), t) for p in who}
        missing = any(not known[p] or known[p] not in res.get(p, {}) for p in who)
        if started and stroke and (live or fresh or missing or "--temporada" in ARGS):
            try:
                rows, field = clippd_board(tid)
            except Exception as e:
                auto["errores"].append(f"Clippd {tid}: {e}")
        if started and not live:
            # Torneo ya jugado: solo cuenta para quien aparece en la clasificación (o ya estaba en su calendario).
            played = {by_cid[r["cid"]] for r in (rows or []) if r["cid"] in by_cid}
            who = {p for p in who if p in played or known[p]}
        eid_for = {}
        for pid in sorted(who):
            uni = ncaa[pid]["u"]
            ex = ev_auto.setdefault(uni, [])
            eid = known.get(pid) or match_event(sched.get(uni, []), ex, t)
            team_entry = schools.get(pid) in cs
            man = next((x for x in sched.get(uni, []) if x["id"] == eid), None) if eid else None
            if man and (man["a"], man["b"]) != (a, b):
                auto.setdefault("fix", {}).setdefault(uni, {})[eid] = {"a": a, "b": b}
            if not eid:
                eid = "c" + tid
                ex.append({"id": eid, "n": t["tournamentName"], "a": a, "b": b, "loc": loc or "Sede por confirmar",
                           "fmt": "stroke" if stroke else "match", "src": url,
                           **({} if team_entry else {"ind": True, "only": [pid]})})
                n_ev += 1
                log(f"  + torneo nuevo para {uni}: {t['tournamentName']} ({a})")
            elif not team_entry:
                for e in ex:  # entrada individual: que no salga a sus compañeras como «No alineada»
                    if e["id"] == eid and "only" in e and pid not in e["only"]:
                        e["only"].append(pid)
            eid_for[pid] = eid
        if not rows:
            continue
        # Resultado del equipo de cada universidad con española (6.º dato del torneo en la web)
        team_unis = {ncaa[p]["u"]: (schools.get(p), eid_for[p]) for p in eid_for if schools.get(p) in cs}
        if team_unis:
            try:
                teams = clippd_teams(tid)
                n_t = sum(1 for x in teams.values() if x["rank"])
                for uni, (sid, eid) in team_unis.items():
                    tm = teams.get(sid)
                    if not tm or not tm["rank"]:
                        continue
                    txt = f'{tm["pos"]}.º de {n_t}' + (f' ({fmt_tp(tm["total"])})' if tm["total"] is not None else "")
                    if live and not tm["done"]:
                        txt += f' · V{tm["round"]} en juego'
                    auto["team"].setdefault(uni, {})[eid] = txt
            except Exception as e:
                auto["errores"].append(f"Clippd equipos {tid}: {e}")
        for r in rows:  # aprende la universidad de cada jugadora para ver sus torneos futuros
            if r["cid"] in by_cid and r["school"]:
                schools[by_cid[r["cid"]]] = r["school"]
        for pid, eid in eid_for.items():
            r = next((x for x in rows if x["cid"] == cids.get(pid)), None)
            if not r:
                continue
            done = [s for s in r["strokes"] if s and s > 50]
            in_play = live and not (r["thru"] in ("18", "F", "") and r["round"] >= (t.get("plannedRounds") or t.get("numRounds") or 0))
            out = {"pos": r["pos"], "rounds": [str(s) for s in done], "tp": r["total"], "field": field,
                   "holes": 18 * len(done) or None, "src": url}
            if done and r["total"] is not None and not in_play:
                out["tot"] = sum(done)
            if r["ind"]:
                out["ind"] = True
            if "WD" in r["status"] or "DQ" in r["status"]:
                out["pos"] = "RET" if "WD" in r["status"] else "DQ"
            if in_play:
                out["live"] = True
                out["note"] = "Provisional" + (f" · vuelta {r['round']}, hoyo {r['thru']}" if r["thru"] not in ("", "0", "18", "F") else "")
            res.setdefault(pid, {})[eid] = out
            n_res += 1
    log(f"Clippd: {n_ev} torneos nuevos en calendarios, {n_res} resultados leídos")


# ------------------------------------------------------- Ladies European Tour

def run_let(cfg, pls, auto):
    for f in cfg.get("let", []):
        a, b = d(f["a"]), d(f["b"])
        if not (a - timedelta(days=1) <= TODAY <= b + timedelta(days=3)) and "--temporada" not in ARGS:
            continue
        try:
            E = f["_E"] if "_E" in f else let_feed(f["year"], f["tid"])["scores"]["scores_entry"]
        except Exception as e:
            auto["errores"].append(f"LET {f['event']}: {e}")
            continue
        rows = []
        for e in E:
            rounds = [e.get(f"score_R{i}", "") for i in range(1, 7)]  # la Escuela del LET juega 5 vueltas
            done = [x for x in rounds if re.fullmatch(r"\d{2,3}", x or "")]
            pos = (e.get("pos") or "").strip()
            cur = next((i for i in range(6, 0, -1) if any(h for h in (e.get(f"hole_scores_R{i}") or "").split(",") if h.strip())), 0)
            thru = sum(1 for h in (e.get(f"hole_scores_R{cur}") or "").split(",") if h.strip()) if cur else 0
            rows.append({"name": e.get("name", ""), "pos": pos, "rank": int(pos) if pos.isdigit() else None,
                         "tp": tp_from(e.get("vspar", "")), "done": done, "cur": cur, "thru": thru,
                         "tee": e.get("time_R1", ""), "score": e.get("score")})
        ranked = [r for r in rows if r["rank"]]
        ties(ranked)
        field = len(E)
        live = TODAY <= b
        ams = [(r, e) for r, e in zip(rows, E) if e.get("pro_ind") == "Am" and e.get("nationality") == "ESP" and r["done"]]
        best_es = min(ams, key=lambda x: (x[0]["tp"] if x[0]["tp"] is not None else 999, -len(x[0]["done"])))[0] if ams else None
        web = f.get("web", "https://ladieseuropeantour.com/")
        for p in pls:
            if p["mode"] not in f.get("modes", ["nac", "ncaa"]) or ("only" in f and p["id"] not in f["only"]):
                continue
            r = next((x for x, e in zip(rows, E) if let_same(p["n"], e)), None)
            if not r or (not r["done"] and not r["thru"]):
                continue  # aún no ha empezado: la web ya la muestra como «Próximo» o «En vivo»
            out = {"pos": r.get("pos") if r["rank"] else (r["pos"] or "—"), "rounds": r["done"], "tp": r["tp"],
                   "field": field, "holes": 18 * len(r["done"]) or None, "ind": True, "src": web}
            if r["pos"] in ("MC", "CUT"):
                out["pos"] = "Corte"; out["note"] = "No pasó el corte"
            elif r["pos"] in ("WD", "RTD", "DQ"):
                out["pos"] = "RET"
            if r["done"] and not live:
                out["tot"] = sum(int(x) for x in r["done"])
            notes = []
            if live:
                out["live"] = True
                notes.append("Provisional" + (f" · vuelta {r['cur']}, hoyo {r['thru']}" if 0 < r["thru"] < 18 else ""))
            if best_es is r and len(ams) > 1:
                out["bestAm"] = f.get("premio", "Mejor amateur española")
                notes.append(("Va primera" if live else "Ganó") + " entre las amateurs españolas" + (f' ({f["premio"]})' if f.get("premio") else ""))
            elif best_es and len(ams) > 1:
                who_best = re.sub(r" *\(.*?\)", "", best_es["name"])
                notes.append(f"Mejor amateur española: {who_best} ({fmt_tp(best_es['tp'])})")
            if notes:
                out["note"] = " · ".join(notes)
            auto["res"][p["mode"]].setdefault(p["id"], {})[f["event"]] = out
            log(f"LET {f['event']}: {p['n']} {out['pos']} ({out['tp']})")


LET_API = "https://api.euro.ocs-software.com/let/cache/let"
MONTHS_EN = {m: i + 1 for i, m in enumerate(["january", "february", "march", "april", "may", "june", "july",
                                               "august", "september", "october", "november", "december"])}


def let_feed(year, code, tries=3):
    url = f"{LET_API}/{year}/{year}-{code}-scores-latest.json"
    return json.loads(fetch(url, tries)) if tries > 1 else json.loads(
        urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20).read().decode("utf-8", "replace"))


def strict_person(full_name, other, full=False):
    """same_person, pero si las dos tienen dos apellidos tienen que coincidir los dos
    («Marta Muñoz Jiménez» no es «Marta Muñoz Escudero»). full=True: nombre completo."""
    if not same_person(full_name, other):
        return False
    a = norm(full_name)
    b = norm(re.sub(r"\(.*?\)", "", other or ""))
    sa, sb = set(a[1:]), set(b[1:])
    if len(sa) >= 2 and len(sb) >= 2 and not (sa <= sb or sb <= sa):
        return False
    return sa <= sb if full else True


def let_same(full_name, e):
    """¿Es nuestra jugadora? El LET está lleno de profesionales españolas con nombres parecidos:
    una profesional solo cuenta si coincide el nombre completo."""
    if (e.get("nationality") or "") != "ESP":
        return False
    # «name» viene cortado a 30 letras («Cayetana Fernandez Garcia-Pogg»): mejor nombre + apellidos por separado.
    parts = [e.get(k) or "" for k in ("forename", "forename_2", "surname")]
    name = " ".join(p for p in parts if p) if parts[0] and parts[2] else e.get("name", "")
    full = (e.get("pro_ind") or "") == "Pro"
    return strict_person(full_name, name, full=full) or strict_person(full_name, e.get("name", ""), full=full)


def let_dates(s):
    """«16th - 20th December 2025», «26th February - 1st March 2026» -> (a, b) en ISO."""
    m = re.search(r"(\d+)\w*\s*([A-Za-z]+)?\s*-\s*(\d+)\w*\s+([A-Za-z]+)\s+(\d{4})", s or "")
    if not m:
        return None
    d1, m1, d2, m2, y = int(m[1]), m[2], int(m[3]), MONTHS_EN.get(m[4].lower()), int(m[5])
    if not m2:
        return None
    m1 = MONTHS_EN.get((m1 or "").lower(), m2)
    a, b = date(y if m1 <= m2 else y - 1, m1, d1), date(y, m2, d2)
    return a.isoformat(), b.isoformat()


try:
    PAISES_ES = json.loads((Path(__file__).parent / "paises_es.json").read_text(encoding="utf-8"))
except Exception:
    PAISES_ES = {}


def let_index(estado):
    """Una vez al día: qué torneos tiene publicados el servicio de datos del LET (también la Escuela,
    con códigos tipo QB25). Así no hay que apuntarlos a mano en fuentes.json."""
    import concurrent.futures as cf
    years = {TODAY.year} | ({TODAY.year + 1} if TODAY.month >= 11 else set()) | ({TODAY.year - 1} if TODAY.month <= 1 else set())
    jobs = []
    for y in sorted(years):
        yy = y % 100
        codes = [str(i) for i in list(range(1000, 1300)) + list(range(1700, 2300))]
        codes += [f"Q{c}{n:02d}" for c in "ABCDEFGHIJKL" for n in range(yy - 3, yy + 1)]  # la Escuela 2026 salió como QA24…QF24
        jobs += [(y, c) for c in codes]

    def one(job):
        try:
            return job, let_feed(*job, tries=1)
        except Exception:
            return job, None
    keep = 200 if "--temporada" in ARGS else 30
    idx = {k: v for k, v in estado.get("let_idx", {}).items() if d(v["b"]) >= TODAY - timedelta(days=keep)}
    with cf.ThreadPoolExecutor(24) as ex:
        for (y, c), D in ex.map(one, jobs):
            if not D or not D.get("scores"):
                continue
            ab = let_dates(D.get("tourn_dates", ""))
            if not ab or date.fromisoformat(ab[1]) < TODAY - timedelta(days=keep):
                continue
            pais = D.get("course_country", "")
            pais = PAISES_ES.get(pais, pais)
            loc = " · ".join(x for x in [D.get("course_name", ""), D.get("course_city", ""), pais] if x)
            idx[f"{y}/{c}"] = {"n": (D.get("full_name") or D.get("short_name") or "").strip(), "a": ab[0], "b": ab[1], "loc": loc}
    estado["let_idx"] = idx
    log(f"LET: {len(idx)} torneos publicados en el último mes o por venir")


def let_name(ev, code, y):
    n = ev["n"]
    if code.startswith("Q"):
        if re.search(r"final", n, re.I):
            return f"Escuela del LET (Lalla Aicha Q-School) · Fase final {y}"
        sede = ev["loc"].split(" · ")[0]
        return f"Escuela del LET (Lalla Aicha Q-School) · Fase previa {y}" + (f" ({sede})" if sede else "")
    return f"{n} (LET)" if "LET" not in n else n


def ncaa_desde():
    """La temporada NCAA empieza en septiembre."""
    return date(TODAY.year if TODAY.month >= 9 else TODAY.year - 1, 9, 1)


def run_temporada_ncaa(auto):
    """Quita a las de la NCAA los torneos detectados del verano anterior a la temporada (junio-agosto): son de
    la temporada pasada. Vale para cualquier fuente (WAGR, LET). Los del calendario de la universidad no se tocan."""
    desde = ncaa_desde()
    fuera = set()
    for lst in auto["ev"]["ncaa"].values():
        keep = [x for x in lst if not (x.get("det") and d(x["a"]) < desde)]
        fuera |= {x["id"] for x in lst if x not in keep}
        lst[:] = keep
    for r in auto["res"]["ncaa"].values():
        for eid in fuera & set(r):
            del r[eid]
    ins = auto.get("inscr", {}).get("ncaa")
    if isinstance(ins, dict):
        for pid, ids in ins.items():
            ins[pid] = [x for x in ids if x not in fuera]
    log(f"Temporada NCAA desde {desde.isoformat()}: {len(fuera)} torneos del verano anteriores quitados")


def run_manual(cfg, pls, auto):
    """Torneos apuntados a mano en fuentes.json («manual») para jugadoras concretas, cuando se sabe que juegan pero
    la fuente aún no lo publica (p. ej. la Escuela del LET antes de que salgan las listas). En cuanto la web detecta
    sola un torneo para esa jugadora en las mismas fechas, la entrada manual se quita para no duplicarla."""
    byid = {(p["mode"], p["id"]): p for p in pls}
    # entradas manuales que ya no están en fuentes.json (p. ej. una jugadora que al final no jugó): fuera de la web
    vivos, quitados = {m["id"] for m in cfg.get("manual", [])}, set()
    for mode in ("ncaa", "nac"):
        evs = auto["ev"].get(mode, {})
        listas = evs.values() if isinstance(evs, dict) else [evs]
        for lst in listas:
            for x in [x for x in lst if x.get("manual") and x["id"] not in vivos]:
                lst.remove(x)
                quitados.add(x["id"])
                log(f"Manual: quito {x['n']} (ya no está apuntado)")
    for mode in ("ncaa", "nac"):
        for pid, ins in (auto.get("inscr", {}).get(mode, {}) or {}).items():
            if isinstance(ins, list):
                for k in [k for k in ins if k in quitados]:
                    ins.remove(k)
    for m in cfg.get("manual", []):
        a, b = d(m["a"]), d(m["b"])
        rec = {"id": m["id"], "n": m["n"], "a": m["a"], "b": m["b"], "loc": m.get("loc", ""), "fmt": "stroke", "ind": True,
               "src": m.get("src", ""), "det": True, "manual": True}
        for key in m["pids"]:
            mode, pid = key.split(":")
            p = byid.get((mode, pid))
            if not p:
                auto["errores"].append(f"Manual {m['id']}: no encuentro {key}")
                continue
            lst = auto["ev"]["ncaa"].setdefault(p["u"], []) if mode == "ncaa" else auto["ev"]["nac"]
            ins = auto.setdefault("inscr", {}).setdefault(mode, {}).setdefault(pid, [])
            dup = any(x["id"] != m["id"] and not x.get("manual") and pid in x.get("only", [pid]) and x["id"] in ins
                      and abs((d(x["a"]) - a).days) <= 2 for x in lst)
            cur = next((x for x in lst if x["id"] == m["id"]), None)
            if dup or TODAY > b + timedelta(days=3):
                # ya lo ha detectado la fuente (o pasó hace días): fuera la entrada manual de esta jugadora
                if cur and mode == "ncaa" and pid in cur.get("only", []):
                    cur["only"].remove(pid)
                    if not cur["only"]:
                        lst.remove(cur)
                if m["id"] in ins and dup:
                    ins.remove(m["id"])
                continue
            if mode == "ncaa":
                if not cur:
                    cur = dict(rec, only=[])
                    lst.append(cur)
                cur.update({k: v for k, v in rec.items() if k != "id"})
                if pid not in cur["only"]:
                    cur["only"].append(pid)
            elif not cur:
                lst.append(dict(rec))
            if m["id"] not in ins:
                ins.append(m["id"])
                log(f"Manual: {p['n']} en {m['n']} ({m['a']})")


def run_let_scan(cfg, pls, auto, estado):
    """Cualquier torneo del LET o de su Escuela en el que esté inscrita una de nuestras jugadoras aparece solo
    en su calendario (como «Próximo») y luego con su resultado, sin apuntarlo a mano."""
    daily(estado, "let_indice", lambda: let_index(estado))
    known = {(int(f["year"]), str(f["tid"])) for f in cfg.get("let", [])}
    extra = []
    for key, ev in sorted(estado.get("let_idx", {}).items()):
        y, code = key.split("/")
        y = int(y)
        if (y, code) in known:
            continue
        a, b = d(ev["a"]), d(ev["b"])
        if not (a - timedelta(days=21) <= TODAY <= b + timedelta(days=3)) and "--temporada" not in ARGS:
            continue
        if a > TODAY + timedelta(days=21):
            continue
        try:
            E = let_feed(y, code)["scores"]["scores_entry"]
        except Exception as e:
            auto["errores"].append(f"LET {key}: {e}")
            continue
        hits = [p for p in pls if any(let_same(p["n"], e) for e in E)]
        if not hits:
            continue
        eid = f"let{y % 100}{code.lower()}"
        web = f"https://ladieseuropeantour.com/tourschool?id={y}" if code.startswith("Q") else \
              f"https://ladieseuropeantour.com/tournaments-information/{code}/{y}"
        rec = {"id": eid, "n": let_name(ev, code, y), "a": ev["a"], "b": ev["b"], "loc": ev["loc"], "fmt": "stroke", "ind": True, "src": web, "det": True}
        for p in hits:
            if p["mode"] == "ncaa":
                lst = auto["ev"]["ncaa"].setdefault(p["u"], [])
                cur = next((x for x in lst if x["id"] == eid), None)
                if not cur:
                    cur = dict(rec, only=[])
                    lst.append(cur)
                cur.update({k: v for k, v in rec.items() if k != "id"})
                if p["id"] not in cur["only"]:
                    cur["only"].append(p["id"])
            else:
                cur = next((x for x in auto["ev"]["nac"] if x["id"] == eid), None)
                if cur:
                    cur.update(rec)
                else:
                    auto["ev"]["nac"].append(dict(rec))
            ins = auto.setdefault("inscr", {}).setdefault(p["mode"], {}).setdefault(p["id"], [])
            if eid not in ins:
                ins.append(eid)
                log(f"LET: {p['n']} inscrita en {rec['n']} ({ev['a']})")
        extra.append({"event": eid, "year": y, "tid": code, "a": ev["a"], "b": ev["b"], "web": web,
                      "only": {p["id"] for p in hits}, "_E": E})
    run_let({"let": extra}, pls, auto)


# ------------------------------------------------------- Circulares de la RFEG

CIRC_URL = "https://media.rfegolf.es/ArticulosDocumentos/CIRCULARES/Circulares%20{y}/cir{n:02d}{yy:02d}.pdf"
CIRC_URL2 = "https://rfegolf.es/ArtculosDocumento/CIRCULARES/Circulares%20{y}/cir{n:02d}{yy:02d}.pdf"
# Grupos que pidió el Comité Femenino (orden = orden en pantalla)
CIRC_GRUPOS = [
    ("cand", r"COPA DE ANDALUC"),
    ("reina", r"REINA|INTERNACIONAL DE ESPA[NÑ]A (AMATEUR )?FEMENINO|LADIES'? AMATEUR CHAMPIONSHIP"),
    ("sub18", r"ESPA[NÑ]A.*SUB[- ]?18.*FEMENIN|SUB[- ]?18 FEMENIN"),
    ("ccat", r"COPA DE CATALU"),
    ("abs", r"EMMA VILLACIEROS|INDIVIDUAL DE ESPA[NÑ]A AMATEUR\s+FEMENINO|ESPA[NÑ]A ABSOLUTO FEMENINO"),
    ("isp", r"STROKE PLAY.*FEMENIN|LADIES'? AMATEUR STROKE PLAY"),
    ("rk", r"^(INFORMACI[OÓ]N )?RANKINGS? NACIONAL(ES)? (ABSOLUTO|SUB[- ]?18|GIRL)"),
]


def circ_grupo(t):
    T = t.upper()
    if re.search(r"SENIOR|MID[- ]?AMATEUR|PITCH|PROFESIONALES|INTERCLUBES|DOBLES?|BENJAM|ALEV|2ª", T):
        return "fem"
    if re.match(r"^(INFORMACI[OÓ]N )?RANKING", T):
        return "rk"
    return next((gid for gid, rx in CIRC_GRUPOS if re.search(rx, T)), "fem")


def circ_head(url):
    """Número, título y subtítulo de una circular (primera página)."""
    import shutil, subprocess, tempfile
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            data = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise
    if not data.startswith(b"%PDF"):
        return None
    if not shutil.which("pdftotext"):
        subprocess.run("sudo apt-get update -qq && sudo apt-get install -y -qq poppler-utils", shell=True, check=True)
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        f.write(data); f.flush()
        txt = subprocess.run(["pdftotext", "-l", "1", "-layout", f.name, "-"], capture_output=True, text=True).stdout
    lines = [re.sub(r"[​\s]+", " ", x).strip() for x in txt.splitlines()]
    lines = [x for x in lines if x and not re.search(r"Arroyo del [Mm]onte|rfegolf\.es|^REAL FEDERACI|^f$", x)]
    i = next((k for k, x in enumerate(lines) if re.match(r"^(Circular\s*(n[ºo°]\s*)?)?\d{1,3}/20\d\d$", x, re.I)), -1)
    body = lines[i + 1:] if i >= 0 else lines
    tit, sub = [], []
    for x in body[:8]:
        if re.match(r"^(LUGAR|FECHAS?|INSCRIPCI|El |La |Los |Las |Se |Con )", x) or len(tit) >= 3:
            break
        (tit if (x.upper() == x or x.startswith("“") or not tit) and not re.search(r"\d{1,2} ?[-–a] ?\d{1,2} de \w+ de 20\d\d|Puntuable|Prueba puntuable", x) else sub).append(x)
    return {"t": " ".join(tit)[:180], "s": " · ".join(sub)[:180]}


def run_circulares(auto, estado):
    """Circulares de la RFEG: lee el título de cada una (una sola vez) y guarda las del golf femenino, agrupadas."""
    cache = estado.setdefault("circ", {})
    if estado.get("circ_v") != 2:  # repasar una vez las que no se encontraron, ahora también en la ruta antigua
        for k in [k for k, v in cache.items() if not v]:
            del cache[k]
        estado["circ_v"] = 2
    years = [TODAY.year - 1, TODAY.year] + ([TODAY.year + 1] if TODAY.month >= 11 else [])
    nuevas = 0
    for y in years:
        yy = y % 100
        known = [int(k.split("-")[1]) for k, v in cache.items() if k.startswith(f"{y}-") and v]
        n, miss = 1, 0
        while miss < 6 and n < 200:
            k = f"{y}-{n}"
            if k in cache and (cache[k] or n < max(known or [0])):
                n += 1
                continue
            h = None
            # algunas circulares solo están en la ruta antigua de rfegolf.es (p. ej. la 65/2025 de Rankings)
            for url in (CIRC_URL.format(y=y, n=n, yy=yy), CIRC_URL2.format(y=y, n=n, yy=yy)):
                try:
                    h = circ_head(url)
                except Exception as e:
                    log(f"Circular {n}/{y}: {e}")
                    h = None
                if h:
                    break
            if h:
                cache[k] = dict(h, url=url)
                nuevas += 1
                miss = 0
                known.append(n)
            else:
                cache[k] = None if n < max(known or [0]) else cache.get(k)
                miss += 1
            n += 1
    out = []
    for k, v in cache.items():
        if not v:
            continue
        y, n = map(int, k.split("-"))
        full = (v["t"] + " " + v["s"]).upper()
        if not re.search(r"FEMENIN|REINA|DAMAS|LADIES|GIRL|CTAF", full):
            continue
        g = circ_grupo(v["t"])
        out.append({"id": f"c{n}_{y}", "n": f"Circular {n}/{y}", "y": y, "k": n, "t": v["t"].title() if v["t"].upper() == v["t"] else v["t"], "s": v["s"], "url": v["url"], "g": g})
    # Además, los documentos que enlaza la página del Comité Femenino (código de conducta, rankings, normas…)
    try:
        page = fetch("https://rfegolf.es/comite/femenino")
        seen = {x["url"].split("/")[-1].lower() for x in out}
        for m in re.finditer(r'<a[^>]+href="(https?://[^"]+\.pdf)"[^>]*>(.*?)</a>', page, re.S):
            url = html.unescape(m.group(1))
            fn = url.split("/")[-1].lower()
            t = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", m.group(2)))).strip().replace("\\'", "'").replace("\\", "")
            t = re.sub(r"\s*(circular-20\d\d|Circulares 20\d\d|\d\d/20\d\d)$", "", t).strip()
            if len(t) < 6 or fn in seen or re.search(r"FFDDEE|CSD|Palmar|violencia|Resoluci|Solheim%20Cup%202024|bienvenida", url, re.I) or re.fullmatch(r"cir\d+", t, re.I):
                continue
            seen.add(fn)
            mm = re.match(r"CIRCULAR (\d+)/(20\d\d)\s*(.*)$", t, re.I)
            cu = re.search(r"/cir(\d{2,3})(\d\d)\.pdf$", url, re.I)
            if not mm and cu:
                mm = re.match(r"(\d+)/(\d+)\s*(.*)$", f"{int(cu.group(1))}/20{cu.group(2)} {t}")
            y = int(mm.group(2)) if mm else int((re.search(r"(20\d\d)", t) or re.search(r"(20\d\d)", url) or [0, 0])[1])
            g = circ_grupo(t)
            if g == "fem" and not mm:
                g = "norm"
            out.append({"id": "w" + re.sub(r"[^a-z0-9]", "", fn)[:40], "n": f"Circular {mm.group(1)}/{y}" if mm else "Comité Femenino",
                        "y": y, "k": int(mm.group(1)) if mm else 0, "t": (mm.group(3) or t) if mm else t, "s": "", "url": url, "g": g})
    except Exception as e:
        log(f"Comité Femenino: {e}")
    out.sort(key=lambda x: (-x["y"], -x["k"]))
    auto["circ"] = out
    log(f"Circulares RFEG: {nuevas} nuevas leídas, {len(out)} del golf femenino")


# ------------------------------------------------------------------- WAGR

def run_wagr(pls, auto):
    q = urllib.parse.urlencode({"rankingsType": 1, "pageNumber": 1, "week": 0, "year": 0, "region": 0, "countries": 3,
                                "playerName": "", "county": "", "pageSize": 2000, "playerIDs": "", "age": "", "asOfDate": "",
                                "includeFirstStats": "false", "sortString": "", "isRangeUnder": "false",
                                "isRangeOver": "false", "isThisAgeOnly": "false"})
    L = fetch_json(f"https://worldgolfranking2021api.wagr.com/api/wagr/rankings/getRankings?{q}")["rankingLandingModels"]
    L = [x for x in L if x.get("gender") == "F"]
    ym = TODAY.strftime("%Y-%m")
    snap = auto["wh"].setdefault(ym, {})
    n = 0
    for p in pls:
        if p["mode"] != "ncaa":
            continue
        hits = [x for x in L if same_person(p["n"], x["playerFullName"])]
        if len(hits) == 1:  # si el nombre coincide con varias, no se arriesga
            auto["wagr"][p["id"]] = hits[0]["rankThisWeek"]
            snap[p["id"]] = hits[0]["rankThisWeek"]
            n += 1
    # Nacionales también (para compararlas con las de la NCAA en el histórico): nombre completo y una sola coincidencia
    snapn = auto.setdefault("whn", {}).setdefault(ym, {})
    m = 0
    for p in pls:
        if p["mode"] != "nac" or any(q["mode"] == "ncaa" and q["n"] == p["n"] for q in pls):
            continue
        hits = [x for x in L if strict_person(p["n"], x["playerFullName"])]
        if len(hits) > 1:
            hits = [x for x in hits if strict_person(p["n"], x["playerFullName"], full=True)]
        if len(hits) == 1:
            snapn[p["id"]] = hits[0]["rankThisWeek"]
            m += 1
    log(f"WAGR: {len(L)} españolas en el ranking, {n} jugadoras NCAA y {m} nacionales actualizadas")


# --------------------------------------------------------- RFEG (livegolfscoring)

def cells(tr):
    return [re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", c))).strip()
            for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S)]


def read_lgs(url):
    t = fetch(url)
    i = t.find('id="ordenacion"')
    if i < 0:
        raise ValueError("no encuentro la tabla de clasificación")
    tab = t[i:t.find("</table>", i)]
    head = cells(re.search(r"<thead.*?</thead>", tab, re.S).group(0))
    body = re.search(r"<tbody.*?</tbody>", tab, re.S).group(0)
    rows = [r for r in (cells(tr) for tr in re.findall(r"<tr[^>]*>.*?</tr>", body, re.S)) if len(r) == len(head)]
    col = {h: k for k, h in enumerate(head)}
    rcols = [k for k, h in enumerate(head) if re.fullmatch(r"\d", h)]
    out = []
    for r in rows:
        tot = r[col["Total"]] if "Total" in col and r[col["Total"]].isdigit() else None
        out.append({"name": r[col["Nombre"]], "pos": r[col["Pos."]], "tp": tp_from(r[col["Al Par"]]) if "Al Par" in col else None,
                    "rounds": [r[k] for k in rcols if re.fullmatch(r"\d{2,3}", r[k])],
                    "tot": int(tot) if tot else None, "hoyo": r[col["Hoyo"]] if "Hoyo" in col else ""})
    return out


def run_lgs(cfg, pls, auto):
    for f in cfg.get("lgs", []):
        a, b = d(f["a"]), d(f["b"])
        if not (a <= TODAY <= b + timedelta(days=3)) and "--temporada" not in ARGS:
            continue
        try:
            rows = read_lgs(f["url"])
        except Exception as e:
            auto["errores"].append(f'RFEG {f["event"]}: {e}')
            continue
        live = TODAY <= b
        for p in [p for p in pls if p["mode"] == f["mode"]]:
            hit = next((r for r in rows if same_person(p["n"], r["name"])), None)
            if not hit:
                continue
            r = {"pos": hit["pos"] or "—", "rounds": hit["rounds"], "tp": hit["tp"], "field": len(rows),
                 "holes": 18 * len(hit["rounds"]) or None, "src": f["url"]}
            if hit["tot"]:
                r["tot"] = hit["tot"]
            notes = [f["note"]] if f.get("note") else []
            if live:
                r["live"] = True
                notes.append("Provisional" + (f' · hoyo {hit["hoyo"]}' if hit["hoyo"] not in ("", "18", "F") else ""))
            if notes:
                r["note"] = " · ".join(notes)
            auto["res"][f["mode"]].setdefault(p["id"], {})[f["event"]] = r
            log(f"RFEG {f['event']}: {p['n']} {r['pos']}")



# ------------------------------------------- RFEG: torneos nuevos, sin apuntarlos

MESES = {m: i + 1 for i, m in enumerate(["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
                                          "septiembre", "octubre", "noviembre", "diciembre"])}


def nac_events():
    """Torneos nacionales que ya tiene la web (NAC_EV y NAC_CAL) y los torneos de cada jugadora nacional."""
    t = (SITE / "index.html").read_text(encoding="utf-8")
    evs = []
    for const in ("const NAC_EV=", "const NAC_CAL="):
        i = t.index(const)
        j = t.index("];", i)
        evs += [{"id": e[0], "n": e[1], "a": e[2], "b": e[3] or e[2]}
                for e in re.findall(r'E\("([^"]+)","([^"]*)","(\d{4}-\d\d-\d\d)","(\d{4}-\d\d-\d\d)?"', t[i:j])]
    pev = {}
    for m in re.finditer(r'\{"id": "([a-z0-9]+)", "n": "[^"]*".*?"ev": \[([^\]]*)\]', t):
        pev[m.group(1)] = re.findall(r'"([^"]+)"', m.group(2))
    return evs, pev


def rfeg_info(tid):
    t = fetch(f"https://rfegolf.livegolfscoring.es/torneos/clasificacion/{tid}")
    title = html.unescape(re.sub(r"\s+", " ", (re.search(r"<title>(.*?)</title>", t, re.S) or [None, ""])[1])).split(" - Real Federación")[0].strip()
    if not title:
        return None
    yr = int((re.search(r"(20\d\d)", title) or [None, TODAY.year])[1])
    m = re.search(r"Del (\d{1,2}) (\w+) al (\d{1,2}) (\w+)", t) or re.search(r"(\d{1,2}) (\w+)", t)
    a = b = None
    try:
        if m and m.re.groups == 4:
            a = date(yr, MESES[m.group(2).lower()], int(m.group(1))); b = date(yr, MESES[m.group(4).lower()], int(m.group(3)))
        elif m:
            a = b = date(yr, MESES[m.group(2).lower()], int(m.group(1)))
    except (KeyError, ValueError):
        pass
    campo = (re.search(r"Campo: ([^,<]+)", t) or [None, ""])[1].strip()
    return {"title": title, "a": a.isoformat() if a else None, "b": b.isoformat() if b else None, "loc": campo, "rows": t.count('id="jugador-')}


def run_rfeg_scan(pls, auto, estado):
    st = estado.setdefault("rfeg", {"ultimo": 393, "torneos": {}})
    known, pev = nac_events()
    nac = [p for p in pls if p["mode"] == "nac"]
    # 1) números nuevos: se avanza hasta encontrar 5 seguidos vacíos
    tid, empty = st["ultimo"] + 1, 0
    while empty < 5 and tid < st["ultimo"] + 60:
        info = rfeg_info(tid)
        if info:
            st["torneos"][str(tid)] = info
            st["ultimo"] = tid
            empty = 0
            log(f"RFEG {tid}: {info['title']} ({info['a']})")
        else:
            empty += 1
        tid += 1
    # 2) torneos femeninos en juego, recién terminados o aún sin leer
    for tid, info in sorted(st["torneos"].items(), key=lambda x: int(x[0])):
        if re.search(r"masculin|caballeros|senior masculino|golf adaptado", info["title"], re.I) or not info.get("a"):
            continue
        a, b = d(info["a"]), d(info["b"])
        if a > TODAY or (b < TODAY - timedelta(days=3) and info.get("leido")):
            continue
        url = f"https://rfegolf.livegolfscoring.es/torneos/clasificacion/{tid}"
        try:
            rows = read_lgs(url)
        except Exception as e:
            if "tabla" not in str(e):
                auto["errores"].append(f"RFEG {tid}: {e}")
            info["leido"] = b < TODAY
            continue
        hits = [(p, next((r for r in rows if strict_person(p["n"], r["name"])), None)) for p in nac]
        hits = [(p, r) for p, r in hits if r]
        info["leido"] = b < TODAY and bool(rows)
        if not hits:
            continue
        # ¿ya existe en la web? misma fecha de inicio (±1 día) y alguna palabra del nombre en común
        words = {w for w in norm(info["title"]) if len(w) > 4} - {"campeonato", "espana", "femenino", "torneo"}
        eid = next((e["id"] for e in known if abs((d(e["a"]) - a).days) <= 1 and (words & set(norm(e["n"])) or e["a"] == info["a"])), None)
        if not eid:
            eid = next((e["id"] for e in auto["ev"]["nac"] if e["id"] == "r" + tid), None) or "r" + tid
            if not any(e["id"] == eid for e in auto["ev"]["nac"]):
                auto["ev"]["nac"].append({"id": eid, "n": info["title"], "a": info["a"], "b": info["b"],
                                          "loc": info["loc"] or "Sede por confirmar", "fmt": "stroke", "src": url})
                log(f"  + torneo nacional nuevo: {info['title']}")
        # si el torneo estaba solo en el calendario futuro (NAC_CAL), se pasa a la lista de torneos jugados
        cal_only = [e for e in known if e["id"] == eid and eid not in {x for v in pev.values() for x in v}]
        if cal_only and not any(e["id"] == eid for e in auto["ev"]["nac"]):
            e0 = cal_only[0]
            auto["ev"]["nac"].append({"id": eid, "n": e0["n"], "a": e0["a"], "b": e0["b"], "loc": info["loc"] or "", "fmt": "stroke", "src": url})
        live = TODAY <= b
        for p, h in hits:
            r = {"pos": h["pos"] or "—", "rounds": h["rounds"], "tp": h["tp"], "field": len(rows),
                 "holes": 18 * len(h["rounds"]) or None, "src": url}
            if h["tot"]:
                r["tot"] = h["tot"]
            if live:
                r["live"] = True
                r["note"] = "Provisional" + (f' · hoyo {h["hoyo"]}' if h["hoyo"] not in ("", "18", "F") else "")
            auto["res"]["nac"].setdefault(p["id"], {})[eid] = r
        log(f"RFEG {tid} {info['title']}: {len(hits)} jugadoras")


# -------------------------- WAGR: torneos internacionales y profesionales (nacional)

WAGR_API = "https://worldgolfranking2021api.wagr.com/api/wagr"


def wagr_pos(e):
    """Puesto del WAGR; en los torneos por equipos da «Participant» en vez de un puesto individual."""
    pos = str(e.get("finishPosition") or "").strip()
    if not pos or not re.match(r"^T?\d+$", pos):
        return "—", "Jugó · torneo por equipos o sin puesto individual en el WAGR"
    return pos, None


def run_wagr_events(pls, auto, estado, sched=None):
    """Torneos de cada jugadora según el WAGR: las nacionales fuera de la RFEG y las de la NCAA fuera de su
    universidad (torneos amateur de verano, internacionales, profesionales). Lo que puntúa se elige en el área privada."""
    known, pev = nac_events()
    allev = known + auto["ev"]["nac"]
    q = urllib.parse.urlencode({"rankingsType": 1, "pageNumber": 1, "week": 0, "year": 0, "region": 0, "countries": 3, "playerName": "",
                                "county": "", "pageSize": 2000, "playerIDs": "", "age": "", "asOfDate": "", "includeFirstStats": "false",
                                "sortString": "", "isRangeUnder": "false", "isRangeOver": "false", "isThisAgeOnly": "false"})
    L = [x for x in fetch_json(f"{WAGR_API}/rankings/getRankings?{q}")["rankingLandingModels"] if x.get("gender") == "F"]
    # cada día, las últimas 3 semanas; el 1 y el 15 de cada mes, repaso a fondo de los últimos 4 meses
    deep = "--temporada" in ARGS or TODAY.day in (1, 15)
    frm = (TODAY - timedelta(days=200 if "--temporada" in ARGS else 120 if deep else 21))
    evinfo = {}
    q2 = urllib.parse.urlencode({"gender": "F", "pageNumber": 1, "pageSize": 2000, "startDate": frm.isoformat(), "endDate": TODAY.isoformat(),
                                 "sortString": "eventStartDate asc", "includeMixtGenderEvents": "true", "country": "", "county": "", "eventType": "",
                                 "powerLower": 0, "powerUpper": 0, "professionalEvents": 0, "amateurEvents": 0, "region": "", "searchText": "",
                                 "strength": "", "tab": "", "week": 0, "year": ""})
    for e in fetch_json(f"{WAGR_API}/events/getEvents?{q2}").get("events", []):
        evinfo[e["eventId"]] = e
    n = 0
    ncaa_ids = {p["id"] for p in pls if p["mode"] == "ncaa"}
    for p in [p for p in pls if p["mode"] == "nac" and p["id"] not in ncaa_ids]:  # las de la NCAA ya tienen sus torneos allí
        hit = [x for x in L if strict_person(p["n"], x["playerFullName"])]
        if len(hit) > 1:
            hit = [x for x in hit if strict_person(p["n"], x["playerFullName"], full=True)]
        if len(hit) != 1:
            continue
        w = hit[0]
        prof = f"https://www.wagr.com/playerprofile/{w['playerProfileLink']}"
        evs = fetch_json(f"{WAGR_API}/playerprofile/getPlayerEvents?profileId={w['playerId']}&tab=All&pageSize=80&pageNumber=1").get("playerProfileEvents", [])
        mine = set(pev.get(p["id"], [])) | set(auto["res"]["nac"].get(p["id"], {}))
        for e in evs:
            info = evinfo.get(e["eventId"])
            if not info:
                continue  # fuera de la ventana de fechas
            a, b = info["eventStartDate"][:10], info["eventEndDate"][:10]
            pos = str(e.get("finishPosition") or "").strip()
            pro = (e.get("type") or "") == "Pro"
            # Todos los torneos, también los regionales en España (lo que puntúa para el ranking nacional se elige después).
            # ¿ya lo tiene (mismo torneo por fechas)?
            same = [x for x in allev if x["id"] in mine and abs((d(x["a"]) - d(a)).days) <= 2]
            if same:
                continue
            # ¿el torneo ya está en la web (p. ej. leído de la RFEG) aunque a ella no se le recogiera? se usa ese
            words = {w for w in norm(info["eventName"]) if len(w) > 4} - {"campeonato", "championship", "spain", "spanish",
                                                                            "espana", "femenino", "ladies", "women", "girls", "amateur"}
            twin = next((x for x in allev if abs((d(x["a"]) - d(a)).days) <= 1 and words & set(norm(x["n"]))), None)
            if twin and not twin["id"].startswith("w"):
                mine.add(twin["id"])
                if twin["id"] not in auto["res"]["nac"].get(p["id"], {}):
                    tp_, why = wagr_pos(e)
                    auto["res"]["nac"].setdefault(p["id"], {})[twin["id"]] = {"pos": tp_, "rounds": [], "tp": None,
                                                                             "note": why or "Puesto según WAGR", "src": prof}
                    n += 1
                    log(f"WAGR: {p['n']} {pos} en {twin['n']} ({a}), torneo que ya estaba en la web")
                continue
            eid = f"w{e['eventId']}"
            if not any(x["id"] == eid for x in auto["ev"]["nac"]):
                auto["ev"]["nac"].append({"id": eid, "n": info["eventName"].strip(), "a": a, "b": b,
                                          "loc": " · ".join(x for x in [info.get("course") or "", info.get("country") or ""] if x),
                                          "fmt": "stroke", "src": prof, "det": True})
                allev.append({"id": eid, "n": info["eventName"], "a": a, "b": b})
            pos, why = wagr_pos(e)
            auto["res"]["nac"].setdefault(p["id"], {})[eid] = {"pos": pos, "rounds": [], "tp": None,
                                                                 "note": why or ("Puesto según WAGR" + (" · torneo profesional" if pro else "")), "src": prof}
            n += 1
            log(f"WAGR: {p['n']} {pos} en {info['eventName']} ({a})")
    log(f"WAGR torneos ({'repaso a fondo' if deep else 'últimas 3 semanas'}): {n} resultados nuevos de jugadoras nacionales")
    n = 0
    # NCAA: lo que juegan fuera de la universidad. Un torneo de WAGR que coincide en fechas (±2 días) con uno del
    # calendario de su universidad es el universitario y ya está; también se saltan los que se llaman «collegiate».
    desde = ncaa_desde()
    for p in [p for p in pls if p["mode"] == "ncaa"]:
        hit = [x for x in L if strict_person(p["n"], x["playerFullName"])]
        if len(hit) > 1:
            hit = [x for x in hit if strict_person(p["n"], x["playerFullName"], full=True)]
        if len(hit) != 1:
            continue
        w = hit[0]
        prof = f"https://www.wagr.com/playerprofile/{w['playerProfileLink']}"
        evs = fetch_json(f"{WAGR_API}/playerprofile/getPlayerEvents?profileId={w['playerId']}&tab=All&pageSize=80&pageNumber=1").get("playerProfileEvents", [])
        uni = list((sched or {}).get(p["u"], [])) + [x for x in auto["ev"]["ncaa"].get(p["u"], []) if not x.get("det")]
        mine = auto["res"]["ncaa"].setdefault(p["id"], {})
        for e in evs:
            info = evinfo.get(e["eventId"])
            if not info:
                continue
            a, b = info["eventStartDate"][:10], info["eventEndDate"][:10]
            name = info["eventName"].strip()
            if d(a) < desde:
                continue
            if re.search(r"collegiate|intercolleg|ncaa|\bnaia\b|conference|regional|\bsec\b|\bacc\b|big ten|big 12|pac-12", name, re.I):
                continue
            if any(abs((d(x["a"]) - d(a)).days) <= 2 for x in uni):
                continue
            eid = f"w{e['eventId']}"
            pos = str(e.get("finishPosition") or "").strip()
            lst = auto["ev"]["ncaa"].setdefault(p["u"], [])
            if any(x["id"] != eid and p["id"] in x.get("only", []) and abs((d(x["a"]) - d(a)).days) <= 1 for x in lst):
                continue  # ya está por otra fuente (p. ej. el LET, con vueltas)
            cur = next((x for x in lst if x["id"] == eid), None)
            if not cur:
                cur = {"id": eid, "n": name, "a": a, "b": b, "only": [],
                       "loc": " · ".join(x for x in [info.get("course") or "", info.get("country") or ""] if x),
                       "fmt": "stroke", "ind": True, "src": prof, "det": True}
                lst.append(cur)
            if p["id"] not in cur["only"]:
                cur["only"].append(p["id"])
            if eid in mine and mine[eid].get("rounds"):
                continue  # ya tiene un resultado mejor (con vueltas) de otra fuente
            if eid not in mine:
                n += 1
                log(f"WAGR NCAA: {p['n']} {pos} en {name} ({a})")
            pos, why = wagr_pos(e)
            mine[eid] = {"pos": pos, "rounds": [], "tp": None, "ind": True,
                         "note": (why or "Puesto según WAGR") + " · fuera de la universidad", "src": prof}
    log(f"WAGR torneos NCAA: {n} resultados nuevos fuera de la universidad")


# ----------------------------------------------- RFEG: Ranking Nacional Sub-18

def run_rank_girl(pls, auto):
    t = fetch("https://rfegolf.es/competiciones/rankings-golf")
    cards = []
    for m in re.finditer(r'eqf-doc-date">(\d\d)/(\d\d)/(\d{4})</span>.{0,400}?eqf-doc-title">(Ranking Nacional Sub-18 Femenino[^<]*)</span>.{0,2500}?href="(https://(?:media\.)?rfegolf\.es/[^"]+\.pdf)"', t, re.S):
        cards.append((date(int(m.group(3)), int(m.group(2)), int(m.group(1))), html.unescape(m.group(4)).strip(), m.group(5)))
    if not cards:
        raise ValueError("no encuentro el ranking en rfegolf.es")
    when, title, pdf = max(cards)
    d_txt = f"{when.day} {MES[when.month - 1]} {when.year}"
    title_txt = title.replace(" - ", " · ")
    cur = auto.get("rank_girl") or {}
    page = (SITE / "index.html").read_text(encoding="utf-8")
    if (cur.get("t") == title_txt and cur.get("d") == d_txt) or ((f't:"{title_txt}",d:"{d_txt}"' in page or f'"t":"{title_txt}","d":"{d_txt}"' in page) and not cur):
        return
    import subprocess, tempfile
    with tempfile.NamedTemporaryFile(suffix=".pdf") as f:
        with urllib.request.urlopen(urllib.request.Request(pdf, headers=UA), timeout=60) as r:
            f.write(r.read()); f.flush()
        import shutil
        if not shutil.which("pdftotext"):  # en GitHub se instala solo cuando hace falta (hay ranking nuevo)
            subprocess.run("sudo apt-get update -qq && sudo apt-get install -y -qq poppler-utils", shell=True, check=True)
        txt = subprocess.run(["pdftotext", "-layout", f.name, "-"], capture_output=True, text=True, check=True).stdout
    rows, last = [], None
    tc = lambda s: " ".join(w[:1].upper() + w[1:].lower() if not w.isdigit() else w for w in s.split())
    for line in txt.splitlines():
        m = re.match(r"^\s*(\d+)?\s+([A-ZÁÉÍÓÚÑÜ][A-ZÁÉÍÓÚÑÜa-záéíóúñü' \-]+),\s+(.+?)\s{2,}(Girl|Cadete|Infantil|Alev\w+|Benjam\w+)\s*(\d)?\s+(\d{4})\s", line)
        if not m:
            continue
        nums = re.findall(r"\b(\d+)\s*$", line)
        if not nums:
            continue
        pos = m.group(1) or ("T" + last.lstrip("T") if last else "T1")
        if m.group(1):
            last = m.group(1)
        else:
            if rows and not rows[-1][0].startswith("T"):
                rows[-1][0] = "T" + rows[-1][0]
        name = tc(m.group(3).strip()) + " " + "-".join(tc(x) for x in m.group(2).strip().split("-"))
        pid = next((p["id"] for p in pls if p["mode"] == "nac" and same_person(p["n"], name)), None)
        rows.append([pos, name, int(nums[0]), pid, (m.group(4) + " " + (m.group(5) or "")).strip(), int(m.group(6))])
    if len(rows) < 10:
        raise ValueError(f"el PDF del ranking solo dio {len(rows)} filas")
    # Torneos que puntúan: la 2.ª línea de la cabecera del PDF los lista separados por varios espacios
    evs = []
    for line in txt.splitlines()[:6]:
        parts = [x.strip() for x in re.split(r"\s{3,}", line.strip()) if x.strip()]
        if len(parts) >= 3 and not any(re.search(r"RANKING|Puesto|VBSP|Cat\.|Score", x) for x in parts):
            evs = parts
            break
    auto["rank_girl"] = {"t": title_txt, "d": d_txt, "src": pdf, "next": "", "rows": rows, "ev": evs}
    log(f"Ranking Sub-18: {title_txt} ({d_txt}), {len(rows)} jugadoras; top 3: {[r[1] for r in rows[:3]]}")

def daily(estado, key, fn):
    """Fuentes que cambian como mucho una vez por semana: se miran una vez al día."""
    hoy = TODAY.isoformat()
    if estado.get("diario", {}).get(key) == hoy and "--temporada" not in ARGS:
        return
    fn()
    estado.setdefault("diario", {})[key] = hoy


# -------------------------------------------------------------------- main

def main():
    cfg = json.loads((PIPE / "fuentes.json").read_text(encoding="utf-8"))
    est_p = PIPE / "estado.json"
    estado = json.loads(est_p.read_text(encoding="utf-8")) if est_p.exists() else {}
    auto_p = SITE / "auto.js"
    old = auto_p.read_text(encoding="utf-8")
    auto = json.loads(old[old.index("{"):old.rindex("}") + 1])
    for k, v in {"res": {"ncaa": {}, "nac": {}}, "ev": {"ncaa": {}, "nac": []}, "wagr": {}, "wh": {}, "team": {}, "rank_girl": None}.items():
        auto.setdefault(k, v)
    auto["res"].setdefault("ncaa", {}); auto["res"].setdefault("nac", {})
    old_upd = auto.get("upd")
    before = json.dumps({k: auto[k] for k in ("res", "ev", "wagr", "wh", "team", "rank_girl", "fix", "inscr") if k in auto}, sort_keys=True)
    auto["errores"] = []
    pls, sched = site_data()
    # NCAA y Nacional no se mezclan nunca: una jugadora de la NCAA no puede figurar también en la lista nacional,
    # ni por id ni por nombre, aunque jueguen el mismo torneo.
    ncaa_pl = [p for p in pls if p["mode"] == "ncaa"]
    dup = [p for p in pls if p["mode"] == "nac" and any(q["id"] == p["id"] or same_person(q["n"], p["n"]) for q in ncaa_pl)]
    if dup:
        log("::warning::Jugadoras en las dos listas (se tratan solo como NCAA): " + ", ".join(p["n"] for p in dup))
    pls = [p for p in pls if p not in dup]
    nac_ids = {p["id"] for p in pls if p["mode"] == "nac"}
    for pid in [k for k in auto["res"]["nac"] if k not in nac_ids]:
        del auto["res"]["nac"][pid]  # limpia resultados nacionales de quien no es nacional
    log(f"Web: {sum(p['mode']=='ncaa' for p in pls)} jugadoras NCAA, {sum(p['mode']=='nac' for p in pls)} nacionales, {len(sched)} calendarios de universidad")

    for md in ("ncaa", "nac"):  # inscripciones: {modo: {jugadora: [torneos]}}
        if not isinstance(auto.setdefault("inscr", {}).get(md, {}), dict):
            auto["inscr"][md] = {}
    merge_dups(sched, auto)
    for name, fn in [("Clippd", lambda: run_clippd(cfg, pls, sched, auto, estado)),
                     ("LET", lambda: run_let(cfg, pls, auto)),
                     ("LET torneos", lambda: run_let_scan(cfg, pls, auto, estado)),
                     ("Torneos a mano", lambda: run_manual(cfg, pls, auto)),
                     ("WAGR", lambda: run_wagr(pls, auto)),
                     ("RFEG", lambda: run_lgs(cfg, pls, auto)),
                     ("RFEG torneos", lambda: run_rfeg_scan(pls, auto, estado)),
                     ("WAGR torneos", lambda: daily(estado, "wagr_torneos", lambda: run_wagr_events(pls, auto, estado, sched))),
                     ("Temporada NCAA", lambda: run_temporada_ncaa(auto)),
                     ("Circulares", lambda: daily(estado, "circulares", lambda: run_circulares(auto, estado))),
                     ("Ranking Sub-18", lambda: daily(estado, "ranking_sub18", lambda: run_rank_girl(pls, auto)))]:
        try:
            fn()
        except Exception as e:  # una fuente caída no tumba a las demás
            auto["errores"].append(f"{name}: {e}")
            log(f"::warning::{name} falló: {e}")
    merge_dups(sched, auto)

    auto["upd"] = f"{TODAY.day} {MES[TODAY.month - 1]}"
    auto["rev"] = NOW.isoformat(timespec="seconds")
    changed = json.dumps({k: auto[k] for k in ("res", "ev", "wagr", "wh", "team", "rank_girl", "fix", "inscr") if k in auto}, sort_keys=True) != before
    if "--prueba" in ARGS:
        Path("/tmp/auto_prueba.json").write_text(json.dumps(auto, ensure_ascii=False))
        log("Prueba: no se escribe nada (resultado en /tmp/auto_prueba.json).")
        log(json.dumps(auto, ensure_ascii=False)[:4000])
        return 0
    auto_p.write_text("/* Lo genera pipeline/actualizar.py. No editar a mano. */\nwindow.AUTO=" +
                      json.dumps(auto, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    est_p.write_text(json.dumps(estado, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as g:
            g.write(f"cambios={'1' if changed else '0'}\nnuevo_dia={'1' if auto['upd'] != old_upd else '0'}\n")
    log(f"Cambios: {'sí' if changed else 'no'}. Errores: {auto['errores'] or 'ninguno'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
