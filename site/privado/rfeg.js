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
        v[k] = (v[k] ? v[k] + " " : "") + o.s.trim();
      });
      const row = { l: label, v };
      grp.rows.push(row); last = { kind: "r", ref: row };
    }
    /* el bloque «Mental» no trae título: se queda con el de la sección */
    out.sections.forEach(s => s.groups.forEach(g => { if (!g.title) g.title = s.name; }));
    return out;
  }

  /* números: «83.33%» → 83.33 · «0 / 3» → 0 · «4.32 / 4.67» → 4.32 · «79.31 %» → 79.31 */
  const num = s => { if (s == null) return null; const m = String(s).replace(",", ".").match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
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
  /* las cifras clave que se comparan entre torneos */
  function metrics(st) {
    const k = {};
    const put = (key, x) => { if (x && x.res != null) k[key] = x; };
    put("score", find(st, /Resultado/, /Vueltas completas/i, /^Score/i));
    put("p3", find(st, /Resultado/, /PARES/i, /^Pares 3/i));
    put("p4", find(st, /Resultado/, /PARES/i, /^Pares 4/i));
    put("p5", find(st, /Resultado/, /PARES/i, /^Pares 5/i));
    put("fir", find(st, /Salida/, /Precisi/i, /^Cogidas/i));
    put("gir", find(st, /Aproximaci/, /^Green en regulaci/i, /^Cogidos/i));
    put("ud", find(st, /Recuperaci/, /Promedio/i, /^Up & Down$/i));
    put("ss", find(st, /Recuperaci/, /Promedio/i, /^Sand Save$/i));
    put("scr", find(st, /Recuperaci/, /Promedio/i, /^Scramble U&D/i));
    put("putts", find(st, /Putts/, /Promedio de Putts/i, /^Por vuelta/i));
    put("3p", find(st, /Putts/, /Promedio de Putts/i, /3 Putts/i));
    put("sgp", find(st, /Putts/, /Strokes Gained/i, /^SGP Promedio/i));
    const pt = find(st, /Resultado/, /Otras/i, /^Penalidad desde/i), po = find(st, /Resultado/, /Otras/i, /^Otras penalidades/i);
    if (pt || po) k.pen = { res: (pt ? pt.res || 0 : 0) + (po ? po.res || 0 : 0), ref: null, temp: (pt ? pt.temp || 0 : 0) + (po ? po.temp || 0 : 0) };
    const men = st.sections.find(s => /Mental/.test(s.name));
    if (men) { const rs = men.groups.flatMap(g => g.rows).map(r => num(r.v[0])).filter(x => x != null); if (rs.length) k.mental = { res: rs.reduce((a, b) => a + b, 0) / rs.length, ref: 6, temp: null }; }
    const sc = k.score; k.n = sc ? num(sc.n) : null;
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
  async function parse(buf) {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;  // copia: pdf.js se queda con el búfer
    const pages = [];
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const pg = await doc.getPage(i), tc = await pg.getTextContent();
      pages.push(tc.items.map(o => ({ s: o.str, x: o.transform[4], y: o.transform[5], w: o.width })));
    }
    const text = pages.flat().map(o => o.s).join(" ");
    if (!/Resumen Estad[ií]stico/i.test(text) || !/rfegolfstats/i.test(text)) {
      const e = new Error("Este PDF no parece un «Resumen Estadístico» de RFEG Golf Stats (rfegolfstats.es).");
      e.notRfeg = true; throw e;
    }
    const st = parseItems(pages);
    if (!st.sections.length) throw new Error("He abierto el PDF pero no encuentro sus tablas de estadísticas.");
    return { ...st, sum: metrics(st) };
  }
  G.RFEG = { parse, parseItems, metrics, better, num };
  if (typeof module !== "undefined") module.exports = G.RFEG;
})(typeof window !== "undefined" ? window : globalThis);
