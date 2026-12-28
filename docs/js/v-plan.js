/* Pantalla 1: Plan de vuelo + estado de la descarga offline. */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon, UI = App.UI;

  var TIPOS = {
    guia: ["book", "Guía"], frases: ["chat", "Frases"], oido: ["headphones", "Oído"],
    repaso: ["repeat", "Repaso"], dialogos: ["headphones", "Diálogos"], trampas: ["warn", "Trampas"]
  };

  function stepHref(s) {
    var cat = s.cat && App.Data.byCat[s.cat] ? s.cat : "";
    switch (s.tipo) {
      case "guia": return "#/guia/pronunciacion";
      case "frases": return cat ? "#/frases/" + encodeURIComponent(cat) : "#/frases";
      case "oido": return cat ? "#/oido?src=" + encodeURIComponent("cat:" + cat) : "#/oido";
      case "repaso": return cat ? "#/repaso?cat=" + encodeURIComponent(cat) : "#/repaso";
      case "dialogos": return "#/oido?src=dlgs";
      case "trampas": return "#/guia/falsos";
      default: return "#/frases";
    }
  }

  /* Tarjeta de estado offline (también se usa en Ajustes). */
  function offlineCard() {
    var title = h("strong", { class: "off-title" });
    var detail = h("span", { class: "off-detail muted" });
    var bar = UI.bar(0, "bar-off");
    var retry = h("button", { type: "button", class: "btn small", text: "Reintentar", onclick: function () { App.Offline.start(); } });
    var reload = h("button", { type: "button", class: "btn small primary", text: "Recargar", onclick: function () { location.reload(); } });
    var mark = h("span", { class: "off-mark" });
    var card = h("section", { class: "card off", "aria-live": "polite" },
      mark, h("div", { class: "off-body" }, title, detail, bar), h("div", { class: "off-actions" }, retry, reload));
    function sync() {
      var s = App.Offline.state;
      card.dataset.status = s.status;
      title.textContent = App.Offline.label();
      App.clear(mark).appendChild(icon(s.status === "done" || s.status === "embed" ? "check" : s.status === "error" || s.status === "nomanifest" || s.status === "unsupported" ? "warn" : "download"));
      var d = "";
      if (s.status === "downloading") d = App.fmtBytes(s.loaded) + " de " + App.fmtBytes(s.total) + ". No cierres la app.";
      else if (s.status === "done") d = s.updated ? "Hay una versión nueva descargada. Recarga para usarla." : "Audio y contenido guardados en el teléfono" + (s.total > 1 ? " (" + App.fmtBytes(s.total) + ")." : ".");
      else if (s.status === "error") d = (s.msg || "Faltan archivos") + ". Conéctate a internet y reintenta antes de volar.";
      else if (s.status === "nomanifest") d = (s.msg || "Sin conexión") + ". Abre la app con internet para descargar el audio.";
      else if (s.status === "unsupported") d = "Ábrela en Chrome desde su dirección https para poder guardarla.";
      else if (s.status === "embed") d = "Este archivo ya contiene el contenido y el audio.";
      detail.textContent = d;
      bar.hidden = !(s.status === "downloading" || s.status === "error" || s.status === "checking");
      bar.set(s.pct);
      retry.hidden = !(s.status === "error" || s.status === "nomanifest");
      reload.hidden = !(s.status === "done" && s.updated);
    }
    sync();
    card._off = App.on("offline", sync);
    return card;
  }
  UI.offlineCard = offlineCard;

  function render(root) {
    var D = App.Data, S = App.Store;
    var off = offlineCard();
    root.appendChild(off);

    var cleanups = [off._off];

    if (App.installPrompt) {
      var ib = h("button", { type: "button", class: "btn wide install" }, icon("download"), h("span", { text: "Instalar en el teléfono" }));
      ib.addEventListener("click", function () {
        var p = App.installPrompt;
        if (!p) return;
        p.prompt();
        App.installPrompt = null;
        ib.remove();
      });
      root.appendChild(ib);
    }

    if (!D.plan.length) {
      root.appendChild(UI.empty(D.phrases.length
        ? "Todavía no hay un plan de estudio cargado. Empieza por Frases y Oído."
        : "No se pudo cargar el contenido. Abre la app con internet una vez para descargarlo."));
      root.appendChild(h("div", { class: "quick" },
        h("a", { class: "btn wide", href: "#/frases" }, icon("chat"), h("span", { text: "Ir a Frases" })),
        h("a", { class: "btn wide", href: "#/oido" }, icon("headphones"), h("span", { text: "Ir a Oído" }))));
      return function () { cleanups.forEach(function (c) { c(); }); };
    }

    var totalSteps = 0, totalMin = 0;
    D.plan.forEach(function (b) { totalSteps += b.pasos.length; totalMin += b.minutos; });
    function doneCount() {
      var n = 0;
      D.plan.forEach(function (b) { b.pasos.forEach(function (s, i) { if (S.planDone(b.id + ":" + i)) n++; }); });
      return n;
    }
    var totalBar = UI.bar(0, "bar-big");
    var totalTxt = h("span", { class: "sum-txt" });
    var hours = Math.floor(totalMin / 60), mins = totalMin % 60;
    root.appendChild(h("section", { class: "summary" },
      h("div", { class: "sum-row" },
        h("h2", { text: "Tu plan de vuelo" }),
        totalMin ? h("span", { class: "sum-time", text: (hours ? hours + " h " : "") + (mins ? mins + " min" : "") }) : null),
      totalBar, totalTxt));
    function syncTotal() {
      var n = doneCount();
      totalBar.set(totalSteps ? n * 100 / totalSteps : 0);
      totalTxt.textContent = n + " de " + totalSteps + " pasos completados";
    }

    var firstOpen = false;
    D.plan.forEach(function (b, bi) {
      var count = h("span", { class: "blk-count" });
      var steps = h("ul", { class: "steps" });
      function syncBlock() {
        var n = 0;
        b.pasos.forEach(function (s, i) { if (S.planDone(b.id + ":" + i)) n++; });
        count.textContent = n + "/" + b.pasos.length;
        det.classList.toggle("done", b.pasos.length > 0 && n === b.pasos.length);
        return n === b.pasos.length;
      }
      b.pasos.forEach(function (s, i) {
        var key = b.id + ":" + i;
        var tipo = TIPOS[s.tipo] || ["chevron", ""];
        var cb = h("input", { type: "checkbox", class: "step-check", checked: S.planDone(key), "aria-label": "Marcar como hecho: " + s.texto });
        var li = h("li", { class: "step" + (S.planDone(key) ? " done" : "") },
          h("label", { class: "step-box" }, cb, h("span", { class: "step-tick", "aria-hidden": "true" }, icon("check"))),
          h("a", { class: "step-link", href: stepHref(s) },
            h("span", { class: "step-kind" }, icon(tipo[0]), h("span", { text: tipo[1] + (s.cat && D.catByKey[s.cat] ? " · " + D.catTitle(s.cat) : "") })),
            h("span", { class: "step-text", text: s.texto || tipo[1] })),
          h("span", { class: "step-go", "aria-hidden": "true" }, icon("chevron")));
        cb.addEventListener("change", function () {
          S.setPlanDone(key, cb.checked);
          li.classList.toggle("done", cb.checked);
          syncBlock(); syncTotal();
        });
        steps.appendChild(li);
      });
      var det = h("details", { class: "block" },
        h("summary", { class: "blk-head" },
          h("span", { class: "blk-num", text: String(bi + 1).padStart(2, "0") }),
          h("span", { class: "blk-title" }, h("strong", { text: b.titulo }),
            h("small", { text: (b.minutos ? b.minutos + " min" : "") })),
          count),
        b.descripcion ? h("p", { class: "blk-desc", text: b.descripcion }) : null,
        steps);
      var complete = syncBlock();
      if (!complete && !firstOpen) { det.open = true; firstOpen = true; }
      root.appendChild(det);
    });
    syncTotal();

    return function () { cleanups.forEach(function (c) { c(); }); };
  }

  App.views.plan = { title: "Plan de vuelo", nav: "plan", render: render };
})();
