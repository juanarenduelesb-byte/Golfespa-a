/* Área privada · Rivales: análisis de España frente a otros países en los Europeos por equipos.
   Datos reales: WAGR (ranking, puntos, torneos con puesto y puntos de cada uno) y archivo de la EGA (cruces de España).
   Lo genera pipeline/rivales.py y se sirve con sesión (/api/rivales). Nada se inventa: lo que no se sabe se dice. */
(function (G) {
  "use strict";
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const YEAR = 2027, SUBBY = YEAR - 18; /* sub-18: nacidas en 2009 o después (confirmar con el reglamento de la EGA) */
  const MODELS = [["ranking", "Ranking"], ["mezcla_25", "Ranking y forma"], ["mezcla_50", "Más peso a la forma"]];
  const TABS = [["cruce", "Cruce"], ["equipo", "Mejor equipo"], ["comparar", "Comparar jugadoras"], ["paises", "Países"], ["precedentes", "Precedentes"], ["metodo", "Método"]];

  G.RivalesPage = function ({ api, esc, toast }) {
    const E = esc;
    const st = { D: null, tab: "cruce", comp: "abs", riv: "Switzerland", model: "ranking", mode: "best", hand: new Set(), offOp: new Set(), offEs: new Set(),
      q: "", cmpA: null, cmpB: null, cmpC: "Switzerland", sortP: "p" };
    try { const s = JSON.parse(localStorage.getItem("esp-rivales") || "{}"); ["tab", "comp", "riv", "model", "mode", "cmpC"].forEach(k => { if (s[k]) st[k] = s[k]; }); if (s.hand) st.hand = new Set(s.hand); } catch (e) {}
    const save = () => { try { localStorage.setItem("esp-rivales", JSON.stringify({ tab: st.tab, comp: st.comp, riv: st.riv, model: st.model, mode: st.mode, cmpC: st.cmpC, hand: [...st.hand] })); } catch (e) {} };

    /* ---------- utilidades ---------- */
    const fmt = (x, d = 1) => x == null || isNaN(x) ? "—" : Number(x).toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });
    const pct = x => Math.round(x * 100) + " %";
    const fd = s => { const d = new Date(s + "T12:00:00"); return `${d.getDate()} ${MES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; };
    const posN = p => { const m = String(p || "").match(/^T?(\d+)$/); return m ? +m[1] : null; };
    const nm = p => (p.web && p.web.n) || p.n;
    const short = p => { const w = nm(p).split(" "); return w.length > 2 ? w[0] + " " + w[1] : nm(p); };
    const cES = c => { const x = st.D.countries.find(x => x.c === c); return x ? x.es : c; };
    const M = () => st.D.model;
    const wForm = () => (M().models[st.model] || M().models.ranking).peso_forma;
    const scale = () => { const m = M().models[st.model] || M().models.ranking; return st.model === "ranking" ? m.escala : m.escala_cf; };
    /* forma: puntos por torneo de los últimos 6 meses frente a su propia media de 2 años (1 = lo habitual) */
    const formEq = p => p.f == null ? null : p.pts * p.f;
    const rating = p => p.f == null ? p.pts : p.pts * (1 + wForm() * (p.f - 1));
    const P = (a, b) => 1 / (1 + Math.pow(10, -(a - b) / scale()));
    const trend = p => p.r13 ? p.r13 - p.rk : null;                              /* puestos ganados en 3 meses */
    const yAgo = () => { const d = new Date(st.D.upd + "T12:00:00"); d.setFullYear(d.getFullYear() - 1); return d.toISOString().slice(0, 10); };
    const avgPow = p => { const v = p.ev.filter(e => st.D.ev[e[0]][1] >= yAgo()).map(e => st.D.ev[e[0]][5]).filter(x => x > 0); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
    const isSubLikely = p => p.web ? (p.web.mode === "nac" && p.web.by ? p.web.by >= SUBBY : p.web.mode === "ncaa" ? false : (p.jr > 0 && !p.col)) : (p.jr > 0 && !p.col);
    const subWhy = p => p.web && p.web.by ? `nacida en ${p.web.by}` : p.web && p.web.mode === "ncaa" ? "universitaria" : p.jr > 0 && !p.col ? `${p.jr} torneos junior en el último año` : p.col ? "juega torneos universitarios" : "sin torneos junior en el último año";

    /* ---------- equipos ---------- */
    const all = () => st.D.players;
    function pool(c) {
      return all().filter(p => p.c === c && (st.comp === "abs" || isSubLikely(p)));
    }
    function rivTeam(c) { return pool(c).filter(p => !st.offOp.has(p.id)).sort((a, b) => rating(b) - rating(a)).slice(0, 6); }
    function esPool() { return all().filter(p => p.c === "Spain" && !st.offEs.has(p.id) && (st.comp === "abs" || isSubLikely(p) || st.hand.has(p.id))); }
    function ourTeam() {
      if (st.mode === "hand") { const t = all().filter(p => st.hand.has(p.id)).sort((a, b) => rating(b) - rating(a)).slice(0, 6); if (t.length) return t; }
      return esPool().sort((a, b) => rating(b) - rating(a)).slice(0, 6);
    }
    /* Cruce del Europeo: 2 foursomes y 5 individuales. Ellas alinean por nivel; España, la mejor respuesta. */
    function match(us, them) {
      const out = { four: [], singles: [], exp: 0, n: 0, win: 0, tie: 0 };
      if (us.length < 2 || them.length < 2) return out;
      const R = new Map(us.concat(them).map(p => [p.id, rating(p)]));
      const ts = them.slice(0, 5), tf = [[them[0], them[1]], [them[2], them[3]]].filter(x => x[0] && x[1]);
      let bs = null;
      const k = Math.min(5, us.length, ts.length);
      const perm = (left, pre) => {
        if (pre.length === k) { let e = 0; pre.forEach((p, i) => { e += P(R.get(p.id), R.get(ts[i].id)); }); if (!bs || e > bs.e) bs = { e, l: pre.slice() }; return; }
        left.forEach((p, i) => perm(left.filter((_, j) => j !== i), pre.concat(p)));
      };
      perm(us, []);
      const pv = x => (R.get(x[0].id) + R.get(x[1].id)) / 2, pairs = [];
      for (let i = 0; i < us.length; i++) for (let j = i + 1; j < us.length; j++) pairs.push([us[i], us[j]]);
      let bf = null;
      pairs.forEach(a => pairs.forEach(b => {
        if (tf.length > 1 && a.some(x => b.includes(x))) return;
        const e = P(pv(a), pv(tf[0])) + (tf[1] ? P(pv(b), pv(tf[1])) : 0);
        if (!bf || e > bf.e) bf = { e, l: [a, b] };
      }));
      if (bf && tf.length) out.four = tf.map((t, i) => ({ a: bf.l[i], b: t, p: P(pv(bf.l[i]), pv(t)) }));
      if (bs) out.singles = bs.l.map((a, i) => ({ a: [a], b: [ts[i]], p: P(R.get(a.id), R.get(ts[i].id)) }));
      const ms = out.four.concat(out.singles), h = M().halves;
      out.n = ms.length; out.exp = ms.reduce((s, m) => s + m.p, 0);
      let dist = [1];
      ms.forEach(m => { const hv = Math.min(h, 2 * Math.min(m.p, 1 - m.p)), w = Math.max(0, m.p - hv / 2), l = Math.max(0, 1 - w - hv), nd = Array(dist.length + 2).fill(0); dist.forEach((v, i) => { nd[i + 2] += v * w; nd[i + 1] += v * hv; nd[i] += v * l; }); dist = nd; });
      dist.forEach((v, i) => { if (i > out.n) out.win += v; else if (i === out.n) out.tie += v; });
      return out;
    }

    /* ---------- piezas de interfaz ---------- */
    const chipWeb = p => p.web ? `<span class="chip ${p.web.mode === "ncaa" ? "acc" : "good"}">${p.web.mode === "ncaa" ? "NCAA" : "Nacional"}${p.web.g ? " · " + E(p.web.g) : ""}</span>` : "";
    const trendTxt = p => { const t = trend(p); return t == null ? "—" : t > 0 ? `<span class="rv-up">▲ ${t}</span>` : t < 0 ? `<span class="rv-dn">▼ ${-t}</span>` : "="; };
    const formPct = p => p.f == null ? null : Math.round((p.f - 1) * 100);
    const formTxt = p => { const d = formPct(p); if (d == null) return `<span class="muted">pocos torneos</span>`; return `<span class="${d >= 10 ? "rv-up" : d <= -10 ? "rv-dn" : "muted"}">${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d)} %</span>`; };
    function kpi(label, value, sub, cls = "") { return `<div class="kpi rv-kpi ${cls}"><div class="rv-kl">${label}</div><div class="rv-kv">${value}</div>${sub ? `<div class="rv-ks muted">${sub}</div>` : ""}</div>`; }
    function playerRow(p, extra = "", compact = false) {
      return `<tr${st.offOp.has(p.id) || st.offEs.has(p.id) ? ' class="rv-off"' : ""}><td><b>${E(nm(p))}</b> ${chipWeb(p)}</td><td class="n">#${p.rk}</td>${compact ? "" : `<td class="n">${fmt(p.pts, 0)}</td>`}<td class="n">${formTxt(p)}</td><td class="n">${trendTxt(p)}</td>${compact ? "" : `<td class="n">${p.s12}</td>`}<td class="n">${p.t10}</td><td class="n">${p.w12}</td>${st.model === "ranking" ? "" : `<td class="n"><b>${fmt(rating(p), 0)}</b></td>`}${extra}</tr>`;
    }
    const playerHead = (extra = "", compact = false) => `<thead><tr><th>Jugadora</th><th class="n">WAGR</th>${compact ? "" : `<th class="n">Puntos</th>`}<th class="n" title="Puntos por torneo en los últimos 6 meses frente a su media de 2 años">Forma</th><th class="n" title="Puestos ganados o perdidos en el ranking en 3 meses">3 meses</th>${compact ? "" : `<th class="n">Torneos 12 m</th>`}<th class="n">Top 10 · 12 m</th><th class="n">Victorias · 12 m</th>${st.model === "ranking" ? "" : `<th class="n">Nivel</th>`}${extra}</tr></thead>`;

    function board(us, them, r, c) {
      const row = (m, kind, i) => { const v = Math.round(m.p * 100); return `<div class="rv-m">
        <div class="rv-who">${m.a.map(p => E(short(p))).join(" · ")}<small>${m.a.map(p => "#" + p.rk).join(" · ")}</small></div>
        <div class="rv-pc es">${v} %</div>
        <div class="rv-meter" role="img" aria-label="${kind} ${i + 1}: España ${v} %"><i style="width:${v}%"></i></div>
        <div class="rv-pc op">${100 - v} %</div>
        <div class="rv-who r">${m.b.map(p => E(short(p))).join(" · ")}<small>${m.b.map(p => "#" + p.rk).join(" · ")}</small></div></div>`; };
      return `<div class="rv-board">
        <div class="rv-bh"><div class="rv-team">España</div><div class="rv-score"><span class="es">${fmt(r.exp)}</span><span class="d">–</span><span>${fmt(r.n - r.exp)}</span></div><div class="rv-team r">${E(c.es)}</div></div>
        ${r.four.length ? `<div class="rv-kind">Foursomes</div>` + r.four.map((m, i) => row(m, "Foursome", i)).join("") : ""}
        ${r.singles.length ? `<div class="rv-kind">Individuales</div>` + r.singles.map((m, i) => row(m, "Individual", i)).join("") : ""}
      </div>`;
    }

    /* ---------- pestañas ---------- */
    function vCruce() {
      const c = st.D.countries.find(x => x.c === st.riv) || st.D.countries[0];
      const us = ourTeam(), them = rivTeam(c.c), r = match(us, them);
      const avg = l => l.length ? l.reduce((s, p) => s + rating(p), 0) / l.length : null;
      const subWarn = st.comp === "sub" ? `<div class="warnbox">El WAGR no publica la edad. En el sub-18, las rivales salen por un indicio real: haber jugado torneos junior en el último año y ninguno universitario. Revisa la lista y quita a las que no puedan jugar. Las españolas salen de las fechas de nacimiento de nuestra web (nacidas en ${SUBBY} o después).</div>` : "";
      if (!them.length) return `<section class="card glass">${subWarn}<p class="muted">No hay jugadoras de ${E(c.es)} que encajen en esta competición.</p></section>`;
      /* impacto de cada candidata: puntos esperados si entra por la más floja del equipo */
      const base = r.exp;
      const plays = new Set([].concat(...r.four.map(m => m.a), ...r.singles.map(m => m.a)).map(p => p.id));
      const starters = us.filter(p => plays.has(p.id)), reserve = us.filter(p => !plays.has(p.id));
      /* cada suplente, por la titular con la que menos se pierde (la reserva no cuenta: no juega) */
      const cands = esPool().filter(p => !us.includes(p)).sort((a, b) => rating(b) - rating(a)).slice(0, 6)
        .map(p => { let bestSw = null; starters.forEach(x => { const d = match(us.filter(y => y !== x).concat(p), them).exp - base; if (!bestSw || d > bestSw.d) bestSw = { d, x }; }); return bestSw ? { p, d: bestSw.d, x: bestSw.x } : null; }).filter(Boolean);
      const out = us.map(p => { const t = us.filter(x => x !== p).concat(esPool().filter(x => !us.includes(x)).sort((a, b) => rating(b) - rating(a))[0] || []); return { p, d: base - match(t.filter(Boolean), them).exp }; });
      return `${subWarn}
      <div class="kpis rv-kpis">
        ${kpi("Probabilidad de ganar el cruce", pct(r.win), r.tie > 0.02 ? `empate ${pct(r.tie)}` : "", r.win >= 0.5 ? "good" : "bad")}
        ${kpi("Puntos esperados", `${fmt(r.exp)} – ${fmt(r.n - r.exp)}`, `de ${r.n} en juego`)}
        ${kpi("Nivel medio", `${fmt(avg(us), 0)} · ${fmt(avg(them), 0)}`, `España · ${E(c.es)}`)}
        ${kpi("Precedentes", (() => { const g = st.D.games.filter(g => g.c === c.c); const wo = g.filter(x => x.y === 1).length, lo = g.filter(x => x.y === 0).length; return g.length ? `${wo}-${lo}` : "—"; })(), "partidos ganados y perdidos ante ellas en Europeos")}
      </div>
      <section class="card glass">${board(us, them, r, c)}
        <p class="note muted">Ellas alinean por nivel (1 y 2, 3 y 4 en foursomes). España, la combinación que más puntos esperados da contra esa alineación. Cada barra es la probabilidad de que gane España ese partido.</p></section>
      <div class="grid2 rv-g2">
        <section class="card glass"><h3>España ${st.mode === "hand" ? "· elegida a mano" : "· mejor equipo"}</h3>
          <div class="tw"><table class="rv-t">${playerHead("", true)}<tbody>${us.map(p => playerRow(p, "", true)).join("")}</tbody></table></div>
          <h4 class="rv-h4">Quién aporta más</h4>
          <div class="rv-bars">${out.filter(o => plays.has(o.p.id)).sort((a, b) => b.d - a.d).map(o => `<div class="rv-bar"><span>${E(short(o.p))}</span><i style="width:${Math.min(100, Math.max(2, o.d * 160))}%"></i><b>+${fmt(o.d, 2)}</b></div>`).join("")}</div>
          <p class="note muted">Puntos esperados que se pierden si sale y entra la siguiente de la lista.${reserve.length ? ` Reserva en este cruce: <b>${reserve.map(p => E(short(p))).join(", ")}</b> (no entra en la mejor alineación).` : ""}</p>
          ${cands.length ? (() => { const sixth = us.slice().sort((x, y) => rating(x) - rating(y))[0]; return `<h4 class="rv-h4">Suplentes más cerca del equipo</h4><div class="rv-bars">${cands.map(o => { const g = rating(o.p) - rating(sixth); return `<div class="rv-bar alt"><span>${E(short(o.p))} <small class="muted">#${o.p.rk} · forma ${formPct(o.p) == null ? "—" : (formPct(o.p) > 0 ? "+" : "") + formPct(o.p) + " %"}</small></span><i style="width:${Math.min(100, Math.max(2, Math.abs(g) / 4))}%"></i><b class="${g < 0 ? "rv-dn" : "rv-up"}">${g >= 0 ? "+" : "−"}${fmt(Math.abs(g), 0)}</b></div>`; }).join("")}</div>
          <p class="note muted">Diferencia de nivel con la sexta del equipo (${E(short(sixth))}). Si una suplente la supera o está muy cerca, compárala en «Comparar jugadoras».</p>`; })() : ""}
        </section>
        <section class="card glass"><h3>${E(c.es)} · sus mejores</h3>
          <div class="tw"><table class="rv-t">${playerHead(`<th></th>`, true)}<tbody>${pool(c.c).sort((a, b) => rating(b) - rating(a)).slice(0, 10).map(p => playerRow(p, `<td><button class="linkb" data-off="${p.id}">${st.offOp.has(p.id) ? "Volver" : "Quitar"}</button></td>`, true)).join("")}</tbody></table></div>
          <p class="note muted">Quita a quien no vaya a jugar: el cruce se recalcula. ${st.comp === "sub" ? "En sub-18: " + pool(c.c).length + " con indicio de categoría." : ""}</p>
        </section>
      </div>
      ${st.mode === "hand" ? handBox() : ""}`;
    }
    function handBox() {
      const q = st.q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      const list = all().filter(p => p.c === "Spain").filter(p => !q || nm(p).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)).sort((a, b) => rating(b) - rating(a));
      return `<section class="card glass"><h3>Elige el equipo de España</h3><p class="muted">Marca seis. ${st.hand.size} marcadas${st.hand.size > 6 ? " (cuentan las seis de más nivel)" : ""}.</p>
        <input class="inp" type="search" id="rvQ" placeholder="Buscar jugadora" value="${E(st.q)}" style="width:100%;margin:6px 0 10px">
        <div class="rv-pool">${list.map(p => `<label><input type="checkbox" data-pick="${p.id}" ${st.hand.has(p.id) ? "checked" : ""}><span class="rv-pn">${E(nm(p))} ${chipWeb(p)}${st.comp === "sub" && !isSubLikely(p) ? ` <span class="chip warn">${E(subWhy(p))}</span>` : ""}</span><span class="muted">#${p.rk} · nivel ${fmt(rating(p), 0)}</span></label>`).join("")}</div></section>`;
    }

    function vEquipo() {
      /* mejor equipo para el campeonato: el grupo de 6 que más puntos espera contra los 8 mejores países europeos */
      const rivals = st.D.countries.filter(c => c.eu && c.c !== "Spain").map(c => ({ c, t: rivTeam(c.c) })).filter(x => x.t.length >= 4)
        .sort((a, b) => b.t.reduce((s, p) => s + rating(p), 0) / b.t.length - a.t.reduce((s, p) => s + rating(p), 0) / a.t.length).slice(0, 8);
      const cand = esPool().sort((a, b) => rating(b) - rating(a)).slice(0, 10);
      const combos = []; const rec = (i, pre) => { if (pre.length === 6) { combos.push(pre.slice()); return; } if (i >= cand.length || cand.length - i < 6 - pre.length) return; rec(i + 1, pre.concat(cand[i])); rec(i + 1, pre); };
      rec(0, []);
      const scored = combos.map(t => { const rs = rivals.map(x => match(t, x.t)); return { t, avg: rs.reduce((s, r) => s + r.exp, 0) / rs.length, win: rs.reduce((s, r) => s + r.win, 0) / rs.length, rs }; }).sort((a, b) => b.avg - a.avg);
      const best = scored[0], top6 = cand.slice(0, 6);
      if (!best) return `<section class="card glass"><p class="muted">No hay suficientes jugadoras para formar equipo.</p></section>`;
      const sameAsRank = best.t.every(p => top6.includes(p));
      return `<section class="card glass"><h3>Equipo recomendado · ${st.comp === "abs" ? "Europeo Absoluto" : "Europeo Sub-18"} ${YEAR}</h3>
        <p class="muted">De las 10 españolas de más nivel, el grupo de seis que más puntos espera, de media, contra los 8 países europeos más fuertes. Probadas las ${combos.length} combinaciones.${sameAsRank ? " Coincide con las seis de más nivel." : " <b>No coincide con las seis de más nivel:</b> rinde más contra estos rivales."}</p>
        <div class="kpis rv-kpis">${kpi("Puntos esperados por cruce", fmt(best.avg, 2), "media contra los 8")}${kpi("Cruces ganados", pct(best.win), "probabilidad media")}${kpi("Segunda mejor opción", fmt(scored[1] ? scored[1].avg : null, 2), scored[1] ? "cambia: " + E(scored[1].t.filter(p => !best.t.includes(p)).map(short).join(", ")) : "")}</div>
        <div class="tw"><table class="rv-t">${playerHead()}<tbody>${best.t.map(p => playerRow(p)).join("")}</tbody></table></div></section>
      <section class="card glass"><h3>Contra cada rival</h3><div class="tw"><table class="rv-t"><thead><tr><th>País</th><th class="n">Nivel de sus 6</th><th class="n">Puntos esperados</th><th class="n">Prob. ganar</th><th></th></tr></thead><tbody>
        ${rivals.map((x, i) => { const r = best.rs[i]; return `<tr><td><b>${E(x.c.es)}</b></td><td class="n">${fmt(x.t.reduce((s, p) => s + rating(p), 0) / x.t.length, 0)}</td><td class="n">${fmt(r.exp)} – ${fmt(r.n - r.exp)}</td><td class="n"><span class="chip ${r.win >= .5 ? "good" : "bad"}">${pct(r.win)}</span></td><td><button class="linkb" data-goriv="${E(x.c.c)}">Ver cruce</button></td></tr>`; }).join("")}</tbody></table></div></section>
      <section class="card glass"><h3>Todas las candidatas</h3><div class="tw"><table class="rv-t">${playerHead(`<th class="n">${st.comp === "sub" ? "Categoría" : ""}</th><th></th>`)}<tbody>
        ${all().filter(p => p.c === "Spain" && (st.comp === "abs" || isSubLikely(p))).sort((a, b) => rating(b) - rating(a)).slice(0, 30).map(p => playerRow(p, `<td class="n small">${st.comp === "sub" ? E(subWhy(p)) : ""}</td><td><button class="linkb" data-offes="${p.id}">${st.offEs.has(p.id) ? "Volver" : "Quitar"}</button></td>`)).join("")}</tbody></table></div>
        <p class="note muted">«Quitar» la deja fuera de todos los cálculos (lesión, no disponible). Nivel = ${st.model === "ranking" ? "puntos del ranking WAGR" : "puntos del ranking ajustados por la forma de los últimos 6 meses (" + (st.model === "mezcla_25" ? "25" : "50") + " %)"}. Forma: puntos por torneo de los últimos 6 meses frente a su media de 2 años.</p></section>`;
    }

    function chartEv(p) {
      const evs = p.ev.filter(e => e[2] != null).map(e => ({ d: st.D.ev[e[0]][1], v: e[2], n: st.D.ev[e[0]][0], pos: e[1] })).sort((a, b) => a.d < b.d ? -1 : 1);
      if (evs.length < 2) return `<p class="muted small">Pocos torneos con puntos para dibujar la evolución.</p>`;
      return `<div class="rv-fig" data-chart="${p.id}"></div>`;
    }
    function drawCharts(root) {
      root.querySelectorAll("[data-chart]").forEach(el => {
        const p = all().find(x => String(x.id) === el.dataset.chart); if (!p) return;
        const evs = p.ev.filter(e => e[2] != null).map(e => ({ d: new Date(st.D.ev[e[0]][1] + "T12:00:00"), v: e[2], n: st.D.ev[e[0]][0], pos: e[1] })).sort((a, b) => a.d - b.d);
        const draw = () => {
          const W = el.clientWidth, H = 150, L = 34, B = 20, T = 8, R = 8;
          if (!W) return;
          const x0 = evs[0].d.getTime(), x1 = Math.max(evs[evs.length - 1].d.getTime(), x0 + 1), vmax = Math.max(...evs.map(e => e.v)) * 1.1 || 1;
          const X = t => L + (t - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - v / vmax) * (H - T - B);
          const roll = evs.map((e, i) => { const w = evs.filter(z => z.d <= e.d && z.d >= new Date(e.d.getTime() - 183 * 864e5)); return { d: e.d, v: w.reduce((s, z) => s + z.v, 0) / w.length }; });
          const yt = [0, vmax / 2, vmax].map(v => `<text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${fmt(v, 0)}</text><line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="g"/>`).join("");
          el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Puntos por torneo de ${E(nm(p))}">${yt}
            <polyline points="${roll.map(r => X(r.d.getTime()) + "," + Y(r.v)).join(" ")}" class="ln"/>
            ${evs.map(e => `<circle cx="${X(e.d.getTime())}" cy="${Y(e.v)}" r="3.5" class="pt"><title>${E(fd(e.d.toISOString().slice(0, 10)))} · ${E(e.n)} · ${E(e.pos || "—")} · ${fmt(e.v, 2)} puntos</title></circle>`).join("")}
            <text x="${L}" y="${H - 4}">${E(fd(evs[0].d.toISOString().slice(0, 10)))}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${E(fd(evs[evs.length - 1].d.toISOString().slice(0, 10)))}</text></svg>`;
        };
        draw(); const ro = new ResizeObserver(draw); ro.observe(el);
      });
    }
    function vComparar() {
      const es = all().filter(p => p.c === "Spain").sort((a, b) => rating(b) - rating(a));
      const A = all().find(p => p.id === st.cmpA) || es[0];
      const others = all().filter(p => p.c === st.cmpC).sort((a, b) => rating(b) - rating(a));
      const B = all().find(p => p.id === st.cmpB && p.c === st.cmpC) || others[0];
      if (!A || !B) return `<section class="card glass"><p class="muted">Sin jugadoras para comparar.</p></section>`;
      const pa = P(rating(A), rating(B));
      const evA = new Map(A.ev.map(e => [e[0], e])), common = B.ev.filter(e => evA.has(e[0])).map(e => ({ ev: st.D.ev[e[0]], a: evA.get(e[0])[1], b: e[1] }));
      let wa = 0, wb = 0; common.forEach(x => { const a = posN(x.a), b = posN(x.b); if (a && b) { if (a < b) wa++; else if (b < a) wb++; } });
      const row = (l, fa, fb, better) => { const va = fa(A), vb = fb(B); const ba = better && va != null && vb != null && better(va, vb); const bb = better && va != null && vb != null && better(vb, va); return `<tr><td class="${ba ? "rv-best" : ""}">${E(String(va ?? "—"))}</td><th>${l}</th><td class="r ${bb ? "rv-best" : ""}">${E(String(vb ?? "—"))}</td></tr>`; };
      const lo = (a, b) => a < b, hi = (a, b) => a > b;
      return `<section class="card glass"><div class="rv-cmpsel">
        <label class="fld">Española<select class="inp" id="rvA">${es.map(p => `<option value="${p.id}" ${p === A ? "selected" : ""}>${E(nm(p))} · #${p.rk}</option>`).join("")}</select></label>
        <label class="fld">País<select class="inp" id="rvC">${st.D.countries.filter(c => c.c !== "Spain" && all().some(p => p.c === c.c)).map(c => `<option value="${E(c.c)}" ${c.c === st.cmpC ? "selected" : ""}>${E(c.es)}</option>`).join("")}</select></label>
        <label class="fld">Rival<select class="inp" id="rvB">${others.map(p => `<option value="${p.id}" ${p === B ? "selected" : ""}>${E(nm(p))} · #${p.rk}</option>`).join("")}</select></label></div>
        <div class="rv-duel"><div><div class="rv-dn1">${E(nm(A))}</div>${chipWeb(A)}</div><div class="rv-dp"><b>${pct(pa)}</b><span class="muted">probabilidad de que gane ${E(short(A))} un individual</span></div><div class="r"><div class="rv-dn1">${E(nm(B))}</div><span class="chip">${E(cES(B.c))}</span></div></div>
        <div class="tw"><table class="rv-vs"><tbody>
          ${row("Ranking WAGR", p => "#" + p.rk, p => "#" + p.rk)}
          ${row("Puntos WAGR", p => fmt(p.pts, 0), p => fmt(p.pts, 0))}
          ${row("Forma (6 meses frente a su media)", p => formPct(p) == null ? "—" : (formPct(p) > 0 ? "+" : "") + formPct(p) + " %", p => formPct(p) == null ? "—" : (formPct(p) > 0 ? "+" : "") + formPct(p) + " %")}
          ${row("Puestos en 3 meses", p => trend(p) == null ? "—" : (trend(p) > 0 ? "+" : "") + trend(p), p => trend(p) == null ? "—" : (trend(p) > 0 ? "+" : "") + trend(p))}
          ${row("Ranking hace un año", p => p.r52 ? "#" + p.r52 : "—", p => p.r52 ? "#" + p.r52 : "—")}
          ${row("Torneos (12 meses)", p => p.s12, p => p.s12)}
          ${row("Top 10 (12 meses)", p => p.t10, p => p.t10, hi)}
          ${row("Victorias (12 meses)", p => p.w12, p => p.w12, hi)}
          ${row("Mejor puesto (12 meses)", p => { const ps = p.ev.filter(e => st.D.ev[e[0]][1] >= yAgo()).map(e => posN(e[1])).filter(Boolean); return ps.length ? Math.min(...ps) : "—"; }, p => { const ps = p.ev.filter(e => st.D.ev[e[0]][1] >= yAgo()).map(e => posN(e[1])).filter(Boolean); return ps.length ? Math.min(...ps) : "—"; })}
          ${row("Fuerza media de sus torneos", p => fmt(avgPow(p), 0), p => fmt(avgPow(p), 0))}
        </tbody></table></div></section>
      <div class="grid2 rv-g2"><section class="card glass"><h3>${E(short(A))} · puntos por torneo</h3>${chartEv(A)}<p class="note muted">Cada punto es un torneo (puntos WAGR ganados); la línea, la media de los 6 meses anteriores.</p></section>
        <section class="card glass"><h3>${E(short(B))} · puntos por torneo</h3>${chartEv(B)}</section></div>
      <section class="card glass"><h3>Cara a cara en los mismos torneos</h3>
        ${common.length ? `<p><b>${common.length}</b> ${common.length === 1 ? "torneo" : "torneos"} juntas en los dos últimos años: ${E(short(A))} quedó por delante <b>${wa}</b> ${wa === 1 ? "vez" : "veces"} y ${E(short(B))} <b>${wb}</b>.</p>
        <div class="tw"><table class="rv-t"><thead><tr><th>Fecha</th><th>Torneo</th><th class="n">${E(short(A))}</th><th class="n">${E(short(B))}</th></tr></thead><tbody>${common.sort((x, y) => x.ev[1] < y.ev[1] ? 1 : -1).map(x => `<tr><td class="nw">${fd(x.ev[1])}</td><td>${E(x.ev[0])}</td><td class="n ${posN(x.a) && posN(x.b) && posN(x.a) < posN(x.b) ? "rv-best" : ""}">${E(x.a || "—")}</td><td class="n ${posN(x.a) && posN(x.b) && posN(x.b) < posN(x.a) ? "rv-best" : ""}">${E(x.b || "—")}</td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">No han coincidido en ningún torneo del WAGR en los dos últimos años.</p>`}</section>`;
    }

    function vPaises() {
      const es = ourTeam();
      const rows = st.D.countries.filter(c => c.c !== "Spain" && all().some(p => p.c === c.c)).map(c => { const t = rivTeam(c.c); const r = t.length >= 4 ? match(es, t) : null; return { c, t, r, lvl: t.length >= 4 ? t.reduce((s, p) => s + rating(p), 0) / t.length : null }; })
        .sort((a, b) => (b.lvl ?? -1) - (a.lvl ?? -1) || b.c.n - a.c.n);
      const eu = rows.filter(x => x.c.eu), spainRank = [...rows.filter(x => x.c.eu && x.lvl != null).map(x => x.lvl), es.reduce((s, p) => s + rating(p), 0) / es.length].sort((a, b) => b - a).indexOf(es.reduce((s, p) => s + rating(p), 0) / es.length) + 1;
      const tbl = list => `<div class="tw"><table class="rv-t"><thead><tr><th>#</th><th>País</th><th class="n">Nivel de sus 6</th><th class="n">En el top 100</th><th class="n">En el top 500</th><th class="n">En el WAGR</th><th class="n">España gana</th><th></th></tr></thead><tbody>
        ${list.map((x, i) => `<tr><td class="n">${i + 1}</td><td><b>${E(x.c.es)}</b></td><td class="n">${x.lvl == null ? `<span class="muted small">solo ${x.t.length}</span>` : fmt(x.lvl, 0) + (x.t.length < 6 ? ` <span class="muted small">(${x.t.length})</span>` : "")}</td><td class="n">${x.c.t10}</td><td class="n">${x.c.t500}</td><td class="n">${x.c.n}</td><td class="n">${x.r ? `<span class="chip ${x.r.win >= .5 ? "good" : "bad"}">${pct(x.r.win)}</span>` : "—"}</td><td><button class="linkb" data-goriv="${E(x.c.c)}">Cruce</button></td></tr>`).join("")}</tbody></table></div>`;
      return `<div class="kpis rv-kpis">${kpi("España entre los europeos", spainRank + ".º", `por nivel de sus seis mejores (${st.comp === "abs" ? "absoluto" : "sub-18"})`)}${kpi("Rivales europeos más fuertes que España", String(spainRank - 1), "")}${kpi("Cruces europeos que España gana", String(eu.filter(x => x.r && x.r.win >= .5).length) + " de " + eu.filter(x => x.r).length, "con el mejor equipo")}</div>
        <section class="card glass"><h3>Europa</h3>${tbl(eu)}</section>
        <section class="card glass"><h3>Resto del mundo</h3>${tbl(rows.filter(x => !x.c.eu).slice(0, 30))}<p class="note muted">«Nivel de sus 6»: media del nivel de sus seis mejores jugadoras para esta competición (entre paréntesis si tiene menos de seis; con menos de cuatro no se calcula). Top 100 y 500: jugadoras del país en esos puestos del WAGR.</p></section>`;
    }

    function vPrecedentes() {
      const g = st.D.games; const by = {};
      g.forEach(x => { (by[x.c] = by[x.c] || []).push(x); });
      const c = st.riv, list = (by[c] || []).slice().sort((a, b) => a.d < b.d ? 1 : -1);
      const ok = g.filter(x => x.es_pts && x.op_pts && !x.es_pts.includes(null) && !x.op_pts.includes(null));
      const sum = Object.entries(by).map(([k, l]) => ({ k, n: l.length, w: l.filter(x => x.y === 1).length, h: l.filter(x => x.y === .5).length, l: l.filter(x => x.y === 0).length })).sort((a, b) => b.n - a.n);
      return `<section class="card glass"><h3>España contra cada país en los Europeos (partidos)</h3><p class="muted">Todos los foursomes e individuales de España en los cruces de los Europeos por equipos absoluto y sub-18 desde 2018. Fuente: archivo de la EGA.</p>
        <div class="tw"><table class="rv-t"><thead><tr><th>País</th><th class="n">Partidos</th><th class="n">Ganados</th><th class="n">Empatados</th><th class="n">Perdidos</th><th></th></tr></thead><tbody>${sum.map(x => `<tr${x.k === c ? ' class="rv-sel"' : ""}><td><b>${E(cES(x.k))}</b></td><td class="n">${x.n}</td><td class="n">${x.w}</td><td class="n">${x.h}</td><td class="n">${x.l}</td><td><button class="linkb" data-goriv="${E(x.k)}" data-stay="1">Ver</button></td></tr>`).join("")}</tbody></table></div></section>
      <section class="card glass"><h3>Contra ${E(cES(c))}</h3>${list.length ? `<div class="tw"><table class="rv-t"><thead><tr><th>Fecha</th><th>Tipo</th><th>España</th><th>${E(cES(c))}</th><th class="n">Ranking entonces</th><th class="n">Resultado</th></tr></thead><tbody>
        ${list.map(x => `<tr><td class="nw">${fd(x.d)}</td><td>${x.t === "foursomes" ? "Foursome" : "Individual"}</td><td>${E(x.es.join(" / "))}</td><td>${E(x.op.join(" / "))}</td><td class="n small">${x.es_pts && !x.es_pts.includes(null) && x.op_pts && !x.op_pts.includes(null) ? `${fmt(x.es_pts.reduce((s, v) => s + v, 0) / x.es_pts.length, 0)} · ${fmt(x.op_pts.reduce((s, v) => s + v, 0) / x.op_pts.length, 0)}` : "—"}</td><td class="n"><span class="chip ${x.y === 1 ? "good" : x.y === 0 ? "bad" : ""}">${x.y === 1 ? "Gana" : x.y === 0 ? "Pierde" : "Empate"}</span></td></tr>`).join("")}</tbody></table></div>` : `<p class="muted">España no se ha cruzado con ${E(cES(c))} en los Europeos desde 2018. En «Comparar jugadoras» están los torneos individuales en los que coincidieron.</p>`}
        <p class="note muted">«Ranking entonces»: puntos WAGR de cada lado la semana del partido (media de la pareja en foursomes). Hay ${ok.length} de ${g.length} partidos con las dos jugadoras identificadas en el ranking de esa semana.</p></section>`;
    }

    function vMetodo() {
      const m = M(), rows = [["ranking", "Solo ranking"], ["mezcla_25", "Ranking y 25 % de forma"], ["mezcla_50", "Ranking y 50 % de forma"], ["forma", "Ranking ajustado del todo por la forma"]];
      return `<section class="card glass"><h3>Cómo se calcula</h3>
        <p>Cada partido se estima con el <b>nivel</b> de las dos jugadoras: cuanto más diferencia, más probable gana la de más nivel. Por defecto el nivel son los <b>puntos del ranking WAGR</b>, que ya resumen sus resultados de los dos últimos años ponderados por la fuerza de cada torneo. La <b>forma</b> compara sus puntos por torneo de los últimos 6 meses con su propia media de 2 años (+12 % = un 12 % mejor de lo habitual); se puede sumar al nivel con «Ranking y forma». En foursomes se usa la media de la pareja. El cruce sigue el formato del Europeo por equipos: 2 foursomes y 5 individuales.</p>
        <h4 class="rv-h4">Comprobación con partidos reales</h4>
        <p>Probado con los ${m.n_samples} partidos de España en los Europeos (2018-2026) en los que se encontró a las dos jugadoras en el ranking <b>de la semana del partido</b>, no el de hoy. La forma solo se puede reconstruir para ${m.n_form} partidos (2024-2026), porque el WAGR publica los torneos de los dos últimos años.</p>
        <div class="tw"><table class="rv-t"><thead><tr><th>Modelo</th><th class="n">Partidos</th><th class="n">Acierta la favorita</th><th class="n">Error (log-loss)</th></tr></thead><tbody>
          <tr><td>Solo ranking · todos los partidos</td><td class="n">${m.models.ranking.todas.n}</td><td class="n">${pct(m.models.ranking.todas.acierto)}</td><td class="n">${fmt(m.models.ranking.todas.logloss, 3)}</td></tr>
          ${rows.map(([k, l]) => `<tr${k === m.best ? ' class="rv-sel"' : ""}><td>${l} · partidos con datos de forma</td><td class="n">${m.models[k].con_forma.n}</td><td class="n">${pct(m.models[k].con_forma.acierto)}</td><td class="n">${fmt(m.models[k].con_forma.logloss, 3)}</td></tr>`).join("")}
        </tbody></table></div>
        <p class="note muted">Log-loss más bajo = probabilidades mejor calibradas. Resultado: <b>${m.best === "ranking" ? "el ranking solo es lo que mejor predice; añadir la forma no mejora" : "la mezcla con forma predice algo mejor"}</b>, con diferencias pequeñas para ${m.n_form} partidos. Por eso el nivel por defecto es ${m.best === "ranking" ? "el ranking" : "la mezcla"}, y la forma se enseña como dato para el entrenador. En el ${pct(m.halves)} de los partidos hubo empate.</p>
        <h4 class="rv-h4">Lo que no sabe</h4>
        <p>El WAGR no publica la edad ni los golpes de cada torneo (solo el puesto, la fuerza del campo y los puntos). En el sub-18, las rivales se filtran por un indicio (torneos junior sí, universitarios no) y conviene revisarlas. El modelo no tiene en cuenta el campo, el tiempo ni la química de las parejas; ellas pueden alinear distinto.</p>
        <p class="note muted">Datos: ${E(st.D.src)}, a ${fd(st.D.upd)}. Se actualizan solos cada semana.</p></section>`;
    }

    /* ---------- marco ---------- */
    function html() {
      const c = st.D.countries.find(x => x.c === st.riv);
      const eu = st.D.countries.filter(x => x.c !== "Spain" && all().some(p => p.c === x.c));
      return `<section class="card glass rv-head">
        <div class="rv-ht"><h2>Rivales</h2><p class="muted">España frente a cualquier país, con datos reales del ranking mundial y de los Europeos.</p></div>
        <div class="rv-ctl">
          <label class="fld">Competición<select class="inp" id="rvComp"><option value="abs" ${st.comp === "abs" ? "selected" : ""}>Europeo Absoluto ${YEAR}</option><option value="sub" ${st.comp === "sub" ? "selected" : ""}>Europeo Sub-18 ${YEAR}</option></select></label>
          <label class="fld">Rival<select class="inp" id="rvRiv"><optgroup label="Europa">${eu.filter(x => x.eu).map(x => `<option value="${E(x.c)}" ${x.c === st.riv ? "selected" : ""}>${E(x.es)}</option>`).join("")}</optgroup><optgroup label="Resto del mundo">${eu.filter(x => !x.eu).map(x => `<option value="${E(x.c)}" ${x.c === st.riv ? "selected" : ""}>${E(x.es)}</option>`).join("")}</optgroup></select></label>
          <div class="fld">Equipo de España<div class="seg"><button data-mode="best" aria-pressed="${st.mode === "best"}">Mejor</button><button data-mode="hand" aria-pressed="${st.mode === "hand"}">A mano</button></div></div>
          <div class="fld">Nivel según<div class="seg">${MODELS.map(([k, l]) => `<button data-model="${k}" aria-pressed="${st.model === k}">${l}</button>`).join("")}</div></div>
        </div>
        <div class="seg rv-tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" data-tab="${k}" aria-pressed="${st.tab === k}">${l}</button>`).join("")}</div>
      </section>
      <div class="rv-body">${{ cruce: vCruce, equipo: vEquipo, comparar: vComparar, paises: vPaises, precedentes: vPrecedentes, metodo: vMetodo }[st.tab]()}</div>
      <p class="note muted rv-foot">Mezcla jugadoras NCAA y nacionales: solo para elegir equipos. Contiene datos de menores.</p>`;
    }
    let host = null;
    function paint() {
      if (!host) return;
      const y = window.scrollY;
      host.innerHTML = html();
      const on = (sel, ev, fn) => host.querySelectorAll(sel).forEach(el => el.addEventListener(ev, fn));
      on("[data-tab]", "click", e => { st.tab = e.currentTarget.dataset.tab; save(); paint(); });
      on("[data-mode]", "click", e => { st.mode = e.currentTarget.dataset.mode; if (st.mode === "hand" && !st.hand.size) ourTeamDefault(); save(); paint(); });
      on("[data-model]", "click", e => { st.model = e.currentTarget.dataset.model; save(); paint(); });
      on("[data-off]", "click", e => { const id = +e.currentTarget.dataset.off; st.offOp.has(id) ? st.offOp.delete(id) : st.offOp.add(id); paint(); });
      on("[data-offes]", "click", e => { const id = +e.currentTarget.dataset.offes; st.offEs.has(id) ? st.offEs.delete(id) : st.offEs.add(id); paint(); });
      on("[data-goriv]", "click", e => { st.riv = e.currentTarget.dataset.goriv; st.offOp = new Set(); if (!e.currentTarget.dataset.stay) st.tab = "cruce"; save(); paint(); window.scrollTo(0, 0); });
      on("[data-pick]", "change", e => { const id = +e.currentTarget.dataset.pick; e.currentTarget.checked ? st.hand.add(id) : st.hand.delete(id); save(); paint(); });
      const g = id => host.querySelector(id);
      if (g("#rvComp")) g("#rvComp").onchange = e => { st.comp = e.target.value; st.offOp = new Set(); save(); paint(); };
      if (g("#rvRiv")) g("#rvRiv").onchange = e => { st.riv = e.target.value; st.offOp = new Set(); save(); paint(); };
      if (g("#rvQ")) g("#rvQ").oninput = e => { st.q = e.target.value; const pos = e.target.selectionStart; paint(); const q2 = host.querySelector("#rvQ"); if (q2) { q2.focus(); q2.setSelectionRange(pos, pos); } };
      if (g("#rvA")) g("#rvA").onchange = e => { st.cmpA = +e.target.value; paint(); };
      if (g("#rvB")) g("#rvB").onchange = e => { st.cmpB = +e.target.value; paint(); };
      if (g("#rvC")) g("#rvC").onchange = e => { st.cmpC = e.target.value; st.cmpB = null; save(); paint(); };
      drawCharts(host);
      window.scrollTo(0, y);
    }
    function ourTeamDefault() { const m = st.mode; st.mode = "best"; ourTeam().forEach(p => st.hand.add(p.id)); st.mode = m; }

    return async function render($app, shell, bindShell) {
      $app.innerHTML = shell("riv", `<div id="rvHost"><section class="card glass"><p class="muted">Cargando datos de rivales…</p></section></div>`);
      bindShell();
      host = document.getElementById("rvHost");
      try {
        if (!st.D) st.D = await api("/api/rivales");
        if (!st.D.countries.some(c => c.c === st.riv)) st.riv = "Switzerland";
        if (!st.D.model.models[st.model] || st.model === "forma") st.model = st.D.model.best;
        paint();
      } catch (e) { if (e.message !== "401") host.innerHTML = `<section class="card glass"><div class="badbox">No se han podido cargar los datos: ${esc(e.message)}</div></section>`; }
    };
  };
})(window);
