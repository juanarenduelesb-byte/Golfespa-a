/* Área privada · Expediciones del Comité Femenino (solo Nacional).
   Viajes con la Federación a torneos individuales: Internacional de Portugal, Copa de S.M. La Reina e Internacional
   de Francia Junior, y cualquier otro torneo del calendario que se añada.
   - Lo fijo (fechas, sedes, ediciones anteriores) sale de fuentes públicas: noticias de la RFEG y calendario 2027 de la EGA.
   - Lo que se planifica (convocadas, equipo técnico, viaje, notas) se guarda en el servidor, detrás del inicio de sesión,
     con el mismo almacén del panel del entrenador (/api/coach, claves «exp|…»). */
(function (G) {
  "use strict";
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const MESL = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const day = iso => new Date(iso + "T12:00:00");
  const fd = (a, b) => {
    const A = day(a), B = day(b || a);
    if (!b || a === b) return `${A.getDate()} ${MESL[A.getMonth()]} ${A.getFullYear()}`;
    return A.getMonth() === B.getMonth() ? `${A.getDate()}–${B.getDate()} ${MESL[B.getMonth()]} ${B.getFullYear()}`
      : `${A.getDate()} ${MESL[A.getMonth()]} – ${B.getDate()} ${MESL[B.getMonth()]} ${B.getFullYear()}`;
  };
  const daysTo = iso => { const t = new Date(); t.setHours(12, 0, 0, 0); return Math.round((day(iso) - t) / 864e5); };
  const posTxt = p => { const s = String(p || ""); return /^\d+$/.test(s) ? s + ".ª" : s; };
  const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean);

  /* ---------- ediciones y datos fijos (fuentes públicas) ---------- */
  const SEED = [
    {
      id: "por", cal: "por27", n: "Internacional de Portugal Femenino", short: "Portugal",
      about: "El primer gran torneo del año fuera de España. Absoluto, individual.",
      fmt: "72 hoyos stroke play. Corte después de 54 hoyos: siguen las 40 primeras y empates.",
      hist: [{
        y: 2026, a: "2026-01-28", b: "2026-01-31", loc: "Penina Golf Resort · Algarve (Portugal)", ev: "por26",
        players: ["Adriana García Terol", "Nagore Martínez", "Liz Hao", "Amanda Revuelta", "Aroa González", "Daniela Montolio", "Cristina García", "Chanya Huaysan", "Ángela Revuelta", "Carolina Pérez-Tasso", "Carlota López", "Marta Muñoz", "María Carlón", "Martina Navarro"],
        staff: [], win: "Louise Uma Landgraf (Francia)", best: "Ángela Revuelta, 5.ª a seis golpes de la ganadora",
        src: [["RFEG · Catorce españolas en el Algarve", "https://rfegolf.es/noticia/el_internacional_de_portugal_femenino_lleva_al_algarve_a_catorce_espanolas.html?id=159750"],
              ["RFEG · Microsite del torneo", "https://rfegolf.es/CompetenciaPaginas/CompetitionMicrosite.aspx?CompId=16099"]],
      }],
    },
    {
      id: "reina", cal: "reina27", n: "Copa de S.M. La Reina", short: "Copa de la Reina",
      about: "El Internacional de España Amateur Femenino. Se juega en casa, pero el Comité prepara a las suyas con una concentración en el campo y subvenciona a 6 jugadoras.",
      fmt: "Seis días: 36 hoyos stroke play y, con corte, match play hasta la final. Puntúa para el Ranking Girl.",
      rule: "Circular 56/2026: el Comité Femenino selecciona a 6 jugadoras subvencionadas.",
      hist: [{
        y: 2026, a: "2026-03-03", b: "2026-03-08", loc: "La Reserva Club Sotogrande · Cádiz", ev: "reina",
        players: ["Nagore Martínez", "Adriana García Terol", "Carolina Pérez-Tasso", "Amanda Revuelta"],
        playersNote: "Concentración preparatoria en La Reserva el 21 y 22 de febrero (Aroa González, baja por lesión). En el torneo jugaron 29 españolas.",
        staff: [["Técnico", "Marcelo Prieto"], ["Presidenta del Comité Femenino", "Covadonga Basagoiti"]],
        win: "Sarah Skovgaard Bils (Dinamarca), 1 up en la final ante Elizabeth Wilson", best: "Nueve españolas pasaron al match play",
        src: [["RFEG · Concentración en La Reserva", "https://rfegolf.es/noticia/el_ctaf_prepara_la_copa_de_sm_la_reina_con_una_concentracion_en_la_reserva_.html?id=159880"],
              ["RFEG · Nueve españolas en el cuadro", "https://rfegolf.es/noticia/nueve-espanolas-se-adentran-en-el-cuadro-de-juego-de-la-copa-s-m-la-reina-2026"]],
      }],
    },
    {
      id: "fra", cal: "fra27", n: "Internacional de Francia Junior · Copa Esmond", short: "Francia",
      about: "Uno de los torneos más veteranos del calendario femenino, en Saint-Cloud (París). Para jóvenes.",
      fmt: "2 vueltas stroke play; las 64 primeras pasan al match play.",
      hist: [{
        y: 2026, a: "2026-04-01", b: "2026-04-06", loc: "Golf de Saint-Cloud · París (Francia)", ev: "fra21",
        players: ["Nagore Martínez", "Adriana García Terol", "Carolina Pérez-Tasso", "Daniela Montolio", "Carlota Carmona", "Carlota López", "Marta Muñoz", "Amanda Revuelta", "Ángela Revuelta", "Liz Hao", "Blanca Gómez-Balboa", "Gabriela Rincón de la Torre", "Pilar Montells", "Rut Díaz", "Chanya Huaysan", "Ioana García", "María Carlón", "Cristina García", "Luna Isabella Valencia", "Beatriz Sueiro"],
        staff: [["Capitana", "Irene Rollán"], ["Técnico", "Álvaro Salto"]],
        win: "Benedicte Brent-Petersen (Dinamarca), 7&6 en la final", best: "Amanda Revuelta, semifinalista (perdió 2/1 ante Natalia Aparicio)",
        src: [["RFEG · Veinte españolas en Saint-Cloud", "https://rfegolf.es/noticia/espana-acude-con-veinte-bazas-a-una-nueva-entrega-del-internacional-de-francia-junior-femenino"],
              ["RFEG · Amanda Revuelta, en semifinales", "https://rfegolf.es/noticia/amanda-revuelta-cae-a-un-paso-de-la-final-en-el-internacional-de-francia-junior"]],
      }],
    },
  ];
  const SRC27 = ["Calendario 2027 de la EGA", "https://www.ega-golf.ch/events/calendar/planner/2027/list/pdf"];
  const ESTADOS = [["plan", "En preparación"], ["conv", "Convocatoria hecha"], ["cerr", "Viaje cerrado"]];

  G.ExpedPage = function ({ J, esc, avatar, api, toast, subnav }) {
    const st = { plans: null, list: [], busy: false };
    const CAL = J.cal || [], NAC = J.nac || [], RK = (J.rk && J.rk.by) || {};
    const byId = {}; NAC.forEach(p => (byId[p.id] = p));
    const calOf = id => CAL.find(e => e.id === id);
    const all = () => SEED.map(s => ({ ...s, next: calOf(s.cal) })).concat(st.list.filter(id => !SEED.some(s => s.cal === id)).map(id => {
      const e = calOf(id); return e ? { id: id, cal: id, n: e.n.replace(/ 20\d\d$/, ""), short: e.n.replace(/ 20\d\d.*$/, ""), about: "", fmt: "", hist: [], next: e, custom: true } : null;
    }).filter(Boolean));
    const key = x => "exp|" + x.id;
    const plan = x => (st.plans && st.plans[key(x)]) || {};

    async function load(force) {
      if (st.plans && !force) return;
      const j = await api("/api/coach?ev=exp");
      st.plans = {}; (j.items || []).forEach(it => (st.plans[it.k] = Object.assign({ _upd: it.updated }, it.data)));
      st.list = (st.plans["exp|_list"] && st.plans["exp|_list"].ids) || [];
    }
    async function save(k, data) {
      const clean = Object.assign({}, data); delete clean._upd;
      const r = await api("/api/coach/" + encodeURIComponent(k), { method: "PUT", body: JSON.stringify(clean) });
      st.plans[k] = Object.assign({ _upd: r.updated }, clean);
    }

    /* quién es quién: nombre de la noticia → jugadora seguida (si lo es) */
    function match(name) {
      const w = norm(name); if (w.length < 2) return null;
      return NAC.find(p => { const q = norm(p.n); return q[0] === w[0] && w.slice(1).every(x => q.includes(x)); }) || null;
    }
    const ncaaOf = name => { const w = norm(name); return (J.ncaa || []).some(p => { const q = norm(p.n); return q[0] === w[0] && w.slice(1).every(x => q.includes(x)); }); };
    const rkTxt = id => RK[id] ? `${RK[id][0]}.º Ranking Girl · ${RK[id][1]} pts` : "";
    const resOf = (id, ev) => { const r = J.pos && J.pos[id] && J.pos[id][ev]; return r ? r : null; };

    /* ---------- portada ---------- */
    function overview($app, shell, bindShell) {
      const X = all();
      const nextX = X.filter(x => x.next && daysTo(x.next.b) >= 0).sort((a, b) => a.next.a.localeCompare(b.next.a))[0];
      const cards = X.map(x => {
        const P = plan(x), e = x.next, d = e ? daysTo(e.a) : null, nConv = (P.conv || []).length;
        const est = ESTADOS.find(s => s[0] === (P.est || "plan"))[1];
        const h = x.hist[0];
        return `<a class="xp card glass${x === nextX ? " next" : ""}" href="#/nac/exp/${esc(x.id)}">
          <div class="xp-top"><div><div class="eyebrow">${esc(x.short)}</div><h3>${esc(x.n)}</h3></div>${e ? `<span class="xp-d"><b>${d > 0 ? d : 0}</b><small>${d > 0 ? "días" : "en juego"}</small></span>` : ""}</div>
          <div class="muted">${e ? `${esc(fd(e.a, e.b))} · ${esc(e.loc)}` : "Fecha 2027 aún no publicada"}</div>
          <div class="xp-chips"><span class="st st-${esc(P.est || "plan")}">${esc(est)}</span><span>${nConv ? `${nConv} convocada${nConv > 1 ? "s" : ""}` : "Sin convocadas todavía"}</span>${(P.staff && (P.staff.cap || P.staff.tec)) ? `<span>${esc([P.staff.cap, P.staff.tec].filter(Boolean).join(" · "))}</span>` : ""}</div>
          ${nConv ? `<div class="xp-av">${(P.conv || []).slice(0, 8).map(c => byId[c.id] ? avatar(byId[c.id], "nac", "xs") : "").join("")}${nConv > 8 ? `<span class="muted">+${nConv - 8}</span>` : ""}</div>` : ""}
          ${h ? `<div class="xp-last"><span class="muted">${h.y}:</span> ${h.playersNote ? `concentración con ${h.players.length}` : `${h.players.length} españolas`} · ${esc(h.best)}</div>` : ""}
        </a>`;
      }).join("");
      const opts = CAL.filter(e => (e.k === "int" || e.k === "rfeg") && !X.some(x => x.cal === e.id) && daysTo(e.b) >= 0)
        .map(e => `<option value="${esc(e.id)}">${esc(e.n)} · ${esc(fd(e.a, e.b))}</option>`).join("");
      $app.innerHTML = shell("com", `${subnav("exp")}
        <section class="card glass">
          <div class="eyebrow">Comité Femenino · Nacional</div><h2>Expediciones</h2>
          <div class="muted">Viajes con la Federación a torneos individuales. Prepara cada uno aquí: convocadas, equipo técnico y viaje. Debajo de cada torneo están las ediciones anteriores con los resultados de las españolas.</div>
          ${nextX ? `<div class="kpis" style="margin-top:16px"><div class="kpi"><div class="l">Próxima</div><div class="v sm">${esc(nextX.short)}</div><div class="s">${esc(fd(nextX.next.a, nextX.next.b))}</div></div>
            <div class="kpi"><div class="l">Expediciones 2027</div><div class="v">${X.length}</div><div class="s">${X.filter(x => (plan(x).conv || []).length).length} con convocadas</div></div></div>` : ""}
        </section>
        <div class="xp-grid">${cards}</div>
        ${opts ? `<section class="card glass"><h3>Añadir otra expedición <small>cualquier torneo del calendario 2027</small></h3>
          <div class="row" style="gap:10px;flex-wrap:wrap"><select id="xp-add" class="inp" style="flex:1;min-width:220px"><option value="">Elige un torneo…</option>${opts}</select><button class="btn" id="xp-addb">Añadir</button></div></section>` : ""}`);
      bindShell();
      const b = document.getElementById("xp-addb");
      if (b) b.addEventListener("click", async () => {
        const v = document.getElementById("xp-add").value; if (!v) return;
        b.disabled = true;
        try { const ids = st.list.concat(v); await save("exp|_list", { ids }); st.list = ids; location.hash = "#/nac/exp/" + v; }
        catch (e) { if (e.message !== "401") toast("No se ha podido añadir: " + e.message, 4000); b.disabled = false; }
      });
    }

    /* ---------- una expedición ---------- */
    function detail(x, $app, shell, bindShell) {
      const P = JSON.parse(JSON.stringify(plan(x)));
      P.conv = P.conv || []; P.staff = P.staff || {}; P.viaje = P.viaje || {}; P.est = P.est || "plan";
      const e = x.next, d = e ? daysTo(e.a) : null;
      let dirty = false;

      const convRows = () => P.conv.map((c, i) => {
        const p = byId[c.id]; if (!p) return "";
        const last = x.hist[0] && resOf(p.id, x.hist[0].ev);
        return `<li><span class="row" style="gap:10px;min-width:0">${avatar(p, "nac", "xs")}<span style="min-width:0"><a class="hl" href="#/nac/p/${esc(p.id)}">${esc(p.n)}</a>
          <small class="muted">${esc([p.cat, p.by, rkTxt(p.id), last && last.p ? `${x.hist[0].y}: ${posTxt(last.p)}` : ""].filter(Boolean).join(" · "))}</small></span></span>
          <label class="sub"><input type="checkbox" data-sub="${i}" ${c.sub ? "checked" : ""}> Subvencionada</label>
          <button class="icon-btn sm" data-del="${i}" aria-label="Quitar a ${esc(p.n)}" title="Quitar">×</button></li>`;
      }).join("");
      /* candidatas: nacionales no convocadas, primero las del Ranking Girl */
      const cand = () => NAC.filter(p => !P.conv.some(c => c.id === p.id)).sort((a, b) => {
        const ra = RK[a.id] ? parseInt(String(RK[a.id][0]).replace("T", "")) : 999, rb = RK[b.id] ? parseInt(String(RK[b.id][0]).replace("T", "")) : 999;
        return ra - rb || a.n.localeCompare(b.n, "es");
      });
      const field = (grp, k, label, ph) => `<label class="fld"><span>${label}</span><input class="inp" data-f="${grp}.${k}" value="${esc((P[grp] || {})[k] || "")}" placeholder="${esc(ph || "")}"></label>`;

      const hist = x.hist.map(h => {
        const rows = h.players.map(n => {
          const p = match(n), r = p ? resOf(p.id, h.ev) : null;
          return `<tr><td>${p ? `<span class="row" style="gap:8px">${avatar(p, "nac", "xs")}<a class="hl" href="#/nac/p/${esc(p.id)}">${esc(p.n)}</a></span>` : `<span class="muted">${esc(n)}</span>`}</td>
            <td class="n">${r && r.p ? `<b>${esc(posTxt(r.p))}</b>` : `<span class="muted">—</span>`}</td><td class="muted" style="font-size:12px">${r ? esc(r.m || r.n || "") : p ? "" : ncaaOf(n) ? "Ahora en la NCAA" : "No la seguimos en Nacional"}</td></tr>`;
        }).join("");
        return `<section class="card glass"><h3>Edición ${h.y} <small>${esc(fd(h.a, h.b))} · ${esc(h.loc)}</small></h3>
          <div class="xp-facts">
            <div><span>Ganadora</span><b>${esc(h.win)}</b></div>
            <div><span>Mejor española</span><b>${esc(h.best)}</b></div>
            ${h.staff.length ? h.staff.map(s => `<div><span>${esc(s[0])}</span><b>${esc(s[1])}</b></div>`).join("") : ""}
          </div>
          ${h.playersNote ? `<p class="muted" style="font-size:13px">${esc(h.playersNote)}</p>` : ""}
          <div class="tw"><table class="tbl"><thead><tr><th>${h.playersNote ? "Convocadas" : `Españolas (${h.players.length})`}</th><th class="n">Puesto</th><th>Detalle</th></tr></thead><tbody>${rows}</tbody></table></div>
          <p class="muted" style="font-size:11.5px;margin-top:8px">Puestos de los resultados que ya recoge la web (WAGR y Federación). Fuentes: ${h.src.map(s => `<a href="${esc(s[1])}" target="_blank" rel="noopener">${esc(s[0])}</a>`).join(" · ")}</p></section>`;
      }).join("");

      function paint() {
        $app.innerHTML = shell("com", `${subnav("exp")}
          <a class="btn sm" href="#/nac/exp" style="margin-bottom:14px">← Expediciones</a>
          <section class="card glass xp-head">
            <div class="row" style="justify-content:space-between;gap:16px;flex-wrap:wrap;align-items:flex-start">
              <div style="min-width:0"><div class="eyebrow">Expedición ${e ? day(e.a).getFullYear() : ""}</div><h2>${esc(x.n)}</h2>
                <div class="muted">${e ? `${esc(fd(e.a, e.b))} · ${esc(e.loc)}` : "Fecha 2027 aún no publicada"}</div></div>
              ${e ? `<span class="xp-d big"><b>${d > 0 ? d : 0}</b><small>${d > 0 ? "días" : d >= -6 ? "en juego" : "jugado"}</small></span>` : ""}
            </div>
            ${x.about ? `<p style="margin:12px 0 0">${esc(x.about)}</p>` : ""}
            ${x.fmt ? `<p class="muted" style="margin:6px 0 0;font-size:13px"><b>Formato:</b> ${esc(x.fmt)}</p>` : ""}
            ${x.rule ? `<p class="muted" style="margin:6px 0 0;font-size:13px"><b>Federación:</b> ${esc(x.rule)}</p>` : ""}
            ${e && !x.custom ? `<p class="muted" style="margin:6px 0 0;font-size:11.5px">Fechas: <a href="${SRC27[1]}" target="_blank" rel="noopener">${SRC27[0]}</a>.</p>` : ""}
          </section>
          <section class="card glass">
            <div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><h3 style="margin:0">Convocatoria ${e ? day(e.a).getFullYear() : ""}</h3>
              <div class="seg xp-est" role="group" aria-label="Estado">${ESTADOS.map(s => `<button data-est="${s[0]}" aria-pressed="${P.est === s[0]}">${s[1]}</button>`).join("")}</div></div>
            <ul class="xp-conv">${convRows() || `<li class="muted" style="justify-content:flex-start">Nadie convocada todavía. Añade jugadoras abajo: salen primero las del Ranking Girl.</li>`}</ul>
            <div class="row" style="gap:10px;flex-wrap:wrap;margin-top:10px">
              <select class="inp" id="xp-pl" style="flex:1;min-width:220px"><option value="">Añadir jugadora…</option>${cand().map(p => `<option value="${esc(p.id)}">${esc(p.n)}${RK[p.id] ? ` · ${esc(RK[p.id][0])}.º ranking` : ""}${p.by ? ` · ${p.by}` : ""}</option>`).join("")}</select>
              <button class="btn" id="xp-plb">Añadir</button></div>
            ${J.rk ? `<p class="muted" style="font-size:11.5px;margin-top:8px">Puestos del ${esc(J.rk.t)} (${esc(J.rk.d)}).</p>` : ""}
          </section>
          <section class="card glass"><h3>Equipo técnico</h3><div class="xp-form">
            ${field("staff", "cap", "Capitana", "Nombre")}${field("staff", "tec", "Técnico", "Nombre")}${field("staff", "del", "Delegada / acompañante", "Nombre")}</div></section>
          <section class="card glass"><h3>Viaje</h3><div class="xp-form">
            ${field("viaje", "ida", "Ida", "Fecha, hora y punto de salida")}${field("viaje", "vuelta", "Vuelta", "Fecha y hora")}
            ${field("viaje", "vuelos", "Vuelos / tren", "Compañía, número, localizador")}${field("viaje", "aloj", "Alojamiento", "Hotel y dirección")}
            ${field("viaje", "trans", "Transporte allí", "Coche, furgoneta, transfer…")}${field("viaje", "pract", "Vuelta de prácticas", "Día y hora")}</div>
            <label class="fld" style="margin-top:10px"><span>Notas</span><textarea class="inp" data-f="notas" rows="4" placeholder="Material, horarios de salida, contacto del club, presupuesto…">${esc(P.notas || "")}</textarea></label>
          </section>
          <div class="xp-save glass"><span class="muted" id="xp-st">${P._upd ? "Guardado el " + new Date(P._upd).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Sin guardar todavía"}</span>
            ${x.custom ? `<button class="btn sm ghost" id="xp-rm">Quitar expedición</button>` : ""}<button class="btn" id="xp-save">Guardar</button></div>
          ${hist || (x.custom ? "" : "")}`);
        bindShell(); bind();
      }
      const mark = () => { dirty = true; const s = document.getElementById("xp-st"); if (s) s.textContent = "Cambios sin guardar"; };
      function bind() {
        $app.querySelectorAll("[data-est]").forEach(b => b.addEventListener("click", () => { P.est = b.dataset.est; mark(); keep(); }));
        $app.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => { P.conv.splice(+b.dataset.del, 1); mark(); keep(); }));
        $app.querySelectorAll("[data-sub]").forEach(b => b.addEventListener("change", () => { P.conv[+b.dataset.sub].sub = b.checked; mark(); }));
        $app.querySelectorAll("[data-f]").forEach(i => i.addEventListener("input", () => {
          const [g, k] = i.dataset.f.split("."); if (k) P[g][k] = i.value; else P[g] = i.value; mark();
        }));
        document.getElementById("xp-plb").addEventListener("click", () => { const v = document.getElementById("xp-pl").value; if (!v) return; P.conv.push({ id: v }); mark(); keep(); });
        document.getElementById("xp-save").addEventListener("click", doSave);
        const rm = document.getElementById("xp-rm");
        if (rm) rm.addEventListener("click", async () => {
          if (!confirm("¿Quitar esta expedición de la lista? Lo apuntado se borra.")) return;
          try { const ids = st.list.filter(i => i !== x.id); await save("exp|_list", { ids }); st.list = ids; await api("/api/coach/" + encodeURIComponent(key(x)), { method: "DELETE" }); delete st.plans[key(x)]; location.hash = "#/nac/exp"; }
          catch (er) { if (er.message !== "401") toast("No se ha podido quitar: " + er.message, 4000); }
        });
      }
      const keep = () => { const y = scrollY; paint(); scrollTo(0, y); };
      async function doSave() {
        const b = document.getElementById("xp-save"); b.disabled = true; b.textContent = "Guardando…";
        try { P.conv = P.conv.filter(c => byId[c.id]); await save(key(x), P); P._upd = st.plans[key(x)]._upd; dirty = false; toast("Expedición guardada"); keep(); }
        catch (er) { if (er.message !== "401") toast("No se ha podido guardar: " + er.message, 4000); b.disabled = false; b.textContent = "Guardar"; }
      }
      window.onbeforeunload = () => (dirty ? "" : undefined);
      const off = () => { if (!location.hash.startsWith("#/nac/exp/" + x.id)) { window.onbeforeunload = null; window.removeEventListener("hashchange", off); } };
      window.addEventListener("hashchange", off);
      paint();
    }

    async function render(id, $app, shell, bindShell) {
      try { await load(); }
      catch (e) { if (e.message === "401") return; $app.innerHTML = shell("com", `${subnav("exp")}<section class="card glass"><div class="badbox">No se han podido cargar las expediciones: ${esc(e.message)}</div></section>`); bindShell(); return; }
      const x = id && all().find(v => v.id === id);
      return x ? detail(x, $app, shell, bindShell) : overview($app, shell, bindShell);
    }
    return { render };
  };
})(window);
