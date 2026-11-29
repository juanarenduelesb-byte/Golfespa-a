/* Área privada · Calendario 2027 · Recorrido.
   Dibuja el campo con la geometría real de OpenStreetMap (calles, greens, búnkeres, agua, costa)
   en un mapa estilizado. Vista general → vuelo a cada hoyo con el campo inclinado en 3D,
   y «Jugar el hoyo»: golpe a golpe haciendo el par, con trazado de la bola, palo y distancias. */
window.RecView = function (root, D, meta) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const F = D.f, HOLES = D.holes;
  const st = { mode: "overview", i: 0, cam: null, busy: false, playing: false, shot: -1, timer: 0, p: null, book: false, meas: null };
  const PLAYERS = meta.players || [];
  /* modo entrenador: condiciones del día y vueltas de práctica (las pone el panel del entrenador) */
  let CTX = meta.ctx || null, PRAC = meta.practice || {}, VER = 0;
  const LS = "esp-drive";
  const driveOf = id => { try { return +JSON.parse(localStorage.getItem(LS) || "{}")[id] || 225; } catch (e) { return 225; } };
  const setDrive = (id, v) => { try { const o = JSON.parse(localStorage.getItem(LS) || "{}"); o[id] = v; localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- utilidades geométricas ---------- */
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const lenOf = L => L.slice(1).reduce((s, p, i) => s + dist(L[i], p), 0);
  function along(L, d) { // punto a d metros a lo largo de la polilínea
    for (let i = 1; i < L.length; i++) { const s = dist(L[i - 1], L[i]); if (d <= s) { const t = d / s; return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t]; } d -= s; }
    return L[L.length - 1].slice();
  }
  const centroid = P => P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
  const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const ptSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const ptLine = (p, L) => Math.min(...L.slice(1).map((q, i) => ptSeg(p, L[i], q)));
  const dpath = (P, close) => "M" + P.map(p => p[0] + " " + p[1]).join("L") + (close ? "Z" : "");
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /* ---------- datos de cada hoyo ---------- */
  const info = HOLES.map((h, k) => {
    const L = h.line, tee = L[0], pin = L[L.length - 1], len = lenOf(L);
    const m = meta.meters[k] || Math.round(len), par = meta.pars[k] || h.par;
    const green = F.green.map(g => ({ g, d: dist(centroid(g), pin) })).sort((a, b) => a.d - b.d)[0];
    const gArea = green && green.d < 45 ? area(green.g) : null;
    const gb = F.bunker.filter(b => dist(centroid(b), pin) < 38).length;
    const fb = F.bunker.filter(b => { const c = centroid(b); return dist(c, pin) >= 38 && ptLine(c, L) < 32; }).length;
    const water = F.water.some(w => w.some(p => ptLine(p, L) < 25));
    let dog = null;
    if (L.length > 2) { // giro de la calle respecto a la línea recta tee-green
      const a = Math.atan2(L[1][1] - tee[1], L[1][0] - tee[0]), b = Math.atan2(pin[1] - L[1][1], pin[0] - L[1][0]);
      let d = (b - a) * 180 / Math.PI; d = ((d + 540) % 360) - 180;
      if (Math.abs(d) > 14) dog = d > 0 ? "derecha" : "izquierda";
    }
    const notes = [];
    if (dog) notes.push(`Dogleg a la ${dog}`);
    if (water) notes.push("Agua en juego");
    if (fb) notes.push(`${fb} búnker${fb > 1 ? "es" : ""} de calle`);
    if (gb) notes.push(`${gb} búnker${gb > 1 ? "es" : ""} junto al green`);
    if (gArea) notes.push(gArea > 650 ? `Green grande (${Math.round(gArea)} m²)` : gArea < 420 ? `Green pequeño (${Math.round(gArea)} m²)` : `Green de ${Math.round(gArea)} m²`);
    const brg = (a, b) => (Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI + 360) % 360;
    return { h, L, tee, pin, len, m, par, si: meta.si[k], notes, shots: plan(L, len, m, par), bT: brg(L[0], L[1]), bA: brg(L[L.length - 2], pin) };
  });

  /* ---------- estrategia según las estadísticas de una jugadora ----------
     Con lo que dicen sus Excel (calles, greens, scrambling, putts por green) y su drive (lo pones tú),
     prueba cada palo de salida y cada punto de apuntado, mira dónde caería la bola (dispersión lateral
     sacada de su % de calles) y qué hay en el suelo (calle, rough, búnker, agua, vegetación), y calcula
     los golpes esperados hasta meterla. Se queda con la opción que da el resultado más bajo. */
  const bb = P => { let a = [1e9, 1e9, -1e9, -1e9]; P.forEach(p => { a[0] = Math.min(a[0], p[0]); a[1] = Math.min(a[1], p[1]); a[2] = Math.max(a[2], p[0]); a[3] = Math.max(a[3], p[1]); }); return a; };
  const POLY = {}; ["fairway", "green", "tee", "bunker", "water", "scrub"].forEach(k => POLY[k] = (F[k] || []).filter(p => p.length > 2).map(p => ({ p, b: bb(p) })));
  const inside = (pt, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > pt[1]) !== (P[j][1] > pt[1]) && pt[0] < (P[j][0] - P[i][0]) * (pt[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };
  const hit = (k, pt) => POLY[k].some(o => pt[0] >= o.b[0] && pt[0] <= o.b[2] && pt[1] >= o.b[1] && pt[1] <= o.b[3] && inside(pt, o.p));
  const lieAt = pt => (hit("water", pt) ? "water" : hit("bunker", pt) ? "bunker" : hit("fairway", pt) || hit("green", pt) || hit("tee", pt) ? "fairway" : hit("scrub", pt) ? "trees" : "rough");
  const Phi = x => { const t = 1 / (1 + .2316419 * Math.abs(x)), d = .3989423 * Math.exp(-x * x / 2), p = d * t * (.3193815 + t * (-.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; };
  const PhiInv = p => { let lo = -5, hi = 5; for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (Phi(m) < p) lo = m; else hi = m; } return (lo + hi) / 2; };
  const LIE = { tee: .25, fairway: 0, rough: -1.0, bunker: -1.7, trees: -2.2 };
  // putts esperados según la distancia del primer putt (referencia profesional, en metros)
  const PUTT = [[.5, 1], [1, 1.03], [1.8, 1.34], [3, 1.61], [6, 1.87], [9, 1.98], [12, 2.06], [18, 2.2], [30, 2.4]];
  const puttExp = d => { if (d <= PUTT[0][0]) return 1; for (let i = 1; i < PUTT.length; i++) if (d <= PUTT[i][0]) { const [a, x] = PUTT[i - 1], [b, y] = PUTT[i]; return x + (y - x) * (d - a) / (b - a); } return 2.4; };
  function pracStats(pid) {
    const R = (PRAC[pid] || []).filter(r => r && r.holes);
    const o = { rounds: R.length, n: 0, score: 0, par: 0, fwN: 0, fw: 0, L: 0, R: 0, gN: 0, g: 0, pgN: 0, pt: 0, scrN: 0, scrOk: 0, sandN: 0, sandOk: 0, pen: 0, three: 0,
      ms: { c: 0, l: 0, i: 0, d: 0 }, msN: 0, fpN: 0, fp: 0, skill: 0, last: null, drive: null, drN: 0, windy: 0 };
    const dr = [], rd = [];
    R.forEach(r => {
      const w = r.wind === "fuerte" ? .5 : 1; if (r.wind === "fuerte") o.windy++;
      r.holes.forEach((h, k) => {
        if (!h) return; const par = meta.pars[k];
        if (par > 3 && +h.dr >= 100) dr.push(+h.dr);
        if (!+h.s) return; o.n++; o.score += +h.s; o.par += par; o.pen += +h.pen || 0; if (+h.p >= 3) o.three++;
        if (par > 3 && h.f) { o.fwN += w; if (h.f === "c") o.fw += w; else if (h.f === "l") o.L += w; else if (h.f === "r") o.R += w; }
        if (h.g === 1 || h.g === 0) {
          o.gN += w;
          if (h.g) { o.g += w; if (+h.p) { o.pgN += w; o.pt += w * +h.p; } if (+h.fp && +h.p) { o.fpN++; o.fp += +h.fp; o.skill += +h.p - puttExp(+h.fp); } }
          else {
            const saved = h.u === 1 || h.u === 0 ? h.u === 1 : +h.s <= par;
            o.scrN += w; if (saved) o.scrOk += w;
            if (h.b) { o.sandN++; if (saved) o.sandOk++; }
            if (h.m && o.ms[h.m] != null) { o.ms[h.m]++; o.msN++; }
          }
        }
      });
      if (+r.drive) rd.push(+r.drive);
    });
    const med = a => { const x = a.slice().sort((p, q) => p - q); return x[Math.floor(x.length / 2)]; };
    o.fir = o.fwN ? o.fw / o.fwN : null; o.gir = o.gN ? o.g / o.gN : null; o.pg = o.pgN ? o.pt / o.pgN : null; o.scr = o.scrN ? o.scrOk / o.scrN : null;
    o.sand = o.sandN >= 2 ? o.sandOk / o.sandN : null;
    o.drN = dr.length; o.drive = dr.length >= 3 ? Math.round(med(dr)) : rd.length ? Math.round(rd.reduce((a, b) => a + b, 0) / rd.length) : null;
    o.prox = o.fpN ? o.fp / o.fpN : null; o.skill = o.fpN ? o.skill / o.fpN : null; // putts por green respecto a lo esperado
    o.ab = o.ms.c + o.ms.l >= 3 ? (o.ms.c - o.ms.l) / (o.ms.c + o.ms.l) : 0; // > 0 = se queda corta
    o.last = R.length ? R[R.length - 1] : null;
    return o;
  }
  // viento: «viene de» CTX.dir (0 = norte). En contra > 0; cruzado > 0 = viene de la derecha (la bola se va a la izquierda)
  function windOn(b) { if (!CTX || !CTX.wind) return { hw: 0, cw: 0 }; const d = (CTX.dir - b) * Math.PI / 180; return { hw: CTX.wind * Math.cos(d), cw: CTX.wind * Math.sin(d) }; }
  function plays(hw) { if (!CTX) return 1; return (1 + (hw > 0 ? .006 * hw : .0035 * hw)) * (1 + .0025 * (20 - (CTX.temp == null ? 20 : CTX.temp))) * (CTX.rain === "lluvia" ? 1.015 : 1); }
  const rollOf = () => (!CTX ? 1 : ({ duras: 1.05, normal: 1, blandas: .95 }[CTX.firm || "normal"]) * ({ seco: 1, llovizna: .985, lluvia: .95 }[CTX.rain || "seco"]));
  function model(pl) {
    const m = pl.m || {}, pct = v => (v == null ? null : v > 1 ? v / 100 : v);
    const fir = Math.min(.93, Math.max(.4, pct(m.fir) ?? .7)), gir = Math.min(.9, Math.max(.3, pct(m.gir) ?? .62));
    const scr = Math.min(.8, Math.max(.2, pct(m.scr) ?? .5));
    const pg = Math.min(2.1, Math.max(1.6, m.puttsGir || (m.putts && gir ? (m.putts - (1 - gir) * 1.25) / (gir * 18) : 1.86)));
    let fir2 = fir, gir2 = gir, scr2 = scr, pg2 = pg, bias = 0, P = null;
    if (CTX) { // la vuelta de práctica pesa lo que diga el entrenador (y menos si hay pocos hoyos)
      P = pracStats(pl.p.id); const w = CTX.w == null ? .4 : CTX.w;
      const mix = (a, b, n) => (b == null || !n ? a : a + (b - a) * w * Math.min(1, n / 9));
      fir2 = mix(fir, P.fir, P.fwN); gir2 = mix(gir, P.gir, P.gN); scr2 = mix(scr, P.scr, P.scrN); pg2 = mix(pg, P.pg, P.pgN);
      const pins = { facil: [.03, .04, -.03], normal: [0, 0, 0], dificil: [-.05, -.06, .05] }[CTX.pins || "normal"];
      gir2 += pins[0]; scr2 += pins[1]; pg2 += pins[2] + .025 * ((CTX.stimp || 10.5) - 10.5);
      if (CTX.rain === "lluvia") scr2 -= .03;
      fir2 = Math.min(.95, Math.max(.3, fir2)); gir2 = Math.min(.92, Math.max(.2, gir2)); scr2 = Math.min(.85, Math.max(.15, scr2)); pg2 = Math.min(2.2, Math.max(1.55, pg2));
    }
    const D = CTX && P && P.drive ? P.drive : driveOf(pl.p.id);
    let sd = 15 / PhiInv((1 + fir2) / 2);
    if (CTX) {
      sd *= { seco: 1, llovizna: 1.04, lluvia: 1.08 }[CTX.rain || "seco"];
      if (P.fwN >= 4) bias = Math.max(-.9, Math.min(.9, 1.3 * (P.R - P.L) / P.fwN)) * sd; // tendencia a fallar a un lado
    }
    // curva de greens en regulación de una jugadora de élite, desplazada para que su media coincida con su % real
    const base = (r, k, lie) => 1 / (1 + Math.exp((r - 172) / 30 - k - LIE[lie]));
    let lo = -3, hi = 3;
    for (let it = 0; it < 40; it++) { const k = (lo + hi) / 2; let a = 0, n = 0; for (let r = 90; r <= 190; r += 10) { a += fir2 * base(r, k, "fairway") + (1 - fir2) * base(r, k, "rough"); n++; } if (a / n < gir2) lo = k; else hi = k; }
    const k = (lo + hi) / 2;
    const ca = P && Math.abs(P.ab) > .2 ? 1 + .04 * P.ab : 1, sand = P && P.sand != null ? P.sand : null;
    return { D, sd, fir: fir2, gir: gir2, scr: scr2, pg: pg2, bias, P, ca, sand, season: { fir, gir, scr, pg }, pgir: (r, lie) => base(Math.max(25, r), k, lie), miss: { fir: m.fir == null, gir: m.gir == null, scr: m.scr == null } };
  }
  /* posición de bandera de cada hoyo: delante/medio/detrás × izquierda/centro/derecha (la pone el entrenador) */
  const pinCode = k => (CTX && CTX.pin && CTX.pin[k]) || "";
  const GEX = info.map((o, k) => { // forma del green respecto al sentido del juego
    const g = F.green.map(P => ({ P, d: dist(centroid(P), o.pin) })).sort((a, b) => a.d - b.d)[0];
    const L = o.L, prev = L[L.length - 2] || L[0], du = [o.pin[0] - prev[0], o.pin[1] - prev[1]], dl = Math.hypot(...du) || 1, u = [du[0] / dl, du[1] / dl], n = [-u[1], u[0]];
    if (!g || g.d > 45) return { u, n, f: -12, b: 12, l: -10, r: 10 };
    const a = g.P.map(q => (q[0] - o.pin[0]) * u[0] + (q[1] - o.pin[1]) * u[1]), c = g.P.map(q => (q[0] - o.pin[0]) * n[0] + (q[1] - o.pin[1]) * n[1]);
    return { u, n, f: Math.min(...a), b: Math.max(...a), l: Math.min(...c), r: Math.max(...c) };
  });
  function pinOf(k) {
    const o = info[k], c = pinCode(k); if (!c) return o.pin;
    const G = GEX[k], d = c[0] === "f" ? G.f * .55 : c[0] === "b" ? G.b * .55 : 0, s = c[1] === "l" ? G.l * .55 : c[1] === "r" ? G.r * .55 : 0;
    return [o.pin[0] + G.u[0] * d + G.n[0] * s, o.pin[1] + G.u[1] * d + G.n[1] * s];
  }
  function strategy(o, M) {
    const k0 = info.indexOf(o), pc0 = pinCode(k0), side = pc0 && pc0[1] !== "c";
    const scaleW = o.len / o.m, pin = pinOf(k0), gb = (o.notes.find(n => /junto al green/.test(n)) || "0").match(/\d+/);
    const fb = Math.min(.5, .12 * (gb ? +gb[0] : 0)), scrE = M.sand != null ? M.scr * (1 - fb) + Math.min(M.scr, M.sand) * fb : M.scr * (1 - .25 * fb);
    const fail = 3.05, ok = 2, scrP = scrE * (side ? .93 : 1);
    const memo = new Map();
    const wT = windOn(o.bT), wA = windOn(o.bA), fT = plays(wT.hw), fA = plays(wA.hw), roll = rollOf(), gust = CTX && CTX.gust ? 1.4 : 1;
    // el viento quita greens aunque se compense la distancia (control, rachas) y empeora el putt
    const wn = CTX && CTX.wind ? CTX.wind : 0;
    const xwA = Math.max(.6, 1 - (.0035 * wn + .004 * Math.abs(wA.cw)) * gust) * (side ? .95 : 1), pgW = .003 * wn * gust;
    const lam = CTX ? ({ conservadora: .5, neutra: 0, agresiva: -.15 }[CTX.att || "neutra"]) : 0;
    function goGreen(r, lie) { // ir a green desde r metros
      const reach = { tee: 200, fairway: 195, rough: 170, bunker: 150, trees: 120 }[lie] || 170, rp = r * fA;
      if (rp > reach) return null;
      const p = M.pgir(rp, lie) * xwA, sc = scrP * (1 - 1.2 * pgW);
      return { e: 1 + p * (M.pg + pgW) + (1 - p) * (sc * ok + (1 - sc) * fail), how: { kind: "green", r, p } };
    }
    function layup(r, lie) { // la mejor forma de dejarla corta
      const CAP = { tee: 230, fairway: 205, rough: 165, bunker: 130, trees: 90 }[lie] || 165;
      const PF = { tee: .95, fairway: .95, rough: .8, bunker: .75, trees: .6 }[lie] || .8;
      const PEN = { rough: .05, bunker: .12, trees: .35 }[lie] || 0;
      let best = null;
      if (r > 110) for (const L of [70, 90, 110]) {
        const adv = r - L; if (adv * fA > Math.min(M.D - 15, CAP) || adv < 40) continue;
        const pf = Math.min(.95, PF * (.75 + .3 * M.fir)), e = 1 + PEN + pf * from(L, "fairway").e + (1 - pf) * from(L, "rough").e;
        if (!best || e < best.e) best = { e, how: { kind: "layup", r, L, adv } };
      }
      return best;
    }
    function from(r, lie) { // golpes esperados hasta meterla desde r metros
      const key = lie + Math.round(r / 4); if (memo.has(key)) return memo.get(key);
      let best = Infinity, how = null;
      const g0 = goGreen(r, lie); if (g0) { best = g0.e; how = g0.how; }
      // desde rough, búnker o árboles el golpe de colocación es más corto, menos preciso y a veces cuesta algo más
      const CAP = { tee: 230, fairway: 205, rough: 165, bunker: 130, trees: 90 }[lie] || 165;
      const PF = { tee: .95, fairway: .95, rough: .8, bunker: .75, trees: .6 }[lie] || .8;
      const PEN = { rough: .05, bunker: .12, trees: .35 }[lie] || 0;
      const l0 = layup(r, lie); if (l0 && l0.e < best - .005) { best = l0.e; how = l0.how; }
      if (!isFinite(best)) { // demasiado lejos para cualquier plan: avanzar lo que se pueda
        const adv = Math.min(r - 60, (M.D - 25) / fA, CAP / fA), pf = Math.min(.9, PF * (.75 + .3 * M.fir));
        best = 1 + PEN + pf * from(r - adv, "fairway").e + (1 - pf) * from(r - adv, "rough").e; how = { kind: "layup", r, L: Math.round(r - adv), adv };
      }
      const out = { e: best, how }; memo.set(key, out); return out;
    }
    const E = (r, lie) => from(r, lie).e;
    // evaluar el plan que proponga el entrenador con el mismo modelo
    function evalPlan(pl) {
      if (o.par === 3) {
        const base = from(o.m, "tee").e, plays = o.m * fA * (M.ca || 1), cd = CLUBD[pl.c];
        const aw = .3 * (wA.cw || 0) * o.m / 100, aBest = aw >= 3 ? "r" : aw <= -3 ? "l" : "c";
        const miss = cd ? Math.max(0, Math.abs(cd - plays) - 8) : 0, aimPen = pl.a && pl.a !== aBest ? .04 : 0;
        return { e: base + .012 * miss + aimPen, note: miss ? `${pl.c} para ${Math.round(plays)} m: se queda ${cd < plays ? "corto" : "largo"} unos ${Math.round(Math.abs(cd - plays))} m` : "" };
      }
      const cd = pl.c && CLUBD[pl.c] != null ? M.D - CLUBD[pl.c] : null;
      const side = pl.a === "l" ? [-24, -20, -16, -12, -8, -4] : pl.a === "r" ? [4, 8, 12, 16, 20, 24] : pl.a === "c" ? [0] : AIMS;
      const t = cd ? teeOpt(pl.c, cd, side) : null;
      if (cd && !t) return { e: null, note: `con ${pl.c.toLowerCase()} no se llega a una distancia jugable` };
      const T = t || teeOpt(BEST.club, BEST.cd, side);
      let e = T.e;
      if (pl.s === "g" || pl.s === "l") { // segundo golpe: a green o dejarla corta, desde donde cae de media
        const land = [T.c[0] + T.nrm[0] * T.mu * scaleW, T.c[1] + T.nrm[1] * T.mu * scaleW], r = dist(land, pin) / scaleW, fr = from(r, "fairway").e;
        const forced = pl.s === "g" ? goGreen(r, "fairway") : layup(r, "fairway");
        e += forced ? forced.e - fr : .25;
      }
      return { e, note: "" };
    }
    const CLUBD = { Driver: 0, "Madera 3": 18, "Madera 5": 28, "Híbrido": 38, "Hierro 4": 48, "Hierro 5": 55, "Hierro 6": 65, "Hierro 7": 75, "Hierro 8": 87, "Hierro 9": 98, Wedge: 112, "Sand wedge": 125 };
    if (o.par === 3) {
      Object.assign(CLUBD, { Driver: 215, "Madera 3": 192, "Madera 5": 182, "Híbrido": 170, "Hierro 4": 165, "Hierro 5": 158, "Hierro 6": 150, "Hierro 7": 137, "Hierro 8": 122, "Hierro 9": 107, Wedge: 90, "Sand wedge": 72 });
      const f = from(o.m, "tee");
      return { exp: f.e, tee: null, second: f.how, alts: [], par3: true, fT, fA, wT, wA, ca: M.ca, evalPlan, pin };
    }
    // salida: cada palo y cada punto de apuntado
    const clubs = [["Driver", M.D], ["Madera 3", M.D - 18], ["Híbrido", M.D - 38], ["Hierro 5", M.D - 55]];
    const opts = [];
    let BEST = null;
    const AIMS = []; for (let a = -24; a <= 24; a += 4) AIMS.push(a);
    function teeOpt(cname, cd, aims) {
      const x = Math.min(cd * roll / fT, o.m - 60); if (x < 120) return null;
      const c = along(o.L, x * scaleW), c2 = along(o.L, Math.min(x * scaleW + 2, o.len));
      const dir = [c2[0] - c[0], c2[1] - c[1]], dl = Math.hypot(...dir) || 1, nrm = [-dir[1] / dl, dir[0] / dl];
      const drift = -.3 * wT.cw * x / 100, sd0 = M.sd * (cd / M.D) ** 1.1;
      const sd = Math.hypot(sd0 * (1 + .004 * wn * gust), Math.abs(drift) * .35 * gust), bias = M.bias * (cd / M.D);
      let bestA = null;
      for (const a of aims) {
        const mu = a + bias + drift;
        let e = 1, pw = 0, cats = {};
        for (let s = -60; s <= 60; s += 3) {
          const w = Phi((s + 1.5 - mu) / sd) - Phi((s - 1.5 - mu) / sd); if (w < 1e-4) continue;
          const pt = [c[0] + nrm[0] * s * scaleW, c[1] + nrm[1] * s * scaleW];
          const lie = lieAt(pt), r = dist(pt, pin) / scaleW;
          cats[lie] = (cats[lie] || 0) + w; pw += w;
          e += lie === "water" ? w * (1 + E(r + 10, "rough")) : w * E(r, lie);
        }
        e += (1 - pw) * (E(Math.max(60, o.m - x), "rough") + .15);
        const risk = (cats.water || 0) + .5 * (cats.trees || 0) + .25 * (cats.bunker || 0), sc = e + lam * risk;
        if (!bestA || sc < bestA.sc) bestA = { e, sc, a, mu, cats, x, c, nrm, sd, drift, bias };
      }
      return { club: cname, cd, d: Math.round(x), ...bestA };
    }
    for (const [cname, cd] of clubs) { const t = teeOpt(cname, cd, AIMS); if (t) opts.push(t); }
    opts.sort((a, b) => a.sc - b.sc);
    const t = opts[0]; BEST = t; const land = [t.c[0] + t.nrm[0] * t.mu * scaleW, t.c[1] + t.nrm[1] * t.mu * scaleW];
    const r2 = dist(land, pin) / scaleW, nxt = from(r2, "fairway");
    return { exp: t.e, tee: t, land, second: nxt.how, alts: opts.slice(1, 3), r2, fT, fA, wT, wA, ca: M.ca, evalPlan, pin };
  }
  const STRAT = new Map();
  function strat(k) { const pl = st.p; if (!pl) return null; const key = k + "|" + pl.p.id + "|" + driveOf(pl.p.id) + "|" + VER; if (!STRAT.has(key)) STRAT.set(key, strategy(info[k], model(pl))); return STRAT.get(key); }
  // la misma jugadora sin condiciones especiales (para ver qué cambia por el tiempo)
  function stratCalm(k) { if (!st.p || !CTX) return null; const keep = CTX; CTX = Object.assign({}, keep, { wind: 0, rain: "seco", temp: 20, firm: "normal", stimp: 10.5, pins: "normal" }); try { return strategy(info[k], model(st.p)); } finally { CTX = keep; } }
  const f1 = v => v.toFixed(1).replace(".", ","), f2 = v => v.toFixed(2).replace(".", ",");
  const pc = v => Math.round(v * 100) + "%";
  function stratNotes(o, S, M) {
    const out = [];
    if (CTX) { const c = condLine(o, S); if (c) out.push(`<span class="cond">${c}</span>`); }
    if (S.par3) {
      const h = S.second, pl = Math.round(o.m * (S.fA || 1)), plc = Math.round(pl * (S.ca || 1)), cw = S.wA ? S.wA.cw : 0, aim = Math.round(.3 * cw * o.m / 100);
      out.push(`<b>Salida:</b> ${club(plc)} a ${o.m} m${pl !== o.m ? ` (juega como ${pl} m)` : ""}${Math.abs(aim) >= 3 ? `, apuntando ${Math.abs(aim)} m a la ${aim > 0 ? "derecha" : "izquierda"} de la bandera` : " al centro del green"} · ${pc(h.p)} de greens`);
      return out;
    }
    const t = S.tee, side = t.a > 2 ? `apuntando ${t.a} m a la derecha del centro` : t.a < -2 ? `apuntando ${-t.a} m a la izquierda del centro` : "al centro de la calle";
    out.push(`<b>Salida:</b> ${t.club} (${t.d} m) ${side} · ${pc(t.cats.fairway || 0)} de calles`);
    if (CTX && (Math.abs(t.drift) >= 4 || Math.abs(t.bias) >= 4)) out.push(`<span class="alt">${[Math.abs(t.drift) >= 4 ? `el viento la mueve ${Math.round(Math.abs(t.drift))} m a la ${t.drift > 0 ? "derecha" : "izquierda"}` : "", Math.abs(t.bias) >= 4 ? `suele fallar a la ${t.bias > 0 ? "derecha" : "izquierda"} (${Math.round(Math.abs(t.bias))} m)` : ""].filter(Boolean).join(" y ")}: por eso apunta ahí</span>`);
    const risk = ["bunker", "water", "trees"].filter(k => (t.cats[k] || 0) > .04).map(k => `${pc(t.cats[k])} ${k === "bunker" ? "búnker" : k === "water" ? "agua" : "árboles"}`);
    if (risk.length) out.push(`<span class="warn">Riesgo con ese golpe: ${risk.join(" · ")}</span>`);
    const h = S.second;
    const fa = (S.fA || 1) * (S.ca || 1);
    if (h && h.kind === "layup") out.push(`<b>Segundo:</b> dejarla a ${h.L} m (${club(h.adv * fa)}) y entrar con ${club(h.L * fa)}`);
    else if (h) out.push(`<b>Segundo:</b> ${club(h.r * fa)} desde ${Math.round(h.r)} m${Math.abs(fa - 1) > .03 ? ` (juega como ${Math.round(h.r * fa)} m)` : ""} · ${pc(h.p)} de greens`);
    if (S.ca && S.ca !== 1) out.push(`<span class="alt">En la práctica se queda ${S.ca > 1 ? "corta" : "larga"} al fallar greens: el palo ya va ${S.ca > 1 ? "un poco más largo" : "un poco más corto"}</span>`);
    if (S.alts[0]) out.push(S.alts[0].e - S.exp < .01 ? `<span class="alt">Con ${S.alts[0].club.toLowerCase()} daría lo mismo</span>` : `<span class="alt">Con ${S.alts[0].club.toLowerCase()}: ${f2(S.alts[0].e)} (${f2(S.alts[0].e - S.exp)} golpes más)</span>`);
    return out;
  }

  const compass = b => ["norte", "noreste", "este", "sureste", "sur", "suroeste", "oeste", "noroeste"][Math.round(((b % 360) + 360) % 360 / 45) % 8];
  function windWords(w) {
    const hw = w.hw, cw = w.cw, parts = [];
    if (Math.abs(hw) >= 3) parts.push(hw > 0 ? "en contra" : "a favor");
    if (Math.abs(cw) >= 3) parts.push(`de ${cw > 0 ? "la derecha" : "la izquierda"}`);
    return parts.length ? parts.join(" y ") : "casi sin efecto";
  }
  function condLine(o, S) {
    if (!CTX) return "";
    const b = [];
    if (CTX.wind) b.push(`Viento ${CTX.wind} km/h ${windWords(S.par3 ? S.wA : S.wT)}`);
    const pl = Math.round(o.m * ((S.fT || 1) + (S.fA || 1)) / 2);
    if (Math.abs(pl - o.m) >= 4) b.push(`el hoyo juega como ${pl} m`);
    return b.join(" · ");
  }
  function pracLine(k) {
    if (!CTX || !st.p) return "";
    const P = pracStats(st.p.p.id), h = P.last && P.last.holes[k]; if (!h || !+h.s) return "";
    const par = info[k].par, d = +h.s - par;
    const bits = [`${h.s} (${d === 0 ? "par" : d > 0 ? "+" + d : d})`];
    if (par > 3 && h.f) bits.push(h.f === "c" ? "calle" : h.f === "l" ? "calle fallada a la izquierda" : "calle fallada a la derecha");
    if (h.c) bits.push(h.c);
    if (h.g === 1 || h.g === 0) bits.push(h.g ? "green en regulación" : "sin green");
    if (+h.p) bits.push(`${h.p} putts`);
    if (+h.dr && par > 3) bits.push(`drive de ${h.dr} m`);
    if (h.g === 0 && h.m) bits.push({ c: "se quedó corta", l: "se pasó", i: "falló a la izquierda", d: "falló a la derecha" }[h.m] + (+h.ad ? ` desde ${h.ad} m` : ""));
    if (h.g === 0 && (h.u === 1 || h.u === 0)) bits.push(h.u ? "hizo up and down" : "no hizo up and down");
    if (+h.fp) bits.push(`primer putt a ${h.fp} m`);
    if (+h.pen) bits.push(`${h.pen} de penalidad`);
    return `En la práctica: ${bits.join(" · ")}`;
  }

  /* golpe a golpe haciendo el par: salida, segundo (y tercero en pares 5) y dos putts */
  function club(d) { return d >= 205 ? "Driver" : d >= 180 ? "Madera 3" : d >= 160 ? "Híbrido" : d >= 145 ? "Hierro 6" : d >= 130 ? "Hierro 7" : d >= 115 ? "Hierro 8" : d >= 100 ? "Hierro 9" : d >= 80 ? "Wedge" : "Sand wedge"; }
  function plan(L, len, m, par) {
    const k = len / m, out = [], s = [];
    if (par === 3) s.push(m);
    else if (par === 4) { const d1 = Math.min(232, Math.max(m - 165, m * .56)); s.push(d1, m - d1); }
    else { const d1 = Math.min(232, m * .45), d2 = Math.min(195, m - d1 - 85); s.push(d1, d2, m - d1 - d2); }
    let at = 0;
    const pin = L[L.length - 1], prev = L[L.length - 2] || L[0];
    const dir = [pin[0] - prev[0], pin[1] - prev[1]], dl = Math.hypot(...dir) || 1, u = [dir[0] / dl, dir[1] / dl], nrm = [-u[1], u[0]];
    s.forEach((d, i) => {
      const a = along(L, at * k); at += d;
      let b = i === s.length - 1 ? [pin[0] - u[0] * 6 + nrm[0] * 4, pin[1] - u[1] * 6 + nrm[1] * 4] : along(L, at * k);
      if (i < s.length - 1) { const side = (i % 2 ? -1 : 1) * 6; b = [b[0] + nrm[0] * side, b[1] + nrm[1] * side]; }
      out.push({ a, b, d: Math.round(d), club: i === 0 && par > 3 ? (d >= 205 ? "Driver" : club(d)) : club(d), kind: "full" });
    });
    const last = out[out.length - 1].b, mid = [pin[0] - u[0] * 1.1, pin[1] - u[1] * 1.1];
    out.push({ a: last, b: mid, d: Math.round(dist(last, pin)), club: "Putt", kind: "putt" });
    out.push({ a: mid, b: pin.slice(), d: 1, club: "Putt", kind: "putt", holed: true });
    return out;
  }

  function planFor(k) {
    const o = info[k], S = strat(k); if (!S) return o.shots;
    const pin = pinOf(k), out = [];
    const prev = o.L[o.L.length - 2] || o.L[0], u = (() => { const d = [pin[0] - prev[0], pin[1] - prev[1]], l = Math.hypot(...d) || 1; return [d[0] / l, d[1] / l]; })();
    const nrm = [-u[1], u[0]], near = (m, side) => [pin[0] - u[0] * m + nrm[0] * side, pin[1] - u[1] * m + nrm[1] * side];
    let at = o.tee;
    if (!S.par3) { out.push({ a: at, b: S.land, d: S.tee.d, club: S.tee.club, kind: "full" }); at = S.land; }
    let h = S.second;
    const fa = (S.fA || 1) * (S.ca || 1);
    if (h && h.kind === "layup") { const b = along(o.L, (o.m - h.L) * o.len / o.m); out.push({ a: at, b, d: Math.round(h.adv), club: club(h.adv * fa), kind: "full" }); at = b; h = { kind: "green", r: h.L }; }
    const r = h ? h.r : o.m; const g = near(r > 120 ? 8 : 5, 3);
    out.push({ a: at, b: g, d: Math.round(r), club: club(r * fa), kind: "full" });
    const mid = near(1.1, 0);
    out.push({ a: g, b: mid, d: Math.round(dist(g, pin) / (o.len / o.m)), club: "Putt", kind: "putt" });
    out.push({ a: mid, b: pin.slice(), d: 1, club: "Putt", kind: "putt", holed: true });
    return out;
  }

  /* ---------- librito de distancias (yardage book) ---------- */
  function book(k) {
    const o = info[k], sc = o.len / o.m, tee = o.tee, pin = o.pin, L = o.L;
    const prev = L[L.length - 2] || tee, du = [pin[0] - prev[0], pin[1] - prev[1]], dl = Math.hypot(...du) || 1, u = [du[0] / dl, du[1] / dl], nrm = [-u[1], u[0]];
    const R = p => Math.round(dist(tee, p) / sc);
    // obstáculos a menos de 32 m de la línea de juego: llegar (borde cercano) y pasar (borde lejano) desde la salida
    const haz = [];
    [["bunker", "Búnker"], ["water", "Agua"]].forEach(([k2, lab]) => (F[k2] || []).forEach(P => {
      if (!P.some(p => ptLine(p, L) < 32 * sc)) return;
      const c = centroid(P), dTee = R(c); if (dTee < 60) return;
      // lado respecto al sentido del juego (producto vectorial con el tramo más cercano)
      let best = 1e9, side = 0;
      for (let i = 1; i < L.length; i++) { const d = ptSeg(c, L[i - 1], L[i]); if (d < best) { best = d; const ax = L[i][0] - L[i - 1][0], ay = L[i][1] - L[i - 1][1]; side = ax * (c[1] - L[i - 1][1]) - ay * (c[0] - L[i - 1][0]); } }
      const near = dist(c, pin) < 40 * sc;
      haz.push({ kind: k2, lab, c, reach: Math.min(...P.map(R)), carry: Math.max(...P.map(R)), side: Math.abs(best) < 3 * sc ? "centro" : side > 0 ? "dcha." : "izq.", green: near, toPin: Math.round(dist(c, pin) / sc) });
    }));
    haz.sort((a, b) => a.reach - b.reach);
    // green: profundidad y anchura en el sentido del juego
    const g = F.green.map(P => ({ P, d: dist(centroid(P), pin) })).sort((a, b) => a.d - b.d)[0];
    let green = null;
    if (g && g.d < 45 * sc) {
      const pr = g.P.map(p => (p[0] - pin[0]) * u[0] + (p[1] - pin[1]) * u[1]), pw = g.P.map(p => (p[0] - pin[0]) * nrm[0] + (p[1] - pin[1]) * nrm[1]);
      const front = Math.min(...pr), back = Math.max(...pr);
      green = { depth: Math.round((back - front) / sc), width: Math.round((Math.max(...pw) - Math.min(...pw)) / sc), front: Math.round(o.m + front / sc), back: Math.round(o.m + back / sc) };
    }
    const arcs = [50, 100, 150, 200, 250].filter(r => r < o.m - 15);
    return { o, sc, u, nrm, haz, green, arcs };
  }
  function drawBook() {
    if (!st.book || st.mode !== "hole") return;
    const B = book(st.i), o = B.o, pin = o.pin, back = Math.atan2(o.tee[1] - pin[1], o.tee[0] - pin[0]);
    let h = "";
    B.arcs.forEach(r => {
      const R = r * B.sc, half = Math.min(1.1, 38 / r), a1 = back - half, a2 = back + half;
      h += `<path class="arc" d="M${pin[0] + R * Math.cos(a1)} ${pin[1] + R * Math.sin(a1)} A${R} ${R} 0 0 1 ${pin[0] + R * Math.cos(a2)} ${pin[1] + R * Math.sin(a2)}"/>`;
    });
    B.haz.forEach(z => { h += `<circle class="hz ${z.kind}" cx="${z.c[0]}" cy="${z.c[1]}" r="${2.2 * B.sc}"/>`; });
    if (st.meas) h += `<path class="meas" d="M${o.tee[0]} ${o.tee[1]}L${st.meas[0]} ${st.meas[1]}L${pin[0]} ${pin[1]}"/><circle class="measpt" cx="${st.meas[0]}" cy="${st.meas[1]}" r="${2.6 * B.sc}"/>`;
    planG.innerHTML = h;
  }
  function bookLabels() {
    const B = book(st.i), o = B.o, pin = o.pin, back = Math.atan2(o.tee[1] - pin[1], o.tee[0] - pin[0]);
    let h = "";
    B.arcs.forEach(r => { const p = screen([pin[0] + r * B.sc * Math.cos(back), pin[1] + r * B.sc * Math.sin(back)]); h += `<div class="bk-arc" style="transform:translate(${p[0]}px,${p[1]}px)">${r}</div>`; });
    const placed = [];
    B.haz.filter(z => !z.green).forEach(z => {
      let p = screen(z.c);
      for (let k = 0; k < 6 && placed.some(q => Math.abs(q[0] - p[0]) < 70 && Math.abs(q[1] - p[1]) < 22); k++) p = [p[0], p[1] + 22];
      placed.push(p);
      h += `<div class="bk-hz ${z.kind}" style="transform:translate(${p[0]}px,${p[1]}px)">${z.reach} · ${z.carry}</div>`;
    });
    if (st.meas) {
      const p = screen(st.meas), a = Math.round(dist(o.tee, st.meas) / B.sc), b = Math.round(dist(st.meas, pin) / B.sc);
      h += `<div class="bk-meas" style="transform:translate(${p[0]}px,${p[1]}px)"><b>${a} m</b> desde la salida<br><b>${b} m</b> al centro del green</div>`;
    }
    return h;
  }
  function bookPanel() {
    const B = book(st.i);
    const rows = B.haz.filter(z => !z.green).map(z => `<li><i class="dot ${z.kind}"></i>${z.lab} ${z.side}<span>llegar <b>${z.reach}</b> · pasar <b>${z.carry}</b></span></li>`);
    const gr = B.haz.filter(z => z.green);
    return `<div class="bk-panel">
      ${B.green ? `<div class="bk-green"><div><span>Green</span><b>${B.green.depth} × ${B.green.width} m</b><em>fondo × ancho</em></div><div><span>Desde la salida</span><b>${B.green.front} · ${B.o.m} · ${B.green.back}</b><em>frente · centro · fondo</em></div></div>` : ""}
      ${rows.length ? `<ul class="bk-list">${rows.join("")}</ul>` : `<p class="bk-none">Sin búnkeres ni agua en la zona de caída.</p>`}
      ${gr.length ? `<div class="bk-gb">Junto al green: ${gr.map(z => `${z.lab.toLowerCase()} ${z.side}`).join(" · ")}</div>` : ""}
      <div class="bk-tip">Toca el mapa para medir desde ese punto.</div></div>`;
  }
  /* de pantalla a mundo: el campo está inclinado en 3D, así que se busca el punto con unas pocas iteraciones */
  function unproject(sx, sy) {
    let p = [st.cam.x, st.cam.y];
    for (let it = 0; it < 8; it++) {
      const a = screen(p), e = 1 / st.cam.s, ax = screen([p[0] + e, p[1]]), ay = screen([p[0], p[1] + e]);
      const j = [[(ax[0] - a[0]) / e, (ay[0] - a[0]) / e], [(ax[1] - a[1]) / e, (ay[1] - a[1]) / e]];
      const det = j[0][0] * j[1][1] - j[0][1] * j[1][0]; if (Math.abs(det) < 1e-9) break;
      const dx = sx - a[0], dy = sy - a[1];
      p = [p[0] + (j[1][1] * dx - j[0][1] * dy) / det, p[1] + (-j[1][0] * dx + j[0][0] * dy) / det];
      if (Math.hypot(dx, dy) < .5) break;
    }
    return p;
  }

  /* ---------- escena ---------- */
  root.innerHTML = `
    <div class="rec-stage" tabindex="0" aria-label="Recorrido del campo. Usa las flechas para cambiar de hoyo.">
      <div class="rec-tilt"><svg class="rec-map" aria-hidden="true"></svg></div>
      <svg class="rec-fx" aria-hidden="true"></svg>
      <div class="rec-pins"></div>
      <div class="rec-hud rec-top"></div>
      ${meta.coach ? `<div class="rec-hud rec-who"><label>Plan para</label><b class="rec-name">Elige una jugadora en el panel</b><div class="rec-drive"></div></div>` : PLAYERS.length ? `<div class="rec-hud rec-who"><label>Jugar como</label><select class="rec-sel"><option value="">Par (visión general)</option>${PLAYERS.map((p, k) => `<option value="${k}">${esc(p.p.n)}</option>`).join("")}</select><div class="rec-drive"></div></div>` : ""}
      <div class="rec-hud rec-shots"></div>
      <div class="rec-attr">${esc(D.attribution)} · dibujo estilizado</div>
    </div>
    <div class="rec-card"></div>`;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  const stage = root.querySelector(".rec-stage"), tilt = root.querySelector(".rec-tilt"), svg = root.querySelector(".rec-map"), fx = root.querySelector(".rec-fx");
  const whoSel = root.querySelector(".rec-sel"), driveEl = root.querySelector(".rec-drive");
  const pins = root.querySelector(".rec-pins"), top = root.querySelector(".rec-top"), shotsEl = root.querySelector(".rec-shots"), card = root.querySelector(".rec-card");

  const box = D.box, coast = (F.coast[0] || []).slice();
  if (coast.length && coast[0][0] < coast[coast.length - 1][0]) coast.reverse();
  const far = 6000;
  const land = coast.length ? coast.concat([[box[0] - far, coast[coast.length - 1][1]], [box[0] - far, box[3] + far], [box[2] + far, box[3] + far], [box[2] + far, coast[0][1]]]) : [[box[0] - far, box[1] - far], [box[2] + far, box[1] - far], [box[2] + far, box[3] + far], [box[0] - far, box[3] + far]];
  const layer = (cls, arr, close = true) => `<g class="${cls}">${arr.map(p => `<path d="${dpath(p, close)}"/>`).join("")}</g>`;
  svg.innerHTML = `
    <defs>
      <pattern id="rq-stripes" patternUnits="userSpaceOnUse" width="16" height="16" patternTransform="rotate(35)"><rect width="16" height="16" fill="#7cc35a"/><rect width="8" height="16" fill="#86cc63"/></pattern>
      <pattern id="rq-rough" patternUnits="userSpaceOnUse" width="9" height="9"><rect width="9" height="9" fill="#5c8f45"/><circle cx="2" cy="3" r="1.1" fill="#557f3f"/><circle cx="6.5" cy="7" r="1" fill="#64984b"/></pattern>
      <pattern id="rq-land" patternUnits="userSpaceOnUse" width="40" height="40"><rect width="40" height="40" fill="${D.inland ? "#56733f" : "#6b6a4e"}"/><circle cx="8" cy="10" r="3" fill="${D.inland ? "#506c3a" : "#646349"}"/><circle cx="28" cy="26" r="4" fill="${D.inland ? "#5c7a44" : "#727154"}"/></pattern>
      <pattern id="rq-sea" patternUnits="userSpaceOnUse" width="60" height="22"><rect width="60" height="22" fill="#14527a"/><path d="M0 11 Q15 6 30 11 T60 11" fill="none" stroke="#2a6d98" stroke-width="1.4"/></pattern>
      <radialGradient id="rq-green" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#b3ec84"/><stop offset="1" stop-color="#8fd468"/></radialGradient>
      <filter id="rq-lip" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.1" flood-color="#2e4a1e" flood-opacity=".55"/></filter>
      <filter id="rq-tree" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="2.5" dy="3.5" stdDeviation="2" flood-color="#1d2b12" flood-opacity=".5"/></filter>
    </defs>
    <rect class="sea" x="-50%" y="-50%" width="200%" height="200%" fill="${D.inland ? "url(#rq-land)" : "url(#rq-sea)"}"/>
    <g class="cam">
      <path class="land" d="${dpath(land, true)}" fill="url(#rq-land)"/>
      <path class="surf" d="${coast.length ? dpath(coast, false) : ""}"/>
      ${layer("beach", F.beach)}${layer("rock", F.rock)}
      ${layer("heath", F.heath || [])}
      ${layer("rough", F.fairway.concat(F.green, F.tee, F.rough || []))}
      ${layer("scrub", F.scrub)}
      ${layer("water", F.water)}${layer("pool", F.pool)}
      ${layer("path", F.path, false)}
      ${layer("fairway", F.fairway)}${layer("tee", F.tee)}${layer("green", F.green)}${layer("bunker", F.bunker)}
      ${layer("bld", F.building)}
      <g class="plan"></g>
      <g class="lines">${info.map((o, k) => `<path data-h="${k}" d="${dpath(o.L, false)}"/>`).join("")}</g>
      <circle class="probe" r=".01" cx="0" cy="0"/>
    </g>`;
  const cam = svg.querySelector(".cam"), probe = svg.querySelector(".probe"), planG = svg.querySelector(".plan");

  /* ---------- cámara ---------- */
  let W = 0, Hh = 0;
  function size() {
    const r = stage.getBoundingClientRect(); W = r.width; Hh = r.height;
    svg.setAttribute("viewBox", `0 0 ${W * 2} ${Hh * 2}`); svg.style.width = W * 2 + "px"; svg.style.height = Hh * 2 + "px";
    svg.style.left = -W / 2 + "px"; svg.style.top = -Hh / 2 + "px";
    fx.setAttribute("viewBox", `0 0 ${W} ${Hh}`);
  }
  function apply(c) { cam.setAttribute("transform", `translate(${W} ${Hh}) rotate(${c.r}) scale(${c.s}) translate(${-c.x} ${-c.y})`); st.cam = c; }
  /* vista general: se gira para que el lado largo del campo quede en horizontal (salvo Buenavista, con el mar arriba) */
  const OV = (() => {
    const P = info.flatMap(o => o.L), mx = P.reduce((a, p) => a + p[0], 0) / P.length, my = P.reduce((a, p) => a + p[1], 0) / P.length;
    let sxx = 0, syy = 0, sxy = 0; P.forEach(p => { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; });
    let ang = .5 * Math.atan2(2 * sxy, sxx - syy) * 180 / Math.PI; // eje largo
    const r = D.inland ? -ang : 0, rad = r * Math.PI / 180;
    const R = p => [(p[0] - mx) * Math.cos(rad) - (p[1] - my) * Math.sin(rad), (p[0] - mx) * Math.sin(rad) + (p[1] - my) * Math.cos(rad)];
    const Q = P.map(R), w = Math.max(...Q.map(q => q[0])) - Math.min(...Q.map(q => q[0])) + 160, h = Math.max(...Q.map(q => q[1])) - Math.min(...Q.map(q => q[1])) + 160;
    const cx = (Math.max(...Q.map(q => q[0])) + Math.min(...Q.map(q => q[0]))) / 2, cy = (Math.max(...Q.map(q => q[1])) + Math.min(...Q.map(q => q[1]))) / 2;
    const back = [cx * Math.cos(-rad) - cy * Math.sin(-rad) + mx, cx * Math.sin(-rad) + cy * Math.cos(-rad) + my];
    return { x: back[0], y: back[1], w, h, r };
  })();
  function overviewCam() {
    if (!D.inland) { const bw = box[2] - box[0] - 300, bh = box[3] - box[1] - 300; return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 + 10, s: Math.min(W * .92 / bw, Hh * .86 / bh), r: 0 }; }
    return { x: OV.x, y: OV.y, s: Math.min(W * .86 / OV.w, Hh * .78 / OV.h), r: OV.r };
  }
  function holeCam(o) {
    const v = [o.pin[0] - o.tee[0], o.pin[1] - o.tee[1]], ang = Math.atan2(v[1], v[0]) * 180 / Math.PI;
    const r = -90 - ang, L = Math.max(o.len, 110);
    // inclinado, el fondo se ve más pequeño: centramos un poco hacia el green
    return { x: o.tee[0] + v[0] * .5, y: o.tee[1] + v[1] * .5, s: Math.min(Hh * .82 / L, W * .6 / 140, 3), r };
  }
  function fly(to, ms, done) {
    const from = st.cam || to;
    let dr = to.r - from.r; dr = ((dr + 540) % 360) - 180;
    const t0 = performance.now(), dur = reduce ? 1 : ms;
    st.busy = true; pins.classList.add("hide");
    (function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / dur)), e = ease(t);
      // en vuelos largos la cámara se aleja un poco a mitad de camino
      const zoomOut = 1 - .28 * Math.sin(Math.PI * e) * Math.min(1, dist([from.x, from.y], [to.x, to.y]) / 500);
      apply({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: (from.s + (to.s - from.s) * e) * zoomOut, r: from.r + dr * e });
      if (t < 1) requestAnimationFrame(step); else { st.busy = false; done && done(); }
    })(t0);
  }
  /* posición en pantalla de un punto del mundo (incluye la inclinación 3D) */
  function screen(p) {
    probe.setAttribute("cx", p[0]); probe.setAttribute("cy", p[1]);
    const r = probe.getBoundingClientRect(), s = stage.getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top];
  }

  /* ---------- interfaz ---------- */
  const total = info.reduce((s, o) => s + o.m, 0), parT = info.reduce((s, o) => s + o.par, 0);
  function renderCard() {
    const cell = (o, k) => { const S = strat(k), d = S ? S.exp - o.par : 0;
      return `<button class="rc${st.mode === "hole" && st.i === k ? " on" : ""}" data-k="${k}"><b>${k + 1}</b><span class="sc2-par p${o.par}" title="Par ${o.par}">${o.par}</span><em>${o.m} m</em>${S ? `<i class="rx ${d < -.05 ? "g" : d > .25 ? "b" : ""}">${f2(S.exp)}</i>` : ""}</button>`; };
    const sum = (a, b) => info.slice(a, b).reduce((s, o) => s + o.m, 0), sp = (a, b) => info.slice(a, b).reduce((s, o) => s + o.par, 0);
    card.innerHTML = `<div class="rc-row">${info.slice(0, 9).map((o, k) => cell(o, k)).join("")}<div class="rc tot"><b>Ida</b><span>Par ${sp(0, 9)}</span><em>${sum(0, 9)}</em></div></div>
      <div class="rc-row">${info.slice(9).map((o, k) => cell(o, k + 9)).join("")}<div class="rc tot"><b>Vuelta</b><span>Par ${sp(9, 18)}</span><em>${sum(9, 18)}</em></div></div>
      <div class="rc-foot"><span>Par ${parT} · ${total.toLocaleString("es-ES")} m desde las barras ${esc(meta.tee)}${st.p ? ` · <b>${esc(st.p.p.n)}: ${f1(expTotal())} esperado (${sgn(expTotal() - parT)})</b>` : ""}</span><button class="btn sm" data-ov>Ver todo el campo</button></div>`;
    card.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => goHole(+b.dataset.k)));
    card.querySelector("[data-ov]").addEventListener("click", overview);
  }
  const expTotal = () => info.reduce((a, o, k) => a + strat(k).exp, 0);
  const sgn = v => (v >= 0 ? "+" : "−") + f1(Math.abs(v));
  function renderTop() {
    if (st.p && st.mode === "overview") {
      const t = expTotal();
      top.innerHTML = `<div class="rt-eyebrow">${esc(st.p.p.n)} en ${esc(meta.course)}</div><div class="rt-big">${f1(t)} <small>golpes esperados (${sgn(t - parT)})</small></div><div class="rt-sub">Jugando cada hoyo de la forma más inteligente según sus números. Toca un hoyo para ver cómo.</div>`;
      shotsEl.innerHTML = `<button class="btn pri" data-go="0">Ver su estrategia hoyo a hoyo ›</button>`;
      shotsEl.querySelector("[data-go]").addEventListener("click", () => goHole(0));
      return;
    }
    if (st.mode === "overview") {
      top.innerHTML = `<div class="rt-eyebrow">${esc(meta.course)}</div><div class="rt-big">18 hoyos · Par ${parT}</div><div class="rt-sub">${total.toLocaleString("es-ES")} m · toca un hoyo para volar hasta él</div>`;
      shotsEl.innerHTML = `<button class="btn pri" data-go="0">Empezar en el hoyo 1 ›</button>`;
      shotsEl.querySelector("[data-go]").addEventListener("click", () => goHole(0));
      return;
    }
    const o = info[st.i], S = strat(st.i), shots = S ? planFor(st.i) : o.shots;
    top.innerHTML = `<div class="rt-eyebrow">Hoyo ${st.i + 1} de 18${o.si ? ` · hándicap ${o.si}` : ""}</div>
      <div class="rt-big"><span class="rt-n">${st.i + 1}</span> Par ${o.par} · ${o.m} m</div>
      ${o.notes.length && !st.book ? `<ul class="rt-notes">${o.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      <div class="seg rt-tabs" aria-label="Vista del hoyo"><button data-bk="0" aria-pressed="${!st.book}">Juego</button><button data-bk="1" aria-pressed="${st.book}">Librito</button></div>
      ${st.book ? bookPanel() : ""}
      ${!st.book && pracLine(st.i) ? `<div class="rt-prac">${esc(pracLine(st.i))}</div>` : ""}
      ${S && !st.book ? `<div class="rt-strat"><div class="rt-exp"><span>Esperado</span><b>${f2(S.exp)}</b><em class="${S.exp - o.par < -.05 ? "g" : S.exp - o.par > .25 ? "b" : ""}">${sgn(S.exp - o.par).replace(",", ",")}</em></div><ul>${stratNotes(o, S).map(x => `<li>${x}</li>`).join("")}</ul></div>` : ""}`;
    shotsEl.innerHTML = `<button class="icon-btn rs-nav" data-prev aria-label="Hoyo anterior">‹</button>
      <div class="rs-list">${shots.map((s, k) => `<div class="rs${k === st.shot ? " on" : k < st.shot ? " done" : ""}"><b>${k + 1}</b><span>${s.club}</span><em>${s.kind === "putt" ? (s.holed ? "dentro" : s.d + " m") : s.d + " m"}</em></div>`).join("")}</div>
      <button class="btn pri rs-play" data-play>${st.playing ? "Jugando…" : st.shot >= shots.length - 1 ? "Repetir" : S ? "Jugar su estrategia" : "Jugar el hoyo"}</button>
      <button class="icon-btn rs-nav" data-next aria-label="Hoyo siguiente">›</button>`;
    top.querySelectorAll("[data-bk]").forEach(b => b.addEventListener("click", () => { st.book = b.dataset.bk === "1"; st.meas = null; fx.innerHTML = ""; renderTop(); if (st.book) drawBook(); else drawPlan(); renderPins(); }));
    shotsEl.querySelector("[data-prev]").addEventListener("click", () => goHole((st.i + 17) % 18));
    shotsEl.querySelector("[data-next]").addEventListener("click", () => goHole((st.i + 1) % 18));
    shotsEl.querySelector("[data-play]").addEventListener("click", play);
  }
  function renderPins() {
    pins.innerHTML = "";
    if (st.mode === "overview") {
      info.forEach((o, k) => { const p = screen(o.pin); const b = document.createElement("button"); const S = strat(k), dd = S ? S.exp - o.par : 0; b.className = "rp" + (S ? (dd < -.05 ? " g" : dd > .25 ? " b" : " n") : ""); b.style.transform = `translate(${p[0]}px,${p[1]}px)`; b.textContent = k + 1; b.title = `Hoyo ${k + 1} · par ${o.par} · ${o.m} m${S ? ` · esperado ${f2(S.exp)}` : ""}`;
        b.addEventListener("mouseenter", () => hl(k)); b.addEventListener("mouseleave", () => hl(-1)); b.addEventListener("click", () => goHole(k)); pins.appendChild(b); });
    } else {
      const o = info[st.i], p = screen(pinOf(st.i)), t = screen(o.tee);
      if (st.book) pins.insertAdjacentHTML("beforeend", bookLabels());
      pins.insertAdjacentHTML("beforeend", `<div class="rflag" style="transform:translate(${p[0]}px,${p[1]}px)"><i></i><span>${st.i + 1}</span></div><div class="rtee" style="transform:translate(${t[0]}px,${t[1]}px)">Salida</div>`);
    }
    requestAnimationFrame(() => pins.classList.remove("hide"));
  }
  function hl(k) { svg.querySelectorAll(".lines path").forEach(p => p.classList.toggle("hot", +p.dataset.h === k)); }

  /* ---------- navegación ---------- */
  function overview() {
    stop(); st.mode = "overview"; st.shot = -1; stage.classList.remove("hole"); hl(-1); fx.innerHTML = ""; planG.innerHTML = "";
    tilt.classList.remove("tilted"); renderTop(); renderCard();
    fly(overviewCam(), 1300, renderPins);
  }
  function drawPlan() {
    planG.innerHTML = "";
    if (st.book) return drawBook();
    if (!st.p || st.mode !== "hole") return;
    const S = strat(st.i), o = info[st.i]; if (!S || !S.tee) return;
    const t = S.tee, sc = o.len / o.m, ang = Math.atan2(t.nrm[1], t.nrm[0]) * 180 / Math.PI;
    const c = S.land, rx = 2 * t.sd * sc, ry = 14 * sc;
    planG.innerHTML = `<ellipse cx="${c[0]}" cy="${c[1]}" rx="${rx}" ry="${ry}" transform="rotate(${ang} ${c[0]} ${c[1]})" class="disp"/><ellipse cx="${c[0]}" cy="${c[1]}" rx="${rx / 2}" ry="${ry / 2}" transform="rotate(${ang} ${c[0]} ${c[1]})" class="disp in"/>`;
  }
  function goHole(k) {
    stop(); st.mode = "hole"; st.i = k; st.shot = -1; st.meas = null; fx.innerHTML = ""; stage.classList.add("hole");
    svg.querySelectorAll(".lines path").forEach(p => p.classList.toggle("cur", +p.dataset.h === k));
    tilt.classList.add("tilted"); renderTop(); renderCard(); drawPlan();
    fly(holeCam(info[k]), 1500, renderPins);
  }
  function stop() { st.playing = false; clearTimeout(st.timer); }

  /* ---------- jugar el hoyo: trazado de cada golpe ---------- */
  function play() {
    if (st.busy) return;
    if (st.book) { st.book = false; st.meas = null; drawPlan(); renderPins(); }
    const o = info[st.i], shots = st.p ? planFor(st.i) : o.shots;
    if (st.playing) return;
    st.playing = true; st.shot = -1; fx.innerHTML = ""; renderTop();
    const next = () => {
      if (!st.playing) return;
      st.shot++; renderTop();
      if (st.shot >= shots.length) { st.playing = false; st.shot = shots.length - 1; renderTop(); badge(o); return; }
      shoot(shots[st.shot], () => { st.timer = setTimeout(next, 420); });
    };
    next();
  }
  function shoot(s, done) {
    const N = s.kind === "putt" ? 14 : 34, g = [];
    for (let k = 0; k <= N; k++) { const t = k / N; g.push(screen([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t])); }
    const span = Math.hypot(g[N][0] - g[0][0], g[N][1] - g[0][1]);
    const H = s.kind === "putt" ? 0 : Math.min(160, span * .42 + 20);
    const air = g.map((p, k) => [p[0], p[1] - Math.sin(Math.PI * k / N) * H]);
    const d = "M" + air.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L");
    const el = document.createElementNS(NS, "g");
    el.innerHTML = `<path class="trace${s.kind === "putt" ? " putt" : ""}" d="${d}"/><ellipse class="shadow" rx="5" ry="2.2"/><circle class="ball" r="${s.kind === "putt" ? 3.6 : 4.6}"/>`;
    fx.querySelectorAll(".lab").forEach(l => l.classList.add("old"));
    fx.appendChild(el);
    const tr = el.querySelector(".trace"), ball = el.querySelector(".ball"), sh = el.querySelector(".shadow"), L = tr.getTotalLength();
    tr.style.strokeDasharray = L; tr.style.strokeDashoffset = L;
    const dur = reduce ? 1 : s.kind === "putt" ? 900 + s.d * 40 : 1300 + Math.min(900, s.d * 3.2), t0 = performance.now();
    (function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / dur)), e = s.kind === "putt" ? 1 - Math.pow(1 - t, 2.2) : t;
      const f = e * N, k = Math.min(N - 1, Math.floor(f)), u = f - k;
      const P = (A) => [A[k][0] + (A[k + 1][0] - A[k][0]) * u, A[k][1] + (A[k + 1][1] - A[k][1]) * u];
      const b = P(air), gp = P(g);
      ball.setAttribute("cx", b[0]); ball.setAttribute("cy", b[1]); sh.setAttribute("cx", gp[0]); sh.setAttribute("cy", gp[1]);
      sh.setAttribute("opacity", .55 - .35 * Math.sin(Math.PI * e) * (H ? 1 : 0));
      tr.style.strokeDashoffset = L * (1 - e);
      if (t < 1) requestAnimationFrame(step);
      else {
        if (s.kind === "putt") { if (s.holed) ball.classList.add("in"); done && done(); return; }
        const lab = document.createElementNS(NS, "g"); lab.setAttribute("class", "lab");
        const txt = s.holed ? "¡Dentro!" : `${s.club} · ${s.d} m`;
        lab.innerHTML = `<rect rx="11" height="22" width="${txt.length * 6.6 + 18}" x="${g[N][0] + 10}" y="${g[N][1] - 30}"/><text x="${g[N][0] + 19}" y="${g[N][1] - 15}">${esc(txt)}</text>`;
        fx.appendChild(lab);
        if (s.holed) ball.classList.add("in");
        done && done();
      }
    })(t0);
  }
  function badge(o) {
    const p = screen(o.pin);
    const b = document.createElementNS(NS, "g"); b.setAttribute("class", "parbadge");
    const S = strat(st.i);
    b.innerHTML = `<circle cx="${p[0]}" cy="${p[1] - 58}" r="${S ? 30 : 26}"/><text x="${p[0]}" y="${p[1] - 53}">${S ? f2(S.exp) : "Par"}</text>`;
    fx.appendChild(b);
  }

  function renderDrive() {
    if (!driveEl) return;
    if (!st.p) { driveEl.innerHTML = ""; return; }
    const M = model(st.p), D = M.D, fromPrac = CTX && M.P && M.P.drive;
    if (fromPrac) { driveEl.innerHTML = `<div class="rd-row"><span>Su drive</span><b>${D} m</b><em>de la práctica</em></div>`; return; }
    driveEl.innerHTML = `<div class="rd-row"><span>Su drive</span><button class="icon-btn" data-d="-5" aria-label="Menos">−</button><b>${D} m</b><button class="icon-btn" data-d="5" aria-label="Más">+</button></div>
      <div class="rd-sub">Calles ${pc(M.fir)} · Greens ${pc(M.gir)} · Scrambling ${pc(M.scr)} · ${f2(M.pg)} putts/green${M.miss.fir || M.miss.gir || M.miss.scr ? " · <i>falta algún dato: uso la media</i>" : ""}</div>`;
    driveEl.querySelectorAll("[data-d]").forEach(b => b.addEventListener("click", () => { setDrive(st.p.p.id, Math.max(170, Math.min(280, D + +b.dataset.d))); refresh(); }));
  }
  function refresh() { const nm = root.querySelector(".rec-name"); if (nm) nm.textContent = st.p ? st.p.p.n : "Elige una jugadora en el panel"; renderDrive(); renderTop(); renderCard(); drawPlan(); fx.innerHTML = ""; st.shot = -1; if (st.mode === "overview") renderPins(); if (meta.onChange) meta.onChange(); }
  if (whoSel) whoSel.addEventListener("change", () => { stop(); st.p = whoSel.value === "" ? null : PLAYERS[+whoSel.value]; refresh(); });

  stage.addEventListener("click", e => {
    if (!st.book || st.mode !== "hole" || st.busy || e.target.closest(".rec-hud, button, select, a")) return;
    const r = stage.getBoundingClientRect(); st.meas = unproject(e.clientX - r.left, e.clientY - r.top);
    drawBook(); renderPins();
  });

  /* ---------- arranque ---------- */
  size(); apply(overviewCam()); renderTop(); renderCard(); renderPins();
  stage.addEventListener("keydown", e => { if (e.key === "ArrowRight") goHole(st.mode === "hole" ? (st.i + 1) % 18 : 0); if (e.key === "ArrowLeft") goHole(st.mode === "hole" ? (st.i + 17) % 18 : 17); if (e.key === "Escape") overview(); if (e.key === " " && st.mode === "hole") { e.preventDefault(); play(); } });
  let rt = 0; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (!root.isConnected) return; size(); apply(st.mode === "hole" ? holeCam(info[st.i]) : overviewCam()); fx.innerHTML = ""; renderPins(); }, 150); });
  /* resumen para el panel del entrenador */
  function summary() {
    if (!st.p) return null;
    const M = model(st.p);
    const holes = info.map((o, k) => {
      const S = strat(k), C = stratCalm(k);
      const cl = x => (!x ? "" : x.par3 ? club(Math.round(o.m * (x.fA || 1) * (x.ca || 1))) : x.tee.club);
      const lay = x => (x && x.second && x.second.kind === "layup" ? x.second.L : null);
      const changes = [];
      if (C && cl(S) !== cl(C)) changes.push(`${cl(C)} → ${cl(S)}`);
      if (C && lay(S) !== lay(C)) changes.push(lay(S) ? `dejarla a ${lay(S)} m en vez de ir a green` : "ir a green en vez de dejarla corta");
      if (C && S.tee && C.tee && Math.abs(S.tee.a - C.tee.a) >= 6) changes.push(`apuntar ${Math.abs(S.tee.a)} m a la ${S.tee.a > 0 ? "derecha" : "izquierda"}`);
      const strip = x => x.replace(/<[^>]+>/g, "");
      return { k, par: o.par, m: o.m, si: o.si, exp: S.exp, calm: C ? C.exp : S.exp, club: cl(S), changes, cond: condLine(o, S), prac: pracLine(k), plays: Math.round(o.m * ((S.fT || 1) + (S.fA || 1)) / 2), notes: stratNotes(o, S).map(strip).filter(x => !/^Viento|^el hoyo/.test(x)) };
    });
    return { player: st.p.p, M, P: M.P, holes, exp: holes.reduce((a, h) => a + h.exp, 0), calm: holes.reduce((a, h) => a + h.calm, 0), par: parT };
  }
  function bestPlan(k) { // el plan de la web en el mismo formato que el del entrenador
    const S = strat(k), o = info[k]; if (!S) return null;
    if (S.par3) { const cw = S.wA ? S.wA.cw : 0, aim = .3 * cw * o.m / 100; return { c: club(Math.round(o.m * (S.fA || 1) * (S.ca || 1))), a: aim >= 3 ? "r" : aim <= -3 ? "l" : "c", s: "" }; }
    const a = S.tee.a; return { c: S.tee.club, a: a >= 4 ? "r" : a <= -4 ? "l" : "c", s: S.second && S.second.kind === "layup" ? "l" : "g" };
  }
  function evalCoach(plan) {
    if (!st.p) return null;
    return info.map((o, k) => {
      const S = strat(k), p = plan && plan[k];
      if (!p || (!p.c && !p.a && !p.s)) return { k, set: false, best: S.exp, bp: bestPlan(k) };
      const r = S.evalPlan(p); return { k, set: true, e: r.e, note: r.note, best: S.exp, bp: bestPlan(k) };
    });
  }
  return {
    goHole, overview, summary, evalCoach, bestPlan, pinInfo: k => ({ code: pinCode(k) }),
    setCtx(c) { CTX = c; VER++; STRAT.clear(); refresh(); },
    setPractice(p) { PRAC = p || {}; VER++; STRAT.clear(); refresh(); },
    setPlayer(pid) { stop(); const i = PLAYERS.findIndex(x => x.p.id === pid); st.p = i < 0 ? null : PLAYERS[i]; refresh(); },
  };
};
