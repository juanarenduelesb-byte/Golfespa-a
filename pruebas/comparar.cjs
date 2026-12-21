/* Pasa cada Excel ficticio por el lector y compara valor a valor con esperado.json.
   node comparar.cjs            → lector de esta rama       SITE=/otra/ruta/site/privado/ node comparar.cjs → otra versión
   node comparar.cjs C16        → un solo caso, con todo el detalle */
const fs = require("fs"), path = require("path"), D = __dirname + "/", P = process.env.SITE || path.join(__dirname, "../site/privado/");
global.window = globalThis; const XLSX = require(P + "xlsx.full.min.js"); (0, eval)(fs.readFileSync(P + "engine.js", "utf8")); const E = globalThis.GolfEngine;
const HOY = "2026-12-22", JUG = "Lucía Prueba Sánchez";
const n = v => (typeof v === "string" ? E.norm(v) : v), eq = (a, b) => (a == null && b == null) || (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.051 : n(a) === n(b));
const GEN = /^(Este Excel no trae hoyo a hoyo|El Excel no trae hoyo a hoyo|Sin hoyo a hoyo|Columnas de)/;
function run(c) {
  const r = { id: c.id, t: c.title, d: [], ok: 0, tot: 0, W: [], silent: 0 }; let p = null, m = null;
  try {
    const buf = fs.readFileSync(D + "xlsx/" + c.file), wb = E.readBook ? E.readBook(XLSX, buf, c.file) : XLSX.read(buf, { cellDates: true, dense: false });
    p = E.parseWorkbook(XLSX, wb, c.file, { calendar: c.calendar || [], knownMaps: c.knownMaps || [], player: JUG, today: HOY }); m = E.compute(p.rounds, "todas"); if (!m.n) r.rej = "ninguna vuelta completa";
  } catch (e) { r.rej = e.message; }
  r.p = p; r.m = m;
  /* todo lo que lee la persona antes de guardar */
  const W = p ? [...new Set([...(p.review || []), ...(p.drop || []), ...p.warnings, ...p.info, ...E.checkSummary(p, m)])] : []; r.W = W;
  const col = W.filter(w => /^Columnas de/.test(w)), warned = c.warn ? W.filter(w => !GEN.test(w)).concat(/column/.test(c.warn) || c.blankOk ? col : []).some(w => new RegExp(c.warn, "i").test(w)) : null; let blank = 0;
  const cmp = (k, ex, got, free) => {
    if (free) return; r.tot++; if (eq(ex, got)) { r.ok++; return; }
    const kind = ex == null ? "INVENTADO" : got == null ? "vacío" : "ERRÓNEO"; if (kind === "vacío") { blank++; if (c.blankOk && warned) { r.ok++; return; } }
    if (kind !== "vacío" && !warned) r.silent++;
    r.d.push(`${kind} ${k}: esperado ${ex == null ? "vacío" : typeof ex === "number" ? +ex.toFixed(2) : ex}, sale ${got == null ? "vacío" : typeof got === "number" ? +got.toFixed(2) : got}`);
  };
  if (!c.exp.accept) { r.tot = 1; if (r.rej) r.ok = 1; else { r.silent++; r.d.push(`ACEPTADO como golf: ${m.n} vueltas`); } }
  else if (r.rej) { r.tot = c.exp.rounds.length * 8 + Object.keys(c.exp.m).filter(k => !(c.free || []).includes(k)).length; r.d.push("NO LEÍDO: " + r.rej); }
  else {
    const G = p.rounds.map(x => ({ ...x })), F = f => G.findIndex(g => !g._u && f(g));
    const tpOf = g => (g.tp != null ? g.tp : g.par != null && g.score != null ? g.score - g.par : null);
    const ord = c.exp.rounds.map(x => { let j = F(g => g.score === x.score && g.date === x.date && (g.nHoles ?? null) === x.nHoles); if (j < 0) j = F(g => g.score === x.score && (g.nHoles ?? null) === x.nHoles); if (j < 0) j = F(g => g.date === x.date); if (j >= 0) G[j]._u = 1; return j; });
    c.exp.rounds.forEach((x, i) => { const g = ord[i] < 0 ? null : G[ord[i]]; if (!g) { r.tot += 8; r.d.push(`FALTA la vuelta ${x.date} ${x.event} (${x.score})`); if (!warned) r.silent++; return; } for (const k of ["date", "event", "rnd", "type", "score", "par", "tp", "nHoles"]) cmp(`vuelta ${i + 1} ${k}`, x[k], k === "tp" ? tpOf(g) : g[k]); });
    G.filter(g => !g._u).forEach(g => { r.tot++; if (!warned) r.silent++; r.d.push(`SOBRA una vuelta: ${g.date} ${g.event} ${g.score} (${g.nHoles} hoyos)`); });
    const got = { ...m, sgtot: m.sg && m.sg.tot, sgputt: m.sg && m.sg.putt }; for (const [k, v] of Object.entries(c.exp.m)) cmp("media " + k, v, got[k], (c.free || []).includes(k));
    if (c.exp.panelN) cmp("vueltas en el panel «todos los informes»", c.exp.panelN, E.compute(E.mergeRounds([{ data: { rounds: p.rounds } }]), "todas").n);
    if (c.warn && !(c.blankOk && !blank && !r.d.length)) { r.tot++; if (warned) r.ok++; else r.d.push("SIN AVISO de lo dudoso"); }
  }
  return r;
}
const C = JSON.parse(fs.readFileSync(D + "esperado.json", "utf8"));
module.exports = { run, C, E, XLSX, D };
if (require.main === module) {
  const only = process.argv[2], O = C.filter(c => !only || c.id === only).map(run); let ok = 0, tot = 0;
  for (const r of O) { ok += r.ok; tot += r.tot; if (!r.d.length && !only) continue; console.log(`\n${r.id} ${r.d.length ? "✗" : "✓"} ${r.ok}/${r.tot} · ${r.t}${r.rej ? " · [rechazado: " + r.rej.slice(0, 160) + "]" : ""}`); r.d.slice(0, only ? 99 : 7).forEach(x => console.log("   " + x)); r.W.forEach(w => console.log("   · " + w.slice(0, only ? 400 : 170))); }
  const g = f => { const x = O.filter(r => f.includes(r.id[0])); return `${x.filter(r => !r.d.length).length}/${x.length} archivos, ${x.reduce((a, r) => a + r.ok, 0)}/${x.reduce((a, r) => a + r.tot, 0)} valores`; };
  console.log(`\nBASE (42): ${g("CNP")}\nNUEVOS: ${g("F")}\nTOTAL: ${ok}/${tot} · con dato falso sin aviso: ${O.filter(r => r.silent).length}`);
}
