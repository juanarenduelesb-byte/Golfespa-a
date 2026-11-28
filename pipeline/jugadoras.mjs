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
vm.runInContext(main.slice(0, cut) + ";globalThis.__={P,NAC_P,U,PHOTOS,NAC,S,PAR,NAC_EV};", ctx);
const { P, NAC_P, U, PHOTOS, NAC, S, PAR, NAC_EV } = ctx.__;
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
const txt = "/* Lo genera pipeline/jugadoras.mjs a partir de index.html. No editar a mano. */\nwindow.JUG=" + JSON.stringify(out) + ";\n";
fs.mkdirSync(path.join(root, "site/privado"), { recursive: true });
const f = path.join(root, "site/privado/jugadoras.js");
const old = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
if (old !== txt) fs.writeFileSync(f, txt);
const nRes = Object.values(out.res).reduce((a, l) => a + l.reduce((b, e) => b + e.r.length, 0), 0);
console.log(`jugadoras.js: ${out.ncaa.length} NCAA, ${out.nac.length} nacionales, ${nRes} vueltas públicas de ${Object.keys(out.res).length} jugadoras${old === txt ? " (sin cambios)" : ""}`);
