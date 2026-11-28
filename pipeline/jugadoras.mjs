// Genera site/privado/jugadoras.js: la lista de jugadoras (NCAA y Nacional) que usa el área privada.
// Sale de los mismos datos que la web pública (index.html), así que no hay que mantener dos listas.
import fs from "fs"; import vm from "vm"; import path from "path"; import { fileURLToPath } from "url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "site/index.html"), "utf8");
const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes("let P ="));
const cut = main.indexOf("let MODE");
const ctx = { window: {}, console, Date };
vm.createContext(ctx);
vm.runInContext(main.slice(0, cut).replace(/\(function\(\)\{const A=window\.AUTO[\s\S]*$/, "") + ";globalThis.__={P,NAC_P,U,PHOTOS,NAC};", ctx);
const { P, NAC_P, U, PHOTOS, NAC } = ctx.__;
const ncaaIds = new Set(P.map(p => p.id)), ncaaNames = new Set(P.map(p => p.n.toLowerCase()));
const out = {
  ncaa: P.map(p => ({ id: p.id, n: p.n, u: p.u, uni: U[p.u] ? U[p.u].s : p.u, col: U[p.u] ? U[p.u].col : "#0a6b76", cls: p.cls || "", home: p.home || "", wagr: p.wagr || null })),
  nac: NAC_P.filter(p => !ncaaIds.has(p.id) && !ncaaNames.has(p.n.toLowerCase()))
    .map(p => ({ id: p.id, n: p.n, fed: p.fed || "", by: p.by || null, catx: p.catx || "", cat: (NAC.U[p.u] || NAC.U.pend).s, col: (NAC.U[p.u] || NAC.U.pend).col })),
  photos: PHOTOS,
};
const txt = "/* Lo genera pipeline/jugadoras.mjs a partir de index.html. No editar a mano. */\nwindow.JUG=" + JSON.stringify(out) + ";\n";
fs.mkdirSync(path.join(root, "site/privado"), { recursive: true });
const f = path.join(root, "site/privado/jugadoras.js");
const old = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
if (old !== txt) fs.writeFileSync(f, txt);
console.log(`jugadoras.js: ${out.ncaa.length} NCAA, ${out.nac.length} nacionales${old === txt ? " (sin cambios)" : ""}`);
