/* Tema RFEG: colores sólidos estilo Apple, vidrio con bordes y sin sombras. Se aplica en toda la web. */
(function () {
  try {
    document.documentElement.classList.add("rfeg");
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tema-rfeg.css";
    document.head.appendChild(l);
    localStorage.removeItem("esp-tema");
    /* capa premium del área privada (antes vista previa ?diseno=pro; ya es la de siempre) */
    localStorage.removeItem("esp-ui");
    if (location.pathname.indexOf("/privado") === 0) {
      document.documentElement.classList.add("ui-pro");
      var u = document.createElement("link"); u.rel = "stylesheet"; u.href = "/privado/pro-ui.css";
      document.head.appendChild(u);
    }
  } catch (e) {}
})();
