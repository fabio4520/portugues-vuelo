/* Pantalla 7: SOS. Además: Ajustes y Ayuda. */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon, UI = App.UI;

  /* ================= SOS ================= */
  var NUMS = [["190", "Policía", "Polícia Militar"], ["192", "Ambulancia", "SAMU"], ["193", "Bomberos", "Bombeiros"]];

  function sos(root) {
    var D = App.Data;
    root.appendChild(h("p", { class: "sos-lead", text: "Emergencias en Brasil. Llamadas gratuitas desde cualquier teléfono." }));
    root.appendChild(h("div", { class: "sos-calls" }, NUMS.map(function (n) {
      return h("a", { class: "sos-call", href: "tel:" + n[0], "aria-label": "Llamar al " + n[0] + ", " + n[1] },
        h("span", { class: "sos-num", text: n[0] }),
        h("span", { class: "sos-who" }, h("strong", { text: n[1] }), h("small", { text: n[2] })),
        icon("phone"));
    })));

    var list = [];
    ["problemas", "salud"].forEach(function (k) {
      (D.byCat[k] || []).forEach(function (p) { if (p.pri === 1) list.push(p); });
    });
    if (!list.length) {
      ["problemas", "salud"].forEach(function (k) { list = list.concat((D.byCat[k] || []).slice(0, 12)); });
    }
    root.appendChild(UI.section("Frases de emergencia", "Toca el botón de ampliar para enseñarle la frase a alguien."));
    if (!list.length) {
      root.appendChild(UI.empty("No hay frases de emergencia cargadas."));
      return null;
    }
    var box = h("div", { class: "cards" });
    root.appendChild(box);
    return UI.lazyList(box, list, function (p) { return UI.phraseCard(p, { big: true }); }, 20);
  }
  App.views.sos = { title: "SOS", nav: "", back: "#/plan", cls: "view-sos", render: function (root) { return sos(root); } };

  /* ================= Ajustes ================= */
  function swVersion() {
    return new Promise(function (resolve) {
      try {
        var c = navigator.serviceWorker && navigator.serviceWorker.controller;
        if (!c) { resolve(""); return; }
        var ch = new MessageChannel();
        ch.port1.onmessage = function (ev) { resolve((ev.data && ev.data.version) || ""); };
        c.postMessage({ type: "version" }, [ch.port2]);
        setTimeout(function () { resolve(""); }, 1500);
      } catch (e) { resolve(""); }
    });
  }

  function ajustes(root) {
    var S = App.Store, D = App.Data;
    root.appendChild(UI.section("Apariencia"));
    root.appendChild(h("div", { class: "card opts" },
      h("div", { class: "opt" }, h("span", { class: "field-label", text: "Tema" }),
        UI.chips([["dark", "Oscuro"], ["light", "Claro"]], S.settings.theme, function (v) { S.setSetting("theme", v); App.applyTheme(); }, "Tema"))));

    root.appendChild(UI.section("Audio"));
    root.appendChild(h("div", { class: "card opts" },
      h("div", { class: "opt" }, h("span", { class: "field-label", text: "Velocidad del audio" }),
        UI.chips([["0.8", "0,8×"], ["0.9", "0,9×"], ["1", "Normal"], ["1.1", "1,1×"]], S.settings.rate, function (v) { S.setSetting("rate", Number(v)); }, "Velocidad")),
      h("p", { class: "muted", text: "Cada frase tiene además su versión lenta en el botón «Lento»." })));

    root.appendChild(UI.section("Uso sin internet"));
    var off = UI.offlineCard();
    root.appendChild(off);
    var storage = h("p", { class: "muted" });
    root.appendChild(storage);
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (e) {
        var txt = "Espacio usado por la app: " + App.fmtBytes(e.usage || 0) + ".";
        if (navigator.storage.persisted) {
          navigator.storage.persisted().then(function (p) {
            storage.textContent = txt + (p ? " Almacenamiento protegido: Android no lo borrará solo." : " Instala la app en la pantalla de inicio para que Android no borre los datos.");
          }, function () { storage.textContent = txt; });
        } else storage.textContent = txt;
      }, function () { /* nada */ });
    }
    var redl = h("button", { type: "button", class: "btn wide" }, icon("download"), h("span", { text: "Volver a descargar todo" }));
    redl.addEventListener("click", function () {
      if (!App.Offline.supported()) { App.toast("No disponible en este modo"); return; }
      if (navigator.onLine === false) { App.toast("Necesitas internet para volver a descargar", 3500); return; }
      if (!window.confirm("Se volverán a bajar todos los archivos. Hazlo solo con internet. ¿Continuar?")) return;
      App.Offline.start(true);
    });
    root.appendChild(redl);

    root.appendChild(UI.section("Tu progreso", S.persistent ? "" : "Este modo no permite guardar: el progreso se pierde al cerrar."));
    var exportBtn = h("button", { type: "button", class: "btn wide", text: "Exportar progreso" });
    var area = h("textarea", { class: "input export-area", rows: 4, readOnly: true, hidden: true, "aria-label": "Progreso exportado" });
    exportBtn.addEventListener("click", function () {
      var json = JSON.stringify(S.exportAll());
      area.hidden = false; area.value = json;
      try {
        var url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        var a = h("a", { href: url, download: "portugues-progreso-" + App.today() + ".json" });
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
        App.toast("Progreso exportado. También puedes copiar el texto.");
      } catch (e) { App.toast("Copia el texto para guardarlo"); }
    });
    var file = h("input", { type: "file", accept: "application/json,.json", class: "file-input", "aria-label": "Importar progreso" });
    file.addEventListener("change", function () {
      var f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) { App.toast("Archivo no válido: es demasiado grande.", 4000); file.value = ""; return; }
      var rd = new FileReader();
      rd.onload = function () {
        var res;
        try { res = S.importAll(JSON.parse(String(rd.result))); }
        catch (e) { res = { ok: false, error: "Archivo no válido: no es JSON." }; }
        App.toast(res.ok ? "Progreso importado" : res.error + " No se cambió nada.", 4500);
        file.value = "";
        if (res.ok) { App.applyTheme(); App.rerender(); }
      };
      rd.readAsText(f);
    });
    var clearBtn = h("button", { type: "button", class: "btn wide danger", text: "Borrar progreso" });
    clearBtn.addEventListener("click", function () {
      if (!window.confirm("Se borrarán favoritos, repaso y plan completado. No se puede deshacer. ¿Borrar?")) return;
      S.clearProgress();
      App.toast("Progreso borrado");
    });
    root.appendChild(h("div", { class: "stack" }, exportBtn, area,
      h("label", { class: "btn wide file-label" }, h("span", { text: "Importar progreso" }), file), clearBtn));

    root.appendChild(UI.section("Acerca de"));
    var ver = h("p", { class: "muted version" });
    var parts = ["Contenido: " + (App.Offline.state.version || App.Audio.version() || (D.embed ? "archivo único" : "sin versión")),
      D.phrases.length + " frases · " + D.dialogs.length + " diálogos · " + D.dictionary.length + " palabras · " + App.Audio.count() + " audios"];
    ver.textContent = parts.join(" · ");
    root.appendChild(ver);
    swVersion().then(function (v) { if (v) ver.textContent = parts.concat(["Service worker: " + v]).join(" · "); });
    root.appendChild(h("p", { class: "muted", text: "Sin cuentas, sin anuncios y sin enviar datos a ningún sitio: todo queda en tu teléfono." }));
    root.appendChild(h("a", { class: "btn wide", href: "#/ayuda" }, icon("help"), h("span", { text: "Ayuda" })));
    return off._off;
  }
  App.views.ajustes = { title: "Ajustes", nav: "", back: "#/plan", render: ajustes };

  /* ================= Ayuda ================= */
  var HELP = [
    ["Antes de despegar", [
      "Abre la app con internet y espera a que arriba, en Plan, diga «Lista para usar sin internet».",
      "En Chrome toca el menú ⋮ y elige «Agregar a pantalla principal» o «Instalar app». Así se abre como una app y Android no borra los datos.",
      "Pon el teléfono en modo avión y abre la app para comprobar que funciona."
    ]],
    ["Cómo estudiar en el vuelo", [
      "Sigue el Plan de vuelo en orden y marca cada paso al terminarlo.",
      "En Frases, escucha, repite en voz alta y marca con la estrella lo que quieras tener a mano.",
      "En Oído deja sonar una categoría con auriculares. «Recordar» te pregunta en español; «Shadowing» te hace repetir.",
      "En Repaso las frases vuelven justo cuando empiezas a olvidarlas. Sé sincero al calificarte."
    ]],
    ["En el viaje", [
      "Traductor busca al instante entre las frases y palabras guardadas, sin internet.",
      "El botón de ampliar muestra la frase en letra enorme para enseñársela a un brasileño.",
      "SOS, arriba a la derecha, tiene los teléfonos de emergencia y las frases para pedir ayuda."
    ]],
    ["Audio con la pantalla bloqueada", [
      "En Oído el audio sigue con la pantalla apagada y se controla desde la notificación.",
      "Si Android lo detiene tras mucho rato, abre la app y toca reproducir. Quitar el ahorro de batería a Chrome ayuda."
    ]],
    ["Voz del teléfono", [
      "Casi todo el audio viene grabado. Solo el texto libre de «¿Cómo se pronuncia?» y algunos ejemplos usan la voz del teléfono.",
      "Si no suena en portugués, instala la voz: Ajustes de Android → Sistema → Idiomas → Salida de texto a voz → motor de Google → Instalar datos de voz → Português (Brasil)."
    ]],
    ["Traducir texto libre", [
      "Esta app no traduce frases nuevas. Para eso usa Google Translate y descarga antes, con wifi, español y portugués para usarlos sin conexión."
    ]]
  ];
  function ayuda(root) {
    HELP.forEach(function (sec) {
      root.appendChild(h("section", { class: "card help" }, h("h2", { text: sec[0] }),
        h("ul", null, sec[1].map(function (t) { return h("li", { text: t }); }))));
    });
    return null;
  }
  App.views.ayuda = { title: "Ayuda", nav: "", back: "#/ajustes", render: ayuda };
})();
