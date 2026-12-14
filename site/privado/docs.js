/* Área privada · Circulares y reglamentos (Nacional).
   - Circulares de la RFEG: las encuentra sola la actualización diaria (auto.js → J.circ) y se agrupan por torneo.
   - Reglamentos de autonómicos e internacionales: enlaces públicos conocidos (con su año) y lo que se suba a mano.
   - Lo subido a mano se guarda en el servidor (tabla docs), detrás del inicio de sesión. */
(function (G) {
  "use strict";
  /* orden en pantalla: lo que pidió el Comité, luego internacionales, normas y el resto */
  const GROUPS = [
    { id: "rk", t: "Ranking Girl", s: "Rankings nacionales absoluto y sub-18 femeninos" },
    { id: "cand", t: "Copa de Andalucía", s: "La organiza la Federación Andaluza (RFGA): su reglamento no sale en las circulares de la RFEG" },
    { id: "reina", t: "Copa de S.M. La Reina", s: "Internacional de España Amateur Femenino" },
    { id: "sub18", t: "Campeonato de España Sub-18", s: "Nacional individual sub-18 femenino" },
    { id: "ccat", t: "Copa de Cataluña", s: "La organiza la Federació Catalana (FCGolf): su reglamento no sale en las circulares de la RFEG" },
    { id: "abs", t: "Campeonato de España Absoluto", s: "Nacional individual amateur femenino · Memorial Emma Villacieros" },
    { id: "isp", t: "Internacional de España Stroke Play", s: "Primera prueba del Ranking Girl de cada temporada" },
    { id: "int_por", t: "Internacional de Portugal", s: "Portuguese International Ladies Amateur · Federação Portuguesa de Golfe", intl: 1 },
    { id: "int_fra", t: "Internacional de Francia Junior · Copa Esmond", s: "Internationaux de France U21 Filles · ffgolf", intl: 1 },
    { id: "int_otros", t: "Otros internacionales", s: "Reglamentos que se suban a mano", intl: 1 },
    { id: "norm", t: "Normas del Comité Femenino", s: "Código de conducta, prácticas, material…" },
    { id: "fem", t: "Otras circulares femeninas", s: "Senior, mid-amateur, pitch & putt, interclubes…", fold: 1 },
  ];
  /* Reglamentos públicos encontrados (se marcan con su año: cuando salga el nuevo, súbelo o se añade) */
  const REFS = [
    { g: "rk", t: "Rankings Nacionales Femeninos, Subvenciones y Sistema de Selección CTAF 2026", y: 2025, url: "https://rfegolf.es/ArtculosDocumento/CIRCULARES/Circulares%202025/cir6525.pdf", src: "Circular 65/2025", circ: 1 },
    { g: "cand", t: "Criterios de corte · Copa de Andalucía Femenina 2026", y: 2026, url: "https://nextcaddy.com/uploads/competiciones/pdf/2747936706_corte_copa_andalucia_femenina.pdf", src: "RFGA · NextCaddy" },
    { g: "ccat", t: "Circular 20/2025 · Copa Catalunya Femenina 2025 (Golf Lleida)", y: 2025, url: "https://www.catgolf.com/pdf/notes/circular-425/circular-es.pdf", src: "FCGolf" },
    { g: "reina", t: "Spanish International Ladies' Amateur Championship 2026 · información en inglés", y: 2026, url: "https://rfegolf.es/ArtculosDocumento/COMPETICIONES/Torneos%202026/Torneos%20femeninos%202026/Copa%20SM%20La%20Reina%202026/Copa%20de%20la%20Reina%202025%20Eng.pdf", src: "RFEG" },
    { g: "int_por", t: "95th Portuguese International Ladies Amateur 2025 · Terms of Competition", y: 2025, url: "https://competicoes.fpg.pt/wp-content/uploads/2024/09/Termos_Comp_Int_Ladies_Amateur_25_v2.pdf", src: "FPG" },
    { g: "int_por", t: "96th Portuguese International Ladies Amateur 2026 · lista final de inscritas", y: 2026, url: "https://competicoes.fpg.pt/wp-content/uploads/2025/09/Entry-List_Ladies_19.pdf", src: "FPG" },
    { g: "int_fra", t: "Règlement · Internationaux de France U21 Filles – Trophée Esmond (2025)", y: 2025, url: "https://cpi.ffgolf.org/en/reglement/reglement_epreuve_Internationaux_de_France_U21_Filles_-_ESMOND_13012025.pdf", src: "ffgolf" },
    { g: "int_fra", t: "Trophée Esmond 2025 · reglas locales", y: 2025, url: "https://ffgolf.org/content/download/80105/file/Troph%C3%A9e%20Esmond%202025%20-%20Local%20Rules.pdf", src: "ffgolf" },
  ];
  const MAXB = 10 * 1024 * 1024;
  /* torneo del calendario de cada apartado (para poner la próxima edición) y si puntúa para el Ranking Girl */
  const CAL = { cand: "cand", reina: "reina", sub18: "sub18_", ccat: "ccat", abs: "abs", isp: "isp", int_por: "por", int_fra: "esm" };
  const RKG = ["cand", "reina", "sub18", "ccat", "abs", "isp"];
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  /* títulos de la RFEG: muchos vienen en mayúsculas o con «De», «Y»… en mayúscula */
  const KEEP = /^(RFEG|WAGR|WWAGR|CTAF|RFGA|FCGOLF|FPG|LET|S\.M\.?|ISP|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|U21|U18)$/i;
  const SMALL = /^(de|del|la|las|el|los|y|e|en|para|por|a|al|con|o|sobre)$/i;
  function nice(t) {
    t = String(t || "").replace(/[“”]/g, m => (m === "“" ? "«" : "»")).replace(/"([^"]+)"/g, "«$1»").replace(/\s+/g, " ").trim();
    const letters = t.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü]/g, ""), up = letters.replace(/[^A-ZÁÉÍÓÚÑÜ]/g, "").length;
    const caps = (t.match(/(^|\s)(De|Del|La|Las|El|Los|Y|En|Para|Por|Con)\s/g) || []).length;
    if (up / Math.max(1, letters.length) < 0.6 && !caps) return t;
    return t.split(" ").map((w, i) => w.replace(/^([«(]?)(.+?)([»),.:]*)$/, (m, a, x, b) => {
      if (KEEP.test(x)) return a + x.toUpperCase() + b;
      if (/^(sub|u)-?\d+$/i.test(x)) return a + "Sub-" + x.replace(/\D/g, "") + b;
      if (/\d/.test(x) && /^[0-9ºª.,/-]+[a-zªº]*$/i.test(x)) return a + x.toLowerCase() + b;
      const l = x.toLowerCase();
      if (i > 0 && SMALL.test(l) && !a) return a + l + b;
      return a + l.charAt(0).toUpperCase() + l.slice(1) + b;
    })).join(" ").replace(/S\.M\. la /g, "S.M. La ");
  }

  G.DocsPage = function ({ J, esc, api, toast, subnav }) {
    const st = { docs: null, q: "", open: {} };
    const CIRC = J.circ || [];
    async function load(force) { if (st.docs && !force) return; const j = await api("/api/docs"); st.docs = (j.docs || []).filter(d => d.g !== "foto"); }
    const fmtD = t => { const d = new Date(t * 1000); return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }); };
    const kb = n => n > 1e6 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
    const match = (...xs) => !st.q || xs.join(" ").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(st.q);

    function items(g) {
      const c = CIRC.filter(x => x.g === g.id && match(x.n, x.t, x.s)).map(x => ({ k: "c", y: x.y, n: x.n, t: nice(x.t), s: x.s, url: x.url, src: "RFEG" }));
      const r = REFS.filter(x => x.g === g.id && match(x.t, x.src) && !(x.circ && CIRC.some(c => c.n === x.src))).map(x => x.circ ? { k: "c", y: x.y, n: x.src, t: x.t, url: x.url } : { k: "r", y: x.y, t: x.t, url: x.url, src: x.src });
      /* las pruebas del Ranking Girl que organizan las autonómicas: su puntuación y condiciones van en la circular de Rankings de la RFEG */
      if (g.id === "cand" || g.id === "ccat") {
        const rk = CIRC.filter(x => x.g === "rk").sort((a, b) => b.y - a.y || b.k - a.k)[0];
        if (rk && match(rk.n, rk.t, g.t)) r.push({ k: "c", y: rk.y, n: rk.n, t: nice(rk.t), s: `Puntuación de la ${g.t} para el Ranking Girl y criterios de selección`, url: rk.url });
      }
      const u = (st.docs || []).filter(d => d.g === g.id && match(d.title, d.note || "", d.file_name || "")).map(d => ({ k: "u", y: 9999, id: d.id, t: d.title, s: d.note, url: d.file_name ? `/api/docs/${d.id}/file` : d.url, file: !!d.file_name, size: d.size, created: d.created }));
      return u.concat(c, r).sort((a, b) => b.y - a.y);
    }
    function row(x) {
      const tag = x.k === "u" ? `<span class="dc-tag up">Subido</span>` : x.k === "c" ? `<span class="dc-tag">${esc(x.n)}</span>` : `<span class="dc-tag ext">${esc(x.src)} · ${x.y}</span>`;
      return `<li><a class="dc-a" href="${esc(x.url)}" target="_blank" rel="noopener"><span class="dc-ic" aria-hidden="true">PDF</span><span class="dc-t"><b>${esc(x.t)}</b>${x.s ? `<small>${esc(x.s)}</small>` : ""}</span></a>
        <span class="dc-m">${tag}${x.k === "u" ? `<small class="muted">${fmtD(x.created)}${x.size ? " · " + kb(x.size) : ""}</small><button class="icon-btn sm" data-dd="${esc(x.id)}" title="Borrar" aria-label="Borrar ${esc(x.t)}">×</button>` : ""}</span></li>`;
    }
    function nextEd(g) {
      const pre = CAL[g.id]; if (!pre) return "";
      const hoy = new Date().toISOString().slice(0, 10);
      const e = (J.cal || []).filter(x => x.id.startsWith(pre) && x.b >= hoy).sort((a, b) => a.a.localeCompare(b.a))[0]; if (!e) return "";
      const d = s => { const [y, m, dd] = s.split("-"); return [+dd, MES[+m - 1], y]; }, A = d(e.a), B = d(e.b);
      const f = A[1] === B[1] ? `${A[0]}–${B[0]} ${B[1]} ${B[2]}` : `${A[0]} ${A[1]} – ${B[0]} ${B[1]} ${B[2]}`;
      const dias = Math.round((new Date(e.a) - new Date(hoy)) / 864e5);
      return `<div class="dc-next"><b>Próxima edición:</b> ${f} · ${esc(String(e.loc || "").split(" · ").slice(0, 2).join(" · "))}${dias > 0 ? ` <span class="dc-d">en ${dias} días</span>` : dias <= 0 ? ` <span class="dc-d">en juego</span>` : ""}</div>`;
    }
    function block(g) {
      const it = items(g);
      if (st.q && !it.length) return "";
      const latest = it.filter(x => x.k !== "u").reduce((a, x) => Math.max(a, x.y), 0);
      const warn = !g.fold && !g.id.startsWith("norm") && latest && latest < new Date().getFullYear() && !it.some(x => x.k === "u")
        ? `<p class="dc-warn">Lo último publicado es de ${latest}. Cuando salga el nuevo, súbelo aquí o aparecerá solo si es una circular de la RFEG.</p>` : "";
      const open = g.fold ? !!st.open[g.id] || !!st.q : true;
      const list = it.length ? `<ul class="dc-list">${(g.fold && !open ? [] : it).map(row).join("")}</ul>` : `<p class="muted" style="margin:6px 0 0">Todavía no hay nada. Sube el reglamento cuando lo tengas.</p>`;
      return `<section class="card glass dc-card" id="g-${g.id}">
        <div class="dc-h"><div class="dc-ht"><h3>${esc(g.t)}${RKG.includes(g.id) ? ` <span class="dc-rk">Ranking Girl</span>` : ""}</h3><div class="muted" style="font-size:12.5px">${esc(g.s)}${it.length ? " · " + it.length + " documento" + (it.length > 1 ? "s" : "") : ""}</div>${nextEd(g)}</div>
          <div class="row" style="gap:6px">${g.fold ? `<button class="btn sm" data-fold="${g.id}">${open ? "Ocultar" : "Ver"}</button>` : ""}<button class="btn sm" data-up="${g.id}">+ Subir</button></div></div>
        ${warn}${g.fold && !open ? "" : list}</section>`;
    }
    function upForm(g) {
      return `<div class="kpi-overlay" id="dc-ov"><form class="kpi-popup glass dc-form" id="dc-f">
        <div class="row" style="justify-content:space-between"><h3 style="margin:0">Subir documento</h3><button type="button" class="icon-btn sm" id="dc-x" aria-label="Cerrar">×</button></div>
        <label class="fld"><span>Apartado</span><select class="inp" id="dc-g">${GROUPS.filter(x => x.id !== "fem").map(x => `<option value="${x.id}" ${x.id === g ? "selected" : ""}>${esc(x.t)}</option>`).join("")}</select></label>
        <label class="fld"><span>Título</span><input class="inp" id="dc-t" maxlength="160" required placeholder="Ej.: Reglamento 2027"></label>
        <label class="fld"><span>Archivo PDF (hasta 10 MB)</span><input class="inp" id="dc-file" type="file" accept="application/pdf,.pdf"></label>
        <label class="fld"><span>…o un enlace</span><input class="inp" id="dc-url" type="url" placeholder="https://"></label>
        <label class="fld"><span>Nota (opcional)</span><input class="inp" id="dc-n" maxlength="400" placeholder="Fechas, plazos de inscripción…"></label>
        <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn" id="dc-c">Cancelar</button><button class="btn pri" id="dc-s">Guardar</button></div></form></div>`;
    }
    function toB64(buf) { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }

    function paint($app, shell, bindShell) {
      const total = CIRC.length + REFS.length + (st.docs || []).length;
      const jump = GROUPS.filter(g => !g.fold).map(g => `<a href="#g-${g.id}" class="chip" data-jump="${g.id}">${esc(g.t)}</a>`).join("");
      $app.innerHTML = shell("com", `${subnav("docs")}
        <section class="card glass"><div class="eyebrow">Comité Femenino · Nacional</div><h2>Circulares y reglamentos</h2>
          <div class="muted">Todo en un sitio. Las circulares femeninas de la RFEG aparecen solas cada día; los reglamentos de las autonómicas y de los internacionales, cuando se suben aquí.</div>
          <div class="row" style="margin-top:14px;gap:10px;flex-wrap:wrap"><input class="inp" id="dc-q" type="search" placeholder="Buscar: Reina, ranking, Portugal…" value="${esc(st.q)}" style="flex:1;min-width:220px"><button class="btn pri" data-up="int_otros">+ Subir documento</button></div>
          <div class="dc-jump">${jump}</div>
          <p class="muted" style="font-size:11.5px;margin:8px 0 0">${total} documentos · circulares leídas de rfegolf.es</p></section>
        ${GROUPS.map(block).join("") || `<section class="card glass"><p class="muted">Nada coincide con «${esc(st.q)}».</p></section>`}`);
      bindShell(); bind($app, shell, bindShell);
    }
    function bind($app, shell, bindShell) {
      const q = document.getElementById("dc-q");
      q.addEventListener("input", () => { st.q = q.value.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); const pos = q.selectionStart; paint($app, shell, bindShell); const q2 = document.getElementById("dc-q"); q2.focus(); q2.setSelectionRange(pos, pos); });
      $app.querySelectorAll("[data-jump]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); const el = document.getElementById("g-" + a.dataset.jump); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }));
      $app.querySelectorAll("[data-fold]").forEach(b => b.addEventListener("click", () => { st.open[b.dataset.fold] = !st.open[b.dataset.fold]; const y = scrollY; paint($app, shell, bindShell); scrollTo(0, y); }));
      $app.querySelectorAll("[data-dd]").forEach(b => b.addEventListener("click", async () => {
        const d = (st.docs || []).find(x => x.id === b.dataset.dd);
        if (!d || !confirm(`¿Borrar «${d.title}»? No se puede deshacer.`)) return;
        try { await api(`/api/docs/${d.id}`, { method: "DELETE" }); await load(true); toast("Documento borrado"); const y = scrollY; paint($app, shell, bindShell); scrollTo(0, y); }
        catch (e) { if (e.message !== "401") toast("No se ha podido borrar: " + e.message, 4000); }
      }));
      $app.querySelectorAll("[data-up]").forEach(b => b.addEventListener("click", () => openForm(b.dataset.up, $app, shell, bindShell)));
    }
    function openForm(g, $app, shell, bindShell) {
      document.body.insertAdjacentHTML("beforeend", upForm(g));
      const ov = document.getElementById("dc-ov"), close = () => ov.remove();
      document.getElementById("dc-x").onclick = close; document.getElementById("dc-c").onclick = close;
      ov.addEventListener("click", e => { if (e.target === ov) close(); });
      document.getElementById("dc-t").focus();
      document.getElementById("dc-file").addEventListener("change", e => { const f = e.target.files[0], t = document.getElementById("dc-t"); if (f && !t.value) t.value = f.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " "); });
      document.getElementById("dc-f").addEventListener("submit", async e => {
        e.preventDefault();
        const f = document.getElementById("dc-file").files[0], url = document.getElementById("dc-url").value.trim();
        const body = { g: document.getElementById("dc-g").value, title: document.getElementById("dc-t").value.trim(), note: document.getElementById("dc-n").value.trim() };
        if (!f && !/^https:\/\//.test(url)) { toast("Elige un PDF o pon un enlace que empiece por https://", 4000); return; }
        if (f) {
          if (f.size > MAXB) { toast("El PDF pesa más de 10 MB", 4000); return; }
          const buf = await f.arrayBuffer(), head = new Uint8Array(buf.slice(0, 5));
          if (String.fromCharCode(...head) !== "%PDF-") { toast("El archivo no es un PDF", 4000); return; }
          body.file_b64 = toB64(buf); body.file_name = f.name; body.mime = "application/pdf";
        } else body.url = url;
        const s = document.getElementById("dc-s"); s.disabled = true; s.textContent = "Subiendo…";
        try { await api("/api/docs", { method: "POST", body: JSON.stringify(body) }); await load(true); close(); toast("Documento guardado"); paint($app, shell, bindShell); const el = document.getElementById("g-" + body.g); if (el) el.scrollIntoView({ block: "start" }); }
        catch (er) { if (er.message !== "401") toast("No se ha podido subir: " + er.message, 5000); s.disabled = false; s.textContent = "Guardar"; }
      });
    }
    async function render($app, shell, bindShell) {
      try { await load(); } catch (e) { if (e.message === "401") return; st.docs = []; toast("No se han podido cargar los documentos subidos: " + e.message, 4000); }
      paint($app, shell, bindShell);
    }
    return { render };
  };
})(window);
