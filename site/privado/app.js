/* Área privada: acceso, jugadoras, subida de estadísticas, informes y dashboard. */
(function () {
  "use strict";
  const E = window.GolfEngine, J = window.JUG || { ncaa: [], nac: [], photos: {} };
  const $app = document.getElementById("app");
  const f = E.f, fs = E.fs, ftp = E.ftp;
  const MODES = { ncaa: { t: "NCAA", g: "universidad" }, nac: { t: "Nacional", g: "categoría" } };
  const st = { mode: "ncaa", reports: { ncaa: null, nac: null }, authed: false, dash: { basis: "torneo", scope: "last", sel: null, sort: "tp", asc: true }, lastRoute: "" };

  /* ---------- utilidades ---------- */
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MESC = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MESL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const dShort = iso => { if (!iso) return "—"; const [y, m, d] = iso.split("-"); return `${+d} ${MESC[+m - 1]} ${y.slice(2)}`; };
  const dRange = (a, b) => !a ? "sin fechas" : a === b ? dShort(a) : `${dShort(a)} – ${dShort(b)}`;
  const tsDate = t => { const d = new Date(t * 1000); return `${d.getDate()} ${MESC[d.getMonth()]} ${d.getFullYear()}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const initials = n => n.split(/\s+/).filter(w => w.length > 2 || /^[A-ZÁÉÍÓÚ]/.test(w)).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const first = n => n.split(" ")[0];
  const players = m => J[m] || [];
  const pById = (m, id) => players(m).find(p => p.id === id);
  const groupOf = (m, p) => m === "ncaa" ? p.uni : p.cat;
  const reps = (m, pid) => (st.reports[m] || []).filter(r => r.pid === pid).sort((a, b) => a.created - b.created);
  const pdfReps = (m, pid) => ((st.pdfs || {})[m] || []).filter(r => r.pid === pid).sort((a, b) => a.created - b.created);
  const toast = (msg, ms = 2600) => { const t = document.getElementById("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms); };
  const ICON = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
    out: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>',
    up: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg>',
    pdf: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 4v12M6 10l6 6 6-6M4 20h16"/></svg>',
    back: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 18l-6-6 6-6"/></svg>',
  };
  function avatar(p, mode, cls = "") {
    const ph = J.photos && J.photos[p.id];
    if (ph && mode === "ncaa") return `<span class="av ${cls}" style="background:${esc(p.col)}"><img src="${ph}" alt=""></span>`;
    return `<span class="av ${cls}" style="background:${esc(p.col || "#0a6b76")}">${esc(initials(p.n))}</span>`;
  }
  const isDark = () => { const t = document.documentElement.getAttribute("data-theme"); return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches; };
  function toggleTheme() { const t = isDark() ? "light" : "dark"; document.documentElement.setAttribute("data-theme", t); try { localStorage.setItem("esp-theme", t); } catch (e) {} route(true); }

  /* ---------- API ---------- */
  async function api(path, opt = {}) {
    const r = await fetch(path, { credentials: "same-origin", headers: opt.body ? { "content-type": "application/json" } : {}, ...opt });
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (r.status === 401 && path !== "/api/login") { st.authed = false; renderLogin("Tu sesión ha caducado. Vuelve a entrar."); throw new Error("401"); }
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  }
  async function loadReports(mode, force) {
    if (st.reports[mode] && !force) return st.reports[mode];
    const j = await api(`/api/reports?mode=${mode}`);
    /* los resúmenes en PDF (RFEG Golf Stats) van aparte: son medias de un torneo, no vueltas */
    st.pdfs = st.pdfs || {};
    st.pdfs[mode] = j.reports.filter(r => r.data && r.data.kind === "rfeg");
    /* los informes leídos con un lector anterior se enseñan sin lo que aquel suponía; lo guardado NO se toca nunca sin que alguien lo pida */
    st.reports[mode] = j.reports.filter(r => !(r.data && r.data.kind === "rfeg")).map(r => ({ ...r, old: (r.data.v || 1) < E.PARSER, data: E.asOld(r.data) }));
    return j.reports;
  }
  /* ---------- acceso ---------- */
  function renderLogin(msg) {
    document.title = "Área privada · Acceso";
    $app.innerHTML = `
      <form class="login glass" id="lf" autocomplete="on">
        <h1>Área privada</h1>
        <p>Informes y dashboard de las jugadoras. Solo con usuario y contraseña.</p>
        <div class="fld"><label for="lu">Usuario</label><input class="inp" id="lu" name="username" autocomplete="username" required autocapitalize="off" spellcheck="false"></div>
        <div class="fld"><label for="lp">Contraseña</label><input class="inp" id="lp" name="password" type="password" autocomplete="current-password" required></div>
        <div class="err" id="le">${esc(msg || "")}</div>
        <button class="btn pri" id="lb" type="submit">Entrar</button>
        <div class="foot"><a href="/">← Volver a la web</a></div>
      </form>`;
    const fm = document.getElementById("lf");
    document.getElementById("lu").focus();
    fm.addEventListener("submit", async ev => {
      ev.preventDefault();
      const b = document.getElementById("lb"), e = document.getElementById("le");
      b.disabled = true; b.textContent = "Comprobando…"; e.textContent = "";
      try {
        await api("/api/login", { method: "POST", body: JSON.stringify({ user: document.getElementById("lu").value, pass: document.getElementById("lp").value }) });
        location.reload();   /* la lista de jugadoras solo se entrega con la sesión iniciada */
      } catch (er) {
        e.textContent = er.message === "Failed to fetch" ? "No hay conexión con el servidor." : er.message;
        b.disabled = false; b.textContent = "Entrar";
        document.getElementById("lp").value = "";
      }
    });
  }
  async function logout() { try { await api("/api/logout", { method: "POST" }); } catch (e) {} st.authed = false; st.reports = { ncaa: null, nac: null }; location.hash = ""; renderLogin("Sesión cerrada."); }

  /* ---------- marco ---------- */
  function shell(active, inner) {
    const sel = active === "sel" || active === "comb" || active === "pair" || active === "hist";
    const poolPage = sel || active === "cal", m = st.mode;
    const sub = active === "dash" ? "/dash/detalle" : active === "dash2" ? "/dash" : active === "inf" ? "/informe" : poolPage ? "/" + active : "";
    return `
      <header class="top glass noprint">
        <div class="brand"><b>Área privada</b><span>Españolas · Golf femenino</span></div>
        <div class="seg" role="group" aria-label="Circuito">
          <button data-go="#/ncaa${sub}" aria-pressed="${m === "ncaa"}">NCAA</button>
          <button data-go="#/nac${sub}" aria-pressed="${m === "nac"}">Nacional</button>
        </div>
        <div class="seg" role="group" aria-label="Sección">
          <button data-go="#/${m}" aria-pressed="${active === "list"}">Jugadoras</button>
          <button data-go="#/${m}/dash" aria-pressed="${active === "dash" || active === "dash2"}">Dashboard</button>
          <button data-go="#/${m}/sel" aria-pressed="${sel}">Selección</button>
          <button data-go="#/${m}/cal" aria-pressed="${active === "cal"}">Calendario 2027</button>
          <button data-go="#/${m}/informe" aria-pressed="${active === "inf"}">Informe</button>
          <button data-go="#/${m}/torneos" aria-pressed="${active === "tor"}" title="Torneos que la web ha encontrado sola: elegir cuáles puntúan">Torneos</button>
          ${m === "nac" ? `<button data-go="#/nac/docs" aria-pressed="${active === "com" || active === "exp"}" title="Expediciones, circulares y reglamentos, cromos">Comité</button>` : ""}
        </div>
        <div class="right">
          <a class="btn sm" href="/">Web pública</a>
          <button class="icon-btn" id="tb" title="Cambiar tema" aria-label="Cambiar tema claro u oscuro">${isDark() ? ICON.sun : ICON.moon}</button>
          <button class="icon-btn" id="lo" title="Cerrar sesión" aria-label="Cerrar sesión">${ICON.out}</button>
        </div>
      </header>
      <main class="page">${String(inner).replace(/—\s?%/g, "—")}</main>`;
  }
  function bindShell() {
    document.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => (location.hash = b.dataset.go)));
    const tb = document.getElementById("tb"); if (tb) tb.addEventListener("click", toggleTheme);
    const lo = document.getElementById("lo"); if (lo) lo.addEventListener("click", logout);
  }

  /* ---------- cálculos por jugadora ---------- */
  function playerStats(mode, p, basis, scope) {
    const rs = reps(mode, p.id);
    if (!rs.length) return { p, rs, m: null };
    const rounds = scope === "all" ? E.mergeRounds(rs) : rs[rs.length - 1].data.rounds;
    const m = E.compute(rounds, basis);
    return { p, rs, m: m.n ? m : null, rounds, last: rs[rs.length - 1] };
  }

  /* ---------- listado de jugadoras ---------- */
  function renderList() {
    const m = st.mode, P = players(m);
    const q = (st.q || "").trim();
    const rows = P.map(p => playerStats(m, p, "todas", "last"));
    const withData = rows.filter(r => r.rs.length).length;
    const groups = {};
    rows.forEach(r => { if (q && !E.norm(r.p.n).includes(E.norm(q))) return; (groups[groupOf(m, r.p)] = groups[groupOf(m, r.p)] || []).push(r); });
    const gkeys = Object.keys(groups).sort((a, b) => m === "nac" ? catOrder(a) - catOrder(b) : a.localeCompare(b, "es"));
    const card = r => {
      const s = r.m;
      const stats = s ? `<div class="stats"><span class="chip acc">${r.rs.length} informe${r.rs.length > 1 ? "s" : ""}</span>${s.score != null ? `<span class="chip">${f(s.score, 1)} golpes</span>` : ""}${s.gir != null ? `<span class="chip">GIR ${f(s.gir, 0)}%</span>` : ""}<span class="chip">${s.n} vueltas</span></div>`
        : `<div class="stats"><span class="chip">Sin informes</span></div>`;
      return `<button class="card-p glass ${s ? "" : "nodata"}" data-go="#/${m}/p/${r.p.id}">${avatar(r.p, m)}<div style="min-width:0"><div class="nm">${esc(r.p.n)}</div><div class="sub">${esc(m === "ncaa" ? `${r.p.uni}${r.p.cls ? " · " + r.p.cls : ""}` : `${r.p.cat}${r.p.by ? " · " + r.p.by : ""}${r.p.fed ? " · " + r.p.fed.replace("Federación ", "") : ""}`)}</div>${stats}</div></button>`;
    };
    const inner = `
      <section class="card glass">
        <div class="row" style="justify-content:space-between">
          <div><h2>Jugadoras ${MODES[m].t}</h2><div class="muted">${P.length} jugadoras · ${withData} con informes. Entra en una jugadora para subir su Excel de estadísticas y generar el informe.</div></div>
          <label class="search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" type="search" placeholder="Buscar jugadora" value="${esc(q)}" autocomplete="off"></label>
        </div>
        ${gkeys.map(g => `<div class="group-t">${esc(g)} · ${groups[g].length}</div><div class="plist">${groups[g].sort((a, b) => (b.rs.length ? 1 : 0) - (a.rs.length ? 1 : 0) || a.p.n.localeCompare(b.p.n, "es")).map(card).join("")}</div>`).join("") || `<p class="muted">Ninguna jugadora con ese nombre.</p>`}
      </section>`;
    $app.innerHTML = shell("list", inner);
    bindShell();
    const qi = document.getElementById("q");
    qi.addEventListener("input", () => { st.q = qi.value; const pos = qi.selectionStart; renderList(); const n = document.getElementById("q"); n.focus(); n.setSelectionRange(pos, pos); });
  }
  const CAT_ORD = ["Absoluta", "Girl", "Cadete", "Infantil", "Alevín", "Benjamín", "Por confirmar"];
  const catOrder = c => { const i = CAT_ORD.indexOf(c); return i < 0 ? 99 : i; };

  /* nombre de las vueltas que no son de torneo: práctica, clasificación o las dos */
  const tpOf = r => (r.tp != null ? r.tp : r.score != null && r.par != null ? r.score - r.par : null);
  const sTxt = r => (r.score != null ? `${r.score}${tpOf(r) != null ? ` (${ftp(tpOf(r))})` : ""}` : ftp(tpOf(r)));
  const tLab = r => r.type || "Sin indicar";
  const nonT = rounds => { const t = new Set(rounds.filter(r => r.type && r.type !== "Torneo").map(r => r.type)); return t.has("Clasificación") && t.has("Práctica") ? "Práctica y clasif." : t.has("Clasificación") ? "Clasificación" : "Práctica"; };
  /* ---------- dashboard personal: todo lo que hay de una jugadora ---------- */
  const PD_KEYS = [
    ["tp", "Sobre el par"], ["birdies", "Birdies/vuelta"], ["bogeys", "Bogeys/vuelta"], ["dbl", "Dobles+/vuelta"],
    ["gir", "Greenes en regulación"], ["fir", "Calles"], ["scr", "Scrambling"], ["putts", "Putts/vuelta"], ["threep", "3-putts/vuelta"],
    ["par3", "Media pares 3"], ["par4", "Media pares 4"], ["par5", "Media pares 5"],
  ];
  /* umbral por debajo del cual un cambio se considera ruido */
  const NOISE = { tp: 0.5, score: 0.5, birdies: 0.25, bogeys: 0.3, dbl: 0.15, gir: 2, fir: 2.5, scr: 3, putts: 0.4, threep: 0.15, par3: 0.04, par4: 0.03, par5: 0.05, birdiePct: 1, sd: 0.3, sgTot: 0.4 };
  const pdCache = new Map();
  const perRound = r => { if (!pdCache.has(r.id)) pdCache.set(r.id, E.compute([r], "todas")); return pdCache.get(r.id); };
  const mval = (m, k) => (k === "sgTot" ? (m.sg ? m.sg.tot : null) : m[k]);
  function delta(k, now, ref, opts = {}) {
    if (now == null || ref == null) return "";
    const d = now - ref, M = E.METRICS[k] || { low: k === "sd", d: 2 };
    const thr = NOISE[k] ?? 0.2;
    const good = M.low ? d < 0 : d > 0;
    if (Math.abs(d) < thr) return `<span class="dl eq" title="Cambio pequeño: dentro de lo normal">≈ ${opts.abs ? "" : fs(d, M.d > 1 ? 2 : 1)}</span>`;
    return `<span class="dl ${good ? "up" : "dn"}">${d > 0 ? "▲" : "▼"} ${fs(d, M.d > 1 ? 2 : 1)}</span>`;
  }
  function fmtK(k, v) { if (v == null) return "—"; const M = E.METRICS[k]; if (!M) return f(v, 2); return k === "tp" ? fs(v, 2) : f(v, M.d) + M.u; }
  function linReg(ys) { const n = ys.length; if (n < 3) return null; const xs = ys.map((_, i) => i), mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return { slope: sxy / sxx, r2: syy ? (sxy * sxy) / (sxx * syy) : 0 }; }
  const rollMean = (a, w) => a.map((_, i) => { const s = a.slice(Math.max(0, i - w + 1), i + 1).filter(v => v != null); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : null; });
  function sparkline(vals, low) {
    const v = vals.filter(x => x != null); if (v.length < 2) return "";
    const W = 220, H = 46, P = 4, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const X = i => P + ((W - 2 * P) * i) / (vals.length - 1), Y = y => P + ((H - 2 * P) * (low ? y - lo : hi - y)) / span;
    const pts = vals.map((y, i) => (y == null ? null : `${X(i)},${Y(y)}`)).filter(Boolean).join(" ");
    const lastI = vals.length - 1;
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${vals[lastI] != null ? `<circle cx="${X(lastI)}" cy="${Y(vals[lastI])}" r="3" fill="var(--accent)"/>` : ""}</svg>`;
  }
  function timeChart(list, avg) {
    const pts = list.filter(r => r.date && r.tp != null);
    if (pts.length < 2) return `<p class="muted">Hacen falta al menos dos vueltas con fecha y con el par del campo.</p>`;
    const W = 860, H = 260, L = 42, R = 14, T = 14, B = 34;
    const ts = pts.map(r => Date.parse(r.date)), t0 = Math.min(...ts), t1 = Math.max(...ts) === t0 ? t0 + 864e5 : Math.max(...ts);
    const roll = rollMean(pts.map(r => r.tp), 5);
    const ys = pts.map(r => r.tp).concat(roll.filter(v => v != null), [0]);
    const [lo, hi] = niceRange(Math.min(...ys), Math.max(...ys), 0.1);
    const X = t => L + ((W - L - R) * (t - t0)) / (t1 - t0), Y = v => T + ((H - T - B) * (hi - v)) / (hi - lo);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución vuelta a vuelta">`;
    const step = Math.max(1, Math.ceil((hi - lo) / 7));
    for (let v = Math.ceil(lo); v <= hi; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line${v === 0 ? "2" : ""})" stroke-width="${v === 0 ? 1.3 : 0.7}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v > 0 ? "+" + v : v}</text>`;
    const marks = [];
    if (t1 - t0 < 120 * 864e5) { const wk = Math.max(1, Math.ceil((t1 - t0) / 864e5 / 7 / 9)); for (let t = t0; t <= t1 + 864e5; t += 7 * wk * 864e5) { const d = new Date(t); marks.push([t, `${d.getDate()} ${MESC[d.getMonth()]}`]); } }
    else { const d0 = new Date(t0); d0.setDate(1); const months = []; for (let d = new Date(d0); d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) if (d.getTime() >= t0 - 3 * 864e5) months.push(new Date(d)); const stM = Math.max(1, Math.ceil(months.length / 10)); months.forEach((d, i) => { if (!(i % stM)) marks.push([d.getTime(), `${MESC[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`]); }); }
    marks.forEach(([t, l]) => { const x = X(t); s += `<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${x}" y="${H - B + 15}" text-anchor="middle" style="font-size:10px">${l}</text>`; });
    if (avg != null) s += `<line x1="${L}" x2="${W - R}" y1="${Y(avg)}" y2="${Y(avg)}" stroke="var(--fg3)" stroke-dasharray="5 4"/><text x="${W - R}" y="${Y(avg) - 5}" text-anchor="end" style="font-size:10px">su media ${fs(avg, 1)}</text>`;
    pts.forEach((r, i) => (s += `<circle cx="${X(ts[i])}" cy="${Y(r.tp)}" r="4" fill="${r.type !== "Torneo" ? "var(--c3)" : r.tp <= 0 ? "var(--good)" : "var(--c2)"}" opacity=".8"><title>${esc(`${dShort(r.date)} · ${r.event}${r.rnd ? " V" + r.rnd : ""} · ${sTxt(r)}${r.type !== "Torneo" ? " · " + tLab(r).toLowerCase() : ""}`)}</title></circle>`));
    s += `<polyline points="${pts.map((r, i) => (roll[i] == null ? null : X(ts[i]) + "," + Y(roll[i]))).filter(Boolean).join(" ")}" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/>`;
    return s + "</svg>";
  }
  function playerDash(mode, p, rs) {
    const PD = st.pd = st.pd || { basis: null, range: "all" };
    const SGREF = (rs.slice().reverse().find(r => r.data.sgRef) || { data: {} }).data.sgRef || null;
    const mergedAll = E.mergeRounds(rs).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const merged = mergedAll.filter(r => r.complete);
    const basis = PD.basis || "todas";
    const inBasis = r => E.inBasis(r, basis);
    let rounds = merged.filter(inBasis);
    /* vueltas de 9 hoyos o solo con totales: no van en las listas, pero sí en greenes, calles, scrambling y putts */
    let extraR = mergedAll.filter(r => !r.complete && inBasis(r));
    if (PD.range === "12m" && rounds.length) { const last = rounds.filter(r => r.date).map(r => r.date).sort().pop(); if (last) { const lim = new Date(Date.parse(last) - 365 * 864e5).toISOString().slice(0, 10); rounds = rounds.filter(r => !r.date || r.date >= lim); } }
    if (PD.range === "20") rounds = rounds.slice(-20);
    if (rounds.length) { const d0 = rounds[0].date; extraR = extraR.filter(r => !d0 || !r.date || r.date >= d0); }
    const ctl = `<div class="row" style="justify-content:space-between">
        <div class="row"><div class="seg" role="group" aria-label="Vueltas">${[["torneo", "Torneo"], ["todas", "Todas"], ["practica", nonT(merged)]].map(([k, l]) => `<button data-pdb="${k}" aria-pressed="${basis === k}">${l}</button>`).join("")}</div>
        <div class="seg" role="group" aria-label="Periodo">${[["all", "Todo"], ["12m", "Últimos 12 meses"], ["20", "Últimas 20 vueltas"]].map(([k, l]) => `<button data-pdr="${k}" aria-pressed="${PD.range === k}">${l}</button>`).join("")}</div></div>
        <button class="btn sm noprint" id="pdprint">Imprimir / PDF</button></div>`;
    if (!rounds.length) return `<section class="card glass">${ctl}<p class="muted" style="margin-top:14px">No hay vueltas ${basis === "torneo" ? "de torneo " : basis === "practica" ? "de práctica " : ""}en este periodo. Cambia los filtros de arriba.</p></section>`;
    const m = E.compute(rounds.concat(extraR), "todas");
    const n = m.n, last5 = rounds.slice(-5), prev = rounds.slice(0, -5);
    const mR = E.compute(last5, "todas"), mPrev = prev.length >= 3 ? E.compute(prev, "todas") : null;
    const half = Math.floor(n / 2), m1 = n >= 6 ? E.compute(rounds.slice(0, half), "todas") : null, m2 = n >= 6 ? E.compute(rounds.slice(n - half), "todas") : null;
    const tps = rounds.map(r => (r.tp != null ? r.tp : r.score != null && r.par != null ? r.score - r.par : null)), hasTp = tps.every(v => v != null);
    const reg = hasTp ? linReg(tps) : null;
    const allM = E.compute(merged, "todas");
    /* forma y tendencia */
    let formTxt, formCls;
    if (!hasTp) { formTxt = "Hay vueltas sin el par del campo: no se puede comparar su resultado sobre el par."; formCls = ""; }
    else if (n < 6) { formTxt = `Solo ${n} vuelta${n > 1 ? "s" : ""}: todavía no se puede hablar de forma.`; formCls = ""; }
    else {
      const d = mR.tp - (mPrev ? mPrev.tp : m.tp);
      formCls = d <= -1 ? "good" : d >= 1 ? "bad" : "";
      formTxt = d <= -1 ? `<b>Buena forma.</b> Sus últimas 5 vueltas (${fs(mR.tp, 1)} de media) son ${f(-d, 1)} golpes mejores que las anteriores (${fs(mPrev ? mPrev.tp : m.tp, 1)}).`
        : d >= 1 ? `<b>Bajón de forma.</b> Sus últimas 5 vueltas (${fs(mR.tp, 1)} de media) son ${f(d, 1)} golpes peores que las anteriores (${fs(mPrev ? mPrev.tp : m.tp, 1)}).`
        : `<b>Forma estable.</b> Sus últimas 5 vueltas (${fs(mR.tp, 1)}) están en línea con las anteriores (${fs(mPrev ? mPrev.tp : m.tp, 1)}).`;
    }
    let trTxt = "", trCls = "";
    if (reg && n >= 8) {
      const tot = reg.slope * (n - 1), hd = m1 && m2 ? m2.tp - m1.tp : 0;
      const agree = Math.sign(tot) === Math.sign(hd) || Math.abs(hd) < 0.3;
      const dir = tot < 0 ? "mejora" : "empeora";
      if (!agree) trTxt = `<b>Sin tendencia clara:</b> la línea de todas las vueltas y la comparación entre mitades apuntan en direcciones distintas; hay vueltas sueltas muy buenas o muy malas que pesan mucho.`;
      else if (Math.abs(tot) >= 1.5 && reg.r2 >= 0.15 && n >= 10) { trCls = tot < 0 ? "good" : "bad"; trTxt = `<b>${tot < 0 ? "Mejorando" : "Empeorando"} de forma clara:</b> según la línea de tendencia, ${dir} ${f(Math.abs(tot), 1)} golpes por vuelta entre el principio y el final del periodo (la tendencia explica el ${f(100 * reg.r2, 0)} % de la variación).`; }
      else if (Math.abs(tot) >= 1) { trCls = n >= 8 && reg.r2 >= 0.15 ? (tot < 0 ? "good" : "bad") : ""; trTxt = `<b>${tot < 0 ? "Parece que mejora" : "Parece que empeora"}:</b> la línea de tendencia ${dir} ${f(Math.abs(tot), 1)} golpes por vuelta a lo largo del periodo, pero ${n < 10 ? `con ${n} vueltas` : "con tanta variación entre vueltas"} todavía no es concluyente.`; }
      else trTxt = `<b>Sin tendencia:</b> su nivel se mantiene a lo largo del periodo.`;
    } else trTxt = hasTp ? `Hacen falta al menos 8 vueltas para medir la tendencia.` : `Sin el par de todas las vueltas no se puede medir la tendencia.`;
    const kpi = (l, k, v, sub, ref) => `<div class="kpi"><div class="l">${esc(l)}</div><div class="v">${v}</div><div class="s">${sub}${ref != null ? " " + delta(k, mR[k], ref) : ""}</div></div>`;
    const compCls = n >= 10 ? "" : "warn";
    /* evolución por estadística */
    const per = rounds.map(perRound);
    const small = PD_KEYS.map(([k, l]) => {
      const vals = per.map(x => mval(x, k));
      const roll = rollMean(vals, Math.min(5, Math.max(2, Math.floor(n / 3))));
      const M = E.METRICS[k];
      const chg = m1 && m2 ? delta(k, m2[k], m1[k]) : "";
      return `<div class="sm-card"><div class="row" style="justify-content:space-between;gap:6px"><span class="l">${esc(l)}</span>${chg}</div>
        <div class="v">${fmtK(k, m[k])}${M.lpga ? `<span class="muted" style="font-size:11px;font-weight:500"> · LPGA ${fmtK(k, E.LPGA[M.lpga].avg)}</span>` : ""}</div>
        <div class="spark">${sparkline(roll, M.low)}</div></div>`;
    }).join("");
    if (m.sg) { /* strokes gained si hay */ }
    /* periodos (informes) */
    const periods = rs.map(r => ({ r, x: E.compute(r.data.rounds.filter(inBasis), "todas") })).filter(o => o.x.n);
    const pk = [["tp", "+/−"], ["birdies", "Birdies"], ["bogeys", "Bogeys"], ["dbl", "Dobles+"], ["gir", "GIR"], ["fir", "Calles"], ["scr", "Scr."], ["putts", "Putts"], ["threep", "3-putts"]];
    const perTable = periods.length ? `<div class="tw"><table><thead><tr><th>Periodo</th><th>Fechas</th><th class="n">Vueltas</th>${pk.map(([, l]) => `<th class="n">${l}</th>`).join("")}</tr></thead><tbody>
      ${periods.map((o, i) => `<tr><td><a href="#/${mode}/r/${o.r.id}">${esc(o.r.period)}</a></td><td class="muted">${esc(dRange(o.x.dateFrom, o.x.dateTo))}</td><td class="n">${o.x.n}</td>${pk.map(([k]) => `<td class="n">${fmtK(k, o.x[k])}${i ? `<div>${delta(k, o.x[k], periods[i - 1].x[k])}</div>` : ""}</td>`).join("")}</tr>`).join("")}
      </tbody></table></div>${periods.length > 1 ? `<p class="muted" style="font-size:11.5px;margin:6px 0 0">Flechas: cambio respecto al periodo anterior (verde = mejora). «≈»: cambio pequeño, dentro de lo normal entre periodos.</p>` : ""}` : "";
    /* posición en su grupo */
    const others = players(mode).map(q => { const qr = reps(mode, q.id); if (!qr.length) return null; const rr = E.mergeRounds(qr).filter(inBasis); const qm = rr.length ? E.compute(rr, "todas") : null; return qm && qm.n ? { q, m: qm } : null; }).filter(Boolean);
    const rankKeys = ["tp", "birdiePct", "bogeys", "dbl", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5"];
    const rankRows = others.length >= 2 ? rankKeys.map(k => {
      const arr = others.filter(o => o.m[k] != null).sort((a, b) => (E.METRICS[k].low ? a.m[k] - b.m[k] : b.m[k] - a.m[k]));
      const me = arr.findIndex(o => o.q.id === p.id); if (me < 0) return "";
      const avg = arr.reduce((s, o) => s + o.m[k], 0) / arr.length;
      const pos = me + 1, tot = arr.length, cls = pos <= Math.ceil(tot / 3) ? "good" : pos > tot - Math.ceil(tot / 3) ? "bad" : "";
      return `<tr><td>${esc(E.METRICS[k].l)}</td><td class="n"><b>${fmtK(k, arr[me].m[k])}</b></td><td class="n"><span class="chip ${cls}">${pos}.ª de ${tot}</span></td><td class="n">${fmtK(k, avg)}</td><td class="n">${fmtK(k, arr[0].m[k])} <span class="muted">${esc(first(arr[0].q.n))}</span></td><td class="n muted">${E.METRICS[k].lpga ? fmtK(k, E.LPGA[E.METRICS[k].lpga].avg) : "—"}</td></tr>`;
    }).join("") : "";
    const a = E.analysis(m, { first: first(p.n), sgRef: SGREF });
    const best5 = hasTp ? m.list.slice().sort((x, y) => x.tp - y.tp).slice(0, 5) : m.list.filter(r => r.score != null).sort((x, y) => x.score - y.score).slice(0, 5);
    const totHoles = n * 18;
    return `
      <section class="card glass">${ctl}
        <div class="muted" style="margin-top:12px;font-size:12.5px">Datos de <b>${basis === "torneo" ? "solo vueltas de torneo" : basis === "practica" ? "solo " + nonT(merged).toLowerCase() : "todas las vueltas"}</b>: ${n} vuelta${n === 1 ? "" : "s"} de 18 hoyos${m.extraN ? ` y ${m.extraN} más (de 9 hoyos o solo con totales) que cuentan en greenes, calles, scrambling y putts` : ""}.${basis === "todas" ? " Es lo que resume su Excel." : ""}${basis === "practica" && nonT(merged) === "Clasificación" ? " Son las vueltas de clasificación interna de su universidad (qualifying), las que deciden quién juega el siguiente torneo. No son de torneo." : ""}</div>
        <div class="kpis" style="margin-top:10px">
          ${kpi("Vueltas", "n", `${n}`, `${(() => { const nT = new Set(m.list.filter(r => r.type === "Torneo").map(r => r.event)).size, nS = new Set(m.list.filter(r => r.type !== "Torneo").map(r => r.event)).size; return [nT ? `${nT} torneo${nT > 1 ? "s" : ""}` : "", nS ? `${nS} sesi${nS > 1 ? "ones" : "ón"} de ${nonT(merged).toLowerCase()}` : ""].filter(Boolean).join(" + "); })()} · ${dRange(m.dateFrom, m.dateTo)}`)}
          ${kpi("Media sobre el par", "tp", fs(m.tp, 2), `${f(m.score, 1)} golpes · últimas 5: ${fs(mR.tp, 1)}`, n >= 6 ? m.tp : null)}
          ${kpi("Mejor vuelta", "", m.best.score ?? ftp(m.best.tp), `${m.best.tp != null ? ftp(m.best.tp) + " · " : ""}${esc(m.best.event)}`)}
          ${kpi("Regularidad", "", m.sd == null ? "—" : "σ " + f(m.sd, 1), m.sd == null ? "" : m.sd >= 3.5 ? "irregular" : m.sd <= 2 ? "muy regular" : "normal")}
          ${kpi("Greenes", "gir", f(m.gir, 1) + "%", `últimas 5: ${f(mR.gir, 1)}%`, n >= 6 ? m.gir : null)}
          ${kpi("Calles", "fir", f(m.fir, 1) + "%", `últimas 5: ${f(mR.fir, 1)}%`, n >= 6 ? m.fir : null)}
          ${kpi("Scrambling", "scr", f(m.scr, 1) + "%", `últimas 5: ${f(mR.scr, 1)}%`, n >= 6 ? m.scr : null)}
          ${kpi("Putts / vuelta", "putts", f(m.putts, 1), `últimas 5: ${f(mR.putts, 1)}`, n >= 6 ? m.putts : null)}
        </div>
        <div class="grid2" style="margin-top:14px">
          <div class="state ${formCls}"><div class="eyebrow">Estado de forma</div><p>${formTxt}</p><div class="row" style="gap:6px">${last5.map(r => `<span class="chip ${tpOf(r) == null ? "" : tpOf(r) <= 0 ? "good" : tpOf(r) >= 5 ? "bad" : ""}" title="${esc(`${dShort(r.date)} · ${r.event || "Sin nombre de torneo"}`)}">${sTxt(r)}</span>`).join("")}</div><div class="muted" style="font-size:11.5px;margin-top:6px">Últimas 5 vueltas, de la más antigua a la más reciente.</div></div>
          <div class="state ${trCls}"><div class="eyebrow">Tendencia del periodo</div><p>${trTxt}</p>${m1 && m2 && hasTp ? `<div class="muted" style="font-size:12.5px">Primera mitad: ${fs(m1.tp, 2)} · segunda mitad: ${fs(m2.tp, 2)} ${delta("tp", m2.tp, m1.tp)}</div>` : ""}</div>
        </div>
        ${n < 10 ? `<div class="infobox" style="margin-top:12px">Con ${n} vueltas las comparaciones son orientativas: una sola vuelta mala mueve mucho las medias.</div>` : ""}
      </section>
      <section class="card glass"><h3>Vuelta a vuelta <small>puntos: cada vuelta · línea: media de las últimas 5 · discontinua: su media</small></h3><div class="chart">${timeChart(m.list, m.tp)}</div>
        <div class="legend"><span><i style="background:var(--good)"></i>Par o mejor</span><span><i style="background:var(--c2)"></i>Sobre el par</span>${basis !== "torneo" ? `<span><i style="background:var(--c3)"></i>${nonT(merged)}</span>` : ""}<span><i style="background:var(--accent)"></i>Media móvil</span></div></section>
      <section class="card glass"><h3>Cómo evoluciona cada estadística <small>flecha: segunda mitad del periodo frente a la primera · línea: media móvil</small></h3><div class="smgrid">${small}</div>
        ${n < 6 ? `<p class="muted" style="font-size:12px;margin:8px 0 0">Con menos de 6 vueltas no se compara primera y segunda mitad.</p>` : ""}</section>
      ${periods.length ? `<section class="card glass"><h3>Por periodo <small>un informe por fila, del más antiguo al más reciente</small></h3>${perTable}</section>` : ""}
      <div class="grid2">
        <section class="card glass"><h3>Fortalezas y prioridades <small>con todo el periodo</small></h3>
          <div class="pd-box g"><h4>Fortalezas</h4>${a.strengths.length ? `<ul>${a.strengths.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Ninguna estadística por encima de la media LPGA todavía.</p>`}</div>
          <div class="pd-box b"><h4>Áreas de mejora</h4>${a.weaknesses.length ? `<ul>${a.weaknesses.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Ninguna claramente por debajo de la media LPGA.</p>`}</div>
          <div class="pd-box a"><h4>Prioridades de entrenamiento</h4>${a.priorities.length ? `<ol style="margin:4px 0;padding-left:20px">${a.priorities.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : `<p class="muted">Mantener el nivel actual.</p>`}</div>
          ${a.drivers.length ? `<h4 class="h4">Qué mueve su score</h4><ul class="why">${a.drivers.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        </section>
        <section class="card glass"><h3>Su posición en el grupo <small>${others.length >= 2 ? `${others.length} jugadoras ${MODES[mode].t} con datos · todos sus informes` : ""}</small></h3>
          ${rankRows ? `<div class="tw"><table><thead><tr><th>Estadística</th><th class="n">Ella</th><th class="n">Puesto</th><th class="n">Media grupo</th><th class="n">Mejor</th><th class="n">LPGA</th></tr></thead><tbody>${rankRows}</tbody></table></div>` : `<p class="muted">Cuando haya informes de más jugadoras ${MODES[mode].t === "NCAA" ? "NCAA" : "nacionales"}, aquí verás en qué puesto está en cada estadística.</p>`}
        </section>
      </div>
      <section class="card glass"><h3>Frente a la LPGA <small>todo el periodo</small></h3>${lpgaTable(m, ["birdiePct", "bogeys", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5", "score"])}</section>
      <div class="grid2">
        <section class="card glass"><h3>Por torneo <small>${m.byEvent.length}</small></h3><div class="tw"><table><thead><tr><th>Torneo</th><th>Inicio</th><th class="n">V.</th><th class="n">+/−</th><th class="n">GIR</th><th class="n">Scr.</th><th class="n">Putts</th></tr></thead><tbody>
          ${m.byEvent.slice().reverse().map(e => `<tr><td>${esc(e.event)}</td><td class="muted">${esc(dShort(e.date))}</td><td class="n">${e.n}</td><td class="n"><b style="color:${e.tp == null || m.tp == null ? "inherit" : e.tp <= m.tp ? "var(--good)" : "var(--bad)"}">${fs(e.tp, 2)}</b></td><td class="n">${f(e.gir, 1)}%</td><td class="n">${f(e.scr, 1)}%</td><td class="n">${f(e.putts, 1)}</td></tr>`).join("")}
        </tbody></table></div><p class="muted" style="font-size:11.5px;margin:6px 0 0">Verde: torneo por debajo de su media; rojo: por encima.</p></section>
        <section class="card glass"><h3>Datos globales <small>${esc(basis === "torneo" ? "vueltas de torneo" : basis === "practica" ? "vueltas de " + nonT(merged).toLowerCase() : "todas las vueltas")}</small></h3>
          <div class="kpis">${KPI("Hoyos jugados", totHoles.toLocaleString("es-ES"), `${allM.n} vueltas en total (todas)`)}${m.birdies != null ? KPI("Birdies", m.birdiesT, `${f(m.birdiePct, 1)}% de los hoyos${m.eagles ? ` · ${m.eagles} eagle${m.eagles > 1 ? "s" : ""}` : ""}`) : ""}${m.bogeys != null ? KPI("Bogeys", m.bogeysT, m.dbl != null ? `${m.dblT} dobles o peor` : "") : ""}${m.bounce != null ? KPI("Bounce back", f(m.bounce, 0) + "%", "birdie tras bogey") : ""}${m.bestRun != null ? KPI("Racha sin bogey", m.bestRun, "hoyos seguidos") : ""}</div>
          <h4 class="h4">Sus 5 mejores vueltas</h4><div class="tw"><table><tbody>${best5.map(r => `<tr><td>${esc(dShort(r.date))}</td><td>${esc(r.event)}${r.rnd ? " · V" + r.rnd : ""}</td><td class="n"><b>${r.score ?? "—"}</b></td><td class="n">${ftp(r.tp)}</td></tr>`).join("")}</tbody></table></div>
          ${m.sg ? `<h4 class="h4">Strokes gained (media)</h4>${hbars([{ l: "Salida", v: m.sg.ott }, { l: "Aproximaciones", v: m.sg.app }, { l: "Juego corto", v: m.sg.arg }, { l: "Putt", v: m.sg.putt }, { l: "Total", v: m.sg.tot }])}` : ""}
        </section>
      </div>`;
  }


  /* mapa de EE. UU. con su universidad: la de la NCAA, o la que tenga apuntada en su cromo (nacionales) */
  async function fillMap(m, p) {
    const box = document.getElementById("pmap"); if (!box || !window.USMAP) return;
    /* nacionales: la foto de su cromo (va detrás del inicio de sesión) en lugar de las iniciales */
    if (m === "nac" && CROM && CROM.fotoOf) CROM.fotoOf(p.id).then(src => { const av = document.querySelector(".card .av.lg"); if (src && av && !av.querySelector("img") && document.body.contains(av)) { av.innerHTML = `<img src="${src}" alt="">`; } }).catch(() => {});
    const uni = m === "ncaa" ? (p.u || p.uni) : (CROM ? await CROM.uniOf(p.id) : "");
    const k = window.USMAP.key(uni);
    if (!k || !document.body.contains(box)) return;
    box.innerHTML = `<div class="pmap-in"><div class="pmap-svg">${window.USMAP.svg(k, { all: m === "ncaa" })}</div><div><div class="eyebrow">${m === "ncaa" ? "Dónde estudia" : "Universidad"}</div><b>${esc(window.USMAP.name(k))}</b>${m === "nac" ? `<div class="muted" style="font-size:12px">Según su cromo</div>` : ""}</div></div>`;
  }
  /* ---------- ficha de jugadora: subida e historial ---------- */
  function renderPlayer(pid, tab) {
    const m = st.mode, p = pById(m, pid);
    if (!p) { location.hash = `#/${m}`; return; }
    const rs = reps(m, pid), ps = pdfReps(m, pid);
    const evo = rs.length >= 2 ? rs.map(r => { const b = E.basisFor(r.data.rounds); const x = E.compute(r.data.rounds, b); return { l: r.period, v: x.tp, n: x.n, b }; }) : null;
    const t = tab === "informes" || (!rs.length && !ps.length) ? "informes" : "dash";
    const head = `
      <section class="card glass">
        <div class="row" style="justify-content:space-between"><a class="btn sm noprint" href="#/${m}">${ICON.back} Jugadoras</a>
          ${rs.length || ps.length ? `<nav class="subnav noprint"><a href="#/${m}/p/${pid}" aria-current="${t === "dash" ? "page" : "false"}">Dashboard personal</a><a href="#/${m}/p/${pid}/informes" aria-current="${t === "informes" ? "page" : "false"}">Informes y subir archivos</a></nav>` : ""}</div>
        <div class="row" style="margin-top:14px">${avatar(p, m, "lg")}<div><h2 style="font-size:22px">${esc(p.n)}</h2>
          <div class="muted">${esc(m === "ncaa" ? `${p.uni}${p.cls ? " · " + p.cls : ""}${p.home ? " · " + p.home : ""}` : `${p.cat}${p.by ? " · nacida en " + p.by : ""}${p.fed ? " · " + p.fed : ""}`)}</div>
          ${rs.length ? `<div class="muted" style="font-size:12.5px">${rs.length} informe${rs.length > 1 ? "s" : ""}${t === "dash" ? " · el dashboard une todos sus informes sin repetir vueltas" : ""}</div>` : ""}</div></div>
        <div id="pmap" class="pmap"></div>
      </section>`;
    if (t === "dash") {
      $app.innerHTML = shell("list", head + (ps.length ? pdfTable(m, p, ps, true) : "") + (rs.length ? playerDash(m, p, rs) : `<section class="card glass"><p class="muted">Todavía no hay Excel con vueltas de ${esc(p.n)}. El dashboard completo sale con sus Excel; los PDF de RFEG Golf Stats se resumen arriba.</p></section>`));
      bindShell();
      document.querySelectorAll("[data-pdb]").forEach(b => b.addEventListener("click", () => { st.pd.basis = b.dataset.pdb; const y = scrollY; renderPlayer(pid, tab); scrollTo(0, y); }));
      document.querySelectorAll("[data-pdr]").forEach(b => b.addEventListener("click", () => { st.pd.range = b.dataset.pdr; const y = scrollY; renderPlayer(pid, tab); scrollTo(0, y); }));
      const pp = document.getElementById("pdprint"); if (pp) pp.addEventListener("click", () => window.print());
      fillMap(m, p);
      return;
    }
    const inner = head + `
      <section class="card glass">
        <h3>Subir estadísticas <small>Excel, CSV o PDF de RFEG Golf Stats · primero ves lo que se ha entendido; no se guarda nada hasta que tú lo confirmas</small></h3>
        <div class="drop" id="drop" tabindex="0" role="button" aria-label="Elegir archivo Excel">
          <b>${ICON.up} Arrastra aquí el Excel o el PDF, o haz clic para elegirlo</b>
          <span class="muted">Sirven los Excel de Circles, GameForge, DECADE, libros de estadísticas… y el PDF «Resumen Estadístico» de rfegolfstats.es (un torneo). Mejor con hoyo a hoyo; si solo trae datos por vuelta, también vale.</span>
          <input type="file" id="file" accept=".xlsx,.xlsm,.xls,.csv,.pdf,application/pdf" hidden>
        </div>
        <div id="prev"></div>
      </section>
      <section class="card glass">
        <h3>Informes <small>${rs.length ? `${rs.length} generado${rs.length > 1 ? "s" : ""}` : "todavía ninguno"}</small></h3>
        ${rs.length ? `<div class="tw"><table><thead><tr><th>Periodo</th><th>Fuente</th><th>Fechas</th><th class="n">Vueltas</th><th class="n">Sobre par</th><th>Subido</th><th></th></tr></thead><tbody>
          ${rs.slice().reverse().map(r => { const b = E.basisFor(r.data.rounds); const x = E.compute(r.data.rounds, b); const all = E.compute(r.data.rounds, "todas");
            return `<tr><td><a href="#/${m}/r/${r.id}">${esc(r.period)}</a>${r.old ? `<div><span class="chip warn" title="Guardado con un lector anterior. Lo que aquel suponía (como el par 72) no se enseña.">Lector anterior</span></div>` : ""}</td><td>${esc(r.source || r.data.source || "Excel")}</td><td>${esc(dRange(all.dateFrom, all.dateTo))}</td><td class="n">${all.n}</td><td class="n">${fs(x.tp, 2)} <span class="muted">(${b === "torneo" ? "torneo" : "todas"})</span></td><td class="muted">${tsDate(r.created)}</td>
              <td><div class="row" style="gap:6px;flex-wrap:nowrap"><a class="btn sm" href="#/${m}/r/${r.id}">Ver</a>${r.old && r.has_file ? `<button class="btn sm pri" data-reread="${r.id}">Volver a leer</button>` : ""}${r.has_file ? `<a class="btn sm" href="/api/reports/${r.id}/file">Excel</a>` : ""}<button class="btn sm" data-ren="${r.id}">Renombrar</button><button class="btn sm danger" data-del="${r.id}">Eliminar</button></div></td></tr>`; }).join("")}
          </tbody></table></div>` : `<p class="muted">Cuando subas su primer Excel, aquí quedará guardado el informe. Cada nuevo Excel genera un informe nuevo con el mismo formato y se suma al dashboard.</p>`}
        ${evo ? `<h3 style="margin-top:18px">Evolución entre informes <small>media sobre el par</small></h3><div class="chart">${lineChart([{ name: p.n, col: "var(--c1)", pts: evo.map(e => ({ x: e.l, y: e.v })) }])}</div>` : ""}
      </section>
      ${ps.length ? pdfTable(m, p, ps) : ""}`;
    $app.innerHTML = shell("list", inner);
    bindShell();
    fillMap(m, p);
    const drop = document.getElementById("drop"), file = document.getElementById("file");
    drop.addEventListener("click", () => file.click());
    drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
    ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", e => { const fl = e.dataTransfer.files[0]; if (fl) handleFile(p, fl); });
    file.addEventListener("change", () => { if (file.files[0]) handleFile(p, file.files[0]); file.value = ""; });
    document.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
      const r = rs.concat(ps).find(x => x.id === b.dataset.del);
      if (!confirm(`¿Eliminar el informe «${r.period}» de ${p.n}? Se borra también del dashboard. No se puede deshacer.`)) return;
      try { await api(`/api/reports/${r.id}`, { method: "DELETE" }); await loadReports(m, true); toast("Informe eliminado"); renderPlayer(pid, "informes"); } catch (e) { if (e.message !== "401") alert(e.message); }
    }));
    document.querySelectorAll("[data-reread]").forEach(b => b.addEventListener("click", async () => {
      const r = rs.find(x => x.id === b.dataset.reread); b.disabled = true;
      try { const res = await fetch(`/api/reports/${r.id}/file`, { credentials: "same-origin" }); if (!res.ok) throw new Error("no se ha podido abrir el Excel guardado"); const buf = await res.arrayBuffer();
        await handleFile(p, new File([buf], r.file_name || "estadisticas.xlsx"), { reread: r }); document.getElementById("prev").scrollIntoView({ block: "start", behavior: "smooth" }); } catch (e) { alert("No se ha podido volver a leer: " + e.message); }
      b.disabled = false;
    }));
    document.querySelectorAll("[data-ren]").forEach(b => b.addEventListener("click", async () => {
      const r = rs.concat(ps).find(x => x.id === b.dataset.ren);
      const n = prompt("Nuevo nombre del periodo:", r.period);
      if (!n || !n.trim() || n.trim() === r.period) return;
      try { await api(`/api/reports/${r.id}`, { method: "PATCH", body: JSON.stringify({ period: n.trim() }) }); await loadReports(m, true); renderPlayer(pid, "informes"); } catch (e) { if (e.message !== "401") alert(e.message); }
    }));
  }

  function suggestPeriod(parsed, mAll) {
    const t = parsed.title || "";
    const i = t.indexOf(" - ");
    if (i > 0 && t.length - i < 80) return t.slice(i + 3).trim();
    if (mAll.dateFrom) {
      const a = new Date(mAll.dateFrom), b = new Date(mAll.dateTo);
      return a.getMonth() === b.getMonth() ? `${MESL[a.getMonth()]} ${a.getFullYear()}` : `${MESL[a.getMonth()]}–${MESL[b.getMonth()]} ${b.getFullYear()}`;
    }
    return parsed.fileName.replace(/\.[^.]+$/, "");
  }
  function toB64(buf) {
    const b = new Uint8Array(buf); let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }

  /* ---------- subir un archivo: se lee en el navegador, se enseña lo entendido y no se guarda nada hasta confirmarlo ---------- */
  const roster = () => ["ncaa", "nac"].flatMap(md => players(md).map(q => ({ n: q.n, q, md })));
  const boxErr = (prev, msg, extra = "") => { prev.innerHTML = `<div class="badbox" style="margin-top:12px"><b>No se ha guardado nada.</b> ${esc(msg)}${extra}</div>`; };
  const pls = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  async function handleFile(p, file, o = {}) {
    const prev = document.getElementById("prev");
    prev.innerHTML = `<p class="muted" style="margin-top:12px" role="status">Leyendo «${esc(file.name)}»…</p>`;
    if (file.size > 6e6) return boxErr(prev, `El archivo pesa ${f(file.size / 1e6, 1)} MB y el máximo es 6 MB.`);
    if (!file.size) return boxErr(prev, "El archivo está vacío.");
    let buf; try { buf = await file.arrayBuffer(); } catch (e) { return boxErr(prev, "No se ha podido abrir el archivo."); }
    const b = new Uint8Array(buf.slice(0, 5)), isPdf = String.fromCharCode(...b) === "%PDF-";
    if (isPdf) return handlePdf(p, file, buf);
    if (/\.pdf$/i.test(file.name)) return boxErr(prev, "El archivo se llama .pdf pero no es un PDF. Descárgalo otra vez.");
    if (!/\.(xlsx|xlsm|xls|xlsb|csv|txt|tsv|ods)$/i.test(file.name) && !(b[0] === 0x50 && b[1] === 0x4b) && !(b[0] === 0xd0 && b[1] === 0xcf)) return boxErr(prev, "Solo se leen Excel (.xlsx, .xls), CSV y el PDF de RFEG Golf Stats.");
    let wb; try { wb = E.readBook(XLSX, buf, file.name); }
    catch (e) { return boxErr(prev, /password|encrypt/i.test(e.message) ? "El Excel tiene contraseña. Guárdalo sin contraseña y vuelve a subirlo." : "El Excel está dañado o no es un Excel. Ábrelo, guárdalo de nuevo como .xlsx y vuelve a subirlo."); }
    try { await loadReports(st.mode); } catch (e) { if (e.message === "401") return; }
    if (!document.body.contains(prev)) return;
    /* columnas elegidas a mano en Excel anteriores: si llega uno con las mismas columnas, se lee igual */
    const knownMaps = (st.reports[st.mode] || []).map(r => r.data && r.data.colmap).filter(c => c && c.manual && c.sig).reverse();
    const U = { p, file, buf, wb, mode: st.mode, reread: o.reread || null, x: { fix: {} }, per: o.reread ? o.reread.period : null, dup: o.reread ? "sub" : null, conf: false,
      base: { calendar: ((J.res || {})[`${st.mode}:${p.id}`] || []).map(e => ({ n: e.n, a: e.a, b: e.b, par: e.par })), knownMaps, player: p.n, today: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10) } };
    showParsed(U);
  }
  function mapAgain(U, inspect, why, cur) { showMapper(document.getElementById("prev"), inspect, why, cur, cm => { U.x = { fix: {}, pick: U.x.pick, dateOrder: U.x.dateOrder, colmap: cm }; showParsed(U); }); }
  function readFail(U, e) {
    const prev = document.getElementById("prev"), ins = e.inspect || [];
    if (e.code === "PLAYERS") {
      prev.innerHTML = `<div class="warnbox" style="margin-top:12px"><b>Este Excel trae varias jugadoras y ninguna es claramente ${esc(U.p.n)}.</b><p style="margin:6px 0 10px">Si una de ellas es ${esc(first(U.p.n))} con el nombre escrito de otra forma, elígela. Solo se leerán sus filas.</p>
        <div class="row" style="gap:8px">${e.players.slice(0, 30).map((n, i) => `<button class="btn sm" data-pk="${i}">${esc(n)}</button>`).join("")}<button class="btn sm" data-pk="x">Ninguna: cancelar</button></div></div>`;
      prev.querySelectorAll("[data-pk]").forEach(b => b.addEventListener("click", () => { if (b.dataset.pk === "x") { prev.innerHTML = ""; return; } U.x.pick = e.players[+b.dataset.pk]; showParsed(U); }));
      return;
    }
    if (U.x.colmap) return mapAgain(U, ins, `Con esas columnas no sale ninguna vuelta: ${e.message}`, U.x.colmap);
    if (!ins.length || e.code === "EMPTY") return boxErr(prev, e.message);
    if (e.code !== "NOT_GOLF" && e.code !== "NEEDS_MAP") { console.error(e); }
    boxErr(prev, e.code === "NOT_GOLF" || e.code === "NEEDS_MAP" ? e.message : "No he sabido leer este Excel.", `<div class="row" style="margin-top:10px;gap:8px"><button class="btn sm" id="pvMap">Sí es de golf: decir qué es cada columna</button></div>`);
    document.getElementById("pvMap").addEventListener("click", () => mapAgain(U, ins, null, null));
  }
  const TYPES = [["", "Sin indicar"], ["Torneo", "Torneo"], ["Práctica", "Entrenamiento"], ["Clasificación", "Clasificación"]];
  const VAL = (v, d = 0, u = "") => (v == null ? `<span class="pv-no" title="No viene en el Excel o no está claro">—</span>` : f(v, d) + u);
  /* informes suyos que traen las mismas vueltas que este archivo */
  function overlaps(U, parsed) {
    return reps(U.mode, U.p.id).filter(r => !U.reread || r.id !== U.reread.id).map(r => {
      const O = r.data.rounds || [], same = [], changed = [];
      parsed.rounds.forEach(n => { const h = O.map(o => [o, E.compareRound(o, n)]).filter(x => x[1]); if (!h.length) return; (h.some(x => x[1] === "same") ? same : changed).push([h[0][0], n]); });
      return { r, same, changed, all: O.every(o => parsed.rounds.some(n => E.compareRound(o, n))) };
    }).filter(o => o.same.length || o.changed.length);
  }
  const block = (cls, icon, title, items, empty, open) => (cls === "rv" && !items.length) ? block("ok", "✓", "Nada que revisar", items, empty, false) : `<details class="pv-b ${cls}" ${open ? "open" : ""}><summary><i aria-hidden="true">${icon}</i><b>${title}</b><span class="pv-n">${items.length}</span></summary>${items.length ? `<ul>${items.map(w => `<li>${esc(w)}</li>`).join("")}</ul>` : `<p class="muted">${empty}</p>`}</details>`;
  const whoBox = (w, p, what) => {
    if (w.s === "full") return `<div class="pv-who ok"><b>✓ Es de ${esc(p.n)}.</b> Su nombre está en el ${what}.</div>`;
    const md = w.q && w.q.md, t = w.s === "other" ? `Este ${what} parece de ${esc(w.found)}${md ? ` (${MODES[md].t})` : ""}, no de ${esc(p.n)}.` : w.s === "partial" ? `El nombre del ${what} coincide solo en parte con ${esc(p.n)}. Podría ser otra jugadora con un apellido igual.` : `El ${what} no dice de quién es.`;
    return `<div class="pv-who ${w.s === "other" ? "bad" : "warn"}"><b>${t}</b><label class="pv-ck"><input type="checkbox" id="conf"> Lo he comprobado: es de ${esc(p.n)}</label></div>`;
  };
  function showParsed(U) {
    const prev = document.getElementById("prev"), p = U.p; if (!prev) return;
    let parsed; try { parsed = E.parseWorkbook(XLSX, U.wb, U.file.name, { ...U.base, ...U.x }); } catch (e) { return readFail(U, e); }
    const mAll = E.compute(parsed.rounds, "todas"), cm = () => mapAgain(U, parsed.inspect, null, parsed.colmap);
    if (!mAll.n) {
      boxErr(prev, parsed.rounds.length ? `He leído ${pls(parsed.rounds.length, "vuelta", "vueltas")}, pero ninguna completa de 18 hoyos, y el informe se hace con vueltas de 18.` : "No sale ninguna vuelta.", `<ul>${parsed.review.concat(parsed.drop).slice(0, 8).map(w => `<li>${esc(w)}</li>`).join("")}</ul><div class="row" style="margin-top:10px"><button class="btn sm" id="pvMap">Corregir columnas</button></div>`);
      document.getElementById("pvMap").addEventListener("click", cm); return;
    }
    const chk = E.checkSummary(parsed, mAll), review = parsed.review.concat(chk), ok = parsed.info.slice(), drop = parsed.drop;
    if (chk.checked && !chk.length) ok.push(`El resumen del Excel coincide con lo recalculado (${pls(chk.checked, "cifra comprobada", "cifras comprobadas")}).`);
    else if (!chk.checked) ok.push("El Excel no trae un resumen con el que comparar: no hay forma de comprobar el total.");
    const b64 = U.buf.byteLength <= 1.0e6 ? toB64(U.buf) : null;
    if (!b64) review.push("El archivo pesa más de 1 MB: se guardan sus datos, pero no una copia del Excel original.");
    const w = E.whose(p.n, parsed, roster().filter(r => !(r.q.id === p.id && r.md === U.mode))), ov = overlaps(U, parsed), subs = ov.filter(o => o.all), chg = ov.flatMap(o => o.changed);
    const need = parsed.groups.filter(g => Object.values(g.need).some(Boolean)), needK = ["name", "type", "par", "fw"].filter(k => need.some(g => g.need[k]));
    const LN = { name: "Torneo", type: "Tipo", par: "Par del campo", fw: "Calles por vuelta" }, fx = (g, k) => esc(((U.x.fix[g.id] || {})[k]) ?? "");
    const field = (g, k) => !g.need[k] ? `<span class="muted">—</span>` : k === "type" ? `<select class="inp sm" data-fx="type" data-g="${esc(g.id)}" aria-label="Tipo">${TYPES.map(([v, l]) => `<option value="${v}" ${((U.x.fix[g.id] || {}).type || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select>`
      : `<input class="inp sm" data-fx="${k === "name" ? "event" : k}" data-g="${esc(g.id)}" aria-label="${LN[k]}" ${k === "name" ? `maxlength="80" placeholder="Nombre del torneo"` : `type="number" inputmode="numeric" min="${k === "par" ? 54 : 1}" max="${k === "par" ? 78 : 18}" placeholder="${k === "par" ? "Ej.: 72" : "Ej.: 14"}"`} value="${fx(g, k === "name" ? "event" : k)}">`
      + (g.sugg && g.sugg[k === "name" ? "event" : k] && !fx(g, k === "name" ? "event" : k) ? `<button class="pv-sg" data-sg="${k === "name" ? "event" : k}" data-g="${esc(g.id)}" data-v="${esc(g.sugg[k === "name" ? "event" : k])}">¿Es «${esc(g.sugg[k === "name" ? "event" : k])}»? Usar</button>` : "");
    const R = parsed.rounds;
    const row = r => { const m = E.compute([{ ...r, complete: true }], "todas"), l = m.n ? m.list[0] : {}; const t = r.tp != null ? r.tp : r.score != null && r.par != null ? r.score - r.par : null;
      return `<tr class="${r.complete ? "" : "pv-inc"}"><td>${r.date ? esc(dShort(r.date)) + (r.approxDate ? "*" : "") : VAL(null)}</td><td>${r.event ? esc(r.event) : r.course ? `<span class="muted">${esc(r.course)}</span>` : VAL(null)}${r.rnd ? ` · V${r.rnd}` : ""}</td><td>${r.type ? esc(r.type) : VAL(null)}</td><td class="n">${VAL(r.nHoles)}</td><td class="n"><b>${VAL(r.score)}</b></td><td class="n">${t == null ? VAL(null) : ftp(t)}</td><td class="n">${VAL(l.birdies)}</td><td class="n">${VAL(l.gir, l.gir % 1 ? 1 : 0)}</td><td class="n">${VAL(l.fir, 0, "%")}</td><td class="n">${VAL(l.putts)}</td></tr>`; };
    const act = document.activeElement, keep = act && act.dataset && act.dataset.fx ? [act.dataset.fx, act.dataset.g] : null;
    prev.innerHTML = `
      <div class="pv" style="margin-top:16px">
        <div class="pv-top"><div><div class="eyebrow">Vista previa · todavía no se ha guardado nada</div>
          <h3 style="margin:2px 0 4px;font-size:19px">${U.reread ? `Volver a leer «${esc(U.reread.period)}»` : esc(U.file.name)}</h3>
          <div class="muted">${pls(mAll.n, "vuelta completa", "vueltas completas")}${R.length > mAll.n ? ` y ${pls(R.length - mAll.n, "que no entra en las medias de score", "que no entran en las medias de score")}` : ""} · ${esc(dRange(mAll.dateFrom, mAll.dateTo))} · ${esc(parsed.source)}</div></div>
          <div class="pv-big"><b>${mAll.score != null ? f(mAll.score, 2) : fs(mAll.tp, 2)}</b><span>${mAll.score != null ? "golpes de media" : "sobre el par"}${mAll.tp != null && mAll.score != null ? ` · ${fs(mAll.tp, 2)}` : ""}</span></div></div>
        ${whoBox(w, p, "Excel")}
        ${block("rv", "!", "Necesita revisión", review, "Nada: no hay ningún dato dudoso.", review.length)}
        ${parsed.dateAsk || U.x.dateOrder ? `<div class="pv-ask"><b>¿Cómo están escritas las fechas en este Excel?</b><div class="seg" role="group" aria-label="Orden de las fechas"><button data-do="dmy" aria-pressed="${U.x.dateOrder === "dmy"}">Día / mes / año</button><button data-do="mdy" aria-pressed="${U.x.dateOrder === "mdy"}">Mes / día / año</button><button data-do="" aria-pressed="${!U.x.dateOrder}">No lo sé: dejarlas vacías</button></div></div>` : ""}
        ${need.length ? `<div class="pv-ask"><b>Lo que falta en el Excel. Complétalo solo si lo sabes seguro.</b><p class="muted">Es opcional: lo que dejes vacío se queda vacío.</p>
          ${needK.includes("type") && need.filter(g => g.need.type).length > 1 ? `<div class="row" style="margin:0 0 10px;gap:8px"><span>Todas son de</span><select class="inp sm" style="width:auto" data-fx="type" data-g="*" aria-label="Tipo de todas las vueltas">${TYPES.map(([v, l]) => `<option value="${v}" ${((U.x.fix["*"] || {}).type || "") === v ? "selected" : ""}>${v ? l.toLowerCase() : "elegir…"}</option>`).join("")}</select></div>` : ""}
          <details ${need.length <= 6 ? "open" : ""}><summary class="muted">${need.length > 6 ? `Ver los ${need.length} grupos de vueltas` : "Vueltas con datos que faltan"}</summary><div class="pv-need">${need.map(g => `<div class="pv-g"><div class="pv-gt"><b>${g.event ? esc(g.event) : g.a ? esc(dRange(g.a, g.b)) : "Sin fecha"}</b><span class="muted">${pls(g.n, "vuelta", "vueltas")}${g.event && g.a ? " · " + esc(dRange(g.a, g.b)) : ""}${g.course && !g.event ? " · " + esc(g.course) : ""}</span></div>${needK.filter(k => g.need[k]).map(k => `<label class="pv-f"><span>${LN[k]}</span>${field(g, k)}</label>`).join("")}</div>`).join("")}</div></details></div>` : ""}
        ${block("ok", "✓", "Se ha entendido", ok, "", !review.length)}
        ${block("dr", "–", "Se ha descartado", drop, "Nada: se ha usado todo el Excel.", drop.length && drop.length <= 3)}
        <details class="pv-b tb" ${R.length <= 12 ? "open" : ""}><summary><i aria-hidden="true">≡</i><b>Las vueltas, tal como se van a guardar</b><span class="pv-n">${R.length}</span></summary>
          <div class="tw"><table><thead><tr><th>Fecha</th><th>Torneo o campo</th><th>Tipo</th><th class="n">Hoyos</th><th class="n">Golpes</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">GIR</th><th class="n">Calles</th><th class="n">Putts</th></tr></thead><tbody>${R.slice().sort((a, b) => (a.date || "9").localeCompare(b.date || "9")).map(row).join("")}</tbody></table></div>
          <p class="muted" style="font-size:12px">«—» = no viene en el Excel o no está claro. En gris, vueltas que no entran en las medias de score.${R.some(r => r.approxDate) ? " * Primer día del torneo." : ""}</p></details>
        ${parsed.colmap ? `<div class="pv-cols"><span class="muted">Columnas usadas: ${esc(mapSummary(parsed))}</span><button class="btn sm" id="fixcols">Corregir columnas</button></div>` : ""}
        ${ov.length ? `<div class="pv-ask" id="pvdup"><b>${esc(first(p.n))} ya tiene ${pls(ov.reduce((a, o) => a + o.same.length + o.changed.length, 0), "vuelta", "vueltas")} de este Excel guardada${ov.reduce((a, o) => a + o.same.length + o.changed.length, 0) > 1 ? "s" : ""} en ${ov.map(o => `«${esc(o.r.period)}»`).join(", ")}.</b>
          ${chg.length ? `<ul>${chg.slice(0, 6).map(([a, b]) => `<li>${esc(E.labelR(b))}: antes ${esc(sTxt(a))}, ahora ${esc(sTxt(b))}.</li>`).join("")}${chg.length > 6 ? `<li>y ${chg.length - 6} más con cambios.</li>` : ""}</ul>` : ""}
          ${subs.length ? `<label class="pv-rd"><input type="radio" name="dup" value="sub" ${U.dup === "sub" ? "checked" : ""}><span><b>Sustituir ${subs.length > 1 ? "esos informes" : `«${esc(subs[0].r.period)}»`} por este</b><small>Este Excel ya trae todas ${subs.length > 1 ? "sus" : "las"} vueltas${ov.length > subs.length ? ` de ${subs.map(o => `«${esc(o.r.period)}»`).join(", ")}` : ""}. El informe anterior se borra.</small></span></label>` : ""}
          <label class="pv-rd"><input type="radio" name="dup" value="add" ${U.dup === "add" ? "checked" : ""}><span><b>Guardar este además del otro</b><small>Las vueltas repetidas se cuentan una sola vez${chg.length ? ", con los datos de este Excel, que es el último" : ""}.</small></span></label></div>` : ""}
        <div class="pv-save">
          <div class="fld" style="margin:0;flex:1;min-width:220px"><label for="per">Nombre del informe</label><input class="inp" id="per" maxlength="80" value="${esc(U.per ?? suggestPeriod(parsed, mAll))}"></div>
          <button class="btn pri" id="save">${U.reread ? "Guardar esta lectura" : "Guardar informe"}</button><button class="btn" id="cancel">Cancelar</button>
          <p class="err" id="pverr" role="alert"></p>
        </div>
      </div>`;
    const $ = q => prev.querySelector(q), again = () => { const y = scrollY; showParsed(U); scrollTo(0, y); };
    if (keep) { const e = [...prev.querySelectorAll("[data-fx]")].find(x => x.dataset.fx === keep[0] && x.dataset.g === keep[1]); if (e) e.focus(); }
    const setFx = (g, k, v) => { U.x.fix[g] = { ...(U.x.fix[g] || {}), [k]: v }; };
    prev.querySelectorAll("[data-fx]").forEach(e => e.addEventListener("change", () => { const k = e.dataset.fx, v = e.value.trim();
      if (v && k === "par" && !(+v >= 54 && +v <= 78)) { toast("El par de 18 hoyos va de 54 a 78", 3500); e.value = ""; return; }
      if (v && k === "fw" && !(Number.isInteger(+v) && +v >= 1 && +v <= 18)) { toast("Las calles de una vuelta van de 1 a 18", 3500); e.value = ""; return; }
      setFx(e.dataset.g, k, v); setTimeout(again, 0); }));
    prev.querySelectorAll("[data-sg]").forEach(b => b.addEventListener("click", ev => { ev.preventDefault(); setFx(b.dataset.g, b.dataset.sg, b.dataset.v); again(); }));
    prev.querySelectorAll("[data-do]").forEach(b => b.addEventListener("click", () => { U.x.dateOrder = b.dataset.do || undefined; U.x.fix = {}; again(); }));
    prev.querySelectorAll('[name="dup"]').forEach(r => r.addEventListener("change", () => (U.dup = r.value)));
    $("#per").addEventListener("input", e => (U.per = e.target.value));
    const cf = $("#conf"); if (cf) { cf.checked = U.conf; cf.addEventListener("change", () => (U.conf = cf.checked)); }
    $("#cancel").addEventListener("click", () => (prev.innerHTML = ""));
    if ($("#fixcols")) $("#fixcols").addEventListener("click", cm);
    $("#save").addEventListener("click", async () => {
      const per = $("#per").value.trim(), er = (t, el) => { $("#pverr").textContent = t; if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus && el.focus({ preventScroll: true }); } };
      if (!per) return er("Ponle un nombre al informe.", $("#per"));
      if (cf && !cf.checked) return er(`Antes de guardar, marca la casilla de arriba: confirma que el Excel es de ${p.n}.`, cf);
      if (ov.length && !(U.dup === "add" || (U.dup === "sub" && subs.length))) return er("Elige si este Excel sustituye al anterior o se guarda además.", $('[name="dup"]'));
      const btn = $("#save"), lbl = btn.textContent; btn.disabled = true; btn.textContent = "Guardando…"; er("");
      const clean = t => t.replace(/\s*(Puedes escribir[^.]*abajo|Escríbelo abajo)\./g, "").replace(/: dime abajo cómo se lee\./, ".").replace(/ Mientras no lo indiques, no cuentan? como torneo\./, " No cuentan como torneo.").replace(/ Si alguna hace falta, pulsa «Corregir columnas»\./, "");
      const replaces = (U.reread ? [U.reread.id] : []).concat(ov.length && U.dup === "sub" ? subs.map(o => o.r.id) : []);
      try {
        const res = await api("/api/reports", { method: "POST", body: JSON.stringify({
          mode: U.mode, pid: p.id, period: per, source: parsed.source, file_name: U.file.name, file_b64: b64, replaces, warnings: review.concat(drop).map(clean),
          data: { v: E.PARSER, rounds: parsed.rounds, title: parsed.title, fileName: U.file.name, source: parsed.source, info: parsed.info, sheets: parsed.sheets, extras: parsed.extras || [], sgRef: parsed.sgRef || null, roundsOnly: !!parsed.roundsOnly, colmap: parsed.colmap || null },
        }) });
        await loadReports(U.mode, true); toast(replaces.length ? "Informe guardado y el anterior sustituido" : "Informe guardado"); location.hash = `#/${U.mode}/r/${res.id}`;
      } catch (e) { if (e.message !== "401") { er("No se ha podido guardar: " + (e.message === "Failed to fetch" ? "no hay conexión. Prueba otra vez." : e.message)); btn.disabled = false; btn.textContent = lbl; } }
    });
  }

  /* ---------- PDF de RFEG Golf Stats: misma vista previa ---------- */
  async function handlePdf(p, file, buf) {
    const prev = document.getElementById("prev"), mode = st.mode;
    if (!window.RFEG) return boxErr(prev, "No se ha cargado el lector de PDF. Recarga la página.");
    let D; try { D = await RFEG.parse(buf); } catch (e) { if (!e.code) console.error(e); return boxErr(prev, e.code ? e.message : "No se ha podido leer el PDF. Recarga la página y prueba otra vez."); }
    try { await loadReports(mode); } catch (e) { if (e.message === "401") return; }
    if (!document.body.contains(prev)) return;
    const S = D.sum, meta = D.meta || {}, w = E.whose(p.n, { players: meta.player ? [meta.player] : [], title: null, fileName: file.name }, roster().filter(r => !(r.q.id === p.id && r.md === mode)));
    const dup = pdfReps(mode, p.id).filter(r => r.data.meta && E.norm(r.data.meta.event) === E.norm(meta.event) && E.norm(r.data.meta.round) === E.norm(meta.round)), b64 = buf.byteLength <= 1.0e6 ? toB64(buf) : null;
    if (!b64) D.review.push("El PDF pesa más de 1 MB: se guardan sus datos, pero no una copia del archivo.");
    const kp = (k, l, d, u) => `<tr><td>${l}</td><td class="n"><b>${VAL(S[k] && S[k].res, d, u)}</b></td><td class="n">${VAL(S[k] && S[k].ref, d, u)}</td><td class="n">${VAL(S[k] && S[k].temp, d, u)}</td></tr>`;
    prev.innerHTML = `
      <div class="pv" style="margin-top:16px">
        <div class="pv-top"><div><div class="eyebrow">Vista previa · todavía no se ha guardado nada</div><h3 style="margin:2px 0 4px;font-size:19px">${esc(meta.event || file.name)}</h3>
          <div class="muted">${S.n ? pls(S.n, "vuelta", "vueltas") : "Número de vueltas sin indicar"}${meta.round ? ` · vuelta ${esc(meta.round)}` : ""} · RFEG Golf Stats${meta.player ? ` · ${esc(meta.player)}` : ""}</div></div>
          <div class="pv-big"><b>${S.score ? f(S.score.res, 2) : "—"}</b><span>score medio</span></div></div>
        ${whoBox(w, p, "PDF")}
        ${block("rv", "!", "Necesita revisión", D.review, "Nada: no hay ningún dato dudoso.", D.review.length)}
        ${block("ok", "✓", "Se ha entendido", D.info, "", true)}
        ${block("dr", "–", "Se ha descartado", D.drop, "Nada: se ha usado todo el PDF.", false)}
        <details class="pv-b tb" open><summary><i aria-hidden="true">≡</i><b>Las cifras principales, tal como se van a guardar</b></summary><div class="tw"><table><thead><tr><th></th><th class="n">Torneo</th><th class="n">Referencia</th><th class="n">Su temporada</th></tr></thead><tbody>
          ${kp("score", "Score medio", 2, "")}${kp("p3", "Pares 3", 2, "")}${kp("p4", "Pares 4", 2, "")}${kp("p5", "Pares 5", 2, "")}${kp("fir", "Calles", 1, "%")}${kp("gir", "Greenes en regulación", 1, "%")}${kp("ud", "Up & down", 1, "%")}${kp("scr", "Scrambling", 1, "%")}${kp("putts", "Putts por vuelta", 1, "")}${kp("3p", "Greenes a 3 putts", 2, "")}${kp("pen", "Penalidades", 2, "")}${kp("sgp", "Strokes gained putt", 2, "")}</tbody></table></div></details>
        ${dup.length ? `<div class="pv-ask"><b>Este torneo ya está guardado («${esc(dup[0].period)}»).</b><label class="pv-rd"><input type="radio" name="dup" value="sub"><span><b>Sustituirlo por este</b><small>El resumen anterior se borra.</small></span></label><label class="pv-rd"><input type="radio" name="dup" value="add"><span><b>Guardar los dos</b></span></label></div>` : ""}
        <div class="pv-save"><div class="fld" style="margin:0;flex:1;min-width:220px"><label for="per">Nombre del informe</label><input class="inp" id="per" maxlength="80" value="${esc(meta.event || "")}" placeholder="Nombre del torneo"></div>
          <button class="btn pri" id="save">Guardar resumen</button><button class="btn" id="cancel">Cancelar</button><p class="err" id="pverr" role="alert"></p></div>
      </div>`;
    const $ = q => prev.querySelector(q);
    $("#cancel").addEventListener("click", () => (prev.innerHTML = ""));
    $("#save").addEventListener("click", async () => {
      const er = t => ($("#pverr").textContent = t), per = $("#per").value.trim(), cf = $("#conf"), dv = ($('[name="dup"]:checked') || {}).value;
      if (!per) return er("Ponle un nombre al informe.");
      if (cf && !cf.checked) return er(`Antes de guardar, marca la casilla de arriba: confirma que el PDF es de ${p.n}.`);
      if (dup.length && !dv) return er("Elige si este PDF sustituye al anterior o se guardan los dos.");
      const btn = $("#save"); btn.disabled = true; btn.textContent = "Guardando…"; er("");
      try {
        const res = await api("/api/reports", { method: "POST", body: JSON.stringify({ mode, pid: p.id, period: per, source: "RFEG Golf Stats", file_name: file.name, file_b64: b64, replaces: dv === "sub" ? dup.map(r => r.id) : [], warnings: D.review.concat(D.drop).map(t => t.replace(/ Escríbelo abajo\./, "")),
          data: { v: E.PARSER, kind: "rfeg", meta, sections: D.sections, sum: S, fileName: file.name, source: "RFEG Golf Stats" } }) });
        await loadReports(mode, true); toast("Resumen guardado"); location.hash = `#/${mode}/r/${res.id}`;
      } catch (e) { if (e.message !== "401") { er("No se ha podido guardar: " + (e.message === "Failed to fetch" ? "no hay conexión. Prueba otra vez." : e.message)); btn.disabled = false; btn.textContent = "Guardar resumen"; } }
    });
  }

  /* ---------- resúmenes en PDF de RFEG Golf Stats (rfegolfstats.es) ---------- */
  const PK = [["score", "Score medio", 2, ""], ["fir", "Calles", 1, "%"], ["gir", "Greenes", 1, "%"], ["putts", "Putts/vuelta", 1, ""], ["ud", "Up & down", 1, "%"], ["scr", "Scrambling", 1, "%"], ["3p", "3 putts/vuelta", 2, ""], ["sgp", "SG putt/día", 2, ""]];
  const LOWK = new Set(["score", "putts", "3p", "pen", "p3", "p4", "p5"]);
  const pfmt = (x, d, u) => x == null ? "—" : f(x, d) + u;
  function pdfCmp(k, x, against) {
    const o = x && x[against]; if (!x || x.res == null || o == null) return "";
    const d = x.res - o; if (Math.abs(d) < 1e-9) return `<span class="muted">(igual)</span>`;
    const good = LOWK.has(k) ? d < 0 : d > 0;
    return `<span class="${good ? "good" : "bad"}">${d > 0 ? "+" : "−"}${f(Math.abs(d), k === "score" || k === "3p" || k === "sgp" ? 2 : 1)}</span>`;
  }
  function pdfTable(m, p, ps, compact) {
    const rows = ps.slice().reverse();
    return `<section class="card glass"><h3>Resúmenes de torneo · RFEG Golf Stats <small>${ps.length} PDF · medias de cada torneo comparadas con su temporada</small></h3>
      <div class="tw"><table><thead><tr><th>Torneo</th><th class="n">Vueltas</th>${PK.map(([, l]) => `<th class="n">${l}</th>`).join("")}<th></th></tr></thead><tbody>
      ${rows.map(r => { const S = r.data.sum || {}; return `<tr><td><a href="#/${m}/r/${r.id}">${esc(r.period)}</a>${r.data.meta && r.data.meta.hcp ? ` <span class="muted">· hcp ${esc(r.data.meta.hcp)}</span>` : ""}</td><td class="n">${S.n ?? "—"}</td>
        ${PK.map(([k, , d, u]) => `<td class="n"><b>${pfmt(S[k] && S[k].res, d, u)}</b>${S[k] && S[k].temp != null ? `<br><small>${pdfCmp(k, S[k], "temp")} <span class="muted">vs temp.</span></small>` : ""}</td>`).join("")}
        <td><div class="row" style="gap:6px;flex-wrap:nowrap"><a class="btn sm" href="#/${m}/r/${r.id}">Ver</a>${!compact ? `${r.has_file ? `<a class="btn sm" href="/api/reports/${r.id}/file" target="_blank" rel="noopener">PDF</a>` : ""}<button class="btn sm" data-ren="${r.id}">Renombrar</button><button class="btn sm danger" data-del="${r.id}">Eliminar</button>` : ""}</div></td></tr>`; }).join("")}
      </tbody></table></div>
      <p class="muted" style="font-size:11.5px;margin:6px 0 0">«vs temp.»: diferencia con su media de la temporada según la propia aplicación (verde, mejor; rojo, peor). Estos PDF son medias de un torneo: no se mezclan con las vueltas de los Excel.</p></section>`;
  }
  /* valores y etiquetas del PDF de RFEG Golf Stats, en formato español y con mayúscula inicial */
  const pv = v => v == null ? "" : String(v).replace(/(\d)\.(\d)/g, "$1,$2").replace(/\s+%/g, "%").replace(/\s*\/\s*/g, " / ");
  const lab = l => { const t = String(l || "").trim(); if (/^Score 1\/2$/i.test(t)) return "Score medio"; return t.charAt(0).toUpperCase() + t.slice(1).replace(/\bPutts\b/g, "putts").replace(/^Conversion/, "Conversión"); };
  const tcol = g => /^Temp/i.test(String((g.cols || [])[2] || "")); /* la flecha solo donde la 3.ª columna es la media de la temporada */
  function renderPdfReport(m, rep) {
    const p = pById(m, rep.pid) || { id: rep.pid, n: rep.pid }, D = rep.data, S = D.sum || {}, meta = D.meta || {};
    document.title = `${p.n} · ${rep.period}`;
    const cell = (sec, g, r) => {
      const res = RFEG.num(r.v[0]), ref = RFEG.num(r.v[1]), tmp = RFEG.num(r.v[2]);
      const bR = RFEG.better(sec, g.title, r.l, res, ref), bT = RFEG.better(sec, g.title, r.l, res, tmp);
      const cls = bR > 0 ? "good" : bR < 0 ? "bad" : "";
      return `<tr><td class="pd-l">${esc(lab(r.l))}</td><td class="n"><b class="${cls}">${esc(pv(r.v[0]) || "—")}</b>${bT && tmp != null && tcol(g) ? `<small class="muted pd-t" title="Frente a su media de la temporada">${bT > 0 ? "▲" : "▼"}</small>` : ""}</td>${g.cols.slice(1).map((c, i) => `<td class="n${/^Muestra/i.test(c) ? " pd-mu" : ""}">${esc(pv(r.v[i + 1]) || "")}</td>`).join("")}</tr>`;
    };
    const secs = (D.sections || []).map(sec => `<section class="card glass"><h3>${esc(sec.name)}</h3>${sec.groups.filter(g => g.rows.some(r => r.v.some(Boolean))).map(g => `
      <h4 class="h4">${esc(g.title)}</h4><div class="tw"><table class="pd-tab"><thead><tr><th></th>${g.cols.map((c, i) => `<th class="n${/^Muestra/i.test(c) ? " pd-mu" : ""}">${esc(c.replace("Str.Gained/S.G.Temp.", "SG / SG temp.").replace(/\.$/, ""))}</th>`).join("")}</tr></thead>
      <tbody>${g.rows.filter(r => r.v.slice(0, 3).some(Boolean)).map(r => cell(sec.name, g, r)).join("")}</tbody></table></div>`).join("")}</section>`).join("");
    const k = (key, l, d, u, s) => S[key] ? KPI(l, pfmt(S[key].res, d, u), `${S[key].ref != null ? `ref. ${pfmt(S[key].ref, d, u)} ${pdfCmp(key, S[key], "ref")} · ` : ""}${S[key].temp != null ? `temp. ${pfmt(S[key].temp, d, u)} ${pdfCmp(key, S[key], "temp")}` : s || ""}`) : "";
    $app.innerHTML = shell("list", `
      <div class="row noprint" style="justify-content:space-between"><a class="btn sm" href="#/${m}/p/${rep.pid}">${ICON.back} ${esc(p.n)}</a>
        <div class="row">${rep.has_file ? `<a class="btn" href="/api/reports/${rep.id}/file" target="_blank" rel="noopener">${ICON.pdf} PDF original</a>` : ""}<button class="btn" id="pdprint2">Imprimir</button></div></div>
      <section class="card glass"><div class="eyebrow">Resumen estadístico · RFEG Golf Stats</div><h2>${esc(rep.period)}</h2>
        <div class="muted">${esc(p.n)}${meta.hcp ? ` · hándicap ${esc(meta.hcp)}` : ""}${S.n ? ` · ${S.n} vueltas` : ""} · subido el ${tsDate(rep.created)}</div>
        <div class="kpis" style="margin-top:14px">${k("score", "Score medio", 2, "")}${k("fir", "Calles cogidas", 1, "%")}${k("gir", "Greenes en regulación", 1, "%")}${k("putts", "Putts por vuelta", 1, "")}${k("ud", "Up & down", 1, "%")}${k("sgp", "Strokes gained putt", 2, "", "por día")}</div>
        <p class="muted" style="font-size:12px;margin:10px 0 0">«Ref.» es la referencia que pone la aplicación y «Temp.» su media de la temporada. El resultado va en verde si es mejor que la referencia y en rojo si es peor; la flecha ▲/▼ dice si mejora o empeora su media de la temporada.</p></section>
      ${secs}`);
    bindShell();
    document.getElementById("pdprint2").addEventListener("click", () => window.print());
  }
  /* ---------- elegir columnas a mano (cuando el Excel no se reconoce solo, o para corregir) ---------- */
  const MAPF = {
    holes: [["hole", "Hoyo (1-18)", 1], ["par", "Par del hoyo", 1], ["score", "Golpes en el hoyo", 1], ["date", "Fecha de la vuelta"], ["event", "Torneo"], ["course", "Campo"], ["round", "Número de vuelta"], ["type", "Tipo (torneo / práctica)"], ["putts", "Putts"], ["gir", "Green en regulación (sí/no)"], ["fw", "Calle acertada (sí/no)"], ["pen", "Penalidades"]],
    rounds: [["date", "Fecha", 1], ["score", "Golpes de la vuelta", 2], ["topar", "Resultado respecto al par (+2, −1…)", 2], ["par", "Par del campo"], ["holes", "Número de hoyos (9 o 18)"], ["event", "Torneo"], ["rnd", "Número de vuelta"], ["course", "Campo"], ["type", "Tipo (torneo / práctica / clasificación)"], ["putts", "Putts"], ["gir", "Greenes (número o %)"], ["fw", "Calles (número o %)"], ["fwN", "Cuántas calles había"], ["scr", "Scrambling / up & down (%)"], ["birdies", "Birdies"], ["bogeys", "Bogeys"], ["dbl", "Dobles bogey o peor"], ["onep", "1-putts"], ["threep", "3-putts"], ["pen", "Penalidades"]],
  };
  function mapSummary(parsed) {
    const cm = parsed.colmap, sh = (parsed.inspect || []).find(s => s.n === cm.sheet), nm = j => (sh && sh.cols[j] ? sh.cols[j].name : "col. " + (j + 1));
    return (MAPF[cm.kind] || []).filter(([k]) => cm.cols[k] != null && cm.cols[k] >= 0).map(([k, l]) => `${l.split(" (")[0]} = «${nm(cm.cols[k])}»`).join(" · ");
  }
  function showMapper(prev, inspect, why, cur, apply) {
    if (!inspect || !inspect.length) { prev.innerHTML = `<div class="badbox" style="margin-top:12px">${esc(why || "")} El Excel no tiene ninguna hoja con datos en forma de tabla.</div>`; return; }
    let sheet = cur && inspect.some(s => s.n === cur.sheet) ? cur.sheet : (inspect.find(s => Object.keys(s.guess.rounds).length >= 2) || inspect.reduce((a, b) => (b.rows > a.rows ? b : a))).n;
    let kind = cur ? cur.kind : null;
    const draw = () => {
      const S = inspect.find(s => s.n === sheet);
      if (!kind) kind = S.guess.holes && S.guess.holes.hole != null && S.guess.holes.par != null ? "holes" : "rounds";
      const pre = cur && cur.sheet === sheet && cur.kind === kind ? cur.cols : S.guess[kind] || {};
      const opt = (k) => `<option value="-1">— no está en el Excel —</option>` + S.cols.map(c => `<option value="${c.j}" ${pre[k] === c.j ? "selected" : ""}>${esc(c.name)}${c.ex.length ? ` · ej.: ${esc(c.ex.join(", "))}` : ""}</option>`).join("");
      prev.innerHTML = `<div class="mapbox" style="margin-top:14px">
        <h3 style="margin:0 0 4px">Dime qué es cada columna</h3>
        <p class="muted" style="margin:0 0 10px">${why ? esc(why) + " " : ""}Elige la columna de cada dato. La próxima vez que llegue un Excel con esta misma estructura se leerá solo.</p>
        <div class="filters">
          <div class="fld"><label for="mpS">Pestaña del Excel</label><select class="inp sm" id="mpS">${inspect.map(s => `<option ${s.n === sheet ? "selected" : ""}>${esc(s.n)}</option>`).join("")}</select></div>
          <div class="fld"><label for="mpK">Cómo vienen los datos</label><select class="inp sm" id="mpK"><option value="rounds" ${kind === "rounds" ? "selected" : ""}>Una fila por vuelta</option><option value="holes" ${kind === "holes" ? "selected" : ""}>Una fila por hoyo</option></select></div>
          <div class="muted" style="align-self:flex-end;font-size:12px">${S.rows} filas con datos</div>
        </div>
        <div class="mapgrid">${MAPF[kind].map(([k, l, req]) => `<div class="fld"><label for="mp_${k}">${esc(l)}${req === 1 ? " *" : req === 2 ? " **" : ""}</label><select class="inp sm" id="mp_${k}" data-mk="${k}">${opt(k)}</select></div>`).join("")}</div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">* Obligatorio. ${kind === "rounds" ? "** Hace falta uno de los dos: golpes o resultado respecto al par." : ""} Lo que no esté, déjalo en «no está»: no se inventa.</p>
        <div class="row" style="margin-top:12px;gap:8px"><button class="btn pri" id="mpGo">Leer con estas columnas</button><button class="btn" id="mpX">Cancelar</button></div>
      </div>`;
      prev.querySelector("#mpS").addEventListener("change", e => { sheet = e.target.value; kind = null; cur = null; draw(); });
      prev.querySelector("#mpK").addEventListener("change", e => { kind = e.target.value; draw(); });
      prev.querySelector("#mpX").addEventListener("click", () => (prev.innerHTML = ""));
      prev.querySelector("#mpGo").addEventListener("click", () => {
        const cols = {}; prev.querySelectorAll("[data-mk]").forEach(s => { const v = +s.value; if (v >= 0) cols[s.dataset.mk] = v; });
        const vals = Object.values(cols); if (new Set(vals).size !== vals.length) { toast("Has elegido la misma columna para dos datos", 3500); return; }
        const miss = MAPF[kind].filter(([k, , r]) => r === 1 && cols[k] == null).map(([, l]) => l);
        if (kind === "rounds" && cols.score == null && cols.topar == null) miss.push("golpes o resultado respecto al par");
        if (miss.length) { toast("Falta: " + miss.join(", "), 4000); return; }
        apply({ kind, sheet, head: S.head, cols });
      });
    };
    draw();
    prev.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  /* ---------- gráficos (SVG) ---------- */
  function niceRange(lo, hi, pad = 0.08) { if (lo === hi) { lo -= 1; hi += 1; } const d = hi - lo; return [lo - d * pad, hi + d * pad]; }
  function roundBars(list) {
    list = list.filter(r => r.tp != null);
    if (!list.length) return `<p class="muted">Sin el par del campo no se puede dibujar el resultado de cada vuelta.</p>`;
    const W = 760, H = 230, L = 34, R = 10, T = 14, B = 52;
    const vals = list.map(r => r.tp);
    const [lo, hi] = niceRange(Math.min(0, ...vals), Math.max(0, ...vals), 0.12);
    const y = v => T + (H - T - B) * (hi - v) / (hi - lo);
    const bw = (W - L - R) / list.length;
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Score sobre el par por vuelta">`;
    const step = Math.max(1, Math.ceil((hi - lo) / 6));
    for (let v = Math.ceil(lo); v <= hi; v += step) s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line2)" stroke-width="${v === 0 ? 1.4 : 0.6}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v > 0 ? "+" + v : v}</text>`;
    list.forEach((r, i) => {
      const x = L + i * bw + bw * 0.15, w = bw * 0.7, y0 = y(0), y1 = y(r.tp);
      const col = r.type !== "Torneo" ? "var(--c3)" : r.tp <= 0 ? "var(--good)" : "var(--c2)";
      s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(1.5, Math.abs(y1 - y0))}" rx="3" fill="${col}" opacity=".85"><title>${esc(`${dShort(r.date)} · ${r.event}${r.rnd ? " V" + r.rnd : ""} · ${sTxt(r)}`)}</title></rect>`;
      s += `<text x="${x + w / 2}" y="${(r.tp < 0 ? y1 + 12 : y1 - 4)}" text-anchor="middle" style="font-weight:600;fill:var(--fg)">${r.score ?? ftp(r.tp)}</text>`;
      if (list.length <= 26) s += `<text transform="translate(${x + w / 2},${H - B + 12}) rotate(40)" style="font-size:9.5px">${esc(r.date ? dShort(r.date).replace(/ \d\d$/, "") : "")}${r.rnd ? " V" + r.rnd : ""}</text>`;
    });
    return s + "</svg>";
  }
  /* barras horizontales: valor de la jugadora frente a la media y a la mejor de la LPGA */
  function lpgaTable(m, keys) {
    const rows = keys.filter(k => m[k] != null && E.METRICS[k].lpga).map(k => {
      const M = E.METRICS[k], L = E.LPGA[M.lpga];
      const vals = [m[k], L.best, L.avg, L.p60];
      let lo = Math.min(...vals), hi = Math.max(...vals); const d = (hi - lo) || 1; lo -= d * 0.15; hi += d * 0.15;
      const px = v => (100 * (v - lo)) / (hi - lo);
      const z = E.lpgaZ(k, m[k]);
      const cls = z >= 0 ? "good" : z >= -0.25 ? "" : "bad";
      return `<tr><td>${esc(M.l)}</td><td class="n"><b>${f(m[k], M.d)}${M.u}</b></td><td class="n">${f(L.avg, M.d)}${M.u}</td><td class="n">${f(L.best, M.d)}${M.u}</td>
        <td style="width:34%"><div class="bar"><i style="left:${px(L.avg)}%;background:var(--fg3)" title="Media LPGA"></i><i style="left:${px(L.best)}%;background:var(--good)" title="Mejor LPGA"></i><i style="left:calc(${px(m[k])}% - 4px);width:9px;height:9px;top:-0.5px;border-radius:50%;background:var(--${cls === "bad" ? "bad" : cls === "good" ? "good" : "accent"})" title="Jugadora"></i></div></td>
        <td><span class="chip ${cls}">${z >= 1 ? "Nivel top LPGA" : z >= 0 ? "Mejor que la media" : z >= -0.25 ? "En la media" : z >= -1 ? "Por debajo" : "Muy por debajo"}</span></td></tr>`;
    }).join("");
    return `<div class="tw"><table><thead><tr><th>Estadística</th><th class="n">Jugadora</th><th class="n">Media LPGA</th><th class="n">Mejor LPGA</th><th>Posición <span style="font-weight:500;text-transform:none;letter-spacing:0">(● jugadora · | media · <span style="color:var(--good)">|</span> mejor)</span></th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function radar(series, keys) {
    const W = 420, H = 380, cx = W / 2, cy = 190, R = 140, n = keys.length;
    const clamp = z => Math.max(-2, Math.min(1.5, z == null ? -2 : z));
    const rad = z => R * (clamp(z) + 2) / 3.5;
    const pt = (i, r) => [cx + r * Math.sin((2 * Math.PI * i) / n), cy - r * Math.cos((2 * Math.PI * i) / n)];
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Radar frente a la LPGA">`;
    [[-1, "−1"], [0, "Media LPGA"], [1, "Mejor LPGA"]].forEach(([z, l]) => { const poly = keys.map((_, i) => pt(i, rad(z)).join(",")).join(" "); s += `<polygon points="${poly}" fill="none" stroke="${z === 1 ? "var(--good)" : "var(--line2)"}" stroke-dasharray="${z === 0 ? "0" : "3 3"}" stroke-width="${z === 0 ? 1.4 : 1}"/>`; });
    keys.forEach((k, i) => { const [x, y] = pt(i, R + 18); const [x0, y0] = pt(i, R); s += `<line x1="${cx}" y1="${cy}" x2="${x0}" y2="${y0}" stroke="var(--line)"/><text x="${x}" y="${y + 4}" text-anchor="${Math.abs(x - cx) < 10 ? "middle" : x > cx ? "start" : "end"}" style="font-size:10.5px;font-weight:600">${esc(E.METRICS[k].s)}</text>`; });
    series.forEach(se => {
      const poly = keys.map((k, i) => pt(i, rad(E.lpgaZ(k, se.m[k]))).join(",")).join(" ");
      s += `<polygon points="${poly}" fill="${se.col}" fill-opacity=".14" stroke="${se.col}" stroke-width="2"><title>${esc(se.name)}</title></polygon>`;
      keys.forEach((k, i) => { const [x, y] = pt(i, rad(E.lpgaZ(k, se.m[k]))); s += `<circle cx="${x}" cy="${y}" r="3" fill="${se.col}"><title>${esc(`${se.name} · ${E.METRICS[k].l}: ${f(se.m[k], E.METRICS[k].d)}${E.METRICS[k].u}`)}</title></circle>`; });
    });
    return s + "</svg>";
  }
  function scatter(pts, xk, yk) {
    if (!pts.length) return `<p class="muted">Sin datos para este gráfico.</p>`;
    const W = 520, H = 340, L = 44, R = 16, T = 14, B = 40;
    const xs = pts.map(p => p.x).concat([E.LPGA[E.METRICS[xk].lpga].avg]), ys = pts.map(p => p.y).concat([E.LPGA[E.METRICS[yk].lpga].avg]);
    const [x0, x1] = niceRange(Math.min(...xs), Math.max(...xs), 0.15), [y0, y1] = niceRange(Math.min(...ys), Math.max(...ys), 0.15);
    const X = v => L + (W - L - R) * (v - x0) / (x1 - x0), Y = v => T + (H - T - B) * (y1 - v) / (y1 - y0);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de dispersión">`;
    for (let i = 0; i <= 5; i++) { const vx = x0 + (x1 - x0) * i / 5, vy = y0 + (y1 - y0) * i / 5; s += `<text x="${X(vx)}" y="${H - B + 16}" text-anchor="middle">${f(vx, 0)}</text><text x="${L - 6}" y="${Y(vy) + 4}" text-anchor="end">${f(vy, 0)}</text><line x1="${L}" x2="${W - R}" y1="${Y(vy)}" y2="${Y(vy)}" stroke="var(--line)"/>`; }
    const lx = E.LPGA[E.METRICS[xk].lpga].avg, ly = E.LPGA[E.METRICS[yk].lpga].avg;
    s += `<line x1="${X(lx)}" x2="${X(lx)}" y1="${T}" y2="${H - B}" stroke="var(--fg3)" stroke-dasharray="4 3"/><line x1="${L}" x2="${W - R}" y1="${Y(ly)}" y2="${Y(ly)}" stroke="var(--fg3)" stroke-dasharray="4 3"/><text x="${X(lx) + 4}" y="${T + 10}" style="font-size:10px">media LPGA</text>`;
    s += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" style="font-weight:600">${esc(E.METRICS[xk].l)} (%)</text><text transform="translate(12,${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" style="font-weight:600">${esc(E.METRICS[yk].l)} (%)</text>`;
    pts.forEach(p => { const r = Math.max(5, Math.min(14, 3 + Math.sqrt(p.n) * 1.6)); s += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${r}" fill="${p.col}" fill-opacity=".75" stroke="#fff" stroke-width="1.2"><title>${esc(`${p.name}: ${f(p.x)}% / ${f(p.y)}% (${p.n} vueltas)`)}</title></circle><text x="${X(p.x) + r + 3}" y="${Y(p.y) + 4}" style="font-weight:600;fill:var(--fg)">${esc(first(p.name))}</text>`; });
    return s + "</svg>";
  }
  function groupBars(cats, series, ref, d = 2, zero = false) {
    const W = 560, H = 250, L = 40, R = 10, T = 16, B = 34;
    const all = series.flatMap(s => s.vals).concat(ref || []).filter(v => v != null && isFinite(v));
    if (!all.length) return `<p class="muted">Sin datos para este gráfico.</p>`;
    let [lo, hi] = niceRange(Math.min(...all), Math.max(...all), 0.25);
    if (zero) lo = 0;
    const Y = v => T + (H - T - B) * (hi - v) / (hi - lo);
    const gw = (W - L - R) / cats.length, bw = Math.min(34, (gw * 0.78) / (series.length + (ref ? 1 : 0)));
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${f(v, d)}</text>`; }
    cats.forEach((c, ci) => {
      const gx = L + ci * gw + (gw - bw * (series.length + (ref ? 1 : 0))) / 2;
      const draw = (v, j, col, nm) => { if (v == null) return; s += `<rect x="${gx + j * bw}" y="${Y(v)}" width="${bw - 3}" height="${H - B - Y(v)}" rx="3" fill="${col}" opacity=".85"><title>${esc(`${nm} · ${c}: ${f(v, d)}`)}</title></rect><text x="${gx + j * bw + (bw - 3) / 2}" y="${Y(v) - 4}" text-anchor="middle" style="font-size:9.5px;fill:var(--fg)">${f(v, d)}</text>`; };
      series.forEach((se, j) => draw(se.vals[ci], j, se.col, se.name));
      if (ref) draw(ref[ci], series.length, "var(--fg3)", "Media LPGA");
      s += `<text x="${L + ci * gw + gw / 2}" y="${H - 12}" text-anchor="middle" style="font-weight:600">${esc(c)}</text>`;
    });
    return s + "</svg>";
  }
  function lineChart(series) {
    const W = 620, H = 220, L = 40, R = 16, T = 14, B = 36;
    const labels = [...new Set(series.flatMap(s => s.pts.map(p => p.x)))];
    const ys = series.flatMap(s => s.pts.map(p => p.y)).filter(v => v != null && isFinite(v));
    if (!ys.length) return `<p class="muted">Sin datos para este gráfico.</p>`;
    const [lo, hi] = niceRange(Math.min(...ys), Math.max(...ys), 0.2);
    const X = i => L + (labels.length === 1 ? (W - L - R) / 2 : (W - L - R) * i / (labels.length - 1)), Y = v => T + (H - T - B) * (hi - v) / (hi - lo);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; s += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${fs(v, 1)}</text>`; }
    labels.forEach((l, i) => (s += `<text x="${X(i)}" y="${H - 12}" text-anchor="middle" style="font-size:10px">${esc(l.length > 22 ? l.slice(0, 21) + "…" : l)}</text>`));
    series.forEach(se => {
      const pts = se.pts.filter(p => p.y != null).map(p => [X(labels.indexOf(p.x)), Y(p.y), p]);
      s += `<polyline points="${pts.map(p => p[0] + "," + p[1]).join(" ")}" fill="none" stroke="${se.col}" stroke-width="2.2"/>`;
      pts.forEach(([x, y, p]) => (s += `<circle cx="${x}" cy="${y}" r="4" fill="${se.col}"><title>${esc(`${se.name} · ${p.x}: ${fs(p.y, 2)}`)}</title></circle>`));
    });
    return s + "</svg>";
  }
  function hbars(items, d = 2, unit = "") {
    const max = Math.max(...items.map(i => Math.abs(i.v)), 0.01);
    return `<div style="display:flex;flex-direction:column;gap:7px">${items.map(i => `<div style="display:grid;grid-template-columns:150px 1fr 60px;gap:10px;align-items:center;font-size:12.5px"><span>${esc(i.l)}</span>
      <span style="position:relative;height:12px;background:var(--line);border-radius:6px"><span style="position:absolute;top:0;bottom:0;${i.v >= 0 ? "left:50%" : `right:50%`};width:${(Math.abs(i.v) / max) * 50}%;background:${i.v >= 0 ? "var(--good)" : "var(--bad)"};border-radius:6px"></span><span style="position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:var(--fg3)"></span></span>
      <b style="text-align:right;font-variant-numeric:tabular-nums">${fs(i.v, d)}${unit}</b></div>`).join("")}</div>`;
  }

  /* ---------- informe individual ---------- */
  const KPI = (l, v, s) => `<div class="kpi"><div class="l">${esc(l)}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ""}</div>`;
  function reportHTML(mode, p, rep, basis) {
    const rounds = rep.data.rounds, SGREF = rep.data.sgRef || (rep.data.source === "Circles" ? "la referencia «Female Pro Ready» de Circles" : null);
    const mAll = E.compute(rounds, "todas"), mT = E.compute(rounds, "torneo"), mP = E.compute(rounds, "practica");
    const m = E.compute(rounds, basis);
    const a = E.analysis(m, { first: first(p.n), sgRef: SGREF });
    const NT = nonT(rounds), bLabel = basis === "torneo" ? "vueltas de torneo" : basis === "practica" ? `vueltas de ${NT.toLowerCase()}` : "todas las vueltas";
    const sub = mode === "ncaa" ? `${p.uni}${p.cls ? " · " + p.cls : ""}` : `${p.cat}${p.by ? " · " + p.by : ""}${p.fed ? " · " + p.fed : ""}`;
    const pi = m.parInfo;
    const L = E.LPGA;
    const bw = m.bw;
    const sec = [];
    sec.push(`<div class="rh"><div class="row">${avatar(p, mode, "lg")}<div><h1>${esc(p.n)}</h1><div class="meta">${esc(sub)} · Informe de estadísticas</div><div class="meta"><b>${esc(rep.period)}</b> · ${esc(dRange(mAll.dateFrom, mAll.dateTo))} · Fuente: ${esc(rep.source || rep.data.source)}</div></div></div>
      <div style="text-align:right"><div class="chip acc">Base: ${m.n} ${esc(bLabel)}</div>${m.n < E.SMALL_N ? `<div style="margin-top:6px"><span class="chip warn">Muestra pequeña</span></div>` : ""}</div></div>`);
    sec.push(`<div class="kpis">
      ${KPI("Score medio", f(m.score, 2), m.tp != null ? `${fs(m.tp, 2)} sobre el par` : "sin el par de todas las vueltas")}
      ${KPI("Mejor vuelta", m.best.score ?? ftp(m.best.tp), `${m.best.tp != null ? ftp(m.best.tp) + " · " : ""}${esc(m.best.event)}${m.best.rnd ? " V" + m.best.rnd : ""}`)}
      ${KPI("Birdies o mejor / vuelta", f(m.birdies, 2), `${f(m.birdiePct, 1)}% de los hoyos`)}
      ${KPI("Bogeys / vuelta", f(m.bogeys, 2), `${f(m.dbl, 2)} dobles o peor`)}
      ${KPI("Greenes en regulación", f(m.gir, 1) + "%", m.gir != null ? `${m.girC[0]} de ${m.girC[1]}` : "no viene en el Excel")}
      ${KPI("Calles", f(m.fir, 1) + "%", m.fir == null ? "sin dato" : m.firC ? `${m.firC[0]} de ${m.firC[1]}` : "media de sus vueltas")}
      ${KPI("Scrambling", f(m.scr, 1) + "%", m.scr == null ? "sin dato" : m.scrC ? `${Math.round(m.scrC[0])} de ${m.scrC[1]}` : "media de sus vueltas")}
      ${KPI("Putts / vuelta", f(m.putts, 1), m.threep != null ? `${f(m.threep, 2)} 3-putts` : "")}
    </div>`);
    sec.push(`<h2>Resumen</h2>${a.summary.map((x, i) => `<p${i ? "" : ' class="lead"'}>${esc(x)}</p>`).join("")}`);
    sec.push(`<div class="cols3" style="margin-top:12px">
      <div class="box g"><h4>Fortalezas</h4>${a.strengths.length ? `<ul>${a.strengths.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Ninguna estadística por encima de la media LPGA todavía.</p>`}</div>
      <div class="box b"><h4>Áreas de mejora</h4>${a.weaknesses.length ? `<ul>${a.weaknesses.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Ninguna estadística claramente por debajo de la media LPGA.</p>`}</div>
      <div class="box a"><h4>Prioridades de entrenamiento</h4>${a.priorities.length ? `<ol style="margin:4px 0;padding-left:20px">${a.priorities.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : `<p class="muted">Mantener el nivel actual.</p>`}<p class="muted" style="font-size:11.5px;margin:6px 0 0">Orientativo: sale de comparar sus números con la LPGA y de lo que más mueve su score.</p></div>
    </div>`);
    sec.push(`<h2>Comparación con la LPGA 2026</h2>${lpgaTable(m, ["birdiePct", "bogeys", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5", "score"])}<p class="muted" style="font-size:11.5px">Referencia: temporada LPGA 2026 (lpga.com, 18 nov 2026). Es el listón profesional; en golf universitario o júnior lo normal es estar por debajo en varias estadísticas.</p>`);
    sec.push(`<h2>Vuelta a vuelta</h2><div class="chart">${roundBars(m.list)}</div><div class="legend"><span><i style="background:var(--good)"></i>Par o mejor</span><span><i style="background:var(--c2)"></i>Sobre el par</span>${basis === "todas" && mP.n ? `<span><i style="background:var(--c3)"></i>${nonT(rep.data.rounds)}</span>` : ""}</div>
      <div class="tw" style="margin-top:10px"><table><thead><tr><th>Fecha</th><th>Torneo / campo</th><th>Tipo</th><th class="n">Golpes</th><th class="n">Par</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">Bogeys</th><th class="n">Dobles+</th><th class="n">GIR</th><th class="n">Calles</th><th class="n">Scr.</th><th class="n">Putts</th>${m.sg ? `<th class="n">SG total</th>` : ""}</tr></thead><tbody>
      ${m.list.map(r => `<tr><td>${esc(dShort(r.date))}${r.approx ? "*" : ""}</td><td>${esc(r.event)}${r.rnd ? " · V" + r.rnd : ""}</td><td>${r.type !== "Torneo" ? `<span class="chip">${esc(tLab(r))}</span>` : "Torneo"}</td><td class="n"><b>${r.score ?? "—"}</b></td><td class="n">${r.par ?? "—"}</td><td class="n">${ftp(r.tp)}</td><td class="n">${r.birdies ?? "—"}</td><td class="n">${r.bogeys ?? "—"}</td><td class="n">${r.dbl ?? "—"}</td><td class="n">${r.gir == null ? "—" : f(r.gir, r.gir % 1 ? 1 : 0)}</td><td class="n">${r.fir == null ? "—" : f(r.fir, 0) + "%"}</td><td class="n">${r.scr == null ? "—" : f(r.scr, 0) + "%"}</td><td class="n">${r.putts ?? "—"}</td>${m.sg ? `<td class="n">${r.sg ? fs(r.sg.tot, 2) : "—"}</td>` : ""}</tr>`).join("")}
      </tbody></table></div>${m.list.some(r => r.approx) ? `<p class="muted" style="font-size:11.5px">* Fecha aproximada: el Excel solo da las fechas del torneo.</p>` : ""}`);
    /* solo filas con dato real: lo que el Excel no trae no se enseña */
    const gp = [
      ["Con green en regulación: birdie o mejor", m.girBird, v => `${f(v, 1)}%`], ["Con green en regulación: bogey o peor", m.girBog, v => `${f(v, 1)}%`],
      ["Sin green: salva el par (scrambling)", m.scr, v => `${f(v, 1)}%`], ["Sin green: bogey o peor", m.noGirBog, v => `${f(v, 1)}%`],
      ["Putts por green en regulación", m.puttsGir, v => f(v, 2)], ["1-putts por vuelta", m.onep, v => f(v, 1)], ["3-putts por vuelta", m.threep, v => f(v, 2)],
      ["Bounce back (birdie tras bogey o peor)", m.bounce, v => `${f(v, 1)}% <span class="muted">(${m.bounceC[0]}/${m.bounceC[1]})</span>`],
      ["Ida / vuelta (media sobre el par)", m.front != null && m.back != null ? 1 : null, () => `${fs(m.front, 2)} / ${fs(m.back, 2)}`],
      [`Penalidades${rep.data.source === "Libro de estadísticas" ? " y recuperaciones" : ""} por vuelta`, m.pen, v => `${f(v, 2)} <span class="muted">(${m.penT})</span>`],
      ["Racha más larga sin bogey (hoyos)", m.bestRun, v => String(v)],
    ].filter(x => x[1] != null && isFinite(x[1]));
    const parBlock = pi[3].n || pi[4].n || pi[5].n ? `<div><h2>Por tipo de hoyo</h2><div class="chart">${groupBars(["Par 3", "Par 4", "Par 5"], [{ name: first(p.n), col: "var(--c1)", vals: [m.par3, m.par4, m.par5] }], [L.par3.avg, L.par4.avg, L.par5.avg])}</div><div class="legend"><span><i style="background:var(--c1)"></i>${esc(first(p.n))}</span><span><i style="background:var(--fg3)"></i>Media LPGA</span></div>
        <div class="tw"><table><thead><tr><th>Hoyos</th><th class="n">Jugados</th><th class="n">Media</th><th class="n">Birdie o mejor</th><th class="n">Bogey o peor</th></tr></thead><tbody>${[3, 4, 5].map(k => `<tr><td>Par ${k}</td><td class="n">${pi[k].n}</td><td class="n">${f(pi[k].avg, 2)}</td><td class="n">${f(pi[k].birdie, 1)}%</td><td class="n">${f(pi[k].bogey, 1)}%</td></tr>`).join("")}</tbody></table></div></div>` : "";
    if (parBlock || gp.length) sec.push(`<div class="cols">${parBlock}${gp.length ? `<div><h2>Greenes y putt</h2><div class="tw"><table><tbody>${gp.map(([l, v, fm]) => `<tr><td>${l}</td><td class="n"><b>${fm(v)}</b></td></tr>`).join("")}</tbody></table></div></div>` : ""}</div>`);
    if (m.byEvent.length > 1) sec.push(`<h2>Por ${basis === "practica" ? "campo" : "torneo"}</h2><div class="tw"><table><thead><tr><th>${basis === "practica" ? "Campo" : "Torneo"}</th><th>Inicio</th><th class="n">Vueltas</th><th class="n">Score</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">Bogeys</th><th class="n">GIR</th><th class="n">Scr.</th><th class="n">Putts</th></tr></thead><tbody>
      ${m.byEvent.map(e => `<tr><td>${esc(e.event)}</td><td>${esc(dShort(e.date))}</td><td class="n">${e.n}</td><td class="n"><b>${f(e.score, 2)}</b></td><td class="n">${fs(e.tp, 2)}</td><td class="n">${f(e.birdies, 2)}</td><td class="n">${f(e.bogeys, 2)}</td><td class="n">${f(e.gir, 1)}%</td><td class="n">${f(e.scr, 1)}%</td><td class="n">${f(e.putts, 1)}</td></tr>`).join("")}</tbody></table></div>`);
    if (mT.n && mP.n) sec.push(`<h2>Torneo contra ${NT.toLowerCase()}</h2><div class="tw"><table><thead><tr><th></th><th class="n">Vueltas</th><th class="n">Score</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">Bogeys</th><th class="n">GIR</th><th class="n">Calles</th><th class="n">Scr.</th><th class="n">Putts</th>${mT.sg ? `<th class="n">SG total</th>` : ""}</tr></thead><tbody>
      ${[["Torneo", mT], [NT, mP]].map(([l, x]) => `<tr><td><b>${l}</b></td><td class="n">${x.n}</td><td class="n">${f(x.score, 2)}</td><td class="n">${fs(x.tp, 2)}</td><td class="n">${f(x.birdies, 2)}</td><td class="n">${f(x.bogeys, 2)}</td><td class="n">${f(x.gir, 1)}%</td><td class="n">${f(x.fir, 1)}%</td><td class="n">${f(x.scr, 1)}%</td><td class="n">${f(x.putts, 1)}</td>${mT.sg ? `<td class="n">${x.sg ? fs(x.sg.tot, 2) : "—"}</td>` : ""}</tr>`).join("")}</tbody></table></div>
      ${mT.tp == null || mP.tp == null ? "" : `<p>${mT.tp < mP.tp ? `Juega mejor en torneo que en ${NT.toLowerCase()} (${fs(mT.tp - mP.tp, 2)} golpes por vuelta): compite bien.` : mT.tp - mP.tp > 1.5 ? `Pierde ${f(mT.tp - mP.tp, 2)} golpes por vuelta en torneo respecto a ${NT.toLowerCase() === "práctica" ? "la práctica" : "la " + NT.toLowerCase()}: conviene trabajar la gestión de la presión y la rutina.` : `Su nivel en torneo y en ${NT.toLowerCase()} es parecido (${fs(mT.tp - mP.tp, 2)} golpes por vuelta).`}</p>`}`);
    if (a.drivers.length || a.bw.length) sec.push(`<h2>Qué mueve su score</h2>${a.drivers.length ? `<p>Relación de cada estadística con su score en estas ${m.n} vueltas (r² = parte de la variación del score que se mueve con ella; es una relación, no una causa):</p><ul>${a.drivers.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${a.bw.map(x => `<p>${esc(x)}</p>`).join("")}`);
    if (bw) sec.push(`<div class="tw"><table><thead><tr><th>Mejores contra peores</th><th class="n">${bw.k} mejores</th><th class="n">${bw.k} peores</th><th class="n">Diferencia</th></tr></thead><tbody>
      ${[["Golpes", "score", 2], ["Sobre el par", "tp", 2], ["Birdies", "birdies", 2], ["Bogeys", "bogeys", 2], ["Dobles o peor", "dbl", 2], ["GIR %", "gir", 1], ["Calles %", "fir", 1], ["Scrambling %", "scr", 1], ["Putts", "putts", 1], ["3-putts", "threep", 2], ["Penalidades", "pen", 2]].map(([l, k, d]) => `<tr><td>${l}</td><td class="n">${f(bw.best[k], d)}</td><td class="n">${f(bw.worst[k], d)}</td><td class="n">${bw.best[k] != null && bw.worst[k] != null ? fs(bw.worst[k] - bw.best[k], d) : "—"}</td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="font-size:11.5px">Mejores: ${esc(bw.best.names.join(", "))}. Peores: ${esc(bw.worst.names.join(", "))}.</p>`);
    /* bloques extra según lo que traiga el Excel */
    if (m.sg) sec.push(`<h2>Strokes gained <span class="muted" style="font-weight:500">· frente a ${esc(rep.data.sgRef || "la referencia «Female Pro Ready» de Circles")} (0 = esa referencia)</span></h2>
      <div class="cols"><div>${hbars([{ l: "Salida", v: m.sg.ott }, { l: "Aproximaciones", v: m.sg.app }, { l: "Juego corto", v: m.sg.arg }, { l: "Putt", v: m.sg.putt }, { l: "Total", v: m.sg.tot }])}</div>
      <div><p>Media de ${m.sg.n} vueltas. ${(() => { const c = [["la salida", m.sg.ott], ["las aproximaciones", m.sg.app], ["el juego corto", m.sg.arg], ["el putt", m.sg.putt]].filter(x => x[1] != null).sort((x, y) => x[1] - y[1]); return `La categoría que más golpes le cuesta es ${c[0][0]} (${fs(c[0][1], 2)} por vuelta) y la que más le da, ${c[c.length - 1][0]} (${fs(c[c.length - 1][1], 2)}).`; })()}</p>${mT.n && mP.n && mT.sg && mP.sg ? `<p>En torneo: ${fs(mT.sg.tot, 2)} por vuelta; en práctica: ${fs(mP.sg.tot, 2)}.</p>` : ""}</div></div>`);
    if (m.prox) sec.push(`<h2>Distancia al hoyo con green en regulación</h2><p>Primer putt a ${f(m.prox.avg, 1)} pies de media (mediana ${f(m.prox.median, 0)} pies) en ${m.prox.n} greenes en regulación.</p>
      <div class="tw"><table><thead><tr><th>Distancia del primer putt</th><th class="n">Greenes</th><th class="n">1 putt o menos</th><th class="n">3-putts</th><th class="n">Putts de media</th></tr></thead><tbody>${m.prox.bands.map(([l, b]) => `<tr><td>${l}</td><td class="n">${b.n}</td><td class="n">${b.n ? `${b.onePutt} (${f((100 * b.onePutt) / b.n, 0)}%)` : "—"}</td><td class="n">${b.threeP}</td><td class="n">${f(b.avgPutts, 2)}</td></tr>`).join("")}</tbody></table></div>`);
    if (m.bands) sec.push(`<h2>Distancia al hoyo con green en regulación</h2><p>${m.bands.n} greenes en regulación clasificados por la distancia a la que quedó la bola.</p>
      <div class="tw"><table><thead><tr><th>Distancia</th><th class="n">Greenes</th><th class="n">% de sus GIR</th><th class="n">Birdie o mejor</th><th class="n">Bogey o peor</th></tr></thead><tbody>${m.bands.rows.map(b => `<tr><td>${b.l}</td><td class="n">${b.n}</td><td class="n">${f(b.pct, 0)}%</td><td class="n">${b.n ? f(b.bird, 0) + "%" : "—"}</td><td class="n">${b.n ? f(b.bog, 0) + "%" : "—"}</td></tr>`).join("")}</tbody></table></div>`);
    if (m.codes) {
      const c = m.codes, pc = x => x.n ? `${f((100 * x.ok) / x.n, 1)}% <span class="muted">(${x.ok}/${x.n})</span>` : "—";
      const dist = (d, lab) => d.n ? `<tr><td>${lab}</td><td class="n">${d.n}</td>${[4, 3, 2, 1, 0].map(k => `<td class="n">${d[k]}</td>`).join("")}</tr>` : "";
      sec.push(`<h2>Intención, decisiones y calidad de golpe <span class="muted" style="font-weight:500">· códigos del libro de estadísticas</span></h2>
        <div class="cols"><div class="tw"><table><tbody>
          <tr><td>Salidas con intención (código 3-4)</td><td class="n"><b>${pc(c.teeIntent)}</b></td></tr>
          <tr><td>Salidas en calle / objetivo (código 2-4)</td><td class="n"><b>${pc(c.teeOnTarget)}</b></td></tr>
          <tr><td>Aproximaciones con intención</td><td class="n"><b>${pc(c.appIntent)}</b></td></tr>
          <tr><td>Aproximaciones en green / objetivo</td><td class="n"><b>${pc(c.appOnTarget)}</b></td></tr>
          <tr><td>Decisión clara</td><td class="n"><b>${pc(c.decision)}</b></td></tr>
          <tr><td>Compromiso con la decisión</td><td class="n"><b>${pc(c.commit)}</b></td></tr>
        </tbody></table></div>
        <div class="tw"><table><thead><tr><th>Golpe</th><th class="n">Anotados</th><th class="n">4</th><th class="n">3</th><th class="n">2</th><th class="n">1</th><th class="n">0</th></tr></thead><tbody>${dist(c.wedge, "Wedge de distancia")}${dist(c.bunker, "Bunker de green")}${dist(c.putt1, "Primer putt")}</tbody></table>
        <p class="muted" style="font-size:11.5px">Wedge y bunker: 4 = metido, 3 = a una regla, 2 = a dos, 1 = a tres, 0 = más lejos. Primer putt: 4 = metido, 3 = dentro del «túnel», 2 = dentro de la longitud del putter, 1 = a una regla, 0 = más lejos.</p></div></div>`);
    }
    const warns = rep.warnings || [];
    if ((rep.data.extras || []).length) sec.push(`<h2>Otros datos del Excel <span class="muted" style="font-weight:500">· tal cual vienen en sus pestañas (temporada completa; no se recalculan)</span></h2>
      <div class="extras">${rep.data.extras.map(e => `<div class="box"><h4>${esc(e.sheet)}</h4><table><tbody>${e.rows.map(r => `<tr><td>${esc(r[0])}</td><td class="n"><b>${esc(r[1])}</b></td></tr>`).join("")}</tbody></table></div>`).join("")}</div>`);
    sec.push(`<h2>Datos y comprobaciones</h2><ul>
      <li>${rep.data.roundsOnly ? `Este Excel no trae hoyo a hoyo: todo se ha calculado con los datos de cada vuelta («${esc(rep.data.fileName || rep.file_name || "")}»).` : `Todo se ha recalculado desde el detalle hoyo a hoyo del Excel («${esc(rep.data.fileName || rep.file_name || "")}»)`}; la pestaña de resumen solo se usa para comprobar. Ningún dato se inventa: lo que el Excel no trae sale como «—» o no aparece.</li>
      <li>Vueltas: ${mAll.n} completas (${mT.n} de torneo${mP.n ? `, ${mP.n} de ${NT.toLowerCase()}` : ""}${mAll.n - mT.n - mP.n ? `, ${mAll.n - mT.n - mP.n} sin tipo indicado` : ""})${rounds.length > mAll.n ? ` y ${rounds.length - mAll.n} incompleta${rounds.length - mAll.n > 1 ? "s" : ""} que no entra${rounds.length - mAll.n > 1 ? "n" : ""} en el score medio` : ""}. Base de este informe: ${esc(bLabel)}.</li>
      ${m.extraN ? `<li>Greenes, calles, scrambling y putts incluyen además ${[m.extra9 ? `${m.extra9} vuelta${m.extra9 > 1 ? "s" : ""} de 9 hoyos` : "", m.extraAgg ? `${m.extraAgg} vuelta${m.extraAgg > 1 ? "s" : ""} con solo totales` : ""].filter(Boolean).join(" y ")}, igual que la app de estadísticas.</li>` : ""}
      ${rep.old ? `<li><b>Este informe se guardó con un lector anterior.</b> No se enseña lo que aquel suponía (el par 72, los eagles o triples deducidos). Para tener todos los datos, entra en su ficha y pulsa «Volver a leer».</li>` : ""}
      ${rounds.some(r => r.byHand) ? `<li>${rounds.filter(r => r.byHand).length} vueltas llevan algún dato escrito a mano al subir el Excel (${esc([...new Set(rounds.flatMap(r => r.byHand || []))].join(", "))}).</li>` : ""}
      ${warns.filter(w => !rep.old || !/par 72|se cuentan como torneo/i.test(w)).map(w => `<li>${esc(w)}</li>`).join("")}
      ${a.caveats.map(w => `<li>${esc(w)}</li>`).join("")}</ul>`);
    sec.push(`<div class="foot">Informe generado automáticamente en el área privada de golf-espanolas.pages.dev · ${esc(rep.period)} · subido el ${tsDate(rep.created)}. Estadísticas: calle = salida en calle en pares 4 y 5; GIR = green en par menos dos golpes; scrambling = par o mejor tras fallar el green.</div>`);
    return sec.join("");
  }
  function renderReport(id) {
    const m = st.mode, pdf = ((st.pdfs || {})[m] || []).find(r => r.id === id);
    if (pdf) return renderPdfReport(m, pdf);
    const rep = (st.reports[m] || []).find(r => r.id === id);
    if (!rep) { $app.innerHTML = shell("list", `<section class="card glass"><p>Ese informe no existe o se ha eliminado.</p><a class="btn" href="#/${m}">Volver</a></section>`); bindShell(); return; }
    const p = pById(m, rep.pid) || { id: rep.pid, n: rep.pid, uni: "", cat: "", col: "#0a6b76" };
    const has = { torneo: E.compute(rep.data.rounds, "torneo").n, practica: E.compute(rep.data.rounds, "practica").n };
    const basis = st.repBasis && (st.repBasis === "todas" || has[st.repBasis]) ? st.repBasis : "todas";
    document.title = `${p.n} · ${rep.period}`;
    const opts = [["torneo", "Torneo"], ["practica", nonT(rep.data.rounds)], ["todas", "Todas"]].filter(([k]) => k === "todas" || has[k]);
    const inner = `
      <div class="row noprint" style="justify-content:space-between">
        <div class="row"><a class="btn sm" href="#/${m}/p/${rep.pid}">${ICON.back} ${esc(p.n)}</a>${opts.length > 2 ? `<div class="seg" role="group" aria-label="Vueltas">${opts.map(([k, l]) => `<button data-b="${k}" aria-pressed="${basis === k}">${l}</button>`).join("")}</div>` : ""}</div>
        <div class="row"><button class="btn pri" id="pdf">${ICON.pdf} Descargar PDF</button></div>
      </div>
      <article class="rep" id="rep">${reportHTML(m, p, rep, basis)}</article>`;
    $app.innerHTML = shell("list", inner);
    bindShell();
    document.querySelectorAll("[data-b]").forEach(b => b.addEventListener("click", () => { st.repBasis = b.dataset.b; renderReport(id); }));
    document.getElementById("pdf").addEventListener("click", () => downloadPdf(m, p, rep, basis));
  }
  function loadScript(src) { return new Promise((ok, ko) => { if (document.querySelector(`script[src="${src}"]`) && window.html2pdf) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = ko; document.head.append(s); }); }
  // html2canvas no aplica el CSS de la página dentro de los SVG: se copian los estilos calculados
  // a cada elemento y el gráfico se sustituye por una imagen del mismo tamaño.
  const SVG_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-dasharray", "stroke-linecap", "opacity", "font-size", "font-family", "font-weight", "text-anchor", "dominant-baseline"];
  async function flattenSvgs(root) {
    const jobs = [...root.querySelectorAll(".chart svg")].map(svg => {
      const r = svg.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      const clone = svg.cloneNode(true);
      const src = [svg, ...svg.querySelectorAll("*")], dst = [clone, ...clone.querySelectorAll("*")];
      src.forEach((el, i) => {
        const cs = getComputedStyle(el);
        dst[i].setAttribute("style", SVG_PROPS.map(k => `${k}:${cs.getPropertyValue(k)}`).join(";"));
      });
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", Math.round(r.width));
      clone.setAttribute("height", Math.round(r.height));
      const img = new Image();
      img.width = Math.round(r.width); img.height = Math.round(r.height);
      img.style.cssText = `display:block;width:${img.width}px;height:${img.height}px;margin:0 auto`;
      const ready = new Promise(ok => { img.onload = ok; img.onerror = ok; });
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
      svg.replaceWith(img);
      return ready;
    });
    await Promise.all(jobs.filter(Boolean));
  }
  async function downloadPdf(mode, p, rep, basis) {
    const btn = document.getElementById("pdf"); btn.disabled = true; btn.lastChild.textContent = " Generando PDF…";
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-10000px;top:0;width:182mm;background:#fff";
    host.innerHTML = `<article class="rep pdf">${reportHTML(mode, p, rep, basis)}</article>`;
    document.body.append(host);
    await flattenSvgs(host);
    const fn = `Informe_${p.n.replace(/\s+/g, "_")}_${rep.period.replace(/[^\wáéíóúñÁÉÍÓÚÑ]+/g, "_")}.pdf`;
    try {
      await loadScript("html2pdf.bundle.min.js");
      await window.html2pdf().set({ margin: [12, 12, 14, 12], filename: fn, image: { type: "jpeg", quality: 0.95 }, html2canvas: { scale: 2, backgroundColor: "#ffffff" }, jsPDF: { unit: "mm", format: "a4", orientation: "portrait" }, pagebreak: { mode: ["avoid-all", "css", "legacy"], avoid: ["tr", ".kpi", ".box", ".chart", "h2", ".legend"] } }).from(host.firstElementChild).save();
    } catch (e) {
      console.error(e);
      toast("No se pudo generar el PDF directamente: se abre la impresión (elige «Guardar como PDF»).", 4500);
      setTimeout(() => window.print(), 400);
    } finally { host.remove(); btn.disabled = false; btn.lastChild.textContent = " Descargar PDF"; }
  }

  /* ---------- dashboard ---------- */
  const COLS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)"];
  function renderDash() {
    const md = st.mode, D = st.dash;
    const all = players(md).map(p => playerStats(md, p, D.basis, D.scope));
    const data = all.filter(r => r.m);
    const withReports = all.filter(r => r.rs.length);
    const noBasis = withReports.filter(r => !r.m);
    const colOf = {}; data.forEach((r, i) => (colOf[r.p.id] = COLS[i % COLS.length]));
    D.selBy = D.selBy || {};
    let selIds = (D.selBy[md] || []).filter(id => data.some(r => r.p.id === id));
    if (!selIds.length) selIds = data.slice(0, 4).map(r => r.p.id);
    D.sel = D.selBy[md] = selIds;
    const sel = data.filter(r => D.sel.includes(r.p.id));
    const keys = ["score", "tp", "birdiePct", "bogeys", "dbl", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5", "girBird", "noGirBog", "bounce"];
    const sorted = data.slice().sort((a, b) => { const x = a.m[D.sort], y = b.m[D.sort]; if (x == null) return 1; if (y == null) return -1; return D.asc ? x - y : y - x; });
    /* calor por posición dentro del grupo */
    const heat = (k, v) => {
      const vals = data.map(r => r.m[k]).filter(x => x != null);
      if (vals.length < 2 || v == null) return "";
      const lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) return "";
      let t = (v - lo) / (hi - lo); if (E.METRICS[k].low) t = 1 - t;
      return t >= 0.67 ? "background:var(--good-soft);color:var(--good)" : t <= 0.33 ? "background:var(--bad-soft);color:var(--bad)" : "";
    };
    const totalR = sum(data.map(r => r.m.n));
    const avgOf = k => { const v = data.map(r => r.m[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const leaders = ["tp", "birdiePct", "gir", "fir", "scr", "putts"].map(k => {
      const v = data.filter(r => r.m[k] != null); if (!v.length) return "";
      const best = v.reduce((a, b) => (E.METRICS[k].low ? (b.m[k] < a.m[k] ? b : a) : (b.m[k] > a.m[k] ? b : a)));
      return `<div class="kpi"><div class="l">${esc(E.METRICS[k].l)}</div><div class="v" style="font-size:20px">${k === "tp" ? fs(best.m[k], 2) : f(best.m[k], E.METRICS[k].d) + E.METRICS[k].u}</div><div class="s">${esc(best.p.n)}${E.METRICS[k].lpga ? ` · LPGA ${f(E.LPGA[E.METRICS[k].lpga].avg, E.METRICS[k].d)}${E.METRICS[k].u}` : ""}</div></div>`;
    }).join("");
    const radarKeys = ["birdiePct", "bogeys", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5"];
    const gname = MODES[md].g;
    const groups = {}; data.forEach(r => { const g = groupOf(md, r.p); (groups[g] = groups[g] || []).push(r); });
    const evoSeries = data.filter(r => r.rs.length >= 2).map(r => ({ name: r.p.n, col: colOf[r.p.id], pts: r.rs.map(x => { const c = E.compute(x.data.rounds, D.basis); return { x: x.period, y: c.n ? c.tp : null }; }) }));
    const sgRows = data.filter(r => r.m.sg), codeRows = data.filter(r => r.m.codes), proxRows = data.filter(r => r.m.prox);
    const both = withReports.map(r => { const rounds = D.scope === "all" ? E.mergeRounds(r.rs) : r.rs[r.rs.length - 1].data.rounds; return { p: r.p, t: E.compute(rounds, "torneo"), pr: E.compute(rounds, "practica") }; }).filter(x => x.t.n && x.pr.n);
    const empty = !data.length;
    const inner = `
      <nav class="subnav noprint" style="margin-bottom:14px"><a href="#/${md}/dash">Resumen</a><a href="#/${md}/dash/detalle" aria-current="page">Análisis detallado</a></nav>
      <section class="card glass">
        <div class="row" style="justify-content:space-between">
          <div><h2>Dashboard ${MODES[md].t}</h2><div class="muted">Compara a todas las jugadoras con informe. Solo se comparan las estadísticas que tienen todas las fuentes; los datos extra (strokes gained, códigos de decisión…) van aparte.</div></div>
          <div class="row">
            <div class="seg" role="group" aria-label="Vueltas"><button data-basis="torneo" aria-pressed="${D.basis === "torneo"}">Solo torneo</button><button data-basis="todas" aria-pressed="${D.basis === "todas"}">Torneo + práctica</button></div>
            <div class="seg" role="group" aria-label="Informes"><button data-scope="last" aria-pressed="${D.scope === "last"}">Último informe</button><button data-scope="all" aria-pressed="${D.scope === "all"}">Todos los informes</button></div>
          </div>
        </div>
        <div class="kpis" style="margin-top:14px">
          ${KPI("Jugadoras con datos", `${data.length}<span class="muted" style="font-size:15px"> / ${players(md).length}</span>`, `${withReports.length} con algún informe`)}
          ${KPI("Vueltas analizadas", totalR, D.basis === "torneo" ? "solo de torneo" : "torneo y práctica")}
          ${KPI("Media del grupo", data.length ? fs(avgOf("tp"), 2) : "—", data.length ? `${f(avgOf("score"), 2)} golpes de media` : "sin datos")}
          ${KPI("GIR medio del grupo", data.length ? f(avgOf("gir"), 1) + "%" : "—", `LPGA ${f(E.LPGA.gir.avg, 1)}%`)}
        </div>
        ${noBasis.length ? `<div class="warnbox" style="margin-top:12px">${noBasis.map(r => esc(r.p.n)).join(", ")} ${noBasis.length > 1 ? "tienen" : "tiene"} informe pero ninguna vuelta de torneo: ${D.basis === "torneo" ? "cambia a «Torneo + práctica» para verlas." : ""}</div>` : ""}
        ${data.some(r => r.m.n < E.SMALL_N) ? `<div class="infobox" style="margin-top:12px">Las jugadoras marcadas con <span class="chip warn">n&lt;${E.SMALL_N}</span> tienen menos de ${E.SMALL_N} vueltas: sus medias pueden cambiar mucho con pocas vueltas más.</div>` : ""}
      </section>
      ${empty ? `<section class="card glass"><p>Todavía no hay datos ${D.basis === "torneo" ? "de torneo " : ""}para comparar. Sube el Excel de estadísticas desde la ficha de cada jugadora y el dashboard se rellena solo.</p></section>` : `
      <section class="card glass"><h3>Quién lidera cada estadística <small>${D.basis === "torneo" ? "vueltas de torneo" : "todas las vueltas"}</small></h3><div class="kpis">${leaders}</div></section>
      <section class="card glass"><h3>Clasificación por estadística <small>pulsa una columna para ordenar · verde = mejor del grupo, rojo = peor</small></h3>
        <div class="tw"><table><thead><tr><th>#</th><th>Jugadora</th><th>${esc(gname[0].toUpperCase() + gname.slice(1))}</th><th class="n">Vueltas</th>${keys.map(k => `<th class="n sort" data-sort="${k}" title="${esc(E.METRICS[k].l)}">${esc(E.METRICS[k].s)}${D.sort === k ? (D.asc ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead><tbody>
          ${sorted.map((r, i) => `<tr class="clk" data-go="#/${md}/p/${r.p.id}"><td>${i + 1}</td><td style="white-space:nowrap"><b>${esc(r.p.n)}</b> ${r.m.n < E.SMALL_N ? `<span class="chip warn">n&lt;${E.SMALL_N}</span>` : ""}</td><td class="muted">${esc(groupOf(md, r.p))}</td><td class="n">${r.m.n}</td>${keys.map(k => `<td class="n"><span class="heat" style="${heat(k, r.m[k])}">${r.m[k] == null ? "—" : k === "tp" ? fs(r.m[k], 2) : f(r.m[k], E.METRICS[k].d) + (E.METRICS[k].u === "%" ? "%" : "")}</span></td>`).join("")}</tr>`).join("")}
          <tr class="lp"><td></td><td>Media LPGA 2026</td><td></td><td></td>${keys.map(k => `<td class="n">${E.METRICS[k].lpga ? f(E.LPGA[E.METRICS[k].lpga].avg, E.METRICS[k].d) + (E.METRICS[k].u === "%" ? "%" : "") : "—"}</td>`).join("")}</tr>
          <tr class="lp"><td></td><td>Media del grupo</td><td></td><td></td>${keys.map(k => `<td class="n">${avgOf(k) == null ? "—" : k === "tp" ? fs(avgOf(k), 2) : f(avgOf(k), E.METRICS[k].d) + (E.METRICS[k].u === "%" ? "%" : "")}</td>`).join("")}</tr>
        </tbody></table></div></section>
      <section class="card glass"><h3>Comparar jugadoras <small>elige hasta 4</small></h3>
        <div class="pick">${data.map(r => `<button data-sel="${r.p.id}" aria-pressed="${D.sel.includes(r.p.id)}">${esc(r.p.n)}</button>`).join("")}</div>
        <div class="grid2"><div class="chart">${radar(sel.map(r => ({ name: r.p.n, col: colOf[r.p.id], m: r.m })), radarKeys)}<div class="legend">${sel.map(r => `<span><i style="background:${colOf[r.p.id]}"></i>${esc(r.p.n)}</span>`).join("")}<span><i style="background:var(--line2)"></i>Media LPGA (anillo continuo)</span><span><i style="background:var(--good)"></i>Mejor LPGA</span></div><p class="muted" style="font-size:11.5px">Cuanto más hacia fuera, mejor (en putts, bogeys y medias por par, más hacia fuera es menos golpes).</p></div>
        <div class="tw"><table><thead><tr><th>Estadística</th>${sel.map(r => `<th class="n" style="color:${colOf[r.p.id]}">${esc(first(r.p.n))}</th>`).join("")}<th class="n">LPGA</th></tr></thead><tbody>
          ${["score", "tp", "birdies", "birdiePct", "bogeys", "dbl", "gir", "fir", "scr", "putts", "threep", "puttsGir", "par3", "par4", "par5", "girBird", "noGirBog", "bounce"].map(k => { const vals = sel.map(r => r.m[k]); const good = vals.filter(v => v != null); const best = good.length > 1 ? (E.METRICS[k].low ? Math.min(...good) : Math.max(...good)) : null;
            return `<tr><td>${esc(E.METRICS[k].l)}</td>${vals.map(v => `<td class="n" style="${v === best ? "font-weight:700;color:var(--good)" : ""}">${v == null ? "—" : k === "tp" ? fs(v, 2) : f(v, E.METRICS[k].d) + E.METRICS[k].u}</td>`).join("")}<td class="n muted">${E.METRICS[k].lpga ? f(E.LPGA[E.METRICS[k].lpga].avg, E.METRICS[k].d) + E.METRICS[k].u : "—"}</td></tr>`; }).join("")}
          <tr><td>Vueltas</td>${sel.map(r => `<td class="n">${r.m.n}</td>`).join("")}<td></td></tr>
        </tbody></table></div></div></section>
      <section class="grid2">
        <div class="card glass"><h3>Greenes contra scrambling <small>tamaño = vueltas</small></h3><div class="chart">${scatter(data.filter(r => r.m.gir != null && r.m.scr != null).map(r => ({ name: r.p.n, x: r.m.gir, y: r.m.scr, n: r.m.n, col: colOf[r.p.id] })), "gir", "scr")}</div><p class="muted" style="font-size:12px">Arriba a la derecha: llega a muchos greenes y salva bien los que falla. Abajo a la izquierda: pierde golpes por los dos lados.</p></div>
        <div class="card glass"><h3>Calles contra greenes <small>¿la precisión desde el tee se convierte en greenes?</small></h3><div class="chart">${scatter(data.filter(r => r.m.fir != null && r.m.gir != null).map(r => ({ name: r.p.n, x: r.m.fir, y: r.m.gir, n: r.m.n, col: colOf[r.p.id] })), "fir", "gir")}</div></div>
      </section>
      <section class="grid2">
        <div class="card glass"><h3>Media por tipo de hoyo</h3><div class="chart">${groupBars(["Par 3", "Par 4", "Par 5"], sel.map(r => ({ name: r.p.n, col: colOf[r.p.id], vals: [r.m.par3, r.m.par4, r.m.par5] })), [E.LPGA.par3.avg, E.LPGA.par4.avg, E.LPGA.par5.avg])}</div><div class="legend">${sel.map(r => `<span><i style="background:${colOf[r.p.id]}"></i>${esc(r.p.n)}</span>`).join("")}<span><i style="background:var(--fg3)"></i>Media LPGA</span></div></div>
        <div class="card glass"><h3>Reparto de resultados por vuelta</h3><div class="chart">${groupBars(["Birdies+", "Pares", "Bogeys", "Dobles+"], sel.map(r => ({ name: r.p.n, col: colOf[r.p.id], vals: [r.m.birdies, r.m.pars, r.m.bogeys, r.m.dbl] })), null, 2, true)}</div><div class="legend">${sel.map(r => `<span><i style="background:${colOf[r.p.id]}"></i>${esc(r.p.n)}</span>`).join("")}</div></div>
      </section>
      <section class="grid2">
        <div class="card glass"><h3>Regularidad <small>mejor, media y peor vuelta (sobre el par)</small></h3>${rangeRows(data, colOf)}</div>
        <div class="card glass"><h3>Greenes y putt <small>qué hace con y sin green en regulación</small></h3><div class="tw"><table><thead><tr><th>Jugadora</th><th class="n">Birdie con GIR</th><th class="n">Bogey con GIR</th><th class="n">Bogey sin GIR</th><th class="n">Putts/GIR</th><th class="n">1-putts/v</th><th class="n">Bounce back</th></tr></thead><tbody>
          ${data.map(r => `<tr><td style="white-space:nowrap">${esc(r.p.n)}</td><td class="n">${f(r.m.girBird, 1)}%</td><td class="n">${f(r.m.girBog, 1)}%</td><td class="n">${f(r.m.noGirBog, 1)}%</td><td class="n">${f(r.m.puttsGir, 2)}</td><td class="n">${f(r.m.onep, 1)}</td><td class="n">${f(r.m.bounce, 1)}%</td></tr>`).join("")}</tbody></table></div></div>
      </section>
      ${Object.keys(groups).length > 1 ? `<section class="card glass"><h3>Media por ${esc(gname)} <small>cada jugadora cuenta igual</small></h3><div class="tw"><table><thead><tr><th>${esc(gname[0].toUpperCase() + gname.slice(1))}</th><th class="n">Jugadoras</th><th class="n">Vueltas</th>${["tp", "birdiePct", "gir", "fir", "scr", "putts"].map(k => `<th class="n">${esc(E.METRICS[k].s)}</th>`).join("")}</tr></thead><tbody>
        ${Object.entries(groups).map(([g, rs]) => { const av = k => { const v = rs.map(r => r.m[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }; return `<tr><td>${esc(g)}</td><td class="n">${rs.length}</td><td class="n">${sum(rs.map(r => r.m.n))}</td>${["tp", "birdiePct", "gir", "fir", "scr", "putts"].map(k => `<td class="n">${k === "tp" ? fs(av(k), 2) : f(av(k), E.METRICS[k].d) + E.METRICS[k].u}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div></section>` : ""}
      ${both.length ? `<section class="card glass"><h3>Torneo contra práctica <small>solo quien tiene los dos tipos de vuelta</small></h3><div class="tw"><table><thead><tr><th>Jugadora</th><th class="n">V. torneo</th><th class="n">V. práctica</th><th class="n">+/− torneo</th><th class="n">+/− práctica</th><th class="n">Diferencia</th><th class="n">GIR torneo</th><th class="n">GIR práctica</th></tr></thead><tbody>
        ${both.map(x => `<tr><td>${esc(x.p.n)}</td><td class="n">${x.t.n}</td><td class="n">${x.pr.n}</td><td class="n">${fs(x.t.tp, 2)}</td><td class="n">${fs(x.pr.tp, 2)}</td><td class="n">${x.t.tp == null || x.pr.tp == null ? "—" : `<b style="color:${x.t.tp <= x.pr.tp ? "var(--good)" : "var(--bad)"}">${fs(x.t.tp - x.pr.tp, 2)}</b>`}</td><td class="n">${f(x.t.gir, 1)}%</td><td class="n">${f(x.pr.gir, 1)}%</td></tr>`).join("")}</tbody></table></div><p class="muted" style="font-size:12px">Diferencia negativa (verde): juega mejor en torneo que en práctica.</p></section>` : ""}
      ${evoSeries.length ? `<section class="card glass"><h3>Evolución entre informes <small>media sobre el par por periodo</small></h3><div class="chart">${lineChart(evoSeries)}</div><div class="legend">${evoSeries.map(s => `<span><i style="background:${s.col}"></i>${esc(s.name)}</span>`).join("")}</div></section>` : ""}
      <section class="card glass"><h3>Datos extra <small>solo de quien los tiene en su Excel: no se comparan con el resto</small></h3>
        ${sgRows.length ? `<h4 style="margin:4px 0 8px">Strokes gained (referencia de Circles)</h4><div class="tw"><table><thead><tr><th>Jugadora</th><th class="n">Vueltas</th><th class="n">Salida</th><th class="n">Aproximaciones</th><th class="n">Juego corto</th><th class="n">Putt</th><th class="n">Total</th></tr></thead><tbody>${sgRows.map(r => `<tr><td>${esc(r.p.n)}</td><td class="n">${r.m.sg.n}</td>${["ott", "app", "arg", "putt", "tot"].map(k => `<td class="n" style="color:${r.m.sg[k] >= 0 ? "var(--good)" : "var(--bad)"}">${fs(r.m.sg[k], 2)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>` : ""}
        ${proxRows.length ? `<h4 style="margin:14px 0 8px">Distancia del primer putt con green en regulación</h4><div class="tw"><table><thead><tr><th>Jugadora</th><th class="n">Greenes</th><th class="n">Media (pies)</th><th class="n">Mediana (pies)</th></tr></thead><tbody>${proxRows.map(r => `<tr><td>${esc(r.p.n)}</td><td class="n">${r.m.prox.n}</td><td class="n">${f(r.m.prox.avg, 1)}</td><td class="n">${f(r.m.prox.median, 0)}</td></tr>`).join("")}</tbody></table></div>` : ""}
        ${codeRows.length ? `<h4 style="margin:14px 0 8px">Intención y decisiones (libro de estadísticas)</h4><div class="tw"><table><thead><tr><th>Jugadora</th><th class="n">Salidas con intención</th><th class="n">Aprox. con intención</th><th class="n">Decisión clara</th><th class="n">Compromiso</th></tr></thead><tbody>${codeRows.map(r => { const c = r.m.codes, pc = x => x.n ? f((100 * x.ok) / x.n, 1) + "%" : "—"; return `<tr><td>${esc(r.p.n)}</td><td class="n">${pc(c.teeIntent)}</td><td class="n">${pc(c.appIntent)}</td><td class="n">${pc(c.decision)}</td><td class="n">${pc(c.commit)}</td></tr>`; }).join("")}</tbody></table></div>` : ""}
        ${!sgRows.length && !proxRows.length && !codeRows.length ? `<p class="muted">Ningún Excel con datos extra en esta selección.</p>` : ""}
      </section>`}
      <section class="card glass"><h3>Sin datos todavía <small>${players(md).length - withReports.length} jugadoras</small></h3><div class="row" style="gap:6px">${all.filter(r => !r.rs.length).map(r => `<a class="chip" href="#/${md}/p/${r.p.id}">${esc(r.p.n)}</a>`).join("")}</div></section>`;
    $app.innerHTML = shell("dash", inner);
    bindShell();
    document.querySelectorAll("[data-basis]").forEach(b => b.addEventListener("click", () => { D.basis = b.dataset.basis; renderDash(); }));
    document.querySelectorAll("[data-scope]").forEach(b => b.addEventListener("click", () => { D.scope = b.dataset.scope; renderDash(); }));
    document.querySelectorAll("[data-sort]").forEach(b => b.addEventListener("click", () => { const k = b.dataset.sort; if (D.sort === k) D.asc = !D.asc; else { D.sort = k; D.asc = !!E.METRICS[k].low; } renderDash(); }));
    document.querySelectorAll("[data-sel]").forEach(b => b.addEventListener("click", () => { const id = b.dataset.sel; let v = D.selBy[md]; if (v.includes(id)) { if (v.length > 1) v = v.filter(x => x !== id); } else { v = v.concat(id).slice(-4); } D.selBy[md] = v; renderDash(); }));
  }
  const sum = a => a.reduce((x, y) => x + y, 0);
  function rangeRows(data, colOf) {
    data = data.filter(r => r.m.tp != null && r.m.best.tp != null && r.m.worst.tp != null);
    if (!data.length) return `<p class="muted">Hace falta el par del campo en sus vueltas.</p>`;
    const lo = Math.min(...data.map(r => r.m.best.tp)), hi = Math.max(...data.map(r => r.m.worst.tp));
    const span = hi - lo || 1, px = v => (100 * (v - lo)) / span;
    return `<div style="display:flex;flex-direction:column;gap:12px;margin-top:6px">${data.map(r => `<div style="display:grid;grid-template-columns:150px 1fr 120px;gap:10px;align-items:center;font-size:12.5px">
      <span><b>${esc(r.p.n)}</b></span>
      <span style="position:relative;height:14px"><span style="position:absolute;top:6px;height:2px;left:${px(r.m.best.tp)}%;width:${px(r.m.worst.tp) - px(r.m.best.tp)}%;background:${colOf[r.p.id]};opacity:.5"></span>
        <span title="Mejor" style="position:absolute;top:2px;left:calc(${px(r.m.best.tp)}% - 5px);width:10px;height:10px;border-radius:50%;background:var(--good)"></span>
        <span title="Media" style="position:absolute;top:0;left:calc(${px(r.m.tp)}% - 7px);width:14px;height:14px;border-radius:50%;background:${colOf[r.p.id]};border:2px solid var(--glass-strong)"></span>
        <span title="Peor" style="position:absolute;top:2px;left:calc(${px(r.m.worst.tp)}% - 5px);width:10px;height:10px;border-radius:50%;background:var(--bad)"></span></span>
      <span class="muted" style="text-align:right">${ftp(r.m.best.tp)} · ${fs(r.m.tp, 1)} · ${ftp(r.m.worst.tp)}${r.m.sd != null ? ` · σ ${f(r.m.sd, 1)}` : ""}</span></div>`).join("")}</div>
      <div class="legend"><span><i style="background:var(--good)"></i>Mejor vuelta</span><span><i style="background:var(--fg3)"></i>Media</span><span><i style="background:var(--bad)"></i>Peor vuelta</span><span>σ = dispersión entre vueltas</span></div>`;
  }

  /* ---------- selección de equipos (team.js) ---------- */
  const SEL = window.SelPages ? window.SelPages({ E, J, esc, f, fs, dShort, KPI, st, avatar, toast, first, groupOf }) : null;
  const CAL = window.CalPage ? window.CalPage({ J, esc, avatar, st, playerStats, api }) : null;
  const TOR = window.TorneosPage ? window.TorneosPage({ api, esc, avatar, toast }) : null;
  /* Comité (solo Nacional): expediciones, circulares y reglamentos, cromos */
  const comSub = cur => `<nav class="subnav com-sub noprint" aria-label="Comité">${[["exp", "Expediciones"], ["docs", "Circulares y reglamentos"], ["cromos", "Cromos"]].map(([k, t]) => `<a href="#/nac/${k}" aria-current="${cur === k ? "page" : "false"}">${t}</a>`).join("")}</nav>`;
  const EXP = window.ExpedPage ? window.ExpedPage({ J, esc, avatar, api, toast, subnav: comSub }) : null;
  const DOCS = window.DocsPage ? window.DocsPage({ J, esc, api, toast, subnav: comSub }) : null;
  const CROM = window.CromosPage ? window.CromosPage({ J, esc, api, toast, subnav: comSub }) : null;
  const HIST = SEL && window.HistPage ? window.HistPage({ J, esc, avatar, st, subnav: SEL.subnav }) : null;

  /* ---------- informe mensual: es el mismo de la web pública (mismos datos, se actualiza solo) y solo se ve aquí ---------- */
  function renderInforme() {
    document.title = `Área privada · Informe ${MODES[st.mode].t}`;
    $app.innerHTML = shell("inf", `<iframe class="infr" src="/?embed=informe&mode=${st.mode}" title="Informe mensual ${esc(MODES[st.mode].t)}"></iframe>`);
    bindShell();
  }

  /* ---------- rutas ---------- */
  async function route(force) {
    const h = location.hash || "#/ncaa";
    if (!force && h === st.lastRoute) return;
    st.lastRoute = h;
    if (!st.authed) {
      try { await api("/api/me"); st.authed = true; if (!window.JUG) { let n = 0; try { n = +sessionStorage.getItem("jug") || 0; sessionStorage.setItem("jug", n + 1); } catch (e) { n = 9; } if (n < 2) { location.reload(); return; } $app.innerHTML = `<div class="badbox" style="margin:30px">No se ha podido cargar la lista de jugadoras. Recarga la página.</div>`; return; } try { sessionStorage.removeItem("jug"); } catch (e) {} } catch (e) { if (e.message !== "401") renderLogin(e.message === "Failed to fetch" ? "No hay conexión con el servidor." : ""); return; }
    }
    const [, mode, sub, id] = h.split("/");
    const selPage = sub === "sel" || sub === "comb" || sub === "pair" || sub === "hist" || sub === "cal";
    st.mode = mode === "nac" ? "nac" : "ncaa";
    if (mode === "all") { location.replace("#/ncaa" + (sub ? "/" + sub : "")); return; }   /* «Ambas» ya no existe: NCAA y Nacional nunca se mezclan */
    if (selPage) st.selPool = st.mode;
    window.scrollTo(0, 0);
    try { await loadReports(st.mode); } catch (e) { if (e.message !== "401") { $app.innerHTML = shell("list", `<section class="card glass"><div class="badbox">No se han podido cargar los informes: ${esc(e.message)}</div></section>`); bindShell(); } return; }
    document.title = `Área privada · ${MODES[st.mode].t}`;
    if (sub === "p" && id) { if (!st.pd || st.pd.pid !== id) st.pd = { pid: id, basis: null, range: "all" }; return renderPlayer(id, h.split("/")[4]); }
    if (sub === "r" && id) return renderReport(id);
    if (sub === "dash" && id === "detalle") return renderDash();
    if (sub === "dash" || sub === "dash2") { const R = window.DashPro({ E, st, players, playerStats, avatar, esc, f, fs, MODES, groupOf }); return R($app, shell, bindShell); }
    if (sub === "informe") return renderInforme();
    if (sub === "torneos" && TOR) { document.title = "Área privada · Torneos detectados"; return TOR(st.mode, $app, shell, bindShell); }
    if ((sub === "comite" || sub === "docs" || sub === "cromos") && mode !== "nac") { location.hash = "#/nac/" + sub; return; }
    if (sub === "comite") { location.replace("#/nac/docs"); return; }
    if (sub === "comite_hub") { document.title = "Área privada · Comité"; $app.innerHTML = shell("com", `${comSub("")}<section class="card glass"><div class="eyebrow">Nacional</div><h2>Comité Femenino</h2><div class="muted">Lo del día a día del Comité, en un sitio.</div></section>
      <div class="com-hub">${[["exp", "Expediciones", "Viajes con la Federación a torneos individuales: convocadas, equipo técnico y viaje."], ["docs", "Circulares y reglamentos", "Las circulares femeninas de la RFEG, solas; y los reglamentos de autonómicas e internacionales que subas."], ["cromos", "Cromos", "Los cromos del grupo de trabajo, listos para descargar."]].map(([k, t, d]) => `<a class="card glass com-card" href="#/nac/${k}"><h3>${t}</h3><p class="muted">${d}</p><span class="go" aria-hidden="true">›</span></a>`).join("")}</div>`); bindShell(); return; }
    if (sub === "docs" && DOCS) { document.title = "Área privada · Circulares y reglamentos"; return DOCS.render($app, shell, bindShell); }
    if (sub === "cromos" && CROM) { document.title = "Área privada · Cromos"; return CROM.render($app, shell, bindShell); }
    if (sub === "exp" && EXP) { if (mode !== "nac") { location.hash = "#/nac/exp"; return; } document.title = "Área privada · Expediciones"; return EXP.render(id, $app, shell, bindShell); }
    if (sub === "cal" && CAL) { document.title = "Área privada · Calendario 2027"; return CAL.render(st.selPool, id, h.split("/")[4], $app, shell, bindShell); }
    if (selPage && SEL) { document.title = `Área privada · Selección`; if (sub === "hist" && HIST) return HIST.render(st.selPool, $app, shell, bindShell); return sub === "sel" ? SEL.renderExplore(st.selPool, $app, shell, bindShell) : sub === "pair" ? SEL.renderPair(st.selPool, $app, shell, bindShell) : SEL.renderCombos(st.selPool, $app, shell, bindShell); }
    return renderList();
  }
  window.addEventListener("hashchange", () => route());
  route(true);
})();
