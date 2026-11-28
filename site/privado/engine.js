/* Motor de análisis del área privada: lee el Excel, normaliza las vueltas hoyo a hoyo,
   calcula todas las estadísticas y redacta el análisis. No depende de la interfaz
   (se prueba también en Node). Todo se recalcula desde el detalle hoyo a hoyo. */
(function (G) {
  "use strict";

  /* ---------- Referencia LPGA 2026 (lpga.com, consulta 18 nov 2026) ---------- */
  const LPGA = {
    score: { best: 69.25, p60: 71.42, avg: 71.68 },
    birdiePct: { best: 24.27, p60: 19.22, avg: 18.71 },
    bogeys: { best: 1.83, p60: 2.74, avg: 2.85 },
    par3: { best: 2.9, p60: 3.03, avg: 3.05 },
    par4: { best: 3.94, p60: 4.07, avg: 4.09 },
    par5: { best: 4.48, p60: 4.72, avg: 4.75 },
    fir: { best: 84.67, p60: 69.9, avg: 67.99 },
    gir: { best: 79.49, p60: 68.98, avg: 67.51 },
    scr: { best: 67.92, p60: 57.02, avg: 55.47 },
    putts: { best: 28.51, p60: 29.75, avg: 29.89 },
    threep: { best: 0.36, p60: 0.63, avg: 0.7 },
  };

  /* Estadísticas que tienen todas las fuentes: son las únicas que se comparan entre jugadoras. */
  const METRICS = {
    score: { l: "Score medio", s: "Score", u: "", d: 2, low: true, lpga: "score" },
    tp: { l: "Sobre el par (media)", s: "Sobre par", u: "", d: 2, low: true, sign: true },
    birdiePct: { l: "% de hoyos con birdie o mejor", s: "% birdies", u: "%", d: 1, low: false, lpga: "birdiePct" },
    birdies: { l: "Birdies o mejor por vuelta", s: "Birdies/v", u: "", d: 2, low: false },
    bogeys: { l: "Bogeys por vuelta", s: "Bogeys/v", u: "", d: 2, low: true, lpga: "bogeys" },
    dbl: { l: "Dobles o peor por vuelta", s: "Dobles+/v", u: "", d: 2, low: true },
    gir: { l: "Greenes en regulación", s: "GIR", u: "%", d: 1, low: false, lpga: "gir" },
    fir: { l: "Calles acertadas", s: "Calles", u: "%", d: 1, low: false, lpga: "fir" },
    scr: { l: "Scrambling", s: "Scrambling", u: "%", d: 1, low: false, lpga: "scr" },
    putts: { l: "Putts por vuelta", s: "Putts/v", u: "", d: 1, low: true, lpga: "putts" },
    threep: { l: "3-putts por vuelta", s: "3-putts/v", u: "", d: 2, low: true, lpga: "threep" },
    par3: { l: "Media en pares 3", s: "Par 3", u: "", d: 2, low: true, lpga: "par3" },
    par4: { l: "Media en pares 4", s: "Par 4", u: "", d: 2, low: true, lpga: "par4" },
    par5: { l: "Media en pares 5", s: "Par 5", u: "", d: 2, low: true, lpga: "par5" },
    puttsGir: { l: "Putts por green en regulación", s: "Putts/GIR", u: "", d: 2, low: true },
    girBird: { l: "Birdie o mejor con green en regulación", s: "Birdie con GIR", u: "%", d: 1, low: false },
    noGirBog: { l: "Bogey o peor sin green en regulación", s: "Bogey sin GIR", u: "%", d: 1, low: true },
    bounce: { l: "Bounce back (birdie tras bogey o peor)", s: "Bounce back", u: "%", d: 1, low: false },
  };
  const COMMON = ["score", "tp", "birdiePct", "birdies", "bogeys", "dbl", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5", "puttsGir", "girBird", "noGirBog", "bounce"];
  const SMALL_N = 10;  // por debajo de 10 vueltas la muestra se marca como pequeña

  /* ---------- utilidades ---------- */
  const norm = s => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const num = v => {
    if (v == null || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    const t = String(v).trim().replace(",", ".");
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    return +t;
  };
  /* número «sucio» de una app o de un resumen: 72,5% · +1.15 · −2 · 18.25 ft · E (par) */
  const numx = v => {
    if (v == null || v === "") return null;
    if (typeof v === "number") return isFinite(v) ? v : null;
    let t = String(v).trim().replace(/[\u2212\u2013\u2014]/g, "-").replace(/\s+/g, " ");
    if (/^(e|even|par)$/i.test(t)) return 0;
    t = t.replace(/^\+/, "").replace(/\s*(%|ft|feet|pies|yds|yd|yardas|m|metros)$/i, "").trim();
    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
    else t = t.replace(",", ".");
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    return +t;
  };
  const yesno = v => {
    if (v == null) return null;
    if (typeof v === "boolean") return v;
    if (typeof v === "number") return v === 1 ? true : v === 0 ? false : null;
    const t = norm(v);
    if (["si", "sí", "s", "yes", "y", "1", "true", "x", "hit"].includes(t)) return true;
    if (["no", "n", "0", "false", "miss"].includes(t)) return false;
    return null;
  };
  const MES = { ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5, jul: 6, ago: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, jan: 0, apr: 3, aug: 7, dec: 11 };
  const monOf = w => { w = w.slice(0, 3); return w in MES ? MES[w] : null; };
  const iso = d => d && !isNaN(d) ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null;
  function parseDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date) return isNaN(v) ? null : iso(new Date(v.getFullYear(), v.getMonth(), v.getDate(), 12));
    if (typeof v === "number" && v > 20000 && v < 80000) { // número de serie de Excel
      const d = new Date(Math.round((v - 25569) * 86400000));
      return iso(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
    }
    const t = norm(v);
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return iso(new Date(+m[1], +m[2] - 1, +m[3], 12));
    m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(new Date(y, +m[2] - 1, +m[1], 12)); }
    m = t.match(/^(\d{1,2})\s*(?:de\s+)?([a-z]{3})[a-z]*\.?\s*(?:de\s+)?(\d{2,4})$/);
    if (m && m[2] in MES) { let y = +m[3]; if (y < 100) y += 2000; return iso(new Date(y, MES[m[2]], +m[1], 12)); }
    /* «Oct. 18, 2026», «Sept 7 2026», «September 7, 2026» */
    m = t.match(/^([a-z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/);
    if (m && monOf(m[1]) != null) { let y = +m[3]; if (y < 100) y += 2000; return iso(new Date(y, monOf(m[1]), +m[2], 12)); }
    /* «18 October 2026» */
    m = t.match(/^(\d{1,2})\s+([a-z]{3,10})\.?,?\s+(\d{2,4})$/);
    if (m && monOf(m[2]) != null) { let y = +m[3]; if (y < 100) y += 2000; return iso(new Date(y, monOf(m[2]), +m[1], 12)); }
    return null;
  }
  /* "7-9 sep 2026", "16-18 oct 206", "30 sep - 2 oct 2026" → fecha de inicio */
  function rangeStart(v) {
    const t = norm(v);
    let m = t.match(/^(\d{1,2})\s*(?:([a-z]{3})[a-z]*)?\s*[-–]\s*\d{1,2}\s*([a-z]{3})[a-z]*\s*(\d{2,4})/);
    if (m) {
      const mon = m[2] && m[2] in MES ? MES[m[2]] : MES[m[3]];
      let y = +m[4]; if (y < 100) y += 2000; if (y > 200 && y < 1000) y = 2000 + (y % 100) + (y >= 200 && y < 210 ? 20 : 0);
      if (mon == null) return null;
      return iso(new Date(y, mon, +m[1], 12));
    }
    return parseDate(v);
  }
  const addDays = (isoD, n) => { const d = new Date(isoD + "T12:00:00"); d.setDate(d.getDate() + n); return iso(d); };
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const sum = a => a.reduce((x, y) => x + y, 0);
  const pct = (a, b) => b ? (100 * a) / b : null;
  const round = (v, d = 2) => v == null || !isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d;
  const isErr = v => typeof v === "string" && /^#(error|ref|value|div\/0|n\/a|name|num|null)/i.test(v.trim());
  /* textos de las apps de estadísticas → datos */
  function girFromText(v) {
    if (v == null || v === "") return null;
    const t = norm(v);
    if (/(miss|fall|fuera|no green|sin green|no gir|corto|largo|short|long)/.test(t)) return false;
    if (/(in position|effective|blackjack|out of position|^op$|^ip$|^eg$|^bjk$|green|gir|hit|en green|dentro)/.test(t)) return true;
    return yesno(v);
  }
  function fwFromText(v) {
    const y = yesno(v); if (y != null) return y;
    if (v == null || v === "") return null;
    const t = norm(v);
    if (/^(fairway|calle|fw|hit|centro|center)/.test(t)) return true;
    if (/(rough|bunker|arena|left|right|izq|der|miss|fuera|agua|water|ob|native|arbol|tree|penal)/.test(t)) return false;
    return null;
  }
  function lieFromText(v) {
    if (v == null || v === "") return null;
    const t = norm(v);
    return /(fairway|calle)/.test(t) ? "fairway" : /(rough|semi)/.test(t) ? "rough" : /(bunker|arena|sand)/.test(t) ? "bunker" : /(tee|salida)/.test(t) ? "tee" : "other";
  }
  /* bandas de distancia al hoyo con green en regulación (GameForge): BJK < 8 pies, IP 8-20, EG 20-40, OP > 40 */
  function bandFromText(v) {
    if (v == null || v === "") return null;
    const t = norm(v);
    return /blackjack|^bjk$/.test(t) ? "bjk" : /in position|^ip$/.test(t) ? "ip" : /effective|^eg$/.test(t) ? "eg" : /out of position|^op$/.test(t) ? "op" : null;
  }

  /* ---------- lectura del Excel ---------- */
  const ALIAS = {
    date: ["fecha", "date", "dia"],
    type: ["tipo", "type", "tipo de vuelta"],
    event: ["torneo", "tournament", "evento", "event"],
    course: ["campo", "course"],
    round: ["vuelta", "ronda", "round no", "round number", "rd"],
    hole: ["hoyo", "hole", "n hoyo", "hoyo n"],
    par: ["par"],
    score: ["golpes", "score", "strokes"],
    gir: ["gir", "green en regulacion", "greens in regulation", "green in regulation"],
    putts: ["putts", "putts totales"],
    pen: ["penalidad", "penalidades", "penalty", "penalties"],
    seq: ["secuencia", "sequence"],
  };
  function colIndex(head) {
    const h = head.map(norm), map = {};
    const find = (key, pred) => { if (map[key] != null) return; const i = h.findIndex(pred); if (i >= 0) map[key] = i; };
    for (const [k, al] of Object.entries(ALIAS)) find(k, x => al.includes(x));
    find("fw", x => /^(calle|calles|fairway|fairways|fir|fw|calle acertada|fairway hit)\b/.test(x));
    /* nombres menos habituales */
    find("date", x => /\b(date|fecha)\b/.test(x) && !/(updat|actualiz|birth|nacim)/.test(x));
    find("hole", x => /^(hoyo|hole|h)\s*(#|n|no|num|numero|number)?\.?$/.test(x));
    find("score", x => /^(golpes|score|strokes|gross)\b/.test(x) && !/(par|putt|avg|media)/.test(x));
    find("putts", x => /^putts?\b/.test(x) && !/(%|dist|prox|1|3|one|three)/.test(x));
    find("gir", x => /^(gir|green|greens|greenes)\b/.test(x) && !/(putt|dist|prox)/.test(x));
    /* resultado del golpe al green en texto (GameForge y similares): «Green missed», «In Position», «Effective Green»… */
    find("land", x => /(aterrizaje|landing|resultado (del )?(approach|aproximacion|golpe al green)|approach result|green result|resultado green)/.test(x));
    /* desde dónde se pega al green: Fairway, Rough, Bunker… */
    find("lie", x => /^(desde|from|lie|approach from|posicion|posicion de la bola|situacion)$/.test(x));
    find("prox", x => /aprox/.test(x) && /(pies|ft|feet|metros|m\))/.test(x) || /^proximity/.test(x));
    find("c_tee", x => /^codigo salida/.test(x));
    find("c_app", x => /^codigo 2/.test(x) && !/putt/.test(x));
    find("c_p5", x => /^codigo 3/.test(x));
    find("c_wedge", x => /^codigo wedge/.test(x));
    find("c_bunker", x => /^codigo bunker/.test(x));
    find("c_putt1", x => /^codigo 1/.test(x) && /putt/.test(x));
    find("c_putt2", x => /^codigo 2/.test(x) && /putt/.test(x));
    find("c_dec", x => /^decision/.test(x));
    find("c_com", x => /^compromiso/.test(x));
    return map;
  }
  function sheetRows(XLSX, ws) {
    return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false });
  }
  function findHeader(rows, required) {
    for (let i = 0; i < Math.min(rows.length, 12); i++) {
      const ci = colIndex(rows[i] || []);
      if (required.every(k => ci[k] != null)) return { i, ci };
    }
    return null;
  }

  /* ---------- hoja «por vuelta» de cualquier app (GameForge, DECADE, Circles…) ----------
     Busca una fila de cabecera con fecha y score/resultado y entiende columnas en recuento o en porcentaje. */
  const RCOL = {
    date: /^(date|fecha|dia|day)$/, course: /^(course|campo|round|ronda|venue)$/, event: /^(event|torneo|tournament|evento|competicion)$/, type: /^(type|tipo|round type|tipo de vuelta)$/,
    score: /^(score|golpes|strokes|gross|gross score|total score|score total|round score|resultado|total|golpes totales)$/, under: /^(holes under par|hoyos bajo par|under par holes|birdies or better|birdies o mejor|birdies\+)$/, topar: /^(to par|sobre par|\+\/-|vs par|score to par|resultado vs par)$/, par: /^par$/, holes: /^(holes|hoyos|n hoyos)$/,
    putts: /^(putts|putts totales|total putts)$/, onep: /^(oneputts|one putts|1 putts|1-putts|putts de 1)$/, threep: /^(threeputts|three putts|3 putts|3-putts|3 putt)$/,
    birdies: /^(birdies|birdie)$/, eagles: /^(eagles|eagle)$/, pars: /^(pars)$/, bogeys: /^(bogeys|bogey)$/, dbl: /^(doubles|dobles|double bogeys|double bogey\+?|dobles o peor|double\+)$/, triples: /^(triples|triple bogeys|triple\+)$/,
    gir: /^(gir|gir %|greens?|greens in regulation|greens in regulation %|gir pct|% gir|greenes)$/, fw: /^(fairways?|fairways? hit|fairways? %|fw hit|fir|fir %|calles|calles acertadas|driving acc %|driving accuracy|driving acc|precision salida)$/,
    scr: /^(scrambling( %)?|scr|save %|up ?(and|&|\/|-) ?down( %)?|up-and-down( %)?|recuperacion( %)?)$/, pen: /^(penalties|penalidades|penalty|penalty strokes)$/,
    sg_ott: /^sg (off (the )?tee|driving|salida)/, sg_app: /^sg (approach|aproximacion)/, sg_arg: /^sg (around (the )?green|short game|juego corto)/, sg_putt: /^sg (putting|putt)/, sg_rec: /^sg recovery/, sg_tot: /^sg total/,
  };
  function cleanEvent(t) {
    return String(t).replace(/^\s*(\d{2}|\d{4})\s+(fall|spring|autumn|summer|otono|primavera)\s+/i, "").replace(/^\s*(fall|spring|otono|primavera)\s+(\d{2}|\d{4})\s+/i, "")
      .replace(/\s*\((w|m|women|men|f|fem)\)\s*/gi, " ").replace(/\s+/g, " ").trim();
  }
  function splitLabel(t) {
    if (!t) return null;
    const m = String(t).match(/^(.*?\S)\s*[-–—:·,|]?\s*\(?\b(?:r|rd|rnd|round|ronda|vuelta)\.?\s*(\d{1,2})\)?\s*$/i);
    if (!m || +m[2] < 1 || +m[2] > 8) return null;
    return { event: cleanEvent(m[1]), rnd: +m[2] };
  }
  /* columnas por vuelta a partir de la cabecera (nombres) */
  /* «Greens %», «GIR (%)», «Calles pct», «Fairways hit», «Putts made»… → se quita el adorno antes de comparar */
  const bare = x => x.replace(/\s*(\(%\)|\(pct\)|%|pct|percent(age)?|porcentaje|rate|hit|made|acertad[oa]s?|conseguid[oa]s?|totales?|total)\s*$/g, "").replace(/^(%|n\.?|num|numero de|number of|total)\s+/, "").trim();
  function roundColsOf(head) {
    const c = {}; for (const [k, re] of Object.entries(RCOL)) { c[k] = head.findIndex(x => re.test(x)); if (c[k] < 0) c[k] = head.findIndex(x => x && re.test(bare(x)) && !(k === "score" && /putt|par\b/.test(x))); }
    if (c.gir < 0) c.gir = head.findIndex(x => /^(greens?|greenes|gir|green en regulacion|greens? en regulacion|greens? in reg(ulation)?)$/.test(bare(x)));
    if (c.fw < 0) c.fw = head.findIndex(x => /^(calles?|fairways?|fir|fw|precision( de)? salida|driving accuracy|drive accuracy)$/.test(bare(x)));
    if (c.scr < 0) c.scr = head.findIndex(x => /^(scrambling|up ?(and|&|\/|y) ?down|recuperaciones?|salvadas?|par saves?)$/.test(bare(x)));
    /* nombres menos habituales: «Start Date», «Fecha de la vuelta»… */
    if (c.date < 0) c.date = head.findIndex(x => /\b(date|fecha)\b/.test(x) && !/(updat|actualiz|sync|birth|nacim)/.test(x));
    if (c.score < 0) c.score = head.findIndex(x => /^(score|golpes|strokes|gross)\b/.test(x) && !/(par|avg|average|media|diff)/.test(x));
    if (c.putts < 0) c.putts = head.findIndex(x => /^(putts|putts?\b.*(total|ronda|vuelta|round))/.test(x) && !/(gir|1|one|3|three|dist|prox|%)/.test(x));
    if (c.birdies < 0 && c.under >= 0) c.birdies = c.under;
    return c;
  }
  /* columnas que se reconocen por lo que contienen, aunque el nombre no diga nada:
     fechas → fecha; números enteros entre 55 y 100 → score de 18 hoyos */
  function inferRoundCols(rows, i, c) {
    const body = rows.slice(i + 1, i + 80).filter(Boolean), width = Math.max(0, ...body.map(r => r.length));
    const used = new Set(Object.values(c).filter(v => v >= 0));
    const colVals = j => body.map(r => r[j]).filter(v => v != null && v !== "");
    if (c.date < 0) for (let j = 0; j < width; j++) { if (used.has(j)) continue; const v = colVals(j); if (v.length >= 3 && v.filter(x => parseDate(x)).length >= v.length * 0.6) { c.date = j; used.add(j); c._inf = (c._inf || []).concat("date"); break; } }
    if (c.score < 0 && c.topar < 0) for (let j = 0; j < width; j++) { if (used.has(j)) continue; const v = colVals(j).map(numx).filter(x => x != null); if (v.length >= 3 && v.filter(x => Number.isInteger(x) && x >= 55 && x <= 100).length >= v.length * 0.8) { c.score = j; used.add(j); c._inf = (c._inf || []).concat("score"); break; } }
    return c;
  }
  const STATK = ["putts", "gir", "fw", "scr", "birdies", "bogeys", "dbl", "onep", "threep", "pen", "sg_tot", "sg_putt", "topar", "par", "event", "course", "type"];
  function parseRoundSheets(sheets, skip, colmap) {
    if (colmap && colmap.kind === "rounds") {
      const s = sheets.find(x => x.n === colmap.sheet); if (!s) return null;
      const head = (s.rows[colmap.head] || []).map(norm), c = {};
      Object.keys(RCOL).forEach(k => (c[k] = -1));
      Object.entries(colmap.cols || {}).forEach(([k, v]) => { if (v != null && v >= 0) c[k] = v; });
      return parseRoundAt(s, colmap.head, head, c);
    }
    let best = null;
    for (const s of sheets) {
      if (s === skip) continue;
      for (let i = 0; i < Math.min(s.rows.length, 25); i++) {
        const head = (s.rows[i] || []).map(norm);
        if (head.some(x => x === "hoyo" || x === "hole")) break;
        if (head.filter(Boolean).length < 2) continue;
        const c = inferRoundCols(s.rows, i, roundColsOf(head));
        if (c.date < 0 || (c.score < 0 && c.topar < 0)) continue;
        /* junto a un hoyo a hoyo solo interesa una hoja que añada estadísticas */
        if (skip && c.putts < 0 && c.fw < 0 && c.gir < 0 && c.birdies < 0) continue;
        const R = parseRoundAt(s, i, head, c);
        if (!R || R.rows.length < 2) continue;
        /* se queda con la hoja que más datos trae por vuelta (no con la primera que encuentra) */
        /* gana la fila de cabecera (y la hoja) con más columnas reconocidas por su nombre */
        const sc = STATK.filter(k => c[k] >= 0).length * 100 - (c._inf || []).length * 50 + R.rows.length;
        if (!best || sc > best.sc) best = { ...R, sc };
      }
    }
    return best;
  }
  function parseRoundAt(s, i, head, c) {
    {
      {
        const body = s.rows.slice(i + 1).filter(r => r && parseDate(r[c.date]) && (numx(r[c.score]) != null || numx(r[c.topar]) != null));
        if (!body.length) return null;
        /* ¿recuento o porcentaje? cabecera con % o algún valor mayor que 18 */
        const isPct = k => c[k] >= 0 && (/%|pct|acc|accuracy/.test(head[c[k]]) || body.some(r => (numx(r[c[k]]) || 0) > 18));
        const pct = { gir: isPct("gir"), fw: isPct("fw") };
        /* porcentajes guardados como fracción (0,72 = 72 %) */
        const frac = k => c[k] >= 0 && body.every(r => { const v = numx(r[c[k]]); return v == null || (v >= 0 && v <= 1); });
        const mul = { gir: pct.gir && frac("gir") ? 100 : 1, fw: pct.fw && frac("fw") ? 100 : 1 };
        const out = body.map(r => {
          const g = k => (c[k] >= 0 ? numx(r[c[k]]) : null), tx = k => (c[k] >= 0 && r[c[k]] != null && String(r[c[k]]).trim() ? String(r[c[k]]).trim() : null);
          let score = g("score"), tp = g("topar"), par = g("par");
          if (score != null && Math.abs(score) < 30 && tp == null) { tp = score; score = null; }
          if (score != null && tp != null && par == null) par = score - tp;
          if (score != null && par != null && tp == null) tp = score - par;
          const scrV = g("scr");
          /* «Torneo X - R2»: nombre del torneo y número de vuelta en la misma celda */
          let ev = tx("event"), co = tx("course"), rnd = null;
          const lab = splitLabel(ev || co);
          if (lab) { ev = lab.event; rnd = lab.rnd; if (!tx("event")) co = null; }
          const ty = tx("type") || (/(qualif|clasif|qualy)/i.test(ev || co || "") ? "Qualifying" : null);
          const sg = c.sg_tot >= 0 || c.sg_putt >= 0 ? { tot: g("sg_tot"), ott: g("sg_ott"), app: g("sg_app"), arg: g("sg_arg"), putt: g("sg_putt"), rec: g("sg_rec") } : null;
          if (sg && sg.tot == null && [sg.ott, sg.app, sg.arg, sg.putt].every(v => v != null)) sg.tot = sg.ott + sg.app + sg.arg + sg.putt + (sg.rec || 0);
          return { date: parseDate(r[c.date]), course: co, event: ev, rnd, type: ty, score, par, tp, holes: g("holes"),
            putts: g("putts"), onep: g("onep"), threep: g("threep"), birdies: g("birdies"), eagles: g("eagles"), pars: g("pars"), bogeys: g("bogeys"), dbl: g("dbl"), triples: g("triples"), pen: g("pen"),
            gir: pct.gir ? null : g("gir"), girPct: pct.gir && g("gir") != null ? round(g("gir") * mul.gir, 2) : null, fw: pct.fw ? null : g("fw"), fwPct: pct.fw && g("fw") != null ? round(g("fw") * mul.fw, 2) : null,
            scr: scrV == null ? null : scrV > 1 ? scrV / 100 : scrV, sg, used: false };
        });
        return { sheet: s, rows: out, cols: Object.keys(c).filter(k => k[0] !== "_" && c[k] >= 0), under: c.under >= 0 && c.birdies === c.under,
          inferred: c._inf || [], colmap: { kind: "rounds", sheet: s.n, head: i, sig: sigOf(s, i), cols: Object.fromEntries(Object.entries(c).filter(([k, v]) => k[0] !== "_" && v >= 0)) } };
      }
    }
  }
  /* firma de una estructura: nombre de la hoja + cabecera. Sirve para reconocer el mismo formato otra vez */
  function sigOf(s, i) { return norm(s.n) + "|" + ((s.rows[i] || []).map(norm).filter(Boolean).join("¦")); }
  function withMap(parsed, sheets, cm) { if (cm) parsed.colmap = { ...cm, manual: !!cm.manual }; parsed.inspect = inspectSheets(sheets); return parsed; }
  /* hoyo a hoyo sin nombres reconocibles: hoyo = 1…18, par = 3-5, golpes = cerca del par (los putts quedan ~2 por debajo) */
  function findHolesByContent(rows) {
    let best = null;
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const head = rows[i] || [];
      if (head.filter(x => typeof x === "string" && x.trim()).length < 2) continue;
      const body = rows.slice(i + 1, i + 400).filter(Boolean);
      if (body.length < 9) continue;
      const width = Math.max(0, ...body.map(r => r.length));
      const ints = j => body.map(r => num(r[j]));
      const ci = colIndex(head), inf = [];
      const fit = (j, ok) => { const v = ints(j).filter(x => x != null); return v.length >= 9 && v.filter(ok).length >= v.length * 0.95 ? v : null; };
      if (ci.par == null) for (let j = 0; j < width; j++) { const v = fit(j, x => Number.isInteger(x) && x >= 3 && x <= 5); if (v && new Set(v).size >= 2) { ci.par = j; inf.push("par"); break; } }
      if (ci.hole == null) for (let j = 0; j < width; j++) { if (j === ci.par) continue; const v = fit(j, x => Number.isInteger(x) && x >= 1 && x <= 18); if (v && new Set(v).size >= 9) { ci.hole = j; inf.push("hole"); break; } }
      if (ci.par == null || ci.hole == null) continue;
      if (ci.score == null) {
        let bj = -1, bd = 9;
        for (let j = 0; j < width; j++) {
          if (j === ci.par || j === ci.hole || Object.values(ci).includes(j) && j !== ci.score) continue;
          const pairs = body.map(r => [num(r[j]), num(r[ci.par])]).filter(([a, b]) => a != null && b != null);
          if (pairs.length < 9 || pairs.some(([a]) => !Number.isInteger(a) || a < 1 || a > 15)) continue;
          const d = pairs.reduce((t, [a, b]) => t + a - b, 0) / pairs.length;
          if (d >= -0.7 && d <= 3 && Math.abs(d - 0.8) < bd) { bd = Math.abs(d - 0.8); bj = j; }
        }
        if (bj < 0) continue;
        ci.score = bj; inf.push("score");
      }
      const named = Object.keys(ci).length;
      if (!best || named > best.named) best = { i, ci, inf, named };
    }
    return best;
  }
  /* lo que se enseña para elegir columnas a mano: cada hoja, su cabecera y unas filas de ejemplo */
  function inspectSheets(sheets) {
    return sheets.map(s => {
      let hi = 0, bestN = -1;
      for (let i = 0; i < Math.min(s.rows.length, 25); i++) {
        const r = s.rows[i] || [], strs = r.filter(x => typeof x === "string" && x.trim() && x.length < 40).length, next = s.rows.slice(i + 1, i + 4).filter(x => x && x.some(v => typeof v === "number" || v instanceof Date)).length;
        const sc = strs * 2 + next * 3;
        if (strs >= 2 && sc > bestN) { bestN = sc; hi = i; }
      }
      const head = s.rows[hi] || [], body = s.rows.slice(hi + 1).filter(r => r && r.some(v => v != null && v !== ""));
      const width = Math.max(head.length, ...body.slice(0, 30).map(r => r.length), 0);
      const show = v => v == null ? "" : v instanceof Date ? iso(v) : typeof v === "number" ? String(round(v, 3)) : String(v).slice(0, 28);
      const cols = Array.from({ length: Math.min(width, 40) }, (_, j) => ({ j, name: head[j] != null && String(head[j]).trim() ? String(head[j]).trim().slice(0, 40) : `Columna ${XLcol(j)}`, ex: body.slice(0, 40).map(r => show(r[j])).filter(Boolean).slice(0, 3) }));
      const rc = inferRoundCols(s.rows, hi, roundColsOf(head.map(norm))), hc = findHolesByContent(s.rows);
      return { n: s.n, head: hi, rows: body.length, cols, guess: { rounds: Object.fromEntries(Object.entries(rc).filter(([k, v]) => k[0] !== "_" && v >= 0)), holes: hc && hc.i === hi ? hc.ci : colIndex(head) } };
    }).filter(x => x.rows >= 2 && x.cols.length >= 2);
  }
  const XLcol = j => (j >= 26 ? String.fromCharCode(64 + Math.floor(j / 26)) : "") + String.fromCharCode(65 + (j % 26));
  /* tablas «estadística / valor» de los resúmenes (se enseñan tal cual, no se recalculan) */
  function parseExtras(sheets, skip) {
    const out = [];
    for (const s of sheets) {
      if (skip.includes(s)) continue;
      for (let i = 0; i < Math.min(s.rows.length, 10); i++) {
        const head = (s.rows[i] || []).map(norm);
        const ki = head.findIndex(x => /^(metric|metrica|estadistica|stat|statistic|variable|concepto|dato)$/.test(x)), vi = head.findIndex(x => /^(value|valor|amanda|jugadora|player value)$/.test(x));
        if (ki < 0 || vi < 0) continue;
        const ni = head.findIndex(x => /^(note|nota|unit|unidad|unit \/ scope|direccion|reading)$/.test(x));
        const rows = [];
        for (let j = i + 1; j < s.rows.length && rows.length < 80; j++) {
          const r = s.rows[j] || [];
          const k = r[ki] == null ? "" : String(r[ki]).trim(), v = r[vi];
          if (!k || v == null || v === "" || /^(legend|leyenda|nota|note|sources?|fuentes?)$/i.test(k)) continue;
          if (typeof v === "string" && v.length > 60) continue;
          rows.push([k, typeof v === "number" ? round(v, 3) : String(v).trim(), ni >= 0 && r[ni] != null ? String(r[ni]).slice(0, 60) : ""]);
        }
        if (rows.length) out.push({ sheet: s.n, rows });
        break;
      }
    }
    return out;
  }

  function parseWorkbook(XLSX, wb, fileName, opts = {}) {
    const warnings = [], info = [];
    const sheets = wb.SheetNames.map(n => ({ n, rows: sheetRows(XLSX, wb.Sheets[n]) }));
    const byName = re => sheets.find(s => re.test(norm(s.n)));

    /* 1. Detalle hoyo a hoyo: es la base de todo */
    let hs = null, hh = null;
    /* columnas elegidas a mano (ahora o en un Excel anterior con la misma estructura) */
    let cm = opts.colmap ? { ...opts.colmap, manual: true } : null;
    if (cm) { const s0 = sheets.find(x => x.n === cm.sheet); if (!s0) throw new Error(`No existe la hoja «${cm.sheet}».`); cm.sig = sigOf(s0, cm.head); info.push("Columnas leídas como se indicaron a mano."); }
    if (!cm) for (const k of opts.knownMaps || []) { const s = sheets.find(x => x.n === k.sheet); if (s && sigOf(s, k.head) === k.sig) { cm = { ...k, manual: true }; info.push(`Mismo formato que un Excel anterior: se leen las columnas como se indicaron entonces.`); break; } }
    if (cm && cm.kind === "rounds") return withMap(parseRoundsOnly(sheets, fileName, opts, warnings, info, cm), sheets, cm);
    if (cm && cm.kind === "holes") {
      hs = sheets.find(x => x.n === cm.sheet);
      if (hs) { const ci = colIndex(hs.rows[cm.head] || []); ["hole", "par", "score", "date", "event", "course", "round", "type", "putts", "gir", "fw", "pen"].forEach(k => delete ci[k]); Object.entries(cm.cols || {}).forEach(([k, v]) => { if (v != null && v >= 0) ci[k] = v; else delete ci[k]; }); hh = { i: cm.head, ci }; }
    }
    const pref = sheets.slice().sort((a, b) => (/(hole|hoyo)/.test(norm(b.n)) ? 1 : 0) - (/(hole|hoyo)/.test(norm(a.n)) ? 1 : 0));
    if (!hs) for (const s of pref) {
      const h = findHeader(s.rows, ["hole", "par", "score"]) || findHolesByContent(s.rows);
      if (h) { hs = s; hh = h; break; }
    }
    if (!hs) {
      try { return withMap(parseRoundsOnly(sheets, fileName, opts, warnings, info, null), sheets, null); }
      catch (e) { const err = new Error(e.message); err.code = "NEEDS_MAP"; err.inspect = inspectSheets(sheets); throw err; }
    }
    if (hh.inf && hh.inf.length) info.push(`Columnas reconocidas por su contenido en «${hs.n}»: ${hh.inf.map(k => ({ hole: "hoyo", par: "par", score: "golpes" })[k]).join(", ")}.`);
    info.push(`Detalle hoyo a hoyo leído de la pestaña «${hs.n}».`);
    const usedMap = cm && cm.kind === "holes" ? cm : { kind: "holes", sheet: hs.n, head: hh.i, sig: sigOf(hs, hh.i), cols: Object.fromEntries(Object.entries(hh.ci).filter(([, v]) => v != null)) };
    const ci = hh.ci;
    const cell = (r, k) => ci[k] == null ? null : r[ci[k]];
    const holes = [];
    let skipped = 0, errs = 0;
    for (let i = hh.i + 1; i < hs.rows.length; i++) {
      const r = hs.rows[i] || [];
      const hole = num(cell(r, "hole")), par = num(cell(r, "par")), sc = num(cell(r, "score"));
      if (r.some(isErr)) errs++;
      if (hole == null || par == null || sc == null) { if (r.some(v => v != null && v !== "")) skipped++; continue; }
      if (hole < 1 || hole > 18 || par < 3 || par > 6 || sc < 1 || sc > 15) { skipped++; continue; }
      const code = k => { const v = num(cell(r, k)); return v == null ? null : v; };
      holes.push({
        rowDate: cell(r, "date"), type: cell(r, "type"), event: cell(r, "event") || cell(r, "course"), rnd: num(cell(r, "round")),
        h: hole, par, sc,
        gir: yesno(cell(r, "gir")) ?? girFromText(cell(r, "land")), fw: par === 3 ? null : fwFromText(cell(r, "fw")),
        lie: lieFromText(cell(r, "lie")), band: bandFromText(cell(r, "land")),
        putts: num(cell(r, "putts")), prox: num(cell(r, "prox")), pen: num(cell(r, "pen")) || 0,
        seq: cell(r, "seq") ? String(cell(r, "seq")).slice(0, 160) : null,
        codes: ci.c_tee != null || ci.c_dec != null ? { tee: code("c_tee"), app: code("c_app"), p5: code("c_p5"), wedge: code("c_wedge"), bunker: code("c_bunker"), putt1: code("c_putt1"), putt2: code("c_putt2"), dec: code("c_dec"), com: code("c_com") } : null,
      });
    }
    if (!holes.length) throw new Error("La hoja de hoyos no tiene filas válidas (cada fila necesita hoyo, par y golpes).");
    if (skipped) warnings.push(`${skipped} fila${skipped > 1 ? "s" : ""} de la hoja de hoyos sin datos válidos de hoyo, par o golpes: no se ${skipped > 1 ? "han" : "ha"} usado.`);
    if (errs) warnings.push(`La hoja de hoyos tiene ${errs} fila${errs > 1 ? "s" : ""} con celdas de error de Excel (#ERROR!, #REF!…); se ignoran esas celdas.`);

    /* 2. Agrupa en vueltas: cambia la vuelta si cambia fecha/torneo/vuelta o el hoyo vuelve a empezar */
    const rounds = [];
    let cur = null, prevH = 0;
    for (const h of holes) {
      const evRaw = h.event == null ? "" : String(h.event);
      const partialTag = /\(vuelta parcial\)/i.test(evRaw);
      const key = [h.rowDate instanceof Date ? iso(h.rowDate) : String(h.rowDate ?? ""), evRaw.replace(/\s*\(vuelta parcial\)\s*/i, "").trim(), h.rnd ?? "", norm(h.type)].join("|");
      if (!cur || key !== cur.key || h.h <= prevH) {
        cur = { key, rowDate: h.rowDate, typeRaw: h.type, event: evRaw.replace(/\s*\(vuelta parcial\)\s*/i, "").trim(), rnd: h.rnd, partialTag, holes: [] };
        rounds.push(cur);
      }
      if (cur.holes.some(x => x.h === h.h)) warnings.push(`Hoyo ${h.h} repetido en una vuelta (${cur.event || cur.rowDate}); se mantiene el primero.`);
      else cur.holes.push(h);
      prevH = h.h;
    }

    /* 3. Detalle por vuelta (fechas, nombre, tipo, strokes gained) si existe */
    let rs = null, rh = null;
    for (const s of sheets) {
      if (s === hs) continue;
      const h = findHeader(s.rows, ["score", "par"]);
      if (h && h.ci.hole == null) { rs = s; rh = h; break; }
    }
    const meta = [];
    if (rs) {
      const head = rs.rows[rh.i].map(norm);
      const at = k => head.indexOf(k);
      const idx = {
        date: head.findIndex(x => x === "date" || x === "fecha"), name: head.findIndex(x => x === "round" || x === "ronda" || x === "campo"),
        event: head.findIndex(x => x === "torneo" || x === "tournament"), dates: head.findIndex(x => /^fechas/.test(x)),
        rnd: head.findIndex(x => x === "vuelta"), type: head.findIndex(x => x === "type" || x === "tipo"),
        score: head.findIndex(x => x === "score" || x === "golpes"), par: at("par"),
        sg_ott: head.findIndex(x => /^sg.*(drive|tee|salida)/.test(x)), sg_app: head.findIndex(x => /^sg.*(approach|aprox)/.test(x)),
        sg_arg: head.findIndex(x => /^sg.*(short|corto|around)/.test(x)), sg_putt: head.findIndex(x => /^sg.*putt/.test(x)), sg_tot: head.findIndex(x => /^sg.*(total)/.test(x)),
      };
      for (let i = rh.i + 1; i < rs.rows.length; i++) {
        const r = rs.rows[i] || [];
        const sc = num(r[idx.score]), par = num(r[idx.par]);
        if (sc == null || par == null) continue;
        const g = k => idx[k] >= 0 ? r[idx[k]] : null;
        const sg = idx.sg_tot >= 0 ? { tot: num(g("sg_tot")), ott: num(g("sg_ott")), app: num(g("sg_app")), arg: num(g("sg_arg")), putt: num(g("sg_putt")) } : null;
        meta.push({ date: parseDate(g("date")), name: g("name") ? String(g("name")) : null, event: g("event") ? String(g("event")) : null, dates: g("dates"), rnd: num(g("rnd")), type: g("type"), score: sc, par, sg, used: false });
      }
      info.push(`Datos por vuelta leídos de «${rs.n}» (${meta.length} filas).`);
    }

    /* 3b. Estadísticas por vuelta (calles, putts, 1-putts, 3-putts, penalidades…) cuando no vienen hoyo a hoyo */
    const RS = parseRoundSheets(sheets, hs, null);
    const agg = RS ? RS.rows : [];
    if (agg.length) info.push(`Datos por vuelta (${RS.cols.filter(k => !["date", "course", "event", "type"].includes(k)).join(", ")}) leídos de «${RS.sheet.n}» (${agg.length} vueltas).`);

    /* 4. Une cada vuelta con su fila de «por vuelta» y fija fecha, torneo, número de vuelta y tipo */
    const out = [];
    let approxDates = 0, assumedType = 0;
    rounds.forEach((r, ix) => {
      const sc = sum(r.holes.map(h => h.sc)), par = sum(r.holes.map(h => h.par));
      const complete = r.holes.length === 18 && !r.partialTag;
      const rDate = parseDate(r.rowDate);
      let m = null;
      if (meta.length) {
        const cands = meta.filter(x => !x.used);
        m = cands.find(x => x.date && rDate && x.date === rDate && x.score === sc)
          || cands.find(x => x.event && r.event && norm(x.event) === norm(r.event) && x.rnd === r.rnd)
          || cands.find(x => x.date && rDate && x.date === rDate)
          || (complete ? cands.find(x => x.score === sc && x.par === par) : null);
        if (m) m.used = true;
      }
      let event = r.event, rnd = r.rnd;
      if (m && m.name && !event) {
        const mm = m.name.match(/^(.*?)\s*#\s*(\d+)\s*$/);
        if (mm) { event = mm[1].trim(); rnd = +mm[2]; } else event = m.name.trim();
      }
      if (m && m.event && !event) event = m.event;
      let date = rDate || (m && m.date) || null, approx = false;
      if (!date && m && m.dates) {
        const st = rangeStart(m.dates);
        if (st) { date = addDays(st, Math.max(0, (rnd || 1) - 1)); approx = true; approxDates++; }
      }
      let type = r.typeRaw ?? (m && m.type);
      type = norm(type);
      type = /qualif|clasif|quali/.test(type) ? "Clasificación" : /prac|entren|train|sim/.test(type) ? "Práctica" : /torn|tourn|compet|event|torneo/.test(type) ? "Torneo" : null;
      if (!type) { type = "Torneo"; assumedType++; }
      if (m && complete && (m.score !== sc || m.par !== par))
        warnings.push(`${event || date || "Vuelta " + (ix + 1)}${rnd ? " V" + rnd : ""}: la hoja por vuelta dice ${m.score} golpes (par ${m.par}) y los hoyos suman ${sc} (par ${par}); se usan los hoyos.`);
      const sg = m && m.sg && m.sg.tot != null ? m.sg : null;
      /* fila de estadísticas por vuelta: misma fecha y mismo score (sobre el par o en golpes) */
      let ag = null;
      if (agg.length && date) {
        const cand = agg.filter(a => !a.used && a.date === date && (a.holes == null || a.holes === r.holes.length));
        ag = cand.find(a => (a.tp != null && a.tp === sc - par) || (a.score != null && a.score === sc)) || (cand.length === 1 ? cand[0] : null);
        if (ag) ag.used = true;
      }
      out.push({ id: `${date || "s/f"}|${norm(event)}|${rnd || ""}|${sc}`, date, approxDate: approx, event: event || null, rnd: rnd || null, type, score: sc, par, complete, nHoles: r.holes.length, sg,
        agg: ag ? aggOf(ag) : null, holes: r.holes.map(h => ({ h: h.h, par: h.par, sc: h.sc, gir: h.gir, fw: h.fw, lie: h.lie, band: h.band, putts: h.putts, prox: h.prox, pen: h.pen, seq: h.seq, codes: h.codes })) });
    });
    /* vueltas que solo tienen totales en la hoja por vuelta: se guardan para greenes, calles, scrambling y putts */
    agg.filter(a => !a.used).forEach(a => {
      let type = norm(a.type); type = /qualif|clasif|quali/.test(type) ? "Clasificación" : /prac|entren|train|sim/.test(type) ? "Práctica" : "Torneo";
      out.push({ id: `${a.date}|solo-totales|${a.tp}`, date: a.date, approxDate: false, event: a.event || null, course: a.course, rnd: null, type, score: a.score, par: a.par || null, tp: a.tp, complete: false, aggOnly: true, nHoles: a.holes || 18, sg: null, holes: [], agg: aggOf(a) });
      a.used = "solo";
    });
    /* vueltas sin nombre de torneo: se nombran con el calendario de la jugadora (resultados de la web) o por tipo y fechas */
    const unnamed = out.filter(r => !r.event).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    if (unnamed.length) {
      const cal = (opts.calendar || []).filter(e => e.a);
      const MESA = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
      const fd = d => `${+d.slice(8)} ${MESA[+d.slice(5, 7) - 1]}`;
      let grp = [], named = 0;
      const flush = () => {
        if (!grp.length) return;
        const a = grp[0].date, b = grp[grp.length - 1].date;
        const hit = a ? cal.find(e => a >= addDays(e.a, -1) && a <= addDays(e.b || e.a, 1)) : null;
        const when = a ? (a === b ? fd(a) : `${fd(a)}–${fd(b)}`) : "sin fecha";
        const label = hit ? hit.n : grp[0].course ? `${grp[0].type === "Torneo" ? "" : grp[0].type + " · "}${grp[0].course} (${when})` : `${grp[0].type === "Torneo" ? "Torneo" : grp[0].type} ${when}`;
        if (hit) named++;
        grp.forEach((r, i) => { r.event = label; if (!r.rnd) r.rnd = grp.length > 1 ? i + 1 : null; r.id = `${r.date || "s/f"}|${norm(r.event)}|${r.rnd || ""}|${r.score}`; });
        grp = [];
      };
      unnamed.forEach(r => {
        const last = grp[grp.length - 1];
        if (last && (last.type !== r.type || (last.course || "") !== (r.course || "") || !r.date || !last.date || (new Date(r.date) - new Date(last.date)) / 86400000 > 1)) flush();
        grp.push(r);
      });
      flush();
      info.push(`El Excel no trae el nombre de los torneos: ${named ? `${named} se han nombrado con su calendario de la web y el resto` : "se han nombrado"} por tipo y fechas.`);
    }
    const aggUsed = agg.filter(a => a.used === true).length, aggLeft = agg.filter(a => a.used === "solo");
    if (agg.length) {
      info.push(`${aggUsed} vueltas con calles, putts y penalidades de la hoja por vuelta (el detalle por hoyo no los trae).`);
      if (aggLeft.length) warnings.push(`${aggLeft.length} vuelta${aggLeft.length > 1 ? "s" : ""} solo con totales, sin hoyo a hoyo (${aggLeft.map(a => a.date).join(", ")}): cuenta${aggLeft.length > 1 ? "n" : ""} en greenes, calles, scrambling y putts, pero no en el score medio ni en los datos por hoyo.`);
    }
    /* mismo torneo escrito de dos maneras en días seguidos (p. ej. «Windy City Classic» y «Windy City Collegiate») */
    const firstWord = e => (norm(e).match(/[a-z0-9]{3,}/) || [""])[0];
    const tor = out.filter(r => r.type === "Torneo" && r.date).sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < tor.length; i++) {
      const a = tor[i - 1], b = tor[i];
      const gap = (new Date(b.date) - new Date(a.date)) / 86400000;
      if (a.event !== b.event && gap <= 3 && firstWord(a.event) && firstWord(a.event) === firstWord(b.event) && (!a.rnd || !b.rnd || b.rnd > a.rnd)) {
        info.push(`«${b.event}» se une a «${a.event}»: es el mismo torneo escrito de otra forma.`);
        b.event = a.event; b.id = `${b.date}|${norm(b.event)}|${b.rnd || ""}|${b.score}`;
      }
    }
    const incomplete = out.filter(r => !r.complete);
    incomplete.filter(r => !r.aggOnly).forEach(r => warnings.push(r.nHoles === 9 ? `${r.event}${r.rnd ? " V" + r.rnd : ""}: vuelta de 9 hoyos. Cuenta en greenes, calles, scrambling y putts, pero no en el score medio.` : `${r.event}${r.rnd ? " V" + r.rnd : ""}: vuelta incompleta (${r.nHoles} hoyos). Se guarda pero no entra en las medias.`));
    if (approxDates) warnings.push(`${approxDates} vuelta${approxDates > 1 ? "s" : ""} sin fecha propia: se ha puesto la del torneo (día 1, 2, 3…), así que es aproximada.`);
    if (assumedType) warnings.push(`El Excel no dice si las vueltas son de torneo o de práctica en ${assumedType} caso${assumedType > 1 ? "s" : ""}: se cuentan como torneo.`);
    const unused = meta.filter(x => !x.used).length;
    if (meta.length && unused) info.push(`${unused} fila${unused > 1 ? "s" : ""} de la hoja por vuelta sin hoyos detrás (vueltas no anotadas): no se usan.`);

    /* 5. Resumen del Excel: no se usa para nada, pero se comprueba contra lo recalculado */
    const summ = byName(/^(summary|resumen)/);
    const summaryVals = [];
    let title = null;
    if (summ) {
      for (const r of summ.rows) {
        if (!r || r[0] == null) continue;
        if (!title && typeof r[0] === "string" && r[1] == null && r[0].length > 8) title = r[0].trim();
        if (r[1] != null) summaryVals.push([String(r[0]), r[1]]);
        for (let c = 1; c < r.length; c++) if (isErr(r[c])) warnings.push(`La pestaña «${summ.n}» tiene un error de Excel en «${r[0]}» (${String(r[c]).trim()}). No se usa: ese dato se recalcula desde los hoyos.`);
      }
    }
    const codes = holes.some(h => h.codes);
    const sgAny = out.some(r => r.sg);
    const allText = (title || "") + " " + sheets.map(s => s.rows.slice(0, 40).flat().filter(x => typeof x === "string").join(" ")).join(" ");
    const source = /circles/i.test(allText) || sgAny ? "Circles" : /gameforge/i.test(allText) ? "GameForge" : /arccos/i.test(allText) ? "Arccos" : /upgame/i.test(allText) ? "Upgame" : /shot ?scope/i.test(allText) ? "Shot Scope" : codes ? "Libro de estadísticas" : "Excel";
    const extras = parseExtras(sheets, [hs, RS && RS.sheet].filter(Boolean));
    return { source, title, fileName, rounds: out, warnings, info, summaryVals, extras, sgRef: sgRefOf(source, allText), sheets: sheets.map(s => s.n), colmap: usedMap, inspect: inspectSheets(sheets) };
  }
  const sgRefOf = (source, txt) => source === "Circles" ? "la referencia «Female Pro Ready» de Circles" : /sg benchmark:?\s*lpga|lpga benchmark/i.test(txt) ? "la LPGA (referencia de su perfil en " + source + ")" : "la referencia de " + source;
  /* recuentos de una fila «por vuelta» (los porcentajes se pasan a recuentos cuando el número de hoyos lo permite) */
  function aggOf(a) {
    return { fw: a.fw, fwPct: a.fwPct, putts: a.putts, onep: a.onep, threep: a.threep, pen: a.pen, gir: a.gir != null ? a.gir : a.girPct != null ? Math.round((a.girPct * (a.holes || 18)) / 100) : null, scr: a.scr,
      birdies: a.birdies, eagles: a.eagles, pars: a.pars, bogeys: a.bogeys, dbl: a.dbl, triples: a.triples };
  }
  /* de un porcentaje de calles (46,2 %) al recuento: busca cuántas salidas (n) dan un número entero */
  function fwCount(pct, guess) {
    if (pct == null) return null;
    let best = null;
    for (let n = Math.max(1, guess - 4); n <= guess + 2; n++) { const v = (pct * n) / 100, e = Math.abs(v - Math.round(v)); if (e < 0.06 && (!best || Math.abs(n - guess) < Math.abs(best.n - guess))) best = { n, k: Math.round(v) }; }
    return best || { n: guess, k: Math.round((pct * guess) / 100) };
  }

  /* Excel sin hoyo a hoyo: cada vuelta con sus totales (score, putts, birdies, % de greenes, calles, scrambling, SG) */
  function parseRoundsOnly(sheets, fileName, opts, warnings, info, cm) {
    const RS = parseRoundSheets(sheets, null, cm);
    if (!RS || !RS.rows.length) throw new Error("No encuentro ni el detalle hoyo a hoyo (columnas Hoyo, Par y Golpes) ni una hoja con los datos de cada vuelta (fecha y score). Sin uno de los dos no se puede hacer el informe.");
    info.push(`El Excel no trae hoyo a hoyo: se usan los datos de cada vuelta de «${RS.sheet.n}» (${RS.rows.length} vueltas: ${RS.cols.filter(k => !["date", "course", "event", "type"].includes(k)).join(", ")}).`);
    if (RS.inferred.length) info.push(`Columnas reconocidas por su contenido: ${RS.inferred.map(k => ({ date: "fecha", score: "score" })[k]).join(", ")}.`);
    const out = [];
    let inconsistent = 0, assumed = 0;
    if (RS.under) info.push("«Holes under par» del Excel se cuenta como birdies o mejor (el Excel no separa birdies de eagles).");
    /* vueltas sin «R1/R2» con la misma fecha que un torneo que sí las tiene: son de ese torneo (p. ej. una vuelta guardada con el nombre del campo) */
    let adopted = 0;
    RS.rows.forEach(a => {
      if (a.rnd != null || !a.date) return;
      const mates = RS.rows.filter(b => b.rnd != null && b.date === a.date && b.event);
      const evs = [...new Set(mates.map(b => b.event))];
      if (evs.length !== 1) return;
      a.event = evs[0]; a.rnd = Math.max(...RS.rows.filter(b => b.event === evs[0] && b.rnd != null).map(b => b.rnd)) + 1; a.type = a.type || mates[0].type; a.adopted = true; adopted++;
    });
    if (adopted) info.push(`${adopted} vuelta${adopted > 1 ? "s" : ""} sin número de ronda con la misma fecha que un torneo: se ${adopted > 1 ? "han" : "ha"} sumado a ese torneo como la vuelta siguiente.`);
    RS.rows.forEach(a => {
      if (a.tp == null && a.score == null) return;
      let type = norm(a.type); type = /qualif|clasif|quali/.test(type) ? "Clasificación" : /prac|entren|train|sim/.test(type) ? "Práctica" : /torn|tourn|compet|event/.test(type) ? "Torneo" : null;
      let tAss = false;
      if (!type) { type = "Torneo"; tAss = true; }
      const nh = a.holes || 18, ag = aggOf(a);
      /* birdies, bogeys y dobles tienen que cuadrar con el resultado: si no cuadran, lo que sobra son eagles o triples */
      if (a.tp != null && ag.birdies != null && ag.bogeys != null && ag.dbl != null) {
        const ex = a.tp - (-(ag.birdies) - 2 * (ag.eagles || 0) + ag.bogeys + 2 * ag.dbl + 3 * (ag.triples || 0));
        if (ex > 0 && ag.triples == null) { ag.dblPlusExtra = ex; ag.triplesInf = Math.min(ex, 2); }
        else if (ex < 0 && ag.eagles == null) ag.eaglesInf = Math.min(-ex, 3);
        else if (ex !== 0) inconsistent++;
      }
      out.push({ id: `${a.date}|${norm(a.course || a.event || "")}|${a.tp}|${a.score}`, date: a.date, approxDate: false, event: a.event, course: a.course, rnd: a.rnd, xrnd: a.rnd, type, tAss,
        score: a.score, par: a.par, tp: a.tp != null ? a.tp : a.par != null && a.score != null ? a.score - a.par : null, complete: nh === 18, roundOnly: true, nHoles: nh, sg: a.sg && a.sg.tot != null ? a.sg : null, holes: [], agg: ag });
    });
    out.sort((x, y) => (x.date || "").localeCompare(y.date || "") || (x.xrnd || 0) - (y.xrnd || 0));
    /* las vueltas de un mismo torneo van juntas aunque haya días entre medias */
    const firstOf = {}; out.forEach(r => { if (r.event && r.xrnd != null && !(r.event in firstOf)) firstOf[r.event] = r.date; });
    out.sort((x, y) => ((x.event in firstOf && x.xrnd != null ? firstOf[x.event] : x.date) || "").localeCompare((y.event in firstOf && y.xrnd != null ? firstOf[y.event] : y.date) || "") || (x.event || "").localeCompare(y.event || "") || (x.xrnd || 0) - (y.xrnd || 0) || (x.date || "").localeCompare(y.date || ""));
    /* nombres: calendario de la web o campo y fechas */
    const cal = (opts.calendar || []).filter(e => e.a);
    const MESA = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const fd = d => `${+d.slice(8)} ${MESA[+d.slice(5, 7) - 1]}`;
    let grp = [], named = 0, redated = 0, parCal = 0;
    const STOP = new Set(["invitational", "collegiate", "classic", "open", "women", "womens", "golf", "club", "championship", "championships", "fall", "spring", "intercollegiate", "tournament", "torneo", "the", "and", "university", "college", "cup", "trophy", "memorial", "country"]);
    const toks = t => new Set(norm(t).replace(/[^a-z0-9 ]/g, " ").split(" ").filter(w => w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)));
    const dGap = (x, y) => Math.abs(new Date(x) - new Date(y)) / 86400000;
    const flush = () => {
      if (!grp.length) return;
      const a = grp[0].date, b = grp[grp.length - 1].date, when = a === b ? fd(a) : `${fd(a)}–${fd(b)}`;
      let hit = null;
      if (grp[0].type === "Torneo" && a) {
        /* 1.º por nombre (palabras en común y fechas cercanas), 2.º por fechas */
        const tk = toks([grp[0].event, grp[0].course].filter(Boolean).join(" "));
        if (tk.size) hit = cal.find(e => dGap(a, e.a) <= 14 && [...toks(e.n + " " + (e.loc || ""))].some(w => tk.has(w)));
        if (!hit && !grp[0].event) hit = cal.find(e => a >= addDays(e.a, -1) && a <= addDays(e.b || e.a, 1));
      }
      const label = hit ? hit.n : grp[0].event || `${grp[0].type === "Torneo" ? "" : grp[0].type + " · "}${grp[0].course || "Vuelta"} (${when})`;
      if (hit) named++;
      const shared = grp.length > 1 && grp.every(r => r.date === a);
      grp.forEach((r, i) => {
        /* sin par en el Excel: el del torneo del calendario, que es real */
        if (r.tp == null && r.par == null && hit && hit.par) { r.par = hit.par; r.tp = r.score - r.par; parCal++; }
        r.event = label; r.rnd = grp.length > 1 ? (r.xrnd || i + 1) : null;
        /* fechas: si el Excel pone la misma fecha a todas las vueltas o cae fuera del torneo, se usan las del calendario */
        if (hit && r.date && (shared || r.date < hit.a || r.date > (hit.b || hit.a))) { const nd = addDays(hit.a, (r.rnd || 1) - 1); r.date = hit.b && nd > hit.b ? hit.b : nd; r.approxDate = true; redated++; }
        if (r.tAss && !hit) assumed++;
        r.id = `${r.date}|${norm(r.event)}|${r.rnd || ""}|${r.score ?? r.tp}`; delete r.xrnd; delete r.tAss;
      });
      grp = [];
    };
    out.forEach(r => { const last = grp[grp.length - 1]; if (last && (last.type !== r.type || (last.event || "") !== (r.event || "") || (!r.event && ((last.course || "") !== (r.course || "") || (new Date(r.date) - new Date(last.date)) / 86400000 > 2)))) flush(); grp.push(r); });
    flush();
    out.sort((x, y) => (x.date || "").localeCompare(y.date || "") || (x.rnd || 0) - (y.rnd || 0));
    if (named) info.push(`${named} torneo${named > 1 ? "s" : ""} con el nombre del calendario de la web; el resto, como los nombra el Excel.`);
    if (parCal) info.push(`${parCal} vuelta${parCal > 1 ? "s" : ""} sin par en el Excel: se usa el par del torneo según el calendario de la web.`);
    const noPar = out.filter(r => r.tp == null && r.score != null);
    if (noPar.length) {
      const pd = +((cm && cm.parDefault) || opts.parDefault || 72);
      noPar.forEach(r => { r.par = pd; r.tp = r.score - pd; r.parAssumed = true; });
      warnings.push(`El Excel no trae el par en ${noPar.length} vuelta${noPar.length > 1 ? "s" : ""}: se ha tomado par ${pd}. Si el campo tiene otro par, cámbialo en «Corregir columnas».`);
    }
    if (redated) info.push(`${redated} vuelta${redated > 1 ? "s" : ""} con la fecha del calendario del torneo: en el Excel todas las vueltas de un torneo tenían la misma fecha o caían fuera de los días del torneo.`);
    warnings.push("Este Excel no trae hoyo a hoyo: no hay medias por par 3, 4 y 5 por vuelta, rachas ni datos con/sin green. Lo que sí trae el resumen del Excel aparece tal cual en «Otros datos del Excel».");
    if (assumed) warnings.push(`El Excel no dice el tipo en ${assumed} vuelta${assumed > 1 ? "s" : ""}: se cuentan como torneo.`);
    if (inconsistent) warnings.push(`${inconsistent} vuelta${inconsistent > 1 ? "s" : ""} donde birdies, bogeys y dobles no suman el resultado: se usan tal cual.`);
    const inf = out.filter(r => r.agg.triplesInf || r.agg.eaglesInf).length;
    if (inf) info.push(`${inf} vuelta${inf > 1 ? "s" : ""} donde birdies, bogeys y dobles no explican todo el resultado: la diferencia se ha contado como eagle o triple bogey.`);
    const summ = sheets.find(s => /^(summary|resumen)/.test(norm(s.n)));
    const summaryVals = []; let title = null;
    if (summ) for (const r of summ.rows) {
      if (!r || r[0] == null) continue;
      if (!title && typeof r[0] === "string" && r[0].length > 3 && (r[1] == null || (typeof r[1] === "string" && r[1].length > 15)) && !/^(metric|metrica)/i.test(r[0])) title = [r[0], r[1]].filter(Boolean).join(" - ").trim();
      if (r[1] != null && r[1] !== "") summaryVals.push([String(r[0]), r[1]]);
    }
    const allText = (title || "") + " " + sheets.map(s => s.rows.slice(0, 40).flat().filter(x => typeof x === "string").join(" ")).join(" ");
    const source = /decade/i.test(allText) ? "DECADE" : /circles/i.test(allText) ? "Circles" : /gameforge/i.test(allText) ? "GameForge" : /arccos/i.test(allText) ? "Arccos" : /upgame/i.test(allText) ? "Upgame" : /shot ?scope/i.test(allText) ? "Shot Scope" : "Excel";
    const extras = parseExtras(sheets, [RS.sheet]);
    return { source, title, fileName, rounds: out, warnings, info, summaryVals, extras, sgRef: sgRefOf(source, allText), roundsOnly: true, sheets: sheets.map(s => s.n), colmap: cm || RS.colmap };
  }

  /* ---------- estadísticas ---------- */
  /* vuelta sin hoyo a hoyo: todo sale de sus totales */
  function roundOnlyStats(r) {
    const A = r.agg || {}, nh = r.nHoles || 18;
    const eagles = (A.eagles || 0) + (A.eaglesInf || 0), dblP = A.dbl != null ? A.dbl + (A.triples || 0) + (A.triplesInf || 0) : null;
    const known = A.birdies != null && A.bogeys != null && dblP != null;
    const girN = A.gir != null ? nh : 0, gir = A.gir || 0;
    let fw = 0, fwN = 0;
    if (A.fw != null) { fwN = Math.round((nh * 14) / 18); fw = Math.min(A.fw, fwN); }
    else if (A.fwPct != null) { const c = fwCount(A.fwPct, Math.round((nh * 14) / 18)); fw = c.k; fwN = c.n; }
    const scrOpp = A.scr != null && girN ? nh - gir : 0, scrOk = scrOpp ? A.scr * scrOpp : 0; /* sin redondear: así cada vuelta da exactamente el % del Excel */
    return {
      eagles, birdies: A.birdies || 0, bogeys: A.bogeys || 0, dbl: dblP || 0, pars: A.pars != null ? A.pars : known ? nh - A.birdies - eagles - A.bogeys - dblP : 0, countsKnown: known, birdKnown: A.birdies != null,
      tp: r.tp != null ? r.tp : r.score - r.par, score: r.score, par: r.par,
      gir, girN, girH: 0, fw, fwN, scrOpp, scrOk, scrOppH: 0, putts: A.putts != null ? A.putts : null, puttsN: A.putts != null ? nh : 0, onep: A.onep, threep: A.threep, pen: A.pen || 0, penKnown: A.pen != null,
      girBird: 0, girBog: 0, noGirBog: 0, pg: 0, pgN: 0, par3: [], par4: [], par5: [], bOpp: 0, bOk: 0, front: null, back: null, bestRun: null, k: 1, roundOnly: true,
    };
  }
  function roundStats(r) {
    if (r.roundOnly) return roundOnlyStats(r);
    const H = r.holes;
    const res = { eagles: 0, birdies: 0, pars: 0, bogeys: 0, dbl: 0 };
    let gir = 0, girN = 0, fw = 0, fwN = 0, scrOpp = 0, scrOk = 0, putts = 0, puttsN = 0, onep = 0, threep = 0, pen = 0;
    let girBird = 0, girBog = 0, noGirBog = 0, pg = 0, pgN = 0;
    const byPar = { 3: [], 4: [], 5: [] };
    let bOpp = 0, bOk = 0, front = 0, back = 0, frontN = 0, backN = 0, run = 0, bestRun = 0;
    const sorted = H.slice().sort((a, b) => a.h - b.h);
    sorted.forEach((h, i) => {
      const d = h.sc - h.par;
      if (d <= -2) res.eagles++; else if (d === -1) res.birdies++; else if (d === 0) res.pars++; else if (d === 1) res.bogeys++; else res.dbl++;
      if (byPar[h.par]) byPar[h.par].push(h.sc);
      if (h.gir != null) {
        girN++;
        if (h.gir) { gir++; if (d <= -1) girBird++; if (d >= 1) girBog++; if (h.putts != null) { pg += h.putts; pgN++; } }
        else { scrOpp++; if (d <= 0) scrOk++; if (d >= 1) noGirBog++; }
      }
      if (h.fw != null) { fwN++; if (h.fw) fw++; }
      if (h.putts != null) { putts += h.putts; puttsN++; if (h.putts === 1) onep++; if (h.putts >= 3) threep++; }
      pen += h.pen || 0;
      if (h.codes && h.codes.tee === 0) pen++;
      if (h.codes && h.codes.app === 0) pen++;
      if (h.h <= 9) { front += d; frontN++; } else { back += d; backN++; }
      if (i > 0 && sorted[i - 1].sc - sorted[i - 1].par >= 1) { bOpp++; if (d <= -1) bOk++; }
      if (d <= 0) { run++; bestRun = Math.max(bestRun, run); } else run = 0;
    });
    /* lo que no viene por hoyo se toma de la fila de la vuelta (calles, putts, penalidades) */
    const A = r.agg;
    if (A) {
      if (!fwN && A.fw != null) { fwN = H.filter(h => h.par >= 4).length; fw = Math.min(A.fw, fwN); }
      else if (!fwN && A.fwPct != null) { const c = fwCount(A.fwPct, H.filter(h => h.par >= 4).length); fw = c.k; fwN = c.n; }
      if (!puttsN && A.putts != null) { putts = A.putts; puttsN = H.length; if (A.onep != null) onep = A.onep; if (A.threep != null) threep = A.threep; }
      if (!pen && A.pen) pen = A.pen;
    }
    const k = H.length ? 18 / H.length : 1;
    return {
      ...res, tp: r.score - r.par, score: r.score, par: r.par,
      gir, girN, girH: gir, fw, fwN, scrOpp, scrOk, scrOppH: scrOpp, putts: puttsN ? putts : null, puttsN, onep, threep, pen, penKnown: true, countsKnown: true, birdKnown: true,
      girBird, girBog, noGirBog, pg, pgN,
      par3: byPar[3], par4: byPar[4], par5: byPar[5], bOpp, bOk,
      front: frontN === 9 ? front : null, back: backN === 9 ? back : null, bestRun, k,
    };
  }

  function codesBlock(rounds) {
    const hs = rounds.flatMap(r => r.holes.map(h => ({ ...h }))).filter(h => h.codes);
    if (!hs.length) return null;
    const c = (pred, sel) => { const v = hs.map(sel).filter(x => x != null); return { n: v.length, ok: v.filter(pred).length }; };
    const tee = c(x => x >= 3, h => h.par === 3 ? null : h.codes.tee);
    const teeIn = c(x => x === 4 || x === 2, h => h.par === 3 ? null : h.codes.tee);
    const app = c(x => x >= 3, h => h.par === 3 ? h.codes.tee : h.codes.app);
    const appIn = c(x => x === 4 || x === 2, h => h.par === 3 ? h.codes.tee : h.codes.app);
    const dec = c(x => x === 1, h => h.codes.dec);
    const com = c(x => x === 1, h => h.codes.com);
    const dist = sel => { const v = hs.map(sel).filter(x => x != null); const o = { n: v.length }; [4, 3, 2, 1, 0].forEach(k => o[k] = v.filter(x => x === k).length); return o; };
    return {
      teeIntent: tee, teeOnTarget: teeIn, appIntent: app, appOnTarget: appIn, decision: dec, commit: com,
      wedge: dist(h => h.codes.wedge), bunker: dist(h => h.codes.bunker), putt1: dist(h => h.codes.putt1),
    };
  }

  function corr(xs, ys) {
    const n = xs.length; if (n < 3) return null;
    const mx = mean(xs), my = mean(ys);
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    if (!sxx || !syy) return null;
    return { r2: (sxy * sxy) / (sxx * syy), slope: sxy / sxx, r: sxy / Math.sqrt(sxx * syy) };
  }

  /* basis: "torneo" | "practica" | "todas" */
  function compute(allRounds, basis) {
    const rounds = allRounds.filter(r => r.complete && (basis === "todas" || (basis === "torneo" ? r.type === "Torneo" : r.type !== "Torneo")))
      .slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const n = rounds.length;
    if (!n) return { n: 0, basis };
    const st = rounds.map(r => ({ r, s: roundStats(r) }));
    const S = k => sum(st.map(x => x.s[k] || 0));
    const holesN = n * 18;
    /* vueltas de 9 hoyos y vueltas con solo totales: no entran en el score medio ni en los datos por hoyo,
       pero sí en greenes, calles, scrambling y putts (así lo calculan las apps de estadísticas) */
    const extra = allRounds.filter(r => !r.complete && (basis === "todas" || (basis === "torneo" ? r.type === "Torneo" : r.type !== "Torneo")) && (r.aggOnly || (r.holes && r.holes.length >= 9)));
    const xs = extra.map(r => (r.aggOnly ? roundOnlyStats(r) : roundStats(r)));
    const X = k => sum(xs.map(x => x[k] || 0));
    const girN = S("girN") + X("girN"), fwN = S("fwN") + X("fwN"), scrOpp = S("scrOpp") + X("scrOpp"), puttsHoles = S("puttsN");
    /* putts por vuelta: media de las vueltas de 18 hoyos que los tienen (incluidas las de solo totales) */
    const putt18 = st.filter(x => x.s.puttsN === 18 && x.s.putts != null).map(x => ({ p: x.s.putts, t: x.s.threep, o: x.s.onep }))
      .concat(extra.filter(r => r.aggOnly && (r.nHoles || 18) === 18 && r.agg && r.agg.putts != null).map(r => ({ p: r.agg.putts, t: r.agg.threep, o: r.agg.onep })));
    const puttOk = puttsHoles >= holesN * 0.9;
    const tKnown = putt18.filter(x => x.t != null), oKnown = putt18.filter(x => x.o != null);
    const holeR = st.filter(x => !x.s.roundOnly), cntR = st.filter(x => x.s.countsKnown), birdR = st.filter(x => x.s.birdKnown);
    const p3 = st.flatMap(x => x.s.par3).concat(xs.flatMap(x => x.par3 || [])), p4 = st.flatMap(x => x.s.par4).concat(xs.flatMap(x => x.par4 || [])), p5 = st.flatMap(x => x.s.par5).concat(xs.flatMap(x => x.par5 || []));
    const parInfo = (arr, par) => ({ n: arr.length, avg: mean(arr), birdie: pct(arr.filter(v => v < par).length, arr.length), bogey: pct(arr.filter(v => v > par).length, arr.length) });
    const best = st.reduce((a, b) => (b.s.tp < a.s.tp ? b : a));
    const worst = st.reduce((a, b) => (b.s.tp > a.s.tp ? b : a));
    const tps = st.map(x => x.s.tp);
    const sd = n > 1 ? Math.sqrt(sum(tps.map(v => (v - mean(tps)) ** 2)) / (n - 1)) : null;
    const m = {
      basis, n, holes: holesN,
      dateFrom: rounds.find(r => r.date) ? rounds.find(r => r.date).date : null,
      dateTo: rounds.slice().reverse().find(r => r.date) ? rounds.slice().reverse().find(r => r.date).date : null,
      events: [...new Set(rounds.map(r => r.event))],
      score: mean(st.map(x => x.s.score).filter(v => v != null)), tp: mean(tps), sd,
      eagles: S("eagles"), birdiesT: S("birdies"), bogeysT: S("bogeys"), dblT: S("dbl"),
      birdies: birdR.length ? sum(birdR.map(x => x.s.birdies + x.s.eagles)) / birdR.length : null, bogeys: cntR.length ? sum(cntR.map(x => x.s.bogeys)) / cntR.length : null,
      birdiesOnly: birdR.length ? sum(birdR.map(x => x.s.birdies)) / birdR.length : null,
      dbl: cntR.length ? sum(cntR.map(x => x.s.dbl)) / cntR.length : null, pars: cntR.length ? sum(cntR.map(x => x.s.pars)) / cntR.length : null,
      birdiePct: birdR.length ? pct(sum(birdR.map(x => x.s.birdies + x.s.eagles)), birdR.length * 18) : null,
      gir: girN ? pct(S("gir") + X("gir"), girN) : null, girC: [S("gir") + X("gir"), girN],
      fir: fwN ? pct(S("fw") + X("fw"), fwN) : null, firC: [S("fw") + X("fw"), fwN],
      scr: scrOpp ? pct(S("scrOk") + X("scrOk"), scrOpp) : null, scrC: [S("scrOk") + X("scrOk"), scrOpp],
      extraN: extra.length, extra9: extra.filter(r => !r.aggOnly).length, extraAgg: extra.filter(r => r.aggOnly).length, nAll: n + extra.length,
      putts: puttOk ? mean(putt18.map(x => x.p)) : null, puttsC: [S("putts"), puttsHoles],
      threep: puttOk && tKnown.length >= putt18.length * 0.9 ? mean(tKnown.map(x => x.t)) : null,
      onep: puttOk && oKnown.length >= putt18.length * 0.9 ? mean(oKnown.map(x => x.o)) : null,
      puttsGir: S("pgN") ? S("pg") / S("pgN") : null,
      girBird: S("girH") ? pct(S("girBird"), S("girH")) : null, girBog: S("girH") ? pct(S("girBog"), S("girH")) : null,
      noGirBog: S("scrOppH") ? pct(S("noGirBog"), S("scrOppH")) : null,
      bounce: S("bOpp") ? pct(S("bOk"), S("bOpp")) : null, bounceC: [S("bOk"), S("bOpp")],
      pen: st.some(x => x.s.penKnown) ? S("pen") / st.filter(x => x.s.penKnown).length : null, penT: S("pen"), holeRounds: holeR.length,
      par3: mean(p3), par4: mean(p4), par5: mean(p5),
      parInfo: { 3: parInfo(p3, 3), 4: parInfo(p4, 4), 5: parInfo(p5, 5) },
      front: mean(st.map(x => x.s.front).filter(v => v != null)), back: mean(st.map(x => x.s.back).filter(v => v != null)),
      bestRun: holeR.length ? Math.max(...holeR.map(x => x.s.bestRun)) : null,
      best: { score: best.s.score, tp: best.s.tp, event: best.r.event, rnd: best.r.rnd, date: best.r.date },
      worst: { score: worst.s.score, tp: worst.s.tp, event: worst.r.event, rnd: worst.r.rnd, date: worst.r.date },
      list: st.map(x => ({ date: x.r.date, approx: x.r.approxDate, event: x.r.event, rnd: x.r.rnd, type: x.r.type, score: x.s.score, par: x.s.par, tp: x.s.tp, birdies: x.s.birdKnown ? x.s.birdies + x.s.eagles : null, bogeys: x.s.countsKnown ? x.s.bogeys : null, dbl: x.s.countsKnown ? x.s.dbl : null, gir: x.s.gir, fir: x.s.fwN ? pct(x.s.fw, x.s.fwN) : null, scr: x.s.scrOpp ? pct(x.s.scrOk, x.s.scrOpp) : null, putts: x.s.puttsN === 18 ? x.s.putts : null, threep: x.s.threep, pen: x.s.pen, sg: x.r.sg })),
    };
    /* por torneo */
    const evs = {};
    st.forEach(x => { (evs[x.r.event] = evs[x.r.event] || []).push(x); });
    m.byEvent = Object.entries(evs).map(([e, xs]) => ({
      event: e, n: xs.length, date: xs[0].r.date, type: xs[0].r.type, score: mean(xs.map(x => x.s.score)), tp: mean(xs.map(x => x.s.tp)),
      birdies: xs.every(x => x.s.birdKnown) ? mean(xs.map(x => x.s.birdies + x.s.eagles)) : null, bogeys: xs.every(x => x.s.countsKnown) ? mean(xs.map(x => x.s.bogeys)) : null,
      gir: pct(sum(xs.map(x => x.s.gir)), sum(xs.map(x => x.s.girN))), scr: pct(sum(xs.map(x => x.s.scrOk)), sum(xs.map(x => x.s.scrOpp))),
      putts: xs.every(x => x.s.puttsN === 18) ? mean(xs.map(x => x.s.putts)) : null,
    }));
    /* strokes gained (solo si el Excel lo trae) */
    const sgR = rounds.filter(r => r.sg);
    if (sgR.length) {
      const a = k => { const v = sgR.map(r => r.sg[k]).filter(x => x != null); return v.length ? mean(v) : null; };
      m.sg = { n: sgR.length, tot: a("tot"), ott: a("ott"), app: a("app"), arg: a("arg"), putt: a("putt"), rec: a("rec") };
    }
    /* proximidad con green en regulación (pies), solo si se anota */
    const prox = rounds.flatMap(r => r.holes.filter(h => h.gir && h.prox != null).map(h => ({ d: h.prox, p: h.putts, r: h.sc - h.par })));
    if (prox.length >= 10) {
      const band = (lo, hi) => { const b = prox.filter(x => x.d >= lo && x.d < hi); return { n: b.length, onePutt: b.filter(x => x.p === 1 || x.p === 0).length, threeP: b.filter(x => x.p >= 3).length, avgPutts: mean(b.filter(x => x.p != null).map(x => x.p)) }; };
      m.prox = { n: prox.length, avg: mean(prox.map(x => x.d)), median: prox.map(x => x.d).sort((a, b) => a - b)[Math.floor(prox.length / 2)], bands: [["< 10 pies", band(0, 10)], ["10–20 pies", band(10, 20)], ["20–30 pies", band(20, 30)], ["30–45 pies", band(30, 45)], ["> 45 pies", band(45, 999)]] };
    }
    m.codes = codesBlock(rounds);
    /* distancia al hoyo por bandas (GameForge): con green en regulación, a qué distancia queda y qué hace desde ahí */
    const bh = rounds.flatMap(r => r.holes.filter(h => h.gir && h.band));
    if (bh.length >= 10) {
      const B = [["bjk", "Menos de 8 pies (Blackjack)"], ["ip", "8 a 20 pies (In Position)"], ["eg", "20 a 40 pies (Effective Green)"], ["op", "Más de 40 pies (fuera de posición)"]];
      m.bands = { n: bh.length, rows: B.map(([k, l]) => { const x = bh.filter(h => h.band === k); return { k, l, n: x.length, pct: pct(x.length, bh.length), bird: x.length ? pct(x.filter(h => h.sc < h.par).length, x.length) : null, bog: x.length ? pct(x.filter(h => h.sc > h.par).length, x.length) : null }; }) };
    }
    /* tendencia en el periodo */
    if (n >= 6 && rounds.every(r => r.date)) {
      const h = Math.floor(n / 2);
      m.trend = { first: mean(tps.slice(0, h)), second: mean(tps.slice(n - h)), slope: corr(tps.map((_, i) => i), tps).slope };
    }
    /* qué mueve el score (r²), orientativo */
    if (n >= 6) {
      const V = [
        ["Birdies", x => x.s.birdies + x.s.eagles, true], ["Bogeys", x => x.s.bogeys, true], ["Dobles o peor", x => x.s.dbl, true],
        ["Greenes en regulación", x => x.s.gir], ["Calles acertadas", x => x.s.fwN ? x.s.fw / x.s.fwN : null], ["Scrambling", x => x.s.scrOpp ? x.s.scrOk / x.s.scrOpp : null],
        ["Putts", x => x.s.puttsN === 18 ? x.s.putts : null], ["3-putts", x => x.s.threep], ["Penalidades", x => x.s.pen],
        ["Score en pares 3", x => mean(x.s.par3), true], ["Score en pares 4", x => mean(x.s.par4), true], ["Score en pares 5", x => mean(x.s.par5), true],
        ["SG salida", x => x.r.sg ? x.r.sg.ott : null], ["SG aproximaciones", x => x.r.sg ? x.r.sg.app : null], ["SG juego corto", x => x.r.sg ? x.r.sg.arg : null], ["SG putt", x => x.r.sg ? x.r.sg.putt : null],
      ];
      m.drivers = V.map(([l, f, arith]) => {
        const pairs = st.map(x => [f(x), x.s.tp]).filter(p => p[0] != null && isFinite(p[0]));
        if (pairs.length < 6) return null;
        const c = corr(pairs.map(p => p[0]), pairs.map(p => p[1]));
        return c ? { l, r2: c.r2, up: c.slope > 0, n: pairs.length, arith: !!arith } : null;
      }).filter(Boolean).sort((a, b) => b.r2 - a.r2);
    }
    /* mejores contra peores vueltas */
    if (n >= 6) {
      const k = Math.max(2, Math.floor(n / 4));
      const sorted = st.slice().sort((a, b) => a.s.tp - b.s.tp);
      const grp = xs => ({
        n: xs.length, score: mean(xs.map(x => x.s.score)), tp: mean(xs.map(x => x.s.tp)), birdies: mean(xs.map(x => x.s.birdies + x.s.eagles)), bogeys: mean(xs.map(x => x.s.bogeys)),
        dbl: mean(xs.map(x => x.s.dbl)), gir: pct(sum(xs.map(x => x.s.gir)), sum(xs.map(x => x.s.girN))), fir: pct(sum(xs.map(x => x.s.fw)), sum(xs.map(x => x.s.fwN))),
        scr: pct(sum(xs.map(x => x.s.scrOk)), sum(xs.map(x => x.s.scrOpp))), putts: xs.every(x => x.s.puttsN === 18) ? mean(xs.map(x => x.s.putts)) : null,
        threep: mean(xs.map(x => x.s.threep).filter(v => v != null)), pen: mean(xs.filter(x => x.s.penKnown).map(x => x.s.pen)),
        names: xs.map(x => `${x.r.event}${x.r.rnd ? " V" + x.r.rnd : ""} (${x.s.score})`),
      });
      m.bw = { k, best: grp(sorted.slice(0, k)), worst: grp(sorted.slice(-k)) };
    }
    return m;
  }

  /* ---------- comparación con la LPGA ---------- */
  function lpgaZ(key, v) {
    const L = LPGA[METRICS[key] && METRICS[key].lpga];
    if (!L || v == null) return null;
    const span = L.best - L.avg;
    return span ? (v - L.avg) / span : null; // 0 = media LPGA, 1 = la mejor de la LPGA; negativo = por debajo
  }

  /* comprobación del resumen del Excel contra lo recalculado */
  function checkSummary(parsed, mAll) {
    const out = [];
    if (!mAll || !mAll.n) return out;
    const want = [
      [/^(rondas totales|vueltas totales)$/, mAll.nAll, 0, "vueltas en total"],
      [/^(18 hoyos|vueltas completas|vueltas de 18)/, mAll.n + (mAll.extraAgg || 0), 0, "vueltas de 18 hoyos"],
      [/^(vueltas|rounds)$/, mAll.n, 0, "vueltas"],
      [/^(score medio|media de score|scoring average|scoring avg|score average)/, mAll.score, 0.06, "score medio"],
      [/^(sobre el par \(media\)|media sobre par|average to par)/, mAll.tp, 0.06, "media sobre el par"],
      [/^(gir|total gir|greens in regulation)/, mAll.gir, 0.6, "% de greenes en regulación", 1],
      [/^(calles|fw hit|fairways hit|driving accuracy|fir\b)/, mAll.fir, 0.6, "% de calles", 1],
      [/^(scrambling|non-gir par or better|up ?(and|&|\/) ?down)/, mAll.scr, 0.6, "% de scrambling", 1],
      [/^(putts por vuelta|putts per round|putting average)/, mAll.putts, 0.11, "putts por vuelta"],
      [/^(3-putts por vuelta|3 ?-?putts per round)/, mAll.threep, 0.06, "3-putts por vuelta"],
      [/^(holes under par per round|hoyos bajo par por vuelta)$/, mAll.birdies, 0.06, "hoyos bajo par por vuelta"],
      [/^(birdies per round|birdies por vuelta)$/, mAll.birdiesOnly, 0.06, "birdies por vuelta"],
      [/^(bogeys per round|bogeys por vuelta)$/, mAll.bogeys, 0.06, "bogeys por vuelta"],
      [/^(double bogey\+ per round|dobles o peor por vuelta)$/, mAll.dbl, 0.06, "dobles o peor por vuelta"],
      [/^(par 3 media|par 3 scoring)$/, mAll.par3, 0.02, "media en pares 3"], [/^(par 4 media|par 4 scoring)$/, mAll.par4, 0.02, "media en pares 4"], [/^(par 5 media|par 5 scoring)$/, mAll.par5, 0.02, "media en pares 5"],
    ];
    const seen = new Set();
    const pairs = (parsed.summaryVals || []).concat((parsed.extras || []).flatMap(e => e.rows.map(r => [r[0], r[1]])));
    for (const [k, v] of pairs) {
      const t = norm(k);
      const w = want.find(x => x[0].test(t));
      if (!w || w[1] == null || isErr(v) || seen.has(w[3])) continue;
      seen.add(w[3]);
      let val = numx(typeof v === "string" ? v.trim().split(/[\s(]/)[0] : v);
      if (val == null) continue;
      /* porcentaje dado como fracción con 2 decimales (0,47): el propio Excel lo ha redondeado a ±0,5 puntos */
      let tol = w[2];
      if (w[4] && val > 0 && val <= 1) { const dec = (String(v).split(".")[1] || "").length; val = round(val * 100, 1); if (dec <= 2) tol = Math.max(tol, 1); }
      if (Math.abs(val - w[1]) <= tol + 1e-9) continue;
      if (Math.abs(val - w[1]) > w[2] + 1e-9) out.push(`El resumen del Excel da ${val} en ${w[3]}; recalculado desde ${parsed.roundsOnly ? "las vueltas" : "los hoyos"} sale ${round(w[1], 2)}. Se usa el recalculado.`);
    }
    return out;
  }

  /* ---------- texto del análisis (reglas fijas, sin IA) ---------- */
  const f = (v, d = 1) => v == null ? "—" : Number(v).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fs = (v, d = 1) => v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v), d);
  const ftp = v => v == null ? "—" : v === 0 ? "par" : fs(v, 0);
  const FOCUS = {
    gir: "Hierros y aproximaciones: llegar a más greenes en regulación",
    scr: "Juego corto: salvar el par cuando se falla el green",
    putts: "Putt: menos putts por vuelta, sobre todo control de distancia",
    threep: "Putt de distancia: eliminar 3-putts",
    fir: "Precisión desde el tee",
    bogeys: "Evitar bogeys: gestión del campo y objetivos conservadores",
    par5: "Pares 5: estrategia y wedges para sacar birdies",
    par3: "Pares 3: hierros de salida al green",
    par4: "Pares 4: segundo golpe y gestión",
    birdiePct: "Generar más birdies: aproximaciones más cerca y putts de media distancia",
  };

  function analysis(m, ctx = {}) {
    if (!m || !m.n) return null;
    const name = ctx.first || "La jugadora";
    const items = COMMON.filter(k => METRICS[k].lpga && k !== "score").map(k => ({ k, v: m[k], z: lpgaZ(k, m[k]) })).filter(x => x.z != null);
    const strong = items.filter(x => x.z >= -0.25).sort((a, b) => b.z - a.z).slice(0, 3);
    const weak = items.slice().sort((a, b) => a.z - b.z).filter(x => x.z < 0).slice(0, 3);
    const L = k => LPGA[METRICS[k].lpga];
    const unit = k => METRICS[k].u;
    const vs = x => {
      const l = L(x.k);
      const diff = x.v - l.avg;
      const better = METRICS[x.k].low ? diff < 0 : diff > 0;
      const rel = Math.abs(diff) < 1e-9 ? "igual" : better ? "mejor" : x.z >= -0.25 ? "prácticamente en la media" : "peor";
      return `${f(x.v, METRICS[x.k].d)}${unit(x.k)} (media LPGA ${f(l.avg, METRICS[x.k].d)}${unit(x.k)}; ${rel})`;
    };
    const basisTxt = m.basis === "torneo" ? " de torneo" : m.basis === "practica" ? " de práctica o clasificación" : "";
    const sgRef = ctx.sgRef || "la referencia de la app";
    const P = [];
    P.push(`${name} promedia ${f(m.score, 2)} golpes (${fs(m.tp, 2)} sobre el par) en ${m.n} vuelta${m.n > 1 ? "s" : ""} completa${m.n > 1 ? "s" : ""}${basisTxt}${m.events.length > 1 ? `, repartidas en ${m.events.length} ${m.basis === "torneo" ? "torneos" : "torneos o sesiones"}` : ""}. ` +
      `Su mejor vuelta fue ${m.best.score} (${ftp(m.best.tp)}) en ${m.best.event}${m.best.rnd ? " V" + m.best.rnd : ""} y la peor ${m.worst.score} (${ftp(m.worst.tp)}) en ${m.worst.event}${m.worst.rnd ? " V" + m.worst.rnd : ""}` +
      (m.sd != null ? `; la dispersión entre vueltas es de ${f(m.sd, 1)} golpes${m.sd >= 3.5 ? ", alta: su golf es todavía irregular" : m.sd <= 2 ? ", baja: es una jugadora muy regular" : ""}.` : "."));
    if (m.gir != null && m.scr != null) {
      const girTxt = m.gir >= LPGA.gir.avg ? "llega a greenes al nivel de la LPGA" : m.gir >= 60 ? "llega a un número razonable de greenes" : "falla muchos greenes";
      const scrTxt = m.scr >= LPGA.scr.avg ? "y salva el par muy bien cuando falla" : m.scr >= 45 ? "y salva el par algo menos que la LPGA cuando falla" : "y cuando falla el green le cuesta mucho salvar el par";
      P.push(`Con ${f(m.gir)}% de greenes en regulación y ${f(m.scr)}% de scrambling, ${girTxt} ${scrTxt}. ` +
        (m.girBird != null ? `Con green en regulación hace birdie o mejor en el ${f(m.girBird)}% de los hoyos` + (m.noGirBog != null ? ` y, sin green, termina en bogey o peor en el ${f(m.noGirBog)}%.` : ".") : ""));
    }
    if (m.putts != null) P.push(`Con el putter: ${[`${f(m.putts)} putts por vuelta`, m.threep != null ? `${f(m.threep, 2)} 3-putts` : "", m.onep != null ? `${f(m.onep, 1)} 1-putts por vuelta` : "", m.puttsGir != null ? `${f(m.puttsGir, 2)} putts por green en regulación` : ""].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " y $1")}.`);
    if (m.sg) {
      const cats = [["salida", m.sg.ott], ["aproximaciones", m.sg.app], ["juego corto", m.sg.arg], ["putt", m.sg.putt]].filter(c => c[1] != null).sort((a, b) => a[1] - b[1]);
      if (cats.length) P.push(`Strokes gained (frente a ${sgRef}): ${fs(m.sg.tot, 2)} por vuelta en total. Donde más pierde es en ${cats[0][0]} (${fs(cats[0][1], 2)}) y donde más gana en ${cats[cats.length - 1][0]} (${fs(cats[cats.length - 1][1], 2)}).`);
    }
    if (m.trend) {
      const d = m.trend.second - m.trend.first;
      P.push(Math.abs(d) < 0.75 ? `A lo largo del periodo su nivel se ha mantenido estable (${fs(m.trend.first, 1)} en la primera mitad de vueltas y ${fs(m.trend.second, 1)} en la segunda).`
        : `Ha ido ${d < 0 ? "a mejor" : "a peor"} en el periodo: ${fs(m.trend.first, 1)} sobre el par de media en la primera mitad de vueltas y ${fs(m.trend.second, 1)} en la segunda.`);
    }
    if (m.front != null && m.back != null && Math.abs(m.front - m.back) >= 0.8)
      P.push(`Juega claramente mejor ${m.front < m.back ? "los nueve primeros hoyos" : "los nueve últimos"} (${fs(m.front, 1)} en la ida y ${fs(m.back, 1)} en la vuelta).`);

    const strengths = strong.map(x => `${METRICS[x.k].l}: ${vs(x)}${x.z >= 1 ? ", al nivel de las mejores de la LPGA" : ""}.`);
    if (m.bounce != null && m.bounceC[1] >= 8 && m.bounce >= 20) strengths.push(`Reacciona bien a los errores: hace birdie en el hoyo siguiente al ${f(m.bounce)}% de sus bogeys (bounce back).`);
    if (m.dbl != null && m.dbl <= 0.3) strengths.push(`Casi no tiene hoyos grandes: ${f(m.dbl, 2)} dobles o peor por vuelta.`);
    if (m.sg) { const best = [["Salida", m.sg.ott], ["Aproximaciones", m.sg.app], ["Juego corto", m.sg.arg], ["Putt", m.sg.putt]].filter(c => c[1] != null && c[1] > 0.3); best.forEach(c => strengths.push(`${c[0]}: gana ${f(c[1], 2)} golpes por vuelta respecto a ${sgRef}.`)); }
    if (m.codes && m.codes.decision.n >= 30 && pct(m.codes.decision.ok, m.codes.decision.n) >= 85) strengths.push(`Decide con claridad: decisión clara en el ${f(pct(m.codes.decision.ok, m.codes.decision.n))}% de los golpes anotados.`);

    const weaknesses = weak.map(x => `${METRICS[x.k].l}: ${vs(x)}.`);
    if (m.dbl != null && m.dbl >= 0.6) weaknesses.push(`Demasiados hoyos grandes: ${f(m.dbl, 2)} dobles o peor por vuelta (${m.dblT} en total).`);
    if (m.girBog != null && m.girBog >= 8) weaknesses.push(`Desperdicia greenes: hace bogey o peor en el ${f(m.girBog)}% de los hoyos en los que llega en regulación (casi siempre por 3-putts).`);
    if (m.pen >= 0.5) weaknesses.push(`Penalidades${m.codes ? " o golpes de recuperación" : ""}: ${f(m.pen, 2)} por vuelta.`);
    if (m.sg) { const w = [["Salida", m.sg.ott], ["Aproximaciones", m.sg.app], ["Juego corto", m.sg.arg], ["Putt", m.sg.putt]].filter(c => c[1] != null && c[1] < -0.3).sort((a, b) => a[1] - b[1]); w.forEach(c => weaknesses.push(`${c[0]}: pierde ${f(-c[1], 2)} golpes por vuelta respecto a ${sgRef}.`)); }

    /* prioridades de entrenamiento: lo más alejado de la LPGA, reforzado por lo que más mueve su score */
    const drv = (m.drivers || []).filter(d => !d.arith);
    const pr = weak.map(x => ({ k: x.k, w: -x.z + (drv.slice(0, 4).some(d => (d.l.toLowerCase().includes("green") && x.k === "gir") || (d.l === "Scrambling" && x.k === "scr") || (/putt/i.test(d.l) && (x.k === "putts" || x.k === "threep")) || (d.l === "Calles acertadas" && x.k === "fir")) ? 0.5 : 0) }))
      .sort((a, b) => b.w - a.w);
    const seen = new Set(), priorities = [];
    for (const p of pr) { const t = FOCUS[p.k]; if (t && !seen.has(t)) { seen.add(t); priorities.push(t); } }
    if (m.sg) { const w = [["Salida", m.sg.ott, FOCUS.fir], ["Aproximaciones", m.sg.app, FOCUS.gir], ["Juego corto", m.sg.arg, FOCUS.scr], ["Putt", m.sg.putt, FOCUS.putts]].filter(c => c[1] != null).sort((a, b) => a[1] - b[1])[0]; if (w && w[1] < -0.3 && !seen.has(w[2])) { priorities.unshift(w[2]); seen.add(w[2]); } }
    if (m.dbl >= 0.6 && priorities.length < 4) priorities.push("Gestión del riesgo: evitar el doble bogey (salir de problemas a la primera)");

    const drivers = drv.slice(0, 4).map(d => `${d.l} (r² ${f(d.r2 * 100, 0)}%): ${d.up ? "cuanto más alto, peor score" : "cuanto más alto, mejor score"}.`);
    const bw = [];
    if (m.bw) {
      const B = m.bw.best, W = m.bw.worst;
      const cand = [
        ["greenes en regulación", B.gir, W.gir, "%", 1], ["scrambling", B.scr, W.scr, "%", 1], ["putts por vuelta", B.putts, W.putts, "", 1],
        ["birdies por vuelta", B.birdies, W.birdies, "", 1], ["bogeys por vuelta", B.bogeys, W.bogeys, "", 1], ["calles", B.fir, W.fir, "%", 1], ["3-putts por vuelta", B.threep, W.threep, "", 2],
      ].filter(c => c[1] != null && c[2] != null);
      const scale = { "greenes en regulación": 10, scrambling: 15, "putts por vuelta": 2, "birdies por vuelta": 1.5, "bogeys por vuelta": 1.5, calles: 12, "3-putts por vuelta": 0.7 };
      cand.sort((a, b) => Math.abs(b[1] - b[2]) / scale[b[0]] - Math.abs(a[1] - a[2]) / scale[a[0]]);
      bw.push(`Entre sus ${m.bw.k} mejores y sus ${m.bw.k} peores vueltas hay ${f(W.tp - B.tp, 1)} golpes de diferencia. Lo que más cambia: ${cand.slice(0, 3).map(c => `${c[0]} (${f(c[1], c[4])}${c[3]} frente a ${f(c[2], c[4])}${c[3]})`).join("; ")}.`);
    }
    const caveats = [];
    if (m.n < SMALL_N) caveats.push(`Muestra pequeña (${m.n} vueltas): las diferencias de pocas décimas o de unos puntos porcentuales no son significativas.`);
    if (m.n < 6) caveats.push("Con menos de 6 vueltas no se calculan correlaciones ni mejores contra peores vueltas.");
    return { summary: P, strengths, weaknesses, priorities: priorities.slice(0, 4), drivers, bw, caveats };
  }

  /* Une vueltas de varios informes sin duplicar (mismo día, torneo, vuelta y golpes) */
  function mergeRounds(reports) {
    const seen = new Map();
    for (const rep of reports) for (const r of rep.data.rounds || []) if (!seen.has(r.id)) seen.set(r.id, r);
    return [...seen.values()];
  }

  const basisFor = rounds => rounds.some(r => r.complete && r.type === "Torneo") ? "torneo" : "todas";

  G.GolfEngine = { PARSER: 5, inspectWorkbook: (XLSX, wb) => inspectSheets(wb.SheetNames.map(n => ({ n, rows: sheetRows(XLSX, wb.Sheets[n]) }))), ftp, LPGA, METRICS, COMMON, SMALL_N, parseWorkbook, compute, analysis, checkSummary, lpgaZ, mergeRounds, basisFor, norm, f, fs, round, parseDate };
})(typeof window !== "undefined" ? window : globalThis);
