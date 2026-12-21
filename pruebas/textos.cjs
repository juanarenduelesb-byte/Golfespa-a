/* Ningún texto ni cifra puede salir como NaN, undefined o null, y cada fallo de la auditoría tiene su comprobación propia */
const { run, C, E, XLSX, D } = require("./comparar.cjs"), fs = require("fs"); let bad = 0, n = 0;
const T = (ok, t) => { n++; if (!ok) { bad++; console.log("✗", t); } };
for (const c of C) { const r = run(c); if (!r.p) continue;
  for (const b of ["todas", "torneo", "practica"]) { const m = E.compute(r.p.rounds, b); if (!m.n) continue; let a; try { a = E.analysis.length > 1 ? E.analysis("Lucía", m, r.p.sgRef) : E.analysis(m); } catch (e) { T(false, c.id + " análisis " + b + ": " + e.stack.split("\n").slice(0, 3).join(" ")); continue; }
    const s = JSON.stringify([a, m], (k, v) => (typeof v === "number" && !isFinite(v) ? "@NaN" : v)); T(!/@NaN/.test(s), c.id + " NaN en " + b + " " + (s.match(/.{60}@NaN/) || [""])[0]); T(!/undefined|NaN|\bnull (golpes|sobre)|— golpes|\+—/.test(JSON.stringify(a)), c.id + " texto raro en " + b + ": " + (JSON.stringify(a).match(/.{50}(undefined|NaN|null (golpes|sobre)|— golpes|\+—).{20}/) || [""])[0]); } }
/* informes: quién es, vueltas repetidas y corregidas */
const by = id => run(C.find(c => c.id === id)).p, J = "Lucía Prueba Sánchez", ro = [{ n: J }, { n: "Lucía Prueba Santos" }, { n: "Carla Ejemplo Ruiz" }];
const W = (fileName, title, players) => E.whose(J, { fileName, title, players: players || [] }, ro).s;
T(W("Lucía Prueba Sánchez.xlsx") === "full", "nombre completo"); T(W("Lucia_Prueba-Sanchez 2026.xlsx") === "full", "sin tildes"); T(W("Lucía Prueba.xlsx") === "partial", "un apellido"); T(W("Lucía Prueba Santos.xlsx") === "other", "compañera con nombre casi igual"); T(W("Carla Ejemplo.xlsx") === "other", "otra"); T(W("stats.xlsx") === "none", "sin nombre"); T(W("Lucía Prueba Sánchez.xlsx", null, ["Carla Ejemplo Ruiz"]) === "other", "columna con otra jugadora");
const A = by("C01").rounds, cp = JSON.parse(JSON.stringify(A)); T(E.mergeRounds([{ data: { rounds: A } }, { data: { rounds: cp } }]).length === A.length, "mismo Excel dos veces");
cp[0].holes[3].sc++; cp[0].score++; const mg = E.mergeRounds([{ data: { rounds: A } }, { data: { rounds: cp } }]); T(mg.length === A.length && mg.some(r => r.score === cp[0].score), "vuelta corregida: vale la última");
const viejo = { v: 5, rounds: [{ complete: true, score: 74, par: 72, tp: 2, parAssumed: true, holes: [], agg: {} }] }, nv = E.asOld(viejo); T(nv.rounds[0].tp === null && viejo.rounds[0].tp === 2, "informe antiguo con par supuesto");
/* lo que escribe la persona en la vista previa */
const lee = (id, o) => { const c = C.find(x => x.id === id), b = fs.readFileSync(D + "xlsx/" + c.file); return E.parseWorkbook(XLSX, E.readBook(XLSX, b, c.file), c.file, { player: J, today: "2026-12-22", ...o }); };
let p = lee("C28"); T(p.groups.every(g => g.need.par), "pide el par"); p = lee("C28", { fix: Object.fromEntries(p.groups.map(g => [g.id, { par: 71, fw: 14 }])) }); T(p.rounds.every(r => r.par === 71 && r.tp === r.score - 71 && r.byHand), "par escrito a mano"); T(E.compute(p.rounds, "todas").fir != null, "calles escritas a mano");
p = lee("F09"); T(p.dateAsk && p.rounds.every(r => !r.date), "pregunta por el orden de la fecha"); p = lee("F09", { dateOrder: "mdy" }); T(p.rounds.every(r => /^2026-(05|06|07)-10$/.test(r.date)), "orden elegido: " + p.rounds.map(r => r.date)); p = lee("F09", { dateOrder: "dmy" }); T(p.rounds.every(r => /^2026-10-0[567]$/.test(r.date)), "orden contrario");
T((() => { try { lee("F15"); } catch (e) { return e.code === "PLAYERS" && e.players.length === 2; } })(), "varias jugadoras"); T(lee("F15", { pick: "Carla Ejemplo Ruiz" }).rounds.length === 3, "elegir a mano");
console.log(`textos y reglas: ${n - bad}/${n}`); process.exitCode = bad ? 1 : 0;
