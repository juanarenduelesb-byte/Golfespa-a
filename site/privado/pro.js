/* Dashboard «Pro» (propuesta de diseño). Solo datos reales de los Excel subidos.
   window.DashPro(ctx) → render(). ctx lo pasa app.js con sus utilidades. */
(function (G) {
  "use strict";
  G.DashPro = function (ctx) {
    const { E, st, players, playerStats, avatar, esc, f, fs, MODES, groupOf } = ctx;
    const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((t, v) => t + (v - m) ** 2, 0) / (a.length - 1)); };
    const sgn = (v, d = 1) => (v == null ? "—" : fs(v, d));
    const pc = (v, d = 1) => (v == null ? "—" : f(v, d) + "%");
    const first = n => String(n).split(" ")[0];
    const fmtD = iso => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return `${+d} ${["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][+m - 1]}`; };

    /* ---------- piezas SVG ---------- */
    function ring(val, ref, label, sub) {
      const R = 38, C = 2 * Math.PI * R, v = val == null ? 0 : Math.max(0, Math.min(100, val));
      const refA = ref == null ? null : (ref / 100) * 360 - 90;
      const rx = refA == null ? 0 : 48 + 46 * Math.cos((refA * Math.PI) / 180), ry = refA == null ? 0 : 48 + 46 * Math.sin((refA * Math.PI) / 180);
      const rx2 = refA == null ? 0 : 48 + 30 * Math.cos((refA * Math.PI) / 180), ry2 = refA == null ? 0 : 48 + 30 * Math.sin((refA * Math.PI) / 180);
      const up = val != null && ref != null && val >= ref;
      return `<div class="pro-ring">
        <svg viewBox="0 0 96 96" role="img" aria-label="${esc(label)} ${val == null ? "sin datos" : f(val, 1) + "%"}">
          <circle cx="48" cy="48" r="${R}" class="trk"/>
          <circle cx="48" cy="48" r="${R}" class="val" style="--c:${C};--o:${C * (1 - v / 100)}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - v / 100)}" transform="rotate(-90 48 48)"/>
          ${refA != null ? `<line x1="${rx2}" y1="${ry2}" x2="${rx}" y2="${ry}" class="ref"/>` : ""}
          <text x="48" y="47" class="big">${val == null ? "—" : f(val, 0)}<tspan class="u">%</tspan></text>
          <text x="48" y="62" class="lab">${esc(label)}</text>
        </svg>
        <div class="pro-ring-s"><span class="${up ? "up" : "dn"}">${val == null || ref == null ? "" : (up ? "▲ " : "▼ ") + f(Math.abs(val - ref), 1)}</span> ${esc(sub)}</div>
      </div>`;
    }
    function spark(vals, w = 120, h = 34) {
      const v = vals.filter(x => x != null);
      if (v.length < 2) return `<svg class="pro-spark" viewBox="0 0 ${w} ${h}"></svg>`;
      const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
      /* más bajo = mejor: arriba */
      const pts = v.map((y, i) => [2 + (i * (w - 4)) / (v.length - 1), 3 + ((y - lo) / span) * (h - 6)]);
      const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
      const last = pts[pts.length - 1];
      return `<svg class="pro-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><defs><linearGradient id="sg${w}${h}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--pa)" stop-opacity=".35"/><stop offset="1" stop-color="var(--pa)" stop-opacity="0"/></linearGradient></defs>
        <path d="${d} L${last[0].toFixed(1)} ${h} L2 ${h} Z" fill="url(#sg${w}${h})"/><path d="${d}" class="ln"/><circle cx="${last[0]}" cy="${last[1]}" r="2.6" class="dot"/></svg>`;
    }
    function bar(val, ref, max = 100) {
      if (val == null) return `<span class="pro-bar none">—</span>`;
      return `<span class="pro-bar" title="LPGA ${ref == null ? "—" : f(ref, 1)}"><i style="width:${Math.max(2, Math.min(100, (val / max) * 100))}%" class="${ref != null && val >= ref ? "ok" : ""}"></i>${ref != null ? `<b style="left:${(ref / max) * 100}%"></b>` : ""}<em>${f(val, 0)}%</em></span>`;
    }
    /* todas las vueltas del grupo en el tiempo + media móvil del grupo */
    function timeline(rows) {
      const pts = rows.flatMap(r => r.L.filter(x => x.tp != null && x.date).map(x => ({ d: x.date, tp: x.tp, n: r.p.n, ev: x.event || "" })));
      if (pts.length < 3) return `<p class="pro-muted">Hace falta más de una jugadora con vueltas para ver el ritmo del grupo.</p>`;
      pts.sort((a, b) => a.d.localeCompare(b.d));
      const t = d => new Date(d + "T12:00:00Z").getTime();
      const t0 = t(pts[0].d), t1 = t(pts[pts.length - 1].d) || t0 + 1, W = 1200, H = 260, L = 44, Rr = 14, T = 14, B = 28;
      /* la escala no la estira una vuelta excepcional: esas se dibujan en el borde con un aro */
      const sv = pts.map(p => p.tp).sort((a, b) => a - b), q = x => sv[Math.min(sv.length - 1, Math.max(0, Math.round(x * (sv.length - 1))))];
      const lo = Math.min(-4, Math.floor(q(0.02))), hi = Math.max(6, Math.ceil(q(0.98)));
      const clip = v => Math.max(lo, Math.min(hi, v)), step = hi - lo > 16 ? 4 : 2;
      const X = d => L + ((t(d) - t0) / Math.max(1, t1 - t0)) * (W - L - Rr), Y = v => T + ((clip(v) - lo) / (hi - lo)) * (H - T - B);
      /* tendencia: mediana de las vueltas del grupo de las 3 semanas anteriores a cada fecha (no la mueve una vuelta suelta) */
      const med = a => { const s2 = a.slice().sort((x, y) => x - y), k = s2.length >> 1; return s2.length % 2 ? s2[k] : (s2[k - 1] + s2[k]) / 2; };
      const days = [...new Set(pts.map(p => p.d))];
      const roll = days.map(d => { const w = pts.filter(p => p.d <= d && t(d) - t(p.d) <= 21 * 864e5).map(p => p.tp); return [X(d), Y(med(w))]; });
      const path = roll.map((p, i) => { if (!i) return `M${p[0].toFixed(1)} ${p[1].toFixed(1)}`; const q0 = roll[i - 1], cx = (q0[0] + p[0]) / 2; return `C${cx.toFixed(1)} ${q0[1].toFixed(1)} ${cx.toFixed(1)} ${p[1].toFixed(1)} ${p[0].toFixed(1)} ${p[1].toFixed(1)}`; }).join(" ");
      const ticks = []; for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
      const months = []; { const a = new Date(t0), b = new Date(t1); for (let y = a.getUTCFullYear(), m = a.getUTCMonth(); y < b.getUTCFullYear() || (y === b.getUTCFullYear() && m <= b.getUTCMonth()); m++) { if (m > 11) { m = 0; y++; } months.push(`${y}-${String(m + 1).padStart(2, "0")}-01`); } }
      return `<svg class="pro-tl" viewBox="0 0 ${W} ${H}" role="img" aria-label="Todas las vueltas del grupo en el tiempo">
        ${ticks.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}" class="${v === 0 ? "zero" : "g"}"/><text x="${L - 8}" y="${Y(v) + 4}" class="ax" text-anchor="end">${v === 0 ? "par" : (v > 0 ? "+" : "") + v}</text>`).join("")}
        ${months.filter(m => t(m) >= t0 - 864e5 * 20 && t(m) <= t1).map(m => `<text x="${Math.max(L, X(m))}" y="${H - 6}" class="ax">${fmtD(m).split(" ")[1]}</text>`).join("")}
        ${pts.map(p => `<circle cx="${X(p.d).toFixed(1)}" cy="${Y(p.tp).toFixed(1)}" r="${p.tp !== clip(p.tp) ? 4.5 : 3.4}" class="pt ${p.tp < 0 ? "u" : p.tp > 3 ? "o" : ""} ${p.tp !== clip(p.tp) ? "x" : ""}"><title>${esc(p.n)} · ${fmtD(p.d)} · ${esc(p.ev)} · ${E.ftp(p.tp)}</title></circle>`).join("")}
        <path d="${path}" class="avg"/>
      </svg>`;
    }

    return function render($app, shell, bindShell) {
      const md = st.mode;
      st.pro = st.pro || { basis: "todas" };
      const basis = st.pro.basis;
      const rows = players(md).map(p => playerStats(md, p, basis, "all")).filter(r => r.m).map(r => {
        const L = (r.m.list || []).filter(x => x.tp != null).slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
        const tps = L.map(x => x.tp), last5 = tps.slice(-5);
        return { ...r, L, tps, avg: mean(tps), sd: sd(tps), best: tps.length ? Math.min(...tps) : null, l5: tps.length >= 8 ? mean(last5) : null };
      }).sort((a, b) => a.avg - b.avg);
      const noData = players(md).length - rows.length;
      const all = rows.flatMap(r => r.tps);
      const gAvg = mean(all), wAvg = k => mean(rows.map(r => r.m[k]).filter(v => v != null));
      const lastRound = rows.flatMap(r => r.L).map(x => x.date).filter(Boolean).sort().pop();
      const LP = E.LPGA;

      /* titulares calculados (solo con suficientes vueltas) */
      const ok = rows.filter(r => r.tps.length >= 8);
      const pick = (arr, key, low) => arr.filter(r => key(r) != null).sort((a, b) => (low ? key(a) - key(b) : key(b) - key(a)))[0];
      const ins = [];
      const form = pick(ok, r => (r.l5 == null ? null : r.avg - r.l5), false);
      if (form && form.avg - form.l5 > 0.3) ins.push(["En forma", form, `${sgn(form.l5)} en sus últimas 5`, `${f(form.avg - form.l5, 1)} golpes mejor que su media`]);
      const reg = pick(ok, r => r.sd, true); if (reg) ins.push(["La más regular", reg, `σ ${f(reg.sd, 1)}`, "varía menos de una vuelta a otra"]);
      const gir = pick(rows, r => r.m.gir, false); if (gir) ins.push(["Mejor a green", gir, pc(gir.m.gir), `LPGA ${f(LP.gir.avg, 1)}%`]);
      const scr = pick(rows, r => r.m.scr, false); if (scr) ins.push(["Mejor recuperando", scr, pc(scr.m.scr), "scrambling"]);
      const put = pick(rows, r => r.m.putts, true); if (put) ins.push(["Mejor con el putt", put, f(put.m.putts, 1), "putts por vuelta"]);

      const heatK = [["tp", "Media", true], ["birdiePct", "Birdies", false], ["gir", "Greenes", false], ["fir", "Calles", false], ["scr", "Scrambling", false], ["putts", "Putts", true], ["par3", "Par 3", true], ["par4", "Par 4", true], ["par5", "Par 5", true]];
      const heatCell = (k, low, v) => {
        const vals = rows.map(r => r.m[k]).filter(x => x != null);
        if (v == null) return `<td class="na">—</td>`;
        const better = vals.filter(x => (low ? x > v : x < v)).length, p = vals.length > 1 ? better / (vals.length - 1) : 0.5;
        const txt = k === "tp" ? sgn(v, 2) : ["gir", "fir", "scr", "birdiePct"].includes(k) ? f(v, 0) + "%" : f(v, k === "putts" ? 1 : 2);
        return `<td style="--p:${p.toFixed(2)}" title="${esc(E.METRICS[k] ? E.METRICS[k].l : k)}: mejor que ${Math.round(p * 100)}% del grupo">${txt}</td>`;
      };

      const inner = `
      <div class="pro" data-theme-pro>
        <div class="pro-top">
          <div><div class="pro-eyebrow">Propuesta de diseño · ${esc(MODES[md].t)}</div><h2 class="pro-h">Pulso del equipo</h2>
            <div class="pro-muted">${rows.length} jugadoras con Excel · ${all.length} vueltas${lastRound ? ` · última ${fmtD(lastRound)}` : ""}${noData ? ` · ${noData} sin Excel todavía` : ""}</div></div>
          <div class="pro-actions">
            <div class="pro-seg" role="group" aria-label="Vueltas"><button data-pb="todas" aria-pressed="${basis === "todas"}">Todas</button><button data-pb="torneo" aria-pressed="${basis === "torneo"}">Torneo</button></div>
            <a class="pro-link" href="#/${md}/dash">Dashboard actual →</a>
          </div>
        </div>
        ${!rows.length ? `<div class="pro-card"><p class="pro-muted">Todavía no hay Excel subidos en ${esc(MODES[md].t)}.</p></div>` : `
        <section class="pro-hero pro-card">
          <div class="pro-hero-main">
            <div class="pro-label">Media del grupo sobre el par</div>
            <div class="pro-mega ${gAvg <= 0 ? "u" : ""}">${sgn(gAvg, 2)}</div>
            <div class="pro-muted">${f(mean(rows.map(r => r.m.score).filter(v => v != null)), 1)} golpes de media · cada jugadora cuenta igual: ${sgn(mean(rows.map(r => r.avg)), 2)}</div>
          </div>
          <div class="pro-rings">
            ${ring(wAvg("gir"), LP.gir.avg, "Greenes", "vs LPGA")}
            ${ring(wAvg("fir"), LP.fir.avg, "Calles", "vs LPGA")}
            ${ring(wAvg("scr"), LP.scr ? LP.scr.avg : null, "Scrambling", LP.scr ? "vs LPGA" : "media")}
            <div class="pro-stat"><div class="pro-label">Putts / vuelta</div><div class="pro-num">${f(wAvg("putts"), 1)}</div><div class="pro-muted">${LP.putts ? `LPGA ${f(LP.putts.avg, 1)}` : ""}</div></div>
          </div>
        </section>

        ${ins.length ? `<section class="pro-ins">${ins.map(([t, r, v, s], i) => `<a class="pro-card pro-in" style="--i:${i}" href="#/${md}/p/${r.p.id}">
          <div class="pro-label">${esc(t)}</div>
          <div class="pro-in-p">${avatar(r.p, md, "sm")}<b>${esc(r.p.n)}</b></div>
          <div class="pro-num sm">${esc(v)}</div><div class="pro-muted">${esc(s)}</div></a>`).join("")}</section>` : ""}

        <section class="pro-card">
          <div class="pro-sec"><h3>Clasificación</h3><span class="pro-muted">media sobre el par · pulsa para ver su dashboard</span></div>
          <div class="pro-lb">
            <div class="pro-lr hd"><span>#</span><span>Jugadora</span><span class="n">Media</span><span class="n">Últ. 5</span><span class="n">Mejor</span><span>Greenes</span><span>Calles</span><span>Scrambling</span><span class="n">Putts</span><span>Últimas 12</span></div>
            ${rows.map((r, i) => { const d = r.l5 == null ? null : r.l5 - r.avg; return `<a class="pro-lr" style="--i:${i}" href="#/${md}/p/${r.p.id}">
              <span class="rk">${i + 1}</span>
              <span class="pl">${avatar(r.p, md, "sm")}<span><b>${esc(r.p.n)}</b><small>${esc(groupOf(md, r.p) || "")} · ${r.tps.length} v.</small></span></span>
              <span class="n big ${r.avg <= 0 ? "u" : ""}">${sgn(r.avg, 2)}</span>
              <span class="n">${r.l5 == null ? `<span class="pro-muted">—</span>` : `${sgn(r.l5, 1)} <i class="${d < -0.3 ? "up" : d > 0.3 ? "dn" : "eq"}">${d < -0.3 ? "▲" : d > 0.3 ? "▼" : "•"}</i>`}</span>
              <span class="n">${r.best == null ? "—" : E.ftp(r.best)}</span>
              <span>${bar(r.m.gir, LP.gir.avg)}</span><span>${bar(r.m.fir, LP.fir.avg)}</span><span>${bar(r.m.scr, LP.scr ? LP.scr.avg : null)}</span>
              <span class="n">${r.m.putts == null ? "—" : f(r.m.putts, 1)}</span>
              <span>${spark(r.tps.slice(-12))}</span></a>`; }).join("")}
          </div>
          <div class="pro-foot">▲ mejor en sus últimas 5 que en su media · la marca blanca en cada barra es la media LPGA · solo jugadoras con 8 vueltas o más tienen «últimas 5»</div>
        </section>

        <section class="pro-card">
            <div class="pro-sec"><h3>Ritmo del grupo</h3><span class="pro-muted">cada punto es una vuelta (verde bajo par, rojo +4 o peor) · línea: tendencia del grupo (mediana de las 3 semanas anteriores)</span></div>
            ${timeline(rows)}
        </section>
        <section>
          <div class="pro-card">
            <div class="pro-sec"><h3>Mapa de fortalezas</h3><span class="pro-muted">más intenso = mejor dentro del grupo</span></div>
            <div class="pro-heat-w"><table class="pro-heat"><thead><tr><th></th>${heatK.map(([, l]) => `<th>${esc(l)}</th>`).join("")}</tr></thead><tbody>
              ${rows.map(r => `<tr><th>${esc(first(r.p.n))} ${esc(r.p.n.split(" ").slice(1, 2).join(""))[0] || ""}.</th>${heatK.map(([k, , low]) => heatCell(k, low, r.m[k])).join("")}</tr>`).join("")}
            </tbody></table></div>
          </div>
        </section>`}
      </div>`;
      $app.innerHTML = shell("dash2", inner);
      bindShell();
      $app.querySelectorAll("[data-pb]").forEach(b => b.addEventListener("click", () => { st.pro.basis = b.dataset.pb; render($app, shell, bindShell); }));
    };
  };
})(window);
