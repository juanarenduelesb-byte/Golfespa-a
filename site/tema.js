/* Tema RFEG: colores sólidos estilo Apple, vidrio con bordes y sin sombras. Se aplica en toda la web. */
(function () {
  try {
    document.documentElement.classList.add("rfeg");
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tema-rfeg.css";
    document.head.appendChild(l);
    localStorage.removeItem("esp-tema");
    /* vista previa de la capa premium del área privada: ?diseno=pro la activa en este navegador, ?diseno=actual la quita */
    var q = new URLSearchParams(location.search).get("diseno");
    if (q === "pro") localStorage.setItem("esp-ui", "pro");
    if (q === "actual") localStorage.removeItem("esp-ui");
    if (location.pathname.indexOf("/privado") === 0 && localStorage.getItem("esp-ui") === "pro") {
      document.documentElement.classList.add("ui-pro");
      var u = document.createElement("link"); u.rel = "stylesheet"; u.href = "/privado/pro-ui.css";
      document.head.appendChild(u);
    }
  } catch (e) {}
})();
