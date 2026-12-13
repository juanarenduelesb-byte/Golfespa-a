// Genera site/privado/jugadoras.js: la lista de jugadoras (NCAA y Nacional) que usa el área privada.
// Sale de los mismos datos que la web pública (index.html), así que no hay que mantener dos listas.
import fs from "fs"; import vm from "vm"; import path from "path"; import { fileURLToPath } from "url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "site/index.html"), "utf8");
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("let P ="));
const cut = main.indexOf("let MODE");
const ctx = { console, Date }; ctx.window = ctx;
vm.createContext(ctx);
/* se cargan también los resultados automáticos (auto.js), igual que en la web pública */
const autoF = path.join(root, "site/auto.js");
if (fs.existsSync(autoF)) vm.runInContext(fs.readFileSync(autoF, "utf8"), ctx);
vm.runInContext(main.slice(0, cut) + ";globalThis.__={P,NAC_P,U,PHOTOS,NAC,S,PAR,NAC_EV,NAC_CAL:typeof NAC_CAL!=='undefined'?NAC_CAL:[],RANK_GIRL:typeof RANK_GIRL!=='undefined'?RANK_GIRL:null};", ctx);
const { P, NAC_P, U, PHOTOS, NAC, S, PAR, NAC_EV, NAC_CAL, RANK_GIRL } = ctx.__;
const ncaaIds = new Set(P.map(p => p.id)), ncaaNames = new Set(P.map(p => p.n.toLowerCase()));
const out = {
  ncaa: P.map(p => ({ id: p.id, n: p.n, u: p.u, uni: U[p.u] ? U[p.u].s : p.u, col: U[p.u] ? U[p.u].col : "#0a6b76", cls: p.cls || "", home: p.home || "", wagr: p.wagr || null })),
  nac: NAC_P.filter(p => !ncaaIds.has(p.id) && !ncaaNames.has(p.n.toLowerCase()))
    .map(p => ({ id: p.id, n: p.n, fed: p.fed || "", by: p.by || null, catx: p.catx || "", cat: (NAC.U[p.u] || NAC.U.pend).s, col: (NAC.U[p.u] || NAC.U.pend).col })),
  photos: PHOTOS,
  res: {},
};
/* resultados públicos: golpes de cada vuelta de stroke play, pasados a «sobre el par» */
const allEv = {}; [].concat(...Object.values(S), NAC_EV, NAC.EV || []).forEach(e => { if (e && e.id && !allEv[e.id]) allEv[e.id] = e; });
function pubRounds(p, mode) {
  const out = [];
  for (const [eid, r] of Object.entries(p.res || {})) {
    if (!r || !Array.isArray(r.rounds) || !r.rounds.length || r.match) continue;
    const ev = (mode === "ncaa" && S[p.u] && S[p.u].find(x => x.id === eid)) || allEv[eid];
    if (!ev || ev.fmt === "match") continue;
    const nR = r.rounds.length;
    if (r.holes && r.holes !== nR * 18) continue;
    let par = ev.par || PAR[eid] || null;
    if (!par && r.tot != null && r.tp != null) { const x = (r.tot - r.tp) / nR; if (Number.isInteger(x) && x >= 68 && x <= 74) par = x; }
    const tps = r.rounds.map(v => { const t = String(v).trim().toUpperCase(); if (t === "E") return 0; if (/^[+-]\d+$/.test(t)) return +t; if (/^\d+$/.test(t) && +t >= 55 && +t <= 120) return par ? +t - par : null; return null; });
    if (tps.some(v => v == null)) continue;
    out.push({ e: eid, n: ev.n, a: ev.a, b: ev.b || ev.a, loc: ev.loc || "", par: par || 72, r: tps });
  }
  return out.sort((x, y) => (x.a < y.a ? -1 : 1));
}
P.forEach(p => { const l = pubRounds(p, "ncaa"); if (l.length) out.res["ncaa:" + p.id] = l; });
NAC_P.filter(p => out.nac.some(q => q.id === p.id)).forEach(p => { const l = pubRounds(p, "nac"); if (l.length) out.res["nac:" + p.id] = l; });
/* calendario Nacional 2027 (el mismo de la web pública) y puesto de cada nacional en cada torneo (para las expediciones) */
out.cal = NAC_CAL.filter(e => e.a >= "2027-01-01").map(e => ({ id: e.id, n: e.n, a: e.a, b: e.b, loc: e.loc, k: e.k || "rfeg", rk: e.rk ? 1 : 0, x: e.x || "" }));
out.pos = {};
NAC_P.filter(p => out.nac.some(q => q.id === p.id)).forEach(p => {
  const o = {};
  for (const [eid, r] of Object.entries(p.res || {})) { if (!r) continue; const t = { p: r.pos || "" }; if (r.note) t.n = r.note; if (r.match) t.m = r.match; if (r.tp != null) t.tp = r.tp; o[eid] = t; }
  (p.ev || []).forEach(eid => { if (!o[eid]) o[eid] = { p: "" }; });
  if (Object.keys(o).length) out.pos[p.id] = o;
});
/* Ranking Girl RFEG en vigor (el de auto.js si lo hay): puesto y puntos de cada nacional, para convocar expediciones */
const RG = (ctx.AUTO && ctx.AUTO.rank_girl && ctx.AUTO.rank_girl.rows && ctx.AUTO.rank_girl.rows.length) ? ctx.AUTO.rank_girl : RANK_GIRL;
out.rk = RG ? { t: RG.t, d: RG.d, by: Object.fromEntries(RG.rows.filter(r => r[3]).map(r => [r[3], [r[0], r[2], r[4] || "", r[5] || null]])) } : null;
/* categoría de la temporada del ranking según el año de nacimiento (para las que aún no tienen puntos) */
if (RG) { const cy = {}; RG.rows.forEach(r => { if (r[4] && r[5]) (cy[r[5]] = cy[r[5]] || {})[r[4]] = ((cy[r[5]] || {})[r[4]] || 0) + 1; }); out.rk.catByYear = Object.fromEntries(Object.entries(cy).map(([y, o]) => [y, Object.entries(o).sort((a, b) => b[1] - a[1])[0][0]])); }
/* circulares de la RFEG que ha encontrado la actualización diaria (son públicas) */
out.circ = (ctx.AUTO && ctx.AUTO.circ) || [];
const txt = "/* Lo genera pipeline/jugadoras.mjs a partir de index.html. No editar a mano. */\nwindow.JUG=" + JSON.stringify(out) + ";\n";
fs.mkdirSync(path.join(root, "site/privado"), { recursive: true });
const f = path.join(root, "site/privado/jugadoras.js");
const old = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
if (old !== txt) fs.writeFileSync(f, txt);
const nRes = Object.values(out.res).reduce((a, l) => a + l.reduce((b, e) => b + e.r.length, 0), 0);
console.log(`jugadoras.js: ${out.ncaa.length} NCAA, ${out.nac.length} nacionales, ${nRes} vueltas públicas de ${Object.keys(out.res).length} jugadoras${old === txt ? " (sin cambios)" : ""}`);
