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
    st.reports[mode] = j.reports;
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
        st.authed = true;
        route(true);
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
    const sel = active === "sel" || active === "comb";
    const m = sel ? st.selPool || st.mode : st.mode;
    const sub = active === "dash" ? "/dash" : sel ? "/" + active : "";
    return `
      <header class="top glass noprint">
        <div class="brand"><b>Área privada</b><span>Españolas · Golf femenino</span></div>
        <div class="seg" role="group" aria-label="Circuito">
          <button data-go="#/ncaa${sub}" aria-pressed="${m === "ncaa"}">NCAA</button>
          <button data-go="#/nac${sub}" aria-pressed="${m === "nac"}">Nacional</button>
          ${sel ? `<button data-go="#/all${sub}" aria-pressed="${m === "all"}" title="Solo para elegir equipos nacionales">Ambas</button>` : ""}
        </div>
        <div class="seg" role="group" aria-label="Sección">
          <button data-go="#/${m === "all" ? "ncaa" : m}" aria-pressed="${active === "list"}">Jugadoras</button>
          <button data-go="#/${m === "all" ? "ncaa" : m}/dash" aria-pressed="${active === "dash"}">Dashboard</button>
          <button data-go="#/${m}/sel" aria-pressed="${sel}">Selección</button>
        </div>
        <div class="right">
          <a class="btn sm" href="/">Web pública</a>
          <button class="icon-btn" id="tb" title="Cambiar tema" aria-label="Cambiar tema claro u oscuro">${isDark() ? ICON.sun : ICON.moon}</button>
          <button class="icon-btn" id="lo" title="Cerrar sesión" aria-label="Cerrar sesión">${ICON.out}</button>
        </div>
      </header>
      <main class="page">${inner}</main>`;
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
      const stats = s ? `<div class="stats"><span class="chip acc">${r.rs.length} informe${r.rs.length > 1 ? "s" : ""}</span><span class="chip">${f(s.score, 1)} golpes</span><span class="chip">GIR ${f(s.gir, 0)}%</span><span class="chip">${s.n} vueltas</span></div>`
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

  /* ---------- ficha de jugadora: subida e historial ---------- */
  function renderPlayer(pid) {
    const m = st.mode, p = pById(m, pid);
    if (!p) { location.hash = `#/${m}`; return; }
    const rs = reps(m, pid);
    const evo = rs.length >= 2 ? rs.map(r => { const b = E.basisFor(r.data.rounds); const x = E.compute(r.data.rounds, b); return { l: r.period, v: x.tp, n: x.n, b }; }) : null;
    const inner = `
      <section class="card glass">
        <div class="row"><a class="btn sm" href="#/${m}">${ICON.back} Jugadoras</a></div>
        <div class="row" style="margin-top:14px">${avatar(p, m, "lg")}<div><h2 style="font-size:22px">${esc(p.n)}</h2>
          <div class="muted">${esc(m === "ncaa" ? `${p.uni}${p.cls ? " · " + p.cls : ""}${p.home ? " · " + p.home : ""}` : `${p.cat}${p.by ? " · nacida en " + p.by : ""}${p.fed ? " · " + p.fed : ""}`)}</div></div></div>
      </section>
      <section class="card glass">
        <h3>Subir estadísticas <small>Excel (.xlsx) con el detalle hoyo a hoyo · se analiza en tu navegador y se guarda en el área privada</small></h3>
        <div class="drop" id="drop" tabindex="0" role="button" aria-label="Elegir archivo Excel">
          <b>${ICON.up} Arrastra aquí el Excel o haz clic para elegirlo</b>
          <span class="muted">Sirven los Excel de Circles y los libros de estadísticas con una pestaña de hoyos (columnas Hoyo, Par y Golpes).</span>
          <input type="file" id="file" accept=".xlsx,.xlsm,.xls" hidden>
        </div>
        <div id="prev"></div>
      </section>
      <section class="card glass">
        <h3>Informes <small>${rs.length ? `${rs.length} generado${rs.length > 1 ? "s" : ""}` : "todavía ninguno"}</small></h3>
        ${rs.length ? `<div class="tw"><table><thead><tr><th>Periodo</th><th>Fuente</th><th>Fechas</th><th class="n">Vueltas</th><th class="n">Sobre par</th><th>Subido</th><th></th></tr></thead><tbody>
          ${rs.slice().reverse().map(r => { const b = E.basisFor(r.data.rounds); const x = E.compute(r.data.rounds, b); const all = E.compute(r.data.rounds, "todas");
            return `<tr><td><a href="#/${m}/r/${r.id}">${esc(r.period)}</a></td><td>${esc(r.source || r.data.source || "Excel")}</td><td>${esc(dRange(all.dateFrom, all.dateTo))}</td><td class="n">${all.n}</td><td class="n">${fs(x.tp, 2)} <span class="muted">(${b === "torneo" ? "torneo" : "todas"})</span></td><td class="muted">${tsDate(r.created)}</td>
              <td><div class="row" style="gap:6px;flex-wrap:nowrap"><a class="btn sm" href="#/${m}/r/${r.id}">Ver</a>${r.has_file ? `<a class="btn sm" href="/api/reports/${r.id}/file">Excel</a>` : ""}<button class="btn sm" data-ren="${r.id}">Renombrar</button><button class="btn sm danger" data-del="${r.id}">Eliminar</button></div></td></tr>`; }).join("")}
          </tbody></table></div>` : `<p class="muted">Cuando subas su primer Excel, aquí quedará guardado el informe. Cada nuevo Excel genera un informe nuevo con el mismo formato y se suma al dashboard.</p>`}
        ${evo ? `<h3 style="margin-top:18px">Evolución entre informes <small>media sobre el par</small></h3><div class="chart">${lineChart([{ name: p.n, col: "var(--c1)", pts: evo.map(e => ({ x: e.l, y: e.v })) }])}</div>` : ""}
      </section>`;
    $app.innerHTML = shell("list", inner);
    bindShell();
    const drop = document.getElementById("drop"), file = document.getElementById("file");
    drop.addEventListener("click", () => file.click());
    drop.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); file.click(); } });
    ["dragenter", "dragover"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", e => { const fl = e.dataTransfer.files[0]; if (fl) handleFile(p, fl); });
    file.addEventListener("change", () => { if (file.files[0]) handleFile(p, file.files[0]); file.value = ""; });
    document.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => {
      const r = rs.find(x => x.id === b.dataset.del);
      if (!confirm(`¿Eliminar el informe «${r.period}» de ${p.n}? Se borra también del dashboard. No se puede deshacer.`)) return;
      try { await api(`/api/reports/${r.id}`, { method: "DELETE" }); await loadReports(m, true); toast("Informe eliminado"); renderPlayer(pid); } catch (e) { if (e.message !== "401") alert(e.message); }
    }));
    document.querySelectorAll("[data-ren]").forEach(b => b.addEventListener("click", async () => {
      const r = rs.find(x => x.id === b.dataset.ren);
      const n = prompt("Nuevo nombre del periodo:", r.period);
      if (!n || !n.trim() || n.trim() === r.period) return;
      try { await api(`/api/reports/${r.id}`, { method: "PATCH", body: JSON.stringify({ period: n.trim() }) }); await loadReports(m, true); renderPlayer(pid); } catch (e) { if (e.message !== "401") alert(e.message); }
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
  function nameMatches(p, parsed) {
    const hay = E.norm((parsed.title || "") + " " + parsed.fileName.replace(/[_\-]/g, " "));
    const toks = E.norm(p.n).split(" ").filter(w => w.length > 3);
    const hits = toks.filter(w => hay.includes(w));
    if (hits.length >= 2 || (hits.length === 1 && toks.length <= 2)) return true;
    // ¿coincide con otra jugadora de la lista?
    return false;
  }
  function otherPlayer(p, parsed) {
    const hay = E.norm((parsed.title || "") + " " + parsed.fileName.replace(/[_\-]/g, " "));
    for (const md of ["ncaa", "nac"]) for (const q of players(md)) {
      if (q.id === p.id && md === st.mode) continue;
      const toks = E.norm(q.n).split(" ").filter(w => w.length > 3);
      if (toks.filter(w => hay.includes(w)).length >= 2) return { q, md };
    }
    return null;
  }
  function toB64(buf) {
    const b = new Uint8Array(buf); let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s);
  }

  async function handleFile(p, file) {
    const prev = document.getElementById("prev");
    prev.innerHTML = `<p class="muted" style="margin-top:12px">Leyendo «${esc(file.name)}»…</p>`;
    if (file.size > 6e6) { prev.innerHTML = `<div class="badbox" style="margin-top:12px">El archivo pesa ${f(file.size / 1e6, 1)} MB. El máximo es 6 MB.</div>`; return; }
    let parsed, buf;
    try {
      buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { cellDates: true, dense: false });
      parsed = E.parseWorkbook(XLSX, wb, file.name);
    } catch (e) {
      prev.innerHTML = `<div class="badbox" style="margin-top:12px">No se ha podido leer el Excel: ${esc(e.message)}</div>`;
      return;
    }
    const mAll = E.compute(parsed.rounds, "todas");
    if (!mAll.n) { prev.innerHTML = `<div class="badbox" style="margin-top:12px">El Excel no tiene ninguna vuelta completa de 18 hoyos. Sin vueltas completas no se pueden calcular medias.</div>`; return; }
    const warns = [...parsed.warnings, ...E.checkSummary(parsed, mAll)];
    const prevIds = new Set(E.mergeRounds(reps(st.mode, p.id)).map(r => r.id));
    const dup = parsed.rounds.filter(r => prevIds.has(r.id)).length;
    if (dup) warns.push(`${dup} de estas vueltas ya estaban en otro informe de ${first(p.n)}. En el dashboard con «todos los informes» no se cuentan dos veces.`);
    const ok = nameMatches(p, parsed), other = ok ? null : otherPlayer(p, parsed);
    const nT = parsed.rounds.filter(r => r.complete && r.type === "Torneo").length, nP = parsed.rounds.filter(r => r.complete && r.type === "Práctica").length;
    const b64 = buf.byteLength <= 1.0e6 ? toB64(buf) : null;
    prev.innerHTML = `
      <div style="margin-top:16px" class="page">
        ${other ? `<div class="badbox">Ojo: este Excel parece de ${esc(other.q.n)} (${MODES[other.md].t}), no de ${esc(p.n)}. Revisa que estás en la jugadora correcta.</div>` : !ok ? `<div class="warnbox">No encuentro el nombre de ${esc(p.n)} en el título ni en el nombre del archivo. Comprueba que el Excel es suyo antes de guardarlo.</div>` : ""}
        <div class="kpis">
          <div class="kpi"><div class="l">Fuente</div><div class="v" style="font-size:18px">${esc(parsed.source)}</div><div class="s">${esc(parsed.title || file.name)}</div></div>
          <div class="kpi"><div class="l">Vueltas completas</div><div class="v">${mAll.n}</div><div class="s">${nT} de torneo · ${nP} de práctica${parsed.rounds.length > mAll.n ? ` · ${parsed.rounds.length - mAll.n} incompleta${parsed.rounds.length - mAll.n > 1 ? "s" : ""}` : ""}</div></div>
          <div class="kpi"><div class="l">Fechas</div><div class="v" style="font-size:18px">${esc(dRange(mAll.dateFrom, mAll.dateTo))}</div><div class="s">${mAll.events.length} torneos o campos</div></div>
          <div class="kpi"><div class="l">Score medio</div><div class="v">${f(mAll.score, 2)}</div><div class="s">${fs(mAll.tp, 2)} sobre el par</div></div>
        </div>
        ${warns.length ? `<div class="warnbox"><b>Revisado y corregido (${warns.length})</b><ul>${warns.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : `<div class="infobox">Todo cuadra: el resumen del Excel coincide con lo recalculado desde los hoyos.</div>`}
        <div class="infobox"><b>Qué se ha leído</b><ul>${parsed.info.map(w => `<li>${esc(w)}</li>`).join("")}${!b64 ? "<li>El Excel pesa más de 1 MB: se guardan sus datos, pero no una copia del archivo original.</li>" : ""}</ul></div>
        <div class="row" style="align-items:flex-end">
          <div class="fld" style="margin:0;flex:1;min-width:220px"><label for="per">Nombre del periodo del informe</label><input class="inp" id="per" maxlength="80" value="${esc(suggestPeriod(parsed, mAll))}"></div>
          ${other ? `<label class="row muted" style="gap:6px"><input type="checkbox" id="conf"> Sí, es de ${esc(first(p.n))}</label>` : ""}
          <button class="btn pri" id="save">Generar informe</button>
          <button class="btn" id="cancel">Cancelar</button>
        </div>
      </div>`;
    document.getElementById("cancel").addEventListener("click", () => (prev.innerHTML = ""));
    document.getElementById("save").addEventListener("click", async () => {
      const per = document.getElementById("per").value.trim();
      if (!per) { document.getElementById("per").focus(); return; }
      const conf = document.getElementById("conf");
      if (conf && !conf.checked) { alert(`Marca la casilla para confirmar que el Excel es de ${p.n}.`); return; }
      const btn = document.getElementById("save"); btn.disabled = true; btn.textContent = "Guardando…";
      try {
        const res = await api("/api/reports", { method: "POST", body: JSON.stringify({
          mode: st.mode, pid: p.id, period: per, source: parsed.source, file_name: file.name, file_b64: b64, warnings: warns,
          data: { rounds: parsed.rounds, title: parsed.title, fileName: file.name, source: parsed.source, info: parsed.info, sheets: parsed.sheets },
        }) });
        await loadReports(st.mode, true);
        toast("Informe generado y dashboard actualizado");
        location.hash = `#/${st.mode}/r/${res.id}`;
      } catch (e) { if (e.message !== "401") { alert("No se ha podido guardar: " + e.message); btn.disabled = false; btn.textContent = "Generar informe"; } }
    });
  }

  /* ---------- gráficos (SVG) ---------- */
  function niceRange(lo, hi, pad = 0.08) { if (lo === hi) { lo -= 1; hi += 1; } const d = hi - lo; return [lo - d * pad, hi + d * pad]; }
  function roundBars(list) {
    if (!list.length) return "";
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
      const col = r.type === "Práctica" ? "var(--c3)" : r.tp <= 0 ? "var(--good)" : "var(--c2)";
      s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(1.5, Math.abs(y1 - y0))}" rx="3" fill="${col}" opacity=".85"><title>${esc(`${dShort(r.date)} · ${r.event}${r.rnd ? " V" + r.rnd : ""} · ${r.score} (${ftp(r.tp)})`)}</title></rect>`;
      s += `<text x="${x + w / 2}" y="${(r.tp < 0 ? y1 + 12 : y1 - 4)}" text-anchor="middle" style="font-weight:600;fill:var(--fg)">${r.score}</text>`;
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
    const rounds = rep.data.rounds;
    const mAll = E.compute(rounds, "todas"), mT = E.compute(rounds, "torneo"), mP = E.compute(rounds, "practica");
    const m = E.compute(rounds, basis);
    const a = E.analysis(m, { first: first(p.n) });
    const bLabel = basis === "torneo" ? "vueltas de torneo" : basis === "practica" ? "vueltas de práctica" : "todas las vueltas";
    const sub = mode === "ncaa" ? `${p.uni}${p.cls ? " · " + p.cls : ""}` : `${p.cat}${p.by ? " · " + p.by : ""}${p.fed ? " · " + p.fed : ""}`;
    const pi = m.parInfo;
    const L = E.LPGA;
    const bw = m.bw;
    const sec = [];
    sec.push(`<div class="rh"><div class="row">${avatar(p, mode, "lg")}<div><h1>${esc(p.n)}</h1><div class="meta">${esc(sub)} · Informe de estadísticas</div><div class="meta"><b>${esc(rep.period)}</b> · ${esc(dRange(mAll.dateFrom, mAll.dateTo))} · Fuente: ${esc(rep.source || rep.data.source)}</div></div></div>
      <div style="text-align:right"><div class="chip acc">Base: ${m.n} ${esc(bLabel)}</div>${m.n < E.SMALL_N ? `<div style="margin-top:6px"><span class="chip warn">Muestra pequeña</span></div>` : ""}</div></div>`);
    sec.push(`<div class="kpis">
      ${KPI("Score medio", f(m.score, 2), `${fs(m.tp, 2)} sobre el par`)}
      ${KPI("Mejor vuelta", m.best.score, `${ftp(m.best.tp)} · ${esc(m.best.event)}${m.best.rnd ? " V" + m.best.rnd : ""}`)}
      ${KPI("Birdies o mejor / vuelta", f(m.birdies, 2), `${f(m.birdiePct, 1)}% de los hoyos`)}
      ${KPI("Bogeys / vuelta", f(m.bogeys, 2), `${f(m.dbl, 2)} dobles o peor`)}
      ${KPI("Greenes en regulación", f(m.gir, 1) + "%", `${m.girC[0]} de ${m.girC[1]}`)}
      ${KPI("Calles", f(m.fir, 1) + "%", `${m.firC[0]} de ${m.firC[1]}`)}
      ${KPI("Scrambling", f(m.scr, 1) + "%", `${m.scrC[0]} de ${m.scrC[1]}`)}
      ${KPI("Putts / vuelta", f(m.putts, 1), m.threep != null ? `${f(m.threep, 2)} 3-putts` : "")}
    </div>`);
    sec.push(`<h2>Resumen</h2>${a.summary.map(x => `<p>${esc(x)}</p>`).join("")}`);
    sec.push(`<div class="cols3" style="margin-top:12px">
      <div class="box g"><h4>Fortalezas</h4>${a.strengths.length ? `<ul>${a.strengths.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Ninguna estadística por encima de la media LPGA todavía.</p>`}</div>
      <div class="box b"><h4>Áreas de mejora</h4>${a.weaknesses.length ? `<ul>${a.weaknesses.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p class="muted">Ninguna estadística claramente por debajo de la media LPGA.</p>`}</div>
      <div class="box a"><h4>Prioridades de entrenamiento</h4>${a.priorities.length ? `<ol style="margin:4px 0;padding-left:20px">${a.priorities.map(x => `<li>${esc(x)}</li>`).join("")}</ol>` : `<p class="muted">Mantener el nivel actual.</p>`}<p class="muted" style="font-size:11.5px;margin:6px 0 0">Orientativo: sale de comparar sus números con la LPGA y de lo que más mueve su score.</p></div>
    </div>`);
    sec.push(`<h2>Comparación con la LPGA 2026</h2>${lpgaTable(m, ["birdiePct", "bogeys", "gir", "fir", "scr", "putts", "threep", "par3", "par4", "par5", "score"])}<p class="muted" style="font-size:11.5px">Referencia: temporada LPGA 2026 (lpga.com, 18 nov 2026). Es el listón profesional; en golf universitario o júnior lo normal es estar por debajo en varias estadísticas.</p>`);
    sec.push(`<h2>Vuelta a vuelta</h2><div class="chart">${roundBars(m.list)}</div><div class="legend"><span><i style="background:var(--good)"></i>Par o mejor</span><span><i style="background:var(--c2)"></i>Sobre el par</span>${basis === "todas" && mP.n ? `<span><i style="background:var(--c3)"></i>Práctica</span>` : ""}</div>
      <div class="tw" style="margin-top:10px"><table><thead><tr><th>Fecha</th><th>Torneo / campo</th><th>Tipo</th><th class="n">Golpes</th><th class="n">Par</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">Bogeys</th><th class="n">Dobles+</th><th class="n">GIR</th><th class="n">Calles</th><th class="n">Scr.</th><th class="n">Putts</th>${m.sg ? `<th class="n">SG total</th>` : ""}</tr></thead><tbody>
      ${m.list.map(r => `<tr><td>${esc(dShort(r.date))}${r.approx ? "*" : ""}</td><td>${esc(r.event)}${r.rnd ? " · V" + r.rnd : ""}</td><td>${r.type === "Práctica" ? '<span class="chip">Práctica</span>' : "Torneo"}</td><td class="n"><b>${r.score}</b></td><td class="n">${r.par}</td><td class="n">${ftp(r.tp)}</td><td class="n">${r.birdies}</td><td class="n">${r.bogeys}</td><td class="n">${r.dbl}</td><td class="n">${r.gir}</td><td class="n">${f(r.fir, 0)}%</td><td class="n">${f(r.scr, 0)}%</td><td class="n">${r.putts ?? "—"}</td>${m.sg ? `<td class="n">${r.sg ? fs(r.sg.tot, 2) : "—"}</td>` : ""}</tr>`).join("")}
      </tbody></table></div>${m.list.some(r => r.approx) ? `<p class="muted" style="font-size:11.5px">* Fecha aproximada: el Excel solo da las fechas del torneo.</p>` : ""}`);
    sec.push(`<div class="cols"><div><h2>Por tipo de hoyo</h2><div class="chart">${groupBars(["Par 3", "Par 4", "Par 5"], [{ name: first(p.n), col: "var(--c1)", vals: [m.par3, m.par4, m.par5] }], [L.par3.avg, L.par4.avg, L.par5.avg])}</div><div class="legend"><span><i style="background:var(--c1)"></i>${esc(first(p.n))}</span><span><i style="background:var(--fg3)"></i>Media LPGA</span></div>
        <div class="tw"><table><thead><tr><th>Hoyos</th><th class="n">Jugados</th><th class="n">Media</th><th class="n">Birdie o mejor</th><th class="n">Bogey o peor</th></tr></thead><tbody>${[3, 4, 5].map(k => `<tr><td>Par ${k}</td><td class="n">${pi[k].n}</td><td class="n">${f(pi[k].avg, 2)}</td><td class="n">${f(pi[k].birdie, 1)}%</td><td class="n">${f(pi[k].bogey, 1)}%</td></tr>`).join("")}</tbody></table></div></div>
      <div><h2>Greenes y putt</h2><div class="tw"><table><tbody>
        <tr><td>Con green en regulación: birdie o mejor</td><td class="n"><b>${f(m.girBird, 1)}%</b></td></tr>
        <tr><td>Con green en regulación: bogey o peor</td><td class="n"><b>${f(m.girBog, 1)}%</b></td></tr>
        <tr><td>Sin green: salva el par (scrambling)</td><td class="n"><b>${f(m.scr, 1)}%</b></td></tr>
        <tr><td>Sin green: bogey o peor</td><td class="n"><b>${f(m.noGirBog, 1)}%</b></td></tr>
        <tr><td>Putts por green en regulación</td><td class="n"><b>${f(m.puttsGir, 2)}</b></td></tr>
        <tr><td>1-putts por vuelta</td><td class="n"><b>${f(m.onep, 1)}</b></td></tr>
        <tr><td>3-putts por vuelta</td><td class="n"><b>${f(m.threep, 2)}</b></td></tr>
        <tr><td>Bounce back (birdie tras bogey o peor)</td><td class="n"><b>${f(m.bounce, 1)}%</b> <span class="muted">(${m.bounceC[0]}/${m.bounceC[1]})</span></td></tr>
        <tr><td>Ida / vuelta (media sobre el par)</td><td class="n"><b>${fs(m.front, 2)} / ${fs(m.back, 2)}</b></td></tr>
        <tr><td>Penalidades${rep.data.source === "Libro de estadísticas" ? " y recuperaciones" : ""} por vuelta</td><td class="n"><b>${f(m.pen, 2)}</b> <span class="muted">(${m.penT})</span></td></tr>
        <tr><td>Racha más larga sin bogey (hoyos)</td><td class="n"><b>${m.bestRun}</b></td></tr>
      </tbody></table></div></div></div>`);
    if (m.byEvent.length > 1) sec.push(`<h2>Por ${basis === "practica" ? "campo" : "torneo"}</h2><div class="tw"><table><thead><tr><th>${basis === "practica" ? "Campo" : "Torneo"}</th><th>Inicio</th><th class="n">Vueltas</th><th class="n">Score</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">Bogeys</th><th class="n">GIR</th><th class="n">Scr.</th><th class="n">Putts</th></tr></thead><tbody>
      ${m.byEvent.map(e => `<tr><td>${esc(e.event)}</td><td>${esc(dShort(e.date))}</td><td class="n">${e.n}</td><td class="n"><b>${f(e.score, 2)}</b></td><td class="n">${fs(e.tp, 2)}</td><td class="n">${f(e.birdies, 2)}</td><td class="n">${f(e.bogeys, 2)}</td><td class="n">${f(e.gir, 1)}%</td><td class="n">${f(e.scr, 1)}%</td><td class="n">${f(e.putts, 1)}</td></tr>`).join("")}</tbody></table></div>`);
    if (mT.n && mP.n) sec.push(`<h2>Torneo contra práctica</h2><div class="tw"><table><thead><tr><th></th><th class="n">Vueltas</th><th class="n">Score</th><th class="n">+/−</th><th class="n">Birdies</th><th class="n">Bogeys</th><th class="n">GIR</th><th class="n">Calles</th><th class="n">Scr.</th><th class="n">Putts</th>${mT.sg ? `<th class="n">SG total</th>` : ""}</tr></thead><tbody>
      ${[["Torneo", mT], ["Práctica", mP]].map(([l, x]) => `<tr><td><b>${l}</b></td><td class="n">${x.n}</td><td class="n">${f(x.score, 2)}</td><td class="n">${fs(x.tp, 2)}</td><td class="n">${f(x.birdies, 2)}</td><td class="n">${f(x.bogeys, 2)}</td><td class="n">${f(x.gir, 1)}%</td><td class="n">${f(x.fir, 1)}%</td><td class="n">${f(x.scr, 1)}%</td><td class="n">${f(x.putts, 1)}</td>${mT.sg ? `<td class="n">${x.sg ? fs(x.sg.tot, 2) : "—"}</td>` : ""}</tr>`).join("")}</tbody></table></div>
      <p>${mT.tp < mP.tp ? `Juega mejor en torneo que en práctica (${fs(mT.tp - mP.tp, 2)} golpes por vuelta): compite bien.` : mT.tp - mP.tp > 1.5 ? `Pierde ${f(mT.tp - mP.tp, 2)} golpes por vuelta en torneo respecto a la práctica: conviene trabajar la gestión de la presión y la rutina.` : `Su nivel en torneo y en práctica es parecido (${fs(mT.tp - mP.tp, 2)} golpes por vuelta).`}</p>`);
    if (a.drivers.length || a.bw.length) sec.push(`<h2>Qué mueve su score</h2>${a.drivers.length ? `<p>Relación de cada estadística con su score en estas ${m.n} vueltas (r² = parte de la variación del score que se mueve con ella; es una relación, no una causa):</p><ul>${a.drivers.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${a.bw.map(x => `<p>${esc(x)}</p>`).join("")}`);
    if (bw) sec.push(`<div class="tw"><table><thead><tr><th>Mejores contra peores</th><th class="n">${bw.k} mejores</th><th class="n">${bw.k} peores</th><th class="n">Diferencia</th></tr></thead><tbody>
      ${[["Golpes", "score", 2], ["Sobre el par", "tp", 2], ["Birdies", "birdies", 2], ["Bogeys", "bogeys", 2], ["Dobles o peor", "dbl", 2], ["GIR %", "gir", 1], ["Calles %", "fir", 1], ["Scrambling %", "scr", 1], ["Putts", "putts", 1], ["3-putts", "threep", 2], ["Penalidades", "pen", 2]].map(([l, k, d]) => `<tr><td>${l}</td><td class="n">${f(bw.best[k], d)}</td><td class="n">${f(bw.worst[k], d)}</td><td class="n">${bw.best[k] != null && bw.worst[k] != null ? fs(bw.worst[k] - bw.best[k], d) : "—"}</td></tr>`).join("")}
      </tbody></table></div><p class="muted" style="font-size:11.5px">Mejores: ${esc(bw.best.names.join(", "))}. Peores: ${esc(bw.worst.names.join(", "))}.</p>`);
    /* bloques extra según lo que traiga el Excel */
    if (m.sg) sec.push(`<h2>Strokes gained <span class="muted" style="font-weight:500">· referencia «Female Pro Ready» de Circles (0 = esa referencia)</span></h2>
      <div class="cols"><div>${hbars([{ l: "Salida", v: m.sg.ott }, { l: "Aproximaciones", v: m.sg.app }, { l: "Juego corto", v: m.sg.arg }, { l: "Putt", v: m.sg.putt }, { l: "Total", v: m.sg.tot }])}</div>
      <div><p>Media de ${m.sg.n} vueltas. ${(() => { const c = [["la salida", m.sg.ott], ["las aproximaciones", m.sg.app], ["el juego corto", m.sg.arg], ["el putt", m.sg.putt]].filter(x => x[1] != null).sort((x, y) => x[1] - y[1]); return `La categoría que más golpes le cuesta es ${c[0][0]} (${fs(c[0][1], 2)} por vuelta) y la que más le da, ${c[c.length - 1][0]} (${fs(c[c.length - 1][1], 2)}).`; })()}</p>${mT.n && mP.n && mT.sg && mP.sg ? `<p>En torneo: ${fs(mT.sg.tot, 2)} por vuelta; en práctica: ${fs(mP.sg.tot, 2)}.</p>` : ""}</div></div>`);
    if (m.prox) sec.push(`<h2>Distancia al hoyo con green en regulación</h2><p>Primer putt a ${f(m.prox.avg, 1)} pies de media (mediana ${f(m.prox.median, 0)} pies) en ${m.prox.n} greenes en regulación.</p>
      <div class="tw"><table><thead><tr><th>Distancia del primer putt</th><th class="n">Greenes</th><th class="n">1 putt o menos</th><th class="n">3-putts</th><th class="n">Putts de media</th></tr></thead><tbody>${m.prox.bands.map(([l, b]) => `<tr><td>${l}</td><td class="n">${b.n}</td><td class="n">${b.n ? `${b.onePutt} (${f((100 * b.onePutt) / b.n, 0)}%)` : "—"}</td><td class="n">${b.threeP}</td><td class="n">${f(b.avgPutts, 2)}</td></tr>`).join("")}</tbody></table></div>`);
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
    sec.push(`<h2>Datos y comprobaciones</h2><ul>
      <li>Todo se ha recalculado desde el detalle hoyo a hoyo del Excel («${esc(rep.data.fileName || rep.file_name || "")}»); la pestaña de resumen solo se usa para comprobar.</li>
      <li>Vueltas: ${mAll.n} completas (${mT.n} de torneo, ${mP.n} de práctica)${rounds.length > mAll.n ? ` y ${rounds.length - mAll.n} incompleta${rounds.length - mAll.n > 1 ? "s" : ""} que no entra${rounds.length - mAll.n > 1 ? "n" : ""} en las medias` : ""}. Base de este informe: ${esc(bLabel)}.</li>
      ${warns.map(w => `<li>${esc(w)}</li>`).join("")}
      ${a.caveats.map(w => `<li>${esc(w)}</li>`).join("")}</ul>`);
    sec.push(`<div class="foot">Informe generado automáticamente en el área privada de golf-espanolas.pages.dev · ${esc(rep.period)} · subido el ${tsDate(rep.created)}. Estadísticas: calle = salida en calle en pares 4 y 5; GIR = green en par menos dos golpes; scrambling = par o mejor tras fallar el green.</div>`);
    return sec.join("");
  }
  function renderReport(id) {
    const m = st.mode, rep = (st.reports[m] || []).find(r => r.id === id);
    if (!rep) { $app.innerHTML = shell("list", `<section class="card glass"><p>Ese informe no existe o se ha eliminado.</p><a class="btn" href="#/${m}">Volver</a></section>`); bindShell(); return; }
    const p = pById(m, rep.pid) || { id: rep.pid, n: rep.pid, uni: "", cat: "", col: "#0a6b76" };
    const has = { torneo: E.compute(rep.data.rounds, "torneo").n, practica: E.compute(rep.data.rounds, "practica").n };
    const basis = st.repBasis && (st.repBasis === "todas" || has[st.repBasis]) ? st.repBasis : E.basisFor(rep.data.rounds);
    document.title = `${p.n} · ${rep.period}`;
    const opts = [["torneo", "Torneo"], ["practica", "Práctica"], ["todas", "Todas"]].filter(([k]) => k === "todas" || has[k]);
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
        ${both.map(x => `<tr><td>${esc(x.p.n)}</td><td class="n">${x.t.n}</td><td class="n">${x.pr.n}</td><td class="n">${fs(x.t.tp, 2)}</td><td class="n">${fs(x.pr.tp, 2)}</td><td class="n"><b style="color:${x.t.tp <= x.pr.tp ? "var(--good)" : "var(--bad)"}">${fs(x.t.tp - x.pr.tp, 2)}</b></td><td class="n">${f(x.t.gir, 1)}%</td><td class="n">${f(x.pr.gir, 1)}%</td></tr>`).join("")}</tbody></table></div><p class="muted" style="font-size:12px">Diferencia negativa (verde): juega mejor en torneo que en práctica.</p></section>` : ""}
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

  /* ---------- rutas ---------- */
  async function route(force) {
    const h = location.hash || "#/ncaa";
    if (!force && h === st.lastRoute) return;
    st.lastRoute = h;
    if (!st.authed) {
      try { await api("/api/me"); st.authed = true; } catch (e) { if (e.message !== "401") renderLogin(e.message === "Failed to fetch" ? "No hay conexión con el servidor." : ""); return; }
    }
    const [, mode, sub, id] = h.split("/");
    const selPage = sub === "sel" || sub === "comb";
    st.mode = mode === "nac" ? "nac" : "ncaa";
    if (selPage) st.selPool = mode === "all" ? "all" : st.mode;
    window.scrollTo(0, 0);
    try { if (selPage && st.selPool === "all") await Promise.all([loadReports("ncaa"), loadReports("nac")]); else await loadReports(st.mode); } catch (e) { if (e.message !== "401") { $app.innerHTML = shell("list", `<section class="card glass"><div class="badbox">No se han podido cargar los informes: ${esc(e.message)}</div></section>`); bindShell(); } return; }
    document.title = `Área privada · ${MODES[st.mode].t}`;
    if (sub === "p" && id) return renderPlayer(id);
    if (sub === "r" && id) return renderReport(id);
    if (sub === "dash") return renderDash();
    if (selPage && SEL) { document.title = `Área privada · Selección`; return sub === "sel" ? SEL.renderExplore(st.selPool, $app, shell, bindShell) : SEL.renderCombos(st.selPool, $app, shell, bindShell); }
    return renderList();
  }
  window.addEventListener("hashchange", () => route());
  route(true);
})();
