/* Liquid Glass: capa de controles y navegación al estilo iOS / macOS 26.
   - El contenido sigue sólido (tarjetas, tablas, gráficos): Apple reserva el cristal para la capa de navegación.
   - Refracción real (el «efecto lupa») con un mapa de desplazamiento SVG en navegadores Chromium;
     en Safari y Firefox se ve cristal esmerilado con brillos, sin refracción.
   - Selector deslizante con muelle en los controles segmentados, botones que «se encienden» al pulsar
     y barra de pestañas flotante abajo en el móvil.
   Activo para todos desde tema.js. */
(function () {
  "use strict";
  var H = document.documentElement;
  if (!H.classList.contains("lg")) return;
  var chromium = /(Chrome|Chromium)\/\d/.test(navigator.userAgent) && !/iP(hone|ad|od)|CriOS|FxiOS/.test(navigator.userAgent);
  if (chromium) H.classList.add("lg-refract");

  /* ---------- mapa de refracción: borde de una píldora que dobla la luz hacia dentro ---------- */
  function refractMap(w, h, bezel) {
    var c = document.createElement("canvas"); c.width = w; c.height = h;
    var x = c.getContext("2d"), img = x.createImageData(w, h), d = img.data, r = h / 2;
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) {
      // distancia al borde de un estadio (rectángulo con extremos redondos) y normal hacia fuera
      var cx = Math.min(Math.max(i + 0.5, r), w - r), cy = h / 2;
      var dx = i + 0.5 - cx, dy = j + 0.5 - cy, dist = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      var edge = r - dist, nx = dx / dist, ny = dy / dist;
      var k = (i * w ? 0 : 0) + (j * w + i) * 4, m = 0;
      if (edge >= 0 && edge < bezel) { var t = 1 - edge / bezel; m = t * t * (3 - 2 * t); } // curva suave tipo menisco
      d[k] = 128 - nx * m * 127; d[k + 1] = 128 - ny * m * 127; d[k + 2] = 128; d[k + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    return c.toDataURL();
  }
  function defs() {
    if (document.getElementById("lg-defs")) return;
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("id", "lg-defs"); svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    var map = refractMap(240, 96, 34), map2 = refractMap(240, 96, 46);
    svg.innerHTML =
      '<filter id="lg-refract" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
      '<feImage href="' + map + '" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="m"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="m" scale="40" xChannelSelector="R" yChannelSelector="G"/></filter>' +
      '<filter id="lg-lens" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">' +
      '<feImage href="' + map2 + '" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="m"/>' +
      '<feDisplacementMap in="SourceGraphic" in2="m" scale="110" xChannelSelector="R" yChannelSelector="G"/></filter>';
    document.body.appendChild(svg);
  }

  /* ---------- selector deslizante en controles segmentados ---------- */
  var SEGS = ".seg, .subnav, .side .nav"; /* .pick es selección múltiple: no lleva selector deslizante */
  var ACTIVE = '[aria-pressed="true"], [aria-current="page"], [aria-current="true"], [aria-selected="true"]';
  var last = {};
  function key(el, i) { return (el.getAttribute("aria-label") || el.className.replace(/\s*lg-\S+/g, "")) + "#" + i; }
  function place(seg, i) {
    var a = seg.querySelector(":scope > " + ACTIVE.split(", ").join(", :scope > "));
    var th = seg.querySelector(":scope > .lg-thumb");
    if (!a) { if (th) th.remove(); return; }
    if (!th) { th = document.createElement("span"); th.className = "lg-thumb"; th.setAttribute("aria-hidden", "true"); seg.insertBefore(th, seg.firstChild); }
    var k = key(seg, i), to = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
    seg.dataset.lgKey = k;
    var from = last[k];
    var set = function (p) { th.style.transform = "translate(" + p.x + "px," + p.y + "px)"; th.style.width = p.w + "px"; th.style.height = p.h + "px"; };
    if (from && (from.x !== to.x || from.w !== to.w) && !th.dataset.on) {
      th.style.transition = "none"; set(from); th.offsetWidth;
      th.style.transition = ""; th.classList.add("lg-moving"); set(to);
      setTimeout(function () { th.classList.remove("lg-moving"); }, 460);
    } else set(to);
    th.dataset.on = "1"; last[k] = to;
  }
  function attach() {
    var segs = document.querySelectorAll(SEGS), n = {};
    segs.forEach(function (s) {
      if (!s.querySelector(":scope > button, :scope > a")) return;
      s.classList.add("lg-seg");
      var base = s.getAttribute("aria-label") || s.className; n[base] = (n[base] || 0) + 1;
      place(s, n[base]);
    });
    tabbar();
  }

  /* ---------- barra de pestañas del área privada en el móvil ---------- */
  var IC = {
    jug: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0"/>',
    dash: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    sel: '<path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 20a6 6 0 0 1 12 0M14 14a6 6 0 0 1 8 6"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    inf: '<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>',
    tor: '<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6"/>',
    exp: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'
  };
  function tabbar() {
    var s = document.querySelector('header.top .seg[aria-label="Sección"]');
    if (!s || s.dataset.lgTabs) return;
    s.dataset.lgTabs = "1"; s.classList.add("lg-tabs");
    s.querySelectorAll("button").forEach(function (b) {
      var t = b.textContent.trim(), k = /^Jug/.test(t) ? "jug" : /^Dash/.test(t) ? "dash" : /^Sel/.test(t) ? "sel" : /^Cal/.test(t) ? "cal" : /^Tor/.test(t) ? "tor" : /^(Exp|Com)/.test(t) ? "exp" : "inf";
      b.innerHTML = '<svg class="lg-ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg><span class="lg-l">' + t + '</span><span class="lg-s" aria-hidden="true">' + t.replace(" 2027", "").replace("Expediciones", "Viajes") + "</span>";
    });
  }

  /* ---------- pulsar: el cristal se enciende y se encoge un poco ---------- */
  document.addEventListener("pointerdown", function (e) {
    var b = e.target.closest(".btn, .icon-btn, .lg-seg > button, .lg-seg > a, .teeb, .theme-btn, .mode-btn");
    if (!b) return;
    b.classList.add("lg-press");
    var seg = b.parentElement && b.parentElement.classList.contains("lg-seg") ? b.parentElement : null;
    var th = seg && seg.querySelector(":scope > .lg-thumb");
    if (th && !b.matches(ACTIVE)) {
      // el selector sale ya hacia la opción pulsada; al redibujarse la página empieza donde se quedó (sin saltos ni doble animación)
      var to = { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight };
      th.classList.add("lg-moving");
      th.style.transform = "translate(" + to.x + "px," + to.y + "px)"; th.style.width = to.w + "px"; th.style.height = to.h + "px";
      setTimeout(function () { th.classList.remove("lg-moving"); }, 460);
      if (seg.dataset.lgKey) last[seg.dataset.lgKey] = to;
      seg.querySelectorAll(":scope > button, :scope > a").forEach(function (x) { x.classList.toggle("lg-to", x === b); });
    }
    var up = function () { b.classList.remove("lg-press"); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", up); };
    document.addEventListener("pointerup", up); document.addEventListener("pointercancel", up);
  }, { passive: true });

  var raf = 0;
  function sched() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; attach(); }); }
  function start() {
    defs(); attach();
    // se coloca en el mismo instante en que se redibuja la página (antes de pintar): sin parpadeos
    var busy = false;
    new MutationObserver(function () { if (busy) return; busy = true; try { attach(); } finally { busy = false; } }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed", "aria-current", "aria-selected"] });
    addEventListener("resize", sched);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(sched);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
