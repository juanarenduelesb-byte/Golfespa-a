#!/usr/bin/env python3
"""Calendario 2027 del área privada: torneos y fichas de campo.

Torneos: calendario internacional 2027 de la EGA (ega-golf.ch/events/calendar/planner/2027/list/pdf).
Tarjetas hoyo a hoyo: golfpass.com (pipeline/campos/golfpass.json, en yardas; aquí se pasan a metros).
Descripciones: resumen propio de la web de cada club y de guías de campos (fuentes en cada campo).
Salida: site/privado/cal27.js (window.CAL27). Son datos públicos de campos y torneos: no hay nada personal.
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GP = json.load(open(os.path.join(ROOT, "pipeline", "campos", "golfpass.json"), encoding="utf-8"))
YD = 0.9144

# Perfil cualitativo de cada campo (0 = nada, 1 = mucho), sacado de las descripciones:
#   prec: castiga fallar la calle (árboles, brezo, rough fuerte)   greens: greens difíciles (elevados, pequeños, con mucho movimiento)
#   wind: expuesto al viento                                        water: agua en juego
CAMPOS = {
    "hilversum": dict(
        l="Hilversumsche Golf Club", place="Hilversum (Países Bajos)", kind="Brezal entre bosque", designer="H. S. Colt (1917); renovado por Kyle Phillips", built=1910,
        prec=0.8, greens=0.7, wind=0.3, water=0.0,
        about="Campo de brezal de estilo links metido en el bosque. Ha acogido 27 Open de Holanda. Calles rodeadas de pinos y brezo y greens con caídas sutiles: premia colocar bien la salida.",
        keys=["Salida a la calle: el brezo y los pinos castigan mucho", "Greens con caídas sutiles y rápidos: hay que dejarla por debajo", "Pares 3 largos (el 5 pide hierro largo preciso)"],
        src=[("Guía del campo (club)", "https://www.hilversumschegolfclub.nl/content/uploads/2024/03/Course-Guide-HGC-gecrompimeerd.pdf"), ("Tarjeta (GolfPass)", "https://www.golfpass.com/courses/22980-hilversumsche-golf-club/scorecard-and-layout")]),
    "rungsted": dict(
        l="Rungsted Golf Klub", place="Rungsted Kyst (Dinamarca)", kind="Parkland con árboles", designer="Charles Alison / Alister MacKenzie (1937)", built=1937,
        prec=0.6, greens=0.6, wind=0.4, water=0.1,
        about="Uno de los mejores campos de Dinamarca, entre árboles y cerca de la costa del Øresund. Diseño clásico de entreguerras: calles con movimiento y greens defendidos por búnkeres.",
        keys=["Ida corta (par 34) y vuelta larga con tres pares 5 (par 38)", "Calles entre árboles: precisión desde el tee", "Greens clásicos con búnkeres a los lados"],
        src=[("Club", "https://www.rungstedgolfklub.dk"), ("Tarjeta (GolfPass)", "https://www.golfpass.com/travel-advisor/courses/29781-rungsted-golf-club")]),
    "lausanne": dict(
        l="Golf Club de Lausanne", place="Lausana (Suiza) · 850 m de altitud", kind="Parkland de montaña", designer="Renovado por Jeremy Pern (1996)", built=1921,
        prec=0.6, greens=0.8, wind=0.2, water=0.3, alt=850,
        about="A 850 metros sobre la ciudad, con vistas a los Alpes y al Jura. Recorrido con desnivel, bordeado de árboles centenarios; en 1996 se rehicieron todos los greens, ahora elevados.",
        keys=["Greens elevados: fallar el green deja approaches difíciles", "Altitud de 850 m: la bola vuela algo más (≈ 1 palo menos en los approaches largos)", "Desniveles: lies irregulares en la calle"],
        src=[("Los 18 hoyos (club)", "https://golflausanne.ch/en/the-18-holes"), ("Lausana Turismo", "https://www.lausanne-tourisme.ch/en/explore/lausanne-golf-club/"), ("Tarjeta (GolfPass)", "https://www.golfpass.com/courses/25083-lausanne-golf-club/scorecard-and-layout")]),
    "waterloo": dict(
        l="Royal Waterloo · La Marache", place="Lasne (Bélgica)", kind="Parkland", designer="Fred Hawtree (1960); retoques Martin Hawtree (2004)", built=1960,
        prec=0.5, greens=0.5, wind=0.3, water=0.1,
        about="El recorrido clásico del Royal Waterloo, muy valorado por los entendidos. Parkland amplio y largo, par 73 desde las barras de mujeres.",
        keys=["Par 73 de mujeres: cinco pares 5, se gana en ellos", "Campo largo de parque: pegar lejos ayuda", "Greens grandes; el putt largo cuenta"],
        src=[("La Marache: tarjeta y planos de los hoyos (club)", "https://www.rwgc.be/fr/la-marache")]),
    "woburn": dict(
        l="Woburn · Duchess", place="Woburn, Buckinghamshire (Inglaterra)", kind="Bosque de pinos", designer="Charles Lawrie (1979)", built=1979,
        prec=1.0, greens=0.7, wind=0.2, water=0.0,
        about="Calles estrechas entre pinos y castaños; Ian Poulter dice que premia muchísimo pegar recto. Golf Monthly lo llama el examen más exigente desde el tee de su top 100. No es largo, pero un drive fuera de línea deja el segundo tapado.",
        keys=["Lo más importante: calles. Desde el árbol no hay green", "Greens pequeños en varios pares 4", "Pares 5 alcanzables solo para las que pegan largo y recto"],
        src=[("Club", "https://www.woburngolf.co.uk/courses/duchess/"), ("Golf Monthly", "https://golfmonthly.com/courses/top-100-courses/woburn-golf-club-duchess-course-review-60816"), ("Tarjeta (GolfPass)", "https://www.golfadvisor.com/courses/34567-woburn-golf-country-club-duchess-course")]),
    "morfontaine": dict(
        l="Golf de Morfontaine · Grand Parcours", place="Mortefontaine, al norte de París (Francia)", kind="Brezal entre bosque", designer="Tom Simpson (1927)", built=1927,
        prec=0.9, greens=0.7, wind=0.2, water=0.0,
        about="Uno de los mejores campos de Francia, en el bosque de Ermenonville: suelo de arena, brezo y pinos. Par 70 con pares 3 muy buenos. Exige estrategia más que fuerza.",
        keys=["Par 70: solo dos pares 5, hay pocos birdies 'fáciles'", "Brezo y arena fuera de calle", "Pares 3 de mucho nivel: hierros precisos"],
        src=[("Leading Courses", "https://www.leadingcourses.com/en/clubs/europe+france+hauts-de-france/golf-de-morfontaine"), ("Tarjeta (GolfPass)", "https://www.golfpass.com/travel-advisor/courses/24764-morfontaine-golf-club-the-morfontaine-course")]),
    "rabat": dict(
        l="Royal Golf Dar Es Salam · Rojo", place="Rabat (Marruecos)", kind="Bosque de alcornoques", designer="Robert Trent Jones Sr. (1971)", built=1971,
        prec=0.7, greens=0.6, wind=0.3, water=0.4,
        about="El recorrido principal de Dar Es Salam: largo, en un bosque de alcornoques y eucaliptos, con agua en juego (el 9 tiene el green en una isla). Calles y rough de kikuyu, greens de agrostis.",
        keys=["Campo largo: par 73 y muchos pares 4 largos", "Rough de kikuyu: si fallas la calle, cuesta llegar al green", "Agua en varios hoyos (green isla en el 9)"],
        src=[("GolfPass / Golf Advisor", "https://golfadvisor.com/courses/21691-dar-es-salam-royal-golf-club-red-course/"), ("Datos del campo (PGA Tour Champions)", "https://www.pgatour.com/pgatour-champions/tournaments/2023/trophy-hassan-ii/S2023624/course-stats")]),
    "buenavista": dict(
        l="Buenavista Golf", place="Buenavista del Norte, Tenerife (España)", kind="Costa, sobre acantilados", designer="Severiano Ballesteros (2003)", built=2003,
        prec=0.6, greens=0.5, wind=0.9, water=0.4,
        about="Diseño de Seve sobre los acantilados del noroeste de Tenerife, entre el Atlántico y el macizo de Teno. Seis pares 3, seis pares 4 y seis pares 5. El viento del mar manda.",
        keys=["Viento: hay que controlar la altura de bola", "Seis pares 5: el sitio para hacer birdies", "Seis pares 3, varios largos"],
        src=[("Top 100 Golf Courses", "https://www.top100golfcourses.com/golf-course/buenavista"), ("Tarjeta (GolfPass)", "https://www.golfpass.com/courses/23215-buenavista-golf-club/scorecard-and-layout")]),
    "santaelena": dict(
        l="Santa Elena Golf Club", place="Fuente Álamo (Murcia, España)", kind="Campo largo de interior", designer="Dave Thomas (2005)", built=2005,
        prec=0.4, greens=0.6, wind=0.4, water=0.5,
        about="Antes Hacienda del Álamo. Es el campo más largo de España: ocho lagos y 84 búnkeres. La ida es más sencilla; la vuelta tiene calles con más movimiento y greens más pequeños.",
        keys=["Muy largo: pegar lejos es una ventaja clara", "Ocho lagos y 84 búnkeres", "Vuelta más difícil: greens más pequeños"],
        src=[("1golf.eu", "https://www.1golf.eu/club/santa-elena-golf-club/"), ("Golf Escapes", "https://www.golf-escapes.com/?p=59762"), ("Tarjeta (GolfPass)", "https://www.golfpass.com/courses/23461-hacienda-del-alamo-golf-resort")]),
}

EVENTS = [
    dict(id="patsy27", l="Patsy Hankins Trophy", short="Patsy Hankins", a="2027-01-06", b="2027-01-08", course="buenavista", cat="Match Europa vs Asia-Pacífico", who="Absoluto (selección europea)", pool="all",
         fmt="Partidos por equipos entre Europa y Asia-Pacífico: foursomes, fourballs e individuales.", target=5750),
    dict(id="reina27", l="Copa S.M. la Reina (Internacional de España)", short="Copa de la Reina", a="2027-03-02", b="2027-03-07", course="santaelena", cat="Individual", who="Absoluto y sub-18", pool="all",
         fmt="36 hoyos stroke play; las 32 mejores pasan al match play.", target=5800, note="El calendario de la EGA la sitúa en Santa Elena; alguna web aún dice La Reserva (Sotogrande). Confírmalo con la circular de la RFEG."),
    dict(id="vagliano27", l="Vagliano Trophy", short="Vagliano", a="2027-06-11", b="2027-06-12", course="woburn", cat="Match Europa vs Gran Bretaña e Irlanda", who="Absoluto (selección europea)", pool="all",
         fmt="Partidos: foursomes e individuales durante dos días.", target=5800),
    dict(id="eltc27", l="Europeo Absoluto Femenino por Equipos", short="Europeo Absoluto", a="2027-07-06", b="2027-07-10", course="hilversum", cat="Por equipos", who="Absoluto · 6 jugadoras", pool="all",
         fmt="2 vueltas stroke play (cuentan 5 de 6) y después match play: 2 foursomes y 5 individuales por eliminatoria.", target=5850),
    dict(id="egtc27", l="Europeo Sub-18 Femenino por Equipos", short="Europeo Sub-18", a="2027-07-06", b="2027-07-10", course="rungsted", cat="Por equipos", who="Sub-18 · 6 jugadoras", pool="nac",
         fmt="2 vueltas stroke play (cuentan 5 de 6) y después match play: 2 foursomes y 5 individuales por eliminatoria.", target=5750, note="Solo sub-18: revisa la edad límite del reglamento."),
    dict(id="elac27", l="Europeo Individual Absoluto (European Ladies' Amateur)", short="Europeo Individual", a="2027-07-21", b="2027-07-24", course="lausanne", cat="Individual", who="Absoluto", pool="all",
         fmt="72 hoyos stroke play con corte.", target=5800),
    dict(id="eym27", l="European Young Masters", short="Young Masters", a="2027-07-22", b="2027-07-24", course="waterloo", cat="Individual y por equipos", who="Sub-16", pool="nac",
         fmt="54 hoyos stroke play; clasificación individual y por países.", target=5400, note="Es sub-16: solo pueden ir las más jóvenes."),
    dict(id="jvag27", l="Junior Vagliano Trophy", short="Junior Vagliano", a="2027-08-20", b="2027-08-21", course="morfontaine", cat="Match Europa vs Gran Bretaña e Irlanda", who="Sub-18 (selección europea)", pool="nac",
         fmt="Partidos: foursomes e individuales.", target=5650),
    dict(id="watc27", l="Mundial por Equipos (Espirito Santo Trophy)", short="Mundial", a="2027-10-06", b="2027-10-09", course="rabat", cat="Por equipos", who="Absoluto · 3 jugadoras", pool="all",
         fmt="4 vueltas stroke play; cuentan las 2 mejores de 3 cada día.", target=5850),
]

# Tarjetas oficiales del club cuando no coinciden con GolfPass (metros). Se comprueba que cada barra sume su total.
OFICIAL = {
    "waterloo": dict(  # tarjeta de La Marache publicada por el club (rwgc.be), barras belgas por número
        pars=[4, 4, 5, 3, 5, 4, 3, 4, 4, 4, 4, 3, 4, 4, 3, 5, 5, 5],
        si=[7, 5, 17, 9, 15, 3, 13, 11, 1, 16, 2, 6, 8, 4, 12, 18, 14, 10],  # columna «Ladies»
        tees=[("Tee 63", [378, 314, 498, 169, 490, 410, 139, 322, 406, 296, 407, 170, 375, 352, 146, 430, 500, 470], 6272),
              ("Tee 60", [365, 314, 479, 158, 471, 380, 139, 322, 392, 296, 375, 158, 365, 342, 146, 425, 481, 442], 6050),
              ("Tee 56", [340, 304, 469, 147, 409, 353, 131, 314, 352, 276, 342, 142, 351, 321, 133, 418, 421, 419], 5642),
              ("Tee 52", [302, 304, 463, 137, 409, 326, 125, 307, 342, 235, 327, 123, 306, 307, 124, 372, 415, 405], 5329),
              ("Tee 48", [288, 281, 432, 112, 375, 304, 119, 300, 332, 235, 317, 100, 265, 289, 118, 363, 388, 366], 4984)],
        ratings={"Tee 56": {"len": "5642 m", "cr": "75.0", "slope": "130"}, "Tee 52": {"len": "5329 m", "cr": "74.5", "slope": "132"}, "Tee 48": {"len": "4984 m", "cr": "72.1", "slope": "126"}}),
}
# Situación de cada campo (para la meteorología del panel del entrenador)
GEO = {"buenavista": (28.372, -16.864), "hilversum": (52.200, 5.210), "rungsted": (55.877, 12.534), "lausanne": (46.562, 6.672),
       "morfontaine": (49.146, 2.599), "waterloo": (50.693, 4.448), "woburn": (51.9965, -0.665), "santaelena": (37.756, -1.194), "rabat": (33.917, -6.838)}

def build_course(k):
    if k in OFICIAL:
        o = OFICIAL[k]; c = dict(CAMPOS[k])
        for n, m, tot in o["tees"]: assert sum(m) == tot, (k, n, sum(m), tot)
        c.update({"pars": o["pars"], "si": o["si"], "tees": [{"n": n, "m": m, "tot": tot} for n, m, tot in o["tees"]], "ratings": o["ratings"]})
        return c
    c = dict(CAMPOS[k]); g = GP[k]; sc = g["sc"]
    hdr = sc[0]; idx = [i for i, h in enumerate(hdr) if h.isdigit()]
    par = next(r for r in sc if r[0] == "Par")
    si = next((r for r in sc if r[0] == "Handicap (W)"), None) or next((r for r in sc if r[0] == "Handicap"), None)
    tees = []
    for r in sc:
        if r[0] in ("Hole", "Par") or r[0].startswith("Handicap"): continue
        try: m = [round(int(r[i]) * YD) for i in idx]
        except ValueError: continue
        tees.append({"n": r[0], "m": m, "tot": sum(m)})
    c.update({"pars": [int(par[i]) for i in idx], "si": [int(si[i]) if si and si[i].isdigit() else None for i in idx], "tees": tees})
    rat = {}
    for t in (g.get("tees") or [])[1:]:
        if len(t) >= 5 and t[3]: rat[t[0]] = {"len": t[2], "cr": t[3], "slope": t[4]}
    c["ratings"] = rat
    return c

out = {"source": "Calendario internacional 2027 de la EGA; tarjetas de GolfPass; descripciones de los clubes y guías de campos.",
       "courses": {k: build_course(k) for k in CAMPOS}, "events": EVENTS}
path = os.path.join(ROOT, "site", "privado", "cal27.js")
with open(path, "w", encoding="utf-8") as f:
    f.write("/* generado por pipeline/campos.py */\nwindow.CAL27=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
geo = {"courses": {k: {"lat": v[0], "lon": v[1]} for k, v in GEO.items()}, "events": {e["id"]: {"course": e["course"], "a": e["a"], "b": e["b"]} for e in EVENTS}}
with open(os.path.join(ROOT, "lib", "meteo_geo.json"), "w", encoding="utf-8") as f: json.dump(geo, f, ensure_ascii=False, indent=1)
for k, c in out["courses"].items():
    print(k, sum(c["pars"]), [(t["n"], t["tot"]) for t in c["tees"]])
