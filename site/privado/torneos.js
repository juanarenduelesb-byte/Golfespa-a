/* Área privada · Torneos detectados (NCAA y Nacional, cada uno por separado).
   La web encuentra sola los torneos que juegan las nacionales fuera de la RFEG y las de la NCAA fuera de su
   universidad (WAGR, LET).
   Aquí se decide cuáles puntúan para la clasificación nacional; sin decidir, salen en el historial
   de cada jugadora pero no cuentan. La decisión se guarda en el servidor (/api/puntuan). */
(function (G) {
  "use strict";
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const isDet = e => !!e && (e.det || /^(w\d|let\d)/.test(e.id));
  const fd = (a, b) => {
    const A = new Date(a + "T12:00:00"), B = new Date((b || a) + "T12:00:00");
    if (a === b || !b) return `${A.getDate()} ${MES[A.getMonth()]} ${A.getFullYear()}`;
    return A.getMonth() === B.getMonth() ? `${A.getDate()}–${B.getDate()} ${MES[B.getMonth()]} ${B.getFullYear()}`
      : `${A.getDate()} ${MES[A.getMonth()]} – ${B.getDate()} ${MES[B.getMonth()]} ${B.getFullYear()}`;
  };
  const short = n => { const w = String(n).split(" "); return w.length > 2 ? w[0] + " " + w[1] : n; };
  const posTxt = p => { const s = String(p || "—"); return /^\d+$/.test(s) ? s + ".ª" : s; };

  G.TorneosPage = function ({ api, esc, avatar, toast }) {
    const st = { auto: null, punt: null, filtro: "rev", busy: new Set(), mode: "nac" };
    const K = id => st.mode + "_" + id;

    async function load(force) {
      if (!st.auto || force) {
        const r = await fetch("/auto.js", { credentials: "same-origin", cache: "no-cache" });
        const t = await r.text();
        st.auto = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
      }
      const j = await api("/api/puntuan");
      st.punt = { si: new Set(j.si || []), no: new Set(j.no || []) };
    }

    function rows() {
      const A = st.auto, J = G.JUG || {}, m = st.mode;
      const byId = {}; (J[m] || []).forEach(p => (byId[p.id] = p));
      const res = (A.res && A.res[m]) || {}, ins = (A.inscr && A.inscr[m]) || {};
      let evs = (A.ev && A.ev[m]) || [];
      if (!Array.isArray(evs)) { const seen = {}; Object.values(evs).flat().forEach(e => { if (!seen[e.id]) seen[e.id] = e; }); evs = Object.values(seen); }
      return evs.filter(isDet).map(e => {
        const who = [];
        for (const [pid, r] of Object.entries(res)) if (r[e.id] && byId[pid]) who.push({ p: byId[pid], pos: r[e.id].pos, live: r[e.id].live });
        for (const [pid, l] of Object.entries(ins)) if (l.includes(e.id) && byId[pid] && !who.some(x => x.p.id === pid)) who.push({ p: byId[pid], pos: null });
        who.sort((x, y) => (parseInt(String(x.pos).replace(/\D/g, "")) || 999) - (parseInt(String(y.pos).replace(/\D/g, "")) || 999));
        const est = st.punt.si.has(K(e.id)) ? "si" : st.punt.no.has(K(e.id)) ? "no" : "rev";
        return { e, who, est };
      }).filter(x => x.who.length).sort((a, b) => (a.e.a < b.e.a ? 1 : -1));
    }

    function html() {
      const R = rows();
      const n = { rev: 0, si: 0, no: 0 }; R.forEach(x => n[x.est]++);
      const vis = st.filtro === "all" ? R : R.filter(x => x.est === st.filtro);
      const tab = (k, t) => `<button data-f="${k}" aria-pressed="${st.filtro === k}">${t}${k === "all" ? "" : ` <b>${n[k]}</b>`}</button>`;
      const empty = {
        rev: "No hay torneos por revisar. Cuando la web encuentre uno nuevo, aparecerá aquí.",
        si: "Aún no has marcado ningún torneo como puntuable.", no: "Aún no has descartado ningún torneo.", all: "Todavía no se ha detectado ningún torneo."
      }[st.filtro];
      return `
      <section class="card glass tr-head">
        <h2>Torneos detectados · ${st.mode === "nac" ? "Nacional" : "NCAA"}</h2>
        <p class="muted">${st.mode === "nac" ? "La web encuentra sola los torneos que juegan las nacionales fuera de la RFEG." : "La web encuentra sola los torneos que juegan las de la NCAA fuera de su universidad (verano, internacionales, profesionales)."} Marca cuáles <b>puntúan para la clasificación ${st.mode === "nac" ? "nacional" : "de la NCAA"}</b>. Mientras no lo hagas, salen en el historial de cada jugadora pero no cuentan.</p>
        <div class="seg tr-f" role="group" aria-label="Filtrar">${tab("rev", "Por revisar")}${tab("si", "Puntúan")}${tab("no", "No puntúan")}${tab("all", "Todos")}</div>
      </section>
      <section class="card glass">
        ${vis.length ? `<ul class="tr-list">${vis.map(x => `
          <li class="tr-row ${x.est}">
            <div class="tr-when">${esc(fd(x.e.a, x.e.b))}</div>
            <div class="tr-main">
              <div class="tr-n">${esc(x.e.n)}${x.e.src ? ` <a class="tr-src" href="${esc(x.e.src)}" target="_blank" rel="noopener">Fuente</a>` : ""}</div>
              <div class="tr-l muted">${esc(x.e.loc || "")}</div>
              <div class="tr-who">${x.who.map(w => `<a class="chip" href="#/${st.mode}/p/${esc(w.p.id)}">${avatar(w.p, st.mode, "xs")}${esc(short(w.p.n))}<span class="tr-pos">${w.pos == null ? "inscrita" : esc(posTxt(w.pos)) + (w.live ? " · en juego" : "")}</span></a>`).join("")}</div>
            </div>
            <div class="seg tr-pick" role="group" aria-label="¿Puntúa para la clasificación nacional?">
              <button data-ev="${esc(x.e.id)}" data-v="1" aria-pressed="${x.est === "si"}" title="Cuenta para la clasificación">Puntúa</button>
              <button data-ev="${esc(x.e.id)}" data-v="0" aria-pressed="${x.est === "no"}" title="Sale en su historial pero no cuenta">No puntúa</button>
            </div>
          </li>`).join("")}</ul>` : `<p class="empty">${empty}</p>`}
        <p class="note muted">Pulsa otra vez la opción marcada para dejar el torneo «por revisar». El cambio se ve en la web pública en un minuto.</p>
      </section>`;
    }

    async function set(id, v) {
      const ev = K(id);
      if (st.busy.has(ev)) return;
      st.busy.add(ev);
      const was = st.punt.si.has(ev) ? 1 : st.punt.no.has(ev) ? 0 : null;
      const nv = was === v ? null : v;
      st.punt.si.delete(ev); st.punt.no.delete(ev);
      if (nv === 1) st.punt.si.add(ev); else if (nv === 0) st.punt.no.add(ev);
      paint();
      try {
        await api(`/api/puntuan/${encodeURIComponent(ev)}`, { method: "PUT", body: JSON.stringify({ v: nv }) });
        toast(nv === 1 ? "Puntúa para la clasificación" : nv === 0 ? "No puntúa" : "Vuelve a «Por revisar»");
      } catch (e) {
        if (e.message !== "401") { toast("No se ha podido guardar: " + e.message, 4000); await load(); paint(); }
      } finally { st.busy.delete(ev); }
    }

    let host = null;
    function paint() {
      if (!host) return;
      host.innerHTML = html();
      host.querySelectorAll("[data-f]").forEach(b => b.addEventListener("click", () => { st.filtro = b.dataset.f; paint(); }));
      host.querySelectorAll("[data-ev]").forEach(b => b.addEventListener("click", () => set(b.dataset.ev, +b.dataset.v)));
    }

    return async function render(mode, $app, shell, bindShell) {
      if (mode !== st.mode) { st.mode = mode === "ncaa" ? "ncaa" : "nac"; st.filtro = "rev"; }
      $app.innerHTML = shell("tor", `<div id="trHost"><section class="card glass"><p class="muted">Cargando torneos…</p></section></div>`);
      bindShell();
      host = document.getElementById("trHost");
      try { await load(true); paint(); }
      catch (e) { if (e.message !== "401") host.innerHTML = `<section class="card glass"><div class="badbox">No se han podido cargar los torneos: ${esc(e.message)}</div></section>`; }
    };
  };
})(window);
