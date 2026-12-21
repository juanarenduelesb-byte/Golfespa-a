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
  const PARSER = 6;    // versión del lector: queda apuntada en cada informe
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
  /* fecha real: el 31 de febrero o el mes 18 no existen (antes se convertían en otra fecha) */
  const mkDate = (y, m, d) => { const x = new Date(y, m - 1, d, 12); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? iso(x) : null; };
  function parseDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date) return isNaN(v) ? null : iso(new Date(v.getFullYear(), v.getMonth(), v.getDate(), 12));
    if (typeof v === "number" && v > 20000 && v < 80000) { // número de serie de Excel
      const d = new Date(Math.round((v - 25569) * 86400000));
      return iso(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
    }
    const t = norm(v);
    let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return mkDate(+m[1], +m[2], +m[3]);
    m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return mkDate(y, +m[2], +m[1]); }
    m = t.match(/^(\d{1,2})\s*(?:de\s+)?([a-z]{3})[a-z]*\.?\s*(?:de\s+)?(\d{2,4})$/);
    if (m && m[2] in MES) { let y = +m[3]; if (y < 100) y += 2000; return mkDate(y, MES[m[2]] + 1, +m[1]); }
    /* «Oct. 18, 2026», «Sept 7 2026», «September 7, 2026» */
    m = t.match(/^([a-z]{3,10})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/);
    if (m && monOf(m[1]) != null) { let y = +m[3]; if (y < 100) y += 2000; return mkDate(y, monOf(m[1]) + 1, +m[2]); }
    /* «18 October 2026» */
    m = t.match(/^(\d{1,2})\s+([a-z]{3,10})\.?,?\s+(\d{2,4})$/);
    if (m && monOf(m[2]) != null) { let y = +m[3]; if (y < 100) y += 2000; return mkDate(y, monOf(m[2]) + 1, +m[1]); }
    return null;
  }
  /* "7-9 sep 2026", "16-18 oct 206", "30 sep - 2 oct 2026" → fecha de inicio */
  function rangeStart(v) {
    const t = norm(v);
    let m = t.match(/^(\d{1,2})\s*(?:([a-z]{3})[a-z]*)?\s*[-–]\s*\d{1,2}\s*([a-z]{3})[a-z]*\s*(\d{2,4})/);
    if (m) {
      const mon = m[2] && m[2] in MES ? MES[m[2]] : MES[m[3]];
      let y = +m[4]; if (y < 100) y += 2000; if (mon == null || y < 2000 || y > 2100) return null;   /* «206» no se adivina */
      return mkDate(y, mon + 1, +m[1]);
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

  /* abre el archivo: Excel o CSV. En los CSV todo entra como texto, para que nadie cambie el día por el mes ni la coma por el punto */
  function readBook(XLSX, buf, name) {
    const b = new Uint8Array(buf), zip = b[0] === 0x50 && b[1] === 0x4b, ole = b[0] === 0xd0 && b[1] === 0xcf;
    if (!zip && !ole && /\.(csv|txt|tsv)$/i.test(name || "")) {
      let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { t = new TextDecoder("windows-1252").decode(b); }
      return XLSX.read(t, { type: "string", raw: true });
    }
    return XLSX.read(b, { type: "array", cellDates: true, dense: false });
  }
  /* ---------- lectura del Excel ----------
     Regla de la casa: nunca se inventa, estima ni rellena un dato. Lo que falta o es dudoso se queda vacío y se avisa.
     Cada mensaje va a uno de tres cajones: ok (entendido), drop (descartado) y review (necesita que alguien lo mire). */
  const ALIAS = {
    date: ["fecha", "date", "dia"],
    type: ["tipo", "type", "tipo de vuelta"],
    event: ["torneo", "tournament", "evento", "event", "competicion", "campeonato", "prueba"],
    course: ["campo", "course"],
    round: ["vuelta", "ronda", "round no", "round number", "rd", "n vuelta", "nº vuelta", "n.º vuelta", "num vuelta", "numero de vuelta"],
    hole: ["hoyo", "hole", "n hoyo", "hoyo n", "nº hoyo"],
    par: ["par", "par del hoyo", "hole par"],
    score: ["golpes", "score", "strokes"],
    gir: ["gir", "green en regulacion", "greens in regulation", "green in regulation"],
    putts: ["putts", "putts totales"],
    pen: ["penalidad", "penalidades", "penalty", "penalties"],
    seq: ["secuencia", "sequence"],
  };
  const MISS = /(fallad|fallo|miss|perdid)/;
  const PLAYER_COL = /^(jugadora?|golfista|player|player name|nombre (de la )?jugadora?|nombre y apellidos|athlete)$/;
  function colIndex(head) {
    const h = head.map(norm), map = {};
    const find = (key, pred) => { if (map[key] != null) return; const i = h.findIndex(pred); if (i >= 0) map[key] = i; };
    for (const [k, al] of Object.entries(ALIAS)) find(k, x => al.includes(x));
    find("fw", x => /^(calle|calles|fairway|fairways|fir|fw|calle acertada|fairway hit)\b/.test(x) && !MISS.test(x));
    find("fw", x => /\b(calles?|fairways?|fw)\b/.test(x) && MISS.test(x));
    /* nombres menos habituales */
    find("date", x => /\b(date|fecha)\b/.test(x) && !/(updat|actualiz|birth|nacim)/.test(x));
    find("hole", x => /^(hoyo|hole|h)\s*(#|n|no|num|numero|number)?\.?$/.test(x));
    find("score", x => /^(golpes|score|strokes|gross)\b/.test(x) && !/(par|putt|avg|media)/.test(x));
    find("putts", x => /^putts?\b/.test(x) && !/(%|dist|prox|1|3|one|three)/.test(x));
    find("gir", x => /^(gir|green|greens|greenes)\b/.test(x) && !/(putt|dist|prox)/.test(x) && !MISS.test(x));
    find("gir", x => /\b(greens?|greenes|gir)\b/.test(x) && MISS.test(x) && !/(putt|dist|prox)/.test(x));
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
  const MAX_ROWS = 20000, MAX_COLS = 250;
  /* celdas de una pestaña: conserva los porcentajes («66,7 %» no es 0,667), marca los errores y reparte las celdas combinadas en vertical */
  function sheetRows(XLSX, ws, stat) {
    if (!ws || !ws["!ref"]) return [];
    const U = XLSX.utils, rg = U.decode_range(ws["!ref"]);
    rg.e.r = Math.min(rg.e.r, rg.s.r + MAX_ROWS); rg.e.c = Math.min(rg.e.c, rg.s.c + MAX_COLS);
    const rows = U.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true, range: rg });
    const put = (r, c, v) => { const R = rows[r - rg.s.r]; if (R) R[c - rg.s.c] = v; };
    for (const k in ws) {
      if (k[0] === "!") continue;
      const c = ws[k]; if (!c || typeof c !== "object") continue;
      const pctCell = c.t === "n" && typeof c.w === "string" && /%\s*$/.test(c.w), err = c.t === "e", noval = c.f && (c.v == null || c.v === "") ;
      if (!pctCell && !err && !noval) continue;
      const a = U.decode_cell(k); if (a.r > rg.e.r || a.c > rg.e.c) continue;
      if (pctCell) put(a.r, a.c, round(c.v * 100, 4) + "%");
      else if (err) put(a.r, a.c, c.w || "#ERROR");
      else if (stat) stat.noval = (stat.noval || 0) + 1;
    }
    (ws["!merges"] || []).forEach(m => {
      if (m.e.r === m.s.r) return;
      const R = rows[m.s.r - rg.s.r], v = R && R[m.s.c - rg.s.c]; if (v == null || v === "") return;
      for (let r = m.s.r + 1; r <= Math.min(m.e.r, rg.e.r); r++) put(r, m.s.c, v);
      if (stat) stat.merged = (stat.merged || 0) + 1;
    });
    return rows.filter(r => r && r.some(v => v != null && v !== ""));
  }
  function readSheets(XLSX, wb, stat) {
    const hid = i => { const s = wb.Workbook && wb.Workbook.Sheets && wb.Workbook.Sheets[i]; return !!(s && s.Hidden); };
    const all = wb.SheetNames.map((n, i) => ({ n, hidden: hid(i), i }));
    const vis = all.filter(s => !s.hidden);
    stat.hidden = all.filter(s => s.hidden).map(s => s.n);
    return vis.map(s => ({ n: s.n, rows: sheetRows(XLSX, wb.Sheets[s.n], stat) }));
  }
  function findHeader(rows, required) {
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const ci = colIndex(rows[i] || []);
      if (required.every(k => ci[k] != null)) return { i, ci };
    }
    return null;
  }

  /* ---------- fechas ----------
     «05/10/2026» puede ser 5 de octubre o 10 de mayo. Se decide mirando toda la columna; si no hay forma de saberlo, se deja vacía («?»). */
  const DUDA = "?";
  const NUMD = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/;
  const cutTime = v => typeof v === "string" ? v.trim().replace(/^(\S+)[T\s]+\d{1,2}:\d{2}.*$/, "$1") : v;
  function fixDates(s, hi, col, M, opts) {
    s._dates = s._dates || {}; const key = hi + "|" + col; if (s._dates[key] || col == null || col < 0) return; s._dates[key] = 1;
    const today = opts.today || iso(new Date()), body = s.rows.slice(hi + 1);
    const num3 = body.map(r => { const v = cutTime(r[col]); const m = typeof v === "string" ? v.match(NUMD) : null; return m ? [+m[1], +m[2], +m[3] < 100 ? +m[3] + 2000 : +m[3]] : null; });
    const N = num3.filter(Boolean);
    const limit = addDays(today, 1), good = (y, m, d) => { const x = mkDate(y, m, d); return x && x >= "2000-01-01" && x <= limit ? x : null; };
    let order = opts.dateOrder || null, why = "";
    if (N.length && !order) {
      const dmy = N.some(x => x[0] > 12 && x[1] <= 12), mdy = N.some(x => x[1] > 12 && x[0] <= 12);
      const es = (s.rows[hi] || []).map(norm).some(x => /^(fecha|dia|hoyo|golpes|torneo|vuelta|campo|calles?|jugadora?|tipo)\b/.test(x));
      if (dmy && !mdy) order = "dmy"; else if (mdy && !dmy) { order = "mdy"; why = "hay días mayores que 12 en el segundo lugar"; }
      else if (!dmy && !mdy) {
        const fd = N.every(x => good(x[2], x[1], x[0])), fm = N.every(x => good(x[2], x[0], x[1]));
        if (N.every(x => x[0] === x[1])) order = "dmy";
        else if (fd && !fm) order = "dmy"; else if (fm && !fd) { if (!es) { order = "mdy"; why = "al revés saldrían fechas futuras"; } }
        else if (fd && fm && es) order = "dmy";
      }
    }
    const swapRisk = order === "mdy" && !opts.dateOrder;   /* si Excel ya convirtió algunas, pudo cambiar día por mes */
    let amb = 0, bad = [], ex = null, sw = 0;
    body.forEach((r, i) => {
      const v = r[col]; if (v == null || v === "") return;
      if (num3[i]) {
        const [a, b, y] = num3[i];
        let d = order === "mdy" ? good(y, a, b) : order === "dmy" ? good(y, b, a) : a === b ? good(y, b, a) : null;
        if (!order && a !== b) { if (a > 12 && b <= 12) d = good(y, b, a); else if (b > 12 && a <= 12) d = good(y, a, b); else if (a <= 12 && b <= 12) { amb++; ex = ex || v; r[col] = DUDA; return; } }
        if (!d) bad.push(String(v)); r[col] = d || DUDA; return;
      }
      const d = parseDate(cutTime(v));
      if (!d) { if (v instanceof Date || typeof v === "number" && v > 20000 && v < 80000 || /\d{1,4}\D+\d{1,2}\D+\d{1,4}/.test(String(v)) && String(v).length < 14) { bad.push(String(v)); r[col] = DUDA; } return; }
      if (d < "2000-01-01" || d > limit) { bad.push(dmyTxt(d)); r[col] = DUDA; return; }
      if (swapRisk && v instanceof Date && v.getDate() <= 12) { sw++; r[col] = DUDA; return; }
      r[col] = d;
    });
    if (order === "mdy" && N.length) M.ok.push(`Las fechas vienen en formato americano (mes/día/año)${why ? `: ${why}` : ""}. Así se han leído.`);
    if (amb) { M.review.push(`${pl(amb, "fila tiene", "filas tienen")} una fecha que se puede leer de dos formas («${ex}» puede ser día/mes o mes/día). La he dejado vacía: dime abajo cómo se lee.`); M.dateAsk = true; }
    if (sw) { M.review.push(`${pl(sw, "fecha", "fechas")} de Excel ${sw > 1 ? "pueden" : "puede"} tener el día y el mes cambiados, porque el resto está en formato americano. Las he dejado vacías.`); M.dateAsk = true; }
    if (bad.length) M.drop.push(`${pl(bad.length, "fila", "filas")} con una fecha imposible o futura (${[...new Set(bad)].slice(0, 3).join(", ")}): la fecha se queda vacía.`);
  }

  /* ---------- nombres ---------- */
  const PART = new Set(["de", "del", "la", "las", "los", "y", "e"]);
  const nameToks = s => norm(s).replace(/[^a-z0-9ñ ]/g, " ").split(" ").filter(w => w.length > 1 && !PART.has(w) && !/^\d+$/.test(w));
  /* «full»: es ella; «partial»: coincide pero falta algún apellido; null: es otra persona */
  function sameName(player, other) {
    const a = nameToks(player), b = nameToks(other); if (!a.length || !b.length) return null;
    if (a.every(w => b.includes(w))) return "full";
    return b.length >= 2 && a[0] === b[0] && b.every(w => a.includes(w)) ? "partial" : null;
  }
  /* ¿de quién es el archivo? Mira la columna de jugadora, el título y el nombre del archivo. roster: [{n, …}] */
  function whose(player, parsed, roster) {
    const people = parsed.players || [];
    if (people.length) { const m = people.map(x => sameName(player, x)); if (m.includes("full")) return { s: "full" }; if (m.includes("partial")) return { s: "partial", found: people[m.indexOf("partial")] }; return { s: "other", found: people[0] }; }
    const T = [parsed.title || "", String(parsed.fileName || "").replace(/\.[^.]+$/, "").replace(/[_\-]+/g, " ")].map(nameToks);
    const has = n => { const k = nameToks(n); return Math.max(0, ...T.map(t => k.filter(w => t.includes(w)).length)); };
    const me = nameToks(player), mine = has(player);
    const others = (roster || []).filter(q => q.n !== player).map(q => ({ q, h: has(q.n), k: nameToks(q.n).length })).filter(o => o.h >= 2 && (o.h > mine || (o.h === o.k && o.h >= mine && mine < me.length))).sort((x, y) => y.h - x.h);
    if (others.length) return { s: "other", found: others[0].q.n, q: others[0].q };
    if (mine === me.length) return { s: "full" };
    return mine >= 2 ? { s: "partial", found: parsed.title || parsed.fileName } : { s: "none" };
  }
  /* columna con el nombre de la jugadora: si hay varias, solo se leen las filas de la que toca */
  function pickPlayer(s, hi, M, opts) {
    s._pl = s._pl || {}; if (s._pl[hi]) return; s._pl[hi] = 1;
    const head = (s.rows[hi] || []).map(norm); let c = head.findIndex(x => PLAYER_COL.test(x));
    if (c < 0 && opts.player) c = head.findIndex((x, j) => /^(nombre|name)$/.test(x) && s.rows.slice(hi + 1).some(r => sameName(opts.player, r[j])));
    if (c < 0) return;
    const body = s.rows.slice(hi + 1), names = new Map();
    body.forEach(r => { const v = r[c]; if (typeof v === "string" && nameToks(v).length) { const k = nameToks(v).join(" "); if (!names.has(k)) names.set(k, v.trim()); } });
    const list = [...names.values()]; list.forEach(n => { if (!M.players.some(x => norm(x) === norm(n))) M.players.push(n); });
    if (list.length < 2) return;
    const want = opts.pick || opts.player, hit = want ? list.filter(n => sameName(want, n) === "full") : [], part = want && !hit.length ? list.filter(n => sameName(want, n)) : [];
    const mine = hit.length === 1 ? hit[0] : !hit.length && part.length === 1 ? part[0] : null;
    if (!mine) { const e = new Error(`Este Excel trae datos de varias jugadoras (${list.slice(0, 6).join(", ")}${list.length > 6 ? "…" : ""})${want ? ` y ninguna es claramente ${want}` : ""}.`); e.code = "PLAYERS"; e.players = list; throw e; }
    const K = nameToks(mine).join(" "); let out = 0, last = null;
    s.rows = s.rows.slice(0, hi + 1).concat(body.filter(r => { const v = r[c]; if (typeof v === "string" && nameToks(v).length) last = nameToks(v).join(" "); const ok = last === K; if (!ok) out++; return ok; }));
    M.players = [mine];
    M.drop.push(`El Excel trae varias jugadoras. Solo he leído las filas de ${mine}; ${pl(out, "fila descartada", "filas descartadas")} de ${list.filter(n => n !== mine).slice(0, 5).join(", ")}.`);
  }

  /* ---------- hoja «por vuelta» de cualquier app (GameForge, DECADE, Circles…) ----------
     Busca una fila de cabecera con fecha y score/resultado y entiende columnas en recuento o en porcentaje. */
  const RCOL = {
    date: /^(date|fecha|dia|day)$/, course: /^(course|campo|round|ronda|venue)$/, event: /^(event|torneo|tournament|evento|competicion|campeonato|prueba)$/, type: /^(type|tipo|round type|tipo de vuelta)$/,
    score: /^(score|golpes|strokes|gross|gross score|total score|score total|round score|resultado|total|golpes totales)$/, under: /^(holes under par|hoyos bajo par|under par holes|birdies or better|birdies o mejor|birdies\+)$/, topar: /^(to par|sobre par|sobre el par|\+\/-|vs par|score to par|resultado vs par)$/, par: /^(par|par del campo|par campo|course par)$/, holes: /^(holes|hoyos|n hoyos)$/,
    rnd: /^(vuelta|ronda|round|rd|n vuelta|nº vuelta|round no|round number)$/, fwN: /^((calles|fairways?) (posibles|jugadas|possible|attempted)|(n|num|numero) (de )?(calles|salidas))$/,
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
  /* «Greens %», «GIR (%)», «Calles pct», «Fairways hit», «Putts made»… → se quita el adorno antes de comparar */
  const bare = x => x.replace(/\s*(\(%\)|\(pct\)|%|pct|percent(age)?|porcentaje|rate|hit|made|acertad[oa]s?|conseguid[oa]s?|totales?|total)\s*$/g, "").replace(/^(%|n\.?|num|numero de|number of|total)\s+/, "").trim();
  const NOHIT = /(fallad|miss|posible|possible|attempt|jugad|intent)/;
  function roundColsOf(head) {
    const c = {}; for (const [k, re] of Object.entries(RCOL)) { c[k] = head.findIndex(x => re.test(x)); if (c[k] < 0) c[k] = head.findIndex(x => x && !NOHIT.test(x) && re.test(bare(x)) && !(k === "score" && /putt|par\b/.test(x))); }
    if (c.gir < 0) c.gir = head.findIndex(x => !NOHIT.test(x) && /^(greens?|greenes|gir|green en regulacion|greens? en regulacion|greens? in reg(ulation)?)$/.test(bare(x)));
    if (c.fw < 0) c.fw = head.findIndex(x => !NOHIT.test(x) && /^(calles?|fairways?|fir|fw|precision( de)? salida|driving accuracy|drive accuracy)$/.test(bare(x)));
    if (c.scr < 0) c.scr = head.findIndex(x => /^(scrambling|up ?(and|&|\/|y) ?down|recuperaciones?|salvadas?|par saves?)$/.test(bare(x)));
    if (c.date < 0) c.date = head.findIndex(x => /\b(date|fecha)\b/.test(x) && !/(updat|actualiz|sync|birth|nacim)/.test(x));
    if (c.score < 0) c.score = head.findIndex(x => /^(score|golpes|strokes|gross)\b/.test(x) && !/(par|avg|average|media|diff)/.test(x));
    if (c.putts < 0) c.putts = head.findIndex(x => /^(putts|putts?\b.*(total|ronda|vuelta|round))/.test(x) && !/(gir|1|one|3|three|dist|prox|%)/.test(x));
    if (c.birdies < 0 && c.under >= 0) c.birdies = c.under;
    return c;
  }
  /* «Vuelta/Ronda/Round» puede ser el número de vuelta (1, 2, 3) o el nombre del campo: lo dicen sus valores */
  function roundNumberCol(rows, i, c) {
    if (c.rnd < 0) return c;
    const v = rows.slice(i + 1, i + 80).map(r => r && r[c.rnd]).filter(x => x != null && x !== "");
    const isN = v.length && v.every(x => Number.isInteger(numx(x)) && numx(x) >= 1 && numx(x) <= 8);
    if (isN) { if (c.course === c.rnd) c.course = (rows[i] || []).map(norm).findIndex((x, j) => j !== c.rnd && RCOL.course.test(x)); } else c.rnd = -1;
    return c;
  }
  /* columna de fechas sin nombre reconocible: se admite por su contenido. El resultado NO: tiene que decir lo que es. */
  function inferRoundCols(rows, i, c) {
    const body = rows.slice(i + 1, i + 80).filter(Boolean), width = Math.max(0, ...body.map(r => r.length));
    const used = new Set(Object.values(c).filter(v => v >= 0));
    if (c.date < 0) for (let j = 0; j < width; j++) { if (used.has(j)) continue; const v = body.map(r => r[j]).filter(x => x != null && x !== ""); if (v.length >= 2 && v.filter(x => typeof x !== "number" && (parseDate(cutTime(x)) || typeof x === "string" && NUMD.test(cutTime(x)))).length >= v.length * 0.6) { c.date = j; c._inf = (c._inf || []).concat("date"); break; } }
    return roundNumberCol(rows, i, c);
  }
  const GOLF = ["putts", "gir", "fw", "scr", "birdies", "eagles", "bogeys", "dbl", "onep", "threep", "par", "topar", "sg_tot", "sg_putt", "sg_app", "sg_ott"];
  /* ¿es de golf? Hace falta al menos una columna que solo exista en golf, o «score/golpes» junto a campo o torneo */
  const golfy = (c, head) => GOLF.some(k => c[k] >= 0) || (c.score >= 0 && /^(score|golpes|strokes|gross)/.test(head[c.score] || "") && (c.course >= 0 || c.event >= 0));
  const STATK = ["putts", "gir", "fw", "scr", "birdies", "bogeys", "dbl", "onep", "threep", "pen", "sg_tot", "sg_putt", "topar", "par", "event", "course", "type"];
  function parseRoundSheets(sheets, skip, colmap, M, opts) {
    if (colmap && colmap.kind === "rounds") {
      const s = sheets.find(x => x.n === colmap.sheet); if (!s) return null;
      const head = (s.rows[colmap.head] || []).map(norm), c = {};
      Object.keys(RCOL).forEach(k => (c[k] = -1));
      Object.entries(colmap.cols || {}).forEach(([k, v]) => { if (v != null && v >= 0) c[k] = v; });
      return parseRoundAt(s, colmap.head, head, c, M, opts);
    }
    let best = null;
    for (const s of sheets) {
      if (skip.includes(s)) continue;
      for (let i = 0; i < Math.min(s.rows.length, 25); i++) {
        const head = (s.rows[i] || []).map(norm);
        if (head.some(x => x === "hoyo" || x === "hole")) break;
        if (head.filter(Boolean).length < 2) continue;
        const c = inferRoundCols(s.rows, i, roundColsOf(head));
        if (c.date < 0 || (c.score < 0 && c.topar < 0) || !golfy(c, head)) continue;
        /* junto a un hoyo a hoyo solo interesa una hoja que añada estadísticas */
        if (skip.length && c.putts < 0 && c.fw < 0 && c.gir < 0 && c.birdies < 0) continue;
        const nr = s.rows.slice(i + 1).filter(r => numx(r[c.score]) != null || numx(r[c.topar]) != null).length;
        if (!nr) continue;
        /* gana la fila de cabecera (y la hoja) con más columnas reconocidas por su nombre */
        const sc = STATK.filter(k => c[k] >= 0).length * 100 - (c._inf || []).length * 50 + Math.min(nr, 90);
        if (!best || sc > best.sc) best = { s, i, head, c, sc };
      }
    }
    return best ? parseRoundAt(best.s, best.i, best.head, best.c, M, opts, skip.length) : null;
  }
  const FRAC = /^(\d{1,2})\s*(?:\/|de|of)\s*(\d{1,2})$/i;
  const LAB = { gir: "greenes", fw: "calles", scr: "scrambling", putts: "putts", onep: "1-putts", threep: "3-putts", birdies: "birdies", eagles: "eagles", pars: "pares", bogeys: "bogeys", dbl: "dobles", triples: "triples", pen: "penalidades" };
  /* greenes, calles y scrambling: decide si la columna entera viene en recuento o en porcentaje; lo que no encaje se queda vacío */
  function hitCol(body, c, k, head, M) {
    if (c[k] < 0) return body.map(() => ({}));
    const raw = body.map(r => r[c[k]]), hdr = head[c[k]] || "", hp = /%|pct|percent|porcentaje|acc|accuracy/.test(hdr);
    const P = [], cell = raw.map(v => {
      if (v == null || v === "" || /^[-–—]$/.test(String(v).trim())) return null;
      if (v instanceof Date) return { bad: 1 };
      const t = String(v).trim(), m = t.match(FRAC);
      if (m) return +m[1] <= +m[2] && +m[2] >= 1 && +m[2] <= 18 ? { c: +m[1], N: +m[2] } : { bad: 1 };
      const x = numx(v); if (x == null || x < 0) return { bad: 1 };
      if (/%$/.test(t)) return { p: x }; P.push(x); return { x };
    });
    const anyP = cell.some(x => x && x.p != null), big = P.filter(x => x > 18).length;
    const fr = P.length && P.every(x => x <= 1) && P.some(x => x % 1), pct = hp || anyP || fr || (P.length && big >= P.length * 0.6);
    const mul = P.length && P.every(x => x <= 1) && (fr || hp) ? 100 : 1;
    if (k === "scr" && !pct && P.length) { M.review.push(`La columna «${hdr}» (${LAB[k]}) trae recuentos y no dice de cuántos: no la uso. Vale si viene en porcentaje o como «4/7».`); return body.map(() => ({})); }
    let bad = 0;
    const out = cell.map(x => {
      if (!x) return {}; if (x.bad) { bad++; return {}; }
      if (x.N) return { c: x.c, N: x.N };
      if (x.p != null || pct) { const v = x.p != null ? x.p : x.x * mul; if (v > 100) { bad++; return {}; } return { p: round(v, 3) }; }
      if (!Number.isInteger(x.x) || x.x > 18) { bad++; return {}; }
      return { c: x.x };
    });
    if (bad) M.review.push(`${pl(bad, "vuelta tiene", "vueltas tienen")} un dato de ${LAB[k]} imposible o ilegible: se queda vacío.`);
    return out;
  }
  const typeOf = t => { t = norm(t); return /qualif|clasif|quali/.test(t) ? "Clasificación" : /prac|entren|train|sim/.test(t) ? "Práctica" : /torn|tourn|compet|event|torneo/.test(t) ? "Torneo" : null; };
  function parseRoundAt(s, i, head, c, M, opts, skipN) {
    pickPlayer(s, i, M, opts); fixDates(s, i, c.date, M, opts);
    const all = s.rows.slice(i + 1), SUMR = /^(total|totales|media|medias|average|avg|promedio|mean|sum|suma|best|worst|mejor|peor)\b/;
    const sv = all.map(r => numx(r[c.score])).filter(v => v != null);
    /* la columna de resultado puede venir respecto al par (+2, −1…): lo es si casi todos los valores lo son */
    const rel = c.score >= 0 && c.topar < 0 && sv.length && sv.filter(v => Math.abs(v) < 30).length >= sv.length * 0.8;
    let noDate = 0, badS = 0;
    const body = all.filter(r => {
      if (r.some((v, j) => typeof v === "string" && SUMR.test(norm(v)) && j !== c.event && j !== c.course)) return false;
      const sc = numx(r[c.score]), tp = numx(r[c.topar]); if (sc == null && tp == null) return false;
      const dt = c.date >= 0 ? r[c.date] : null;
      if (dt === DUDA || parseDate(dt)) return true;
      if (dt != null && dt !== "") return false;                       /* texto que no es una fecha: fila de resumen */
      if (Number.isInteger(sc) && sc >= 50 && sc <= 130 && r.filter(v => typeof v === "number").length >= 2) { noDate++; return true; }
      return false;
    });
    if (!body.length) return null;
    if (noDate) M.review.push(`${pl(noDate, "vuelta", "vueltas")} sin fecha en el Excel: se guarda${noDate > 1 ? "n" : ""} sin fecha.`);
    const H = { gir: hitCol(body, c, "gir", head, M), fw: hitCol(body, c, "fw", head, M), scr: hitCol(body, c, "scr", head, skipN ? { review: [] } : M) };
    const odd = {};
    const out = body.map((r, ix) => {
      const g = k => (c[k] >= 0 && !(r[c[k]] instanceof Date) ? numx(r[c[k]]) : null), tx = k => (c[k] >= 0 && r[c[k]] != null && !(r[c[k]] instanceof Date) && String(r[c[k]]).trim() ? String(r[c[k]]).trim() : null);
      const lim = (k, lo, hi) => { const v = g(k); if (v == null) return null; if (!Number.isInteger(v) || v < lo || v > hi) { odd[k] = (odd[k] || 0) + 1; return null; } return v; };
      let score = g("score"), tp = g("topar"), par = g("par"), dudoso = null;
      if (rel) { tp = score; score = null; }
      if (par != null && !(Number.isInteger(par) && par >= 27 && par <= 78)) { odd.par = (odd.par || 0) + 1; par = null; }
      if (tp != null && (!Number.isInteger(tp) || Math.abs(tp) > 50)) { odd.topar = (odd.topar || 0) + 1; tp = null; }
      /* ¿9 o 18 hoyos? Lo dice el Excel o el par; si no, un resultado de 18 hoyos no baja de 58 */
      let nh = g("holes"), nine = false; if (!(nh >= 1 && nh <= 18)) nh = null;
      if (nh == null) { if (par != null) { nh = par <= 40 ? 9 : 18; nine = nh === 9; } else if (score != null) nh = score >= 58 ? 18 : null; else nh = 18; }
      if (score != null) { const lo = nh === 9 ? 25 : nh === 18 ? 55 : 15, hi = nh === 9 ? 75 : 130; if (!Number.isInteger(score) || score < lo || score > hi) { badS++; score = null; tp = null; } }
      if (score != null && par != null && tp != null && score - par !== tp) { dudoso = "tp"; tp = null; }
      if (score != null && tp != null && par == null) par = score - tp;
      if (score != null && par != null && tp == null && !dudoso) tp = score - par;
      let ev = tx("event"), co = tx("course"), rnd = lim("rnd", 1, 8);
      /* «Torneo X - R2»: nombre del torneo y número de vuelta en la misma celda */
      const lab = splitLabel(ev || co);
      if (lab) { ev = lab.event; if (rnd == null) rnd = lab.rnd; if (!tx("event")) co = null; }
      const ty = tx("type") || (/(qualif|clasif|qualy)/i.test(ev || co || "") ? "Qualifying" : null);
      const sgv = k => { const v = g(k); if (v != null && Math.abs(v) > 20) { odd.sg = (odd.sg || 0) + 1; return null; } return v; };
      const sg = c.sg_tot >= 0 || c.sg_putt >= 0 ? { tot: sgv("sg_tot"), ott: sgv("sg_ott"), app: sgv("sg_app"), arg: sgv("sg_arg"), putt: sgv("sg_putt"), rec: sgv("sg_rec") } : null;
      if (sg && sg.tot == null && [sg.ott, sg.app, sg.arg, sg.putt].every(v => v != null)) sg.tot = sg.ott + sg.app + sg.arg + sg.putt + (sg.rec || 0);
      const G = H.gir[ix], F = H.fw[ix], S = H.scr[ix], fwN = F.N || lim("fwN", 1, 18);
      const L = nh || 18;
      return { date: parseDate(r[c.date]), course: co, event: ev, rnd, type: ty, score, par, tp, holes: nh, nine, dudoso,
        putts: lim("putts", L === 9 ? 5 : 15, 60), onep: lim("onep", 0, L), threep: lim("threep", 0, L), birdies: lim("birdies", 0, L), eagles: lim("eagles", 0, L), pars: lim("pars", 0, L), bogeys: lim("bogeys", 0, L), dbl: lim("dbl", 0, L), triples: lim("triples", 0, L), pen: lim("pen", 0, 20),
        gir: G.c != null ? (G.N && G.N !== L ? null : G.c) : null, girPct: G.p != null ? G.p : G.N && G.N !== L ? round(100 * G.c / G.N, 3) : null,
        fw: F.c != null ? F.c : null, fwN: F.c != null && fwN != null && fwN >= F.c ? fwN : null, fwPct: F.p != null ? F.p : null,
        scr: S.p != null ? S.p / 100 : S.N ? S.c / S.N : null, sg, used: false };
    }).filter(a => a.score != null || a.tp != null);
    if (badS) M.review.push(`${pl(badS, "vuelta", "vueltas")} con un resultado imposible: no se ${badS > 1 ? "usan" : "usa"}. Corrígelo en el Excel y vuelve a subirlo.`);
    for (const [k, n] of Object.entries(odd)) M.review.push(`${pl(n, "vuelta tiene", "vueltas tienen")} un valor imposible en ${LAB[k] || { par: "el par", topar: "el resultado sobre el par", rnd: "el número de vuelta", sg: "strokes gained", fwN: "el número de calles" }[k] || k}: se queda vacío.`);
    const nt = out.filter(a => a.dudoso).length; if (nt) M.review.push(`En ${pl(nt, "vuelta", "vueltas")} los golpes, el par y el resultado sobre el par no cuadran entre sí: dejo vacío el resultado sobre el par.`);
    const n9 = out.filter(a => a.nine).length; if (n9) M.review.push(`${pl(n9, "vuelta parece", "vueltas parecen")} de 9 hoyos por su par: ${n9 > 1 ? "no entran" : "no entra"} en las medias de 18 hoyos.`);
    /* filas repetidas */
    const seen = new Set(); let dup = 0; const uniq = out.filter(a => { const { used, nine, ...x } = a, k = JSON.stringify(x); if (seen.has(k)) { dup++; return false; } seen.add(k); return true; });
    if (dup) M.drop.push(`${pl(dup, "vuelta duplicada", "vueltas duplicadas")} en «${s.n}» (todos los datos iguales): se cuenta una sola vez.`);
    if (!uniq.length) return null;
    const cols = Object.fromEntries(Object.entries(c).filter(([k, v]) => k[0] !== "_" && v >= 0));
    if (!skipN) unusedCols(s, i, Object.values(cols), M);
    return { sheet: s, rows: uniq, cols: Object.keys(cols), under: c.under >= 0 && c.birdies === c.under, inferred: c._inf || [], colmap: { kind: "rounds", sheet: s.n, head: i, sig: sigOf(s, i), cols, names: namesOf(s, i, cols) } };
  }
  /* columnas del Excel que no se han reconocido: se dice cuáles son, para que nadie crea que se han leído */
  function unusedCols(s, hi, used, M) {
    const h = s.rows[hi] || [], u = h.map((x, j) => (x != null && String(x).trim() && !used.includes(j) && !PLAYER_COL.test(norm(x)) ? String(x).trim().slice(0, 30) : null)).filter(Boolean);
    if (u.length) M.drop.push(`Columnas de «${s.n}» que no uso: ${u.slice(0, 12).join(", ")}${u.length > 12 ? ` y ${u.length - 12} más` : ""}. Si alguna hace falta, pulsa «Corregir columnas».`);
  }
  /* firma de una estructura: nombre de la hoja + cabecera. Sirve para reconocer el mismo formato otra vez */
  function sigOf(s, i) { return norm(s.n) + "|" + ((s.rows[i] || []).map(norm).filter(Boolean).join("¦")); }
  const namesOf = (s, i, cols) => Object.fromEntries(Object.entries(cols).filter(([, v]) => v != null && v >= 0).map(([k, v]) => [k, norm((s.rows[i] || [])[v])]));
  /* un formato corregido a mano se vuelve a aplicar buscando cada columna por su NOMBRE, no por su posición */
  function matchMap(k, sheets) {
    for (const s of sheets.filter(x => x.n === k.sheet)) for (let i = 0; i < Math.min(s.rows.length, 25); i++) {
      const h = (s.rows[i] || []).map(norm);
      if (k.names) {
        const cols = {}; let ok = true;
        for (const [f, n] of Object.entries(k.names)) { const at = h.map((x, j) => (x === n ? j : -1)).filter(j => j >= 0); if (!n || at.length !== 1) { ok = false; break; } cols[f] = at[0]; }
        if (ok && Object.keys(cols).length) return { ...k, head: i, cols, sig: sigOf(s, i), manual: true };
      } else if (sigOf(s, i) === k.sig) {
        /* formato antiguo, sin nombres: solo vale si no hay huecos en la cabecera (con huecos las posiciones no son fiables) */
        const last = h.reduce((a, x, j) => (x ? j : a), -1);
        if (h.slice(0, last + 1).every(Boolean) && Object.values(k.cols || {}).every(v => v <= last)) return { ...k, head: i, names: namesOf(s, i, k.cols), manual: true };
        return { doubt: true };
      }
    }
    return null;
  }
  /* hoyo a hoyo sin nombres reconocibles: hoyo = 1…18, par = 3-5, golpes = cerca del par (los putts quedan ~2 por debajo) */
  function findHolesByContent(rows) {
    let best = null;
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const head = rows[i] || [];
      if (head.filter(x => typeof x === "string" && x.trim()).length < 2) continue;
      if (head.filter(x => x instanceof Date || typeof x === "number").length >= 3) continue;   /* es una fila de datos, no una cabecera */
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
      const cols = Array.from({ length: Math.min(width, 60) }, (_, j) => ({ j, name: head[j] != null && String(head[j]).trim() ? String(head[j]).trim().slice(0, 40) : `Columna ${XLcol(j)}`, ex: body.slice(0, 40).map(r => show(r[j])).filter(Boolean).slice(0, 3) }));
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
          rows.push([k, typeof v === "number" ? round(v, 3) : v instanceof Date ? iso(v) : String(v).trim(), ni >= 0 && r[ni] != null ? String(r[ni]).slice(0, 60) : ""]);
        }
        if (rows.length) out.push({ sheet: s.n, rows });
        break;
      }
    }
    return out;
  }

  /* ---------- hoyos de una pestaña ---------- */
  function readHoles(s, hh, M, opts, tot) {
    const hi = hh.i, ci = hh.ci, head = (s.rows[hi] || []).map(norm);
    pickPlayer(s, hi, M, opts); fixDates(s, hi, ci.date, M, opts);
    const cell = (r, k) => (ci[k] == null ? null : r[ci[k]]), rows = s.rows.slice(hi + 1), has = k => ci[k] != null;
    /* «Calle fallada: Sí» quiere decir lo contrario que «Calle: Sí» */
    const inv = {}; ["fw", "gir"].forEach(k => {
      if (!has(k)) return; const raw = rows.map(r => cell(r, k)), yn = raw.map(yesno), miss = MISS.test(head[ci[k]] || ""), nm = String(s.rows[hi][ci[k]]).trim(), W = k === "fw" ? "calles" : "greenes";
      const y = yn.filter(v => v === true).length, n = yn.filter(v => v === false).length, txt = raw.filter(v => typeof v === "string" && yesno(v) == null && v.trim()).length;
      if (miss) {
        if (y && n) { inv[k] = true; M.review.push(`La columna «${nm}» apunta los fallos, así que la he leído al revés (Sí = ${W} fallad${k === "fw" ? "as" : "os"}). Comprueba que es así.`); }
        else { ci[k] = null; M.review.push(`La columna «${nm}» solo apunta algunos fallos y no se sabe qué pasa cuando está vacía: no la uso para el porcentaje de ${W}.`); }
      } else if (k === "fw" && !y && txt) {   /* solo direcciones de fallo («Izq», «Der») y huecos */
        const f = raw.map(fwFromText); if (!f.some(v => v === true) && raw.some(v => v == null || v === "")) { ci[k] = null; M.review.push(`La columna «${nm}» solo dice hacia dónde falla y no cuándo acierta: no la uso para el porcentaje de calles.`); }
      }
    });
    const penUsed = has("pen") && rows.some(r => num(cell(r, "pen")) != null);
    const out = [], bad = { putts: 0, pen: 0 };
    for (const r of rows) {
      const hole = num(cell(r, "hole")), par = num(cell(r, "par")), sc = num(cell(r, "score"));
      if (r.some(isErr)) tot.errs++;
      if (hole == null || par == null || sc == null) { if (r.some(v => v != null && v !== "")) tot.skipped++; continue; }
      if (!Number.isInteger(hole) || !Number.isInteger(par) || !Number.isInteger(sc) || hole < 1 || hole > 18 || par < 3 || par > 6 || sc < 1 || sc > 15 || sc <= par - 4) { tot.skipped++; if (hole >= 1 && hole <= 18) tot.badHole++; continue; }
      const code = k => num(cell(r, k));
      let putts = num(cell(r, "putts")); if (putts != null && (!Number.isInteger(putts) || putts < 0 || putts > 7 || putts > sc)) { bad.putts++; putts = null; }
      let pen = penUsed ? num(cell(r, "pen")) || 0 : null; if (pen != null && (pen < 0 || pen > 6 || pen >= sc && pen > 0)) { bad.pen++; pen = null; }
      let gir = yesno(cell(r, "gir")), fw = par === 3 ? null : fwFromText(cell(r, "fw"));
      if (inv.gir && gir != null) gir = !gir; if (inv.fw && fw != null) fw = !fw;
      if (gir == null) gir = girFromText(cell(r, "land"));
      const blank = v => v == null || v === "";
      out.push({
        rowDate: cell(r, "date"), type: cell(r, "type"), event: cell(r, "event") || cell(r, "course"), rnd: num(cell(r, "round")),
        nokey: ["date", "event", "course", "round"].every(k => blank(cell(r, k))) && ["date", "event", "round"].some(has),
        h: hole, par, sc, gir, fw, lie: lieFromText(cell(r, "lie")), band: bandFromText(cell(r, "land")),
        putts, prox: num(cell(r, "prox")), pen, seq: cell(r, "seq") ? String(cell(r, "seq")).slice(0, 160) : null,
        codes: ci.c_tee != null || ci.c_dec != null ? { tee: code("c_tee"), app: code("c_app"), p5: code("c_p5"), wedge: code("c_wedge"), bunker: code("c_bunker"), putt1: code("c_putt1"), putt2: code("c_putt2"), dec: code("c_dec"), com: code("c_com") } : null,
      });
    }
    if (bad.putts) M.review.push(`${pl(bad.putts, "hoyo tiene", "hoyos tienen")} un número de putts imposible (más que golpes o más de 7): se ${bad.putts > 1 ? "quedan" : "queda"} sin putts.`);
    if (bad.pen) M.review.push(`${pl(bad.pen, "hoyo tiene", "hoyos tienen")} penalidades imposibles: se ${bad.pen > 1 ? "quedan" : "queda"} vacío${bad.pen > 1 ? "s" : ""}.`);
    /* prueba del nueve: con green en regulación, golpes − putts no puede pasar de par − 2 */
    const T = out.filter(h => h.gir != null && h.putts != null), wrong = T.filter(h => (h.sc - h.putts <= h.par - 2) !== h.gir).length;
    if (T.length >= 18 && wrong > T.length * 0.25) { out.forEach(h => { h.gir = null; h.band = null; }); M.review.push(`Los greenes no cuadran con los golpes y los putts en ${wrong} de ${T.length} hoyos: seguramente alguna columna no es la que parece. No uso los greenes ni el scrambling. Revisa las columnas.`); }
    /* huecos: se cuentan y se dicen */
    if (out.length) [["putts", "putts", h => h.putts], ["gir", "green", h => h.gir], ["fw", "calle", h => (h.par === 3 ? 1 : h.fw)]].forEach(([k, l, f]) => { if (!has(k) || (k === "gir" && T.length >= 18 && wrong > T.length * 0.25)) return; const n = out.filter(h => f(h) == null).length; if (n && n < out.length) M.review.push(`Falta el dato de ${l} en ${pl(n, "hoyo", "hoyos")}: esos hoyos no cuentan en su media.`); });
    if (out.length) unusedCols(s, hi, Object.values(ci).filter(v => v != null), M);
    return out;
  }

  function parseWorkbook(XLSX, wb, fileName, opts = {}) {
    const M = { ok: [], drop: [], review: [], players: [], dateAsk: false }, stat = {};
    const sheets = readSheets(XLSX, wb, stat), inspect = inspectSheets(sheets);
    const fail = (msg, code) => { const e = new Error(msg); e.code = code || "NEEDS_MAP"; e.inspect = inspect; return e; };
    if (stat.hidden.length) M.drop.push(`${pl(stat.hidden.length, "pestaña oculta", "pestañas ocultas")} sin leer: ${stat.hidden.map(n => `«${n}»`).join(", ")}. Si ${stat.hidden.length > 1 ? "hacen" : "hace"} falta, hazla${stat.hidden.length > 1 ? "s" : ""} visible${stat.hidden.length > 1 ? "s" : ""} en Excel y sube el archivo otra vez.`);
    if (!sheets.some(s => s.rows.length)) throw fail("El archivo no tiene ninguna pestaña visible con datos.", "EMPTY");
    if (stat.merged) M.ok.push("Había celdas combinadas: su valor vale para todas las filas que ocupan.");
    try { return build(sheets, fileName, opts, M, stat, inspect, fail); }
    catch (e) { if (!e.inspect) e.inspect = inspect; if (!e.code) e.code = "NEEDS_MAP"; throw e; }
  }
  function build(sheets, fileName, opts, M, stat, inspect, fail) {
    const NOVAL = " El Excel tiene fórmulas guardadas sin su resultado: ábrelo en Excel, guárdalo y vuelve a subirlo.";
    /* columnas elegidas a mano (ahora o en un Excel anterior con la misma estructura) */
    let cm = opts.colmap ? { ...opts.colmap, manual: true } : null;
    if (cm) { const s0 = sheets.find(x => x.n === cm.sheet); if (!s0) throw fail(`No existe la pestaña «${cm.sheet}».`); cm.sig = sigOf(s0, cm.head); cm.names = namesOf(s0, cm.head, cm.cols || {}); M.ok.push("Columnas leídas como las has indicado."); }
    if (!cm) for (const k of opts.knownMaps || []) { const m = matchMap(k, sheets); if (m && m.doubt) { M.review.push("Este formato se parece a uno que ya corregiste a mano, pero las columnas han cambiado de sitio. No lo aplico: revisa las columnas."); continue; } if (m) { cm = m; M.ok.push("Mismo formato que un Excel anterior: uso las columnas que indicaste entonces."); break; } }

    /* 1. Detalle hoyo a hoyo: es la base de todo. Se leen todas las pestañas visibles que lo tengan */
    let src = [];
    if (cm && cm.kind === "holes") sheets.forEach(s => {
      const i = s.n === cm.sheet ? cm.head : -1; let cols = null, hi = i;
      if (i >= 0) cols = cm.cols; else { const k = matchMap({ ...cm, sheet: s.n }, sheets); if (cm.names && k && !k.doubt) { cols = k.cols; hi = k.head; } }
      if (!cols) return;
      const ci = colIndex(s.rows[hi] || []); ["hole", "par", "score", "date", "event", "course", "round", "type", "putts", "gir", "fw", "pen"].forEach(k => delete ci[k]); Object.entries(cols).forEach(([k, v]) => { if (v != null && v >= 0) ci[k] = v; else delete ci[k]; }); src.push({ s, hh: { i: hi, ci } });
    });
    else if (!cm) {
      const pref = sheets.slice().sort((a, b) => (/(hole|hoyo)/.test(norm(b.n)) ? 1 : 0) - (/(hole|hoyo)/.test(norm(a.n)) ? 1 : 0));
      pref.forEach(s => { const hh = findHeader(s.rows, ["hole", "par", "score"]); if (hh) src.push({ s, hh }); });
      if (!src.length) for (const s of pref) { const hh = findHolesByContent(s.rows); if (hh) { src.push({ s, hh }); break; } }
    }
    const tot = { skipped: 0, errs: 0, badHole: 0 }; let lost = 0;
    const parts = src.map(x => { const d0 = M.drop.length, r0 = M.review.length; const holes = readHoles(x.s, x.hh, M, opts, tot); if (!holes.length) { M.drop.length = d0; M.review.length = r0; lost++; } return { ...x, holes }; }).filter(x => x.holes.length);
    if (!parts.length) {
      if (src.length && cm) throw fail("Con esas columnas no sale ningún hoyo válido (cada fila necesita hoyo, par y golpes)." + (stat.noval ? NOVAL : ""));
      let P = null; try { P = parseRoundsOnly(sheets, fileName, opts, M, cm, fail); } catch (e) { if (src.length) throw fail("La hoja de hoyos no tiene filas válidas (cada fila necesita hoyo, par y golpes)." + (stat.noval ? NOVAL : "")); if (stat.noval && e.code !== "PLAYERS") e.message += NOVAL; throw e; }
      return finish(P, sheets, fileName, opts, M, inspect);
    }
    if (parts.length > 1) M.ok.push(`He leído más de una pestaña con hoyos: ${parts.map(x => `«${x.s.n}»`).join(", ")}.`);
    else M.ok.push(`Detalle hoyo a hoyo leído de la pestaña «${parts[0].s.n}».`);
    const inf = [...new Set(parts.flatMap(x => x.hh.inf || []))];
    if (inf.length) M.review.push(`He reconocido ${inf.map(k => ({ hole: "el hoyo", par: "el par", score: "los golpes" })[k]).join(", ")} por los números y no por el nombre de la columna. Comprueba en «Corregir columnas» que son esas.`);
    if (tot.skipped) M.drop.push(`${pl(tot.skipped, "fila", "filas")} de hoyos sin hoyo, par o golpes válidos: no se ${tot.skipped > 1 ? "usan" : "usa"}.`);
    if (tot.errs) M.drop.push(`${pl(tot.errs, "fila", "filas")} con errores de Excel (#ERROR!, #REF!…): esas celdas no se usan.`);
    if (stat.noval) M.review.push("Hay fórmulas guardadas sin su resultado: esas celdas están vacías. Abre el archivo en Excel, guárdalo y vuelve a subirlo.");

    /* 2. Agrupa en vueltas. Cambia de vuelta si cambia la fecha, el torneo, el número o el tipo, o si se repite un hoyo.
          Salir por el 10 no parte la vuelta; un hoyo escrito dos veces seguidas, tampoco. */
    const rounds = []; let dupH = 0, confH = 0;
    parts.forEach(({ holes, s }) => {
      let cur = null, prev = null;
      for (const h of holes) {
        const evRaw = h.event == null ? "" : String(h.event), partialTag = /\(vuelta parcial\)/i.test(evRaw), ev = evRaw.replace(/\s*\(vuelta parcial\)\s*/i, "").trim();
        const key = [h.rowDate == null ? "" : String(h.rowDate), ev, h.rnd ?? "", norm(h.type)].join("|");
        const at = cur ? cur.holes.findIndex(x => x.h === h.h) : -1, same = cur && (key === cur.key || (h.nokey && !norm(h.type) && at < 0));
        if (same && at >= 0 && prev && prev.h === h.h) {
          const o = cur.holes[at];
          if (o.sc === h.sc && o.par === h.par && o.putts === h.putts) dupH++; else { confH++; cur.conf = true; }
          prev = h; continue;
        }
        if (!same || at >= 0) { cur = { key, sheet: s.n, rowDate: h.rowDate, typeRaw: h.type, event: ev, rnd: h.rnd, partialTag, holes: [] }; rounds.push(cur); }
        cur.holes.push(h); prev = h;
      }
    });
    if (dupH) M.drop.push(`${pl(dupH, "hoyo repetido", "hoyos repetidos")} (la misma línea dos veces): se cuenta${dupH > 1 ? "n" : ""} una sola vez.`);
    if (confH) M.review.push(`${pl(confH, "hoyo aparece", "hoyos aparecen")} dos veces seguidas con datos distintos: uso la primera línea. Comprueba cuál es la buena.`);
    /* vueltas enteras repetidas (mismo día y mismos golpes hoyo a hoyo) */
    const seen = new Map(), uniq = []; let dupR = 0;
    rounds.forEach(r => { const k = (parseDate(r.rowDate) || "s/f|" + norm(r.event) + "|" + (r.rnd ?? "")) + "|" + r.holes.slice().sort((a, b) => a.h - b.h).map(h => h.h + ":" + h.sc).join(","); if (r.holes.length >= 9 && seen.has(k)) { dupR++; const o = seen.get(k); if (!o.event) o.event = r.event; if (o.rnd == null) o.rnd = r.rnd; return; } seen.set(k, r); uniq.push(r); });
    if (dupR) M.drop.push(`${pl(dupR, "vuelta duplicada", "vueltas duplicadas")} (mismo día y mismos golpes en todos los hoyos): se cuenta una sola vez.`);

    /* 3. Detalle por vuelta (fechas, nombre, tipo, strokes gained) si existe */
    const HS = parts.map(x => x.s); let rs = null, rh = null;
    for (const s of sheets) { if (HS.includes(s)) continue; const h = findHeader(s.rows, ["score", "par"]); if (h && h.ci.hole == null) { rs = s; rh = h; break; } }
    const meta = [];
    if (rs) {
      const head = rs.rows[rh.i].map(norm), fi = f => head.findIndex(f);
      const idx = {
        date: fi(x => x === "date" || x === "fecha"), name: fi(x => x === "round" || x === "ronda" || x === "campo"), event: fi(x => x === "torneo" || x === "tournament"), dates: fi(x => /^fechas/.test(x)),
        rnd: fi(x => x === "vuelta"), type: fi(x => x === "type" || x === "tipo"), score: fi(x => x === "score" || x === "golpes"), par: head.indexOf("par"),
        sg_ott: fi(x => /^sg.*(drive|tee|salida)/.test(x)), sg_app: fi(x => /^sg.*(approach|aprox)/.test(x)), sg_arg: fi(x => /^sg.*(short|corto|around)/.test(x)), sg_putt: fi(x => /^sg.*putt/.test(x)), sg_tot: fi(x => /^sg.*(total)/.test(x)),
      };
      pickPlayer(rs, rh.i, M, opts); fixDates(rs, rh.i, idx.date, M, opts);
      for (const r of rs.rows.slice(rh.i + 1)) {
        const sc = num(r[idx.score]), par = num(r[idx.par]); if (sc == null || par == null) continue;
        const g = k => (idx[k] >= 0 ? r[idx[k]] : null), S = k => { const v = numx(g(k)); return v != null && Math.abs(v) <= 20 ? v : null; };
        meta.push({ date: parseDate(g("date")), name: g("name") ? String(g("name")) : null, event: g("event") ? String(g("event")) : null, dates: g("dates"), rnd: num(g("rnd")), type: g("type"), score: sc, par, sg: idx.sg_tot >= 0 ? { tot: S("sg_tot"), ott: S("sg_ott"), app: S("sg_app"), arg: S("sg_arg"), putt: S("sg_putt") } : null, used: false });
      }
      if (meta.length) M.ok.push(`Datos por vuelta leídos de «${rs.n}» (${pl(meta.length, "fila", "filas")}).`);
    }
    /* 3b. Estadísticas por vuelta (calles, putts, penalidades…) cuando no vienen hoyo a hoyo */
    const RS = parseRoundSheets(sheets, HS, null, M, opts), agg = RS ? RS.rows : [];
    if (agg.length) M.ok.push(`Datos por vuelta (${RS.cols.map(k => LAB[k]).filter(Boolean).join(", ") || "resultado"}) leídos de «${RS.sheet.n}» (${pl(agg.length, "vuelta", "vueltas")}).`);

    /* 4. Une cada vuelta con su fila de «por vuelta»: solo si coincide el resultado */
    const out = []; let approx = 0, mism = [];
    uniq.forEach((r, ix) => {
      const sc = sum(r.holes.map(h => h.sc)), par = sum(r.holes.map(h => h.par)), complete = r.holes.length === 18 && !r.partialTag, rDate = parseDate(r.rowDate);
      const free = meta.filter(x => !x.used), okS = x => x.score === sc;
      let m = free.find(x => x.date && x.date === rDate && okS(x)) || free.find(x => x.event && r.event && norm(x.event) === norm(r.event) && x.rnd != null && x.rnd === r.rnd)
        || (complete && !rDate ? free.find(x => okS(x) && x.par === par) : null) || null;
      if (!m && complete && rDate && !r.event) { const c = free.filter(x => okS(x) && x.par === par && !x.date); if (c.length === 1) m = c[0]; }
      if (m) m.used = true;
      let event = r.event || null, rnd = r.rnd;
      if (m && m.name && !event) { const mm = m.name.match(/^(.*?)\s*#\s*(\d+)\s*$/); if (mm) { event = mm[1].trim(); rnd = +mm[2]; } else event = m.name.trim(); }
      if (m && m.event && !event) event = m.event;
      let date = rDate || (m && m.date) || null, ap = false;
      if (!date && m && m.dates) { const st = rangeStart(m.dates); if (st) { date = st; ap = true; approx++; } }
      const type = typeOf(r.typeRaw) || (m && typeOf(m.type)) || null, name = `${event || date || "Vuelta " + (ix + 1)}${rnd ? " V" + rnd : ""}`;
      if (m && complete && (m.score !== sc || m.par !== par)) mism.push(`${name}: la hoja por vuelta dice ${m.score} golpes (par ${m.par}) y los hoyos suman ${sc} (par ${par}). Uso los hoyos.`);
      let ag = null;
      if (agg.length && date) { const nh = r.holes.length; ag = agg.find(a => !a.used && a.date === date && (a.holes == null || a.holes === nh) && (a.score != null ? a.score === sc : a.tp === sc - par)); if (ag) ag.used = true; }
      out.push({ date, approxDate: ap, event, rnd: rnd || null, type, score: sc, par, complete, conflict: r.conf || undefined, nHoles: r.holes.length, sg: m && m.sg && m.sg.tot != null && okS(m) ? m.sg : null, agg: ag ? aggOf(ag) : null,
        holes: r.holes.map(h => ({ h: h.h, par: h.par, sc: h.sc, gir: h.gir, fw: h.fw, lie: h.lie, band: h.band, putts: h.putts, prox: h.prox, pen: h.pen, seq: h.seq, codes: h.codes })) });
    });
    mism.slice(0, 6).forEach(x => M.review.push(x)); if (mism.length > 6) M.review.push(`Y ${mism.length - 6} vueltas más donde la hoja por vuelta no coincide con los hoyos.`);
    /* filas por vuelta sin hoyos: si ese día ya hay una vuelta con otro resultado, es una contradicción y no se usa */
    let clash = 0; const only = agg.filter(a => !a.used).filter(a => { const day = out.filter(r => r.date && r.date === a.date).length, rowsD = agg.filter(b => b.date && b.date === a.date).length; if (a.date && day && rowsD <= day) { clash++; return false; } return true; });
    if (clash) M.review.push(`${pl(clash, "fila", "filas")} de «${RS.sheet.n}» con la misma fecha que una vuelta pero otro resultado: no uso sus putts, calles ni penalidades.`);
    only.forEach(a => out.push({ date: a.date, approxDate: false, event: a.event || null, course: a.course, rnd: a.rnd || null, type: typeOf(a.type), score: a.score, par: a.par || null, tp: a.tp, complete: false, aggOnly: true, nHoles: a.holes || 18, sg: null, holes: [], agg: aggOf(a) }));
    const au = agg.filter(a => a.used).length;
    if (au) M.ok.push(`${pl(au, "vuelta completada", "vueltas completadas")} con los datos de su fila por vuelta (mismo día y mismo resultado).`);
    if (only.length) M.review.push(`${pl(only.length, "vuelta", "vueltas")} solo con totales, sin hoyo a hoyo: ${only.length > 1 ? "cuentan" : "cuenta"} en greenes, calles, scrambling y putts, pero no en el score medio.`);
    out.filter(r => !r.complete && !r.aggOnly).forEach(r => M.review.push(r.nHoles === 9 ? `${labelR(r)}: vuelta de 9 hoyos. No entra en el score medio.` : `${labelR(r)}: solo tiene ${r.nHoles} hoyos válidos de 18. Se guarda, pero no entra en las medias de score.`));
    if (approx) M.review.push(`${pl(approx, "vuelta", "vueltas")} sin fecha propia: pongo el primer día del torneo, que es lo que trae el Excel (sale con un asterisco).`);
    const un = meta.filter(x => !x.used).length; if (un && !agg.length) M.drop.push(`${pl(un, "fila", "filas")} de «${rs.n}» sin hoyos que coincidan: no se ${un > 1 ? "usan" : "usa"}.`);
    const usedMap = cm && cm.kind === "holes" ? cm : (x => ({ kind: "holes", sheet: x.s.n, head: x.hh.i, sig: sigOf(x.s, x.hh.i), cols: Object.fromEntries(Object.entries(x.hh.ci).filter(([, v]) => v != null)), names: namesOf(x.s, x.hh.i, x.hh.ci) }))(parts[0]);
    return finish({ out, used: HS.concat(RS ? [RS.sheet] : []), colmap: usedMap, codes: parts.some(x => x.holes.some(h => h.codes)) }, sheets, fileName, opts, M, inspect);
  }

  /* recuentos de una fila «por vuelta». Nunca se deduce cuántas calles había: o lo dice el Excel o el porcentaje se queda vacío */
  function aggOf(a) {
    const nh = a.holes || 18, x = a.girPct != null ? a.girPct * nh / 100 : null;
    return { fw: a.fw, fwN: a.fwN, fwPct: a.fwPct, putts: a.putts, onep: a.onep, threep: a.threep, pen: a.pen, gir: a.gir != null ? a.gir : x == null ? null : Math.abs(x - Math.round(x)) < 0.1 ? Math.round(x) : x, scr: a.scr,
      birdies: a.birdies, eagles: a.eagles, pars: a.pars, bogeys: a.bogeys, dbl: a.dbl, triples: a.triples };
  }

  /* Excel sin hoyo a hoyo: cada vuelta con sus totales (score, putts, birdies, % de greenes, calles, scrambling, SG) */
  function parseRoundsOnly(sheets, fileName, opts, M, cm, fail) {
    const RS = parseRoundSheets(sheets, [], cm, M, opts);
    if (!RS || !RS.rows.length) throw fail("No parece un Excel de estadísticas de golf: no encuentro ni el hoyo a hoyo (hoyo, par y golpes) ni una fila por vuelta con su fecha, su resultado y algún dato de golf.", "NOT_GOLF");
    M.ok.push(`El Excel no trae hoyo a hoyo: uso los datos de cada vuelta de «${RS.sheet.n}» (${pl(RS.rows.length, "vuelta", "vueltas")}: ${["resultado"].concat(RS.cols.map(k => LAB[k]).filter(Boolean)).join(", ")}).`);
    if (RS.inferred.includes("date")) M.review.push("He reconocido la columna de la fecha por su contenido, no por su nombre. Comprueba que es la de la vuelta.");
    if (RS.under) M.ok.push("«Holes under par» se cuenta como birdies o mejor (el Excel no separa birdies de eagles).");
    let inc = 0, unk = 0;
    const out = RS.rows.map(a => {
      const ag = aggOf(a);
      /* birdies, bogeys y dobles tienen que explicar el resultado. Si no, no se sabe qué falta: dobles y birdies se quedan vacíos */
      if (a.tp != null && a.holes === 18 && ag.birdies != null && ag.bogeys != null && ag.dbl != null) {
        const ex = a.tp - (-ag.birdies - 2 * (ag.eagles || 0) + ag.bogeys + 2 * ag.dbl + 3 * (ag.triples || 0));
        if (ex) { inc++; ag.unsure = true; if (ex > 0 && ag.triples == null) ag.dbl = null; else if (ex < 0 && ag.eagles == null) ag.birdies = null; else { ag.birdies = ag.bogeys = ag.dbl = ag.triples = ag.eagles = null; } }
      }
      if (a.holes == null) unk++;
      const nh = a.holes || 0;
      return { date: a.date, approxDate: false, event: a.event, course: a.course, rnd: a.rnd, type: typeOf(a.type), score: a.score, par: a.par, tp: a.tp, complete: nh === 18, roundOnly: true, nHoles: nh || null, sg: a.sg && a.sg.tot != null ? a.sg : null, holes: [], agg: ag };
    });
    if (inc) M.review.push(`En ${pl(inc, "vuelta", "vueltas")} los birdies, bogeys y dobles no explican el resultado (puede faltar un eagle o un triple). Dejo vacío ese dato y no doy su media, porque saldría falsa.`);
    if (unk) M.review.push(`${pl(unk, "vuelta", "vueltas")} con un resultado muy bajo y sin par ni número de hoyos: no sé si son de 9 o de 18, así que no ${unk > 1 ? "entran" : "entra"} en las medias.`);
    out.sort((x, y) => (x.date || "9").localeCompare(y.date || "9"));
    return { out, used: [RS.sheet], colmap: cm || RS.colmap, roundsOnly: true };
  }
  const MESA = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const dmyTxt = d => `${+d.slice(8)} ${MESA[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
  const labelR = r => `${r.event || (r.course ? r.course : "Vuelta sin torneo")}${r.rnd ? " V" + r.rnd : ""}${r.date ? ` (${dmyTxt(r.date)})` : ""}`;
  const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  /* 5. Lo que comparten los dos caminos: grupos, lo que falta por decir, resumen y resultado final */
  function finish(P, sheets, fileName, opts, M, inspect) {
    const out = P.out, cal = (opts.calendar || []).filter(e => e.a), fix = opts.fix || {};
    /* grupos: mismo torneo, o vueltas sin nombre en días seguidos del mismo tipo y campo */
    const groups = []; let last = null;
    out.slice().sort((a, b) => (a.date || "9").localeCompare(b.date || "9")).forEach(r => {
      let g;
      if (r.event) g = groups.find(x => x.k === norm(r.event) && (!r.date || !x.b || Math.abs(new Date(r.date) - new Date(x.b)) / 864e5 <= 21));
      else if (last && !last.event && last.ty === r.type && last.co === (r.course || "") && r.date && last.b && (new Date(r.date) - new Date(last.b)) / 864e5 <= 1) g = last;
      if (!g) { g = { k: r.event ? norm(r.event) : "", event: r.event || null, ty: r.type, co: r.course || "", a: r.date, b: r.date, rs: [] }; groups.push(g); }
      g.rs.push(r); if (r.date) { g.b = r.date; if (!g.a) g.a = r.date; } if (!r.event) last = g;
    });
    groups.forEach((g, i) => {
      g.id = `${g.k || "sin-nombre"}|${g.a || ""}|${i}`; const F = fix[g.id] || {}, all = fix["*"] || {};
      const near = (e, d) => g.a && e.a <= addDays(g.b || g.a, d) && (e.b || e.a) >= addDays(g.a, -d);
      const hit = cal.filter(e => near(e, 0)), sg = hit.length === 1 ? hit[0] : null;
      const need = { name: !g.event, type: g.rs.some(r => !r.type), par: g.rs.some(r => r.tp == null && r.par == null && r.score != null && !r.holes.length), fw: g.rs.some(r => !r.holes.some(h => h.fw != null) && !r.holes.length && r.agg && r.agg.fw != null && r.agg.fwN == null) };
      /* lo que escribe la persona en la vista previa: es un dato suyo, no una suposición */
      const nm = F.event && String(F.event).trim(), ty = F.type || all.type, par = +F.par, fw = +F.fw;
      g.rs.forEach(r => {
        const by = [];
        if (!r.event && nm) { r.event = nm; by.push("torneo"); }
        if (!r.type && ty) { r.type = typeOf(ty); by.push("tipo"); }
        if (r.par == null && r.tp == null && r.score != null && par >= (r.nHoles === 9 ? 27 : 54) && par <= 78) { r.par = par; r.tp = r.score - par; by.push("par"); }
        if (r.agg && r.agg.fw != null && r.agg.fwN == null && fw >= r.agg.fw && fw <= 18 && Number.isInteger(fw)) { r.agg.fwN = fw; by.push("calles"); }
        if (by.length) r.byHand = by;
      });
      g.need = need; g.sugg = sg ? { event: need.name ? sg.n : null, par: need.par ? sg.par : null } : null;
    });
    out.forEach(r => { r.id = roundKey(r); });
    const N = f => out.filter(f).length;
    const nn = N(r => !r.event), nt = N(r => !r.type), np = N(r => r.tp == null && r.par == null && r.score != null && !r.holes.length), nf = N(r => r.agg && r.agg.fw != null && r.agg.fwN == null && !r.holes.length), nd = N(r => !r.date);
    if (nn) M.review.push(`${pl(nn, "vuelta", "vueltas")} sin nombre de torneo en el Excel. Puedes escribirlo abajo.`);
    if (nt) M.review.push(`El Excel no dice si ${nt > 1 ? `${nt} vueltas son` : "1 vuelta es"} de torneo o de entrenamiento. Mientras no lo indiques, no cuenta${nt > 1 ? "n" : ""} como torneo.`);
    if (np) M.review.push(`${pl(np, "vuelta", "vueltas")} sin el par del campo: el resultado sobre el par se queda vacío. Puedes escribir el par abajo.`);
    if (nf) M.review.push(`El Excel da las calles acertadas en ${pl(nf, "vuelta", "vueltas")}, pero no cuántas calles había: el porcentaje se queda vacío. Puedes escribirlo abajo.`);
    /* resumen del Excel: no se usa para nada, pero se comprueba contra lo recalculado */
    const summ = sheets.find(s => /^(summary|resumen)/.test(norm(s.n))), summaryVals = []; let title = null;
    if (summ) for (const r of summ.rows) {
      if (!r || r[0] == null) continue;
      if (!title && typeof r[0] === "string" && r[0].length > (P.roundsOnly ? 3 : 8) && (r[1] == null || (P.roundsOnly && typeof r[1] === "string" && r[1].length > 15)) && !/^(metric|metrica)/i.test(r[0])) title = [r[0], r[1]].filter(Boolean).join(" - ").trim();
      if (r[1] != null && r[1] !== "") summaryVals.push([String(r[0]), r[1]]);
      for (let c = 1; c < r.length; c++) if (isErr(r[c])) M.drop.push(`La pestaña «${summ.n}» tiene un error de Excel en «${r[0]}» (${String(r[c]).trim()}). No se usa.`);
    }
    const allText = (title || "") + " " + sheets.map(s => s.rows.slice(0, 40).flat().filter(x => typeof x === "string").join(" ")).join(" "), sgAny = out.some(r => r.sg);
    const source = P.roundsOnly && /decade/i.test(allText) ? "DECADE" : /circles/i.test(allText) || (!P.roundsOnly && sgAny) ? "Circles" : /gameforge/i.test(allText) ? "GameForge" : /arccos/i.test(allText) ? "Arccos" : /upgame/i.test(allText) ? "Upgame" : /shot ?scope/i.test(allText) ? "Shot Scope" : P.codes ? "Libro de estadísticas" : "Excel";
    if (P.roundsOnly) M.ok.push("Sin hoyo a hoyo no hay medias por par 3, 4 y 5, rachas ni datos con y sin green.");
    const uq = a => [...new Set(a)];
    return { source, title, fileName, rounds: out, players: M.players, info: uq(M.ok), drop: uq(M.drop), review: uq(M.review), warnings: uq(M.review.concat(M.drop)), dateAsk: M.dateAsk,
      groups: groups.map(g => ({ id: g.id, event: g.event, course: g.co || null, a: g.a, b: g.b, n: g.rs.length, need: g.need, sugg: g.sugg })), summaryVals, extras: parseExtras(sheets, P.used), sgRef: sgRefOf(source, allText), roundsOnly: !!P.roundsOnly, sheets: sheets.map(s => s.n), colmap: P.colmap, inspect };
  }
  const sgRefOf = (source, txt) => source === "Circles" ? "la referencia «Female Pro Ready» de Circles" : /sg benchmark:?\s*lpga|lpga benchmark/i.test(txt) ? "la LPGA (referencia de su perfil en " + source + ")" : "la referencia de " + source;

  /* ---------- una vuelta, ¿es la misma que otra? ---------- */
  const holesKey = r => (r.holes && r.holes.length ? r.holes.slice().sort((a, b) => a.h - b.h).map(h => h.h + "." + h.sc).join("-") : "");
  function roundKey(r) {
    const a = r.agg || {}, t = holesKey(r) || [r.score, r.tp, a.putts, a.gir, a.fw ?? a.fwPct, a.birdies, a.bogeys].map(x => x ?? "").join("."); let h = 5381;
    for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return `${r.date || "s/f"}|${norm(r.event)}|${r.rnd || ""}|${r.score ?? r.tp}|${h.toString(36)}`;
  }
  /* «same»: la misma vuelta. «changed»: el mismo día, torneo y número de vuelta pero con otros golpes (un Excel corregido) */
  function compareRound(a, b) {
    if ((a.date || "") !== (b.date || "")) return null;
    const ha = holesKey(a), hb = holesKey(b), ev = norm(a.event) === norm(b.event), loose = ev || !a.event || !b.event;
    if (ha && hb && ha === hb) return "same";
    if (a.rnd && b.rnd && ev && a.event) { if (a.rnd !== b.rnd) return null; return ha === hb && a.score === b.score && roundKey(a) === roundKey(b) ? "same" : (!ha || !hb) && a.score === b.score ? "same" : "changed"; }
    if (!a.date) return roundKey(a) === roundKey(b) ? "same" : null;
    if (ha && hb) return null;
    if (!ha && !hb) return loose && a.score === b.score && a.tp === b.tp && roundKey({ ...a, event: "", rnd: "" }) === roundKey({ ...b, event: "", rnd: "" }) ? "same" : null;
    return loose && a.score === b.score && (a.rnd || 0) === (b.rnd || 0) ? "same" : null;   /* una con hoyos y otra solo con totales */
  }

  /* ---------- estadísticas ---------- */
  /* vuelta sin hoyo a hoyo: todo sale de sus totales. Lo que el Excel no trae es null, nunca 0 */
  function roundOnlyStats(r) {
    const A = r.agg || {}, nh = r.nHoles || 18;
    const dblP = A.dbl != null ? A.dbl + (A.triples || 0) : null, birdKnown = A.birdies != null, bogKnown = A.bogeys != null, dblKnown = dblP != null, eagles = A.eagles || 0;
    const known = birdKnown && bogKnown && dblKnown, girN = A.gir != null ? nh : 0, gir = A.gir || 0;
    let fw = 0, fwN = 0, fwEst = false;
    if (A.fw != null && A.fwN) { fw = A.fw; fwN = A.fwN; }
    else if (A.fwPct != null) { fwN = nh === 9 ? 7 : 14; fw = (A.fwPct * fwN) / 100; fwEst = true; }   /* solo es el peso de la vuelta en la media: los recuentos no se enseñan */
    const scrOpp = A.scr != null && girN ? nh - gir : 0, scrOk = scrOpp ? A.scr * scrOpp : 0; /* sin redondear: así cada vuelta da exactamente el % del Excel */
    return {
      eagles, birdies: A.birdies || 0, bogeys: A.bogeys || 0, dbl: dblP || 0, pars: A.pars != null ? A.pars : known ? nh - A.birdies - eagles - A.bogeys - dblP : null, countsKnown: known, birdKnown, bogKnown, dblKnown,
      tp: r.tp != null ? r.tp : r.score != null && r.par != null ? r.score - r.par : null, score: r.score, par: r.par,
      gir, girN, girH: 0, fw, fwN, fwEst, scrOpp, scrOk, scrEst: scrOpp > 0, scrOppH: 0, putts: A.putts != null ? A.putts : null, puttsN: A.putts != null ? nh : 0, onep: A.onep ?? null, threep: A.threep ?? null, pen: A.pen ?? null, penKnown: A.pen != null,
      girBird: 0, girBog: 0, noGirBog: 0, pg: 0, pgN: 0, par3: [], par4: [], par5: [], bOpp: 0, bOk: 0, front: null, back: null, bestRun: null, k: 1, roundOnly: true,
    };
  }
  function roundStats(r) {
    if (r.roundOnly) return roundOnlyStats(r);
    const H = r.holes;
    const res = { eagles: 0, birdies: 0, pars: 0, bogeys: 0, dbl: 0 };
    let gir = 0, girN = 0, fw = 0, fwN = 0, scrOpp = 0, scrOk = 0, putts = 0, puttsN = 0, onep = 0, threep = 0, pen = 0, penN = 0, fwEst = false;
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
      if (h.pen != null) { pen += h.pen; penN++; }
      if (h.codes) penN++;
      if (h.codes && h.codes.tee === 0) pen++;
      if (h.codes && h.codes.app === 0) pen++;
      if (h.h <= 9) { front += d; frontN++; } else { back += d; backN++; }
      if (i > 0 && sorted[i - 1].sc - sorted[i - 1].par >= 1) { bOpp++; if (d <= -1) bOk++; }
      if (d <= 0) { run++; bestRun = Math.max(bestRun, run); } else run = 0;
    });
    /* lo que no viene por hoyo se toma de la fila de la vuelta (calles, putts, penalidades) */
    const A = r.agg;
    if (A) {
      const p45 = H.filter(h => h.par >= 4).length;
      if (!fwN && A.fw != null && A.fw <= p45) { fwN = p45; fw = A.fw; }
      else if (!fwN && A.fwPct != null) { fwN = p45; fw = (A.fwPct * p45) / 100; fwEst = true; }
      if (!puttsN && A.putts != null) { putts = A.putts; puttsN = H.length; onep = A.onep ?? null; threep = A.threep ?? null; }
      if (!penN && A.pen != null) { pen = A.pen; penN = 1; }
    }
    const k = H.length ? 18 / H.length : 1;
    return {
      ...res, tp: r.score - r.par, score: r.score, par: r.par,
      gir, girN, girH: gir, fw, fwN, fwEst, scrOpp, scrOk, scrOppH: scrOpp, putts: puttsN ? putts : null, puttsN, onep: puttsN === H.length ? onep : null, threep: puttsN === H.length ? threep : null, pen: penN ? pen : null, penKnown: penN > 0, countsKnown: true, birdKnown: true, bogKnown: true, dblKnown: true,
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
  /* una vuelta sin tipo no es ni de torneo ni de práctica: solo cuenta en «todas» */
  const inBasis = (r, basis) => basis === "todas" || (basis === "torneo" ? r.type === "Torneo" : !!r.type && r.type !== "Torneo");
  const COVER = 0.9;   /* una media por vuelta solo se da si la tienen al menos 9 de cada 10 vueltas */
  const evName = r => r.event || "Sin nombre de torneo";
  function compute(allRounds, basis) {
    const rounds = allRounds.filter(r => r.complete && (r.score != null || r.tp != null) && inBasis(r, basis))
      .slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const n = rounds.length;
    if (!n) return { n: 0, basis };
    const st = rounds.map(r => ({ r, s: roundStats(r) }));
    const S = k => sum(st.map(x => x.s[k] || 0));
    const holesN = n * 18;
    /* vueltas de 9 hoyos y vueltas con solo totales: no entran en el score medio ni en los datos por hoyo,
       pero sí en greenes, calles, scrambling y putts (así lo calculan las apps de estadísticas) */
    const extra = allRounds.filter(r => !r.complete && inBasis(r, basis) && (r.aggOnly || (r.holes && r.holes.length >= 9)));
    const xs = extra.map(r => (r.aggOnly ? roundOnlyStats(r) : roundStats(r)));
    const X = k => sum(xs.map(x => x[k] || 0));
    const girN = S("girN") + X("girN"), fwN = S("fwN") + X("fwN"), scrOpp = S("scrOpp") + X("scrOpp"), puttsHoles = S("puttsN");
    /* putts por vuelta: media de las vueltas de 18 hoyos que los tienen (incluidas las de solo totales) */
    const putt18 = st.filter(x => x.s.puttsN === 18 && x.s.putts != null).map(x => ({ p: x.s.putts, t: x.s.threep, o: x.s.onep }))
      .concat(extra.filter(r => r.aggOnly && (r.nHoles || 18) === 18 && r.agg && r.agg.putts != null).map(r => ({ p: r.agg.putts, t: r.agg.threep, o: r.agg.onep })));
    const n18 = n + extra.filter(r => r.aggOnly && (r.nHoles || 18) === 18).length, puttOk = putt18.length > 0 && putt18.length >= n18 * COVER;
    /* si en alguna vuelta los birdies y dobles no explican el resultado, la media saldría falsa: no se da */
    const uns = st.some(x => x.r.agg && x.r.agg.unsure);
    const cov = f => { const v = st.map(f).filter(x => x != null && isFinite(x)); return v.length && v.length >= n * COVER ? mean(v) : null; };
    const tKnown = putt18.filter(x => x.t != null), oKnown = putt18.filter(x => x.o != null);
    const holeR = st.filter(x => !x.s.roundOnly), cntR = st.filter(x => x.s.countsKnown), birdR = st.filter(x => x.s.birdKnown);
    const p3 = st.flatMap(x => x.s.par3).concat(xs.flatMap(x => x.par3 || [])), p4 = st.flatMap(x => x.s.par4).concat(xs.flatMap(x => x.par4 || [])), p5 = st.flatMap(x => x.s.par5).concat(xs.flatMap(x => x.par5 || []));
    const parInfo = (arr, par) => ({ n: arr.length, avg: mean(arr), birdie: pct(arr.filter(v => v < par).length, arr.length), bogey: pct(arr.filter(v => v > par).length, arr.length) });
    const tps = st.map(x => x.s.tp).filter(v => v != null), allTp = tps.length === n;
    /* mejor y peor: sobre el par si se sabe en todas; si no, por golpes */
    const byS = allTp ? "tp" : st.every(x => x.s.score != null) ? "score" : "tp", rk = st.filter(x => x.s[byS] != null);
    const best = rk.reduce((a, b) => (b.s[byS] < a.s[byS] ? b : a)), worst = rk.reduce((a, b) => (b.s[byS] > a.s[byS] ? b : a));
    const sd = tps.length > 1 && tps.length >= n * COVER ? Math.sqrt(sum(tps.map(v => (v - mean(tps)) ** 2)) / (tps.length - 1)) : null;
    const m = {
      basis, n, holes: holesN,
      dateFrom: rounds.find(r => r.date) ? rounds.find(r => r.date).date : null,
      dateTo: rounds.slice().reverse().find(r => r.date) ? rounds.slice().reverse().find(r => r.date).date : null,
      events: [...new Set(rounds.map(evName))], tpN: tps.length, noType: allRounds.filter(r => r.complete && !r.type).length,
      score: cov(x => x.s.score), tp: cov(x => x.s.tp), sd,
      eagles: S("eagles"), birdiesT: S("birdies"), bogeysT: S("bogeys"), dblT: S("dbl"),
      birdies: uns && st.some(x => !x.s.birdKnown) ? null : cov(x => (x.s.birdKnown ? x.s.birdies + x.s.eagles : null)), bogeys: cov(x => (x.s.bogKnown ? x.s.bogeys : null)),
      birdiesOnly: uns && st.some(x => !x.s.birdKnown) ? null : cov(x => (x.s.birdKnown ? x.s.birdies : null)),
      dbl: uns && st.some(x => !x.s.dblKnown) ? null : cov(x => (x.s.dblKnown ? x.s.dbl : null)), pars: cov(x => x.s.pars),
      birdiePct: birdR.length && birdR.length >= n * COVER && !(uns && birdR.length < n) ? pct(sum(birdR.map(x => x.s.birdies + x.s.eagles)), birdR.length * 18) : null,
      gir: girN ? pct(S("gir") + X("gir"), girN) : null, girC: [Math.round(S("gir") + X("gir")), girN],
      fir: fwN ? pct(S("fw") + X("fw"), fwN) : null, firC: st.some(x => x.s.fwEst) || xs.some(x => x.fwEst) ? null : [S("fw") + X("fw"), fwN],
      scr: scrOpp ? pct(S("scrOk") + X("scrOk"), scrOpp) : null, scrC: st.some(x => x.s.scrEst) || xs.some(x => x.scrEst) ? null : [S("scrOk") + X("scrOk"), scrOpp],
      extraN: extra.length, extra9: extra.filter(r => !r.aggOnly).length, extraAgg: extra.filter(r => r.aggOnly).length, nAll: n + extra.length,
      putts: puttOk ? mean(putt18.map(x => x.p)) : null, puttsC: [S("putts"), puttsHoles],
      threep: puttOk && tKnown.length && tKnown.length >= putt18.length * COVER ? mean(tKnown.map(x => x.t)) : null,
      onep: puttOk && oKnown.length && oKnown.length >= putt18.length * COVER ? mean(oKnown.map(x => x.o)) : null,
      puttsGir: S("pgN") ? S("pg") / S("pgN") : null,
      girBird: S("girH") ? pct(S("girBird"), S("girH")) : null, girBog: S("girH") ? pct(S("girBog"), S("girH")) : null,
      noGirBog: S("scrOppH") ? pct(S("noGirBog"), S("scrOppH")) : null,
      bounce: S("bOpp") ? pct(S("bOk"), S("bOpp")) : null, bounceC: [S("bOk"), S("bOpp")],
      pen: cov(x => x.s.pen), penT: S("pen"), holeRounds: holeR.length,
      par3: mean(p3), par4: mean(p4), par5: mean(p5),
      parInfo: { 3: parInfo(p3, 3), 4: parInfo(p4, 4), 5: parInfo(p5, 5) },
      front: mean(st.map(x => x.s.front).filter(v => v != null)), back: mean(st.map(x => x.s.back).filter(v => v != null)),
      bestRun: holeR.length ? Math.max(...holeR.map(x => x.s.bestRun)) : null,
      best: { score: best.s.score, tp: best.s.tp, event: evName(best.r), rnd: best.r.rnd, date: best.r.date },
      worst: { score: worst.s.score, tp: worst.s.tp, event: evName(worst.r), rnd: worst.r.rnd, date: worst.r.date },
      list: st.map(x => ({ date: x.r.date, approx: x.r.approxDate, event: evName(x.r), rnd: x.r.rnd, type: x.r.type, score: x.s.score, par: x.s.par, tp: x.s.tp, birdies: x.s.birdKnown ? x.s.birdies + x.s.eagles : null, bogeys: x.s.bogKnown ? x.s.bogeys : null, dbl: x.s.dblKnown ? x.s.dbl : null, gir: x.s.girN === (x.r.nHoles || 18) ? Math.round(x.s.gir * 10) / 10 : null, fir: x.s.fwN ? pct(x.s.fw, x.s.fwN) : null, scr: x.s.scrOpp ? pct(x.s.scrOk, x.s.scrOpp) : null, putts: x.s.puttsN === 18 ? x.s.putts : null, threep: x.s.threep, pen: x.s.pen, sg: x.r.sg })),
    };
    /* por torneo */
    const evs = {};
    st.forEach(x => { const k = evName(x.r); (evs[k] = evs[k] || []).push(x); });
    m.byEvent = Object.entries(evs).map(([e, xs]) => ({
      event: e, n: xs.length, date: xs[0].r.date, type: xs[0].r.type, score: xs.every(x => x.s.score != null) ? mean(xs.map(x => x.s.score)) : null, tp: xs.every(x => x.s.tp != null) ? mean(xs.map(x => x.s.tp)) : null,
      birdies: xs.every(x => x.s.birdKnown) ? mean(xs.map(x => x.s.birdies + x.s.eagles)) : null, bogeys: xs.every(x => x.s.bogKnown) ? mean(xs.map(x => x.s.bogeys)) : null,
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
    if (n >= 6 && allTp && rounds.every(r => r.date)) {
      const h = Math.floor(n / 2);
      m.trend = { first: mean(tps.slice(0, h)), second: mean(tps.slice(n - h)), slope: corr(tps.map((_, i) => i), tps).slope };
    }
    /* qué mueve el score (r²), orientativo */
    if (n >= 6) {
      const V = [
        ["Birdies", x => (x.s.birdKnown ? x.s.birdies + x.s.eagles : null), true], ["Bogeys", x => (x.s.bogKnown ? x.s.bogeys : null), true], ["Dobles o peor", x => (x.s.dblKnown ? x.s.dbl : null), true],
        ["Greenes en regulación", x => (x.s.girN === (x.r.nHoles || 18) ? x.s.gir : null)], ["Calles acertadas", x => x.s.fwN ? x.s.fw / x.s.fwN : null], ["Scrambling", x => x.s.scrOpp ? x.s.scrOk / x.s.scrOpp : null],
        ["Putts", x => x.s.puttsN === 18 ? x.s.putts : null], ["3-putts", x => x.s.threep], ["Penalidades", x => x.s.pen],
        ["Score en pares 3", x => mean(x.s.par3), true], ["Score en pares 4", x => mean(x.s.par4), true], ["Score en pares 5", x => mean(x.s.par5), true],
        ["SG salida", x => x.r.sg ? x.r.sg.ott : null], ["SG aproximaciones", x => x.r.sg ? x.r.sg.app : null], ["SG juego corto", x => x.r.sg ? x.r.sg.arg : null], ["SG putt", x => x.r.sg ? x.r.sg.putt : null],
      ];
      m.drivers = V.map(([l, f, arith]) => {
        const pairs = st.map(x => [f(x), x.s.tp]).filter(p => p[0] != null && isFinite(p[0]) && p[1] != null);
        if (pairs.length < 6) return null;
        const c = corr(pairs.map(p => p[0]), pairs.map(p => p[1]));
        return c ? { l, r2: c.r2, up: c.slope > 0, n: pairs.length, arith: !!arith } : null;
      }).filter(Boolean).sort((a, b) => b.r2 - a.r2);
    }
    /* mejores contra peores vueltas */
    if (n >= 6 && allTp) {
      const k = Math.max(2, Math.floor(n / 4)), av = (xs, f) => { const v = xs.map(f); return v.every(x => x != null) ? mean(v) : null; };
      const sorted = st.slice().sort((a, b) => a.s.tp - b.s.tp);
      const grp = xs => ({
        n: xs.length, score: av(xs, x => x.s.score), tp: mean(xs.map(x => x.s.tp)), birdies: av(xs, x => (x.s.birdKnown ? x.s.birdies + x.s.eagles : null)), bogeys: av(xs, x => (x.s.bogKnown ? x.s.bogeys : null)),
        dbl: av(xs, x => (x.s.dblKnown ? x.s.dbl : null)), gir: pct(sum(xs.map(x => x.s.gir)), sum(xs.map(x => x.s.girN))), fir: pct(sum(xs.map(x => x.s.fw)), sum(xs.map(x => x.s.fwN))),
        scr: pct(sum(xs.map(x => x.s.scrOk)), sum(xs.map(x => x.s.scrOpp))), putts: xs.every(x => x.s.puttsN === 18) ? mean(xs.map(x => x.s.putts)) : null,
        threep: av(xs, x => x.s.threep), pen: av(xs, x => x.s.pen),
        names: xs.map(x => `${evName(x.r)}${x.r.rnd ? " V" + x.r.rnd : ""} (${x.s.score})`),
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
    const out = []; out.checked = 0;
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
      out.checked++;
      /* porcentaje dado como fracción con 2 decimales (0,47): el propio Excel lo ha redondeado a ±0,5 puntos */
      let tol = w[2];
      if (w[4] && val > 0 && val <= 1) { const dec = (String(v).split(".")[1] || "").length; val = round(val * 100, 1); if (dec <= 2) tol = Math.max(tol, 1); }
      else if (w[4] && Number.isInteger(val)) tol = Math.max(tol, 0.999);   /* el Excel lo da sin decimales */
      if (Math.abs(val - w[1]) <= tol + 1e-9) continue;
      out.push(`El resumen del Excel da ${val} en ${w[3]}; recalculado desde ${parsed.roundsOnly ? "las vueltas" : "los hoyos"} sale ${round(w[1], 2)}. Se usa el recalculado.`);
    }
    return out;
  }

  /* ---------- texto del análisis (reglas fijas, sin IA) ---------- */
  const f = (v, d = 1) => v == null ? "—" : Number(v).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
  const fs = (v, d = 1) => v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v), d);
  const ftp = v => v == null ? "—" : v === 0 ? "par" : fs(v, 0);
  const bw1 = x => (x.score != null ? `${x.score}${x.tp != null ? ` (${ftp(x.tp)})` : ""}` : ftp(x.tp));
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
    P.push(`${name} promedia ${m.score != null ? `${f(m.score, 2)} golpes${m.tp != null ? ` (${fs(m.tp, 2)} sobre el par)` : ""}` : `${fs(m.tp, 2)} sobre el par`} en ${m.n} vuelta${m.n > 1 ? "s" : ""} completa${m.n > 1 ? "s" : ""}${basisTxt}${m.events.length > 1 ? `, repartidas en ${m.events.length} ${m.basis === "torneo" ? "torneos" : "torneos o sesiones"}` : ""}. ` +
      `Su mejor vuelta fue ${bw1(m.best)} en ${m.best.event}${m.best.rnd ? " V" + m.best.rnd : ""} y la peor ${bw1(m.worst)} en ${m.worst.event}${m.worst.rnd ? " V" + m.worst.rnd : ""}` +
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
    if (m.pen != null && m.pen >= 0.5) weaknesses.push(`Penalidades${m.codes ? " o golpes de recuperación" : ""}: ${f(m.pen, 2)} por vuelta.`);
    if (m.sg) { const w = [["Salida", m.sg.ott], ["Aproximaciones", m.sg.app], ["Juego corto", m.sg.arg], ["Putt", m.sg.putt]].filter(c => c[1] != null && c[1] < -0.3).sort((a, b) => a[1] - b[1]); w.forEach(c => weaknesses.push(`${c[0]}: pierde ${f(-c[1], 2)} golpes por vuelta respecto a ${sgRef}.`)); }

    /* prioridades de entrenamiento: lo más alejado de la LPGA, reforzado por lo que más mueve su score */
    const drv = (m.drivers || []).filter(d => !d.arith);
    const pr = weak.map(x => ({ k: x.k, w: -x.z + (drv.slice(0, 4).some(d => (d.l.toLowerCase().includes("green") && x.k === "gir") || (d.l === "Scrambling" && x.k === "scr") || (/putt/i.test(d.l) && (x.k === "putts" || x.k === "threep")) || (d.l === "Calles acertadas" && x.k === "fir")) ? 0.5 : 0) }))
      .sort((a, b) => b.w - a.w);
    const seen = new Set(), priorities = [];
    for (const p of pr) { const t = FOCUS[p.k]; if (t && !seen.has(t)) { seen.add(t); priorities.push(t); } }
    if (m.sg) { const w = [["Salida", m.sg.ott, FOCUS.fir], ["Aproximaciones", m.sg.app, FOCUS.gir], ["Juego corto", m.sg.arg, FOCUS.scr], ["Putt", m.sg.putt, FOCUS.putts]].filter(c => c[1] != null).sort((a, b) => a[1] - b[1])[0]; if (w && w[1] < -0.3 && !seen.has(w[2])) { priorities.unshift(w[2]); seen.add(w[2]); } }
    if (m.dbl != null && m.dbl >= 0.6 && priorities.length < 4) priorities.push("Gestión del riesgo: evitar el doble bogey (salir de problemas a la primera)");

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

  /* Une vueltas de varios informes: la misma vuelta cuenta una vez y, si un informe posterior la trae corregida, vale la última */
  function mergeRounds(reports) {
    const out = [];
    for (const rep of reports) {
      const base = out.length;                        /* dentro de un mismo informe no se junta nada: ya viene revisado */
      for (const r of rep.data.rounds || []) {
        const i = out.findIndex((o, k) => k < base && compareRound(o, r));
        if (i < 0) { out.push(r); continue; }
        out[i] = r.holes && r.holes.length || !(out[i].holes && out[i].holes.length) || compareRound(out[i], r) === "changed" ? r : out[i];
      }
    }
    return out;
  }
  /* Informes guardados con el lector antiguo: se enseñan sin los datos que aquel lector suponía (par 72, penalidades 0, eagles o triples).
     Solo cambia lo que se ve; lo guardado no se toca. */
  function asOld(data) {
    if (!data || !Array.isArray(data.rounds) || (data.v || 1) >= PARSER) return data;
    const R0 = data.rounds, pen0 = R0.every(r => !(r.holes || []).some(h => h.pen || h.codes));
    return { ...data, rounds: R0.map(r => {
      const x = { ...r };
      if (x.parAssumed) { x.par = null; x.tp = null; }
      if (pen0 && x.holes && x.holes.length) x.holes = x.holes.map(h => ({ ...h, pen: null }));
      if (x.agg && (x.agg.triplesInf || x.agg.eaglesInf || x.agg.dblPlusExtra)) { x.agg = { ...x.agg }; if (x.agg.triplesInf || x.agg.dblPlusExtra) x.agg.dbl = null; if (x.agg.eaglesInf) x.agg.birdies = null; }
      return x;
    }) };
  }

  const basisFor = rounds => rounds.some(r => r.complete && r.type === "Torneo") ? "torneo" : "todas";

  G.GolfEngine = { PARSER, inspectWorkbook: (XLSX, wb) => inspectSheets(readSheets(XLSX, wb, {})), readBook, whose, sameName, compareRound, roundKey, asOld, inBasis, labelR, ftp, LPGA, METRICS, COMMON, SMALL_N, parseWorkbook, compute, analysis, checkSummary, lpgaZ, mergeRounds, basisFor, norm, f, fs, round, parseDate };
})(typeof window !== "undefined" ? window : globalThis);
