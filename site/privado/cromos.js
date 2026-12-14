/* Área privada · Cromos del grupo de trabajo nacional (Comité Femenino).
   El cromo se dibuja en un canvas de 1080 × 1080 con el estilo de los de 2026: año, nombre, categoría, cinco datos y el
   mapa de EE. UU. con su universidad. Los datos (fecha de nacimiento, padres, entrenador…) y las fotos son de menores:
   se guardan en el servidor, detrás del inicio de sesión (datos en /api/coach «cromo|…», fotos en /api/docs). */
(function (G) {
  "use strict";
  const YEAR = 2027;
  const GT27 = ["e03", "e01", "e05", "e10", "e23", "e02", "e06", "e08", "e21", "e11", "e09", "e04"];
  const MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const FONT = '"Raleway","Montserrat","Helvetica Neue",Arial,system-ui,sans-serif';
  const W = 1080;

  G.CromosPage = function ({ J, esc, api, toast, subnav }) {
    const st = { data: null, list: null, imgs: {}, logo: null, edit: null };
    const NAC = J.nac || [], byId = {}; NAC.forEach(p => (byId[p.id] = p));
    const RK = (J.rk && J.rk.by) || {}, CY = (J.rk && J.rk.catByYear) || {};

    async function load(force) {
      if (st.data && !force) return;
      const j = await api("/api/coach?ev=cromo");
      st.data = {}; (j.items || []).forEach(it => (st.data[it.k.slice(6)] = Object.assign({ _upd: it.updated }, it.data)));
      st.list = (st.data._list && st.data._list.ids) || GT27.slice();
    }
    const D = pid => st.data[pid] || {};
    function catOf(pid) {
      const d = D(pid); if (d.cat) return d.cat;
      if (RK[pid] && RK[pid][2]) return RK[pid][2];
      const p = byId[pid]; return p && p.by && CY[p.by] ? CY[p.by] : (p && p.cat) || "";
    }
    const split = n => { const w = n.split(" "); return [w[0], w.slice(1).join(" ")]; };
    const sur = n => { const s = split(n)[1]; return s.length > 18 ? s.split(" ").slice(0, 2).join(" ").replace(/ (de|del|la)$/i, "") : s; };
    function dobTxt(v) { if (!v) return ""; const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${+m[3]} de ${MES[+m[2] - 1]} ${m[1]}` : v; }
    const fields = pid => { const d = D(pid), p = byId[pid] || {};
      return [["DOB", dobTxt(d.dob) || (p.by ? String(p.by) : "")], ["", d.fed || p.fed || ""], ["Padres", d.padres || ""], ["Coach", d.coach || ""], ["Uni", d.uni || ""]]; };

    function img(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
    async function photo(pid) {
      const d = D(pid); if (!d.foto) return null;
      const k = d.foto; if (st.imgs[k]) return st.imgs[k];
      try { st.imgs[k] = await img(`/api/docs/${k}/file`); } catch (e) { st.imgs[k] = null; }
      return st.imgs[k];
    }
    async function logo() { if (st.logo !== null) return st.logo; try { st.logo = await img("/privado/vendor/rfeg-escudo.png"); } catch (e) { st.logo = false; } return st.logo; }
    async function mapImg(uni) {
      if (!G.USMAP) return null;
      const k = G.USMAP.key(uni), U = G.USMAP.data, p = k && U.u[k];
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${U.w} ${U.h}" width="${U.w * 3}" height="${U.h * 3}"><path d="${U.outline}" fill="#dfe3e8" stroke="#ffffff" stroke-width=".7"/><path d="${U.states}" fill="none" stroke="#ffffff" stroke-width=".6"/>${p ? `<circle cx="${p.x}" cy="${p.y}" r="17" fill="rgba(214,31,38,.18)" stroke="#d61f26" stroke-width="3.2"/><circle cx="${p.x}" cy="${p.y}" r="6" fill="#d61f26" stroke="#fff" stroke-width="1.6"/>` : ""}</svg>`;
      try { return await img("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg)); } catch (e) { return null; }
    }
    function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
    function fit(c, t, maxW, size, weight) { let s = size; do { c.font = `${weight} ${s}px ${FONT}`; if (c.measureText(t).width <= maxW) break; s -= 2; } while (s > 30); return s; }
    function wrap(c, t, maxW) { const w = t.split(" "), L = []; let cur = ""; w.forEach(x => { const n = cur ? cur + " " + x : x; if (c.measureText(n).width > maxW && cur) { L.push(cur); cur = x; } else cur = n; }); if (cur) L.push(cur); return L.slice(0, 2); }

    async function draw(cv, pid) {
      const p = byId[pid]; if (!p) return;
      cv.width = W; cv.height = W; const c = cv.getContext("2d"), d = D(pid);
      const g = c.createLinearGradient(0, 0, W, W); g.addColorStop(0, "#1b2840"); g.addColorStop(1, "#2a3c5c"); c.fillStyle = g; c.fillRect(0, 0, W, W);
      const im = await photo(pid);
      /* fondo: su propia foto, desenfocada y oscurecida, como el fondo de campo de los cromos de 2026 */
      if (im) { const s = Math.max(W / im.width, W / im.height) * 1.15; c.save(); c.filter = "blur(26px) saturate(.8)"; c.globalAlpha = .55; c.drawImage(im, (W - im.width * s) / 2, (W - im.height * s) / 2, im.width * s, im.height * s); c.restore(); c.filter = "none";
        const o = c.createLinearGradient(0, 0, W, 0); o.addColorStop(0, "rgba(27,40,64,.93)"); o.addColorStop(.55, "rgba(27,40,64,.80)"); o.addColorStop(1, "rgba(27,40,64,.55)"); c.fillStyle = o; c.fillRect(0, 0, W, W); }
      /* esquina: escudo y año */
      c.fillStyle = "#f4f5f7"; c.fillRect(0, 0, 226, 144);
      const L = await logo(); if (L) c.drawImage(L, 52, 18, 108, 108);
      c.fillStyle = "#e6e9ee"; c.font = `800 84px ${FONT}`; c.textBaseline = "alphabetic"; c.fillText(String(YEAR), 254, 102);
      /* foto en una cápsula con borde verde */
      const fx = 556, fy = 62, fw = 480, fh = 960;
      c.save(); rr(c, fx, fy, fw, fh, fw / 2); c.clip();
      if (im) { const s = Math.max(fw / im.width, fh / im.height), w = im.width * s, h = im.height * s, cx = (d.fx ?? 0.5) * w;
        c.drawImage(im, Math.min(0, Math.max(fw - w, fw / 2 - cx)) + fx, fy + (fh - h) * (d.fy ?? 0.3), w, h); }
      else { c.fillStyle = "#33476b"; c.fillRect(fx, fy, fw, fh); c.fillStyle = "rgba(255,255,255,.75)"; c.font = `800 120px ${FONT}`; c.textAlign = "center"; c.fillText(p.n.split(" ").slice(0, 2).map(x => x[0]).join(""), fx + fw / 2, fy + fh / 2 + 40); c.font = `600 28px ${FONT}`; c.fillText("Sube su foto", fx + fw / 2, fy + fh / 2 + 110); c.textAlign = "left"; }
      c.restore(); c.lineWidth = 3; c.strokeStyle = "#7cc242"; rr(c, fx, fy, fw, fh, fw / 2); c.stroke();
      /* nombre */
      const [nom] = split(p.n), ap = d.ap || sur(p.n);
      c.fillStyle = "#ff3434"; const s1 = fit(c, nom.toUpperCase(), 500, 96, 800); c.fillText(nom.toUpperCase(), 40, 290);
      c.fillStyle = "#ffffff"; fit(c, ap.toUpperCase(), 500, Math.min(76, s1), 800); c.fillText(ap.toUpperCase(), 40, 372);
      /* categoría */
      c.fillStyle = "#ffffff"; rr(c, -40, 434, 576, 86, 43); c.fill();
      c.fillStyle = "#1b2840"; c.font = `800 34px ${FONT}`; c.fillText((catOf(pid) || "Categoría").toUpperCase(), 36, 490);
      /* cinco datos con su check */
      let y = 584;
      fields(pid).forEach(([k, v]) => {
        c.strokeStyle = "#ff3434"; c.lineWidth = 4; c.beginPath(); c.arc(58, y - 10, 17, 0.25 * Math.PI, 1.85 * Math.PI); c.stroke();
        c.beginPath(); c.moveTo(48, y - 11); c.lineTo(57, y - 2); c.lineTo(76, y - 24); c.stroke();
        c.fillStyle = "#ffffff"; c.font = `500 29px ${FONT}`;
        const lines = wrap(c, (k ? k + ": " : "") + (v || "—"), 440);
        lines.forEach((t, i) => c.fillText(t, 96, y + i * 36)); y += 58 + (lines.length - 1) * 36;
      });
      /* mapa */
      const M = await mapImg(d.uni);
      /* el mapa va debajo de los datos, nunca encima: si falta sitio, se hace más pequeño */
      if (M) { const r = M.height / M.width, top = y - 24, mh = Math.max(120, Math.min(250, W - 22 - top)), mw = Math.min(440, mh / r); c.drawImage(M, 40, Math.max(top, W - 22 - mw * r), mw, mw * r); }
    }

    function missing(pid) { const d = D(pid), m = []; if (!d.foto) m.push("foto"); if (!d.dob) m.push("fecha de nacimiento"); if (!d.padres) m.push("padres"); if (!d.coach) m.push("entrenador"); if (!d.uni) m.push("universidad (o TBC)"); return m; }
    function card(pid) {
      const p = byId[pid], d = D(pid); if (!p) return "";
      const miss = missing(pid).length;
      return `<div class="cr-item"><canvas class="cr-cv" data-cv="${pid}" width="540" height="540" aria-label="Cromo de ${esc(p.n)}"></canvas>
        <div class="cr-bar"><b>${esc(p.n)}</b><span class="muted">${miss ? `faltan ${miss} dato${miss > 1 ? "s" : ""}` : "completo"}</span>
        <div class="row" style="gap:6px"><button class="btn sm" data-ed="${pid}">Editar</button><button class="btn sm" data-png="${pid}">PNG</button></div></div></div>`;
    }
    function editor(pid) {
      const p = byId[pid], d = D(pid);
      const f = (k, l, ph, type) => `<label class="fld"><span>${l}</span><input class="inp" data-k="${k}" type="${type || "text"}" value="${esc(d[k] || "")}" placeholder="${esc(ph || "")}" maxlength="120"></label>`;
      return `<div class="kpi-overlay" id="cr-ov"><div class="kpi-popup glass cr-ed">
        <div class="row" style="justify-content:space-between"><h3 style="margin:0">Cromo · ${esc(p.n)}</h3><button class="icon-btn sm" id="cr-x" aria-label="Cerrar">×</button></div>
        <div class="cr-ed-g"><canvas id="cr-live" width="540" height="540"></canvas>
        <div class="cr-ed-f">
          ${f("ap", "Apellidos en el cromo", sur(p.n))}
          <label class="fld"><span>Categoría ${YEAR}</span><input class="inp" data-k="cat" value="${esc(d.cat || "")}" placeholder="${esc(catOf(pid) || "Girl 2")}"></label>
          ${f("dob", "Fecha de nacimiento", "", "date")}
          ${f("fed", "Federación", p.fed || "Federación Madrileña")}
          ${f("padres", "Padres", "Nombre y nombre")}
          ${f("coach", "Entrenador/a", "")}
          ${f("uni", "Universidad (o TBC)", "Ej.: Texas, Duke…")}
          <p class="muted" style="font-size:11.5px;margin:-4px 0 8px" id="cr-unim">${d.uni ? (G.USMAP && G.USMAP.key(d.uni) ? "En el mapa: " + esc(G.USMAP.name(d.uni)) : "Esa universidad no está todavía en el mapa: dímelo y la añado.") : "Si escribes la universidad, sale marcada en el mapa."}</p>
          <label class="fld"><span>Foto</span><input class="inp" id="cr-foto" type="file" accept="image/jpeg,image/png,image/webp"></label>
          <label class="fld"><span>Encuadre de la foto (izquierda ↔ derecha)</span><input type="range" min="0" max="1" step="0.01" data-k="fx" value="${d.fx ?? 0.5}"></label>
          <label class="fld"><span>Encuadre (arriba ↕ abajo)</span><input type="range" min="0" max="1" step="0.01" data-k="fy" value="${d.fy ?? 0.3}"></label>
          <div class="row" style="justify-content:flex-end;gap:8px;margin-top:6px"><button class="btn" id="cr-c">Cancelar</button><button class="btn pri" id="cr-s">Guardar</button></div>
        </div></div></div></div>`;
    }

    async function paint($app, shell, bindShell) {
      const ids = st.list.filter(id => byId[id]);
      const others = NAC.filter(p => !ids.includes(p.id)).sort((a, b) => a.n.localeCompare(b.n, "es"));
      $app.innerHTML = shell("com", `${subnav("cromos")}
        <section class="card glass"><div class="eyebrow">Comité Femenino · Nacional</div><h2>Cromos ${YEAR}</h2>
          <div class="muted">Grupo de trabajo nacional ${YEAR}. Cada cromo se dibuja solo con sus datos; pulsa «Editar» para completar lo que falte y «PNG» para descargarlo. Los datos y las fotos solo se ven aquí, con sesión iniciada.</div>
          <div class="row" style="margin-top:14px;gap:10px;flex-wrap:wrap"><button class="btn pri" id="cr-all">Descargar todos en PDF</button>
            <select class="inp" id="cr-add" style="flex:1;min-width:200px"><option value="">Añadir otra jugadora…</option>${others.map(p => `<option value="${p.id}">${esc(p.n)}</option>`).join("")}</select></div></section>
        ${(() => { const falta = ids.map(id => [id, missing(id)]).filter(x => x[1].length); return falta.length ? `<section class="card glass cr-falta"><b>Faltan datos en ${falta.length} cromo${falta.length > 1 ? "s" : ""}</b><ul>${falta.map(([id, m]) => `<li><button class="linkbtn" data-ed="${id}">${esc(byId[id].n)}</button>: ${m.join(", ")}</li>`).join("")}</ul><div class="muted" style="font-size:12px">Estos datos no son públicos y no los puedo sacar de ningún sitio: hay que meterlos a mano desde «Editar». La federación y la categoría salen solas de la RFEG.</div></section>` : ""; })()}
        <div class="cr-grid">${ids.map(card).join("")}</div>`);
      bindShell();
      $app.querySelectorAll("[data-ed]").forEach(b => b.addEventListener("click", () => openEditor(b.dataset.ed, $app, shell, bindShell)));
      $app.querySelectorAll("[data-png]").forEach(b => b.addEventListener("click", () => png(b.dataset.png)));
      document.getElementById("cr-add").addEventListener("change", async e => { const v = e.target.value; if (!v) return; st.list = st.list.concat(v); await saveList(); paint($app, shell, bindShell); });
      document.getElementById("cr-all").addEventListener("click", () => allPdf(ids));
      /* se dibujan todos a la vez (antes, uno detrás de otro y con los botones sin responder hasta acabar) */
      logo(); await Promise.all(ids.map(id => { const cv = $app.querySelector(`[data-cv="${id}"]`); return cv ? draw(cv, id).catch(() => {}) : null; }));
    }
    async function saveList() { try { await api("/api/coach/" + encodeURIComponent("cromo|_list"), { method: "PUT", body: JSON.stringify({ ids: st.list }) }); } catch (e) { if (e.message !== "401") toast("No se ha podido guardar la lista: " + e.message, 4000); } }
    async function png(pid) {
      const cv = document.createElement("canvas"); await draw(cv, pid);
      cv.toBlob(b => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `cromo-${YEAR}-${byId[pid].n.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-")}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png");
    }
    async function allPdf(ids) {
      const b = document.getElementById("cr-all"); b.disabled = true; b.textContent = "Preparando…";
      try {
        const host = document.createElement("div"); host.style.cssText = "position:fixed;left:-99999px;top:0;width:1080px";
        for (const id of ids) { const cv = document.createElement("canvas"); await draw(cv, id); const im = new Image(); im.src = cv.toDataURL("image/jpeg", 0.92); im.style.cssText = "display:block;width:1080px;height:1080px;page-break-after:always"; host.append(im); }
        document.body.append(host);
        if (!G.html2pdf) await new Promise((ok, ko) => { const sc = document.createElement("script"); sc.src = "html2pdf.bundle.min.js"; sc.onload = ok; sc.onerror = ko; document.head.append(sc); });
        await G.html2pdf().set({ margin: 0, filename: `cromos-${YEAR}.pdf`, image: { type: "jpeg", quality: 0.92 }, html2canvas: { scale: 1, useCORS: false }, jsPDF: { unit: "px", format: [1080, 1080], orientation: "portrait", hotfixes: ["px_scaling"] }, pagebreak: { mode: ["css"] } }).from(host).save();
        host.remove();
      } catch (e) { toast("No se ha podido crear el PDF: " + e.message, 5000); }
      b.disabled = false; b.textContent = "Descargar todos en PDF";
    }
    function shrink(file) {
      return new Promise((res, rej) => { const r = new FileReader(); r.onload = async () => { try { const im = await img(r.result); const s = Math.min(1, 1100 / Math.max(im.width, im.height)); const cv = document.createElement("canvas"); cv.width = Math.round(im.width * s); cv.height = Math.round(im.height * s); cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height); res(cv.toDataURL("image/jpeg", 0.85).split(",")[1]); } catch (e) { rej(e); } }; r.onerror = rej; r.readAsDataURL(file); });
    }
    function openEditor(pid, $app, shell, bindShell) {
      const before = JSON.stringify(D(pid));
      st.data[pid] = Object.assign({}, D(pid));
      document.body.insertAdjacentHTML("beforeend", editor(pid));
      const ov = document.getElementById("cr-ov"), live = document.getElementById("cr-live");
      const redraw = () => draw(live, pid);
      redraw();
      const close = save => { if (!save) st.data[pid] = JSON.parse(before); ov.remove(); };
      document.getElementById("cr-x").onclick = () => close(false); document.getElementById("cr-c").onclick = () => close(false);
      ov.addEventListener("click", e => { if (e.target === ov) close(false); });
      ov.querySelectorAll("[data-k]").forEach(i => i.addEventListener("input", () => {
        const k = i.dataset.k; st.data[pid][k] = i.type === "range" ? +i.value : i.value.trim();
        if (k === "uni") document.getElementById("cr-unim").textContent = !i.value ? "Si escribes la universidad, sale marcada en el mapa." : G.USMAP && G.USMAP.key(i.value) ? "En el mapa: " + G.USMAP.name(i.value) : "Esa universidad no está todavía en el mapa: dímelo y la añado.";
        redraw();
      }));
      let newFoto = null;
      document.getElementById("cr-foto").addEventListener("change", async e => {
        const f = e.target.files[0]; if (!f) return;
        try { newFoto = await shrink(f); st.imgs._new = await img("data:image/jpeg;base64," + newFoto); st.data[pid].foto = "_new"; redraw(); } catch (er) { toast("No se ha podido abrir la foto", 4000); }
      });
      document.getElementById("cr-s").onclick = async () => {
        const b = document.getElementById("cr-s"); b.disabled = true; b.textContent = "Guardando…";
        try {
          const data = Object.assign({}, st.data[pid]); delete data._upd;
          if (newFoto) {
            const r = await api("/api/docs", { method: "POST", body: JSON.stringify({ g: "foto", title: "Foto cromo " + byId[pid].n, file_b64: newFoto, file_name: `cromo-${pid}.jpg`, mime: "image/jpeg" }) });
            const old = JSON.parse(before).foto; data.foto = r.id; st.imgs[r.id] = st.imgs._new;
            if (old && old !== r.id) api(`/api/docs/${old}`, { method: "DELETE" }).catch(() => {});
          }
          await api("/api/coach/" + encodeURIComponent("cromo|" + pid), { method: "PUT", body: JSON.stringify(data) });
          st.data[pid] = data; close(true); toast("Cromo guardado"); const y = scrollY; await paint($app, shell, bindShell); scrollTo(0, y);
        } catch (er) { if (er.message !== "401") toast("No se ha podido guardar: " + er.message, 5000); b.disabled = false; b.textContent = "Guardar"; }
      };
    }
    async function render($app, shell, bindShell) {
      try { await load(); } catch (e) { if (e.message === "401") return; $app.innerHTML = shell("com", `${subnav("cromos")}<section class="card glass"><div class="badbox">No se han podido cargar los cromos: ${esc(e.message)}</div></section>`); bindShell(); return; }
      paint($app, shell, bindShell);
    }
    /* para el mapa de la ficha: universidad apuntada en su cromo */
    async function uniOf(pid) { try { await load(); } catch (e) { return ""; } return D(pid).uni || ""; }
    async function fotoOf(pid) { try { await load(); } catch (e) { return ""; } const f = D(pid).foto; return f && f !== "_new" ? `/api/docs/${f}/file` : ""; }
    return { render, uniOf, fotoOf };
  };
})(window);
