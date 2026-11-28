/* Área privada · Selección: explorador editable y combinaciones de equipo.
   Lo crea app.js con sus utilidades (window.SelPages(ctx)). */
window.SelPages = function (C) {
  "use strict";
  const { E, J, esc, f, fs, dShort, KPI, st, avatar, toast, first, groupOf } = C;
  const SIM = window.GolfSim;
  const PAL = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)", "#0891b2", "#65a30d", "#9333ea", "#e11d48", "#64748b", "#ca8a04"];
  const POOLS = { ncaa: "NCAA", nac: "Nacional", all: "NCAA + Nacional" };
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem("esp-sel-" + k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("esp-sel-" + k, JSON.stringify(v)); } catch (e) {} },
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const uid = () => Math.random().toString(36).slice(2, 9);
  const sum = a => a.reduce((x, y) => x + y, 0);
  const mean = a => (a.length ? sum(a) / a.length : null);
  const pct = v => (v == null ? "—" : f(100 * v, 0) + "%");

  /* ---------- estadísticas disponibles ---------- */
  const XM = Object.assign({}, E.METRICS, {
    n: { l: "Vueltas", s: "Vueltas", u: "", d: 0, low: false, noRound: true },
    sd: { l: "Regularidad (σ entre vueltas)", s: "σ", u: "", d: 2, low: true, noRound: true },
    best: { l: "Mejor vuelta (sobre el par)", s: "Mejor", u: "", d: 0, low: true, sign: true, noRound: true },
    worst: { l: "Peor vuelta (sobre el par)", s: "Peor", u: "", d: 0, low: true, sign: true, noRound: true },
    recent: { l: "Forma: media de las últimas 5 vueltas (sobre el par)", s: "Últ. 5", u: "", d: 2, low: true, sign: true, noRound: true },
    pars: { l: "Pares por vuelta", s: "Pares/v", u: "", d: 2, low: false },
    onep: { l: "1-putts por vuelta", s: "1-putts/v", u: "", d: 1, low: false },
    pen: { l: "Penalidades por vuelta", s: "Penal./v", u: "", d: 2, low: true },
    front: { l: "Ida: media sobre el par", s: "Ida", u: "", d: 2, low: true, sign: true },
    back: { l: "Vuelta: media sobre el par", s: "Vuelta", u: "", d: 2, low: true, sign: true },
    sgTot: { l: "Strokes gained total (Circles)", s: "SG total", u: "", d: 2, low: false, sign: true, extra: true },
    sgOtt: { l: "Strokes gained salida", s: "SG salida", u: "", d: 2, low: false, sign: true, extra: true },
    sgApp: { l: "Strokes gained aproximaciones", s: "SG aprox.", u: "", d: 2, low: false, sign: true, extra: true },
    sgArg: { l: "Strokes gained juego corto", s: "SG j. corto", u: "", d: 2, low: false, sign: true, extra: true },
    sgPutt: { l: "Strokes gained putt", s: "SG putt", u: "", d: 2, low: false, sign: true, extra: true },
  });
  XM.tp = Object.assign({}, XM.tp, { sign: true });
  const MGROUPS = [
    ["Resultado", ["score", "tp", "best", "worst", "sd", "recent", "n"]],
    ["Tipo de hoyo", ["par3", "par4", "par5", "front", "back"]],
    ["Reparto", ["birdiePct", "birdies", "pars", "bogeys", "dbl", "bounce"]],
    ["Juego largo", ["fir", "gir", "girBird"]],
    ["Juego corto y putt", ["scr", "noGirBog", "putts", "puttsGir", "onep", "threep", "pen"]],
    ["Strokes gained (solo Excel de Circles)", ["sgTot", "sgOtt", "sgApp", "sgArg", "sgPutt"]],
  ];
  const SGK = { sgTot: "tot", sgOtt: "ott", sgApp: "app", sgArg: "arg", sgPutt: "putt" };
  function val(m, k) {
    if (!m || !m.n) return null;
    if (SGK[k]) return m.sg ? m.sg[SGK[k]] : null;
    if (k === "best") return m.best.tp;
    if (k === "worst") return m.worst.tp;
    if (k === "recent") { const l = m.list.slice(-5); return l.length ? mean(l.map(r => r.tp)) : null; }
    const v = m[k];
    return v == null || (typeof v === "number" && !isFinite(v)) ? null : v;
  }
  /* valor por vuelta (para evolución y distribución) */
  function roundVal(r, k) {
    if (SGK[k]) return r.sg ? r.sg[SGK[k]] ?? null : null;
    const m = E.compute([r], "todas");
    return val(m, k);
  }
  function fmt(k, v, d) {
    if (v == null || (typeof v === "number" && !isFinite(v))) return "—";
    const M = XM[k], dd = d == null || d === "auto" ? M.d : +d;
    if (M.sign) return k === "best" || k === "worst" ? E.ftp(Math.round(v)) : fs(v, dd);
    return f(v, dd) + (M.u === "%" ? "%" : "");
  }
  const lpgaOf = k => (XM[k] && XM[k].lpga ? E.LPGA[XM[k].lpga].avg : null);
  const better = (k, a, b) => (XM[k].low ? a < b : a > b);

  /* ---------- universo de jugadoras ---------- */
  function universe(pool) {
    const modes = pool === "all" ? ["ncaa", "nac"] : [pool];
    return modes.flatMap(m => (J[m] || []).map(p => {
      const rs = (st.reports[m] || []).filter(r => r.pid === p.id).sort((a, b) => a.created - b.created);
      const key = m + ":" + p.id;
      return { key, mode: m, p, rs, group: groupOf(m, p), pub: pubRounds(key, rs) };
    }));
  }
  /* resultados públicos de la web (golpes por vuelta) como vueltas de las que solo se sabe el total.
     Si ese torneo ya está en un Excel de la jugadora, manda el Excel (tiene el hoyo a hoyo) y no se cuenta dos veces. */
  function pubRounds(key, rs) {
    const list = (J.res && J.res[key]) || [];
    if (!list.length) return [];
    const xr = rs.length ? E.mergeRounds(rs).filter(r => r.complete && r.date) : [];
    const out = [];
    list.forEach(e => {
      if (xr.some(r => r.date >= e.a && r.date <= addDays(e.b, 1))) return;
      e.r.forEach((tp, i) => out.push({ id: `pub|${e.e}|${i}`, pub: true, complete: true, type: "Torneo", event: e.n, rnd: i + 1, date: minDate(addDays(e.a, i), e.b), tp, par: e.par, score: e.par + tp, src: "web" }));
    });
    return out;
  }
  const addDays = (iso, d) => { const t = new Date(iso + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  const minDate = (a, b) => (b && a > b ? b : a);
  const allRounds = u => (u.rs.length ? E.mergeRounds(u.rs) : []).concat(u.pub);
  const hasData = u => u.rs.length || u.pub.length;
  function groupPoolOf(U) { const g = { 3: [], 4: [], 5: [] }; U.forEach(u => { if (u.rs.length) E.mergeRounds(u.rs).forEach(r => { if (r.complete && r.holes && r.type === "Torneo") r.holes.forEach(h => { if (g[h.par]) g[h.par].push(h.sc - h.par); }); }); }); return g; }
  function roundsOf(u, F) {
    if (!u.rs.length) return [];
    let rounds = F.scope === "last" ? u.rs[u.rs.length - 1].data.rounds : E.mergeRounds(u.rs);
    rounds = rounds.filter(r => r.complete && (F.type === "todas" || (F.type === "torneo" ? r.type === "Torneo" : r.type !== "Torneo")) && (!F.from || !r.date || r.date >= F.from) && (!F.to || !r.date || r.date <= F.to))
      .slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    if (F.lastN > 0) rounds = rounds.slice(-F.lastN);
    return rounds;
  }
  const tag = u => (st.selPool === "all" ? ` <span class="chip" style="padding:1px 6px;font-size:10px">${u.mode === "ncaa" ? "NCAA" : "Nac."}</span>` : "");
  const shortName = n => { const w = n.split(" "); return w.length > 2 ? `${w[0]} ${w[1][0]}.` : n; };

  /* ========================================================================
     EXPLORADOR
     ======================================================================== */
  const WT = {
    kpis: { l: "Tarjetas resumen", multi: true, max: 8, d: "La media del grupo y quién lidera cada estadística." },
    table: { l: "Tabla", multi: true, d: "Todas las estadísticas que elijas, ordenables." },
    bars: { l: "Ranking (barras)", one: true, d: "Una estadística, de mejor a peor." },
    radar: { l: "Radar (perfil)", multi: true, min: 3, max: 12, d: "Perfil de cada jugadora: más hacia fuera es mejor." },
    scatter: { l: "Dispersión (X contra Y)", xy: true, d: "Cruza dos estadísticas." },
    line: { l: "Evolución en el tiempo", one: true, perRound: true, d: "Vuelta a vuelta o torneo a torneo." },
    dist: { l: "Distribución por vuelta", one: true, perRound: true, d: "Cómo se reparten sus vueltas: mediana, caja con la mitad central y extremos." },
    heat: { l: "Mapa de calor", multi: true, d: "Cada celda coloreada según su posición en el grupo." },
  };
  const SIZES = { s: "Pequeño (1/3)", m: "Mitad", l: "Ancho completo" };
  const defWidgets = () => [
    { id: uid(), type: "kpis", title: "Resumen del grupo", metrics: ["tp", "birdiePct", "gir", "fir", "scr", "putts"], size: "l", opts: {} },
    { id: uid(), type: "table", title: "Estadísticas", metrics: ["n", "tp", "sd", "recent", "birdies", "bogeys", "dbl", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5"], size: "l", opts: { heat: true, lpga: true, avg: true, sort: "tp", asc: true, d: "auto" } },
    { id: uid(), type: "scatter", title: "Greenes contra scrambling", x: "gir", y: "scr", size: "m", opts: { lpga: true, labels: true } },
    { id: uid(), type: "radar", title: "Perfil", metrics: ["birdiePct", "bogeys", "dbl", "gir", "fir", "scr", "putts", "par3", "par4", "par5"], size: "m", opts: {} },
    { id: uid(), type: "line", title: "Evolución del score", metrics: ["tp"], size: "l", opts: { per: "vuelta", smooth: 3, d: "auto" } },
    { id: uid(), type: "dist", title: "Reparto de vueltas", metrics: ["tp"], size: "m", opts: {} },
    { id: uid(), type: "bars", title: "Ranking de greenes en regulación", metrics: ["gir"], size: "m", opts: { lpga: true } },
    { id: uid(), type: "heat", title: "Mapa de calor", metrics: ["tp", "birdiePct", "bogeys", "dbl", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5", "bounce"], size: "l", opts: {} },
  ];
  const DEF_X = () => ({ type: "torneo", scope: "all", from: "", to: "", lastN: 0, minN: 1, groups: [], selBy: {}, widgets: defWidgets() });
  let X = Object.assign(DEF_X(), store.get("x", {}));
  if (!Array.isArray(X.widgets) || !X.widgets.length) X.widgets = defWidgets();
  const saveX = () => { const { _edit, _view, ...rest } = X; store.set("x", rest); };

  function exploreData(pool) {
    const U = universe(pool);
    const rows = U.map(u => { const rounds = roundsOf(u, X); const m = rounds.length ? E.compute(rounds, "todas") : null; return { ...u, rounds, m }; });
    const withData = rows.filter(r => r.m && r.m.n >= (X.minN || 1) && (!X.groups.length || X.groups.includes(r.group)));
    let selKeys = X.selBy[pool];
    if (!Array.isArray(selKeys)) selKeys = withData.map(r => r.key);
    selKeys = selKeys.filter(k => withData.some(r => r.key === k));
    const sel = withData.filter(r => selKeys.includes(r.key));
    sel.forEach((r, i) => (r.col = PAL[i % PAL.length]));
    return { U, rows, withData, sel, noData: rows.filter(r => !r.rs.length), filteredOut: rows.filter(r => r.rs.length && !withData.includes(r)) };
  }

  /* ---------- gráficos del explorador ---------- */
  function niceR(lo, hi, pad = 0.1) { if (lo === hi) { lo -= 1; hi += 1; } const d = hi - lo; return [lo - d * pad, hi + d * pad]; }
  const ticks = (lo, hi, n = 5) => { const step = (hi - lo) / n; const p = Math.pow(10, Math.floor(Math.log10(step))); const s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= step) || step; const out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) out.push(+v.toFixed(6)); return out; };
  const empty = t => `<p class="muted" style="padding:20px 0;text-align:center">${t || "Sin datos para este gráfico con los filtros actuales."}</p>`;

  function wKpis(w, D) {
    const sel = D.sel;
    return `<div class="kpis">${w.metrics.map(k => {
      const v = sel.map(r => ({ r, v: val(r.m, k) })).filter(x => x.v != null);
      if (!v.length) return KPI(XM[k].l, "—", "sin datos");
      const lead = v.reduce((a, b) => (better(k, b.v, a.v) ? b : a));
      const L = lpgaOf(k);
      return KPI(XM[k].l, fmt(k, mean(v.map(x => x.v)), w.opts.d), `Lidera ${esc(shortName(lead.r.p.n))} (${fmt(k, lead.v, w.opts.d)})${L != null ? ` · LPGA ${fmt(k, L)}` : ""}`);
    }).join("")}</div><p class="muted" style="font-size:11.5px;margin:8px 0 0">Valor grande: media de las jugadoras seleccionadas (cada una cuenta igual).</p>`;
  }
  function wTable(w, D) {
    const o = w.opts, ks = w.metrics;
    if (!D.sel.length) return empty();
    const srt = D.sel.slice().sort((a, b) => { const x = val(a.m, o.sort), y = val(b.m, o.sort); if (x == null) return 1; if (y == null) return -1; return o.asc ? x - y : y - x; });
    const heat = (k, v) => {
      if (!o.heat || v == null) return "";
      const vals = D.sel.map(r => val(r.m, k)).filter(x => x != null); if (vals.length < 2) return "";
      const lo = Math.min(...vals), hi = Math.max(...vals); if (hi === lo) return "";
      let t = (v - lo) / (hi - lo); if (XM[k].low) t = 1 - t;
      return t >= 0.67 ? "background:var(--good-soft);color:var(--good)" : t <= 0.33 ? "background:var(--bad-soft);color:var(--bad)" : "";
    };
    const avg = k => { const v = D.sel.map(r => val(r.m, k)).filter(x => x != null); return v.length ? mean(v) : null; };
    return `<div class="tw"><table><thead><tr><th>Jugadora</th>${ks.map(k => `<th class="n sort" data-wsort="${w.id}:${k}" title="${esc(XM[k].l)}">${esc(XM[k].s)}${o.sort === k ? (o.asc ? " ▲" : " ▼") : ""}</th>`).join("")}</tr></thead><tbody>
      ${srt.map(r => `<tr><td style="white-space:nowrap"><i class="dot" style="background:${r.col}"></i><b>${esc(r.p.n)}</b>${tag(r)} ${r.m.n < E.SMALL_N ? `<span class="chip warn" title="Menos de ${E.SMALL_N} vueltas">n&lt;${E.SMALL_N}</span>` : ""}<div class="muted" style="font-size:11.5px">${esc(r.group || "")}</div></td>${ks.map(k => `<td class="n"><span class="heat" style="${heat(k, val(r.m, k))}">${fmt(k, val(r.m, k), o.d)}</span></td>`).join("")}</tr>`).join("")}
      ${o.avg ? `<tr class="lp"><td>Media de la selección</td>${ks.map(k => `<td class="n">${k === "n" ? f(avg(k), 1) : fmt(k, avg(k), o.d)}</td>`).join("")}</tr>` : ""}
      ${o.lpga ? `<tr class="lp"><td>Media LPGA 2026</td>${ks.map(k => `<td class="n">${fmt(k, lpgaOf(k), o.d)}</td>`).join("")}</tr>` : ""}
    </tbody></table></div><p class="muted" style="font-size:11.5px;margin:6px 0 0">Pulsa una columna para ordenar.${o.heat ? " Verde: mejor tercio de la selección; rojo: peor tercio." : ""}</p>`;
  }
  function wBars(w, D) {
    const k = w.metrics[0], M = XM[k];
    const it = D.sel.map(r => ({ r, v: val(r.m, k) })).filter(x => x.v != null).sort((a, b) => (M.low ? a.v - b.v : b.v - a.v));
    if (!it.length) return empty();
    const L = w.opts.lpga ? lpgaOf(k) : null, avg = mean(it.map(x => x.v));
    const diverge = true;
    const base = M.sign ? 0 : avg;
    const all = it.map(x => x.v).concat(L != null ? [L] : [], [base, avg]);
    const [lo, hi] = niceR(Math.min(...all), Math.max(...all), 0.08);
    const W = 620, rowH = 26, Lm = 150, Rm = 60, T = 8, H = T + it.length * rowH + 26;
    const X0 = v => Lm + ((W - Lm - Rm) * (v - lo)) / (hi - lo);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M.l)}">`;
    ticks(lo, hi, 5).forEach(t => (s += `<line x1="${X0(t)}" x2="${X0(t)}" y1="${T}" y2="${H - 22}" stroke="var(--line)"/><text x="${X0(t)}" y="${H - 8}" text-anchor="middle">${fmt(k, t, M.d > 1 ? 1 : M.d)}</text>`));
    it.forEach((x, i) => {
      const y = T + i * rowH + 4, a = X0(base), b = X0(x.v);
      const good = diverge ? (M.low ? x.v <= base : x.v >= base) : true;
      s += `<text x="${Lm - 8}" y="${y + 13}" text-anchor="end" style="font-weight:600;fill:var(--fg)">${esc(shortName(x.r.p.n))}</text>
        <rect x="${Math.min(a, b)}" y="${y}" width="${Math.max(2, Math.abs(b - a))}" height="${rowH - 9}" rx="4" fill="${good ? "var(--good)" : "var(--bad)"}" opacity=".8"><title>${esc(`${x.r.p.n}: ${fmt(k, x.v)}`)}</title></rect>
        <text x="${Math.max(a, b) + 6}" y="${y + 13}" style="font-weight:600;fill:var(--fg)">${fmt(k, x.v)}</text>`;
    });
    if (L != null) s += `<line x1="${X0(L)}" x2="${X0(L)}" y1="${T - 4}" y2="${H - 22}" stroke="var(--fg)" stroke-dasharray="4 3" stroke-width="1.3"/><text x="${X0(L) + 4}" y="${T + 6}" style="font-size:10px;fill:var(--fg)">LPGA ${fmt(k, L)}</text>`;
    s += `<line x1="${X0(base)}" x2="${X0(base)}" y1="${T - 2}" y2="${H - 22}" stroke="var(--fg3)" stroke-width="1"/>`;
    return `<div class="chart">${s}</svg></div><p class="muted" style="font-size:11.5px;margin:4px 0 0">Ordenadas de mejor a peor. Las barras salen ${base === 0 ? "del par (0)" : `de la media de la selección (${fmt(k, avg)})`}: verde = mejor, rojo = peor.</p>`;
  }
  function wRadar(w, D) {
    const ks = w.metrics.filter(k => XM[k]);
    const S = D.sel.filter(r => ks.some(k => val(r.m, k) != null));
    if (ks.length < 3 || !S.length) return empty(ks.length < 3 ? "Elige al menos 3 estadísticas." : null);
    const rng = {}; ks.forEach(k => { const v = S.map(r => val(r.m, k)).filter(x => x != null).concat(lpgaOf(k) != null ? [lpgaOf(k)] : []); let lo = Math.min(...v), hi = Math.max(...v); if (lo === hi) { lo -= 1; hi += 1; } rng[k] = [lo, hi]; });
    const norm = (k, v) => { if (v == null) return null; const [lo, hi] = rng[k]; let t = (v - lo) / (hi - lo); if (XM[k].low) t = 1 - t; return 0.12 + 0.88 * t; };
    const W = 440, H = 380, cx = W / 2, cy = 192, R = 140, n = ks.length;
    const pt = (i, r) => [cx + r * Math.sin((2 * Math.PI * i) / n), cy - r * Math.cos((2 * Math.PI * i) / n)];
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Radar">`;
    [0.25, 0.5, 0.75, 1].forEach(z => (s += `<polygon points="${ks.map((_, i) => pt(i, R * z).join(",")).join(" ")}" fill="none" stroke="var(--line2)" stroke-width="${z === 1 ? 1.2 : 0.7}"/>`));
    ks.forEach((k, i) => { const [x, y] = pt(i, R + 16), [x0, y0] = pt(i, R); s += `<line x1="${cx}" y1="${cy}" x2="${x0}" y2="${y0}" stroke="var(--line)"/><text x="${x}" y="${y + 4}" text-anchor="${Math.abs(x - cx) < 10 ? "middle" : x > cx ? "start" : "end"}" style="font-size:10.5px;font-weight:600">${esc(XM[k].s)}</text>`; });
    if (ks.every(k => lpgaOf(k) != null)) s += `<polygon points="${ks.map((k, i) => pt(i, R * norm(k, lpgaOf(k))).join(",")).join(" ")}" fill="none" stroke="var(--fg)" stroke-dasharray="4 3" stroke-width="1.3"><title>Media LPGA</title></polygon>`;
    S.forEach(r => {
      const P = ks.map((k, i) => { const z = norm(k, val(r.m, k)); return z == null ? null : pt(i, R * z); });
      if (P.every(Boolean)) s += `<polygon points="${P.map(p => p.join(",")).join(" ")}" fill="${r.col}" fill-opacity=".1" stroke="${r.col}" stroke-width="2"><title>${esc(r.p.n)}</title></polygon>`;
      P.forEach((p, i) => p && (s += `<circle cx="${p[0]}" cy="${p[1]}" r="3.2" fill="${r.col}"><title>${esc(`${r.p.n} · ${XM[ks[i]].l}: ${fmt(ks[i], val(r.m, ks[i]))}`)}</title></circle>`));
    });
    return `<div class="chart">${s}</svg></div>${legend(S)}<p class="muted" style="font-size:11.5px;margin:4px 0 0">Escala relativa a la selección${ks.every(k => lpgaOf(k) != null) ? " y a la media LPGA (línea discontinua)" : ""}: el borde es la mejor, el centro la peor. Pasa el ratón por un punto para ver el valor.</p>`;
  }
  function wScatter(w, D) {
    const xk = w.x, yk = w.y;
    const P = D.sel.map(r => ({ r, x: val(r.m, xk), y: val(r.m, yk) })).filter(p => p.x != null && p.y != null);
    if (!P.length) return empty();
    const Lx = w.opts.lpga ? lpgaOf(xk) : null, Ly = w.opts.lpga ? lpgaOf(yk) : null;
    const xs = P.map(p => p.x).concat(Lx != null ? [Lx] : []), ys = P.map(p => p.y).concat(Ly != null ? [Ly] : []);
    const [x0, x1] = niceR(Math.min(...xs), Math.max(...xs), 0.14), [y0, y1] = niceR(Math.min(...ys), Math.max(...ys), 0.14);
    const W = 540, H = 360, L = 50, R = 18, T = 16, B = 42;
    const Xs = v => L + ((W - L - R) * (v - x0)) / (x1 - x0), Ys = v => T + ((H - T - B) * (y1 - v)) / (y1 - y0);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Dispersión">`;
    ticks(x0, x1, 5).forEach(t => (s += `<line x1="${Xs(t)}" x2="${Xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${Xs(t)}" y="${H - B + 15}" text-anchor="middle">${fmt(xk, t, 1)}</text>`));
    ticks(y0, y1, 5).forEach(t => (s += `<line x1="${L}" x2="${W - R}" y1="${Ys(t)}" y2="${Ys(t)}" stroke="var(--line)"/><text x="${L - 6}" y="${Ys(t) + 4}" text-anchor="end">${fmt(yk, t, 1)}</text>`));
    /* esquina «mejor en las dos» */
    const gx = XM[xk].low ? L + 6 : W - R - 6, gy = XM[yk].low ? H - B - 8 : T + 12;
    s += `<text x="${gx}" y="${gy}" text-anchor="${XM[xk].low ? "start" : "end"}" style="font-size:10px;font-weight:700;fill:var(--good)">mejor en las dos ↗</text>`.replace("↗", XM[xk].low ? (XM[yk].low ? "↙" : "↖") : XM[yk].low ? "↘" : "↗");
    if (Lx != null) s += `<line x1="${Xs(Lx)}" x2="${Xs(Lx)}" y1="${T}" y2="${H - B}" stroke="var(--fg3)" stroke-dasharray="4 3"/>`;
    if (Ly != null) s += `<line x1="${L}" x2="${W - R}" y1="${Ys(Ly)}" y2="${Ys(Ly)}" stroke="var(--fg3)" stroke-dasharray="4 3"/>`;
    if (Lx != null || Ly != null) s += `<text x="${Lx != null ? Xs(Lx) + 4 : L + 4}" y="${Ly != null ? Ys(Ly) - 5 : T + 10}" style="font-size:10px">media LPGA</text>`;
    s += `<text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" style="font-weight:600">${esc(XM[xk].l)}</text><text transform="translate(13,${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" style="font-weight:600">${esc(XM[yk].l)}</text>`;
    P.forEach(p => { const rr = Math.max(5, Math.min(13, 3 + Math.sqrt(p.r.m.n) * 1.5)); s += `<circle cx="${Xs(p.x)}" cy="${Ys(p.y)}" r="${rr}" fill="${p.r.col}" fill-opacity=".8" stroke="#fff" stroke-width="1.2"><title>${esc(`${p.r.p.n}: ${fmt(xk, p.x)} · ${fmt(yk, p.y)} (${p.r.m.n} vueltas)`)}</title></circle>${w.opts.labels ? `<text x="${Xs(p.x) + rr + 3}" y="${Ys(p.y) + 4}" style="font-weight:600;fill:var(--fg)">${esc(first(p.r.p.n))}</text>` : ""}`; });
    return `<div class="chart">${s}</svg></div><p class="muted" style="font-size:11.5px;margin:4px 0 0">Tamaño del punto = número de vueltas.</p>`;
  }
  function wLine(w, D) {
    const k = w.metrics[0], o = w.opts, per = o.per || "vuelta", sm = +o.smooth || 0;
    const series = D.sel.map(r => {
      let pts;
      if (per === "torneo") {
        const ev = {}; r.rounds.forEach(x => { (ev[x.event] = ev[x.event] || []).push(x); });
        pts = Object.values(ev).map(xs => ({ t: Date.parse(xs[0].date || "") || null, y: val(E.compute(xs, "todas"), k), lab: xs[0].event })).filter(p => p.t && p.y != null);
      } else pts = r.rounds.map(x => ({ t: Date.parse(x.date || "") || null, y: roundVal(x, k), lab: `${x.event}${x.rnd ? " V" + x.rnd : ""}` })).filter(p => p.t && p.y != null);
      pts.sort((a, b) => a.t - b.t);
      if (sm > 1) pts = pts.map((p, i) => ({ ...p, raw: p.y, y: mean(pts.slice(Math.max(0, i - sm + 1), i + 1).map(q => q.y)) }));
      return { r, pts };
    }).filter(s => s.pts.length);
    if (!series.length) return empty("Sin vueltas con fecha para este gráfico.");
    const ts = series.flatMap(s => s.pts.map(p => p.t)), ys = series.flatMap(s => s.pts.flatMap(p => [p.y, p.raw].filter(v => v != null)));
    const L0 = lpgaOf(k);
    const [t0, t1] = ts.length > 1 && Math.min(...ts) !== Math.max(...ts) ? [Math.min(...ts), Math.max(...ts)] : [Math.min(...ts) - 864e5 * 7, Math.max(...ts) + 864e5 * 7];
    const [y0, y1] = niceR(Math.min(...ys, ...(L0 != null && o.lpga ? [L0] : [])), Math.max(...ys, ...(L0 != null && o.lpga ? [L0] : [])), 0.12);
    const W = 760, H = 260, L = 46, R = 16, T = 12, B = 34;
    const Xs = t => L + ((W - L - R) * (t - t0)) / (t1 - t0 || 1), Ys = v => T + ((H - T - B) * (y1 - v)) / (y1 - y0);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución">`;
    ticks(y0, y1, 5).forEach(v => (s += `<line x1="${L}" x2="${W - R}" y1="${Ys(v)}" y2="${Ys(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Ys(v) + 4}" text-anchor="end">${fmt(k, v, 1)}</text>`));
    /* marcas de mes */
    const d0 = new Date(t0); d0.setDate(1); const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const months = []; for (let d = new Date(d0); d.getTime() <= t1; d.setMonth(d.getMonth() + 1)) if (d.getTime() >= t0 - 864e5 * 3) months.push(new Date(d));
    const stepM = Math.max(1, Math.ceil(months.length / 10));
    months.forEach((d, i) => { if (i % stepM) return; const x = Xs(d.getTime()); s += `<line x1="${x}" x2="${x}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${x}" y="${H - B + 15}" text-anchor="middle" style="font-size:10px">${MES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}</text>`; });
    if (o.lpga && L0 != null) s += `<line x1="${L}" x2="${W - R}" y1="${Ys(L0)}" y2="${Ys(L0)}" stroke="var(--fg)" stroke-dasharray="4 3"/><text x="${W - R}" y="${Ys(L0) - 4}" text-anchor="end" style="font-size:10px;fill:var(--fg)">media LPGA</text>`;
    series.forEach(se => {
      if (sm > 1) se.pts.forEach(p => (s += `<circle cx="${Xs(p.t)}" cy="${Ys(p.raw)}" r="2.4" fill="${se.r.col}" opacity=".35"/>`));
      s += `<polyline points="${se.pts.map(p => Xs(p.t) + "," + Ys(p.y)).join(" ")}" fill="none" stroke="${se.r.col}" stroke-width="2.2" stroke-linejoin="round"/>`;
      se.pts.forEach(p => (s += `<circle cx="${Xs(p.t)}" cy="${Ys(p.y)}" r="${sm > 1 ? 2.6 : 3.6}" fill="${se.r.col}"><title>${esc(`${se.r.p.n} · ${dShort(new Date(p.t).toISOString().slice(0, 10))} · ${p.lab}: ${fmt(k, sm > 1 ? p.raw : p.y)}${sm > 1 ? ` (media móvil ${fmt(k, p.y)})` : ""}`)}</title></circle>`));
    });
    return `<div class="chart">${s}</svg></div>${legend(series.map(x => x.r))}<p class="muted" style="font-size:11.5px;margin:4px 0 0">${per === "torneo" ? "Un punto por torneo (media de sus vueltas)." : "Un punto por vuelta."}${sm > 1 ? ` Línea: media de las últimas ${sm}; puntos claros: valor real.` : ""}</p>`;
  }
  function wDist(w, D) {
    const k = w.metrics[0];
    const rows = D.sel.map(r => ({ r, v: r.rounds.map(x => roundVal(x, k)).filter(v => v != null).sort((a, b) => a - b) })).filter(x => x.v.length);
    if (!rows.length) return empty();
    const q = (a, p) => { const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return a[lo] + (a[hi] - a[lo]) * (i - lo); };
    const all = rows.flatMap(x => x.v);
    const [lo, hi] = niceR(Math.min(...all), Math.max(...all), 0.06);
    const W = 620, rowH = 34, Lm = 150, Rm = 70, T = 6, H = T + rows.length * rowH + 26;
    const Xs = v => Lm + ((W - Lm - Rm) * (v - lo)) / (hi - lo);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Distribución">`;
    ticks(lo, hi, 6).forEach(t => (s += `<line x1="${Xs(t)}" x2="${Xs(t)}" y1="${T}" y2="${H - 22}" stroke="var(--line)"/><text x="${Xs(t)}" y="${H - 8}" text-anchor="middle">${fmt(k, t, XM[k].d > 1 ? 1 : XM[k].d)}</text>`));
    rows.forEach((x, i) => {
      const y = T + i * rowH + rowH / 2, a = x.v, q1 = q(a, 0.25), q2 = q(a, 0.5), q3 = q(a, 0.75);
      s += `<text x="${Lm - 8}" y="${y + 4}" text-anchor="end" style="font-weight:600;fill:var(--fg)">${esc(shortName(x.r.p.n))}</text>
        <line x1="${Xs(a[0])}" x2="${Xs(a[a.length - 1])}" y1="${y}" y2="${y}" stroke="${x.r.col}" stroke-width="1.4" opacity=".6"/>
        <rect x="${Xs(q1)}" y="${y - 8}" width="${Math.max(2, Xs(q3) - Xs(q1))}" height="16" rx="4" fill="${x.r.col}" opacity=".22" stroke="${x.r.col}"/>
        <line x1="${Xs(q2)}" x2="${Xs(q2)}" y1="${y - 9}" y2="${y + 9}" stroke="${x.r.col}" stroke-width="2.6"/>`;
      a.forEach(v => (s += `<circle cx="${Xs(v)}" cy="${y}" r="2.6" fill="${x.r.col}" opacity=".75"><title>${esc(`${x.r.p.n}: ${fmt(k, v)}`)}</title></circle>`));
      s += `<text x="${W - Rm + 8}" y="${y + 4}" style="font-size:10.5px">${a.length} v. · med. ${fmt(k, q2)}</text>`;
    });
    return `<div class="chart">${s}</svg></div><p class="muted" style="font-size:11.5px;margin:4px 0 0">Cada punto es una vuelta. Caja: la mitad central de sus vueltas; raya gruesa: la mediana; línea: de la mejor a la peor.</p>`;
  }
  function wHeat(w, D) {
    const ks = w.metrics;
    if (!D.sel.length) return empty();
    const cell = (k, v) => {
      if (v == null) return `<td class="n muted">—</td>`;
      const vals = D.sel.map(r => val(r.m, k)).filter(x => x != null);
      const lo = Math.min(...vals), hi = Math.max(...vals);
      let t = hi === lo ? 0.5 : (v - lo) / (hi - lo); if (XM[k].low) t = 1 - t;
      const col = t >= 0.5 ? `color-mix(in srgb, var(--good) ${Math.round((t - 0.5) * 2 * 42)}%, transparent)` : `color-mix(in srgb, var(--bad) ${Math.round((0.5 - t) * 2 * 42)}%, transparent)`;
      return `<td class="n" style="background:${col};font-weight:600">${fmt(k, v)}</td>`;
    };
    return `<div class="tw"><table class="heatmap"><thead><tr><th>Jugadora</th>${ks.map(k => `<th class="n" title="${esc(XM[k].l)}">${esc(XM[k].s)}</th>`).join("")}</tr></thead><tbody>
      ${D.sel.map(r => `<tr><td style="white-space:nowrap"><i class="dot" style="background:${r.col}"></i>${esc(shortName(r.p.n))}${tag(r)}</td>${ks.map(k => cell(k, val(r.m, k))).join("")}</tr>`).join("")}
    </tbody></table></div><p class="muted" style="font-size:11.5px;margin:6px 0 0">Verde más intenso = mejor de la selección en esa estadística; rojo = peor. Es relativo: con dos jugadoras, una siempre es verde y otra roja.</p>`;
  }
  const legend = rows => `<div class="legend">${rows.map(r => `<span><i style="background:${r.col}"></i>${esc(r.p.n)}</span>`).join("")}</div>`;
  const RENDER = { kpis: wKpis, table: wTable, bars: wBars, radar: wRadar, scatter: wScatter, line: wLine, dist: wDist, heat: wHeat };

  /* ---------- editor de un gráfico ---------- */
  function metricOptions(sel, allowExtra, perRound) {
    return MGROUPS.map(([g, ks]) => `<optgroup label="${esc(g)}">${ks.filter(k => (!perRound || !XM[k].noRound)).map(k => `<option value="${k}" ${k === sel ? "selected" : ""}>${esc(XM[k].l)}</option>`).join("")}</optgroup>`).join("");
  }
  function editor(w) {
    const T = WT[w.type];
    const checks = T.multi ? `<div class="fld"><label>Estadísticas <span class="muted" style="text-transform:none;letter-spacing:0">(${w.metrics.length} elegidas${T.max ? `, máximo ${T.max}` : ""})</span></label><div class="mgrid">${MGROUPS.map(([g, ks]) => `<div><div class="mg-t">${esc(g)}</div>${ks.map(k => `<label class="ck"><input type="checkbox" data-wm="${k}" ${w.metrics.includes(k) ? "checked" : ""}> ${esc(XM[k].l)}</label>`).join("")}</div>`).join("")}</div></div>` : "";
    const one = T.one ? `<div class="fld"><label>Estadística</label><select class="inp" data-wf="metric">${metricOptions(w.metrics[0], true, T.perRound)}</select></div>` : "";
    const xy = T.xy ? `<div class="row" style="align-items:flex-start"><div class="fld" style="flex:1;min-width:200px"><label>Eje X</label><select class="inp" data-wf="x">${metricOptions(w.x)}</select></div><div class="fld" style="flex:1;min-width:200px"><label>Eje Y</label><select class="inp" data-wf="y">${metricOptions(w.y)}</select></div></div>` : "";
    const o = w.opts || {};
    const opt = [];
    if (["table", "bars", "scatter", "line"].includes(w.type)) opt.push(`<label class="ck"><input type="checkbox" data-wo="lpga" ${o.lpga ? "checked" : ""}> Referencia LPGA</label>`);
    if (w.type === "table") opt.push(`<label class="ck"><input type="checkbox" data-wo="heat" ${o.heat ? "checked" : ""}> Colorear mejor/peor</label><label class="ck"><input type="checkbox" data-wo="avg" ${o.avg ? "checked" : ""}> Fila con la media</label>`);
    if (w.type === "scatter") opt.push(`<label class="ck"><input type="checkbox" data-wo="labels" ${o.labels ? "checked" : ""}> Nombres en los puntos</label>`);
    if (w.type === "line") opt.push(`<label>Puntos <select class="inp sm" data-wo="per"><option value="vuelta" ${o.per !== "torneo" ? "selected" : ""}>por vuelta</option><option value="torneo" ${o.per === "torneo" ? "selected" : ""}>por torneo</option></select></label><label>Suavizado <select class="inp sm" data-wo="smooth">${[[0, "ninguno"], [3, "media de 3"], [5, "media de 5"], [8, "media de 8"]].map(([v, l]) => `<option value="${v}" ${+o.smooth === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`);
    if (["table", "kpis"].includes(w.type)) opt.push(`<label>Decimales <select class="inp sm" data-wo="d">${["auto", 0, 1, 2, 3].map(v => `<option value="${v}" ${String(o.d ?? "auto") === String(v) ? "selected" : ""}>${v === "auto" ? "automático" : v}</option>`).join("")}</select></label>`);
    return `<div class="weditor">
      <div class="row" style="align-items:flex-start">
        <div class="fld" style="flex:2;min-width:220px"><label>Título</label><input class="inp" data-wf="title" value="${esc(w.title || "")}" maxlength="80"></div>
        <div class="fld" style="flex:1;min-width:180px"><label>Tipo de gráfico</label><select class="inp" data-wf="type">${Object.entries(WT).map(([k, t]) => `<option value="${k}" ${k === w.type ? "selected" : ""}>${esc(t.l)}</option>`).join("")}</select></div>
        <div class="fld" style="flex:1;min-width:150px"><label>Tamaño</label><select class="inp" data-wf="size">${Object.entries(SIZES).map(([k, l]) => `<option value="${k}" ${k === w.size ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      </div>
      <p class="muted" style="margin:-4px 0 10px;font-size:12px">${esc(T.d)}</p>
      ${one}${xy}${checks}
      ${opt.length ? `<div class="row" style="gap:16px;margin-bottom:10px">${opt.join("")}</div>` : ""}
      <div class="row"><button class="btn pri sm" data-wdone="${w.id}">Hecho</button></div>
    </div>`;
  }
  function convertWidget(w, type) {
    const T = WT[type], pool = w.metrics && w.metrics.length ? w.metrics : [w.x || "tp", w.y || "gir"];
    w.type = type;
    if (T.one) w.metrics = [pool.find(k => !T.perRound || !XM[k].noRound) || "tp"];
    else if (T.xy) { w.x = w.x || pool[0] || "gir"; w.y = w.y || pool[1] || "scr"; if (w.x === w.y) w.y = w.x === "scr" ? "gir" : "scr"; }
    else { w.metrics = pool.slice(0, T.max || 30); if (T.min && w.metrics.length < T.min) w.metrics = ["birdiePct", "bogeys", "gir", "fir", "scr", "putts"]; }
    w.opts = Object.assign({ lpga: true, heat: true, avg: true, labels: true, per: "vuelta", smooth: 3, d: "auto" }, w.opts || {});
    if (!w.title || Object.values(WT).some(t => t.l === w.title)) w.title = T.l;
  }

  /* ---------- página del explorador ---------- */
  function renderExplore(pool, $app, shell, bindShell) {
    st.selPool = pool;
    const D = exploreData(pool);
    const gname = pool === "ncaa" ? "Universidad" : pool === "nac" ? "Categoría" : "Universidad / categoría";
    const groups = [...new Set(D.rows.filter(r => r.m).map(r => r.group).filter(Boolean))].sort();
    const views = store.get("views", []);
    const selKeys = D.sel.map(r => r.key);
    const ctl = `
      <section class="card glass noprint">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div><h2>Explorador</h2><div class="muted">Elige jugadoras, vueltas y estadísticas; añade, cambia o quita gráficos. Tu diseño se guarda en este navegador.</div></div>
          <div class="row" style="gap:8px">
            ${views.length ? `<select class="inp sm" id="xview" aria-label="Vistas guardadas" style="width:auto"><option value="">Vistas guardadas (${views.length})…</option>${views.map((v, i) => `<option value="${i}" ${X._view === v.name ? "selected" : ""}>${esc(v.name)}</option>`).join("")}</select>` : ""}
            ${X._view ? `<button class="btn sm danger" id="xdelv" title="Borrar la vista «${esc(X._view)}»">Borrar vista</button>` : ""}
            <button class="btn sm" id="xsave">Guardar vista</button>
            <button class="btn sm" id="xcsv">Exportar CSV</button>
            <button class="btn sm" id="xprint">Imprimir / PDF</button>
            <button class="btn sm danger" id="xreset" title="Volver al diseño inicial">Restablecer</button>
          </div>
        </div>
        ${pool === "all" ? `<div class="warnbox" style="margin-top:12px"><b>Estás mezclando NCAA y Nacional.</b> Solo tiene sentido para elegir un equipo nacional. Los campos de EE. UU. y de España no tienen la misma dificultad y los scores no están ajustados por campo: compara con prudencia.</div>` : ""}
        <div class="filters">
          <div class="fld"><label>Vueltas</label><div class="seg"><button data-xf="type:torneo" aria-pressed="${X.type === "torneo"}">Torneo</button><button data-xf="type:practica" aria-pressed="${X.type === "practica"}">Práctica</button><button data-xf="type:todas" aria-pressed="${X.type === "todas"}">Todas</button></div></div>
          <div class="fld"><label>Informes</label><div class="seg"><button data-xf="scope:all" aria-pressed="${X.scope === "all"}">Todos (unidos)</button><button data-xf="scope:last" aria-pressed="${X.scope === "last"}">Solo el último</button></div></div>
          <div class="fld"><label for="xfrom">Desde</label><input class="inp sm" type="date" id="xfrom" value="${esc(X.from)}"></div>
          <div class="fld"><label for="xto">Hasta</label><input class="inp sm" type="date" id="xto" value="${esc(X.to)}"></div>
          <div class="fld"><label for="xlast">Últimas vueltas</label><select class="inp sm" id="xlast">${[[0, "Todas"], [5, "Últimas 5"], [10, "Últimas 10"], [15, "Últimas 15"], [20, "Últimas 20"]].map(([v, l]) => `<option value="${v}" ${+X.lastN === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
          <div class="fld"><label for="xmin">Mínimo de vueltas</label><select class="inp sm" id="xmin">${[1, 3, 5, 8, 10, 15].map(v => `<option value="${v}" ${+X.minN === v ? "selected" : ""}>${v === 1 ? "Sin mínimo" : "≥ " + v}</option>`).join("")}</select></div>
        </div>
        ${groups.length > 1 ? `<div class="fld" style="margin-top:10px"><label>${esc(gname)}</label><div class="pick">${groups.map(g => `<button data-xg="${esc(g)}" aria-pressed="${X.groups.includes(g)}">${esc(g)}</button>`).join("")}${X.groups.length ? `<button data-xg="" aria-pressed="false">Quitar filtro</button>` : ""}</div></div>` : ""}
        <div class="fld" style="margin-top:6px"><label>Jugadoras <span class="muted" style="text-transform:none;letter-spacing:0">(${D.sel.length} de ${D.withData.length} con datos)</span></label>
          <div class="pick">${D.withData.map(r => `<button data-xp="${r.key}" aria-pressed="${selKeys.includes(r.key)}">${selKeys.includes(r.key) ? `<i class="dot" style="background:${(D.sel.find(x => x.key === r.key) || {}).col}"></i>` : ""}${esc(r.p.n)}${pool === "all" ? ` · ${r.mode === "ncaa" ? "NCAA" : "Nac."}` : ""} <span style="opacity:.75">${r.m.n}</span></button>`).join("")}
            ${D.withData.length > 1 ? `<button data-xp="*all" aria-pressed="false">Todas</button><button data-xp="*none" aria-pressed="false">Ninguna</button>` : ""}</div>
          ${!D.withData.length ? `<div class="infobox">Ninguna jugadora tiene vueltas con estos filtros. ${X.type === "torneo" ? "Prueba con «Todas» las vueltas, " : ""}quita las fechas o baja el mínimo de vueltas.</div>` : ""}
          ${D.filteredOut.length ? `<div class="muted" style="font-size:12px">Fuera por los filtros: ${D.filteredOut.map(r => esc(r.p.n)).join(", ")}.</div>` : ""}
          <details style="margin-top:6px"><summary class="muted" style="cursor:pointer;font-size:12.5px">Sin ningún informe (${D.noData.length})</summary><div class="row" style="gap:6px;margin-top:6px">${D.noData.map(r => `<a class="chip" href="#/${r.mode}/p/${r.p.id}">${esc(r.p.n)}</a>`).join("")}</div></details>
        </div>
      </section>`;
    const cards = X.widgets.map((w, i) => {
      let body;
      try { body = RENDER[w.type] ? RENDER[w.type](w, D) : empty("Tipo de gráfico desconocido."); } catch (e) { console.error(e); body = `<div class="badbox">No se ha podido dibujar: ${esc(e.message)}</div>`; }
      return `<section class="card glass wcard w-${w.size || "m"}" data-wid="${w.id}">
        <div class="whead"><h3 style="margin:0">${esc(w.title || WT[w.type].l)}</h3>
          <div class="wtools noprint">
            <button class="icon-btn sm" data-wa="edit:${w.id}" title="Editar" aria-label="Editar gráfico">⚙</button>
            <button class="icon-btn sm" data-wa="up:${w.id}" title="Subir" aria-label="Subir" ${i === 0 ? "disabled" : ""}>↑</button>
            <button class="icon-btn sm" data-wa="down:${w.id}" title="Bajar" aria-label="Bajar" ${i === X.widgets.length - 1 ? "disabled" : ""}>↓</button>
            <button class="icon-btn sm" data-wa="dup:${w.id}" title="Duplicar" aria-label="Duplicar">⧉</button>
            <button class="icon-btn sm" data-wa="del:${w.id}" title="Quitar" aria-label="Quitar gráfico">✕</button>
          </div></div>
        ${X._edit === w.id ? editor(w) : ""}
        ${body}
      </section>`;
    }).join("");
    const add = `<section class="card glass noprint addw"><h3 style="margin:0 0 10px">Añadir gráfico</h3><div class="row" style="gap:8px">${Object.entries(WT).map(([k, t]) => `<button class="btn sm" data-wadd="${k}" title="${esc(t.d)}">＋ ${esc(t.l)}</button>`).join("")}</div></section>`;
    const printHead = `<div class="printonly"><h2>Explorador · ${esc(POOLS[pool])}</h2><p>${esc(filterText(D))}</p></div>`;
    $app.innerHTML = shell("sel", `${subnav("sel", pool)}${ctl}${printHead}<div class="wgrid">${cards}</div>${add}`);
    bindShell();
    bindExplore(pool, D, $app, shell, bindShell);
  }
  function filterText(D) {
    return `${D.sel.length} jugadoras · vueltas: ${X.type === "torneo" ? "de torneo" : X.type === "practica" ? "de práctica" : "todas"}${X.from ? " desde " + dShort(X.from) : ""}${X.to ? " hasta " + dShort(X.to) : ""}${X.lastN ? ` · últimas ${X.lastN}` : ""}${X.minN > 1 ? ` · mínimo ${X.minN} vueltas` : ""} · ${X.scope === "last" ? "último informe" : "todos los informes"}`;
  }
  function bindExplore(pool, D, $app, shell, bindShell) {
    const re = () => { saveX(); const y = window.scrollY; renderExplore(pool, $app, shell, bindShell); window.scrollTo(0, y); };
    $app.querySelectorAll("[data-xf]").forEach(b => b.addEventListener("click", () => { const [k, v] = b.dataset.xf.split(":"); X[k] = v; re(); }));
    [["xfrom", "from"], ["xto", "to"]].forEach(([id, k]) => $app.querySelector("#" + id).addEventListener("change", e => { X[k] = e.target.value; re(); }));
    $app.querySelector("#xlast").addEventListener("change", e => { X.lastN = +e.target.value; re(); });
    $app.querySelector("#xmin").addEventListener("change", e => { X.minN = +e.target.value; re(); });
    $app.querySelectorAll("[data-xg]").forEach(b => b.addEventListener("click", () => { const g = b.dataset.xg; X.groups = !g ? [] : X.groups.includes(g) ? X.groups.filter(x => x !== g) : X.groups.concat(g); re(); }));
    $app.querySelectorAll("[data-xp]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.xp, cur = D.sel.map(r => r.key);
      X.selBy[pool] = k === "*all" ? D.withData.map(r => r.key) : k === "*none" ? [] : cur.includes(k) ? cur.filter(x => x !== k) : D.withData.map(r => r.key).filter(x => cur.includes(x) || x === k);
      re();
    }));
    $app.querySelectorAll("[data-wsort]").forEach(th => th.addEventListener("click", () => { const [id, k] = th.dataset.wsort.split(":"); const w = X.widgets.find(x => x.id === id); if (w.opts.sort === k) w.opts.asc = !w.opts.asc; else { w.opts.sort = k; w.opts.asc = !!XM[k].low; } re(); }));
    $app.querySelectorAll("[data-wa]").forEach(b => b.addEventListener("click", () => {
      const [a, id] = b.dataset.wa.split(":"), i = X.widgets.findIndex(w => w.id === id);
      if (a === "edit") X._edit = X._edit === id ? null : id;
      if (a === "up" && i > 0) X.widgets.splice(i - 1, 0, X.widgets.splice(i, 1)[0]);
      if (a === "down" && i < X.widgets.length - 1) X.widgets.splice(i + 1, 0, X.widgets.splice(i, 1)[0]);
      if (a === "dup") { const c = clone(X.widgets[i]); c.id = uid(); c.title = (c.title || "") + " (copia)"; X.widgets.splice(i + 1, 0, c); X._edit = c.id; }
      if (a === "del") { X.widgets.splice(i, 1); toast("Gráfico quitado"); }
      re();
    }));
    $app.querySelectorAll("[data-wadd]").forEach(b => b.addEventListener("click", () => {
      const w = { id: uid(), type: "table", metrics: ["tp", "gir", "scr", "putts"], size: "m", opts: {} };
      convertWidget(w, b.dataset.wadd); if (w.type === "table" || w.type === "heat") w.size = "l";
      X.widgets.push(w); X._edit = w.id; saveX(); renderExplore(pool, $app, shell, bindShell);
      const el = $app.querySelector(`[data-wid="${w.id}"]`); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }));
    /* editor */
    const ed = $app.querySelector(".weditor");
    if (ed) {
      const w = X.widgets.find(x => x.id === X._edit);
      ed.querySelectorAll("[data-wf]").forEach(el => el.addEventListener("change", () => {
        const k = el.dataset.wf;
        if (k === "type") convertWidget(w, el.value);
        else if (k === "metric") w.metrics = [el.value];
        else if (k === "title") w.title = el.value;
        else w[k] = el.value;
        re();
      }));
      ed.querySelectorAll("[data-wm]").forEach(el => el.addEventListener("change", () => {
        const k = el.dataset.wm, T = WT[w.type];
        if (el.checked) { if (T.max && w.metrics.length >= T.max) { el.checked = false; toast(`Máximo ${T.max} estadísticas en este gráfico`); return; } w.metrics.push(k); }
        else w.metrics = w.metrics.filter(x => x !== k);
        re();
      }));
      ed.querySelectorAll("[data-wo]").forEach(el => el.addEventListener("change", () => { w.opts[el.dataset.wo] = el.type === "checkbox" ? el.checked : el.value; re(); }));
      ed.querySelector("[data-wdone]").addEventListener("click", () => { X._edit = null; re(); });
    }
    /* vistas, CSV, imprimir */
    $app.querySelector("#xsave").addEventListener("click", () => {
      const name = prompt("Nombre de la vista (por ejemplo «Candidatas Europeo»):"); if (!name) return;
      const views = store.get("views", []); const { _edit, ...cfg } = X;
      const nm = name.trim().slice(0, 60), { _view, ...cfg2 } = cfg;
      const i = views.findIndex(v => v.name === nm); if (i >= 0) views[i].cfg = clone(cfg2); else views.push({ name: nm, cfg: clone(cfg2) });
      store.set("views", views); X._view = nm; toast("Vista guardada en este navegador"); re();
    });
    const xv = $app.querySelector("#xview");
    if (xv) xv.addEventListener("change", e => { const v = store.get("views", [])[+e.target.value]; if (!v) return; X = Object.assign(DEF_X(), clone(v.cfg)); X._view = v.name; re(); toast(`Vista «${v.name}» cargada`); });
    const xd = $app.querySelector("#xdelv");
    if (xd) xd.addEventListener("click", () => { if (!confirm(`¿Borrar la vista «${X._view}»?`)) return; store.set("views", store.get("views", []).filter(v => v.name !== X._view)); X._view = null; re(); toast("Vista borrada"); });
    $app.querySelector("#xreset").addEventListener("click", () => { if (confirm("¿Volver al diseño inicial? Se pierden los cambios no guardados como vista.")) { X = DEF_X(); re(); } });
    $app.querySelector("#xprint").addEventListener("click", () => window.print());
    $app.querySelector("#xcsv").addEventListener("click", () => {
      const ks = MGROUPS.flatMap(g => g[1]);
      const q = v => `"${String(v).replace(/"/g, '""')}"`;
      const lines = [["Jugadora", "Circuito", pool === "nac" ? "Categoría" : "Universidad/categoría", ...ks.map(k => XM[k].l)].map(q).join(";")];
      D.sel.forEach(r => lines.push([r.p.n, r.mode === "ncaa" ? "NCAA" : "Nacional", r.group || "", ...ks.map(k => { const v = val(r.m, k); return v == null ? "" : String(+v.toFixed(3)).replace(".", ","); })].map(q).join(";")));
      lines.push(""); lines.push(q("Filtros: " + filterText(D)));
      const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `estadisticas_${pool}_${new Date().toISOString().slice(0, 10)}.csv`; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    });
  }

  function subnav(active, pool) {
    return `<nav class="subnav noprint"><a href="#/${pool}/sel" aria-current="${active === "sel" ? "page" : "false"}">Explorador</a><a href="#/${pool}/comb" aria-current="${active === "comb" ? "page" : "false"}">Combinaciones de equipo</a><a href="#/${pool}/pair" aria-current="${active === "pair" ? "page" : "false"}">Parejas</a></nav>`;
  }

  /* ========================================================================
     COMBINACIONES
     ======================================================================== */
  /* formatos tipo (para «Otro torneo») */
  const PRESETS = {
    eltc: { l: "Europeo por equipos (6 jugadoras, cuentan 5)", d: "2 vueltas stroke play: cuentan las 5 mejores cada día · después 2 foursomes y 5 individuales.", N: 6, K: 5, R: 2, foursomes: 2, fourball: 0, singles: 5 },
    watc: { l: "Mundial por equipos (3 jugadoras, cuentan 2)", d: "4 vueltas stroke play: cuentan las 2 mejores de cada vuelta.", N: 3, K: 2, R: 4, foursomes: 0, fourball: 0, singles: 0 },
    ncaa: { l: "Universitario NCAA (5 jugadoras, cuentan 4)", d: "3 vueltas stroke play: cuentan las 4 mejores de cada vuelta.", N: 5, K: 4, R: 3, foursomes: 0, fourball: 0, singles: 0 },
    match: { l: "Solo match play", d: "Sin stroke play: foursomes, fourballs e individuales.", N: 6, K: 6, R: 0, foursomes: 2, fourball: 2, singles: 4 },
    custom: { l: "Personalizado", d: "Ajusta los números en «Ajustes avanzados».", N: 4, K: 3, R: 3, foursomes: 0, fourball: 0, singles: 0 },
  };
  /* campos conocidos: pares hoyo a hoyo de la tarjeta */
  const COURSES = {
    hilversum: { l: "Hilversumsche Golf Club", place: "Hilversum (Países Bajos)", pars: [5, 4, 4, 4, 3, 4, 5, 3, 4, 3, 4, 4, 5, 3, 4, 4, 4, 5], src: "tarjeta del club (Hole19)" },
    rungsted: { l: "Rungsted Golf Klub", place: "Rungsted Kyst (Dinamarca)", pars: [4, 4, 3, 4, 4, 3, 4, 4, 4, 4, 5, 4, 4, 4, 3, 5, 4, 5], src: "tarjeta del club (Hole19)" },
    p72: { l: "Campo estándar par 72", place: "4 pares 3 · 10 pares 4 · 4 pares 5", c: { 3: 4, 4: 10, 5: 4 }, generic: true },
    p71: { l: "Campo estándar par 71", place: "4 pares 3 · 11 pares 4 · 3 pares 5", c: { 3: 4, 4: 11, 5: 3 }, generic: true },
    p70: { l: "Campo estándar par 70", place: "4 pares 3 · 12 pares 4 · 2 pares 5", c: { 3: 4, 4: 12, 5: 2 }, generic: true },
    p73: { l: "Campo estándar par 73", place: "3 pares 3 · 11 pares 4 · 4 pares 5", c: { 3: 3, 4: 11, 5: 4 }, generic: true },
  };
  /* próximos torneos por equipos: eligiendo uno se rellena todo */
  const EVENTS = [
    { id: "eltc27", l: "Europeo Absoluto Femenino por Equipos", year: 2027, date: "6–10 jul 2027", fmt: "eltc", course: "hilversum", pool: "all", src: "EGA", match: { re: "european ladies.{0,3} team|europeo absoluto.*equipos|europeo femenino.*equipos", a: "2027-07-05", b: "2027-07-11" } },
    { id: "egtc27", l: "Europeo Sub-18 Femenino por Equipos", year: 2027, date: "6–10 jul 2027", fmt: "eltc", course: "rungsted", pool: "nac", note: "Solo pueden jugar sub-18: comprueba la edad límite en el reglamento y quita a quien no cumpla.", src: "EGA", match: { re: "european girls.{0,3} team|europeo sub.?18.*equipos|europeo.*girls", a: "2027-07-05", b: "2027-07-11" } },
    { id: "watc27", l: "Mundial por Equipos (Espirito Santo)", year: 2027, date: "2027", fmt: "watc", course: "p72", venue: "Royal Golf Dar Es Salam · Rabat (Marruecos)", pool: "all", note: "El recorrido concreto aún no está publicado: se usa un par 72 estándar.", src: "IGF", match: { re: "espirito santo|world amateur team|mundial.*equipos", a: "2027-01-01", b: "2027-12-31" } },
    { id: "ncaa", l: "Torneo universitario NCAA", date: "formato habitual", fmt: "ncaa", course: "p72", pool: "ncaa" },
    { id: "otro", l: "Otro torneo", date: "eliges formato y campo", fmt: null, course: null },
  ];
  const parsCount = pars => ({ 3: pars.filter(x => x === 3).length, 4: pars.filter(x => x === 4).length, 5: pars.filter(x => x === 5).length });
  function courseOf() {
    if (Cc.parsText) { const p = parsePars(Cc.parsText); if (p) return { pars: p, ...parsCount(p), l: "Campo con tus pares", src: "tarjeta introducida" }; }
    const c = COURSES[Cc.course] || COURSES.p72;
    return c.pars ? { pars: c.pars, ...parsCount(c.pars), l: c.l, place: c.place, src: c.src } : { ...c.c, l: c.l, place: c.place, generic: true };
  }
  function parsePars(t) { const a = String(t || "").match(/[345]/g); return a && a.length === 18 ? a.map(Number) : null; }
  function applyEvent(id) {
    const ev = EVENTS.find(e => e.id === id); if (!ev) return;
    Cc.event = id;
    if (ev.fmt) { const P = PRESETS[ev.fmt]; Object.assign(Cc, { preset: ev.fmt, N: P.N, K: P.K, R: P.R, foursomes: P.foursomes, fourball: P.fourball, singles: P.singles }); }
    if (ev.course) { Cc.course = ev.course; Cc.parsText = ""; }
  }
  const DEF_C = () => ({ event: "eltc27", preset: "eltc", ...PRESETS.eltc, course: "hilversum", parsText: "", practice: 0, halfLife: 0, from: "", lastN: 0, minN: 3, forcedBy: {}, excludedBy: {}, tryBy: {} });
  let Cc = Object.assign(DEF_C(), store.get("c", {}));
  if (!Cc.event || !EVENTS.some(e => e.id === Cc.event)) Object.assign(Cc, DEF_C());
  const saveC = () => store.set("c", Cc);
  let worker = null, reqId = 0, lastRes = null, lastKey = "", busy = false;
  function getWorker() {
    if (!worker) { worker = new Worker("simworker.js"); worker.onmessage = ev => onResult(ev.data); worker.onerror = e => { busy = false; const el = document.getElementById("cres"); if (el) el.innerHTML = `<section class="card glass"><div class="badbox">El cálculo ha fallado: ${esc(e.message || "error")}</div></section>`; }; }
    return worker;
  }
  let pending = null, tryPending = null, tryId = 0;
  function onResult(d) {
    if (d.ev !== undefined) { if (tryPending && d.id === tryPending.id) tryPending.cb(d.ev); return; }
    if (d.id !== reqId) return;
    busy = false; lastRes = d;
    const el = document.getElementById("cres"); if (el && pending && pending.draw) pending.draw(d);
  }

  /* ¿quién juega? NCAA, Nacional o las dos; se elige solo según el torneo y se puede cambiar */
  const POOL_TXT = { all: "NCAA y Nacional", ncaa: "solo NCAA", nac: "solo Nacional" };
  function whoBlock(pool, U, ev, otro, forced, excluded) {
    const UA = universe("all").filter(hasData);
    const cnt = m => UA.filter(u => u.mode === m).length;
    const on = m => pool === "all" || pool === m;
    const auto = ev.pool && !otro ? (ev.pool === pool ? `Elegido solo para este torneo: ${POOL_TXT[pool]}.` : `Para este torneo lo normal sería ${POOL_TXT[ev.pool]}. <button class="linkb" data-who-set="${ev.pool}">Usar eso</button>`) : "Elige qué jugadoras pueden ir a este torneo.";
    const list = U.filter(hasData);
    const nF = list.filter(u => forced.includes(u.key)).length, nX = list.filter(u => excluded.includes(u.key)).length;
    const chip = u => { const st2 = forced.includes(u.key) ? "f" : excluded.includes(u.key) ? "x" : ""; return `<button data-cp="${u.key}" class="tri ${st2}" title="${st2 === "f" ? "Fija: siempre en el equipo" : st2 === "x" ? "No disponible" : "Disponible"}">${st2 === "f" ? "📌 " : st2 === "x" ? "✕ " : ""}${esc(u.p.n)}</button>`; };
    const groups = ["ncaa", "nac"].filter(on).map(m => { const g = list.filter(u => u.mode === m); return g.length ? `<div class="h4" style="margin-top:10px">${m === "ncaa" ? "NCAA · universidades de EE. UU." : "Nacional · en España"} <span class="muted" style="text-transform:none;letter-spacing:0;font-weight:500">(${g.length})</span></div><div class="pick">${g.map(chip).join("")}</div>` : ""; }).join("");
    const marked = list.filter(u => forced.includes(u.key) || excluded.includes(u.key));
    return `<div class="who">
        <div class="row" style="justify-content:space-between;gap:8px"><b>¿Quién juega?</b><span class="muted" style="font-size:12.5px">${auto}</span></div>
        <div class="who-t">
          <button class="whob" data-who="ncaa" aria-pressed="${on("ncaa")}"><span class="ck2">${on("ncaa") ? "✓" : ""}</span><span><b>NCAA</b><small>Universidades de EE. UU. · ${cnt("ncaa")} con datos</small></span></button>
          <button class="whob" data-who="nac" aria-pressed="${on("nac")}"><span class="ck2">${on("nac") ? "✓" : ""}</span><span><b>Nacional</b><small>Jugadoras en España · ${cnt("nac")} con datos</small></span></button>
        </div>
        ${pool === "all" ? `<div class="muted" style="font-size:12px;margin-top:8px">Se comparan juntas para el equipo nacional. Ojo: los scores no se ajustan por la dificultad de cada campo (EE. UU. contra España).</div>` : ""}
        <div class="row" style="justify-content:space-between;margin-top:12px;gap:8px">
          <div><b>${list.length - nX}</b> disponibles${nF ? ` · <b>${nF}</b> fija${nF > 1 ? "s" : ""}` : ""}${nX ? ` · <b>${nX}</b> no disponible${nX > 1 ? "s" : ""}` : ""}</div>
          ${marked.length ? `<div class="pick" style="margin:0">${marked.map(chip).join("")}</div>` : ""}
        </div>
        <details class="adv" ${Cc._plist ? "open" : ""} id="plist"><summary>Marcar fijas o no disponibles</summary>
          <p class="muted" style="font-size:12px;margin:6px 0 0">Todas cuentan salvo que pulses: una vez = fija 📌 (va seguro), otra = no disponible ✕, otra = vuelve a contar.</p>
          ${groups || `<p class="muted">Ninguna jugadora tiene datos todavía.</p>`}
        </details>
      </div>`;
  }
  function renderCombos(pool, $app, shell, bindShell) {
    st.selPool = pool;
    const U = universe(pool);
    const forced = (Cc.forcedBy[pool] || []), excluded = (Cc.excludedBy[pool] || []);
    const players = U.filter(u => hasData(u) && !excluded.includes(u.key));
    const evSel = EVENTS.find(e => e.id === Cc.event) || EVENTS[0];
    const opt = { practice: +Cc.practice, halfLife: +Cc.halfLife, from: Cc.from, lastN: +Cc.lastN, minN: +Cc.minN, event: evSel.match || null };
    const co = courseOf();
    const course = co.pars ? { pars: co.pars, 3: co[3], 4: co[4], 5: co[5] } : { 3: co[3], 4: co[4], 5: co[5] };
    const holes = course[3] + course[4] + course[5];
    const ev = EVENTS.find(e => e.id === Cc.event) || EVENTS[0];
    const P = PRESETS[Cc.preset] || PRESETS.custom;
    const stroke = +Cc.R > 0;
    const fmt_ = { stroke: true, N: +Cc.N, K: stroke ? Math.min(+Cc.K, +Cc.N) : +Cc.N, R: stroke ? +Cc.R : 3, course, forced: forced.filter(k => players.some(p => p.key === k)), foursomes: +Cc.foursomes, fourball: +Cc.fourball, singles: +Cc.singles };
    const fmtLine = `${Cc.N} jugadoras${stroke ? ` · ${Cc.R} vuelta${Cc.R > 1 ? "s" : ""} de stroke play, cuentan las ${Math.min(Cc.K, Cc.N)} mejores` : " · solo match play"}${+Cc.foursomes ? ` · ${Cc.foursomes} foursomes` : ""}${+Cc.fourball ? ` · ${Cc.fourball} fourballs` : ""}${+Cc.singles ? ` · ${Cc.singles} individuales` : ""}`;
    const num = (id, v, min, max, lab, help) => `<div class="fld"><label for="${id}">${lab}</label><input class="inp sm" type="number" id="${id}" value="${v}" min="${min}" max="${max}" step="1" inputmode="numeric">${help ? `<span class="muted" style="font-size:11px">${help}</span>` : ""}</div>`;
    const evCard = e => { const c = e.course ? COURSES[e.course] : null; const F = e.fmt ? PRESETS[e.fmt] : null; return `<button class="evc" data-ev="${e.id}" aria-pressed="${Cc.event === e.id}">
        <span class="evt">${esc(e.l)}</span><span class="evd">${esc(e.date || "")}</span>
        ${c ? `<span class="evm">${esc(e.venue || (c.generic ? c.l : `${c.l} · ${c.place}`))}</span>` : `<span class="evm">Formato y campo a tu elección</span>`}
        ${F ? `<span class="evf">${F.N} jugadoras${F.R ? ` · cuentan ${F.K}` : ""}${F.foursomes || F.singles ? " · match play" : ""}</span>` : ""}</button>`; };
    const otro = Cc.event === "otro";
    const menu = `
      <section class="card glass noprint">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div><h2>Combinaciones de equipo</h2><div class="muted">Elige el torneo y el resto se rellena solo: formato, campo y pares de cada hoyo. Después se simula el torneo miles de veces con las vueltas reales de cada jugadora.</div></div>
          <button class="btn sm" id="cprint">Imprimir / PDF</button>
        </div>
        <div class="evgrid">${EVENTS.map(evCard).join("")}</div>
        ${otro ? `<div class="filters">
          <div class="fld"><label for="cfmt">Formato</label><select class="inp sm" id="cfmt">${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${Cc.preset === k ? "selected" : ""}>${esc(p.l)}</option>`).join("")}</select></div>
          <div class="fld"><label for="ccourse">Campo</label><select class="inp sm" id="ccourse">${Object.entries(COURSES).map(([k, c]) => `<option value="${k}" ${Cc.course === k && !Cc.parsText ? "selected" : ""}>${esc(c.l)}${c.generic ? "" : " · " + esc(c.place)}</option>`).join("")}${Cc.parsText ? `<option selected>Pares introducidos a mano</option>` : ""}</select></div>
          <div class="fld" style="flex:1;min-width:260px"><label for="cpars">¿Otro campo? Pega los pares de la tarjeta</label><input class="inp sm" id="cpars" placeholder="Ej.: 4 4 3 5 4 4 3 4 5 4 4 3 5 4 4 3 4 5" value="${esc(Cc.parsText || "")}" style="width:100%"></div>
        </div>` : ""}
        <div class="evsum">
          <div><span class="muted">Formato</span><b>${esc(fmtLine)}</b></div>
          <div><span class="muted">Campo</span><b>${esc(co.l)}${co.place && !co.generic ? " · " + esc(co.place) : ""}</b></div>
          <div><span class="muted">Par</span><b>${holes === 18 ? `${SIM.coursePar(course)} <span class="muted" style="font-weight:500">(${course[3]} pares 3, ${course[4]} pares 4, ${course[5]} pares 5)</span>` : `<span style="color:var(--bad)">la tarjeta debe tener 18 hoyos</span>`}</b></div>
        </div>
        ${co.pars ? `<div class="holes" aria-label="Pares hoyo a hoyo">${co.pars.map((p, i) => `<span class="h p${p}" title="Hoyo ${i + 1}: par ${p}"><i>${i + 1}</i>${p}</span>`).join("")}</div><div class="muted" style="font-size:11.5px">Pares de la ${esc(co.src)}.${Cc.parsText ? "" : " El comité puede jugar algún hoyo con otro par en el torneo: si pasa, elige «Otro torneo» y pega los pares definitivos."}</div>` : ""}
        ${ev.note && !otro ? `<div class="infobox" style="margin-top:10px">${esc(ev.note)}</div>` : ""}
        ${whoBlock(pool, U, ev, otro, forced, excluded)}
        <details class="adv" ${Cc._adv ? "open" : ""}><summary>Ajustes avanzados</summary>
          <div class="filters">
            ${num("cN", Cc.N, 2, 12, "Jugadoras en el equipo")}
            ${num("cR", Cc.R, 0, 6, "Vueltas de stroke play", "0 = solo match play")}
            ${stroke ? num("cK", Math.min(Cc.K, Cc.N), 1, Cc.N, "Cuentan por vuelta") : ""}
            ${num("cFS", Cc.foursomes, 0, 6, "Foursomes")}${num("cFB", Cc.fourball, 0, 6, "Fourballs")}${num("cSG", Cc.singles, 0, 12, "Individuales")}
          </div>
          <div class="filters">
            <div class="fld"><label for="cprac">Vueltas de práctica</label><select class="inp sm" id="cprac">${[[0, "No cuentan"], [0.5, "Cuentan la mitad"], [1, "Cuentan igual"]].map(([v, l]) => `<option value="${v}" ${+Cc.practice === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div class="fld"><label for="chl">Peso de lo reciente</label><select class="inp sm" id="chl">${[[0, "Todas igual"], [365, "Un poco (1 año)"], [180, "Bastante (6 meses)"], [90, "Mucho (3 meses)"]].map(([v, l]) => `<option value="${v}" ${+Cc.halfLife === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
            <div class="fld"><label for="cfrom">Vueltas desde</label><input class="inp sm" type="date" id="cfrom" value="${esc(Cc.from)}"></div>
            <div class="fld"><label for="cmin">Mínimo de vueltas</label><select class="inp sm" id="cmin">${[1, 3, 5, 8, 10].map(v => `<option value="${v}" ${+Cc.minN === v ? "selected" : ""}>${v === 1 ? "Sin mínimo" : "≥ " + v}</option>`).join("")}</select></div>
            <div class="fld"><label>&nbsp;</label><button class="btn sm" id="creset">Volver a lo del torneo</button></div>
          </div>
        </details>
      </section>
      <div id="cres"><section class="card glass"><div class="calc">Calculando combinaciones…</div></section></div>`;
    $app.innerHTML = shell("comb", subnav("comb", pool) + menu);
    bindShell();
    bindCombosMenu(pool, U, $app, shell, bindShell);
    if (holes !== 18) { document.getElementById("cres").innerHTML = `<section class="card glass"><div class="badbox">El campo debe tener 18 hoyos (ahora ${holes}).</div></section>`; return; }
    if (fmt_.N < 2) return;
    const parsC = SIM.coursePars(course), parC = SIM.coursePar(course);
    const manualOf = k => { const l = ((Cc.evR || {})[Cc.event] || {})[k] || []; return l.map(t => parseEventRound(t, parC, parsC)).filter(v => v && !v.error).map(v => v.tp); };
    const payload = { players: players.map(u => ({ key: u.key, rounds: allRounds(u), manual: manualOf(u.key) })), opt, fmt: fmt_ };
    const key = JSON.stringify([payload.players.map(p => p.key + p.rounds.length), opt, fmt_]);
    const draw = d => drawCombos(d, pool, U, $app, fmt_, stroke);
    if (key === lastKey && lastRes) { draw(lastRes); return; }
    lastKey = key; reqId++; busy = true; pending = { id: reqId, draw };
    getWorker().postMessage({ cmd: "run", id: reqId, ...payload });
  }
  function bindCombosMenu(pool, U, $app, shell, bindShell) {
    const re = () => { saveC(); const y = window.scrollY; renderCombos(pool, $app, shell, bindShell); window.scrollTo(0, y); };
    $app.querySelectorAll("[data-ev]").forEach(b => b.addEventListener("click", () => {
      const ev = EVENTS.find(e => e.id === b.dataset.ev); applyEvent(ev.id); saveC();
      if (ev.pool && ev.pool !== pool) { toast(ev.pool === "all" ? "Equipo nacional: se miran NCAA y Nacional juntas" : ev.pool === "nac" ? "Torneo sub-18: se miran las nacionales" : "Torneo universitario: se miran las NCAA"); location.hash = `#/${ev.pool}/comb`; return; }
      re();
    }));
    $app.querySelectorAll("[data-who]").forEach(b => b.addEventListener("click", () => {
      const m = b.dataset.who, other = m === "ncaa" ? "nac" : "ncaa";
      const onM = pool === "all" || pool === m;
      let next;
      if (onM) { if (pool === "all") next = other; else { toast("Tiene que jugar al menos un grupo"); return; } }
      else next = "all";
      saveC(); location.hash = `#/${next}/comb`;
    }));
    $app.querySelectorAll("[data-who-set]").forEach(b => b.addEventListener("click", () => { saveC(); location.hash = `#/${b.dataset.whoSet}/comb`; }));
    const pl = $app.querySelector("#plist"); if (pl) pl.addEventListener("toggle", () => (Cc._plist = pl.open));
    const fm = $app.querySelector("#cfmt"); if (fm) fm.addEventListener("change", () => { const P = PRESETS[fm.value]; Object.assign(Cc, { preset: fm.value, N: P.N, K: P.K, R: P.R, foursomes: P.foursomes, fourball: P.fourball, singles: P.singles }); re(); });
    const cc = $app.querySelector("#ccourse"); if (cc) cc.addEventListener("change", () => { if (COURSES[cc.value]) { Cc.course = cc.value; Cc.parsText = ""; } re(); });
    const cp = $app.querySelector("#cpars"); if (cp) cp.addEventListener("change", () => { const v = cp.value.trim(); if (v && !parsePars(v)) { toast("Hacen falta 18 pares (números 3, 4 o 5)", 3500); return; } Cc.parsText = v; re(); });
    const adv = $app.querySelector("details.adv"); if (adv) adv.addEventListener("toggle", () => (Cc._adv = adv.open));
    const bindNum = (id, k, lo, hi) => { const el = $app.querySelector("#" + id); if (el) el.addEventListener("change", () => { let v = Math.round(+el.value); if (!isFinite(v)) v = lo; Cc[k] = Math.max(lo, Math.min(hi, v)); if (k === "N" && Cc.K > Cc.N) Cc.K = Cc.N; re(); }); };
    bindNum("cN", "N", 2, 12); bindNum("cR", "R", 0, 6); bindNum("cK", "K", 1, 12); bindNum("cFS", "foursomes", 0, 6); bindNum("cFB", "fourball", 0, 6); bindNum("cSG", "singles", 0, 12);
    $app.querySelector("#cprac").addEventListener("change", e => { Cc.practice = +e.target.value; re(); });
    $app.querySelector("#chl").addEventListener("change", e => { Cc.halfLife = +e.target.value; re(); });
    $app.querySelector("#cfrom").addEventListener("change", e => { Cc.from = e.target.value; re(); });
    $app.querySelector("#cmin").addEventListener("change", e => { Cc.minN = +e.target.value; re(); });
    $app.querySelector("#creset").addEventListener("click", () => { applyEvent(Cc.event); Object.assign(Cc, { practice: 0, halfLife: 0, from: "", minN: 3 }); re(); });
    $app.querySelector("#cprint").addEventListener("click", () => window.print());
    $app.querySelectorAll("[data-cp]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.cp, F = Cc.forcedBy[pool] || [], Xx = Cc.excludedBy[pool] || [];
      if (F.includes(k)) { Cc.forcedBy[pool] = F.filter(x => x !== k); Cc.excludedBy[pool] = Xx.concat(k); }
      else if (Xx.includes(k)) Cc.excludedBy[pool] = Xx.filter(x => x !== k);
      else { if (F.length >= +Cc.N) { toast(`Ya hay ${Cc.N} fijas`); return; } Cc.forcedBy[pool] = F.concat(k); }
      re();
    }));
  }

  /* ---------- resultados ---------- */
  function drawCombos(d, pool, U, $app, F, stroke) {
    const el = document.getElementById("cres"); if (!el) return;
    if (d.error) { el.innerHTML = `<section class="card glass"><div class="badbox">El cálculo ha fallado: ${esc(d.error)}</div></section>`; return; }
    const uBy = Object.fromEntries(U.map(u => [u.key, u]));
    const mBy = Object.fromEntries(d.models.map(m => [m.key, m]));
    const nm = k => (uBy[k] ? uBy[k].p.n : k), fn = k => shortName(nm(k));
    const elig = d.eligible, inel = d.models.filter(m => !elig.includes(m.key));
    const noRounds = U.filter(u => hasData(u) && !mBy[u.key] && !((Cc.excludedBy[pool] || []).includes(u.key)));
    const par = SIM.coursePar(F.course);
    const per = stroke ? "por vuelta de equipo" : "";
    const sec = [];
    const dataLine = `${elig.length} jugadora${elig.length === 1 ? "" : "s"} elegible${elig.length === 1 ? "" : "s"}${inel.length ? ` · ${inel.length} con menos de ${Cc.minN} vueltas (${inel.map(m => esc(fn(m.key))).join(", ")})` : ""}${noRounds.length ? ` · ${noRounds.length} sin vueltas válidas con estos filtros` : ""}`;
    if (d.spError) {
      sec.push(`<section class="card glass"><h3>No se puede formar el equipo todavía</h3><div class="warnbox">${d.spError.error === "forced" ? `Hay ${d.spError.have} jugadoras fijas y el equipo es de ${d.spError.need}.` : `Hacen falta ${d.spError.need} jugadoras elegibles y ahora hay ${d.spError.have}. Sube los Excel de más jugadoras, baja el «mínimo de vueltas», incluye las vueltas de práctica o cambia a «NCAA + Nacional».`}</div><p class="muted" style="margin:10px 0 0">${dataLine}.</p></section>`);
      sec.push(indivTable(d, null, uBy, F, pool));
      sec.push(limits(d, F, pool));
      el.innerHTML = sec.join(""); bindResults(el, pool, d, uBy, F); return;
    }
    const sp = d.sp, b = sp.best;
    const R = sp.R, K = sp.K;
    const conf = confidence(sp, mBy);
    const lead = `
      <section class="card glass rec">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div><div class="eyebrow">${stroke ? "Equipo recomendado" : "Equipo con más nivel esperado"}</div><h2 style="font-size:22px">${b.keys.map(k => esc(nm(k))).join(" · ")}</h2>
          <div class="muted">${esc((EVENTS.find(e => e.id === Cc.event) || {}).l || "")} · ${esc(courseOf().l)} (par ${par}) · ${dataLine} · ${d.ms} ms</div></div>
          <span class="chip ${conf.cls}" style="font-size:12.5px;padding:5px 12px" title="${esc(conf.why)}">Confianza ${conf.l}</span>
        </div>
        <div class="team">${b.keys.map(k => { const u = uBy[k], it = sp.indiv.find(x => x.key === k); return `<div class="tm">${avatar(u.p, u.mode)}<div><b>${esc(nm(k))}</b>${tag(u)}<div class="muted" style="font-size:12px">${fs(d.exp[k], 1)} por vuelta · ${mBy[k].n} v.</div><div class="muted" style="font-size:12px">Elegida en el ${pct(it.inTeam)} de escenarios</div></div></div>`; }).join("")}</div>
        <div class="kpis" style="margin-top:14px">
          ${stroke ? KPI(`Equipo por vuelta (cuentan ${K})`, fs(b.perRound, 1), `${f(par * K + b.perRound, 1)} golpes de media`) : KPI("Nivel medio del equipo", fs(mean(b.keys.map(k => d.exp[k])), 2), "por jugadora y vuelta")}
          ${stroke ? KPI(`Total en ${R} vuelta${R > 1 ? "s" : ""}`, fs(b.mean, 1), `rango probable ${fs(b.q10, 0)} a ${fs(b.q90, 0)}`) : ""}
          ${sp.vsSecond ? KPI("Ventaja sobre la 2.ª opción", `${f(sp.vsSecond.delta, 2)}`, `golpes ${per || "por vuelta"} · le gana el ${pct(sp.vsSecond.pBeat)} de las veces`) : ""}
          ${KPI("Combinaciones analizadas", sp.total.toLocaleString("es-ES"), `${sp.S.toLocaleString("es-ES")} torneos simulados cada una`)}
        </div>
        <p class="muted" style="font-size:12px;margin:10px 0 0">«Elegida en el X % de escenarios»: si repetimos la elección imaginando que el nivel real de cada jugadora es algo mejor o peor de lo que dicen sus vueltas (más margen cuanto menos vueltas tiene), cuántas veces sigue entrando. ${esc(conf.why)}</p>
      </section>`;
    sec.push(lead);
    sec.push(whyCard(sp, d, uBy, mBy, F, stroke));
    if (stroke) sec.push(combosCard(sp, d, uBy, F, pool));
    if (d.mp) sec.push(matchCard(d, uBy, mBy, F, pool));
    sec.push(indivTable(d, sp, uBy, F, pool));
    sec.push(tryCard(sp, d, uBy, pool, stroke));
    sec.push(limits(d, F, pool));
    el.innerHTML = sec.join("");
    bindResults(el, pool, d, uBy, F);
  }
  function confidence(sp, mBy) {
    const minN = Math.min(...sp.best.keys.map(k => mBy[k].n));
    const open = sp.indiv.filter(x => x.inTeam > 0.2 && x.inTeam < 0.8);
    const p2 = sp.vsSecond ? sp.vsSecond.pBeat : 1;
    let l = "baja", cls = "bad";
    if (p2 >= 0.6 && minN >= 10 && open.length <= 1) { l = "alta"; cls = "good"; } else if (p2 >= 0.53 && minN >= 5) { l = "media"; cls = "warn"; }
    const why = `${sp.vsSecond ? `Contra la 2.ª mejor combinación saca mejor total el ${pct(p2)} de las veces (50 % sería un empate). ` : ""}La jugadora con menos vueltas del equipo tiene ${minN}.${open.length ? ` ${open.length} jugadora${open.length > 1 ? "s entran" : " entra"} solo en parte de los escenarios (entre el 20 % y el 80 %): ${open.length > 1 ? "son plazas" : "es una plaza"} en duda.` : " Ninguna plaza está en duda."}`;
    return { l, cls, why };
  }
  function whyCard(sp, d, uBy, mBy, F, stroke) {
    const nm = k => uBy[k].p.n, fn = k => shortName(nm(k));
    const R = sp.R;
    const items = sp.members.slice().sort((a, b) => (b.without ? b.without.delta : 0) - (a.without ? a.without.delta : 0)).map(m => {
      const md = mBy[m.key], it = sp.indiv.find(x => x.key === m.key);
      const form = md.recentN >= 3 && md.n > md.recentN ? (md.recent < md.tpMean - 0.75 ? ` Viene en buena forma: ${fs(md.recent, 1)} de media en sus últimas ${md.recentN} vueltas.` : md.recent > md.tpMean + 0.75 ? ` Ojo a su forma: ${fs(md.recent, 1)} en sus últimas ${md.recentN} vueltas, peor que su media.` : "") : "";
      const evTxt = md.ev ? ` En este torneo lleva ${md.ev.tps.map(v => E.ftp(v)).join(", ")} (${md.ev.src === "manual" ? "apuntado a mano" : "resultados de la web"}); se esperaba ${fs(md.ev.exp, 1)} y su nivel se ajusta ${fs(md.shift, 1)} golpes.` : "";
      return `<li><b>${esc(nm(m.key))}</b>: se espera ${fs(d.exp[m.key], 1)} por vuelta en este campo (${md.n} vuelta${md.n > 1 ? "s" : ""}${md.nP && Cc.practice ? `, ${md.nP} de práctica` : ""}; rango probable de una vuelta ${fs(it.q10, 0)} a ${fs(it.q90, 0)}).${stroke && sp.K < sp.N ? ` Su vuelta cuenta para el equipo el ${pct(m.share)} de las veces.` : ""}${m.swap ? ` Cambiarla por la mejor alternativa (${esc(fn(m.swap.key))}) costaría ${f(m.swap.delta, 2)} golpes por vuelta de equipo.` : ""}${form}${evTxt}${md.n < E.SMALL_N ? ` <span class="chip warn">pocas vueltas</span>` : ""}</li>`;
    });
    const res = sp.outsiders.filter(o => o.swap).slice(0, 3);
    const open = sp.indiv.filter(x => x.inTeam > 0.15 && x.inTeam < 0.85);
    const lastIn = sp.members.slice().sort((a, b) => (a.swap ? a.swap.delta : 99) - (b.swap ? b.swap.delta : 99))[0];
    const tight = lastIn && lastIn.swap && lastIn.swap.delta < 0.5;
    return `<section class="card glass"><h3>Por qué este equipo <small>ordenadas de más a menos imprescindible</small></h3>
      <ul class="why">${items.join("")}</ul>
      ${res.length ? `<h4 class="h4">Reservas</h4><ul class="why">${res.map((o, i) => `<li><b>${i + 1}.ª reserva: ${esc(nm(o.key))}</b> (${fs(d.exp[o.key], 1)} por vuelta, ${mBy[o.key].n} v.). Entraría por ${esc(fn(o.swap.out))} y el equipo perdería ${f(o.swap.delta, 2)} golpes por vuelta.${o.pruned ? " (Se descartó antes de combinar por tener peor media que el resto.)" : ""}</li>`).join("")}</ul>` : ""}
      ${tight ? `<div class="warnbox" style="margin-top:10px"><b>El último puesto está muy reñido.</b> Entre ${esc(fn(lastIn.key))} y ${esc(fn(lastIn.swap.key))} hay ${f(lastIn.swap.delta, 2)} golpes por vuelta de equipo: es menos de lo que cambia una vuelta normal. Aquí pesan más el campo concreto, la forma de las últimas semanas y el criterio del equipo técnico que los números.</div>` : ""}
      ${open.length && !tight ? `<div class="infobox" style="margin-top:10px">Plazas con dudas por falta de datos: ${open.map(x => `${esc(fn(x.key))} (entra en el ${pct(x.inTeam)})`).join(", ")}. Más vueltas de estas jugadoras darían una respuesta más firme.</div>` : ""}
    </section>`;
  }
  function combosCard(sp, d, uBy, F, pool) {
    const nm = k => shortName(uBy[k].p.n);
    const top = sp.combos.slice(0, 10);
    const W = 720, H = 220, L = 40, Rm = 12, T = 12, B = 34;
    const xs = sp.hist.flatMap(h => h.map(p => p.x)), ps = sp.hist.flatMap(h => h.map(p => p.p));
    const [x0, x1] = [Math.min(...xs), Math.max(...xs)], y1 = Math.max(...ps) * 1.1;
    const Xs = v => L + ((W - L - Rm) * (v - x0)) / (x1 - x0 || 1), Ys = v => T + ((H - T - B) * (y1 - v)) / y1;
    const cols = ["var(--c1)", "var(--c2)", "var(--c3)"];
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Distribución del score de equipo">`;
    ticks(x0, x1, 8).forEach(t => (s += `<line x1="${Xs(t)}" x2="${Xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--line)"/><text x="${Xs(t)}" y="${H - B + 15}" text-anchor="middle">${fs(t, 0)}</text>`));
    sp.hist.forEach((h, i) => { s += `<polyline points="${h.map(p => Xs(p.x) + "," + Ys(p.p)).join(" ")}" fill="none" stroke="${cols[i]}" stroke-width="${i ? 1.8 : 2.8}" stroke-linejoin="round"/>`; s += `<line x1="${Xs(sp.combos[i].perRound)}" x2="${Xs(sp.combos[i].perRound)}" y1="${T}" y2="${H - B}" stroke="${cols[i]}" stroke-dasharray="3 3"/>`; });
    s += `<text x="${(L + W - Rm) / 2}" y="${H - 4}" text-anchor="middle" style="font-weight:600">Score de equipo por vuelta (sobre el par, suma de las ${sp.K} que cuentan) · más a la izquierda = mejor</text></svg>`;
    return `<section class="card glass"><h3>Mejores combinaciones <small>de ${sp.total.toLocaleString("es-ES")} posibles${sp.pruned.length ? ` · ${sp.pruned.length} jugadoras con peor media no se combinaron (${sp.pruned.map(k => esc(nm(k))).join(", ")})` : ""}</small></h3>
      <div class="tw"><table><thead><tr><th>#</th><th>Jugadoras</th><th class="n">Por vuelta</th><th class="n">Total ${sp.R} v.</th><th class="n">Rango probable</th><th class="n">Diferencia</th><th class="n">Gana a la 1.ª</th></tr></thead><tbody>
        ${top.map((c, i) => { const diff = (c.mean - sp.best.mean) / sp.R; const changed = c.keys.filter(k => !sp.best.keys.includes(k)); return `<tr${i === 0 ? ' class="hl"' : ""}><td>${i + 1}</td><td>${c.keys.map(k => `<span class="${sp.best.keys.includes(k) ? "" : "chg"}">${esc(nm(k))}</span>`).join(", ")}${i && changed.length ? ` <span class="muted" style="font-size:11.5px">(entra ${changed.map(k => esc(nm(k))).join(", ")})</span>` : ""}</td><td class="n"><b>${fs(c.perRound, 1)}</b></td><td class="n">${fs(c.mean, 1)}</td><td class="n">${fs(c.q10, 0)} a ${fs(c.q90, 0)}</td><td class="n">${i ? "+" + f(diff, 2) : "—"}</td><td class="n">${i ? pct(c.pWinVsBest) : "—"}</td></tr>`; }).join("")}
      </tbody></table></div>
      <div class="chart" style="margin-top:12px">${s}</div>
      <div class="legend">${sp.combos.slice(0, 3).map((c, i) => `<span><i style="background:${cols[i]}"></i>${i + 1}.ª: ${c.keys.map(k => esc(first(uBy[k].p.n))).join(", ")}</span>`).join("")}</div>
      <p class="muted" style="font-size:11.5px;margin:6px 0 0">Rango probable: entre el 10 % mejor y el 10 % peor de los torneos simulados. «Gana a la 1.ª»: en cuántos de los torneos simulados esa combinación habría hecho mejor total que la recomendada (cerca del 50 % = prácticamente igual de buenas). Las curvas muestran cómo de repartido puede salir el score de equipo de las tres primeras.</p>
    </section>`;
  }
  function profile(k, uBy, F, pool) {
    const u = uBy[k]; const rounds = E.mergeRounds(u.rs).filter(r => r.complete && (r.type === "Torneo" || +Cc.practice > 0) && (!Cc.from || !r.date || r.date >= Cc.from));
    return rounds.length ? E.compute(rounds, "todas") : null;
  }
  function matchCard(d, uBy, mBy, F, pool) {
    const mp = d.mp, nm = k => shortName(uBy[k].p.n);
    const prof = Object.fromEntries(mp.teamKeys.map(k => [k, profile(k, uBy, F, pool)]));
    const stat = k => { const v = mp.teamKeys.map(x => prof[x] && prof[x][k]).filter(x => x != null); if (v.length < 2) return null; const m = mean(v), sd = Math.sqrt(mean(v.map(x => (x - m) ** 2))); return sd > 0 ? { m, sd } : null; };
    const strong = key => { const m = prof[key]; if (!m) return []; return [["fir", "pega muchas calles"], ["gir", "llega a muchos greenes"], ["scr", "salva muchos pares sin green"], ["putts", "putea bien"], ["birdiePct", "hace muchos birdies"], ["dbl", "evita los dobles"]].map(([k, t]) => { const S = stat(k), v = m[k]; if (!S || v == null) return null; const z = (E.METRICS[k].low ? S.m - v : v - S.m) / S.sd; return { t, z }; }).filter(x => x && x.z > 0.3).sort((a, b) => b.z - a.z).map(x => x.t); };
    const pairNote = (p, kind) => {
      const [a, b] = p.keys, sa = strong(a), sb = strong(b);
      if (kind === "fb") return `Juntas en mejor bola bajan ${f(p.fb.gain, 1)} golpes respecto a la mejor de las dos jugando sola.${sa[0] && sb[0] && sa[0] !== sb[0] ? ` ${esc(first(uBy[a].p.n))} ${sa[0]}; ${esc(first(uBy[b].p.n))} ${sb[0]}.` : ""}`;
      if (sa[0] && sb[0] && sa[0] !== sb[0]) return `Se complementan: ${esc(first(uBy[a].p.n))} ${sa[0]} y ${esc(first(uBy[b].p.n))} ${sb[0]}.`;
      if (sa[0] && sa[0] === sb[0]) return `Las dos destacan en lo mismo (${sa[0]}).`;
      return "";
    };
    const rows = (list, kind) => list.map(p => `<tr><td><b>${esc(nm(p.keys[0]))} + ${esc(nm(p.keys[1]))}</b> <a class="btn sm noprint" href="#/${pool}/pair" data-setpair="${p.keys.join("|")}" style="padding:2px 8px;font-size:11px">Analizar pareja</a><div class="muted" style="font-size:11.5px">${pairNote(p, kind)}</div></td><td class="n">${fs(p[kind].exp, 1)}</td><td class="n"><b>${pct(p[kind].win)}</b></td><td class="n">${pct(p[kind].half)}</td><td class="n">${f(p[kind].pts, 2)}</td></tr>`).join("");
    const head = `<thead><tr><th>Pareja</th><th class="n">Score esperado</th><th class="n">Gana</th><th class="n">Empata</th><th class="n">Puntos esp.</th></tr></thead>`;
    const allSorted = kind => mp.pairs.slice().sort((a, b) => b[kind].pts - a[kind].pts);
    const parts = [];
    if (F.foursomes) parts.push(`<h4 class="h4">Foursomes recomendados (${mp.fsBest.length})</h4><div class="tw"><table>${head}<tbody>${rows(mp.fsBest, "fs")}</tbody></table></div>
      <details><summary class="muted" style="cursor:pointer;font-size:12.5px;margin-top:6px">Todas las parejas posibles en foursomes (${mp.pairs.length})</summary><div class="tw"><table>${head}<tbody>${rows(allSorted("fs"), "fs")}</tbody></table></div></details>`);
    if (F.fourball) parts.push(`<h4 class="h4">Fourballs recomendados (${mp.fbBest.length})</h4><div class="tw"><table>${head}<tbody>${rows(mp.fbBest, "fb")}</tbody></table></div>
      <details><summary class="muted" style="cursor:pointer;font-size:12.5px;margin-top:6px">Todas las parejas posibles en fourball (${mp.pairs.length})</summary><div class="tw"><table>${head}<tbody>${rows(allSorted("fb"), "fb")}</tbody></table></div></details>`);
    if (F.singles) { const sg = mp.singles.slice(0, Math.max(F.singles, 1)); parts.push(`<h4 class="h4">Individuales (${Math.min(F.singles, mp.singles.length)} de ${mp.singles.length})</h4><div class="tw"><table><thead><tr><th>#</th><th>Jugadora</th><th class="n">Score esperado</th><th class="n">Gana</th><th class="n">Empata</th><th class="n">Puntos esp.</th></tr></thead><tbody>${mp.singles.map((s, i) => `<tr${i >= F.singles ? ' class="dim"' : ""}><td>${i + 1}</td><td><b>${esc(nm(s.key))}</b>${i >= F.singles ? ' <span class="chip">descansa</span>' : ""}</td><td class="n">${fs(s.exp, 1)}</td><td class="n"><b>${pct(s.win)}</b></td><td class="n">${pct(s.half)}</td><td class="n">${f(s.pts, 2)}</td></tr>`).join("")}</tbody></table></div>`); }
    const expPts = sum(mp.fsBest.map(p => p.fs.pts)) + sum(mp.fbBest.map(p => p.fb.pts)) + sum(mp.singles.slice(0, F.singles).map(s => s.pts));
    const totPts = mp.fsBest.length + mp.fbBest.length + Math.min(F.singles, mp.singles.length);
    return `<section class="card glass"><h3>Match play <small>contra una rival de nivel medio del grupo elegible · ${mp.S.toLocaleString("es-ES")} partidos simulados por pareja</small></h3>
      ${totPts ? `<div class="kpis" style="margin-bottom:12px">${KPI("Puntos esperados", `${f(expPts, 1)} / ${totPts}`, "con estas parejas e individuales")}${KPI("Foursomes", mp.fsBest.length ? mp.fsBest.map(p => p.keys.map(k => esc(first(uBy[k].p.n))).join(" + ")).join(" · ") : "—", "golpe alterno")}${F.fourball ? KPI("Fourballs", mp.fbBest.map(p => p.keys.map(k => esc(first(uBy[k].p.n))).join(" + ")).join(" · ") || "—", "mejor bola") : ""}</div>` : ""}
      ${parts.join("")}
      <p class="muted" style="font-size:11.5px;margin:10px 0 0">Foursomes: cada jugadora pone la bola en hoyos alternos (se simula hoyo a hoyo con sus vueltas reales). Fourball: cuenta el mejor score de las dos en cada hoyo. La «rival media» sale de las jugadoras elegibles; las rivales reales de otros países pueden ser más fuertes: úsalo para comparar parejas entre sí, no como pronóstico del partido. El orden de salida depende del rival y no se calcula.</p>
    </section>`;
  }
  function indivTable(d, sp, uBy, F, pool) {
    const forced = Cc.forcedBy[pool] || [];
    const list = d.models.slice().sort((a, b) => d.exp[a.key] - d.exp[b.key]);
    const it = k => (sp ? sp.indiv.find(x => x.key === k) : null);
    return `<section class="card glass"><h3>Todas las jugadoras <small>esperado en este campo (par ${SIM.coursePar(F.course)}) con los ajustes elegidos</small></h3>
      <div class="tw"><table><thead><tr><th>#</th><th>Jugadora</th><th class="n">Vueltas</th><th class="n">Esperado/vuelta</th><th class="n">Media real</th><th class="n">Últimas ${5}</th><th class="n">σ</th><th class="n">Margen de su nivel</th>${d.models.some(m => m.ev) ? `<th class="n">En este torneo</th>` : ""}${sp ? `<th class="n">En el equipo</th><th>Estado</th>` : ""}</tr></thead><tbody>
      ${list.map((m, i) => { const x = it(m.key), inB = sp && sp.best.keys.includes(m.key); return `<tr><td>${i + 1}</td><td style="white-space:nowrap"><b>${esc(uBy[m.key].p.n)}</b>${tag(uBy[m.key])}<div class="muted" style="font-size:11.5px">${esc(uBy[m.key].group || "")}</div></td><td class="n">${m.n}<div class="muted" style="font-size:11px">${[m.nX ? `${m.nX} Excel` : "", m.nW ? `${m.nW} web` : "", m.nP ? `${m.nP} práct.` : ""].filter(Boolean).join(" · ")}</div></td><td class="n"><b>${fs(d.exp[m.key], 2)}</b></td><td class="n">${fs(m.tpMean, 2)} <span class="muted">par ${f(m.parMean, 0)}</span></td><td class="n">${m.n > 5 ? fs(m.recent, 2) : "—"}</td><td class="n">${m.sd == null ? "—" : f(m.sd, 1)}</td><td class="n">± ${f(1.28 * m.levelSd, 1)}</td>${d.models.some(z => z.ev) ? `<td class="n">${m.ev ? `${m.ev.tps.map(v => E.ftp(v)).join(", ")} <span class="muted">(${m.ev.src === "manual" ? "a mano" : "web"})</span><div class="muted" style="font-size:11px">ajuste ${fs(m.shift, 1)}</div>` : "—"}</td>` : ""}${sp ? `<td class="n">${x ? pct(x.inTeam) : "—"}</td><td>${forced.includes(m.key) ? '<span class="chip acc">📌 Fija</span>' : inB ? '<span class="chip good">En el equipo</span>' : d.eligible.includes(m.key) ? "" : `<span class="chip warn">&lt; ${Cc.minN} vueltas</span>`}</td>` : ""}</tr>`; }).join("")}
      </tbody></table></div>
      <p class="muted" style="font-size:11.5px;margin:6px 0 0">«Esperado/vuelta»: lo que haría en un campo con estos pares 3, 4 y 5, a partir de su media en cada tipo de hoyo. «Margen de su nivel»: cuánto podría variar su media real por tener pocas vueltas (80 %). σ: cuánto cambia de una vuelta a otra. Las vueltas «web» son los resultados de la web pública (solo el total de cada vuelta); si ese torneo está también en un Excel, cuenta solo el Excel.</p>
    </section>`;
  }
  function tryCard(sp, d, uBy, pool, stroke) {
    if (!stroke) return "";
    const cur = (Cc.tryBy[pool] || []).filter(k => d.eligible.includes(k));
    return `<section class="card glass noprint"><h3>Prueba tu combinación <small>elige ${sp.N} jugadoras y compárala con la recomendada</small></h3>
      <div class="pick">${d.eligible.map(k => `<button data-try="${k}" aria-pressed="${cur.includes(k)}">${esc(uBy[k].p.n)}</button>`).join("")}</div>
      <div id="tryres" class="muted">${cur.length === sp.N ? "Calculando…" : `Llevas ${cur.length} de ${sp.N}.`}</div></section>`;
  }
  function limits(d, F, pool) {
    return `<section class="card glass"><h3>Cómo se calcula y sus límites</h3><ul class="why">
      <li>Para cada jugadora se usan sus vueltas reales hoyo a hoyo${+Cc.practice ? ` (práctica con peso ${Cc.practice === 1 ? "completo" : "de la mitad"})` : " de torneo"}${+Cc.halfLife ? `, pesando más las recientes (una vuelta de hace ${Cc.halfLife} días pesa la mitad)` : ""}. Se simula el torneo ${d.sp ? d.sp.S.toLocaleString("es-ES") : "2.000"} veces en ${esc(courseOf().l)} (${F.course[3]} pares 3, ${F.course[4]} pares 4 y ${F.course[5]} pares 5${F.course.pars ? ", en el orden de su tarjeta" : ""}), eligiendo vueltas y hoyos de su propio historial. La longitud y la dificultad del campo no se tienen en cuenta: solo cuántos pares 3, 4 y 5 tiene y en qué orden.</li>
      <li>Con pocas vueltas no sabemos bien su nivel: se añade un margen de duda que se reduce con cada vuelta. Por eso una jugadora con 4 vueltas muy buenas no pasa automáticamente por delante de otra con 20 vueltas sólidas.</li>
      <li>Los scores no se ajustan por la dificultad de cada campo ni por el tiempo: quien haya jugado campos más duros sale perjudicada. Es el límite más importante${pool === "all" ? ", y pesa más al mezclar NCAA y Nacional" : ""}.</li>
      <li>No mide lo que no está en los Excel: estado físico, experiencia en ese campo, química del equipo o rendimiento bajo presión en partidos de selección. Es una herramienta para decidir con datos, no un sustituto del criterio del seleccionador.</li>
      <li>La simulación usa siempre la misma semilla: con los mismos datos y ajustes da el mismo resultado.</li>
    </ul></section>`;
  }
  function bindResults(el, pool, d, uBy, F) {
    el.querySelectorAll("[data-setpair]").forEach(a => a.addEventListener("click", () => { Cc.pairBy = Cc.pairBy || {}; Cc.pairBy[pool] = a.dataset.setpair.split("|"); saveC(); }));
    el.querySelectorAll("[data-try]").forEach(b => b.addEventListener("click", () => {
      const k = b.dataset.try, cur = (Cc.tryBy[pool] || []).filter(x => d.eligible.includes(x));
      Cc.tryBy[pool] = cur.includes(k) ? cur.filter(x => x !== k) : cur.length >= F.N ? cur : cur.concat(k);
      saveC();
      el.querySelectorAll("[data-try]").forEach(x => x.setAttribute("aria-pressed", Cc.tryBy[pool].includes(x.dataset.try)));
      runTry(pool, d, uBy, F);
    }));
    if (d.sp) runTry(pool, d, uBy, F);
  }
  function runTry(pool, d, uBy, F) {
    const out = document.getElementById("tryres"); if (!out || !d.sp) return;
    const cur = (Cc.tryBy[pool] || []).filter(x => d.eligible.includes(x));
    if (cur.length !== d.sp.N) { out.innerHTML = `Llevas ${cur.length} de ${d.sp.N}.`; return; }
    const id = "t" + ++tryId;
    tryPending = { id, cb: ev => {
      if (!ev) { out.innerHTML = `Esta combinación no se ha evaluado: incluye alguna jugadora que se descartó antes de combinar por tener peor media. Quita alguna fija o reduce el mínimo de vueltas.`; return; }
      const same = ev.rank === 1;
      out.innerHTML = same ? `<div class="infobox">Es exactamente la combinación recomendada.</div>` : `<div class="kpis">${KPI("Puesto", `${ev.rank}.ª`, `de ${d.sp.total.toLocaleString("es-ES")}`)}${KPI("Por vuelta", fs(ev.perRound, 1), `+${f(ev.vsBest, 2)} golpes respecto a la recomendada`)}${KPI("Gana a la recomendada", pct(ev.pBeatBest), "de los torneos simulados")}${KPI("Rango probable", `${fs(ev.q10, 0)} a ${fs(ev.q90, 0)}`, `total en ${d.sp.R} vueltas`)}</div>`;
    } };
    getWorker().postMessage({ cmd: "eval", id, keys: cur });
  }

  /* ========================================================================
     PAREJAS: dos jugadoras, cómo se complementan y quién sale en cada hoyo
     ======================================================================== */
  const PAIR = window.GolfPair;
  function parseEventRound(t, par, pars) {
    const nums = String(t || "").match(/\d+/g);
    if (!nums) return null;
    if (nums.length === 1) { const v = +nums[0]; return v >= 50 && v <= 130 ? { tp: v - par, total: v } : null; }
    if (nums.length === 18) { const h = nums.map(Number); if (h.some(x => x < 1 || x > 15)) return null; const total = h.reduce((a, b) => a + b, 0); return { tp: total - par, total, holes: h.map((x, i) => x - pars[i]) }; }
    return { error: true };
  }
  function renderPair(pool, $app, shell, bindShell) {
    st.selPool = pool;
    const U = universe(pool);
    const ev = EVENTS.find(e => e.id === Cc.event) || EVENTS[0];
    const co = courseOf();
    const course = co.pars ? { pars: co.pars, 3: co[3], 4: co[4], 5: co[5] } : { 3: co[3], 4: co[4], 5: co[5] };
    const pars = SIM.coursePars(course), par = SIM.coursePar(course);
    const opt = { practice: +Cc.practice, from: Cc.from };
    Cc.pairBy = Cc.pairBy || {}; Cc.evR = Cc.evR || {};
    const evR = (Cc.evR[ev.id] = Cc.evR[ev.id] || {});
    const gpool = groupPoolOf(U);
    const manualOf = k => (evR[k] || []).map(t => parseEventRound(t, par, pars)).filter(v => v && !v.error).map(v => v.tp);
    const cand = U.filter(hasData).map(u => {
      const rounds = allRounds(u);
      const m = SIM.model(rounds, { ...opt, halfLife: +Cc.halfLife, groupPool: gpool, event: ev.match || null, course, eventManual: manualOf(u.key) });
      const evWeb = ev.match ? rounds.filter(r => SIM.isEvent(r, ev.match)).sort((a, b) => (a.date || "").localeCompare(b.date || "")) : [];
      return m ? { u, key: u.key, rounds, m, evWeb, c: PAIR.holeCounts(rounds.filter(r => r.holes), opt) } : null;
    }).filter(Boolean);
    let sel = (Cc.pairBy[pool] || []).filter(k => cand.some(x => x.key === k));
    if (sel.length < 2) sel = cand.slice().sort((a, b) => a.m.exp(course) - b.m.exp(course)).slice(0, 2).map(x => x.key);
    const nR = Math.max(1, +Cc.R || 2);
    const head = `
      <section class="card glass noprint">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div><h2>Parejas</h2><div class="muted">Elige dos jugadoras: cómo rinden juntas en foursomes (golpe alterno) y fourball (mejor bola), quién debe salir en los hoyos impares y si se complementan. Si ya se ha jugado el stroke play del torneo, apunta sus vueltas y se tienen en cuenta.</div></div>
          <button class="btn sm" id="pprint">Imprimir / PDF</button>
        </div>
        <div class="evsum" style="margin-top:12px">
          <div><span class="muted">Torneo</span><b>${esc(ev.l)}${ev.date ? " · " + esc(ev.date) : ""}</b></div>
          <div><span class="muted">Campo</span><b>${esc(co.l)} · par ${par}</b></div>
          <div><span class="muted">Cambiar</span><a href="#/${pool}/comb">Elegir otro torneo o campo en «Combinaciones»</a></div>
        </div>
        ${cand.length < 2 ? `<div class="warnbox" style="margin-top:12px">Hacen falta al menos dos jugadoras con vueltas${pool !== "all" ? `; prueba con «Ambas»` : ""}.</div>` : `
        <div class="row" style="margin-top:14px;align-items:flex-end">
          ${[0, 1].map(i => `<div class="fld" style="margin:0;flex:1;min-width:220px"><label for="pp${i}">Jugadora ${i ? "B" : "A"}</label><select class="inp" id="pp${i}">${cand.map(x => `<option value="${x.key}" ${sel[i] === x.key ? "selected" : ""} ${sel[1 - i] === x.key ? "disabled" : ""}>${esc(x.u.p.n)}${pool === "all" ? ` · ${x.u.mode === "ncaa" ? "NCAA" : "Nac."}` : ""} (${x.m.n} v.)</option>`).join("")}</select></div>`).join("")}
          <button class="btn sm" id="pswap" title="Intercambiar">⇄</button>
        </div>
        <details class="adv" ${sel.some(k => { const x = cand.find(y => y.key === k); return x && (x.evWeb.length || (evR[k] || []).some(Boolean)); }) ? "open" : ""}><summary>Vueltas del stroke play de este torneo</summary>
          <p class="muted" style="font-size:12.5px;margin:8px 0">${ev.match ? `Se cogen solas de los resultados de la web en cuanto se publican (${esc(ev.l)}, ${esc(ev.date || "")}). ` : "Este torneo no está en el calendario de la web: apúntalas a mano. "}Si quieres corregir o adelantar alguna, escribe el total (por ejemplo 74) o los 18 golpes hoyo a hoyo; lo escrito a mano manda y se guarda en este navegador.</p>
          ${sel.map((k, i) => { const x = cand.find(y => y.key === k); const web = x.evWeb.slice(0, nR); return `<div class="row" style="align-items:flex-end;margin-bottom:8px"><div style="min-width:180px"><b>${esc(x.u.p.n)}</b><div class="muted" style="font-size:11.5px">${web.length ? `Web: ${web.map(r => `${r.score} (${E.ftp(r.tp)})`).join(", ")}` : ev.match ? "Aún sin resultados en la web" : ""}</div></div>${Array.from({ length: nR }, (_, r) => `<div class="fld" style="margin:0;flex:1;min-width:140px"><label for="er${i}${r}">Vuelta ${r + 1}</label><input class="inp sm" id="er${i}${r}" data-er="${k}|${r}" value="${esc(((evR[k] || [])[r]) || "")}" placeholder="${web[r] ? web[r].score + " (web)" : "74 o 18 golpes"}" style="width:100%"></div>`).join("")}</div>`; }).join("")}
        </details>`}
      </section>`;
    let body = "";
    if (cand.length >= 2) {
      const prior = PAIR.pooled(cand.map(x => x.c));
      const R = Object.fromEntries(cand.map(x => [x.key, PAIR.rates(x.c, prior)]));
      /* nivel de cada una: el del modelo (Excel + resultados de la web + vueltas de este torneo); los porcentajes por golpe dan la forma de jugar */
      const lvl = Object.fromEntries(cand.map(x => [x.key, x.m.exp(course) - PAIR.solo(R[x.key], pars)]));
      const sh = k => lvl[k] || 0;
      const form = Object.fromEntries(cand.filter(x => x.m.ev).map(x => [x.key, { ent: x.m.ev.tps, exp: x.m.ev.exp, evMean: x.m.ev.mean, w: x.m.ev.w, shift: x.m.ev.shift, src: x.m.ev.src }]));
      const noStats = cand.filter(x => !x.c.n).map(x => x.key);
      const [kA, kB] = sel, A = R[kA], B = R[kB];
      const nm = k => cand.find(x => x.key === k).u.p.n, fn = k => first(nm(k));
      const fsAo = PAIR.foursomes(A, B, pars, true), fsBo = PAIR.foursomes(A, B, pars, false);
      const aOdd = fsAo.tot <= fsBo.tot, fsBest = aOdd ? fsAo : fsBo, fsOther = aOdd ? fsBo : fsAo;
      const adj = (sh(kA) + sh(kB)) / 2;
      const soloA = PAIR.solo(A, pars) + sh(kA), soloB = PAIR.solo(B, pars) + sh(kB);
      const fsTot = fsBest.tot + adj, fb = PAIR.fourball(A, B, pars) + adj;
      const sdA = PAIR.soloD(A, pars) + sh(kA), sdB = PAIR.soloD(B, pars) + sh(kB);
      /* todas las parejas posibles, para dar un puesto y una nota */
      const all = [];
      for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
        const x = cand[i].key, y = cand[j].key, X = R[x], Y = R[y], ad = (sh(x) + sh(y)) / 2;
        const f1 = PAIR.foursomes(X, Y, pars, true).tot, f2 = PAIR.foursomes(X, Y, pars, false).tot, fsb = Math.min(f1, f2) + ad;
        const sx = PAIR.solo(X, pars) + sh(x), sy = PAIR.solo(Y, pars) + sh(y);
        const fbb = PAIR.fourball(X, Y, pars) + ad, dx = PAIR.soloD(X, pars) + sh(x), dy = PAIR.soloD(Y, pars) + sh(y);
        all.push({ x, y, fs: fsb, fsSyn: (sx + sy) / 2 - fsb, fb: fbb, fbSyn: Math.min(dx, dy) - fbb });
      }
      const me = all.find(p => (p.x === kA && p.y === kB) || (p.x === kB && p.y === kA));
      const pctRank = (k, low) => { const v = all.map(p => p[k]); const better = v.filter(z => (low ? z < me[k] - 1e-9 : z > me[k] + 1e-9)).length; return { pos: better + 1, tot: v.length, score: v.length > 1 ? Math.round(100 * (1 - better / (v.length - 1))) : 100 }; };
      const rFs = pctRank("fs", true), rFb = pctRank("fb", true), rSynFs = pctRank("fsSyn", false), rSynFb = pctRank("fbSyn", false);
      const compat = Math.round((rSynFs.score + rSynFb.score) / 2);
      const med = k => { const v = all.map(p => p[k]).sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
      const edge = (me.fsSyn - med("fsSyn")) + 0.5 * (me.fbSyn - med("fbSyn"));
      const verdict = edge >= 0.3 && compat >= 60 ? { t: "Se complementan bien", c: "good" } : edge <= -0.3 && compat <= 40 ? { t: "No se complementan", c: "bad" } : { t: "Compatibilidad normal", c: "warn" };
      const edgeTxt = `Frente a una pareja típica del grupo: ${Math.abs(edge) < 0.05 ? "prácticamente igual" : `${f(Math.abs(edge), 2)} golpes por vuelta ${edge > 0 ? "mejor" : "peor"}`} por cómo encajan.`;
      const partners = k => all.filter(p => p.x === k || p.y === k).map(p => ({ o: p.x === k ? p.y : p.x, fs: p.fs, fb: p.fb })).sort((a, b) => a.fs - b.fs);
      const bestA = partners(kA), bestB = partners(kB);
      const better2 = (list, other, fld) => list.filter(p => p.o !== other && p[fld] < me[fld] - 0.5).slice(0, 2);
      const altA = better2(bestA, kB, "fs"), altB = better2(bestB, kA, "fs");
      const tOdd = aOdd ? kA : kB, tEven = aOdd ? kB : kA;
      const oddH = fsBest.holes.filter(h => h.hole % 2 === 1), evenH = fsBest.holes.filter(h => h.hole % 2 === 0);
      const cnt = (hs, t) => hs.filter(h => h.par === t).map(h => h.hole);
      const P = k => R[k];
      const pc = v => f(100 * v, 0) + "%";
      const why = [];
      const p3o = cnt(oddH, 3), p3e = cnt(evenH, 3), p5o = cnt(oddH, 5), p5e = cnt(evenH, 5);
      why.push(`En los impares hay ${p3o.length} par${p3o.length === 1 ? "" : "es"} 3 (${p3o.join(", ") || "—"}) y ${p5o.length} par${p5o.length === 1 ? "" : "es"} 5 (${p5o.join(", ") || "—"}); en los pares, ${p3e.length} par${p3e.length === 1 ? "" : "es"} 3 (${p3e.join(", ") || "—"}) y ${p5e.length} par${p5e.length === 1 ? "" : "es"} 5 (${p5e.join(", ") || "—"}).`);
      why.push(`Salidas: ${fn(kA)} coge calle el ${pc(A.fw)} de las veces y ${fn(kB)} el ${pc(B.fw)}.`);
      why.push(`Greenes desde el tee en pares 3: ${fn(kA)} ${pc(A.g["3"])}, ${fn(kB)} ${pc(B.g["3"])}.`);
      why.push(`Golpe al green en pares 4 desde calle: ${fn(kA)} ${pc(A.g["4f"])}, ${fn(kB)} ${pc(B.g["4f"])}; desde fuera de calle: ${pc(A.g["4m"])} y ${pc(B.g["4m"])}. En foursomes ese golpe lo da la que no ha salido.`);
      const diffOrder = fsOther.tot - fsBest.tot;
      const formTxt = Object.keys(form).filter(k => k === kA || k === kB).map(k => { const F = form[k]; return `${fn(k)} lleva ${F.ent.map(v => E.ftp(v)).join(", ")} en este torneo (${F.src === "manual" ? "apuntado a mano" : "resultados de la web"}); se esperaba ${fs(F.exp, 1)} por vuelta. Su nivel se ajusta ${fs(F.shift, 1)} golpes (peso ${pc(F.w)}: cuantas más vueltas previas tiene, menos cambia por dos vueltas).`; });
      /* hoyo a hoyo del torneo si se han apuntado los golpes */
      const holesEv = k => { const hs = (evR[k] || []).map(t => parseEventRound(t, par, pars)).filter(e => e && e.holes); if (!hs.length) return null; const odd = mean(hs.flatMap(e => e.holes.filter((_, i) => i % 2 === 0))), even = mean(hs.flatMap(e => e.holes.filter((_, i) => i % 2 === 1))); return { odd: odd * 9, even: even * 9 }; };
      const hA = holesEv(kA), hB = holesEv(kB);
      const rows = [["Calles (salidas en pares 4 y 5)", "fw", null], ["Green desde el tee en pares 3", "g", "3"], ["Green en pares 4 tras coger calle", "g", "4f"], ["Green en pares 4 sin coger calle", "g", "4m"], ["Green en pares 5 tras coger calle", "g", "5f"], ["Green en pares 5 sin coger calle", "g", "5m"]];
      const rateRow = ([l, k, s]) => { const va = s ? A[k][s] : A[k], vb = s ? B[k][s] : B[k], na = s ? A.gN[s] : A.fwN, nb = s ? B.gN[s] : B.fwN; const best = Math.abs(va - vb) < 0.03 ? "" : va > vb ? fn(kA) : fn(kB); return `<tr><td>${l}</td><td class="n"><b>${pc(va)}</b> <span class="muted">(${na})</span></td><td class="n"><b>${pc(vb)}</b> <span class="muted">(${nb})</span></td><td>${best ? `<span class="chip good">${esc(best)}</span>` : `<span class="muted">parecidas</span>`}</td></tr>`; };
      const gRow = t => `<tr><td>Par ${t}: score con green / sin green</td><td class="n">${fs(A.eG[t], 2)} / ${fs(A.eM[t], 2)}</td><td class="n">${fs(B.eG[t], 2)} / ${fs(B.eM[t], 2)}</td><td class="muted">${A.eG[t] + A.eM[t] < B.eG[t] + B.eM[t] - 0.1 ? esc(fn(kA)) : B.eG[t] + B.eM[t] < A.eG[t] + A.eM[t] - 0.1 ? esc(fn(kB)) : "parecidas"}</td></tr>`;
      const altTxt = (k, alts) => alts.length ? `${esc(fn(k))} rendiría mejor con ${alts.map(a => `${esc(nm(a.o))} (${fs(a.fs, 1)} en foursomes)`).join(" o ")}.` : "";
      body = `
      <section class="card glass rec">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div><div class="eyebrow">Pareja</div><h2 style="font-size:22px">${esc(nm(kA))} + ${esc(nm(kB))}</h2><div class="muted">${esc(co.l)} · par ${par} · nivel con ${cand.find(x => x.key === kA).m.n} y ${cand.find(x => x.key === kB).m.n} vueltas (Excel y web)${form[kA] || form[kB] ? " · con las vueltas de este torneo" : ""}</div></div>
          <div class="compat ${verdict.c}"><div class="cv">${compat}</div><div><b>${verdict.t}</b><div class="muted" style="font-size:11.5px">compatibilidad (0–100)</div><div class="muted" style="font-size:11.5px;max-width:260px">${edgeTxt}</div></div></div>
        </div>
        <div class="kpis" style="margin-top:14px">
          ${KPI("Foursomes", fs(fsTot, 1), `${f(par + fsTot, 1)} golpes · ${rFs.pos}.ª mejor de ${rFs.tot} parejas posibles`)}
          ${KPI("Fourball", fs(fb, 1), `${f(par + fb, 1)} golpes · ${rFb.pos}.ª de ${rFb.tot}`)}
          ${KPI("Por separado", `${fs(soloA, 1)} / ${fs(soloB, 1)}`, `${esc(fn(kA))} / ${esc(fn(kB))}, cada una sola`)}
          ${KPI("Salida en impares", esc(fn(tOdd)), diffOrder >= 0.05 ? `${f(diffOrder, 2)} golpes mejor que al revés` : "da casi igual el orden")}
        </div>
        <div class="grid2" style="margin-top:14px">
          <div class="state ${rSynFs.score >= 66 ? "good" : rSynFs.score <= 33 ? "bad" : ""}"><div class="eyebrow">En foursomes</div><p>${me.fsSyn >= 0 ? `Juntas hacen ${f(me.fsSyn, 2)} golpes menos que la media de las dos jugando solas` : `Juntas hacen ${f(-me.fsSyn, 2)} golpes más que la media de las dos jugando solas`}: complementariedad ${rSynFs.score}/100 (puesto ${rSynFs.pos} de ${rSynFs.tot}).</p></div>
          <div class="state ${rSynFb.score >= 66 ? "good" : rSynFb.score <= 33 ? "bad" : ""}"><div class="eyebrow">En fourball</div><p>La mejor bola de las dos baja ${f(me.fbSyn, 1)} golpes respecto a la mejor de ellas jugando sola: complementariedad ${rSynFb.score}/100 (puesto ${rSynFb.pos} de ${rSynFb.tot}). Suma más cuanto más birdies hacen y en hoyos distintos fallan.</p></div>
        </div>
        ${altA.length || altB.length ? `<div class="warnbox" style="margin-top:12px"><b>Hay parejas mejores para foursomes.</b> ${altTxt(kA, altA)} ${altTxt(kB, altB)}</div>` : `<div class="infobox" style="margin-top:12px">Ninguna de las dos tiene una compañera claramente mejor para foursomes (más de medio golpe).</div>`}
        ${formTxt.length ? `<div class="infobox" style="margin-top:10px"><b>Vueltas de este torneo.</b> ${formTxt.map(esc).join(" ")}</div>` : ""}
        ${noStats.filter(k => k === kA || k === kB).length ? `<div class="warnbox" style="margin-top:10px">${noStats.filter(k => k === kA || k === kB).map(k => esc(nm(k))).join(" y ")} no ${noStats.filter(k => k === kA || k === kB).length > 1 ? "tienen" : "tiene"} Excel con hoyo a hoyo: su nivel sale de sus resultados en la web, pero sus calles y greenes se toman de la media del grupo. Sube su Excel para que el orden de salida y la compatibilidad sean de verdad suyos.</div>` : ""}
      </section>
      <section class="card glass"><h3>Quién sale en cada hoyo (foursomes) <small>${esc(fn(tOdd))} en los impares, ${esc(fn(tEven))} en los pares</small></h3>
        <div class="holes tee">${fsBest.holes.map(h => `<span class="h p${h.par} ${h.tee === (aOdd ? "A" : "B") ? "ta" : "tb"}" title="Hoyo ${h.hole} · par ${h.par} · sale ${esc(fn(h.tee === "A" ? kA : kB))} · green ${pc(h.g)} · esperado ${fs(h.e, 2)}"><i>${h.hole}</i>${h.par}<em>${esc(fn(h.tee === "A" ? kA : kB)).slice(0, 3)}</em></span>`).join("")}</div>
        <ul class="why">${why.map(w => `<li>${esc(w)}</li>`).join("")}<li>Con ${esc(fn(tOdd))} en los impares la pareja hace ${fs(fsBest.tot + adj, 2)} por vuelta; al revés, ${fs(fsOther.tot + adj, 2)}.${diffOrder < 0.15 ? " La diferencia es pequeña: podéis decidir por otros motivos (quién está más cómoda con el driver, el primer tee, etc.)." : ""}</li>
        ${hA || hB ? `<li>En este torneo, hoyo a hoyo: ${[[kA, hA], [kB, hB]].filter(z => z[1]).map(([k, h]) => `${esc(fn(k))} va ${fs(h.odd, 1)} en los impares y ${fs(h.even, 1)} en los pares (por cada 9 hoyos)`).join("; ")}. Con dos vueltas es poco para decidir, pero sirve como pista.</li>` : ""}</ul>
      </section>
      <div class="grid2">
        <section class="card glass"><h3>Sus estadísticas, frente a frente <small>entre paréntesis, hoyos con ese dato</small></h3>
          <div class="tw"><table><thead><tr><th></th><th class="n">${esc(fn(kA))}</th><th class="n">${esc(fn(kB))}</th><th>Mejor</th></tr></thead><tbody>${rows.map(rateRow).join("")}${[3, 4, 5].map(gRow).join("")}</tbody></table></div>
          <p class="muted" style="font-size:11.5px;margin:6px 0 0">Score con green / sin green: media sobre el par en ese tipo de hoyo cuando llega al green en regulación y cuando no (refleja juego corto y putt). Con pocos hoyos, cada porcentaje se acerca a la media del grupo.</p></section>
        <section class="card glass"><h3>Mejores compañeras <small>foursomes, en este campo</small></h3>
          ${[[kA, bestA], [kB, bestB]].map(([k, l]) => `<h4 class="h4">${esc(nm(k))}</h4><div class="tw"><table><tbody>${l.slice(0, 4).map((p, i) => `<tr${(p.o === kA || p.o === kB) ? ' class="hl"' : ""}><td>${i + 1}</td><td>${esc(nm(p.o))}</td><td class="n">foursomes <b>${fs(p.fs, 1)}</b></td><td class="n">fourball <b>${fs(p.fb, 1)}</b></td><td><button class="btn sm" data-pair="${k}|${p.o}">Ver</button></td></tr>`).join("")}</tbody></table></div>`).join("")}
        </section>
      </div>
      <section class="card glass"><h3>Cómo se calcula</h3><ul class="why">
        <li><b>Foursomes:</b> en cada hoyo se reparten los golpes como en golpe alterno. En par 3, la que sale pega al green. En par 4, la que sale pega el drive y la compañera el golpe al green. En par 5, la que sale pega el primero y el tercero. Alrededor y dentro del green se usa la media de las dos. Con sus porcentajes reales sale el score esperado de cada hoyo.</li>
        <li><b>Fourball:</b> en cada hoyo cuenta el mejor score de las dos, usando cómo se reparten sus scores en pares 3, 4 y 5.</li>
        <li><b>Compatibilidad:</b> cuánto mejor (o peor) rinden juntas de lo que rinden por separado, comparado con todas las parejas posibles del grupo. Una pareja puede ser muy fuerte y poco compatible (dos jugadoras muy buenas con el mismo perfil), o al revés.</li>
        <li><b>Nivel:</b> sale de todas sus vueltas de torneo: las de los Excel y los resultados publicados en la web (de esos solo se sabe el total de cada vuelta). Los porcentajes de calles y greenes, solo de los Excel.</li>
        <li><b>Vueltas del torneo:</b> se cogen solas de la web en cuanto se publican y cambian su nivel esperado sin olvidar su historial. Dos vueltas pesan más en una jugadora con pocas vueltas guardadas que en una con muchas.</li>
        <li>No mide química, nervios ni cómo se llevan: eso lo sabe el equipo técnico.</li>
      </ul></section>`;
    }
    $app.innerHTML = shell("pair", subnav("pair", pool) + head + body);
    bindShell();
    const re = () => { saveC(); const y = scrollY; renderPair(pool, $app, shell, bindShell); scrollTo(0, y); };
    [0, 1].forEach(i => { const el = document.getElementById("pp" + i); if (el) el.addEventListener("change", () => { const s2 = sel.slice(); s2[i] = el.value; Cc.pairBy[pool] = s2; re(); }); });
    const sw = document.getElementById("pswap"); if (sw) sw.addEventListener("click", () => { Cc.pairBy[pool] = [sel[1], sel[0]]; re(); });
    document.querySelectorAll("[data-er]").forEach(el => el.addEventListener("change", () => {
      const [k, r] = el.dataset.er.split("|"); const v = el.value.trim();
      if (v && (!parseEventRound(v, par, pars) || parseEventRound(v, par, pars).error)) { toast("Escribe el total (por ejemplo 74) o los 18 golpes", 3500); return; }
      const arr = (Cc.evR[ev.id][k] = Cc.evR[ev.id][k] || []); arr[+r] = v; re();
    }));
    document.querySelectorAll("[data-pair]").forEach(b => b.addEventListener("click", () => { Cc.pairBy[pool] = b.dataset.pair.split("|"); re(); window.scrollTo(0, 0); }));
    const pp = document.getElementById("pprint"); if (pp) pp.addEventListener("click", () => window.print());
  }

  return { renderExplore, renderCombos, renderPair };
};
