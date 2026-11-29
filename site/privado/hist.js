/* Área privada · Selección · Torneos anteriores.
   Histórico de España en los Europeos por equipos de la EGA (Sub-18 y Absoluto): puesto, vueltas medal,
   parejas de foursomes y partidos de match play de cada jugadora. Datos: /api/ega (solo con sesión). */
window.HistPage = function (C) {
  "use strict";
  const { J, esc, avatar, st, subnav } = C;
  const H = { kind: "all", who: "", open: null };
  let DATA = null;

  const RONDA = r => {
    if (!r) return "Eliminatoria";
    const m = r.match(/Position\s+(\d+)\s*-\s*(\d+)/i);
    if (m) return `Puestos ${m[1]}-${m[2]}`;
    return { "quarter final": "Cuartos de final", "semi final": "Semifinal", "final": "Final" }[r.toLowerCase()] || r;
  };
  const RES = (g) => {
    const r = (g.res || "").trim();
    if (!r || g.pts === 0.5) return "empate";
    let m = r.match(/^(\d+)\s*&\s*(\d+)$/); if (m) return `${m[1]}/${m[2]}`;
    m = r.match(/^(\d+)\s+Holes?$/i); if (m) return `${m[1]} up`;
    m = r.match(/^(\d+)(st|nd|rd|th)$/i); if (m) return `hoyo ${m[1]}`;
    return r;
  };
  const OUT = p => (p === 1 ? ["Ganado", "w"] : p === 0.5 ? ["Empate", "h"] : ["Perdido", "l"]);
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fecha = iso => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return `${+d} ${MES[+m - 1]}`; };
  const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  const dia = iso => (iso ? DIAS[new Date(iso + "T12:00:00Z").getUTCDay()] + " " + fecha(iso) : "");
  const puesto = p => (p == null ? "—" : p === 1 ? "Campeonas" : `${p}.º`);
  const num = v => (Number.isInteger(v) ? String(v) : String(v).replace(".", ","));
  const KIND = { girls: "Sub-18", ladies: "Absoluto" };

  /* jugadora de la web por pid */
  const byPid = {};
  ["ncaa", "nac"].forEach(m => (J[m] || []).forEach(p => (byPid[p.id] = { p, mode: m })));
  const inPool = (pid, pool) => { const x = byPid[pid]; return x && (pool === "all" || x.mode === pool); };
  const link = (n, pid) => {
    const x = pid && byPid[pid];
    return x ? `<a class="hl" href="#/${x.mode}/p/${pid}">${esc(x.p.n)}</a>` : `<span class="hx">${esc(n)}</span>`;
  };

  function stats(events, pool) {
    /* por jugadora (solo las de la web y del grupo elegido: NCAA y Nacional no se mezclan salvo en «Ambas») */
    const P = {};
    const get = (pid, n) => (P[pid] = P[pid] || { pid, n, ev: [], rounds: [], best: null, fo: [0, 0, 0], si: [0, 0, 0], pts: 0, games: 0, titles: 0 });
    for (const e of events) {
      for (const pl of e.players) {
        if (!pl.pid || !inPool(pl.pid, pool)) continue;
        const r = get(pl.pid, pl.n);
        r.ev.push(e); r.rounds.push(...pl.rounds);
        if (e.pos === 1) r.titles++;
        const pos = pl.pos && parseInt(String(pl.pos).replace("T", ""), 10);
        if (pos && (r.best == null || pos < r.best.pos)) r.best = { pos, txt: pl.pos, e };
      }
      for (const m of e.matches) for (const g of m.games) g.pid.forEach((pid, i) => {
        if (!pid || !inPool(pid, pool)) return;
        const r = get(pid, g.esp[i]); const k = g.type === "foursomes" ? "fo" : "si";
        r[k][g.pts === 1 ? 0 : g.pts === 0.5 ? 1 : 2]++; r.pts += g.pts; r.games++;
      });
    }
    /* parejas de foursomes */
    const PR = {};
    for (const e of events) for (const m of e.matches) for (const g of m.games) {
      if (g.type !== "foursomes" || g.esp.length !== 2) continue;
      if (pool !== "all" && !g.pid.some(pid => inPool(pid, pool))) continue;
      const key = g.esp.slice().sort().join(" / ");
      const r = (PR[key] = PR[key] || { a: g.esp.slice().sort(), pids: g.esp.slice().sort().map(n => g.pid[g.esp.indexOf(n)]), rec: [0, 0, 0], last: e, list: [] });
      r.rec[g.pts === 1 ? 0 : g.pts === 0.5 ? 1 : 2]++; r.list.push({ e, m, g });
    }
    return { P: Object.values(P), PR: Object.values(PR) };
  }

  const rec = a => `<span class="wdl"><b class="w">${a[0]}</b>-<b class="h">${a[1]}</b>-<b class="l">${a[2]}</b></span>`;
  const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

  function eventCard(e, pool, open) {
    const res = e.pos === 1 ? `<span class="hb gold">Campeonas</span>` : e.pos && e.pos <= 3 ? `<span class="hb">${e.pos}.º puesto</span>` : `<span class="hb mute">${puesto(e.pos)} puesto</span>`;
    const maxR = Math.max(1, ...e.players.map(p => p.rounds.length));
    const pl = e.players.slice().sort((a, b) => (a.rounds.reduce((x, y) => x + y, 0) - b.rounds.reduce((x, y) => x + y, 0)));
    const medal = `<div class="tw"><table><thead><tr><th>Jugadora</th>${Array.from({ length: maxR }, (_, i) => `<th class="n">V${i + 1}</th>`).join("")}${maxR > 1 ? `<th class="n">Total</th>` : ""}<th class="n">Par</th><th class="n">Puesto indiv.</th></tr></thead><tbody>
      ${pl.map(p => { const t = p.rounds.reduce((x, y) => x + y, 0); const mine = H.who && p.pid === H.who;
        return `<tr${mine ? ' class="me"' : ""}><td>${link(p.n, p.pid)}</td>${Array.from({ length: maxR }, (_, i) => `<td class="n">${p.rounds[i] ?? "—"}</td>`).join("")}${maxR > 1 ? `<td class="n"><b>${t}</b></td>` : ""}<td class="n">${esc(p.tp || "—")}</td><td class="n">${esc(p.pos || "—")}</td></tr>`; }).join("")}
      ${e.team ? `<tr class="tot"><td>Equipo (cuentan las 5 mejores)</td>${Array.from({ length: maxR }, (_, i) => `<td class="n">${e.team.rounds[i] ?? ""}</td>`).join("")}${maxR > 1 ? `<td class="n"><b>${e.team.rounds.reduce((x, y) => x + y, 0)}</b></td>` : ""}<td class="n">${esc(e.team.tp)}</td><td class="n">${esc(e.team.pos)}.º equipos</td></tr>` : ""}
      </tbody></table></div>`;
    const mp = e.matches.map(m => {
      const won = m.esp > m.oppPts;
      const row = g => { const [t, c] = OUT(g.pts); const mine = H.who && g.pid.includes(H.who);
        return `<div class="gm ${c}${mine ? " me" : ""}"><span class="gt">${g.type === "foursomes" ? "Foursome" : "Individual"}</span>
          <span class="ge">${g.esp.map((n, i) => link(n, g.pid[i])).join(" / ")}</span>
          <span class="gr"><i>${t}</i>${g.pts === 0.5 ? "" : " " + esc(RES(g))}</span>
          <span class="go">${g.opp.map(esc).join(" / ")}</span></div>`; };
      return `<div class="mt"><div class="mh"><span class="mr">${esc(RONDA(m.round))}</span><span class="md">${esc(dia(m.date))}</span>
        <span class="ms ${won ? "w" : m.esp === m.oppPts ? "h" : "l"}">España ${num(m.esp)} – ${num(m.oppPts)} ${esc(m.opp)}</span></div>
        ${m.games.map(row).join("")}</div>`;
    }).join("");
    return `<details class="card glass hev"${open ? " open" : ""} data-ev="${e.id}">
      <summary><div class="hy">${e.year}</div><div class="hn"><b>${esc(e.name)}</b><span>${esc(e.venue)} · ${esc(KIND[e.kind])}${e.matches[0] && e.matches[0].flight && e.matches[0].flight !== "A" ? ` · Flight ${esc(e.matches[0].flight)}` : ""}</span></div>${res}</summary>
      <div class="hbody">
        <h4>Stroke play (medal)</h4>${medal}
        ${mp ? `<h4>Match play</h4>${mp}` : ""}
        <p class="muted" style="font-size:11.5px;margin-top:12px">Fuente: resultados oficiales de la EGA (<a href="${esc(e.src)}" target="_blank" rel="noopener">PDF</a>). Los nombres salen tal cual los escribe la EGA; los que están enlazados son jugadoras de esta web.</p>
      </div></details>`;
  }

  function render(pool, $app, shell, bindShell) {
    if (!DATA) {
      $app.innerHTML = shell("hist", subnav("hist", pool) + `<section class="card glass"><p class="muted">Cargando el histórico…</p></section>`);
      bindShell();
      fetch("/api/ega", { credentials: "same-origin" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(j => { DATA = j; render(pool, $app, shell, bindShell); })
        .catch(() => { $app.innerHTML = shell("hist", subnav("hist", pool) + `<section class="card glass"><div class="badbox">No se ha podido cargar el histórico.</div></section>`); bindShell(); });
      return;
    }
    let evs = DATA.events.filter(e => H.kind === "all" || e.kind === H.kind);
    const S = stats(evs, pool);
    if (H.who && !S.P.some(p => p.pid === H.who)) H.who = "";
    if (H.who) evs = evs.filter(e => e.players.some(p => p.pid === H.who));
    const titles = evs.filter(e => e.pos === 1).length, podium = evs.filter(e => e.pos && e.pos <= 3).length;
    const games = evs.reduce((s, e) => s + e.matches.length, 0), wonTies = evs.reduce((s, e) => s + e.matches.filter(m => m.esp > m.oppPts).length, 0);
    const me = H.who && S.P.find(p => p.pid === H.who);
    const years = DATA.events.map(e => e.year);
    const head = `<section class="card glass">
      <div class="row" style="justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap">
        <div><div class="eyebrow">Selección · Histórico</div><h2>Torneos anteriores</h2>
        <div class="muted">España en los Europeos por equipos de la EGA, ${Math.min(...years)}–${Math.max(...years)}: vueltas medal, parejas de foursomes y cada partido de match play.</div></div>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <div class="seg">${[["all", "Todos"], ["girls", "Sub-18"], ["ladies", "Absoluto"]].map(([k, l]) => `<button data-hk="${k}" aria-pressed="${H.kind === k}">${l}</button>`).join("")}</div>
          <select class="inp sm" id="hwho" style="min-width:220px"><option value="">Todas las jugadoras</option>${S.P.slice().sort((a, b) => a.n.localeCompare(b.n, "es")).map(p => `<option value="${p.pid}"${p.pid === H.who ? " selected" : ""}>${esc(p.n)}</option>`).join("")}</select>
        </div>
      </div>
      <div class="kpis" style="margin-top:18px">
        ${me ? `
        <div class="kpi"><div class="l">Europeos jugados</div><div class="v">${me.ev.length}</div><div class="s">${me.titles ? `${me.titles} ${me.titles === 1 ? "título" : "títulos"} con España` : "sin título todavía"}</div></div>
        <div class="kpi"><div class="l">Media en medal</div><div class="v">${me.rounds.length ? mean(me.rounds).toFixed(1).replace(".", ",") : "—"}</div><div class="s">${me.rounds.length} vueltas${me.best ? ` · mejor puesto indiv. ${esc(me.best.txt)} (${me.best.e.year})` : ""}</div></div>
        <div class="kpi"><div class="l">Foursomes (G-E-P)</div><div class="v">${me.fo.join("-")}</div><div class="s">${me.fo[0] + me.fo[1] + me.fo[2]} partidos</div></div>
        <div class="kpi"><div class="l">Individuales (G-E-P)</div><div class="v">${me.si.join("-")}</div><div class="s">${me.games ? `${num(me.pts)} puntos de ${me.games} posibles` : "sin partidos"}</div></div>`
        : `
        <div class="kpi"><div class="l">Europeos</div><div class="v">${evs.length}</div><div class="s">${evs.filter(e => e.kind === "girls").length} Sub-18 · ${evs.filter(e => e.kind === "ladies").length} Absoluto</div></div>
        <div class="kpi"><div class="l">Títulos</div><div class="v">${titles}</div><div class="s">${podium} podios en total</div></div>
        <div class="kpi"><div class="l">Eliminatorias ganadas</div><div class="v">${wonTies}/${games}</div><div class="s">${games ? Math.round(100 * wonTies / games) : 0}% de las de match play</div></div>
        <div class="kpi"><div class="l">Jugadoras de la web</div><div class="v">${S.P.length}</div><div class="s">que han jugado alguno${pool === "all" ? "" : ` (${pool === "ncaa" ? "NCAA" : "Nacional"})`}</div></div>`}
      </div>
      ${window.CAL27 ? `<a class="nextlink" href="#/${pool}/cal/${H.kind === "girls" ? "egtc27" : "eltc27"}"><span>Siguiente: ${H.kind === "girls" ? "Europeo Sub-18 2027 en Rungsted (Dinamarca)" : "Europeo Absoluto 2027 en Hilversum (Países Bajos)"}</span><b>Ver el campo y a quién favorece ›</b></a>` : ""}
      </section>`;

    const players = S.P.length ? `<section class="card glass"><h3>Por jugadora <small>${pool === "all" ? "NCAA y Nacional juntas" : pool === "ncaa" ? "solo NCAA" : "solo Nacional"}</small></h3>
      <div class="tw"><table><thead><tr><th>Jugadora</th><th class="n">Europeos</th><th class="n">Vueltas</th><th class="n">Media medal</th><th class="n">Mejor puesto</th><th class="n">Foursomes</th><th class="n">Individuales</th><th class="n">Puntos</th></tr></thead><tbody>
      ${S.P.slice().sort((a, b) => b.ev.length - a.ev.length || b.pts - a.pts).map(p => `<tr class="clk${p.pid === H.who ? " me" : ""}" data-hp="${p.pid}"><td class="hp"><span class="row" style="gap:10px;flex-wrap:nowrap">${avatar(byPid[p.pid].p, byPid[p.pid].mode, "sm")}${esc(byPid[p.pid].p.n)}</span></td><td class="n">${p.ev.length}<span class="muted hcodes"> · ${p.ev.map(e => `${KIND[e.kind][0]}${String(e.year).slice(2)}`).join(" ")}</span></td><td class="n">${p.rounds.length}</td><td class="n"><b>${p.rounds.length ? mean(p.rounds).toFixed(1).replace(".", ",") : "—"}</b></td><td class="n">${p.best ? esc(p.best.txt) : "—"}</td><td class="n">${rec(p.fo)}</td><td class="n">${rec(p.si)}</td><td class="n">${num(p.pts)}/${p.games}</td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="font-size:11.5px">G-E-P: ganados, empatados y perdidos. S/A + año: Sub-18 o Absoluto. Toca una fila para ver solo sus europeos.</p></section>` : "";

    const pairs = S.PR.filter(r => !H.who || r.pids.includes(H.who)).sort((a, b) => (b.rec[0] + b.rec[1] / 2) - (a.rec[0] + a.rec[1] / 2) || b.last.year - a.last.year);
    const pairsBox = pairs.length ? `<section class="card glass"><h3>Parejas de foursomes <small>quién ha jugado con quién</small></h3>
      <div class="tw"><table><thead><tr><th>Pareja</th><th class="n">Partidos</th><th class="n">G-E-P</th><th>Dónde</th></tr></thead><tbody>
      ${pairs.map((r, i) => `<tr${i >= 10 && !H.allPairs ? ' hidden' : ""}><td>${r.a.map((n, i) => link(n, r.pids[i])).join(" / ")}</td><td class="n">${r.list.length}</td><td class="n">${rec(r.rec)}</td><td class="muted">${r.list.map(x => `${KIND[x.e.kind]} ${x.e.year} (${OUT(x.g.pts)[0].toLowerCase()} ${esc(RES(x.g))} vs ${esc(x.m.opp)})`).join(" · ")}</td></tr>`).join("")}
      </tbody></table></div>${pairs.length > 10 ? `<button class="btn sm" id="hpairs" style="margin-top:10px">${H.allPairs ? "Ver solo las 10 primeras" : `Ver todas (${pairs.length})`}</button>` : ""}<p class="muted" style="font-size:11.5px">Ordenadas por puntos conseguidos juntas.</p></section>` : "";

    const list = evs.length ? evs.map((e, i) => eventCard(e, pool, H.open ? H.open === e.id : i === 0)).join("") : `<section class="card glass"><p class="muted">No hay europeos con estos filtros.</p></section>`;
    $app.innerHTML = shell("hist", subnav("hist", pool) + head + players + pairsBox + `<div class="hlist">${list}</div>`);
    bindShell();
    const re = () => { const y = scrollY; render(pool, $app, shell, bindShell); scrollTo(0, y); };
    $app.querySelectorAll("[data-hk]").forEach(b => b.addEventListener("click", () => { H.kind = b.dataset.hk; re(); }));
    const hp = $app.querySelector("#hpairs"); if (hp) hp.addEventListener("click", () => { H.allPairs = !H.allPairs; re(); });
    const w = $app.querySelector("#hwho"); if (w) w.addEventListener("change", () => { H.who = w.value; H.open = null; re(); });
    $app.querySelectorAll("tr[data-hp]").forEach(t => t.addEventListener("click", ev => { if (ev.target.closest("a")) return; H.who = H.who === t.dataset.hp ? "" : t.dataset.hp; H.open = null; re(); }));
    $app.querySelectorAll("details.hev").forEach(d => d.addEventListener("toggle", () => { if (d.open) H.open = d.dataset.ev; }));
  }
  return { render };
};
