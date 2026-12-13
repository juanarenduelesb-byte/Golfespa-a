/* Área privada · Calendario 2027.
   Torneos de 2027, ficha de cada campo (tarjeta, distancias, cómo es) y a qué jugadora le encaja mejor,
   con los números de sus Excel. Datos de campos y torneos: cal27.js (pipeline/campos.py). */
window.CalPage = function (C) {
  "use strict";
  const { J, esc, avatar, st, playerStats, api } = C;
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
  const REC = { buenavista: "buenavista", hilversum: "hilversum", rungsted: "rungsted", lausanne: "lausanne", morfontaine: "morfontaine", rabat: "rabat", santaelena: "santaelena" };
  const tabs = (pool, ev, on) => REC[ev.course] ? `<div class="seg" aria-label="Vista del torneo" style="margin:0 0 14px"><button data-go="#/${pool}/cal/${ev.id}" aria-pressed="${on === "ficha"}">Ficha del torneo</button><button data-go="#/${pool}/cal/${ev.id}/rec" aria-pressed="${on === "rec"}">Recorrido</button><button data-go="#/${pool}/cal/${ev.id}/coach" aria-pressed="${on === "coach"}">Entrenador</button></div>` : "";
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

  /* ---------- Entrenador: condiciones del día + vuelta de práctica → plan de juego ---------- */
  const CTX0 = { wind: 0, dir: 270, gust: false, rain: "seco", temp: 20, firm: "normal", stimp: 10.5, pins: "normal", att: "neutra", w: .4 };
  const DIRS = [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SO", 225], ["O", 270], ["NO", 315]];
  const CLUBS = ["", "Driver", "Madera 3", "Madera 5", "Híbrido", "Hierro 4", "Hierro 5", "Hierro 6", "Hierro 7", "Hierro 8", "Hierro 9", "Wedge", "Sand wedge"];
  const CLUBS_S = { "": "—", Driver: "D", "Madera 3": "M3", "Madera 5": "M5", "Híbrido": "Hí", "Hierro 4": "H4", "Hierro 5": "H5", "Hierro 6": "H6", "Hierro 7": "H7", "Hierro 8": "H8", "Hierro 9": "H9", Wedge: "W", "Sand wedge": "SW" };
  function coachView(pool, ev, $app, shell, bindShell) {
    const K = course(ev), c = K.c, id = REC[ev.course];
    const players = eligible(pool, ev).sort((a, b) => a.p.n.localeCompare(b.p.n, "es"));
    const S = { ctx: Object.assign({}, CTX0), prac: {}, pid: "", round: 0, view: null, saving: {}, loaded: false };
    try { S.pid = sessionStorage.getItem("esp-coach-" + ev.id) || ""; } catch (e) {}
    if (!players.some(x => x.p.id === S.pid)) S.pid = "";
    const seg = (name, opts, cur) => `<div class="seg co-seg" data-f="${name}">${opts.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(cur) === String(v)}">${l}</button>`).join("")}</div>`;
    $app.innerHTML = shell("cal", `<div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><a class="btn sm" href="#/${pool}/cal" style="margin-bottom:14px">← Calendario 2027</a>${tabs(pool, ev, "coach")}</div>
      <section class="rec-wrap"><div class="rec-head"><div><div class="eyebrow">${esc(range(ev.a, ev.b))} 2027 · ${esc(ev.short)} · Entrenador</div><h2>${esc(c.l)}</h2><div class="muted">Elige la jugadora, pon las condiciones del día y su vuelta de práctica: el plan de juego se recalcula al momento.</div></div></div>
      <div class="co-grid">
        <div class="co-main"><div class="rec-root"><div class="rec-loading">Cargando el recorrido…</div></div>
          <section class="card co-prac"></section>
          <section class="card co-prac co-extra"></section>
          <section class="card co-prac co-strat"></section></div>
        <aside class="co-side">
          <div class="card co-card"><label class="co-lab" for="co-pl">Jugadora</label>
            <select id="co-pl" class="co-sel"><option value="">Elige una jugadora…</option>${players.map(x => `<option value="${esc(x.p.id)}"${x.p.id === S.pid ? " selected" : ""}>${esc(x.p.n)}</option>`).join("")}</select>
            ${players.length ? "" : `<p class="muted" style="margin:8px 0 0">No hay jugadoras con Excel en este grupo para este torneo.</p>`}</div>
          <div class="card co-card co-wx"><h3>Tiempo en el campo</h3><p class="muted" style="margin:6px 0 0">Cargando la meteorología…</p></div>
          <div class="card co-card co-cond"></div>
          <div class="card co-card co-plan" aria-live="polite"></div>
        </aside>
      </div>
      <section class="co-print" aria-hidden="true"></section></section>`);
    bindShell();
    const $ = q => $app.querySelector(q);
    const fmt = v => v.toFixed(1).replace(".", ","), sg = v => (v >= 0 ? "+" : "−") + fmt(Math.abs(v)), pc = v => (v == null ? "—" : Math.round(v * 100) + "%");
    /* --- guardado en el servidor (compartido entre entrenadores, solo con sesión) --- */
    let tmr = {};
    const save = (k, data) => {
      clearTimeout(tmr[k]); S.saving[k] = "Guardando…"; status();
      tmr[k] = setTimeout(async () => { try { await api(`/api/coach/${encodeURIComponent(k)}`, { method: "PUT", body: JSON.stringify(data) }); S.saving[k] = "Guardado"; } catch (e) { S.saving[k] = "No se ha podido guardar"; } status(); }, 700);
    };
    const status = () => { const el = $(".co-status"); if (el) { const v = Object.values(S.saving); if (S.saving.load) { el.textContent = S.saving.load; el.className = "co-status bad"; return; } el.textContent = v.includes("No se ha podido guardar") ? "No se ha podido guardar" : v.includes("Guardando…") ? "Guardando…" : v.length ? "Guardado" : ""; el.className = "co-status" + (v.includes("No se ha podido guardar") ? " bad" : ""); } };
    const rounds = pid => (S.prac[pid] && S.prac[pid].rounds) || [];
    S.plans = {};
    const pracMap = () => { const o = {}; Object.keys(S.prac).forEach(k => { o[k] = rounds(k); }); return o; };
    /* --- condiciones --- */
    function renderCond() {
      const x = S.ctx, el = $(".co-cond");
      el.innerHTML = `<div class="co-h"><h3>Condiciones del día</h3><button class="btn sm" data-reset>Quitar</button></div>
        <div class="co-f"><div class="co-fl"><span>Viento</span><b>${x.wind ? x.wind + " km/h" : "sin viento"}</b></div><input type="range" min="0" max="50" step="1" value="${x.wind}" data-r="wind" aria-label="Velocidad del viento en km/h"></div>
        <div class="co-f co-windrow ${x.wind ? "" : "off"}"><div class="co-rose" role="group" aria-label="De dónde viene el viento">${DIRS.map(([l, d]) => `<button data-dir="${d}" aria-pressed="${x.dir === d}" style="--a:${d}deg">${l}</button>`).join("")}<span class="co-arrow" style="--a:${x.dir}deg" aria-hidden="true"></span></div>
          <div class="co-windtxt"><span>Viene del</span><b>${["norte", "noreste", "este", "sureste", "sur", "suroeste", "oeste", "noroeste"][DIRS.findIndex(d => d[1] === x.dir)]}</b><label class="co-chk"><input type="checkbox" data-gust ${x.gust ? "checked" : ""}> Rachas</label></div></div>
        <div class="co-f"><div class="co-fl"><span>Lluvia</span></div>${seg("rain", [["seco", "Seco"], ["llovizna", "Llovizna"], ["lluvia", "Lluvia"]], x.rain)}</div>
        <div class="co-f"><div class="co-fl"><span>Temperatura</span><b>${x.temp} °C</b></div><input type="range" min="0" max="40" step="1" value="${x.temp}" data-r="temp" aria-label="Temperatura"></div>
        <div class="co-f"><div class="co-fl"><span>Calles</span></div>${seg("firm", [["duras", "Duras"], ["normal", "Normales"], ["blandas", "Blandas"]], x.firm)}</div>
        <div class="co-f"><div class="co-fl"><span>Velocidad de greens</span><b>${fmt(x.stimp)} stimp</b></div><input type="range" min="8" max="13" step=".5" value="${x.stimp}" data-r="stimp" aria-label="Velocidad de greens"></div>
        <div class="co-f"><div class="co-fl"><span>Banderas</span></div>${seg("pins", [["facil", "Fáciles"], ["normal", "Normales"], ["dificil", "Difíciles"]], x.pins)}
          <button class="co-pinbtn" data-pins><span>Posición de la bandera en cada hoyo</span><b>${(x.pin || []).filter(Boolean).length} de 18 ›</b></button></div>
        <div class="co-f"><div class="co-fl"><span>Forma de jugar</span></div>${seg("att", [["conservadora", "Segura"], ["neutra", "Normal"], ["agresiva", "Atacar"]], x.att)}</div>
        <div class="co-f"><div class="co-fl"><span>Peso de la vuelta de práctica</span><b>${Math.round(x.w * 100)}%</b></div><input type="range" min="0" max="1" step=".05" value="${x.w}" data-r="w" aria-label="Peso de la vuelta de práctica frente a la temporada"></div>
        <p class="co-foot">Las condiciones son del torneo y las ven todos los entrenadores. <span class="co-status"></span></p>`;
      const changed = (persist = true) => { if (S.view) S.view.setCtx(Object.assign({}, S.ctx)); if (persist) save(ev.id + "|cond", S.ctx); };
      el.querySelectorAll("[data-r]").forEach(r => {
        r.addEventListener("input", () => { S.ctx[r.dataset.r] = +r.value; const b = r.previousElementSibling.querySelector("b"); const k = r.dataset.r; if (b) b.textContent = k === "wind" ? (S.ctx.wind ? S.ctx.wind + " km/h" : "sin viento") : k === "temp" ? S.ctx.temp + " °C" : k === "stimp" ? fmt(S.ctx.stimp) + " stimp" : Math.round(S.ctx.w * 100) + "%"; if (k === "wind") el.querySelector(".co-windrow").classList.toggle("off", !S.ctx.wind); });
        r.addEventListener("change", () => changed());
      });
      el.querySelectorAll("[data-dir]").forEach(b => b.addEventListener("click", () => { S.ctx.dir = +b.dataset.dir; renderCond(); changed(); }));
      el.querySelector("[data-gust]").addEventListener("change", e => { S.ctx.gust = e.target.checked; changed(); });
      el.querySelectorAll(".co-seg").forEach(g => g.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { S.ctx[g.dataset.f] = b.dataset.v; renderCond(); changed(); })));
      el.querySelector("[data-pins]").addEventListener("click", openPins);
      el.querySelector("[data-reset]").addEventListener("click", () => { S.ctx = Object.assign({}, CTX0, { att: S.ctx.att, w: S.ctx.w, pin: S.ctx.pin }); renderCond(); changed(); });
      status();
    }
    /* --- plan de juego (lo que sale del modelo) --- */
    function renderPlan() {
      const el = $(".co-plan"), sm = S.view && S.view.summary();
      if (!sm) { el.innerHTML = `<h3>Plan de juego</h3><p class="muted" style="margin:6px 0 0">Elige una jugadora para ver la mejor forma de jugar el campo con estas condiciones.</p>`; return; }
      const P = sm.P, M = sm.M, sea = M.season, nn = x => (Number.isInteger(x) ? x : x.toFixed(1).replace(".", ","));
      const ins = [];
      if (P && P.n) {
        if (P.drive) ins.push(`<b>Drive:</b> ${P.drive} m ${P.drN >= 3 ? `(lo normal en sus ${P.drN} salidas medidas)` : "(drive medio apuntado)"}. El plan usa esta distancia.`);
        if (P.msN) ins.push(`<b>Greens fallados:</b> ${[["c", "corta"], ["l", "larga"], ["i", "a la izquierda"], ["d", "a la derecha"]].filter(([k]) => P.ms[k]).map(([k, l]) => `${P.ms[k]} ${l}`).join(", ")}.${M.ca !== 1 ? ` Se queda ${M.ca > 1 ? "corta" : "larga"} más veces: el plan le ${M.ca > 1 ? "sube" : "baja"} un poco el palo.` : ""}`);
        if (P.fpN) { const e = P.prox, d = P.skill; ins.push(`<b>Primer putt:</b> deja la bola a ${fmt(e)} m de media en los greens cogidos. Con putts así lo normal son ${(P.pg - d).toFixed(2).replace(".", ",")} putts y ella hace ${P.pg.toFixed(2).replace(".", ",")}: ${Math.abs(d) < .05 ? "lo normal" : d > 0 ? `<span class="b">pierde ${d.toFixed(2).replace(".", ",")} por green con el putter</span>` : `<span class="g">gana ${Math.abs(d).toFixed(2).replace(".", ",")} por green con el putter</span>`}.`); }
        if (P.scrN) ins.push(`<b>Up and down:</b> ${nn(P.scrOk)} de ${nn(P.scrN)}${P.sandN ? ` · desde búnker ${P.sandOk} de ${P.sandN}` : ""}.`);
        if (P.three) ins.push(`<b>Tres putts:</b> ${P.three}.`);
        if (P.pen) ins.push(`<b>Penalidades:</b> ${P.pen} golpes.`);
        if (P.windy) ins.push(`<i>${P.windy === 1 ? "Una vuelta fue" : P.windy + " vueltas fueron"} con viento fuerte: cuenta${P.windy === 1 ? "" : "n"} la mitad.</i>`);
      }
      const ch = sm.holes.filter(h => h.changes.length);
      const watch = sm.holes.slice().sort((a, b) => (b.exp - b.par) - (a.exp - a.par)).slice(0, 3);
      const bad = sm.holes.filter(h => { const r = P && P.last && P.last.holes[h.k]; return r && +r.s >= h.par + 2; });
      const calmDiff = sm.exp - sm.calm;
      const side = P && P.fwN >= 4 && Math.abs(P.L - P.R) >= 2 ? `falla más a la ${P.L > P.R ? "izquierda" : "derecha"} (${Math.max(P.L, P.R)} de ${P.L + P.R} calles falladas)` : "";
      el.innerHTML = `<h3>Plan de juego</h3>
        <div class="co-big"><b>${fmt(sm.exp)}</b><span>golpes previstos · <em class="${sm.exp - sm.par > .5 ? "b" : sm.exp - sm.par < -.5 ? "g" : ""}">${sg(sm.exp - sm.par)}</em></span></div>
        <p class="co-sub">${Math.abs(calmDiff) >= .1 ? `Sin estas condiciones serían ${fmt(sm.calm)}: el día ${calmDiff > 0 ? "le cuesta" : "le ahorra"} <b>${fmt(Math.abs(calmDiff))} golpes</b>.` : "Las condiciones apenas cambian el resultado."}</p>
        <div class="co-blk"><h4>Qué cambia por las condiciones</h4>${ch.length ? `<ul class="co-list${ch.length > 5 && !S.allCh ? " cut" : ""}">${ch.map(h => `<li><button data-h="${h.k}"><b>${h.k + 1}</b><span>${esc(h.changes.join(" · "))}${h.plays !== h.m ? ` <i>(juega como ${h.plays} m)</i>` : ""}</span></button></li>`).join("")}</ul>${ch.length > 5 ? `<button class="co-more" data-more>${S.allCh ? "Ver menos" : `Ver los ${ch.length} hoyos`}</button>` : ""}` : `<p class="muted">Ningún hoyo cambia de palo ni de plan.</p>`}</div>
        <div class="co-blk"><h4>Hoyos a vigilar</h4><ul class="co-list">${watch.map(h => `<li><button data-h="${h.k}"><b>${h.k + 1}</b><span>Par ${h.par} · ${h.m} m · previsto ${fmt(h.exp)} (${sg(h.exp - h.par)})</span></button></li>`).join("")}${bad.filter(h => !watch.includes(h)).map(h => `<li><button data-h="${h.k}"><b>${h.k + 1}</b><span>En la práctica hizo ${P.last.holes[h.k].s} (par ${h.par})</span></button></li>`).join("")}</ul></div>
        <div class="co-blk"><h4>Práctica frente a temporada</h4>${P && P.n ? `<table class="co-tab"><thead><tr><th></th><th>Práctica</th><th>Temporada</th><th>Usado</th></tr></thead><tbody>
            <tr><td>Calles</td><td>${P.fwN ? `${nn(P.fw)}/${nn(P.fwN)}` : "—"}</td><td>${pc(sea.fir)}</td><td>${pc(M.fir)}</td></tr>
            <tr><td>Greens</td><td>${P.gN ? `${nn(P.g)}/${nn(P.gN)}` : "—"}</td><td>${pc(sea.gir)}</td><td>${pc(M.gir)}</td></tr>
            <tr><td>Putts/green</td><td>${P.pg ? P.pg.toFixed(2).replace(".", ",") : "—"}</td><td>${sea.pg.toFixed(2).replace(".", ",")}</td><td>${M.pg.toFixed(2).replace(".", ",")}</td></tr>
            <tr><td>Scrambling</td><td>${P.scrN ? `${nn(P.scrOk)}/${nn(P.scrN)}` : "—"}</td><td>${pc(sea.scr)}</td><td>${pc(M.scr)}</td></tr>
            <tr><td>Resultado</td><td>${P.n ? `${P.score} en ${P.n} hoyos (${P.score - P.par >= 0 ? "+" : ""}${P.score - P.par})` : "—"}</td><td></td><td></td></tr></tbody></table>${side ? `<p class="co-note">Tendencia: ${side}. El plan ya apunta hacia el otro lado.</p>` : ""}${ins.length ? `<ul class="co-ins">${ins.map(x => `<li>${x}</li>`).join("")}</ul>` : ""}` : `<p class="muted">Sin vuelta de práctica: el plan usa solo sus Excel de la temporada. Apúntala abajo.</p>`}</div>
        <button class="btn sm" data-print>Imprimir el plan</button>`;
      el.querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => { S.view.goHole(+b.dataset.h); $(".rec-root").scrollIntoView({ behavior: "smooth", block: "start" }); }));
      el.querySelector("[data-print]").addEventListener("click", printPlan);
      const mo = el.querySelector("[data-more]"); if (mo) mo.addEventListener("click", () => { S.allCh = !S.allCh; renderPlan(); });
    }
    function printPlan() {
      const sm = S.view && S.view.summary(); if (!sm) return;
      const x = S.ctx, cond = [x.wind ? `viento ${x.wind} km/h del ${["norte", "noreste", "este", "sureste", "sur", "suroeste", "oeste", "noroeste"][DIRS.findIndex(d => d[1] === x.dir)]}${x.gust ? " con rachas" : ""}` : "sin viento", { seco: "seco", llovizna: "llovizna", lluvia: "lluvia" }[x.rain], `${x.temp} °C`, `calles ${{ duras: "duras", normal: "normales", blandas: "blandas" }[x.firm]}`, `greens ${fmt(x.stimp)}`, `banderas ${{ facil: "fáciles", normal: "normales", dificil: "difíciles" }[x.pins]}`].join(" · ");
      $(".co-print").innerHTML = `<h1>${esc(sm.player.n)} · ${esc(c.l)}</h1><p>${esc(ev.l)} · ${esc(range(ev.a, ev.b))} 2027 · ${esc(cond)}</p><p><b>Previsto: ${fmt(sm.exp)} (${sg(sm.exp - sm.par)})</b></p>
        <table><thead><tr><th>Hoyo</th><th>Par</th><th>Metros</th><th>Juega como</th><th>Plan</th><th>Previsto</th></tr></thead><tbody>${sm.holes.map(h => `<tr><td>${h.k + 1}</td><td>${h.par}</td><td>${h.m}</td><td>${h.plays}</td><td>${h.notes.map(esc).join("<br>")}${h.prac ? `<br><i>${esc(h.prac)}</i>` : ""}</td><td>${fmt(h.exp)}</td></tr>`).join("")}</tbody></table>`;
      document.documentElement.classList.add("co-printing");
      setTimeout(() => { print(); document.documentElement.classList.remove("co-printing"); }, 50);
    }
    /* --- vuelta de práctica: resultados (diseño de «Tu tarjeta») y datos golpe a golpe del entrenador --- */
    const MISS = ["", "c", "l", "i", "d"], MISSL = { "": "—", c: "Corto", l: "Largo", i: "Izq.", d: "Dcha." };
    function renderPrac() {
      const el = $(".co-prac:not(.co-extra)"), ex = $(".co-extra");
      if (!S.pid) { el.innerHTML = `<h3>Vuelta de práctica</h3><p class="muted" style="margin:6px 0 0">Elige una jugadora en el panel para apuntar su vuelta de práctica.</p>`; ex.hidden = true; return; }
      const pl = players.find(x => x.p.id === S.pid), R = rounds(S.pid);
      if (S.round >= R.length) S.round = Math.max(0, R.length - 1);
      const r = R[S.round];
      const head = `<div class="sc2-head"><div><h3>Vuelta de práctica · ${esc(pl.p.n)}</h3><div class="muted">${R.length ? "Resultados hoyo a hoyo. Toca «Calle» y «Green» para cambiar el valor." : "Añade una vuelta para empezar."}</div></div>
        <div class="seg co-rounds" aria-label="Vueltas de práctica">${R.map((x, k) => `<button data-rd="${k}" aria-pressed="${k === S.round}">Vuelta ${k + 1}${x.date ? ` · ${esc(x.date.slice(8, 10))}/${esc(x.date.slice(5, 7))}` : ""}</button>`).join("")}${R.length < 6 ? `<button data-add>+ Vuelta</button>` : ""}</div></div>`;
      if (!r) { el.innerHTML = head + `<p class="muted" style="margin:0">Todavía no hay vueltas de práctica de ${esc(pl.p.n)} en este torneo. Si juega dos o más, añade una por cada vuelta.</p>`; ex.hidden = true; bindRounds(); return; }
      ex.hidden = false;
      const H = i => (r.holes[i] = r.holes[i] || {});
      const v = (i, f) => (r.holes[i] || {})[f];
      const num = (f, i, max, cls, lab) => `<input class="${cls}" type="number" inputmode="numeric" min="0" max="${max}" data-n="${f}" data-i="${i}" value="${v(i, f) || ""}" aria-label="${lab} hoyo ${i + 1}">`;
      const scc = i => { const d = +v(i, "s") - c.pars[i]; return !+v(i, "s") ? "" : d <= -2 ? "eg" : d === -1 ? "bd" : d === 0 ? "" : d === 1 ? "bg" : "db"; };
      const p3 = i => c.pars[i] === 3, na = `<span class="co-na">·</span>`;
      const grid = (rows, lab) => [[0, 9, "Ida"], [9, 18, "Vuelta"]].map(([a, b, L]) => {
        const idx = Array.from({ length: b - a }, (_, k) => a + k);
        return `<div class="sc2-g mc-g"><div class="sc2-l">Hoyo</div>${idx.map(i => `<div class="sc2-c sc2-h">${i + 1}</div>`).join("")}<div class="sc2-c sc2-tot sc2-h">${L}</div>
          <div class="sc2-l">Par</div>${idx.map(i => `<div class="sc2-c"><span class="sc2-par p${c.pars[i]}">${c.pars[i]}</span></div>`).join("")}<div class="sc2-c sc2-tot"><b>${idx.reduce((x, i) => x + c.pars[i], 0)}</b></div>
          ${rows.map(([name, cell, tot, cls]) => `<div class="sc2-l${cls ? " mc-strong" : ""}">${name}</div>${idx.map(i => `<div class="sc2-c ${cls || "mc-row2"}">${cell(i)}</div>`).join("")}<div class="sc2-c sc2-tot${cls ? " mc-big" : ""}" data-tot="${tot || ""}">${tot ? (idx.reduce((x, i) => x + (+v(i, tot) || 0), 0) || "–") : ""}</div>`).join("")}</div>`;
      }).join("");
      const cyc = (f, i, txt, cls, lab) => `<button class="co-t ${cls}" data-cy="${f}" data-i="${i}" aria-label="${lab} hoyo ${i + 1}">${txt}</button>`;
      const fw = i => { if (p3(i)) return na; const x = v(i, "f") || ""; return cyc("f", i, { "": "—", c: "✓", l: "←", r: "→" }[x], "f-" + (x || "x"), "Calle"); };
      const gr = i => { const x = v(i, "g"); return cyc("g", i, x === 1 ? "✓" : x === 0 ? "✗" : "—", "g-" + (x === 1 ? "y" : x === 0 ? "n" : "x"), "Green en regulación"); };
      const ms = i => { if (v(i, "g") === 1) return `<span class="co-na">✓</span>`; const x = v(i, "m") || ""; return cyc("m", i, MISSL[x], "m-" + (x || "x") + " co-wide", "Dónde falló el green"); };
      const ud = i => { if (v(i, "g") !== 0) return na; const x = v(i, "u"); return cyc("u", i, x === 1 ? "✓" : x === 0 ? "✗" : "—", "g-" + (x === 1 ? "y" : x === 0 ? "n" : "x"), "Up and down"); };
      const bk = i => { const x = v(i, "b"); return cyc("b", i, x ? "Sí" : "—", x ? "b-y" : "", "Jugó desde búnker de green"); };
      const cl = (f, i) => `<select class="co-club" data-cl="${f}" data-i="${i}" aria-label="${f === "c" ? "Palo de salida" : "Palo del approach"} hoyo ${i + 1}">${CLUBS.map(x => `<option value="${x}"${x === (v(i, f) || "") ? " selected" : ""}>${CLUBS_S[x]}</option>`).join("")}</select>`;
      el.innerHTML = head + `<div class="sc2-wrap">${grid([
          ["Golpes", i => num("s", i, 15, "mc-in " + scc(i), "Golpes"), "s", "mc-row"],
          ["Putts", i => num("p", i, 9, "mc-pt", "Putts"), "p"],
          ["Calle", fw], ["Green", gr],
          ["Penal.", i => num("pen", i, 4, "mc-pt", "Penalidad"), "pen"]])}</div>
        <div class="sc2-foot"><span class="sc2-key"><i class="co-k">←</i>calle fallada a la izquierda</span><span class="sc2-key"><i class="co-k">→</i>a la derecha</span><span class="muted">Se guarda en el servidor y lo ven todos los entrenadores. <span class="co-status"></span></span><button class="btn sm" data-del>Borrar esta vuelta</button></div>`;
      const tees = c.tees.map(t => t.n);
      ex.innerHTML = `<div class="sc2-head"><div><h3>Datos del entrenador · vuelta ${S.round + 1}</h3><div class="muted">Opcional, pero cuantos más pongas, más fino sale el plan. Se puede rellenar solo lo que se haya apuntado.</div></div></div>
        <div class="co-meta">
          <label>Fecha <input type="date" data-m="date" value="${esc(r.date || "")}"></label>
          <label>Barras <select data-m="tee" class="co-msel"><option value="">—</option>${tees.map(t => `<option value="${esc(t)}"${t === r.tee ? " selected" : ""}>${esc(teeName(t))}</option>`).join("")}</select></label>
          <label>Viento ese día <span class="seg co-seg co-mseg" data-mw>${[["", "—"], ["sin", "Sin"], ["flojo", "Flojo"], ["fuerte", "Fuerte"]].map(([k, l]) => `<button data-v="${k}" aria-pressed="${(r.wind || "") === k}">${l}</button>`).join("")}</span></label>
          <label>Drive medio <input type="number" inputmode="numeric" min="150" max="300" data-m="drive" value="${r.drive || ""}" placeholder="m"></label>
          <label class="co-notes">Notas <input type="text" maxlength="300" data-m="notes" value="${esc(r.notes || "")}" placeholder="Ej.: greens más lentos de lo esperado"></label>
        </div>
        <div class="sc2-wrap">${grid([
          ["Drive (m)", i => (p3(i) ? na : num("dr", i, 320, "mc-pt co-num", "Distancia del drive"))],
          ["Salida", i => (p3(i) ? na : cl("c", i))],
          ["Approach (m)", i => num("ad", i, 300, "mc-pt co-num", "Distancia del golpe a green")],
          ["Palo approach", i => cl("ac", i)],
          ["Fallo green", ms],
          ["1.er putt (m)", i => num("fp", i, 60, "mc-pt co-num", "Distancia del primer putt")],
          ["Up & down", ud],
          ["Búnker green", bk]])}</div>
        <ul class="co-help"><li><b>Drive</b> y <b>Approach</b>: metros del golpe de salida y distancia desde la que pegó al green. Si pones drives, mandan sobre el «drive medio».</li><li><b>Fallo green</b>: si no cogió green, dónde se quedó (corto, largo, izquierda, derecha). Sirve para saber si debe coger un palo más.</li><li><b>1.er putt</b>: a cuántos metros dejó la bola en el green. Separa lo que es approach de lo que es putt.</li><li>Una vuelta con <b>viento fuerte</b> cuenta la mitad en el cálculo.</li></ul>`;
      const put = () => { save(`${ev.id}|r|${S.pid}`, S.prac[S.pid]); if (S.view) S.view.setPractice(pracMap()); };
      [el, ex].forEach(box => {
        box.querySelectorAll("[data-n]").forEach(inp => inp.addEventListener("change", () => { const val = inp.value === "" ? "" : Math.max(0, Math.min(+inp.max, Math.round(+inp.value))); inp.value = val; H(+inp.dataset.i)[inp.dataset.n] = val; if (inp.dataset.n === "s") inp.className = "mc-in " + scc(+inp.dataset.i); put(); totals(); }));
        box.querySelectorAll("[data-cy]").forEach(b => b.addEventListener("click", () => {
          const h = H(+b.dataset.i), f = b.dataset.cy;
          if (f === "f") { const sq = ["", "c", "l", "r"]; h.f = sq[(sq.indexOf(h.f || "") + 1) % 4]; }
          else if (f === "m") h.m = MISS[(MISS.indexOf(h.m || "") + 1) % MISS.length];
          else if (f === "b") h.b = h.b ? 0 : 1;
          else h[f] = h[f] === 1 ? 0 : h[f] === 0 ? null : 1;
          if (f === "g" && h.g === 1) { h.m = ""; h.u = null; }
          put(); renderPrac();
        }));
        box.querySelectorAll("[data-cl]").forEach(sl => sl.addEventListener("change", () => { H(+sl.dataset.i)[sl.dataset.cl] = sl.value; put(); }));
        box.querySelectorAll("[data-m]").forEach(inp => inp.addEventListener("change", () => { r[inp.dataset.m] = inp.dataset.m === "drive" ? (inp.value ? Math.max(150, Math.min(300, +inp.value)) : "") : inp.value; put(); }));
      });
      ex.querySelectorAll("[data-mw] button").forEach(b => b.addEventListener("click", () => { r.wind = b.dataset.v; put(); renderPrac(); }));
      el.querySelector("[data-del]").addEventListener("click", () => { if (!confirm(`¿Borrar la vuelta ${S.round + 1} de ${pl.p.n}?`)) return; R.splice(S.round, 1); S.round = Math.max(0, S.round - 1); put(); renderPrac(); });
      bindRounds(); status();
      function totals() { // sin redibujar, para no perder el foco al apuntar
        $app.querySelectorAll("[data-tot]").forEach(t => { const f = t.dataset.tot; if (!f) return; const g = t.closest(".sc2-g"), first = [...g.parentNode.children].indexOf(g) * 9; let sum = 0; for (let i = first; i < first + 9; i++) sum += +v(i, f) || 0; t.textContent = sum || "–"; });
      }
    }
    function bindRounds() {
      const el = $(".co-prac");
      el.querySelectorAll("[data-rd]").forEach(b => b.addEventListener("click", () => { S.round = +b.dataset.rd; renderPrac(); }));
      const add = el.querySelector("[data-add]");
      if (add) add.addEventListener("click", () => { const o = S.prac[S.pid] = S.prac[S.pid] || { rounds: [] }; if (o.rounds.length >= 6) return; o.rounds.push({ date: new Date().toISOString().slice(0, 10), drive: "", notes: "", holes: [] }); S.round = o.rounds.length - 1; save(`${ev.id}|r|${S.pid}`, o); renderPrac(); });
    }
    /* --- banderas: dónde va la bandera en cada green --- */
    const PINR = [["f", "Delante"], ["m", "Medio"], ["b", "Detrás"]], PINC = [["l", "Izq."], ["c", "Centro"], ["r", "Dcha."]];
    const pinName = code => (code ? `${{ f: "delante", m: "en medio", b: "detrás" }[code[0]]}${code[1] === "c" ? "" : code[1] === "l" ? ", izquierda" : ", derecha"}` : "sin poner");
    function openPins() {
      let dlg = $app.querySelector(".co-dlg");
      if (!dlg) { dlg = document.createElement("dialog"); dlg.className = "co-dlg"; $app.appendChild(dlg); }
      const pin = (S.ctx.pin = (S.ctx.pin || []).slice(0, 18));
      const draw = () => {
        dlg.innerHTML = `<div class="co-dh"><div><h3>Banderas de cada hoyo</h3><p class="muted">Toca dónde está la bandera en cada green. El green se ve como lo ve la jugadora al llegar: lo de arriba es el fondo.</p></div><button class="btn sm pri" data-close>Hecho</button></div>
          <div class="co-pins">${c.pars.map((par, k) => `<div class="co-pin"><div class="co-ph"><b>${k + 1}</b><span>Par ${par}</span></div>
            <div class="co-pg" role="group" aria-label="Bandera del hoyo ${k + 1}">${["b", "m", "f"].map(rw => PINC.map(([cl]) => { const code = rw + cl; return `<button data-k="${k}" data-c="${code}" aria-pressed="${pin[k] === code}" aria-label="Hoyo ${k + 1}: ${pinName(code)}"></button>`; }).join("")).join("")}</div>
            ${pin[k] ? `<span class="co-pnow">${esc(pinName(pin[k]).replace(/^./, x => x.toUpperCase()))} · <button class="co-pclr" data-k="${k}" data-c="">Quitar</button></span>` : `<span class="co-pclr off">Sin poner</span>`}</div>`).join("")}</div>
          <div class="co-dfoot"><button class="btn sm" data-all="mc">Todas en el centro</button><button class="btn sm" data-all="">Quitar todas</button><span class="muted">Bandera a un lado = menos greens y más difícil salvar el par si se falla por ese lado. Delante o detrás cambia la distancia.</span></div>`;
        dlg.querySelectorAll("[data-c]").forEach(b => b.addEventListener("click", () => { pin[+b.dataset.k] = b.dataset.c; draw(); changedPins(); }));
        dlg.querySelectorAll("[data-all]").forEach(b => b.addEventListener("click", () => { for (let k = 0; k < 18; k++) pin[k] = b.dataset.all; draw(); changedPins(); }));
        dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
      };
      draw(); dlg.showModal();
    }
    let pinT = 0;
    function changedPins() { clearTimeout(pinT); pinT = setTimeout(() => { renderCond(); if (S.view) S.view.setCtx(Object.assign({}, S.ctx)); save(ev.id + "|cond", S.ctx); }, 250); }

    /* --- estrategia del entrenador: la pone él y la web la evalúa --- */
    const AIML = { "": "—", l: "Izq.", c: "Centro", r: "Dcha." }, SECL = { "": "—", g: "A green", l: "Corta" };
    const planOf = pid => (S.plans[pid] = S.plans[pid] || { holes: [], idea: "" });
    const bpText = (bp, par) => !bp ? "" : `${bp.c}${bp.a === "l" ? " a la izquierda" : bp.a === "r" ? " a la derecha" : par > 3 ? " al centro" : ""}${par > 3 ? (bp.s === "l" ? ", dejándola corta" : ", y a green") : ""}`;
    function renderStrat() {
      const el = $(".co-strat"); if (!el) return;
      if (!S.pid) { el.innerHTML = `<h3>Estrategia del entrenador</h3><p class="muted" style="margin:6px 0 0">Elige una jugadora para poner tu estrategia y ver qué tal sale.</p>`; return; }
      const pl = players.find(x => x.p.id === S.pid), P = planOf(S.pid), H = P.holes, ev2 = S.view ? S.view.evalCoach(H) : null;
      const v = (i, f) => (H[i] || {})[f] || "";
      const any = H.some(h => h && (h.c || h.a || h.s));
      const f2 = x => x.toFixed(2).replace(".", ",");
      const cyc = (f, i, txt, on, lab) => `<button class="co-t${on ? " on" : ""} co-wide" data-sy="${f}" data-i="${i}" aria-label="${lab} hoyo ${i + 1}">${txt}</button>`;
      const grid = [[0, 9, "Ida"], [9, 18, "Vuelta"]].map(([a, b, L]) => {
        const idx = Array.from({ length: b - a }, (_, k) => a + k);
        const tot = f => { if (!ev2) return ""; const xs = idx.map(i => ev2[i]); return f2(xs.reduce((t, x) => t + (f === "e" ? (x.set && x.e != null ? x.e : x.best) : x.best), 0)); };
        const res = i => { if (!ev2) return ""; const x = ev2[i]; if (!x.set) return `<span class="co-na">·</span>`; if (x.e == null) return `<span class="co-ev b">✗</span>`; const d = x.e - x.best; return `<span class="co-ev ${d > .08 ? "b" : d > .02 ? "w" : "g"}" title="Tu plan ${f2(x.e)} · el de la web ${f2(x.best)}">${f2(x.e)}</span>`; };
        return `<div class="sc2-g mc-g"><div class="sc2-l">Hoyo</div>${idx.map(i => `<div class="sc2-c sc2-h">${i + 1}</div>`).join("")}<div class="sc2-c sc2-tot sc2-h">${L}</div>
          <div class="sc2-l">Par</div>${idx.map(i => `<div class="sc2-c"><span class="sc2-par p${c.pars[i]}">${c.pars[i]}</span></div>`).join("")}<div class="sc2-c sc2-tot"><b>${idx.reduce((x, i) => x + c.pars[i], 0)}</b></div>
          <div class="sc2-l">Palo salida</div>${idx.map(i => `<div class="sc2-c mc-row2"><select class="co-club" data-sc="${i}" aria-label="Palo de salida hoyo ${i + 1}">${CLUBS.map(x => `<option value="${x}"${x === v(i, "c") ? " selected" : ""}>${CLUBS_S[x]}</option>`).join("")}</select></div>`).join("")}<div class="sc2-c sc2-tot"></div>
          <div class="sc2-l">Apuntar</div>${idx.map(i => `<div class="sc2-c mc-row2">${cyc("a", i, AIML[v(i, "a")], v(i, "a"), "Hacia dónde apuntar")}</div>`).join("")}<div class="sc2-c sc2-tot"></div>
          <div class="sc2-l">Segundo</div>${idx.map(i => `<div class="sc2-c mc-row2">${c.pars[i] === 3 ? `<span class="co-na">·</span>` : cyc("s", i, SECL[v(i, "s")], v(i, "s"), "Segundo golpe")}</div>`).join("")}<div class="sc2-c sc2-tot"></div>
          <div class="sc2-l mc-strong">Tu plan</div>${idx.map(i => `<div class="sc2-c mc-row2">${res(i)}</div>`).join("")}<div class="sc2-c sc2-tot"><b>${any ? tot("e") : ""}</b></div>
          <div class="sc2-l">La web</div>${idx.map(i => `<div class="sc2-c mc-row2"><span class="co-best">${ev2 ? f2(ev2[i].best) : ""}</span></div>`).join("")}<div class="sc2-c sc2-tot">${tot("b")}</div></div>`;
      }).join("");
      let sum = "";
      if (ev2 && any) {
        const set = ev2.filter(x => x.set), tp = ev2.reduce((t, x) => t + (x.set && x.e != null ? x.e : x.best), 0), tb = ev2.reduce((t, x) => t + x.best, 0);
        const worse = set.filter(x => x.e == null || x.e - x.best > .03).sort((a, b) => (b.e == null ? 9 : b.e - b.best) - (a.e == null ? 9 : a.e - a.best));
        const same = set.filter(x => x.e != null && x.e - x.best <= .03).length;
        sum = `<div class="co-eval"><div class="co-big"><b>${tp.toFixed(1).replace(".", ",")}</b><span>con tu plan · la web: ${tb.toFixed(1).replace(".", ",")} · <em class="${tp - tb > .3 ? "b" : tp - tb < .1 ? "g" : ""}">${tp - tb < .05 ? "igual de bueno" : `${(tp - tb).toFixed(1).replace(".", ",")} golpes más`}</em></span></div>
          <p class="co-sub">${set.length} hoyos con plan: en ${same} vas igual o casi igual que la web${worse.length ? `; en ${worse.length} se puede mejorar` : ""}. En los hoyos sin plan se cuenta el de la web.</p>
          ${worse.length ? `<h4>Cambios que proponemos</h4><ul class="co-list">${worse.map(x => `<li><button data-h="${x.k}"><b>${x.k + 1}</b><span>${x.e == null ? `${esc(S.view.evalCoach(H)[x.k].note || "Ese palo no es jugable aquí")}. ` : ""}Mejor ${esc(bpText(x.bp, c.pars[x.k]))}${x.e != null ? ` <i>(${f2(x.e)} → ${f2(x.best)}, ahorra ${f2(x.e - x.best)})</i>` : ""}</span></button></li>`).join("")}</ul>` : `<p class="co-note">Tu plan es tan bueno como el de la web en todos los hoyos que has puesto.</p>`}</div>`;
      }
      el.innerHTML = `<div class="sc2-head"><div><h3>Estrategia del entrenador · ${esc(pl.p.n)}</h3><div class="muted">Pon cómo quieres que juegue cada hoyo. La web lo calcula con sus números, las condiciones y las banderas, y te dice dónde se puede ganar algún golpe.</div></div>
        <div class="row" style="gap:8px"><button class="btn sm" data-copy>Empezar desde el plan de la web</button>${any ? `<button class="btn sm" data-clear>Borrar</button>` : ""}</div></div>
        <div class="sc2-wrap">${grid}</div>
        <div class="sc2-foot"><span class="sc2-key"><i class="co-ev g">4,10</i>igual que la web</span><span class="sc2-key"><i class="co-ev w">4,15</i>algo peor</span><span class="sc2-key"><i class="co-ev b">4,30</i>se puede mejorar</span><span class="muted">Golpes previstos en cada hoyo. <span class="co-status"></span></span></div>
        <label class="co-idea">Idea de juego <textarea maxlength="1200" rows="3" data-idea placeholder="Ej.: ser conservadora en los pares 4 largos, atacar los pares 5 si el drive cae en calle…">${esc(P.idea || "")}</textarea></label>
        ${sum}`;
      const put = () => { save(`${ev.id}|s|${S.pid}`, P); };
      const Hh = i => (H[i] = H[i] || {});
      el.querySelectorAll("[data-sc]").forEach(sl => sl.addEventListener("change", () => { Hh(+sl.dataset.sc).c = sl.value; put(); renderStrat(); }));
      el.querySelectorAll("[data-sy]").forEach(b => b.addEventListener("click", () => { const h = Hh(+b.dataset.i), f = b.dataset.sy, sq = f === "a" ? ["", "l", "c", "r"] : ["", "g", "l"]; h[f] = sq[(sq.indexOf(h[f] || "") + 1) % sq.length]; put(); renderStrat(); }));
      el.querySelector("[data-idea]").addEventListener("change", e => { P.idea = e.target.value; put(); });
      el.querySelector("[data-copy]").addEventListener("click", () => { if (!S.view) return; if (any && !confirm("¿Cambiar tu plan por el de la web?")) return; P.holes = c.pars.map((_, k) => Object.assign({}, S.view.bestPlan(k))); put(); renderStrat(); });
      const cl = el.querySelector("[data-clear]"); if (cl) cl.addEventListener("click", () => { if (!confirm("¿Borrar tu estrategia de todos los hoyos?")) return; P.holes = []; put(); renderStrat(); });
      el.querySelectorAll("[data-h]").forEach(b => b.addEventListener("click", () => { S.view.goHole(+b.dataset.h); $(".rec-root").scrollIntoView({ behavior: "smooth", block: "start" }); }));
      status();
    }

    /* --- meteorología del campo (lo normal en esas fechas o, a 16 días, la previsión) --- */
    const DNAME = ["norte", "noreste", "este", "sureste", "sur", "suroeste", "oeste", "noroeste"];
    const near45 = d => (Math.round(d / 45) % 8) * 45;
    const dshort = k => { const d = new Date(k + "T12:00:00"); return d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric" }); };
    const rose = (r, main) => `<svg viewBox="-50 -50 100 100" class="co-wrose" aria-hidden="true"><circle r="46" class="o"/><circle r="23" class="o"/>${r.map((v, i) => { const a = i * 45 * Math.PI / 180, L = 8 + 38 * v / Math.max(...r), w = 9, x = Math.sin(a), y = -Math.cos(a), px = -y, py = x; return `<path class="${i * 45 === main ? "m" : ""}" d="M${(px * w / 2).toFixed(1)} ${(py * w / 2).toFixed(1)} L${(x * L).toFixed(1)} ${(y * L).toFixed(1)} L${(-px * w / 2).toFixed(1)} ${(-py * w / 2).toFixed(1)}Z"/>`; }).join("")}<text y="-38">N</text></svg>`;
    function useWx(o) {
      const rainC = o.rain == null ? (o.wetDays >= .5 ? "llovizna" : "seco") : o.rain >= 4 ? "lluvia" : o.rain >= .5 ? "llovizna" : "seco";
      S.ctx = Object.assign({}, S.ctx, { wind: Math.round(o.speed), dir: near45(o.rain == null ? o.main : o.dir), gust: o.gust - o.speed >= 15, temp: Math.round(o.temp), rain: rainC, firm: o.rain != null && o.rain >= 4 ? "blandas" : S.ctx.firm });
      renderCond(); if (S.view) S.view.setCtx(Object.assign({}, S.ctx)); save(ev.id + "|cond", S.ctx);
      const el = $(".co-cond"); if (el) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); }
    }
    function renderWx(W, err) {
      const el = $(".co-wx");
      if (err || !W) { el.innerHTML = `<h3>Tiempo en el campo</h3><p class="muted" style="margin:6px 0 0">No se ha podido cargar la meteorología. Puedes poner las condiciones a mano.</p>`; return; }
      const r0 = n => Math.round(n), srcl = `<p class="co-foot">Datos de <a href="https://open-meteo.com" target="_blank" rel="noopener">Open-Meteo</a>, de 8 a 19 h en el campo.</p>`;
      if (W.mode === "forecast") {
        el.innerHTML = `<div class="co-h"><h3>Previsión para el torneo</h3></div>
          <div class="co-days">${W.days.map((d, i) => `<div class="co-day"><b>${esc(dshort(d.date))}</b>
            <div class="co-dw"><span class="co-ar" style="--a:${near45(d.dir) + 180}deg" aria-hidden="true">↑</span>${r0(d.speed)} km/h <em>del ${DNAME[Math.round(d.dir / 45) % 8]}</em></div>
            <div class="co-dm">Rachas ${r0(d.gustMax)} · ${r0(d.tmin)}–${r0(d.tmax)} °C · ${d.rain >= .2 ? `${d.rain.toFixed(1).replace(".", ",")} mm` : "sin lluvia"}${d.prob ? ` (${r0(d.prob)}%)` : ""}</div>
            <button class="btn sm" data-wx="${i}">Usar este día</button></div>`).join("") || `<p class="muted">Todavía no hay previsión para estos días.</p>`}</div>${srcl}`;
        el.querySelectorAll("[data-wx]").forEach(b => b.addEventListener("click", () => useWx(W.days[+b.dataset.wx])));
        return;
      }
      const pct = v => Math.round(v * 100) + "%";
      el.innerHTML = `<div class="co-h"><h3>Tiempo en el campo</h3></div>
        <p class="co-sub" style="margin:0 0 10px">Lo normal en los días del torneo (${esc(range(W.a, W.b))}) en los últimos 10 años (${W.years[0]}–${W.years[1]}). La previsión de cada día aparece 16 días antes del torneo.</p>
        <div class="co-wxg">${rose(W.rose, W.main)}
          <div class="co-wxs"><div><span>Viento</span><b>${r0(W.speed)} km/h</b><em>sobre todo del ${DNAME[W.main / 45]}${W.steady >= .35 ? "" : ", cambiante"}</em></div>
          <div><span>Rachas</span><b>${r0(W.gust)} km/h</b><em>${pct(W.windyDays)} de días con viento fuerte</em></div></div></div>
        <div class="co-wxs two"><div><span>Temperatura</span><b>${r0(W.temp)} °C</b><em>máx. ${r0(W.tmax)} °C</em></div><div><span>Lluvia</span><b>${pct(W.wetDays)}</b><em>de los días llueve algo</em></div></div>
        <button class="btn sm" data-wxn>Usar lo normal en el plan</button>${srcl}`;
      el.querySelector("[data-wxn]").addEventListener("click", () => useWx(W));
    }
    api(`/api/meteo?ev=${encodeURIComponent(ev.id)}`).then(W => renderWx(W)).catch(() => renderWx(null, true));

    /* --- arranque --- */
    $("#co-pl").addEventListener("change", e => { S.pid = e.target.value; S.round = Math.max(0, rounds(S.pid).length - 1); try { sessionStorage.setItem("esp-coach-" + ev.id, S.pid); } catch (er) {} if (S.view) S.view.setPlayer(S.pid); renderPrac(); renderPlan(); renderStrat(); });
    renderCond(); renderPlan(); renderPrac(); renderStrat();
    const go = () => {
      const root = $app.querySelector(".rec-root"); if (!root || !window.REC || !window.REC[id]) return;
      S.view = window.RecView(root, window.REC[id], { course: c.l, pars: c.pars, si: c.si, meters: K.tee.m, tee: teeName(K.tee.n).toLowerCase(), players, coach: true, ctx: Object.assign({}, S.ctx), practice: pracMap(), onChange: () => { renderPlan(); renderStrat(); } });
      if (S.pid) S.view.setPlayer(S.pid); else renderPlan();
    };
    const load = src => new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = src; sc.onload = ok; sc.onerror = ko; document.head.appendChild(sc); });
    const map = (window.REC && window.REC[id] && window.RecView) ? Promise.resolve() : Promise.all([window.RecView ? 0 : load("rec.js"), load(`rec/${id}.js`)]);
    const data = api(`/api/coach?ev=${encodeURIComponent(ev.id)}`).then(j => {
      (j.items || []).forEach(it => { if (it.k === ev.id + "|cond") S.ctx = Object.assign({}, CTX0, it.data); else if (it.k.startsWith(ev.id + "|r|")) S.prac[it.k.slice(ev.id.length + 3)] = it.data; else if (it.k.startsWith(ev.id + "|s|")) S.plans[it.k.slice(ev.id.length + 3)] = it.data; });
    }).catch(() => { S.saving.load = "No se han podido cargar los datos guardados"; });
    Promise.all([map, data]).then(() => { if (!$app.querySelector(".co-grid")) return; renderCond(); renderPrac(); go(); renderStrat(); })
      .catch(() => { const r = $app.querySelector(".rec-root"); if (r) r.innerHTML = `<div class="badbox">No se ha podido cargar el recorrido.</div>`; });
  }

  function detail(pool, ev, focus, $app, shell, bindShell) {
    if (focus === "rec") return recView(pool, ev, $app, shell, bindShell);
    if (focus === "coach" && REC[ev.course]) return coachView(pool, ev, $app, shell, bindShell);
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
      <section class="card glass sc2-card">${scorecardPro(K)}</section>`;
    $app.innerHTML = shell("cal", html);
    bindShell();
    const re = () => { const y = scrollY; detail(pool, ev, focus, $app, shell, bindShell); scrollTo(0, y); };
    $app.querySelectorAll("[data-tee]").forEach(b => b.addEventListener("click", () => { H.tee[ev.id] = b.dataset.tee; re(); }));
    const how = $app.querySelector("details.how"); if (how) how.addEventListener("toggle", () => (H.how = how.open));
  }

  /* ---------- portada: calendario + mapa de encaje ---------- */
  let calF = "all";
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
    /* Nacional: el año entero en una sola línea de tiempo. Los torneos con ficha de campo (cal27.js) llevan su tarjeta completa;
       el resto del calendario de la Federación, los internacionales habituales y las selecciones, una tarjeta sencilla. */
    const full = pool === "nac" && (J.cal || []).length;
    if (!full) calF = "all";
    const SAME = { bon27: "patsy27", ela27: "elac27" };
    const KN = { rfeg: "Federación", int: "Internacional", eq: "Selección" };
    const XN = { por: "Portugal", fra: "Francia", reina: "Copa de la Reina" };
    let items = data.map((x, i) => ({ a: x.ev.a, k: "eq", rk: x.ev.id === "reina27", x: x.ev.id === "reina27" ? "reina" : "", html: cards[i], rich: x.ev.id }));
    if (full) {
      const rich = new Set(data.map(x => x.ev.id));
      items.forEach(it => { const l = J.cal.find(e => e.id === it.rich || SAME[e.id] === it.rich); if (l) { it.k = l.k; it.rk = !!l.rk; it.x = l.x; } });
      J.cal.forEach(e => {
        if (rich.has(e.id) || rich.has(SAME[e.id])) return;
        const [, m, da] = e.a.split("-").map(Number), [, mb, db] = e.b.split("-").map(Number), d = daysTo(e.a), past = daysTo(e.b) < 0;
        const tags = `<span class="tg tg-${e.k}">${KN[e.k] || "Federación"}</span>${e.rk ? `<span class="tg tg-rk">Puntúa Ranking Girl</span>` : ""}${e.x ? `<span class="tg tg-x">Expedición</span>` : ""}`;
        const inner = `<div class="evd"><b>${da}${db !== da || mb !== m ? `–${db}` : ""}</b><span>${MES[m - 1]}${mb !== m ? `–${MES[mb - 1]}` : ""}</span></div>
          <div class="evb"><div class="evt">${!past && d >= 0 && d <= 30 ? `<span class="nx">En ${d} días</span>` : ""}<b>${esc(e.n)}</b></div>
          <div class="evs">${esc(e.loc)}</div><div class="evm">${tags}</div></div>`;
        items.push({ a: e.a, k: e.k, rk: !!e.rk, x: e.x, html: e.x ? `<a class="evc card glass lite${past ? " past" : ""}" href="#/nac/exp/${e.x}">${inner}<span class="go" aria-hidden="true">›</span></a>` : `<div class="evc card glass lite${past ? " past" : ""}">${inner}</div>` });
      });
      items.forEach(it => { if (it.rich && !/class="tg /.test(it.html)) it.html = it.html.replace('<div class="evm">', `<div class="evm"><span class="tg tg-${it.k}">${KN[it.k]}</span>${it.rk ? `<span class="tg tg-rk">Puntúa Ranking Girl</span>` : ""}${it.x ? `<span class="tg tg-x">Expedición</span>` : ""}`); });
      items.sort((x, y) => x.a.localeCompare(y.a));
    }
    const FL = [["all", "Todo"], ["rfeg", "Federación"], ["int", "Internacionales"], ["eq", "Selecciones"], ["rk", "Puntúan ranking"], ["x", "Expediciones"]];
    const pass = it => calF === "all" || (calF === "rk" ? it.rk : calF === "x" ? !!it.x : it.k === calF);
    const shown = items.filter(pass);
    /* agrupar por mes para que se lea como un calendario */
    let lastM = -1; const timeline = shown.map(it => { const m = +it.a.split("-")[1]; const h = m !== lastM ? `<div class="mo">${MESL[m - 1]}</div>` : ""; lastM = m; return h + it.html; }).join("") || `<p class="muted">No hay torneos de este tipo en 2027.</p>`;
    const chips = full ? `<div class="calf seg" role="group" aria-label="Filtrar torneos">${FL.map(([k, t]) => `<button data-cf="${k}" aria-pressed="${calF === k}">${t} <small>${items.filter(it => k === "all" || (k === "rk" ? it.rk : k === "x" ? !!it.x : it.k === k)).length}</small></button>`).join("")}</div>` : "";

    const advTxt = v => (Math.abs(v) < 0.15 ? "=" : `${v > 0 ? "−" : "+"}${Math.abs(v).toFixed(1).replace(".", ",")}`);
    const advCol = v => (Math.abs(v) < 0.15 ? "transparent" : v > 0 ? `color-mix(in srgb, var(--good) ${Math.min(70, Math.round(v * 90))}%, transparent)` : `color-mix(in srgb, var(--bad) ${Math.min(70, Math.round(-v * 90))}%, transparent)`);
    const cols = data.filter(x => x.rows.length);
    const heat = plist.length ? `<section class="card glass"><h3>Qué campo le va mejor a cada una <small>golpes por vuelta que gana (−) o pierde (+) por cómo es el campo</small></h3>
      <div class="tw"><table class="heat"><thead><tr><th>Jugadora</th>${cols.map(x => `<th class="n"><a href="#/${pool}/cal/${x.ev.id}">${esc(x.ev.short)}</a><small>${MES[+x.ev.a.split("-")[1] - 1]}</small></th>`).join("")}<th>Su mejor campo</th></tr></thead><tbody>
      ${plist.map(o => `<tr><td class="hp"><span class="row" style="gap:8px">${avatar(o.r.p, o.r.mode, "xs")}<a class="hl" href="#/${o.r.mode}/p/${o.r.p.id}">${esc(short(o.r.p.n))}</a></span></td>${cols.map(x => { const r = o.by[x.ev.id]; return r ? `<td class="n hc" style="background:${advCol(r.adv)}"><a href="#/${pool}/cal/${x.ev.id}/${r.p.id}" title="${esc(r.p.n)} en ${esc(x.ev.short)}">${advTxt(r.adv)}</a></td>` : `<td class="n hx" title="No puede jugarlo (edad o grupo) o no hay datos">·</td>`; }).join("")}<td class="hb2">${o.best && o.best[1].adv >= 0.15 ? esc(data.find(x => x.ev.id === o.best[0]).ev.short) : `<span class="muted">ninguno destaca</span>`}</td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="font-size:11.5px">Verde: el campo premia lo que ella hace bien. Rojo: castiga sus puntos flojos. «=» es que le da igual. Toca un número para ver la ficha del torneo con ella marcada. ${cols.length < data.length ? `Los torneos sub-18 y sub-16 solo salen con Nacional.` : ""} Un punto (·) es que no puede jugarlo o no hay datos.</p></section>` : "";

    const html = `<section class="card glass">
        <div class="eyebrow">Temporada 2027</div><h2>Calendario 2027</h2>
        <div class="muted">${full ? "Todo el año: el calendario de la Federación, los internacionales que suelen jugar y las selecciones. Los torneos con ficha de campo dicen además a qué jugadora le encaja mejor según sus Excel." : "Los torneos importantes del año, cómo es cada campo y a qué jugadora le encaja mejor según sus Excel."}</div>
        <div class="kpis" style="margin-top:18px">
          <div class="kpi"><div class="l">Próximo</div><div class="v sm">${next ? esc(next.short) : "—"}</div><div class="s">${next ? `${range(next.a, next.b)} · ${daysTo(next.a) > 0 ? `en ${daysTo(next.a)} días` : "esta semana"}` : ""}</div></div>
          ${full ? `<div class="kpi"><div class="l">Torneos</div><div class="v">${items.length}</div><div class="s">${items.filter(i => i.k === "rfeg").length} de la Federación · ${items.filter(i => i.k === "int").length} internacionales · ${items.filter(i => i.k === "eq").length} selecciones</div></div>` : `<div class="kpi"><div class="l">Torneos</div><div class="v">${evs.length}</div><div class="s">${evs.filter(e => /equipos/i.test(e.cat)).length} por equipos · ${evs.filter(e => /^Match/.test(e.cat)).length} matches · ${evs.filter(e => e.cat === "Individual").length} individuales</div></div>`}
          <div class="kpi"><div class="l">Campo más largo</div><div class="v sm">${esc(longest.K.c.l.split(" · ")[0])}</div><div class="s">${nf(longest.K.tee.tot)} m · par ${longest.K.par}</div></div>
          <div class="kpi"><div class="l">Jugadoras analizadas</div><div class="v">${plist.length}</div><div class="s">con 3 vueltas o más en sus Excel${pool === "all" ? "" : ` (${pool === "ncaa" ? "NCAA" : "Nacional"})`}</div></div>
        </div></section>
      ${chips}
      <div class="calov"><div class="tl">${timeline}</div></div>
      ${heat}`;
    $app.innerHTML = shell("cal", html);
    bindShell();
    $app.querySelectorAll("[data-cf]").forEach(b => b.addEventListener("click", () => { calF = b.dataset.cf; const y = scrollY; overview(pool, $app, shell, bindShell); scrollTo(0, y); }));
  }

  function render(pool, id, focus, $app, shell, bindShell) {
    const ev = id && D.events.find(e => e.id === id);
    return ev ? detail(pool, ev, focus, $app, shell, bindShell) : overview(pool, $app, shell, bindShell);
  }
  return { render };
};
