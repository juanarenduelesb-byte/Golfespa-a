/* Pasa los PDF ficticios por el lector de verdad (con pdf.js) y compara cifra a cifra. SITE=… para probar otra versión */
import fs from "fs"; import path from "path"; import { createRequire } from "module"; import { fileURLToPath, pathToFileURL } from "url";
const D = path.dirname(fileURLToPath(import.meta.url)) + "/", P = path.resolve(process.env.SITE || D + "../site/privado/") + "/", require = createRequire(import.meta.url); console.warn = () => {};
const lib = await import(pathToFileURL(D + "../site/privado/vendor/pdf.min.mjs")); lib.GlobalWorkerOptions.workerSrc = D + "../site/privado/vendor/pdf.worker.min.mjs";
globalThis.window = globalThis; globalThis.__pdfjs = lib; (0, eval)(fs.readFileSync(P + "rfeg.js", "utf8")); (0, eval)(fs.readFileSync(P + "engine.js", "utf8")); const J = "Lucía Prueba Sánchez", ro = [{ n: J }, { n: "Lucía Prueba Santos" }, { n: "Carla Ejemplo Ruiz" }];
let ok = 0, tot = 0, files = 0; const C = process.argv[2] ? null : JSON.parse(fs.readFileSync(D + "esperado_pdf.json"));
const read = async f => { const b = fs.readFileSync(f); return globalThis.RFEG.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
if (!C) { const r = await read(process.argv[2]); console.log(JSON.stringify(Object.fromEntries(Object.entries(r.sum).map(([k, v]) => [k, v && v.res !== undefined ? v.res : v]))), r.info, r.review); process.exit(); }
for (const c of C) { const bad = []; let r = null, e = null; const T = (x, t) => { tot++; if (x) ok++; else bad.push(t); };
  try { r = await read(D + "xlsx/pdf/" + c.file); } catch (x) { e = x; }
  if (c.err) T(e && (globalThis.RFEG.read ? e.code === c.err : true), "debía rechazarlo: " + (e ? (e.code || "") + " " + e.message : "aceptado"));
  else if (e) { tot += 16; bad.push("RECHAZADO " + e.message); }
  else { for (const [k, v] of Object.entries(c.exp)) { const g = k === "n" ? r.sum.n : r.sum[k] ? r.sum[k].res : null; T(v == null ? g == null : g != null && Math.abs(g - v) < 0.006, `${k}: esperado ${v ?? "vacío"}, sale ${g ?? "vacío"}`); }
    const W = [...(r.review || []), ...(r.drop || [])]; if (c.warn) T(W.some(w => new RegExp(c.warn, "i").test(w)), "sin aviso");
    if (globalThis.GolfEngine.whose) T(globalThis.GolfEngine.whose(J, { players: r.meta.player ? [r.meta.player] : [], fileName: "resumen.pdf" }, ro).s === c.who, "de quién es"); else { const h = globalThis.GolfEngine.norm(r.meta.player || ""), t = ["lucia", "prueba", "sanchez"]; T((t.filter(w => h.includes(w)).length >= 2 ? "full" : "x") === c.who || (c.who !== "full" && t.filter(w => h.includes(w)).length < 2), "de quién es"); } }
  if (!bad.length) files++; else console.log("✗", c.id, c.title, "\n   " + bad.slice(0, 6).join("\n   ")); }
console.log(`PDF: ${files}/${C.length} archivos · ${ok}/${tot} comprobaciones`); process.exitCode = files === C.length ? 0 : 1; process.exit();
