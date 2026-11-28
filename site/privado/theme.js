/* Tema claro/oscuro antes de pintar (sin parpadeo). Comparte la preferencia con la web pública. */
(function () {
  try {
    var t = localStorage.getItem("esp-theme");
    if (t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t);
  } catch (e) {}
})();
