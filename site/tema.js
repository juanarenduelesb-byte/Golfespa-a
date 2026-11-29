/* Vista previa del tema RFEG: ?tema=rfeg la activa en este navegador, ?tema=actual la quita. No afecta a nadie más. */
(function () {
  try {
    var q = new URLSearchParams(location.search).get("tema");
    if (q === "rfeg") localStorage.setItem("esp-tema", "rfeg");
    if (q === "actual") localStorage.removeItem("esp-tema");
    if (localStorage.getItem("esp-tema") === "rfeg") {
      document.documentElement.classList.add("rfeg");
      var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/tema-rfeg.css";
      document.head.appendChild(l);
    }
  } catch (e) {}
})();
