/* Área privada · Calendario 2027 · Recorrido.
   Dibuja el campo con la geometría real de OpenStreetMap (calles, greens, búnkeres, agua, costa)
   en un mapa estilizado. Vista general → vuelo a cada hoyo con el campo inclinado en 3D,
   y «Jugar el hoyo»: golpe a golpe haciendo el par, con trazado de la bola, palo y distancias. */
window.RecView = function (root, D, meta) {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const F = D.f, HOLES = D.holes;
  const st = { mode: "overview", i: 0, cam: null, busy: false, playing: false, shot: -1, timer: 0 };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- utilidades geométricas ---------- */
  const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const lenOf = L => L.slice(1).reduce((s, p, i) => s + dist(L[i], p), 0);
  function along(L, d) { // punto a d metros a lo largo de la polilínea
    for (let i = 1; i < L.length; i++) { const s = dist(L[i - 1], L[i]); if (d <= s) { const t = d / s; return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t]; } d -= s; }
    return L[L.length - 1].slice();
  }
  const centroid = P => P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
  const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
  const ptSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const ptLine = (p, L) => Math.min(...L.slice(1).map((q, i) => ptSeg(p, L[i], q)));
  const dpath = (P, close) => "M" + P.map(p => p[0] + " " + p[1]).join("L") + (close ? "Z" : "");
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  /* ---------- datos de cada hoyo ---------- */
  const info = HOLES.map((h, k) => {
    const L = h.line, tee = L[0], pin = L[L.length - 1], len = lenOf(L);
    const m = meta.meters[k] || Math.round(len), par = meta.pars[k] || h.par;
    const green = F.green.map(g => ({ g, d: dist(centroid(g), pin) })).sort((a, b) => a.d - b.d)[0];
    const gArea = green && green.d < 45 ? area(green.g) : null;
    const gb = F.bunker.filter(b => dist(centroid(b), pin) < 38).length;
    const fb = F.bunker.filter(b => { const c = centroid(b); return dist(c, pin) >= 38 && ptLine(c, L) < 32; }).length;
    const water = F.water.some(w => w.some(p => ptLine(p, L) < 25));
    let dog = null;
    if (L.length > 2) { // giro de la calle respecto a la línea recta tee-green
      const a = Math.atan2(L[1][1] - tee[1], L[1][0] - tee[0]), b = Math.atan2(pin[1] - L[1][1], pin[0] - L[1][0]);
      let d = (b - a) * 180 / Math.PI; d = ((d + 540) % 360) - 180;
      if (Math.abs(d) > 14) dog = d > 0 ? "derecha" : "izquierda";
    }
    const notes = [];
    if (dog) notes.push(`Dogleg a la ${dog}`);
    if (water) notes.push("Agua en juego");
    if (fb) notes.push(`${fb} búnker${fb > 1 ? "es" : ""} de calle`);
    if (gb) notes.push(`${gb} búnker${gb > 1 ? "es" : ""} junto al green`);
    if (gArea) notes.push(gArea > 650 ? `Green grande (${Math.round(gArea)} m²)` : gArea < 420 ? `Green pequeño (${Math.round(gArea)} m²)` : `Green de ${Math.round(gArea)} m²`);
    return { h, L, tee, pin, len, m, par, si: meta.si[k], notes, shots: plan(L, len, m, par) };
  });

  /* golpe a golpe haciendo el par: salida, segundo (y tercero en pares 5) y dos putts */
  function club(d) { return d >= 205 ? "Driver" : d >= 180 ? "Madera 3" : d >= 160 ? "Híbrido" : d >= 145 ? "Hierro 6" : d >= 130 ? "Hierro 7" : d >= 115 ? "Hierro 8" : d >= 100 ? "Hierro 9" : d >= 80 ? "Wedge" : "Sand wedge"; }
  function plan(L, len, m, par) {
    const k = len / m, out = [], s = [];
    if (par === 3) s.push(m);
    else if (par === 4) { const d1 = Math.min(232, Math.max(m - 165, m * .56)); s.push(d1, m - d1); }
    else { const d1 = Math.min(232, m * .45), d2 = Math.min(195, m - d1 - 85); s.push(d1, d2, m - d1 - d2); }
    let at = 0;
    const pin = L[L.length - 1], prev = L[L.length - 2] || L[0];
    const dir = [pin[0] - prev[0], pin[1] - prev[1]], dl = Math.hypot(...dir) || 1, u = [dir[0] / dl, dir[1] / dl], nrm = [-u[1], u[0]];
    s.forEach((d, i) => {
      const a = along(L, at * k); at += d;
      let b = i === s.length - 1 ? [pin[0] - u[0] * 6 + nrm[0] * 4, pin[1] - u[1] * 6 + nrm[1] * 4] : along(L, at * k);
      if (i < s.length - 1) { const side = (i % 2 ? -1 : 1) * 6; b = [b[0] + nrm[0] * side, b[1] + nrm[1] * side]; }
      out.push({ a, b, d: Math.round(d), club: i === 0 && par > 3 ? (d >= 205 ? "Driver" : club(d)) : club(d), kind: "full" });
    });
    const last = out[out.length - 1].b, mid = [pin[0] - u[0] * 1.1, pin[1] - u[1] * 1.1];
    out.push({ a: last, b: mid, d: Math.round(dist(last, pin)), club: "Putt", kind: "putt" });
    out.push({ a: mid, b: pin.slice(), d: 1, club: "Putt", kind: "putt", holed: true });
    return out;
  }

  /* ---------- escena ---------- */
  root.innerHTML = `
    <div class="rec-stage" tabindex="0" aria-label="Recorrido del campo. Usa las flechas para cambiar de hoyo.">
      <div class="rec-tilt"><svg class="rec-map" aria-hidden="true"></svg></div>
      <svg class="rec-fx" aria-hidden="true"></svg>
      <div class="rec-pins"></div>
      <div class="rec-hud rec-top"></div>
      <div class="rec-hud rec-shots"></div>
      <div class="rec-attr">${esc(D.attribution)} · dibujo estilizado</div>
    </div>
    <div class="rec-card"></div>`;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  const stage = root.querySelector(".rec-stage"), tilt = root.querySelector(".rec-tilt"), svg = root.querySelector(".rec-map"), fx = root.querySelector(".rec-fx");
  const pins = root.querySelector(".rec-pins"), top = root.querySelector(".rec-top"), shotsEl = root.querySelector(".rec-shots"), card = root.querySelector(".rec-card");

  const box = D.box, coast = (F.coast[0] || []).slice();
  if (coast.length && coast[0][0] < coast[coast.length - 1][0]) coast.reverse();
  const far = 6000;
  const land = coast.length ? coast.concat([[box[0] - far, coast[coast.length - 1][1]], [box[0] - far, box[3] + far], [box[2] + far, box[3] + far], [box[2] + far, coast[0][1]]]) : [[box[0] - far, box[1] - far], [box[2] + far, box[1] - far], [box[2] + far, box[3] + far], [box[0] - far, box[3] + far]];
  const layer = (cls, arr, close = true) => `<g class="${cls}">${arr.map(p => `<path d="${dpath(p, close)}"/>`).join("")}</g>`;
  svg.innerHTML = `
    <defs>
      <pattern id="rq-stripes" patternUnits="userSpaceOnUse" width="16" height="16" patternTransform="rotate(35)"><rect width="16" height="16" fill="#7cc35a"/><rect width="8" height="16" fill="#86cc63"/></pattern>
      <pattern id="rq-rough" patternUnits="userSpaceOnUse" width="9" height="9"><rect width="9" height="9" fill="#5c8f45"/><circle cx="2" cy="3" r="1.1" fill="#557f3f"/><circle cx="6.5" cy="7" r="1" fill="#64984b"/></pattern>
      <pattern id="rq-land" patternUnits="userSpaceOnUse" width="40" height="40"><rect width="40" height="40" fill="#6b6a4e"/><circle cx="8" cy="10" r="3" fill="#646349"/><circle cx="28" cy="26" r="4" fill="#727154"/></pattern>
      <pattern id="rq-sea" patternUnits="userSpaceOnUse" width="60" height="22"><rect width="60" height="22" fill="#14527a"/><path d="M0 11 Q15 6 30 11 T60 11" fill="none" stroke="#2a6d98" stroke-width="1.4"/></pattern>
      <radialGradient id="rq-green" cx="45%" cy="40%" r="65%"><stop offset="0" stop-color="#b3ec84"/><stop offset="1" stop-color="#8fd468"/></radialGradient>
      <filter id="rq-lip" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.1" flood-color="#2e4a1e" flood-opacity=".55"/></filter>
      <filter id="rq-tree" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="2.5" dy="3.5" stdDeviation="2" flood-color="#1d2b12" flood-opacity=".5"/></filter>
    </defs>
    <rect class="sea" x="-50%" y="-50%" width="200%" height="200%" fill="url(#rq-sea)"/>
    <g class="cam">
      <path class="land" d="${dpath(land, true)}" fill="url(#rq-land)"/>
      <path class="surf" d="${coast.length ? dpath(coast, false) : ""}"/>
      ${layer("beach", F.beach)}${layer("rock", F.rock)}
      ${layer("rough", F.fairway.concat(F.green, F.tee).map(p => p))}
      ${layer("scrub", F.scrub)}
      ${layer("water", F.water)}${layer("pool", F.pool)}
      ${layer("path", F.path, false)}
      ${layer("fairway", F.fairway)}${layer("tee", F.tee)}${layer("green", F.green)}${layer("bunker", F.bunker)}
      ${layer("bld", F.building)}
      <g class="lines">${info.map((o, k) => `<path data-h="${k}" d="${dpath(o.L, false)}"/>`).join("")}</g>
      <circle class="probe" r=".01" cx="0" cy="0"/>
    </g>`;
  const cam = svg.querySelector(".cam"), probe = svg.querySelector(".probe");

  /* ---------- cámara ---------- */
  let W = 0, Hh = 0;
  function size() {
    const r = stage.getBoundingClientRect(); W = r.width; Hh = r.height;
    svg.setAttribute("viewBox", `0 0 ${W * 2} ${Hh * 2}`); svg.style.width = W * 2 + "px"; svg.style.height = Hh * 2 + "px";
    svg.style.left = -W / 2 + "px"; svg.style.top = -Hh / 2 + "px";
    fx.setAttribute("viewBox", `0 0 ${W} ${Hh}`);
  }
  function apply(c) { cam.setAttribute("transform", `translate(${W} ${Hh}) rotate(${c.r}) scale(${c.s}) translate(${-c.x} ${-c.y})`); st.cam = c; }
  function overviewCam() {
    const bw = box[2] - box[0] - 300, bh = box[3] - box[1] - 300;
    return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 + 10, s: Math.min(W * .92 / bw, Hh * .86 / bh), r: 0 };
  }
  function holeCam(o) {
    const v = [o.pin[0] - o.tee[0], o.pin[1] - o.tee[1]], ang = Math.atan2(v[1], v[0]) * 180 / Math.PI;
    const r = -90 - ang, L = Math.max(o.len, 110);
    // inclinado, el fondo se ve más pequeño: centramos un poco hacia el green
    return { x: o.tee[0] + v[0] * .5, y: o.tee[1] + v[1] * .5, s: Math.min(Hh * .82 / L, W * .6 / 140, 3), r };
  }
  function fly(to, ms, done) {
    const from = st.cam || to;
    let dr = to.r - from.r; dr = ((dr + 540) % 360) - 180;
    const t0 = performance.now(), dur = reduce ? 1 : ms;
    st.busy = true; pins.classList.add("hide");
    (function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / dur)), e = ease(t);
      // en vuelos largos la cámara se aleja un poco a mitad de camino
      const zoomOut = 1 - .28 * Math.sin(Math.PI * e) * Math.min(1, dist([from.x, from.y], [to.x, to.y]) / 500);
      apply({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: (from.s + (to.s - from.s) * e) * zoomOut, r: from.r + dr * e });
      if (t < 1) requestAnimationFrame(step); else { st.busy = false; done && done(); }
    })(t0);
  }
  /* posición en pantalla de un punto del mundo (incluye la inclinación 3D) */
  function screen(p) {
    probe.setAttribute("cx", p[0]); probe.setAttribute("cy", p[1]);
    const r = probe.getBoundingClientRect(), s = stage.getBoundingClientRect();
    return [r.left + r.width / 2 - s.left, r.top + r.height / 2 - s.top];
  }

  /* ---------- interfaz ---------- */
  const total = info.reduce((s, o) => s + o.m, 0), parT = info.reduce((s, o) => s + o.par, 0);
  function renderCard() {
    const cell = (o, k) => `<button class="rc${st.mode === "hole" && st.i === k ? " on" : ""}" data-k="${k}"><b>${k + 1}</b><span>Par ${o.par}</span><em>${o.m}</em></button>`;
    const sum = (a, b) => info.slice(a, b).reduce((s, o) => s + o.m, 0), sp = (a, b) => info.slice(a, b).reduce((s, o) => s + o.par, 0);
    card.innerHTML = `<div class="rc-row">${info.slice(0, 9).map((o, k) => cell(o, k)).join("")}<div class="rc tot"><b>Ida</b><span>Par ${sp(0, 9)}</span><em>${sum(0, 9)}</em></div></div>
      <div class="rc-row">${info.slice(9).map((o, k) => cell(o, k + 9)).join("")}<div class="rc tot"><b>Vuelta</b><span>Par ${sp(9, 18)}</span><em>${sum(9, 18)}</em></div></div>
      <div class="rc-foot"><span>Par ${parT} · ${total.toLocaleString("es-ES")} m desde las barras ${esc(meta.tee)}</span><button class="btn sm" data-ov>Ver todo el campo</button></div>`;
    card.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => goHole(+b.dataset.k)));
    card.querySelector("[data-ov]").addEventListener("click", overview);
  }
  function renderTop() {
    if (st.mode === "overview") {
      top.innerHTML = `<div class="rt-eyebrow">${esc(meta.course)}</div><div class="rt-big">18 hoyos · Par ${parT}</div><div class="rt-sub">${total.toLocaleString("es-ES")} m · toca un hoyo para volar hasta él</div>`;
      shotsEl.innerHTML = `<button class="btn pri" data-go="0">Empezar en el hoyo 1 ›</button>`;
      shotsEl.querySelector("[data-go]").addEventListener("click", () => goHole(0));
      return;
    }
    const o = info[st.i];
    top.innerHTML = `<div class="rt-eyebrow">Hoyo ${st.i + 1} de 18${o.si ? ` · hándicap ${o.si}` : ""}</div>
      <div class="rt-big"><span class="rt-n">${st.i + 1}</span> Par ${o.par} · ${o.m} m</div>
      ${o.notes.length ? `<ul class="rt-notes">${o.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}`;
    shotsEl.innerHTML = `<button class="icon-btn rs-nav" data-prev aria-label="Hoyo anterior">‹</button>
      <div class="rs-list">${o.shots.map((s, k) => `<div class="rs${k === st.shot ? " on" : k < st.shot ? " done" : ""}"><b>${k + 1}</b><span>${s.club}</span><em>${s.kind === "putt" ? (s.holed ? "dentro" : s.d + " m") : s.d + " m"}</em></div>`).join("")}</div>
      <button class="btn pri rs-play" data-play>${st.playing ? "Jugando…" : st.shot >= o.shots.length - 1 ? "Repetir" : "Jugar el hoyo"}</button>
      <button class="icon-btn rs-nav" data-next aria-label="Hoyo siguiente">›</button>`;
    shotsEl.querySelector("[data-prev]").addEventListener("click", () => goHole((st.i + 17) % 18));
    shotsEl.querySelector("[data-next]").addEventListener("click", () => goHole((st.i + 1) % 18));
    shotsEl.querySelector("[data-play]").addEventListener("click", play);
  }
  function renderPins() {
    pins.innerHTML = "";
    if (st.mode === "overview") {
      info.forEach((o, k) => { const p = screen(o.pin); const b = document.createElement("button"); b.className = "rp"; b.style.transform = `translate(${p[0]}px,${p[1]}px)`; b.textContent = k + 1; b.title = `Hoyo ${k + 1} · par ${o.par} · ${o.m} m`;
        b.addEventListener("mouseenter", () => hl(k)); b.addEventListener("mouseleave", () => hl(-1)); b.addEventListener("click", () => goHole(k)); pins.appendChild(b); });
    } else {
      const o = info[st.i], p = screen(o.pin), t = screen(o.tee);
      pins.insertAdjacentHTML("beforeend", `<div class="rflag" style="transform:translate(${p[0]}px,${p[1]}px)"><i></i><span>${st.i + 1}</span></div><div class="rtee" style="transform:translate(${t[0]}px,${t[1]}px)">Salida</div>`);
    }
    requestAnimationFrame(() => pins.classList.remove("hide"));
  }
  function hl(k) { svg.querySelectorAll(".lines path").forEach(p => p.classList.toggle("hot", +p.dataset.h === k)); }

  /* ---------- navegación ---------- */
  function overview() {
    stop(); st.mode = "overview"; st.shot = -1; stage.classList.remove("hole"); hl(-1); fx.innerHTML = "";
    tilt.classList.remove("tilted"); renderTop(); renderCard();
    fly(overviewCam(), 1300, renderPins);
  }
  function goHole(k) {
    stop(); st.mode = "hole"; st.i = k; st.shot = -1; fx.innerHTML = ""; stage.classList.add("hole");
    svg.querySelectorAll(".lines path").forEach(p => p.classList.toggle("cur", +p.dataset.h === k));
    tilt.classList.add("tilted"); renderTop(); renderCard();
    fly(holeCam(info[k]), 1500, renderPins);
  }
  function stop() { st.playing = false; clearTimeout(st.timer); }

  /* ---------- jugar el hoyo: trazado de cada golpe ---------- */
  function play() {
    if (st.busy) return;
    const o = info[st.i];
    if (st.playing) return;
    st.playing = true; st.shot = -1; fx.innerHTML = ""; renderTop();
    const next = () => {
      if (!st.playing) return;
      st.shot++; renderTop();
      if (st.shot >= o.shots.length) { st.playing = false; st.shot = o.shots.length - 1; renderTop(); badge(o); return; }
      shoot(o.shots[st.shot], () => { st.timer = setTimeout(next, 420); });
    };
    next();
  }
  function shoot(s, done) {
    const N = s.kind === "putt" ? 14 : 34, g = [];
    for (let k = 0; k <= N; k++) { const t = k / N; g.push(screen([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t])); }
    const span = Math.hypot(g[N][0] - g[0][0], g[N][1] - g[0][1]);
    const H = s.kind === "putt" ? 0 : Math.min(160, span * .42 + 20);
    const air = g.map((p, k) => [p[0], p[1] - Math.sin(Math.PI * k / N) * H]);
    const d = "M" + air.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L");
    const el = document.createElementNS(NS, "g");
    el.innerHTML = `<path class="trace${s.kind === "putt" ? " putt" : ""}" d="${d}"/><ellipse class="shadow" rx="5" ry="2.2"/><circle class="ball" r="${s.kind === "putt" ? 3.6 : 4.6}"/>`;
    fx.querySelectorAll(".lab").forEach(l => l.classList.add("old"));
    fx.appendChild(el);
    const tr = el.querySelector(".trace"), ball = el.querySelector(".ball"), sh = el.querySelector(".shadow"), L = tr.getTotalLength();
    tr.style.strokeDasharray = L; tr.style.strokeDashoffset = L;
    const dur = reduce ? 1 : s.kind === "putt" ? 900 + s.d * 40 : 1300 + Math.min(900, s.d * 3.2), t0 = performance.now();
    (function step(now) {
      const t = Math.max(0, Math.min(1, (now - t0) / dur)), e = s.kind === "putt" ? 1 - Math.pow(1 - t, 2.2) : t;
      const f = e * N, k = Math.min(N - 1, Math.floor(f)), u = f - k;
      const P = (A) => [A[k][0] + (A[k + 1][0] - A[k][0]) * u, A[k][1] + (A[k + 1][1] - A[k][1]) * u];
      const b = P(air), gp = P(g);
      ball.setAttribute("cx", b[0]); ball.setAttribute("cy", b[1]); sh.setAttribute("cx", gp[0]); sh.setAttribute("cy", gp[1]);
      sh.setAttribute("opacity", .55 - .35 * Math.sin(Math.PI * e) * (H ? 1 : 0));
      tr.style.strokeDashoffset = L * (1 - e);
      if (t < 1) requestAnimationFrame(step);
      else {
        if (s.kind === "putt") { if (s.holed) ball.classList.add("in"); done && done(); return; }
        const lab = document.createElementNS(NS, "g"); lab.setAttribute("class", "lab");
        const txt = s.holed ? "¡Dentro!" : `${s.club} · ${s.d} m`;
        lab.innerHTML = `<rect rx="11" height="22" width="${txt.length * 6.6 + 18}" x="${g[N][0] + 10}" y="${g[N][1] - 30}"/><text x="${g[N][0] + 19}" y="${g[N][1] - 15}">${esc(txt)}</text>`;
        fx.appendChild(lab);
        if (s.holed) ball.classList.add("in");
        done && done();
      }
    })(t0);
  }
  function badge(o) {
    const p = screen(o.pin);
    const b = document.createElementNS(NS, "g"); b.setAttribute("class", "parbadge");
    b.innerHTML = `<circle cx="${p[0]}" cy="${p[1] - 58}" r="26"/><text x="${p[0]}" y="${p[1] - 53}">Par</text>`;
    fx.appendChild(b);
  }

  /* ---------- arranque ---------- */
  size(); apply(overviewCam()); renderTop(); renderCard(); renderPins();
  stage.addEventListener("keydown", e => { if (e.key === "ArrowRight") goHole(st.mode === "hole" ? (st.i + 1) % 18 : 0); if (e.key === "ArrowLeft") goHole(st.mode === "hole" ? (st.i + 17) % 18 : 17); if (e.key === "Escape") overview(); if (e.key === " " && st.mode === "hole") { e.preventDefault(); play(); } });
  let rt = 0; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (!root.isConnected) return; size(); apply(st.mode === "hole" ? holeCam(info[st.i]) : overviewCam()); fx.innerHTML = ""; renderPins(); }, 150); });
  return { goHole, overview };
};
