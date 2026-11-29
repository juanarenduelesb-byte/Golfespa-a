/* Área privada · Calendario 2027.
   Torneos de 2027, ficha de cada campo (tarjeta, distancias, cómo es) y a qué jugadora le encaja mejor,
   con los números de sus Excel. Datos de campos y torneos: cal27.js (pipeline/campos.py). */
window.CalPage = function (C) {
  "use strict";
  const { J, esc, avatar, st, playerStats } = C;
  const D = window.CAL27 || { events: [], courses: {} };
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MESL = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const TEE = { white: "Blancas", yellow: "Amarillas", blue: "Azules", red: "Rojas", orange: "Naranjas", black: "Negras", green: "Verdes", "tee 60": "Blancas", "tee 57": "Amarillas", "tee 54": "Azules", "tee 51": "Rojas", "back mens": "Blancas", "front mens": "Amarillas", "back ladies": "Azules", "front ladies": "Rojas" };
  const teeName = n => TEE[String(n).toLowerCase()] || n;
  const TEECOL = { Blancas: "#f4f4f4", Amarillas: "#f2c230", Azules: "#2f6fd6", Rojas: "#d41f28", Naranjas: "#f08a24", Negras: "#1d1d1f", Verdes: "#2e9e5b" };
  const nf = n => n.toLocaleString("es-ES");
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const daysTo = iso => Math.round((new Date(iso + "T00:00:00") - today()) / 864e5);
  const range = (a, b) => { const [, ma, da] = a.split("-").map(Number), [, mb, db] = b.split("-").map(Number); return ma === mb ? `${da}–${db} ${MES[ma - 1]}` : `${da} ${MES[ma - 1]} – ${db} ${MES[mb - 1]}`; };
  const H = { tee: {}, how: false };

  /* ---------- campo ---------- */
  function course(ev) {
    const c = D.courses[ev.course];
    const tees = c.tees.slice().sort((a, b) => Math.abs(a.tot - ev.target) - Math.abs(b.tot - ev.target));
    const tee = (H.tee[ev.id] && c.tees.find(t => t.n === H.tee[ev.id])) || tees[0];
    const par = c.pars.reduce((a, b) => a + b, 0);
    const n = k => c.pars.filter(p => p === k).length;
    const avgLen = k => { const v = c.pars.map((p, i) => (p === k ? tee.m[i] : null)).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
    const norm = tee.tot * 72 / par;                         // longitud equivalente a par 72
    const len = Math.max(0, Math.min(1, (norm - 5350) / 800)); // 5.350 m = corto · 6.150 m = muy largo (mujeres élite)
    return { c, tee, par, n3: n(3), n4: n(4), n5: n(5), a3: avgLen(3), a4: avgLen(4), a5: avgLen(5), len, longest: Math.max(...tee.m), probable: tees[0] };
  }

  /* ---------- jugadoras que pueden jugarlo ---------- */
  function eligible(pool, ev) {
    let modes = pool === "all" ? ["ncaa", "nac"] : [pool];
    if (ev.pool === "nac") modes = modes.filter(m => m === "nac");
    const out = [];
    for (const m of modes) for (const p of J[m] || []) {
      if (ev.id === "eym27" && p.by && p.by < 2011) continue;   // sub-16 en 2027
      if ((ev.id === "egtc27" || ev.id === "jvag27") && p.by && p.by < 2009) continue; // sub-18 en 2027
      const s = playerStats(m, p, "todas", "all");
      if (!s.m || s.m.n < 3) continue;
      out.push({ p, mode: m, m: s.m, ageUnknown: ev.pool === "nac" && !p.by });
    }
    return out;
  }

  /* ---------- encaje: qué pide el campo y quién lo tiene ---------- */
  const FACT = [
    { k: "fir", hi: true, l: "calles", f: v => `${v.toFixed(0)}% de calles`, why: "aquí fallar la calle cuesta caro" },
    { k: "gir", hi: true, l: "greens en regulación", f: v => `${v.toFixed(0)}% de greens`, why: "campo largo: hay que llegar en regulación" },
    { k: "par5", hi: false, l: "pares 5", f: v => `${v.toFixed(2).replace(".", ",")} de media en pares 5`, why: "los pares 5 son donde se gana aquí" },
    { k: "scr", hi: true, l: "juego corto", f: v => `${v.toFixed(0)}% de scrambling`, why: "greens difíciles: se fallan y hay que salvarlos" },
    { k: "putts", hi: false, l: "putt", f: v => `${v.toFixed(1).replace(".", ",")} putts por vuelta`, why: "greens con mucha caída" },
    { k: "par3", hi: false, l: "pares 3", f: v => `${v.toFixed(2).replace(".", ",")} de media en pares 3`, why: "muchos pares 3 o muy largos" },
    { k: "bogeys", hi: false, l: "regularidad", f: v => `${v.toFixed(1).replace(".", ",")} bogeys por vuelta`, why: "viento y dificultad: gana quien no regala golpes" },
  ];
  function weights(K) {
    const c = K.c;
    return {
      fir: 0.5 + 1.6 * c.prec,
      gir: 0.7 + 1.0 * K.len,
      par5: 0.2 + 1.3 * K.len * (K.n5 / 4),
      scr: 0.4 + 1.2 * c.greens,
      putts: 0.3 + 0.8 * c.greens,
      par3: 0.2 + 0.6 * (K.n3 / 4) + 0.4 * Math.max(0, ((K.a3 || 140) - 140) / 40),
      bogeys: 0.4 + 1.1 * c.wind + 0.4 * c.water,
    };
  }
  function fit(rows, K) {
    const W = weights(K);
    const S = {};
    for (const f of FACT) {
      const v = rows.map(r => r.m[f.k]).filter(x => x != null && isFinite(x));
      const mu = v.reduce((a, b) => a + b, 0) / (v.length || 1);
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length || 1)) || 1;
      S[f.k] = { mu, sd };
    }
    const pars = K.c.pars;
    return rows.map(r => {
      let num = 0, den = 0; const parts = [];
      for (const f of FACT) {
        const v = r.m[f.k]; if (v == null || !isFinite(v)) continue;
        const z = Math.max(-2.5, Math.min(2.5, ((v - S[f.k].mu) / S[f.k].sd) * (f.hi ? 1 : -1)));
        num += W[f.k] * z; den += W[f.k]; parts.push({ f, v, z, c: W[f.k] * z, w: W[f.k] });
      }
      const raw = den ? num / den : 0;
      const gen = parts.length ? parts.reduce((s, x) => s + x.z, 0) / parts.length : 0;   // su nivel general (todo pesa igual)
      const adv = 1.5 * (raw - gen);                                                       // golpes que gana o pierde por cómo es el campo
      const exp = r.m.par3 && r.m.par4 && r.m.par5 ? pars.reduce((s, p) => s + (p === 3 ? r.m.par3 : p === 4 ? r.m.par4 : r.m.par5), 0) - K.par : null;
      const proj = exp == null ? null : exp - adv;
      const pros = parts.filter(x => x.z > 0.25).sort((a, b) => b.c - a.c).slice(0, 2);
      const cons = parts.filter(x => x.z < -0.4).sort((a, b) => a.c - b.c).slice(0, 1);
      return { ...r, raw, adv, exp, proj, pros, cons };
    }).sort((a, b) => (a.proj == null) - (b.proj == null) || (a.proj ?? 0) - (b.proj ?? 0) || b.raw - a.raw);
  }
  const needs = K => { const W = weights(K); return FACT.map(f => ({ f, w: W[f.k] })).sort((a, b) => b.w - a.w).slice(0, 3); };

  /* ---------- piezas ---------- */
  const level = v => (v >= 0.7 ? "Mucha" : v >= 0.4 ? "Media" : "Poca");
  const bar = (l, v, hint) => `<div class="cbar"><span>${l}</span><i><b style="width:${Math.round(v * 100)}%"></b></i><em>${level(v)}</em>${hint ? `<small>${hint}</small>` : ""}</div>`;
  const fitCol = i => (i >= 50 ? `color-mix(in srgb, var(--good) ${Math.round((i - 50) * 2.2)}%, transparent)` : `color-mix(in srgb, var(--bad) ${Math.round((50 - i) * 2)}%, transparent)`);
  const fmtTp = v => (v == null ? "—" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1).replace(".", ","));
  const who = r => `<a class="hl" href="#/${r.mode}/p/${r.p.id}">${esc(r.p.n)}</a>`;
  const short = n => { const w = n.split(" "); return w.length > 2 ? `${w[0]} ${w[1]}` : n; };

  /* tarjeta del campo: barras y tabla en la misma rejilla, alineadas columna a columna */
  function scorecardPro(K) {
    const c = K.c, t = K.tee, hasSi = c.si && c.si.some(x => x);
    const li = t.m.indexOf(Math.max(...t.m)), si1 = hasSi ? c.si.indexOf(1) : -1;
    const half = (a, b, lab) => {
      const idx = Array.from({ length: b - a }, (_, i) => a + i);
      const cells = (fn, cls = "") => idx.map(i => `<div class="sc2-c ${cls}">${fn(i)}</div>`).join("");
      return `<div class="sc2-g mc-g">
        <div class="sc2-l">Hoyo</div>${cells(i => i + 1, "sc2-h")}<div class="sc2-c sc2-tot sc2-h">${lab}</div>
        <div class="sc2-l">Par</div>${cells(i => `<span class="sc2-par p${c.pars[i]}">${c.pars[i]}</span>`)}<div class="sc2-c sc2-tot"><b>${idx.reduce((x, i) => x + c.pars[i], 0)}</b></div>
        <div class="sc2-l">Metros</div>${cells(i => t.m[i], "sc2-m")}<div class="sc2-c sc2-tot sc2-m"><b>${nf(idx.reduce((x, i) => x + t.m[i], 0))}</b></div>
        ${hasSi ? `<div class="sc2-l">Hándicap</div>${cells(i => c.si[i] || "", "sc2-si")}<div class="sc2-c sc2-tot"></div>` : ""}
      </div>`;
    };
    return `<div class="sc2-head"><div><h3>Tarjeta del campo</h3><div class="muted">Par ${K.par} · ${nf(t.tot)} m desde las barras ${esc(teeName(t.n).toLowerCase())}</div></div>
        <div class="seg sc2-tees" aria-label="Barras de salida">${c.tees.map(x => `<button data-tee="${esc(x.n)}" aria-pressed="${x.n === t.n}"><i style="background:${TEECOL[teeName(x.n)] || "var(--fg3)"}"></i>${esc(teeName(x.n))} <span>${nf(x.tot)}</span></button>`).join("")}</div></div>
      <div class="mc-stats">
        <div class="mc-st"><span>Par</span><b>${K.par}</b><small>${K.n3} pares 3 · ${K.n4} pares 4 · ${K.n5} pares 5</small></div>
        <div class="mc-st dark"><span>Metros</span><b>${nf(t.tot)}</b><small>barras ${esc(teeName(t.n).toLowerCase())}</small></div>
        <div class="mc-st"><span>Hoyo más largo</span><b>${t.m[li]} m</b><small>hoyo ${li + 1} · par ${c.pars[li]}</small></div>
        <div class="mc-st"><span>${si1 >= 0 ? "El más difícil" : "Par 3 de media"}</span><b>${si1 >= 0 ? `Hoyo ${si1 + 1}` : `${K.a3} m`}</b><small>${si1 >= 0 ? `hándicap 1 · par ${c.pars[si1]} · ${t.m[si1]} m` : "longitud media de los pares 3"}</small></div>
      </div>
      <div class="sc2-wrap">${half(0, 9, "Ida")}${half(9, 18, "Vuelta")}</div>
      <div class="sc2-foot"><span class="sc2-key"><i class="p3"></i>Par 3</span><span class="sc2-key"><i class="p4"></i>Par 4</span><span class="sc2-key"><i class="p5"></i>Par 5</span>
        <span class="muted">Las barras de salida del torneo las fija el comité; ${esc(teeName(K.probable.n).toLowerCase())} son las más probables. Distancias pasadas de yardas a metros.</span></div>`;
  }
  /* tu tarjeta: apuntar golpes y putts hoyo a hoyo; se guarda en este navegador */
  const MCK = id => "esp-card-" + id;
  const mcGet = id => { try { const o = JSON.parse(localStorage.getItem(MCK(id)) || "{}"); return { s: o.s || [], p: o.p || [] }; } catch (e) { return { s: [], p: [] }; } };
  const mcSet = (id, o) => { try { localStorage.setItem(MCK(id), JSON.stringify(o)); } catch (e) {} };
  const mcCls = (sc, par) => { if (!sc) return ""; const d = sc - par; return d <= -2 ? "eg" : d === -1 ? "bd" : d === 0 ? "" : d === 1 ? "bg" : "db"; };
  function myCard(ev, K) {
    const c = K.c, t = K.tee, st = mcGet(ev.id);
    const half = (a, b, lab, code) => {
      const idx = Array.from({ length: b - a }, (_, i) => a + i);
      const cells = (fn, cls = "") => idx.map(i => `<div class="sc2-c ${cls}">${fn(i)}</div>`).join("");
      return `<div class="sc2-g mc-g">
        <div class="sc2-l">Hoyo</div>${cells(i => i + 1, "sc2-h")}<div class="sc2-c sc2-tot sc2-h">${lab}</div>
        <div class="sc2-l">Par</div>${cells(i => `<span class="sc2-par p${c.pars[i]}">${c.pars[i]}</span>`)}<div class="sc2-c sc2-tot"><b>${idx.reduce((x, i) => x + c.pars[i], 0)}</b></div>
        <div class="sc2-l">Metros</div>${cells(i => t.m[i], "sc2-m mc-mt")}<div class="sc2-c sc2-tot sc2-m"><b>${nf(idx.reduce((x, i) => x + t.m[i], 0))}</b></div>
        <div class="sc2-l mc-strong">Golpes</div>${cells(i => `<input class="mc-in ${mcCls(+st.s[i], c.pars[i])}" type="number" inputmode="numeric" min="1" max="15" data-mc="s" data-i="${i}" value="${st.s[i] || ""}" aria-label="Golpes hoyo ${i + 1}">`, "mc-row")}<div class="sc2-c sc2-tot mc-big" data-mct="s${code}">–</div>
        <div class="sc2-l">Putts</div>${cells(i => `<input class="mc-pt" type="number" inputmode="numeric" min="0" max="9" data-mc="p" data-i="${i}" value="${st.p[i] || ""}" aria-label="Putts hoyo ${i + 1}">`, "mc-row2")}<div class="sc2-c sc2-tot" data-mct="p${code}">–</div>
      </div>`;
    };
    return `<div class="sc2-head"><div><h3>Tu tarjeta</h3><div class="muted">Par ${K.par} · ${nf(t.tot)} m desde las barras ${esc(teeName(t.n).toLowerCase())}</div></div>
        <div class="seg sc2-tees" aria-label="Barras de salida">${c.tees.map(x => `<button data-tee="${esc(x.n)}" aria-pressed="${x.n === t.n}"><i style="background:${TEECOL[teeName(x.n)] || "var(--fg3)"}"></i>${esc(teeName(x.n))}</button>`).join("")}</div></div>
      <div class="mc-stats">
        <div class="mc-st"><span>Golpes</span><b data-mcs="tot">–</b><small data-mcs="played">0/18 hoyos</small></div>
        <div class="mc-st dark"><span>Resultado</span><b data-mcs="par">–</b><small>sobre el par jugado</small></div>
        <div class="mc-st"><span>Birdies o mejor</span><b data-mcs="bir">–</b><small data-mcs="mix">0 pares · 0 bogeys+</small></div>
        <div class="mc-st"><span>Putts</span><b data-mcs="put">–</b><small data-mcs="pavg">– por hoyo</small></div>
      </div>
      <div class="sc2-wrap">${half(0, 9, "Ida", "i")}${half(9, 18, "Vuelta", "v")}</div>
      <div class="sc2-foot"><span class="sc2-key"><i class="mc-k eg"></i>Eagle</span><span class="sc2-key"><i class="mc-k bd"></i>Birdie</span><span class="sc2-key"><i class="mc-k bg"></i>Bogey</span><span class="sc2-key"><i class="mc-k db"></i>Doble+</span>
        <span class="muted">Se guarda en este navegador.</span><button class="btn sm" data-mcclear>Vaciar tarjeta</button></div>`;
  }
  function bindMyCard(root, ev, K) {
    if (!root) return;
    const pars = K.c.pars;
    const calc = () => {
      const st = mcGet(ev.id), n = i => { const v = parseInt(st.s[i], 10); return isNaN(v) ? null : v; }, pn = i => { const v = parseInt(st.p[i], 10); return isNaN(v) ? null : v; };
      const sum = (a, b, f) => { let x = 0, any = false; for (let i = a; i < b; i++) { const v = f(i); if (v != null) { x += v; any = true; } } return any ? x : "–"; };
      const set = (sel, v) => { const e = root.querySelector(sel); if (e) e.textContent = v; };
      set('[data-mct="si"]', sum(0, 9, n)); set('[data-mct="sv"]', sum(9, 18, n)); set('[data-mct="pi"]', sum(0, 9, pn)); set('[data-mct="pv"]', sum(9, 18, pn));
      const done = pars.map((p, i) => ({ p, s: n(i) })).filter(x => x.s != null);
      const tot = done.reduce((a, x) => a + x.s, 0), diff = tot - done.reduce((a, x) => a + x.p, 0);
      const pl = pars.map((_, i) => pn(i)).filter(v => v != null), pt = pl.reduce((a, b) => a + b, 0);
      set('[data-mcs="tot"]', done.length ? tot : "–"); set('[data-mcs="played"]', `${done.length}/18 hoyos`);
      set('[data-mcs="par"]', !done.length ? "–" : diff === 0 ? "Par" : (diff > 0 ? "+" : "−") + Math.abs(diff));
      set('[data-mcs="bir"]', done.length ? done.filter(x => x.s < x.p).length : "–");
      set('[data-mcs="mix"]', `${done.filter(x => x.s === x.p).length} pares · ${done.filter(x => x.s > x.p).length} bogeys+`);
      set('[data-mcs="put"]', pl.length ? pt : "–"); set('[data-mcs="pavg"]', `${pl.length ? (pt / pl.length).toFixed(1).replace(".", ",") : "–"} por hoyo`);
    };
    root.querySelectorAll("[data-mc]").forEach(inp => inp.addEventListener("input", () => {
      const st = mcGet(ev.id), k = inp.dataset.mc, i = +inp.dataset.i;
      st[k][i] = inp.value.replace(/\D/g, "").slice(0, 2); mcSet(ev.id, st);
      if (k === "s") inp.className = "mc-in " + mcCls(+st.s[i], pars[i]);
      calc();
    }));
    const clr = root.querySelector("[data-mcclear]");
    if (clr) clr.addEventListener("click", () => { mcSet(ev.id, { s: [], p: [] }); root.querySelectorAll("[data-mc]").forEach(i => { i.value = ""; if (i.dataset.mc === "s") i.className = "mc-in"; }); calc(); });
    calc();
  }
  function holeStrip(K) {
    const max = Math.max(...K.tee.m);
    return `<div class="hstrip" role="img" aria-label="Metros de cada hoyo">${K.tee.m.map((m, i) => `<div class="hs p${K.c.pars[i]}" title="Hoyo ${i + 1} · par ${K.c.pars[i]} · ${m} m"><b style="height:${Math.round(18 + 82 * m / max)}%"></b><span>${i + 1}</span></div>`).join("")}</div>
      <div class="legend"><span><i style="background:var(--c2)"></i>Par 3</span><span><i style="background:var(--fg3)"></i>Par 4</span><span><i style="background:var(--accent)"></i>Par 5</span></div>`;
  }
  function scorecard(ev, K) {
    const c = K.c, t = K.tee;
    const half = (a, b) => c.pars.slice(a, b);
    const row = (lab, arr, cls = "") => `<tr class="${cls}"><th>${lab}</th>${arr.map(x => `<td class="n">${x ?? ""}</td>`).join("")}</tr>`;
    const block = (a, b, lab) => `<table class="sc"><thead><tr><th>Hoyo</th>${Array.from({ length: b - a }, (_, i) => `<th class="n">${a + i + 1}</th>`).join("")}<th class="n">${lab}</th></tr></thead><tbody>
      ${row("Par", [...half(a, b), half(a, b).reduce((x, y) => x + y, 0)], "par")}
      ${row(`Metros (${esc(teeName(t.n))})`, [...t.m.slice(a, b), t.m.slice(a, b).reduce((x, y) => x + y, 0)], "mt")}
      ${c.si && c.si.some(x => x) ? row("Hándicap", [...c.si.slice(a, b), ""], "si") : ""}
      </tbody></table>`;
    return `<div class="tw">${block(0, 9, "Ida")}</div><div class="tw" style="margin-top:8px">${block(9, 18, "Vuelta")}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:12px;align-items:center"><span class="muted" style="font-size:12px;margin-right:4px">Barras:</span>
      ${c.tees.map(x => `<button class="teeb${x.n === t.n ? " on" : ""}" data-tee="${esc(x.n)}"><i style="background:${TEECOL[teeName(x.n)] || "var(--fg3)"}"></i>${esc(teeName(x.n))} · ${nf(x.tot)} m${x.n === K.probable.n ? " ·&nbsp;probables" : ""}</button>`).join("")}</div>`;
  }

  /* ---------- ficha de un torneo ---------- */
  const REC = { buenavista: "buenavista", hilversum: "hilversum", rungsted: "rungsted", lausanne: "lausanne", morfontaine: "morfontaine", rabat: "rabat" };
  const tabs = (pool, ev, on) => REC[ev.course] ? `<div class="seg" aria-label="Vista del torneo" style="margin:0 0 14px"><button data-go="#/${pool}/cal/${ev.id}" aria-pressed="${on === "ficha"}">Ficha del torneo</button><button data-go="#/${pool}/cal/${ev.id}/rec" aria-pressed="${on === "rec"}">Recorrido</button></div>` : "";
  function recView(pool, ev, $app, shell, bindShell) {
    const K = course(ev), c = K.c, id = REC[ev.course];
    $app.innerHTML = shell("cal", `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><a class="btn sm" href="#/${pool}/cal" style="margin-bottom:14px">← Calendario 2027</a>${tabs(pool, ev, "rec")}</div>
      <section class="rec-wrap"><div class="rec-head"><div><div class="eyebrow">${esc(range(ev.a, ev.b))} 2027 · ${esc(ev.short)}</div><h2>${esc(c.l)}</h2><div class="muted">${esc(c.place)} · ${esc(c.designer)}</div></div></div><div class="rec-root"><div class="rec-loading">Cargando el recorrido…</div></div></section>`);
    bindShell();
    const go = () => { const root = $app.querySelector(".rec-root"); if (!root || !window.REC || !window.REC[id]) return; window.RecView(root, window.REC[id], { course: c.l, pars: c.pars, si: c.si, meters: K.tee.m, tee: teeName(K.tee.n).toLowerCase(), players: eligible(pool, ev).sort((a, b) => a.p.n.localeCompare(b.p.n, "es")) }); };
    if (window.REC && window.REC[id] && window.RecView) return go();
    const load = src => new Promise((ok, ko) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); });
    Promise.all([window.RecView ? 0 : load("rec.js"), load(`rec/${id}.js`)]).then(go).catch(() => { const r = $app.querySelector(".rec-root"); if (r) r.innerHTML = `<div class="badbox">No se ha podido cargar el recorrido.</div>`; });
  }

  function detail(pool, ev, focus, $app, shell, bindShell) {
    if (focus === "rec") return recView(pool, ev, $app, shell, bindShell);
    const K = course(ev), c = K.c;
    const rows = fit(eligible(pool, ev), K);
    const d = daysTo(ev.a);
    const blocked = ev.pool === "nac" && pool === "ncaa";
    const nd = needs(K);
    const ranking = blocked ? `<div class="infobox">Es un torneo sub-18 o sub-16: se mira con las jugadoras de <b>Nacional</b>. <a href="#/nac/cal/${ev.id}">Ver con Nacional</a></div>`
      : !rows.length ? `<p class="muted">No hay jugadoras con Excel suficiente (3 vueltas o más) en este grupo.</p>`
      : `<ol class="fitl">${rows.map((r, i) => `<li class="${r.p.id === focus ? "me" : ""}">
          <span class="fr">${i + 1}</span>${avatar(r.p, r.mode, "sm")}
          <div class="fw"><div class="fn">${who(r)}${r.ageUnknown ? ` <span class="chip" title="No tenemos su año de nacimiento">edad sin confirmar</span>` : ""}${r.m.n < 10 ? ` <span class="chip" title="Menos de 10 vueltas en sus Excel">solo ${r.m.n} vueltas</span>` : ""}${r.proj == null ? ` <span class="chip" title="Su Excel no trae el resultado por tipo de hoyo">sin datos por par</span>` : ""}</div>
            <div class="fwhy">${r.pros.map(x => `<span class="pro">✓ ${esc(x.f.f(x.v))}</span>`).join("")}${r.cons.map(x => `<span class="con">Ojo: ${esc(x.f.f(x.v))}</span>`).join("")}</div></div>
          <div class="fx"><div class="fs big"><b>${fmtTp(r.proj)}</b><span>previsto</span></div><div class="fadv ${r.adv >= 0.15 ? "g" : r.adv <= -0.15 ? "b" : ""}">${Math.abs(r.adv) < 0.15 ? "neutro" : `${r.adv > 0 ? "le favorece" : "le perjudica"}<b>${r.adv > 0 ? "−" : "+"}${Math.abs(r.adv).toFixed(1).replace(".", ",")}</b>`}</div></div>
        </li>`).join("")}</ol>`;
    const html = `
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><a class="btn sm" href="#/${pool}/cal" style="margin-bottom:14px">← Calendario 2027</a>${tabs(pool, ev, "ficha")}</div>
      ${!REC[ev.course] ? `<div class="infobox" style="margin:0 0 14px">Todavía no hay vista de recorrido de este campo: estamos trazándolo desde la foto aérea con el orden oficial de los hoyos. Mientras tanto tienes la ficha y la tarjeta del campo.</div>` : ""}
      ${REC[ev.course] ? `<a class="recpromo" href="#/${pool}/cal/${ev.id}/rec"><span><b>Nuevo · Recorrido</b> Vuela por los 18 hoyos de ${esc(D.courses[ev.course].l)} y mira cómo se juega cada uno golpe a golpe</span><em>Ver recorrido ›</em></a>` : ""}
      <section class="card glass calhero">
        <div class="ch-l">
          <div class="eyebrow">${esc(range(ev.a, ev.b))} 2027 · ${d > 0 ? `faltan ${d} días` : d === 0 ? "empieza hoy" : "ya jugado"}</div>
          <h2>${esc(ev.l)}</h2>
          <div class="ch-sub">${esc(c.l)} · ${esc(c.place)}</div>
          <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:10px"><span class="chip acc">${esc(ev.cat)}</span><span class="chip">${esc(ev.who)}</span></div>
          <p class="muted" style="margin:12px 0 0;max-width:70ch">${esc(ev.fmt)}</p>
          ${ev.note ? `<div class="warnbox" style="margin-top:12px">${esc(ev.note)}</div>` : ""}
          ${ev.id === "eltc27" || ev.id === "egtc27" ? `<a class="nextlink" href="#/${pool}/hist"><span>Cómo le fue a España en este europeo otros años</span><b>Ver torneos anteriores ›</b></a>` : ""}
        </div>
        <div class="kpis ch-k">
          <div class="kpi"><div class="l">Par</div><div class="v">${K.par}</div><div class="s">${K.n3} pares 3 · ${K.n4} pares 4 · ${K.n5} pares 5</div></div>
          <div class="kpi"><div class="l">Metros</div><div class="v">${nf(K.tee.tot)}</div><div class="s">barras ${esc(teeName(K.tee.n).toLowerCase())}${K.tee.n === K.probable.n ? " (las más probables)" : ""}</div></div>
          <div class="kpi"><div class="l">Tipo</div><div class="v sm">${esc(c.kind)}</div><div class="s">${esc(c.designer)}</div></div>
          <div class="kpi"><div class="l">Lo que más pesa</div><div class="v sm">${nd.map(x => esc(x.f.l)).join(" · ")}</div><div class="s">según cómo es el campo</div></div>
        </div>
      </section>
      <div class="calgrid">
        <section class="card glass"><h3>A quién favorece <small>${pool === "all" ? "NCAA y Nacional juntas" : pool === "ncaa" ? "NCAA" : "Nacional"}</small></h3>
          ${pool === "all" && !blocked ? `<p class="muted" style="font-size:12px;margin:-8px 0 12px">Estás mezclando NCAA y Nacional: compáralas con cuidado, juegan torneos distintos.</p>` : ""}
          ${ranking}
          <details class="how"${H.how ? " open" : ""}><summary>¿Cómo se calcula?</summary>
            <p><b>Previsto</b>: golpes sobre el par que haría en este campo. Sale de cómo juega de media cada par 3, par 4 y par 5 en sus Excel, aplicado a los pares de este campo, y de lo que el campo premia o castiga.</p>
            <p><b>Le favorece / le perjudica</b>: golpes que gana o pierde por cómo es este campo comparado con su nivel normal. Lo calculamos con sus calles, greens, pares 5, juego corto, putt, pares 3 y bogeys frente a las demás, dando más peso a lo que pide este campo: ${nd.map(x => `${esc(x.f.l)} (${esc(x.f.why)})`).join("; ")}.</p>
            <p>Con pocas vueltas el número se mueve mucho: lo marcamos con una etiqueta. Es una ayuda para decidir, no sustituye ver jugar a la jugadora.</p>
          </details>
        </section>
        <section class="card glass"><h3>Así es el campo</h3>
          <p style="margin:0 0 14px">${esc(c.about)}</p>
          ${bar("Longitud", K.len, `${nf(K.tee.tot)} m para par ${K.par}`)}
          ${bar("Precisión desde el tee", c.prec)}
          ${bar("Greens difíciles", c.greens)}
          ${bar("Viento", c.wind)}
          ${bar("Agua en juego", c.water)}
          <h4 class="eb">Claves</h4><ul class="keys">${c.keys.map(k => `<li>${esc(k)}</li>`).join("")}</ul>
          <div class="kmini"><div><b>${K.a3 || "—"} m</b><span>par 3 de media</span></div><div><b>${K.a4 || "—"} m</b><span>par 4 de media</span></div><div><b>${K.a5 || "—"} m</b><span>par 5 de media</span></div><div><b>${K.longest} m</b><span>hoyo más largo</span></div></div>
          <p class="muted" style="font-size:11.5px;margin-top:12px">Fuentes: ${c.src.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(" · ")}. Las barras de longitud, precisión, greens, viento y agua son nuestra lectura de esas descripciones.</p>
        </section>
      </div>
      <section class="card glass sc2-card">${scorecardPro(K)}</section>
      <section class="card glass sc2-card mc-card">${myCard(ev, K)}</section>`;
    $app.innerHTML = shell("cal", html);
    bindShell();
    bindMyCard($app.querySelector(".mc-card"), ev, K);
    const re = () => { const y = scrollY; detail(pool, ev, focus, $app, shell, bindShell); scrollTo(0, y); };
    $app.querySelectorAll("[data-tee]").forEach(b => b.addEventListener("click", () => { H.tee[ev.id] = b.dataset.tee; re(); }));
    const how = $app.querySelector("details.how"); if (how) how.addEventListener("toggle", () => (H.how = how.open));
  }

  /* ---------- portada: calendario + mapa de encaje ---------- */
  function overview(pool, $app, shell, bindShell) {
    const evs = D.events.slice().sort((a, b) => a.a.localeCompare(b.a));
    const next = evs.find(e => daysTo(e.b) >= 0);
    const data = evs.map(ev => { const K = course(ev); const blocked = ev.pool === "nac" && pool === "ncaa"; return { ev, K, blocked, rows: blocked ? [] : fit(eligible(pool, ev), K) }; });
    const longest = data.slice().sort((a, b) => b.K.tee.tot * 72 / b.K.par - a.K.tee.tot * 72 / a.K.par)[0];
    /* jugadoras del mapa: las que tienen datos en este grupo */
    const people = {};
    data.forEach(x => x.rows.forEach(r => { const k = r.mode + r.p.id; (people[k] = people[k] || { r, by: {} }).by[x.ev.id] = r; }));
    const plist = Object.values(people).map(o => ({ ...o, best: Object.entries(o.by).sort((a, b) => b[1].adv - a[1].adv)[0] })).sort((a, b) => a.r.p.n.localeCompare(b.r.p.n, "es"));

    const cards = data.map(({ ev, K, blocked, rows }) => {
      const d = daysTo(ev.a); const [, m, da] = ev.a.split("-").map(Number); const db = +ev.b.split("-")[2];
      return `<a class="evc card glass${ev === next ? " next" : ""}" href="#/${pool}/cal/${ev.id}">
        <div class="evd"><b>${da}${db !== da ? `–${db}` : ""}</b><span>${MES[m - 1]}</span></div>
        <div class="evb">
          <div class="evt">${ev === next ? `<span class="nx">Próximo · ${d > 0 ? `en ${d} días` : "esta semana"}</span>` : ""}<b>${esc(ev.short)}</b></div>
          <div class="evs">${esc(K.c.l)} · ${esc(K.c.place.split(" · ")[0])}</div>
          <div class="evm">${REC[ev.course] ? `<span class="rtag">Recorrido 3D</span>` : ""}<span>Par ${K.par}</span><span>${nf(K.tee.tot)} m</span><span>${esc(K.c.kind)}</span></div>
          <div class="evf">${blocked ? `<span class="muted">Sub-18 / sub-16: míralo con Nacional</span>` : rows.length ? `<span class="muted">Le va mejor a</span> ${rows.slice(0, 3).map(r => `<span class="pp">${avatar(r.p, r.mode, "xs")}${esc(short(r.p.n))}</span>`).join("")}` : `<span class="muted">Sin jugadoras con datos</span>`}</div>
          ${(() => { const b = rows.slice().sort((x, y) => y.adv - x.adv)[0]; return b && b.adv >= 0.15 ? `<div class="evf"><span class="muted">El campo premia el juego de</span> <span class="pp alt">${avatar(b.p, b.mode, "xs")}${esc(short(b.p.n))} <b>−${b.adv.toFixed(1).replace(".", ",")} golpes</b></span></div>` : ""; })()}
        </div><span class="go" aria-hidden="true">›</span></a>`;
    });
    /* agrupar por mes para que se lea como un calendario */
    let lastM = -1; const timeline = data.map((x, i) => { const m = +x.ev.a.split("-")[1]; const h = m !== lastM ? `<div class="mo">${MESL[m - 1]}</div>` : ""; lastM = m; return h + cards[i]; }).join("");

    const advTxt = v => (Math.abs(v) < 0.15 ? "=" : `${v > 0 ? "−" : "+"}${Math.abs(v).toFixed(1).replace(".", ",")}`);
    const advCol = v => (Math.abs(v) < 0.15 ? "transparent" : v > 0 ? `color-mix(in srgb, var(--good) ${Math.min(70, Math.round(v * 90))}%, transparent)` : `color-mix(in srgb, var(--bad) ${Math.min(70, Math.round(-v * 90))}%, transparent)`);
    const cols = data.filter(x => x.rows.length);
    const heat = plist.length ? `<section class="card glass"><h3>Qué campo le va mejor a cada una <small>golpes por vuelta que gana (−) o pierde (+) por cómo es el campo</small></h3>
      <div class="tw"><table class="heat"><thead><tr><th>Jugadora</th>${cols.map(x => `<th class="n"><a href="#/${pool}/cal/${x.ev.id}">${esc(x.ev.short)}</a><small>${MES[+x.ev.a.split("-")[1] - 1]}</small></th>`).join("")}<th>Su mejor campo</th></tr></thead><tbody>
      ${plist.map(o => `<tr><td class="hp"><span class="row" style="gap:8px">${avatar(o.r.p, o.r.mode, "xs")}<a class="hl" href="#/${o.r.mode}/p/${o.r.p.id}">${esc(short(o.r.p.n))}</a></span></td>${cols.map(x => { const r = o.by[x.ev.id]; return r ? `<td class="n hc" style="background:${advCol(r.adv)}"><a href="#/${pool}/cal/${x.ev.id}/${r.p.id}" title="${esc(r.p.n)} en ${esc(x.ev.short)}">${advTxt(r.adv)}</a></td>` : `<td class="n hx" title="No puede jugarlo (edad o grupo) o no hay datos">·</td>`; }).join("")}<td class="hb2">${o.best && o.best[1].adv >= 0.15 ? esc(data.find(x => x.ev.id === o.best[0]).ev.short) : `<span class="muted">ninguno destaca</span>`}</td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="font-size:11.5px">Verde: el campo premia lo que ella hace bien. Rojo: castiga sus puntos flojos. «=» es que le da igual. Toca un número para ver la ficha del torneo con ella marcada. ${cols.length < data.length ? `Los torneos sub-18 y sub-16 solo salen con Nacional.` : ""} Un punto (·) es que no puede jugarlo o no hay datos.</p></section>` : "";

    const html = `<section class="card glass">
        <div class="eyebrow">Temporada 2027</div><h2>Calendario 2027</h2>
        <div class="muted">Los torneos importantes del año, cómo es cada campo y a qué jugadora le encaja mejor según sus Excel.</div>
        <div class="kpis" style="margin-top:18px">
          <div class="kpi"><div class="l">Próximo</div><div class="v sm">${next ? esc(next.short) : "—"}</div><div class="s">${next ? `${range(next.a, next.b)} · ${daysTo(next.a) > 0 ? `en ${daysTo(next.a)} días` : "esta semana"}` : ""}</div></div>
          <div class="kpi"><div class="l">Torneos</div><div class="v">${evs.length}</div><div class="s">${evs.filter(e => /equipos/i.test(e.cat)).length} por equipos · ${evs.filter(e => /^Match/.test(e.cat)).length} matches · ${evs.filter(e => e.cat === "Individual").length} individuales</div></div>
          <div class="kpi"><div class="l">Campo más largo</div><div class="v sm">${esc(longest.K.c.l.split(" · ")[0])}</div><div class="s">${nf(longest.K.tee.tot)} m · par ${longest.K.par}</div></div>
          <div class="kpi"><div class="l">Jugadoras analizadas</div><div class="v">${plist.length}</div><div class="s">con 3 vueltas o más en sus Excel${pool === "all" ? "" : ` (${pool === "ncaa" ? "NCAA" : "Nacional"})`}</div></div>
        </div></section>
      <div class="calov"><div class="tl">${timeline}</div></div>
      ${heat}`;
    $app.innerHTML = shell("cal", html);
    bindShell();
  }

  function render(pool, id, focus, $app, shell, bindShell) {
    const ev = id && D.events.find(e => e.id === id);
    return ev ? detail(pool, ev, focus, $app, shell, bindShell) : overview(pool, $app, shell, bindShell);
  }
  return { render };
};
