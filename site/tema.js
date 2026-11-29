/* Tema RFEG: colores sólidos estilo Apple, vidrio con bordes y sin sombras. Se aplica en toda la web. */
(function () {
  try {
    document.documentElement.classList.add("rfeg");
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tema-rfeg.css";
    document.head.appendChild(l);
    localStorage.removeItem("esp-tema");
  } catch (e) {}
})();
