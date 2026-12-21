/* Área privada · lector del «Resumen Estadístico» de RFEG Golf Stats (rfegolfstats.es), en PDF.
   Se lee en el navegador con pdf.js (copia local en vendor/, licencia Apache 2.0): el archivo no sale del equipo
   hasta que se guarda en el área privada. Es un resumen de un torneo (medias de varias vueltas), no vuelta a vuelta,
   así que se guarda como un informe aparte y no se mezcla con las vueltas de los Excel. */
(function (G) {
  "use strict";
  const SECTIONS = ["Resultado", "Salida", "Aproximacion", "Aproximación", "Recuperacion", "Recuperación", "Putts", "Mental"];
  const SKIP = /^(Resumen Estadístico|Generado por|www\.rfegolfstats|Pagina \d|Página \d|Powered by)/i;
  const HEAD_COL = /^(Res\.?|% Rec\.|SGP)$/;

  /* pages: [[{s, x, y, w}]] (coordenadas PDF: y crece hacia arriba) */
  function parseItems(pages) {
    const out = { meta: {}, sections: [] };
    let sec = null, grp = null, last = null, cols = null, cont = false;
    const glue = (a, b) => (/[a-záéíóúñ]$/i.test(a) && /^[a-záéíóúñ]{1,3}\.?$/.test(b) ? a + b : (a + " " + b).trim());
    const lines = [];
    pages.forEach(items => {
      const L = [];
      items.filter(o => o.s && o.s.trim()).forEach(o => {
        const l = L.find(l => Math.abs(l.y - o.y) <= 2.5);
        if (l) l.it.push(o); else L.push({ y: o.y, it: [o] });
      });
      L.sort((a, b) => b.y - a.y).forEach(l => { l.it.sort((a, b) => a.x - b.x); lines.push(l.it); });
    });
    for (const it of lines) {
      const txt = it.map(o => o.s.trim()).join(" ");
      if (SKIP.test(txt)) continue;
      let m;
      if ((m = txt.match(/^Estadísticas (?:torneo|vuelta|periodo)?:?\s*(.+)$/i))) { out.meta.event = m[1].trim(); continue; }
      if (/^Nombre Jugador/i.test(txt)) {
        const parts = it.map(o => o.s.trim());
        const hi = parts.findIndex(p => /^HCP:?$/i.test(p));
        out.meta.player = parts.slice(1, hi > 0 ? hi : undefined).join(" ").trim();
        if (hi > 0 && parts[hi + 1]) out.meta.hcp = parts[hi + 1];
        continue;
      }
      if (/^Vuelta:/i.test(txt)) { out.meta.round = txt.replace(/^Vuelta:\s*/i, ""); continue; }
      const lab = it.filter(o => o.x < 165), val = it.filter(o => o.x >= 165);
      const label = lab.map(o => o.s.trim()).join(" ").trim();
      /* sección (barra azul del PDF) */
      if (!val.length && it.length === 1 && it[0].x <= 52 && SECTIONS.includes(label)) {
        const name = label.replace("Aproximacion", "Aproximación").replace("Recuperacion", "Recuperación");
        sec = out.sections.find(s => s.name === name);
        cont = !!sec;                                         // la sección sigue en otra página
        if (!sec) { sec = { name, groups: [] }; out.sections.push(sec); }
        grp = null; last = null; continue;
      }
      if (!sec) continue;
      /* cabecera de un bloque: «Res. Ref. Temp. Muestra.» y su título a la izquierda */
      if (val.length && HEAD_COL.test(val[0].s.trim())) {
        cols = val.map(o => ({ t: o.s.trim(), x: o.x + (o.w || 0) / 2 }));
        if (cont && sec.groups.length) { grp = sec.groups[sec.groups.length - 1]; cont = false; last = { kind: "skip" }; continue; }  // cabecera repetida al cambiar de página
        cont = false;
        grp = { title: label, cols: cols.map(c => c.t), rows: [] };
        sec.groups.push(grp); last = { kind: "h", ref: grp }; continue;
      }
      if (last && last.kind === "skip" && !val.length) continue;  // título repetido de la cabecera de la página nueva
      /* la cabecera sigue en la línea de abajo («Up & Down -» / «Fairway», «S.G.Te» / «mp.») */
      if (last && last.kind === "h" && val.length && val.every(o => !/\d/.test(o.s))) {
        if (label) last.ref.title = glue(last.ref.title, label);
        val.forEach(o => { const cx = o.x + (o.w || 0) / 2; let k = 0, d = 1e9; cols.forEach((c, i) => { const dd = Math.abs(c.x - cx); if (dd < d) { d = dd; k = i; } }); last.ref.cols[k] = glue(last.ref.cols[k], o.s.trim()); });
        continue;
      }
      if (!val.length) {
        /* texto que sigue en la línea de abajo (títulos o etiquetas largas) */
        if (!label) continue;
        if (last && last.kind === "h") last.ref.title = glue(last.ref.title, label);
        else if (last && last.kind === "r") last.ref.l = glue(last.ref.l, label);
        continue;
      }
      if (!grp || !cols) continue;
      const v = cols.map(() => "");
      val.forEach(o => {
        const cx = o.x + (o.w || 0) / 2;
        let k = 0, d = 1e9;
        cols.forEach((c, i) => { const dd = Math.abs(c.x - cx); if (dd < d) { d = dd; k = i; } });
        if (d > 45) { out.lost = (out.lost || 0) + 1; return; }
        v[k] = (v[k] ? v[k] + " " : "") + o.s.trim();
      });
      const row = { l: label, v };
      grp.rows.push(row); last = { kind: "r", ref: row };
    }
    /* el bloque «Mental» no trae título: se queda con el de la sección */
    out.sections.forEach(s => s.groups.forEach(g => { if (!g.title) g.title = s.name; }));
    return out;
  }

  /* números: «83.33%» → 83.33 · «0 / 3» → 0 · «4.32 / 4.67» → 4.32 · «19 (100.00%)» → 19.
     La celda tiene que ser exactamente un número, una pareja «a / b» o «a (b%)». Si trae otra cosa (dos valores pegados, texto), no se adivina: vacío. */
  const N1 = "[-−+]?\\d+(?:[.,]\\d+)?\\s*%?", NUM = new RegExp(`^(${N1})(?:\\s*\\/\\s*(${N1}))?(?:\\s*\\(\\s*${N1}\\s*\\))?$`);
  const toN = t => +t.replace("−", "-").replace(",", ".").replace(/[%\s]/g, "");
  const num = s => { const m = s == null ? null : String(s).trim().match(NUM); return m ? toN(m[1]) : null; };
  const den = s => { const m = s == null ? null : String(s).trim().match(NUM); return m && m[2] ? toN(m[2]) : null; };
  function find(st, secRx, grpRx, rowRx) {
    for (const s of st.sections) {
      if (!secRx.test(s.name)) continue;
      for (const g of s.groups) {
        if (grpRx && !grpRx.test(g.title)) continue;
        const r = g.rows.find(r => rowRx.test(r.l));
        if (r) return { res: num(r.v[0]), ref: num(r.v[1]), temp: num(r.v[2]), n: r.v[3] || "", raw: r.v };
      }
    }
    return null;
  }
  /* las cifras clave que se comparan entre torneos: [clave, apartado, bloque, fila, nombre, mínimo, máximo, ¿porcentaje?] */
  const KEYS = [
    ["score", /Resultado/, /Vueltas completas/i, /^Score/i, "Score medio", 55, 130],
    ["p3", /Resultado/, /PARES/i, /^Pares 3/i, "Media en pares 3", 1, 9], ["p4", /Resultado/, /PARES/i, /^Pares 4/i, "Media en pares 4", 2, 10], ["p5", /Resultado/, /PARES/i, /^Pares 5/i, "Media en pares 5", 2, 12],
    ["fir", /Salida/, /Precisi/i, /^Cogidas/i, "Calles", 0, 100, 1], ["gir", /Aproximaci/, /^Green en regulaci/i, /^Cogidos/i, "Greenes en regulación", 0, 100, 1],
    ["ud", /Recuperaci/, /Promedio/i, /^Up & Down$/i, "Up & down", 0, 100, 1], ["ss", /Recuperaci/, /Promedio/i, /^Sand Save$/i, "Salvadas de bunker", 0, 100, 1], ["scr", /Recuperaci/, /Promedio/i, /^Scramble U&D/i, "Scrambling", 0, 100, 1],
    ["putts", /Putts/, /Promedio de Putts/i, /^Por vuelta/i, "Putts por vuelta", 15, 60], ["3p", /Putts/, /Promedio de Putts/i, /3 Putts/i, "Greenes a 3 putts", 0, 18],
    ["sgp", /Putts/, /Strokes Gained/i, /^SGP Promedio/i, "Strokes gained putt", -20, 20],
  ];
  function metrics(st, msg) {
    const k = {}, no = [], M = msg || { drop: [], review: [] };
    const zero = n => /^0([.,]0+)?(\s*[(/].*)?$/.test(String(n || "").trim());
    for (const [key, a, b, c, name, lo, hi, pc] of KEYS) {
      const x = find(st, a, b, c); if (!x) { no.push(name); continue; }
      const raw = String(x.raw[0] || "").trim(), out = v => v != null && (v < lo || v > hi);
      if (raw && x.res == null) M.review.push(`${name}: el PDF pone «${raw}» y no es un número claro. Se queda vacío.`);
      if (out(x.res)) { M.review.push(`${name}: ${raw} no es un valor posible. Se queda vacío.`); x.res = null; x.raw[0] = ""; }
      if (out(x.ref)) x.ref = null; if (out(x.temp)) x.temp = null;
      /* muestra 0: no lo ha hecho ninguna vez, así que un «0%» no significa nada */
      if (x.res != null && zero(x.n) && (pc || key === "score")) { if (x.res !== 0) M.review.push(`${name}: el PDF da ${raw} con una muestra de 0. Se queda vacío.`); x.res = null; x.raw[0] = ""; }
      const d = den(x.n), n0 = num(x.n);
      if (pc && x.res != null && d && n0 != null && Math.abs(100 * n0 / d - x.res) > 1.5) { M.review.push(`${name}: el porcentaje (${raw}) no cuadra con su muestra (${x.n}). Se queda vacío.`); x.res = null; x.raw[0] = ""; }
      if (x.res != null) k[key] = x; else no.push(name);
    }
    /* penalidades: solo si están las dos partes; con una sola, el total saldría falso */
    const pt = find(st, /Resultado/, /Otras/i, /^Penalidad desde/i), po = find(st, /Resultado/, /Otras/i, /^Otras penalidades/i);
    if (pt && po && pt.res != null && po.res != null) k.pen = { res: pt.res + po.res, ref: null, temp: pt.temp != null && po.temp != null ? pt.temp + po.temp : null };
    else no.push("Penalidades");
    const men = st.sections.find(s => /Mental/.test(s.name));
    if (men) { const rows = men.groups.flatMap(g => g.rows), rs = rows.map(r => num(r.v[0])); if (rs.length && rs.every(x => x != null && x >= 0 && x <= 10)) k.mental = { res: rs.reduce((a, b) => a + b, 0) / rs.length, ref: 6, temp: null }; }
    const n = k.score ? num(k.score.n) : null; k.n = n != null && Number.isInteger(n) && n >= 1 && n <= 40 ? n : null;
    if (k.score && k.n == null) M.review.push("El PDF no dice claramente cuántas vueltas resume.");
    M.missing = no;
    return k;
  }
  /* qué es mejor en cada fila: más bajo (golpes, fallos, metros, penalidades) o más alto */
  const LOWER = /^(Score|Pares \d|Penalidad|Otras penalidades|Score no FIR|Falladas|Fallados|Sin posibilidad|greenes a 3|Por vuelta|\d|>|Conversion)/i;
  function better(sec, grp, label, res, ref) {
    if (res == null || ref == null || res === ref || /Izquierda|Derecha|posibilidad/i.test(label)) return 0;
    let low = LOWER.test(label);
    if (/Precisi[oó]n a bandera/i.test(grp)) low = true;                 // metros a bandera
    else if (/Greenes en Regulaci|Conversi|Control de la fuerza|Strokes Gained|Up & Down -/i.test(grp)) low = /Control de la fuerza/i.test(grp);
    else if (/^Por vuelta|3 Putts/i.test(label)) low = true;
    return (low ? res < ref : res > ref) ? 1 : -1;
  }

  async function loadPdfJs() {
    if (G.__pdfjs) return G.__pdfjs;
    const lib = await import("/privado/vendor/pdf.min.mjs");
    lib.GlobalWorkerOptions.workerSrc = "/privado/vendor/pdf.worker.min.mjs";
    return (G.__pdfjs = lib);
  }
  const MAX_PAGES = 40;
  const err = (msg, code) => { const e = new Error(msg); e.code = code; return e; };
  async function parse(buf) {
    const lib = await loadPdfJs(); let doc;
    try { doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false, verbosity: 0 }).promise; }  // copia: pdf.js se queda con el búfer
    catch (e) {
      if (e && e.name === "PasswordException") throw err("Este PDF tiene contraseña. Guárdalo sin contraseña y vuelve a subirlo.", "PASS");
      throw err("El PDF está dañado o incompleto y no se puede abrir. Descárgalo otra vez de rfegolfstats.es.", "BROKEN");
    }
    if (doc.numPages > MAX_PAGES) throw err(`El PDF tiene ${doc.numPages} páginas: no es el «Resumen Estadístico» de un torneo.`, "NOT_RFEG");
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), tc = await pg.getTextContent();
      pages.push(tc.items.map(o => ({ s: o.str, x: o.transform[4], y: o.transform[5], w: o.width })));
    }
    return read(pages);
  }
  /* de los textos con su posición al resultado final, con lo entendido, lo descartado y lo que hay que revisar */
  function read(pages) {
    const text = pages.flat().map(o => o.s).join(" ");
    if (text.replace(/\s/g, "").length < 40) throw err("Este PDF es una foto o un escaneo: no tiene texto que se pueda leer sin riesgo de error. Descarga el original de rfegolfstats.es.", "SCAN");
    if (!/Resumen\s+Estad[ií]stico/i.test(text) || !/rfegolfstats/i.test(text)) { const e = err("Este PDF no es un «Resumen Estadístico» de RFEG Golf Stats (rfegolfstats.es). De momento es el único PDF que se lee.", "NOT_RFEG"); e.notRfeg = true; throw e; }
    const st = parseItems(pages), M = { ok: [], drop: [], review: [] };
    const rows = st.sections.reduce((a, x) => a + x.groups.reduce((b, g) => b + g.rows.length, 0), 0);
    if (!st.sections.length || !rows) throw err("He abierto el PDF pero no encuentro sus tablas de estadísticas. Puede que la aplicación haya cambiado el formato.", "NO_TABLES");
    const sum = metrics(st, M);
    if (!KEYS.some(([k]) => sum[k])) throw err("He encontrado las tablas del PDF, pero ninguna cifra clara. No se guarda nada.", "NO_TABLES");
    /* resto de celdas: si una casilla no es un número claro, se dice */
    let odd = 0; st.sections.forEach(s => s.groups.forEach(g => g.rows.forEach(r => { if (r.v[0] && num(r.v[0]) == null) { odd++; r.v[0] = ""; } })));
    if (odd > M.review.filter(x => /número claro/.test(x)).length) M.review.push(`${odd} casilla${odd > 1 ? "s" : ""} del PDF sin un número claro: se quedan vacías.`);
    if (st.lost) M.review.push(`${st.lost} valor${st.lost > 1 ? "es" : ""} del PDF fuera de sus columnas: no se usan.`);
    if (!st.meta.player) M.review.push("El PDF no dice de qué jugadora es.");
    if (!st.meta.event) M.review.push("El PDF no dice el nombre del torneo. Escríbelo abajo.");
    if (M.missing.length) M.review.push(`No vienen en el PDF, o no están claros: ${M.missing.join(", ")}. Se quedan vacíos.`);
    M.ok.push(`${st.sections.length} apartados: ${st.sections.map(x => x.name).join(", ")}.`, `${rows} filas con su resultado, la referencia y su media de la temporada.`);
    if (st.meta.round) M.ok.push(`Solo es de la vuelta: ${st.meta.round}.`);
    M.ok.push("Es un resumen de un torneo: se guarda como informe aparte y no se mezcla con las vueltas de los Excel.");
    return { ...st, sum, info: M.ok, drop: M.drop, review: M.review };
  }
  G.RFEG = { parse, read, parseItems, metrics, better, num };
  if (typeof module !== "undefined") module.exports = G.RFEG;
})(typeof window !== "undefined" ? window : globalThis);
