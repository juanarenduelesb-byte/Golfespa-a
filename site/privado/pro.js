/* Dashboard «Pro» (propuesta). Cuadrícula bento, claro y oscuro. Solo datos reales de los Excel subidos.
   window.DashPro(ctx) → render($app, shell, bindShell). */
(function (G) {
  "use strict";
  G.DashPro = function (ctx) {
    const { E, st, players, playerStats, avatar, esc, f, fs, MODES, groupOf } = ctx;
    const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
    const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((t, v) => t + (v - m) ** 2, 0) / (a.length - 1)); };
    const sgn = (v, d = 1) => (v == null ? "—" : fs(v, d));
    const pc = (v, d = 1) => (v == null ? "—" : f(v, d) + "%");
    const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const fmtD = iso => { if (!iso) return ""; const [, m, d] = iso.split("-"); return `${+d} ${MES[+m - 1]}`; };
    const tms = d => new Date(d + "T12:00:00Z").getTime();
    const short = n => { const w = String(n).split(" "); return w[0] + (w[1] ? " " + w[1][0] + "." : ""); };
    let uid = 0;

    /* ---------- piezas SVG ---------- */
    function ring(val, ref, label) {
      const R = 40, C = 2 * Math.PI * R, v = val == null ? 0 : Math.max(0, Math.min(100, val));
      const a = ref == null ? null : ((ref / 100) * 360 - 90) * Math.PI / 180;
      const up = val != null && ref != null && val >= ref;
      return `<div class="pr-ring">
        <svg viewBox="0 0 100 100" role="img" aria-label="${esc(label)} ${val == null ? "sin datos" : f(val, 1) + "%"}">
          <circle cx="50" cy="50" r="${R}" class="trk"/>
          <circle cx="50" cy="50" r="${R}" class="val" style="--c:${C.toFixed(1)};--o:${(C * (1 - v / 100)).toFixed(1)}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - v / 100)).toFixed(1)}" transform="rotate(-90 50 50)"/>
          ${a == null ? "" : `<line x1="${(50 + 33 * Math.cos(a)).toFixed(1)}" y1="${(50 + 33 * Math.sin(a)).toFixed(1)}" x2="${(50 + 47 * Math.cos(a)).toFixed(1)}" y2="${(50 + 47 * Math.sin(a)).toFixed(1)}" class="ref"/>`}
          <text x="50" y="52" class="big">${val == null ? "—" : f(val, 0)}<tspan class="u" dx="1">%</tspan></text>
        </svg>
        <div class="pr-ring-l">${esc(label)}</div>
        <div class="pr-ring-s ${up ? "up" : "dn"}">${val == null || ref == null ? "&nbsp;" : `${up ? "▲" : "▼"} ${f(Math.abs(val - ref), 1)} vs LPGA`}</div>
      </div>`;
    }
    function donut(parts) {
      const tot = parts.reduce((t, p) => t + p.n, 0) || 1, R = 42, C = 2 * Math.PI * R;
      let acc = 0;
      const arcs = parts.map(p => { const len = (p.n / tot) * C, s = `<circle cx="55" cy="55" r="${R}" class="seg" style="stroke:${p.c}" stroke-dasharray="${Math.max(0, len - 2).toFixed(1)} ${C.toFixed(1)}" stroke-dashoffset="${(-acc).toFixed(1)}" transform="rotate(-90 55 55)"><title>${esc(p.l)}: ${p.n}</title></circle>`; acc += len; return s; }).join("");
      return `<div class="pr-donut"><svg viewBox="0 0 110 110" role="img" aria-label="Reparto de vueltas">${arcs}<text x="55" y="53" class="big">${tot}</text><text x="55" y="68" class="lab">vueltas</text></svg>
        <ul>${parts.map(p => `<li><i style="background:${p.c}"></i><span>${esc(p.l)}</span><b>${Math.round((p.n / tot) * 100)}%</b></li>`).join("")}</ul></div>`;
    }
    function area(vals, w = 420, h = 110) {
      const v = vals.filter(x => x != null); if (v.length < 2) return "";
      const lo = Math.min(...v) - 0.4, hi = Math.max(...v) + 0.4, id = "ar" + ++uid;
      const pts = v.map((y, i) => [(i * w) / (v.length - 1), 6 + ((y - lo) / (hi - lo)) * (h - 12)]);
      const d = pts.map((p, i) => { if (!i) return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`; const q = pts[i - 1], cx = (q[0] + p[0]) / 2; return `C${cx.toFixed(1)} ${q[1].toFixed(1)} ${cx.toFixed(1)} ${p[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`; }).join(" ");
      return `<svg class="pr-area" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pa)" stop-opacity=".32"/><stop offset="1" stop-color="var(--pa)" stop-opacity="0"/></linearGradient></defs><path d="${d} L${w} ${h} L0 ${h} Z" fill="url(#${id})"/><path d="${d}" class="ln" vector-effect="non-scaling-stroke"/></svg>`;
    }
    function spark(vals, w = 120, h = 32) {
      const v = vals.filter(x => x != null); if (v.length < 2) return `<span class="pr-mut">—</span>`;
      const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1, id = "sp" + ++uid;
      const pts = v.map((y, i) => [2 + (i * (w - 4)) / (v.length - 1), 3 + ((y - lo) / span) * (h - 6)]);
      const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" "), l = pts[pts.length - 1];
      return `<svg class="pr-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pa)" stop-opacity=".28"/><stop offset="1" stop-color="var(--pa)" stop-opacity="0"/></linearGradient></defs><path d="${d} L${l[0].toFixed(1)} ${h} L2 ${h} Z" fill="url(#${id})"/><path d="${d}" class="ln"/><circle cx="${l[0]}" cy="${l[1]}" r="2.6" class="dot"/></svg>`;
    }
    function bar(val, ref) {
      if (val == null) return `<span class="pr-mut">—</span>`;
      return `<span class="pr-bar" title="LPGA ${ref == null ? "—" : f(ref, 1) + "%"}"><i style="width:${Math.max(2, Math.min(100, val))}%" class="${ref != null && val >= ref ? "ok" : ""}"></i>${ref != null ? `<b style="left:${ref}%"></b>` : ""}<em>${f(val, 0)}%</em></span>`;
    }
    function timeline(rows) {
      const pts = rows.flatMap(r => r.L.filter(x => x.tp != null && x.date).map(x => ({ d: x.date, tp: x.tp, n: r.p.n, ev: x.event || "" })));
      if (pts.length < 3) return `<p class="pr-mut">Hacen falta más vueltas para ver el ritmo del grupo.</p>`;
      pts.sort((a, b) => a.d.localeCompare(b.d));
      const t0 = tms(pts[0].d), t1 = Math.max(tms(pts[pts.length - 1].d), t0 + 864e5), W = 1000, H = 330, L = 42, Rr = 10, T = 12, B = 26;
      const sv = pts.map(p => p.tp).sort((a, b) => a - b), q = x => sv[Math.round(x * (sv.length - 1))];
      const lo = Math.min(-4, Math.floor(q(0.02))), hi = Math.max(6, Math.ceil(q(0.98))), clip = v => Math.max(lo, Math.min(hi, v)), step = hi - lo > 16 ? 4 : 2;
      const X = d => L + ((tms(d) - t0) / (t1 - t0)) * (W - L - Rr), Y = v => T + ((clip(v) - lo) / (hi - lo)) * (H - T - B);
      const days = [...new Set(pts.map(p => p.d))];
      const roll = days.map(d => [X(d), Y(med(pts.filter(p => p.d <= d && tms(d) - tms(p.d) <= 21 * 864e5).map(p => p.tp)))]);
      const path = roll.map((p, i) => { if (!i) return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`; const q0 = roll[i - 1], cx = (q0[0] + p[0]) / 2; return `C${cx.toFixed(1)} ${q0[1].toFixed(1)} ${cx.toFixed(1)} ${p[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`; }).join(" ");
      const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
      const months = []; for (let d = new Date(t0); d.getTime() <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) { const m = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`; if (tms(m) >= t0) months.push(m); }
      const id = "tl" + ++uid;
      return `<svg class="pr-tl" viewBox="0 0 ${W} ${H}" role="img" aria-label="Todas las vueltas del grupo en el tiempo">
        <defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pa)" stop-opacity=".18"/><stop offset="1" stop-color="var(--pa)" stop-opacity="0"/></linearGradient></defs>
        ${ticks.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? "zero" : "g"}"/><text x="${L - 8}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v === 0 ? "par" : (v > 0 ? "+" : "") + v}</text>`).join("")}
        ${months.map(m => `<text x="${X(m)}" y="${H - 6}" class="ax">${MES[+m.slice(5, 7) - 1]}</text>`).join("")}
        <path d="${path} L${roll[roll.length - 1][0]} ${H - B} L${roll[0][0]} ${H - B} Z" fill="url(#${id})"/>
        ${pts.map(p => `<circle cx="${X(p.d).toFixed(1)}" cy="${Y(p.tp).toFixed(1)}" r="${p.tp !== clip(p.tp) ? 4.5 : 3.4}" class="pt ${p.tp < 0 ? "u" : p.tp > 3 ? "o" : ""} ${p.tp !== clip(p.tp) ? "x" : ""}"><title>${esc(p.n)} · ${fmtD(p.d)} · ${esc(p.ev)} · ${E.ftp(p.tp)}</title></circle>`).join("")}
        <path d="${path}" class="avg"/>
      </svg>`;
    }

    return function render($app, shell, bindShell) {
      const md = st.mode;
      st.pro = st.pro || {};
      const P = st.pro, basis = P.basis || "todas", per = P.per || "all";
      const cut = per === "90" ? new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10) : null;
      /* cada jugadora: sus vueltas reales del Excel, filtradas por periodo */
      const rows = players(md).map(p => {
        const r = playerStats(md, p, basis, "all"); if (!r.m) return null;
        let rounds = (r.rounds || []).filter(x => x.date);
        if (cut) rounds = rounds.filter(x => x.date >= cut);
        if (per === "10") { const ok = E.compute(rounds, basis).list || []; const keep = new Set(ok.slice().sort((a, b) => (a.date || "").localeCompare(b.date || "")).slice(-10).map(x => x.date + "|" + x.event + "|" + x.rnd)); rounds = rounds.filter(x => keep.has(x.date + "|" + x.event + "|" + x.rnd)); }
        const m = E.compute(rounds, basis); if (!m.n) return null;
        const L = (m.list || []).filter(x => x.tp != null).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
        const tps = L.map(x => x.tp);
        return { p, rs: r.rs, m, L, tps, avg: mean(tps), sd: sd(tps), best: tps.length ? Math.min(...tps) : null, l5: tps.length >= 8 ? mean(tps.slice(-5)) : null };
      }).filter(r => r && r.tps.length).sort((a, b) => a.avg - b.avg);
      const withX = players(md).filter(p => playerStats(md, p, basis, "all").rs.length).length, noX = players(md).length - withX;
      const allR = rows.flatMap(r => r.L.map(x => ({ ...x, r }))).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const tpsAll = allR.map(x => x.tp), gAvg = mean(tpsAll), LP = E.LPGA;
      const wAvg = k => mean(rows.map(r => r.m[k]).filter(v => v != null));
      const last10 = tpsAll.slice(-10), prev = tpsAll.slice(0, -10);
      const trend = last10.length >= 6 && prev.length >= 6 ? mean(last10) - mean(prev) : null;
      const trendSeries = (() => { const days = [...new Set(allR.map(x => x.date))]; return days.map(d => med(allR.filter(x => x.date <= d && tms(d) - tms(x.date) <= 21 * 864e5).map(x => x.tp))); })();

      /* titulares */
      const ok8 = rows.filter(r => r.tps.length >= 8);
      const pick = (arr, key, low) => arr.filter(r => key(r) != null).sort((a, b) => (low ? key(a) - key(b) : key(b) - key(a)))[0];
      const ins = [];
      const form = pick(ok8, r => (r.l5 == null ? null : r.avg - r.l5), false);
      if (form && form.avg - form.l5 > 0.3) ins.push(["En forma", form, sgn(form.l5), `en sus últimas 5 · ${f(form.avg - form.l5, 1)} mejor que su media`]);
      const reg = pick(ok8, r => r.sd, true); if (reg) ins.push(["La más regular", reg, "σ " + f(reg.sd, 1), "golpes de variación entre vueltas"]);
      const gi = pick(rows, r => r.m.gir, false); if (gi) ins.push(["Mejor a green", gi, pc(gi.m.gir), `greenes en regulación · LPGA ${f(LP.gir.avg, 1)}%`]);
      const sc = pick(rows, r => r.m.scr, false); if (sc) ins.push(["Mejor recuperando", sc, pc(sc.m.scr), `scrambling · LPGA ${f(LP.scr.avg, 1)}%`]);
      const pu = pick(rows, r => r.m.putts, true); if (pu) ins.push(["Mejor con el putt", pu, f(pu.m.putts, 1), `putts por vuelta · LPGA ${f(LP.putts.avg, 1)}`]);

      /* récords */
      const rec = [];
      const bestR = allR.filter(x => x.tp != null).sort((a, b) => a.tp - b.tp || (b.date || "").localeCompare(a.date || ""))[0];
      if (bestR) rec.push(["Mejor vuelta", bestR.r, `${bestR.score ?? ""} <small>(${E.ftp(bestR.tp)})</small>`, `${esc(bestR.event || "")} · ${fmtD(bestR.date)}`]);
      const birdR = allR.filter(x => x.birdies != null).sort((a, b) => b.birdies - a.birdies)[0];
      if (birdR && birdR.birdies > 0) rec.push(["Más birdies en una vuelta", birdR.r, `${birdR.birdies}`, `${esc(birdR.event || "")} · ${fmtD(birdR.date)}`]);
      const girR = allR.filter(x => x.gir != null).sort((a, b) => b.gir - a.gir)[0];
      if (girR) rec.push(["Más greenes en una vuelta", girR.r, `${girR.gir}<small>/18</small>`, `${esc(girR.event || "")} · ${fmtD(girR.date)}`]);
      const streak = rows.map(r => { let b = 0, c = 0; r.tps.forEach(t => { c = t <= 0 ? c + 1 : 0; b = Math.max(b, c); }); return { r, b }; }).sort((a, b) => b.b - a.b)[0];
      if (streak && streak.b >= 2) rec.push(["Racha al par o mejor", streak.r, `${streak.b} <small>vueltas</small>`, "seguidas"]);

      /* reparto de vueltas */
      const dist = [
        { l: "Bajo par", n: tpsAll.filter(t => t < 0).length, c: "var(--pu)" },
        { l: "Par a +2", n: tpsAll.filter(t => t >= 0 && t <= 2).length, c: "var(--pn, var(--pa))" },
        { l: "+3 a +5", n: tpsAll.filter(t => t >= 3 && t <= 5).length, c: "var(--pw)" },
        { l: "+6 o más", n: tpsAll.filter(t => t >= 6).length, c: "var(--po)" },
      ];

      /* cara a cara */
      const keys = rows.map(r => r.p.id);
      let h2h = (P.h2h || []).filter(k => keys.includes(k)); if (h2h.length < 2) h2h = keys.slice(0, 2);
      P.h2h = h2h;
      const A = rows.find(r => r.p.id === h2h[0]), B = rows.find(r => r.p.id === h2h[1]);
      const HK = [["avg", "Media sobre el par", true, v => sgn(v, 2)], ["birdiePct", "% hoyos birdie o mejor", false, v => pc(v)], ["gir", "Greenes", false, v => pc(v)], ["fir", "Calles", false, v => pc(v)], ["scr", "Scrambling", false, v => pc(v)], ["putts", "Putts por vuelta", true, v => (v == null ? "—" : f(v, 1))], ["par3", "Media par 3", true, v => (v == null ? "—" : f(v, 2))], ["par4", "Media par 4", true, v => (v == null ? "—" : f(v, 2))], ["par5", "Media par 5", true, v => (v == null ? "—" : f(v, 2))]];
      const hv = (r, k) => (k === "avg" ? r.avg : r.m[k]);
      const h2hRows = A && B ? HK.map(([k, l, low, fm]) => {
        const a = hv(A, k), b = hv(B, k);
        if (a == null && b == null) return "";
        const win = a == null || b == null || a === b ? 0 : (low ? a < b : a > b) ? -1 : 1;
        const all = rows.map(r => hv(r, k)).filter(v => v != null), lo = Math.min(...all), hi = Math.max(...all), sc2 = v => (v == null || hi === lo ? 0.5 : low ? (hi - v) / (hi - lo) : (v - lo) / (hi - lo));
        return `<div class="pr-h2h-r"><span class="v ${win === -1 ? "w" : ""}">${fm(a)}</span><span class="b l"><i style="width:${(12 + sc2(a) * 88).toFixed(0)}%" class="${win === -1 ? "w" : ""}"></i></span><span class="k">${esc(l)}</span><span class="b r"><i style="width:${(12 + sc2(b) * 88).toFixed(0)}%" class="${win === 1 ? "w" : ""}"></i></span><span class="v ${win === 1 ? "w" : ""}">${fm(b)}</span></div>`;
      }).join("") : "";
      const winsA = A && B ? HK.filter(([k, , low]) => { const a = hv(A, k), b = hv(B, k); return a != null && b != null && a !== b && (low ? a < b : a > b); }).length : 0;
      const winsB = A && B ? HK.filter(([k, , low]) => { const a = hv(A, k), b = hv(B, k); return a != null && b != null && a !== b && (low ? a > b : a < b); }).length : 0;

      /* tipo de hoyo frente a la LPGA */
      const holeT = [["par3", "Par 3"], ["par4", "Par 4"], ["par5", "Par 5"]].map(([k, l]) => ({ l, v: wAvg(k), lp: LP[k].avg, n: rows.filter(r => r.m[k] != null).length }));

      /* mapa de fortalezas */
      const heatK = [["tp", "Media", true], ["birdiePct", "Birdies", false], ["gir", "Greenes", false], ["fir", "Calles", false], ["scr", "Scr.", false], ["putts", "Putts", true], ["par3", "P3", true], ["par4", "P4", true], ["par5", "P5", true]];
      const heatCell = (k, low, v) => {
        const vals = rows.map(r => r.m[k]).filter(x => x != null);
        if (v == null) return `<td class="na">—</td>`;
        const p = vals.length > 1 ? vals.filter(x => (low ? x > v : x < v)).length / (vals.length - 1) : 0.5;
        const txt = k === "tp" ? sgn(v, 1) : ["gir", "fir", "scr", "birdiePct"].includes(k) ? f(v, 0) : f(v, k === "putts" ? 1 : 2);
        return `<td style="--p:${p.toFixed(2)}" title="Mejor que el ${Math.round(p * 100)} % del grupo">${txt}</td>`;
      };

      const feed = allR.slice(-6).reverse();
      const card = (cls, body) => `<section class="pr-c ${cls}">${body}</section>`;
      const head = (t, s) => `<div class="pr-h3"><h3>${t}</h3>${s ? `<span>${s}</span>` : ""}</div>`;

      const inner = `
      <nav class="pr-tabs noprint" aria-label="Dashboard"><a href="#/${md}/dash" aria-current="page">Resumen</a><a href="#/${md}/dash/detalle">Análisis detallado</a></nav>
      <div class="pro">
        <div class="pr-top">
          <div><div class="pr-eye"><span class="pr-live"></span>Dashboard · ${esc(MODES[md].t)}</div><h2 class="pr-title">Pulso del equipo</h2>
            <div class="pr-mut">${rows.length} jugadoras · ${tpsAll.length} vueltas${allR.length ? ` · última ${fmtD(allR[allR.length - 1].date)}` : ""}${noX ? ` · ${noX} sin Excel todavía` : ""}</div></div>
          <div class="pr-ctl">
            <div class="pr-seg" role="group" aria-label="Periodo"><button data-pp="all" aria-pressed="${per === "all"}">Todo</button><button data-pp="90" aria-pressed="${per === "90"}">90 días</button><button data-pp="10" aria-pressed="${per === "10"}">Últimas 10</button></div>
            <div class="pr-seg" role="group" aria-label="Vueltas"><button data-pb="todas" aria-pressed="${basis === "todas"}">Todas</button><button data-pb="torneo" aria-pressed="${basis === "torneo"}">Torneo</button></div>
            
          </div>
        </div>
        ${!rows.length ? card("s12", `<p class="pr-mut">No hay vueltas ${per !== "all" ? "en este periodo" : "todavía"} en ${esc(MODES[md].t)}.</p>`) : `
        <div class="pr-grid">
          ${card("s5 pr-hero", `<div class="pr-lab">Media del grupo sobre el par</div>
            <div class="pr-mega ${gAvg <= 0 ? "u" : ""}">${sgn(gAvg, 2)}</div>
            <div class="pr-hero-s">${trend == null ? "" : `<span class="pr-chip ${trend < 0 ? "up" : trend > 0 ? "dn" : ""}">${trend < 0 ? "▲" : "▼"} ${f(Math.abs(trend), 1)}</span> últimas 10 vueltas frente a las anteriores · `}${f(mean(rows.map(r => r.m.score).filter(v => v != null)), 1)} golpes de media</div>
            <div class="pr-hero-ch">${area(trendSeries)}</div>`)}
          ${card("s4", `${head("Juego largo y corto", "media del grupo")}<div class="pr-rings">${ring(wAvg("gir"), LP.gir.avg, "Greenes")}${ring(wAvg("fir"), LP.fir.avg, "Calles")}${ring(wAvg("scr"), LP.scr.avg, "Scrambling")}</div>
            <div class="pr-putts"><span class="pr-lab">Putts / vuelta</span><b>${f(wAvg("putts"), 1)}</b><span class="pr-mut">LPGA ${f(LP.putts.avg, 1)}</span></div>`)}
          ${card("s3", `${head("Reparto de vueltas")}${donut(dist)}`)}

          ${ins.length ? `<div class="pr-ins">${ins.map(([t, r, v, s], i) => `<a class="pr-c pr-in" style="--i:${i}" href="#/${md}/p/${r.p.id}"><div class="pr-lab">${esc(t)}</div><div class="pr-in-v">${esc(v)}</div><div class="pr-in-p">${avatar(r.p, md, "sm")}<span><b>${esc(r.p.n)}</b><small>${esc(s)}</small></span></div></a>`).join("")}</div>` : ""}

          ${card("s12", `${head("Clasificación", "media sobre el par · pulsa una jugadora para ver su dashboard")}
            <div class="pr-lb"><div class="pr-lr hd"><span>#</span><span>Jugadora</span><span class="n">Media</span><span class="n">Últ. 5</span><span class="n">Mejor</span><span class="n">σ</span><span>Greenes</span><span>Calles</span><span>Scrambling</span><span class="n">Putts</span><span>Tendencia</span></div>
            ${rows.map((r, i) => { const d = r.l5 == null ? null : r.l5 - r.avg; return `<a class="pr-lr" style="--i:${i}" href="#/${md}/p/${r.p.id}">
              <span class="rk ${i < 3 ? "lead" : ""}">${i + 1}</span>
              <span class="pl">${avatar(r.p, md, "sm")}<span><b>${esc(r.p.n)}</b><small>${esc(groupOf(md, r.p) || "")} · ${r.tps.length} vueltas</small></span></span>
              <span class="n big ${r.avg <= 0 ? "u" : ""}">${sgn(r.avg, 2)}</span>
              <span class="n">${r.l5 == null ? `<span class="pr-mut">—</span>` : `${sgn(r.l5, 1)} <i class="${d < -0.3 ? "up" : d > 0.3 ? "dn" : "eq"}">${d < -0.3 ? "▲" : d > 0.3 ? "▼" : "•"}</i>`}</span>
              <span class="n">${r.best == null ? "—" : E.ftp(r.best)}</span><span class="n">${r.sd == null ? "—" : f(r.sd, 1)}</span>
              <span>${bar(r.m.gir, LP.gir.avg)}</span><span>${bar(r.m.fir, LP.fir.avg)}</span><span>${bar(r.m.scr, LP.scr.avg)}</span>
              <span class="n">${r.m.putts == null ? "—" : f(r.m.putts, 1)}</span><span>${spark(r.tps.slice(-12))}</span></a>`; }).join("")}</div>
            <div class="pr-foot">▲ mejor en sus últimas 5 que en su media (solo con 8 vueltas o más) · σ = cuánto varía de una vuelta a otra · la marca en cada barra es la media LPGA</div>`)}

          ${card("s8", `${head("Ritmo del grupo", "cada punto es una vuelta · línea: tendencia (mediana de las 3 semanas anteriores)")}${timeline(rows)}`)}
          ${card("s4", `${head("Últimas vueltas")}<ul class="pr-feed">${feed.map(x => `<li><a href="#/${md}/p/${x.r.p.id}">${avatar(x.r.p, md, "sm")}<span><b>${esc(short(x.r.p.n))}</b><small>${esc(x.event || "Vuelta")} · ${fmtD(x.date)}${x.type && x.type !== "Torneo" ? " · " + esc(x.type) : ""}</small></span><em class="${x.tp < 0 ? "u" : x.tp > 3 ? "o" : ""}">${x.score ?? ""} <small>${E.ftp(x.tp)}</small></em></a></li>`).join("")}</ul>`)}

          ${card("s7", `${head("Cara a cara", A && B && (winsA || winsB) ? `${esc(short(A.p.n))} gana en ${winsA} · ${esc(short(B.p.n))} en ${winsB}` : "")}
            <div class="pr-h2h-sel"><select class="pr-sel" data-h="0" aria-label="Jugadora 1">${rows.map(r => `<option value="${r.p.id}" ${r.p.id === h2h[0] ? "selected" : ""}>${esc(r.p.n)}</option>`).join("")}</select><span class="pr-vs">vs</span><select class="pr-sel" data-h="1" aria-label="Jugadora 2">${rows.map(r => `<option value="${r.p.id}" ${r.p.id === h2h[1] ? "selected" : ""}>${esc(r.p.n)}</option>`).join("")}</select></div>
            ${A && B ? `<div class="pr-h2h-who"><span>${avatar(A.p, md, "md")}<b>${esc(A.p.n)}</b><small>${A.tps.length} vueltas</small></span><span>${avatar(B.p, md, "md")}<b>${esc(B.p.n)}</b><small>${B.tps.length} vueltas</small></span></div><div class="pr-h2h">${h2hRows}</div>` : `<p class="pr-mut">Hacen falta dos jugadoras con datos.</p>`}`)}
          ${card("s5", `${head("Récords del grupo", per === "all" ? "con todas las vueltas" : "en este periodo")}<div class="pr-recs">${rec.map(([t, r, v, s]) => `<a class="pr-rec" href="#/${md}/p/${r.p.id}"><div class="pr-lab">${esc(t)}</div><div class="pr-rec-v">${v}</div><div class="pr-rec-p">${avatar(r.p, md, "xs")}<span>${esc(short(r.p.n))}</span></div><div class="pr-mut sm">${s}</div></a>`).join("")}</div>`)}

          ${card("s5", `${head("Por tipo de hoyo", "media del grupo frente a la LPGA")}<div class="pr-holes">${holeT.map(h => { const d = h.v == null ? null : h.v - h.lp; return `<div class="pr-hole"><div class="pr-hole-t"><b>${h.l}</b><span class="pr-mut">${h.n} jugadoras</span></div><div class="pr-hole-v">${h.v == null ? "—" : f(h.v, 2)}</div><div class="pr-hole-bar"><span class="lp"></span><i style="${d == null ? "width:0" : d <= 0 ? `right:50%;width:${Math.min(50, Math.abs(d) * 125)}%` : `left:50%;width:${Math.min(50, d * 125)}%`}" class="${d != null && d <= 0 ? "g" : "b"}"></i></div><div class="pr-mut sm">${d == null ? "" : `${fs(d, 2)} golpes por hoyo frente a la LPGA (${f(h.lp, 2)})`}</div></div>`; }).join("")}</div>`)}
          ${card("s7", `${head("Mapa de fortalezas", "más intenso = mejor dentro del grupo")}<div class="pr-heat-w"><table class="pr-heat"><thead><tr><th></th>${heatK.map(([, l]) => `<th>${esc(l)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr><th><a href="#/${md}/p/${r.p.id}">${esc(short(r.p.n))}</a></th>${heatK.map(([k, , low]) => heatCell(k, low, r.m[k])).join("")}</tr>`).join("")}</tbody></table></div>`)}
        </div>`}
        <div class="pr-foot c">Todos los datos salen de los Excel subidos de cada jugadora. Lo que un Excel no trae aparece como «—».</div>
      </div>`;
      $app.innerHTML = shell("dash2", inner);
      bindShell();
      const again = () => render($app, shell, bindShell);
      $app.querySelectorAll("[data-pb]").forEach(b => b.addEventListener("click", () => { P.basis = b.dataset.pb; again(); }));
      $app.querySelectorAll("[data-pp]").forEach(b => b.addEventListener("click", () => { P.per = b.dataset.pp; again(); }));
      $app.querySelectorAll("[data-h]").forEach(s => s.addEventListener("change", () => { const h = P.h2h.slice(); h[+s.dataset.h] = s.value; P.h2h = h; again(); }));
    };
  };
})(window);
