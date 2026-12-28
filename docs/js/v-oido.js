/* Pantalla 3: Oído — reproductor continuo con modos escuchar / recordar / shadowing y diálogos. */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon, UI = App.UI;

  var MODES = {
    escuchar: "Oyes el portugués, una pausa y la traducción.",
    recordar: "Oyes el español, respondes en voz alta, y luego la respuesta lenta y normal.",
    shadowing: "Oyes lento, repites; oyes normal, repites. Imita el ritmo."
  };
  var CUE_TXT = {
    escuchar: { pt: "Portugués", es: "Español", slow: "Portugués lento", pause: "…" },
    recordar: { pt: "Así se dice", es: "¿Cómo se dice en portugués?", slow: "Despacio", pause: "Tu turno: dilo en voz alta" },
    shadowing: { pt: "Velocidad normal", es: "Español", slow: "Despacio", pause: "Repite en voz alta" }
  };

  function defaultSource() {
    var D = App.Data, S = App.Store.settings;
    if (S.oidoSrc && validSource(S.oidoSrc)) return S.oidoSrc;
    for (var i = 0; i < D.categories.length; i++) {
      if ((D.byCat[D.categories[i].key] || []).length) return "cat:" + D.categories[i].key;
    }
    return D.dialogs.length ? "dlgs" : "";
  }
  function validSource(src) {
    var D = App.Data;
    if (src === "fav" || src === "pri1") return D.phrases.length > 0;
    if (src === "dlgs") return D.dialogs.length > 0;
    if (src.indexOf("dlg:") === 0) return D.dialogs.some(function (d) { return d.id === src.slice(4); });
    if (src.indexOf("cat:") === 0) return (D.byCat[src.slice(4)] || []).length > 0;
    return false;
  }

  function render(root, r) {
    var D = App.Data, P = App.Player, S = App.Store;
    if (!D.phrases.length && !D.dialogs.length) {
      root.appendChild(UI.empty("No hay contenido para escuchar. Abre la app con internet una vez para descargarlo."));
      return null;
    }
    var want = r.q.src && validSource(r.q.src) ? r.q.src : (P.state.source || defaultSource());
    if (want !== P.state.source || !P.state.queue.length) P.load(want);
    if (want !== S.settings.oidoSrc) { S.settings.oidoSrc = want; S.saveSettings(); }

    /* ----- fuente ----- */
    var sel = h("select", { class: "select", "aria-label": "Qué escuchar" });
    var g1 = h("optgroup", { label: "Frases" });
    g1.appendChild(h("option", { value: "pri1", text: "Imprescindibles" }));
    g1.appendChild(h("option", { value: "fav", text: "Favoritos (" + S.favCount() + ")" }));
    D.categories.forEach(function (c) {
      var n = (D.byCat[c.key] || []).length;
      if (n) g1.appendChild(h("option", { value: "cat:" + c.key, text: c.titulo + " (" + n + ")" }));
    });
    if (D.phrases.length) sel.appendChild(g1);
    if (D.dialogs.length) {
      var g2 = h("optgroup", { label: "Diálogos" });
      g2.appendChild(h("option", { value: "dlgs", text: "Todos los diálogos (" + D.dialogs.length + ")" }));
      D.dialogs.forEach(function (d) { g2.appendChild(h("option", { value: "dlg:" + d.id, text: d.titulo })); });
      sel.appendChild(g2);
    }
    sel.value = P.state.source;
    sel.addEventListener("change", function () {
      P.load(sel.value, true);
      S.settings.oidoSrc = sel.value; S.saveSettings();
      App.go("#/oido", true);
    });
    root.appendChild(h("label", { class: "field" }, h("span", { class: "field-label", text: "Qué escuchar" }), sel));

    /* ----- modo ----- */
    var modeHint = h("p", { class: "muted mode-hint" });
    root.appendChild(UI.chips([["escuchar", "Escuchar"], ["recordar", "Recordar"], ["shadowing", "Shadowing"]], S.settings.mode,
      function (v) { S.setSetting("mode", v); syncAll(); }, "Modo"));
    root.appendChild(modeHint);

    /* ----- ahora suena ----- */
    var counter = h("span", { class: "np-count" });
    var phase = h("span", { class: "np-phase" });
    var npPt = h("p", { class: "np-pt", lang: "pt-BR" });
    var npPron = h("p", { class: "pron-line np-pron" });
    var npEs = h("p", { class: "np-es" });
    var npMsg = h("p", { class: "np-msg muted" });
    var lines = h("ol", { class: "lines" });
    var dlgCtx = h("p", { class: "muted dlg-ctx" });
    var btnPlay = h("button", { type: "button", class: "btn primary play-big", "aria-label": "Reproducir", onclick: function () { P.toggle(); } });
    var tools = h("span", { class: "np-tools" });
    var card = h("section", { class: "card np" },
      h("div", { class: "np-top" }, counter),
      h("div", { class: "np-text" }, npPt, npPron, npEs),
      h("div", { class: "np-mid" }, phase, tools),
      dlgCtx, lines, npMsg,
      h("div", { class: "np-ctl" },
        h("button", { type: "button", class: "btn icon-only ctl", "aria-label": "Anterior", onclick: function () { P.prev(); } }, icon("prev")),
        btnPlay,
        h("button", { type: "button", class: "btn icon-only ctl", "aria-label": "Siguiente", onclick: function () { P.next(); } }, icon("next"))));
    root.appendChild(card);

    /* ----- ajustes ----- */
    root.appendChild(UI.section("Ajustes de escucha"));
    root.appendChild(h("div", { class: "card opts" },
      h("div", { class: "opt" }, h("span", { class: "field-label", text: "Pausa para responder" }),
        UI.chips([["auto", "Según la frase"], ["1", "1 s"], ["2", "2 s"], ["3", "3 s"], ["5", "5 s"]], S.settings.pause,
          function (v) { S.setSetting("pause", v); }, "Pausa")),
      h("div", { class: "opt" }, h("span", { class: "field-label", text: "Repeticiones de cada una" }),
        UI.chips([["1", "1"], ["2", "2"], ["3", "3"]], S.settings.reps, function (v) { S.setSetting("reps", Number(v)); }, "Repeticiones")),
      UI.toggle("Ocultar el texto", S.settings.hideText, function (v) { S.setSetting("hideText", v); syncAll(); }, "Solo oído, sin leer"),
      UI.toggle("Solo imprescindibles", S.settings.onlyPri1, function (v) { S.setSetting("onlyPri1", v); }),
      UI.toggle("Orden aleatorio", S.settings.shuffle, function (v) { S.setSetting("shuffle", v); }),
      UI.toggle("Mantener la pantalla encendida", S.settings.wake, function (v) { S.setSetting("wake", v); },
        navigator.wakeLock ? "Mientras suena" : "No disponible en este navegador")));
    root.appendChild(h("p", { class: "muted tip", text: "Con la pantalla bloqueada sigue sonando y puedes pausar o saltar desde la notificación. Si se detiene, vuelve a la app y toca reproducir." }));

    /* ----- sincronización con el reproductor ----- */
    var shownKey = "";
    function buildLines(item) {
      App.clear(lines);
      if (!item || item.kind !== "d") { lines.hidden = true; dlgCtx.hidden = true; return; }
      lines.hidden = false;
      dlgCtx.hidden = !item.d.contexto;
      dlgCtx.textContent = item.d.contexto;
      item.d.lineas.forEach(function (l, i) {
        var li = h("li", { class: "line who-" + (l.quien === "B" ? "b" : "a") },
          h("button", { type: "button", class: "line-btn", onclick: function () { P.seekLine(i); } },
            h("span", { class: "who", text: l.quien }),
            h("span", { class: "line-body" },
              h("span", { class: "line-pt", lang: "pt-BR", text: l.pt }),
              l.pron ? App.pronNode(l.pron, "pron line-pron") : null,
              h("span", { class: "line-es", text: l.es }))));
        lines.appendChild(li);
      });
    }
    function syncAll() {
      var st = P.state, item = P.current(), mode = S.settings.mode, hide = S.settings.hideText;
      modeHint.textContent = item && item.kind === "d"
        ? (mode === "escuchar" ? "Diálogo seguido, línea por línea." : "Diálogo con pausas para que repitas cada línea.")
        : MODES[mode];
      counter.textContent = st.queue.length ? (st.idx + 1) + " / " + st.queue.length + (st.title ? " · " + st.title : "") : "Lista vacía";
      /* la clave incluye el id: al barajar o filtrar cambia la frase sin cambiar la posición */
      var key = st.source + "#" + st.idx + "#" + st.queue.length + "#" + (item ? (item.kind === "p" ? item.p.id : item.d.id) : "");
      if (key !== shownKey) {
        shownKey = key; buildLines(item);
        App.clear(tools);
        if (item && item.kind === "p") {
          tools.appendChild(App.UI.favBtn(item.p.id));
          tools.appendChild(App.UI.showBtn(item.p.pt, item.p.es, item.p.id));
        }
      }
      card.classList.toggle("hide-text", !!hide);
      card.classList.toggle("is-dialog", !!item && item.kind === "d");
      if (item && item.kind === "p") {
        var p = item.p;
        var veil = st.playing && mode === "recordar" && (st.cue === "es" || st.cue === "pause" || st.cue === "");
        npPt.textContent = hide ? "Texto oculto" : veil ? "· · ·" : p.pt;
        App.clear(npPron);
        if (!hide && !veil && p.pron) npPron.appendChild(App.pronNode(p.pron));
        npEs.textContent = hide ? "" : p.es;
        npPt.classList.toggle("veil", hide || veil);
      } else if (item) {
        npPt.textContent = item.d.titulo;
        npPt.classList.remove("veil");
        App.clear(npPron); npEs.textContent = "";
      } else {
        npPt.textContent = st.source === "fav" ? "Aún no tienes favoritos" : "Nada que reproducir";
        App.clear(npPron); npEs.textContent = st.source === "fav" ? "Marca frases con la estrella y aparecerán aquí." : "";
      }
      var cueTxt = (CUE_TXT[mode] || CUE_TXT.escuchar)[st.cue] || "";
      phase.textContent = st.loading ? "Cargando…" : st.playing ? cueTxt : "";
      phase.dataset.cue = st.playing ? st.cue : "";
      npMsg.textContent = st.msg || "";
      npMsg.hidden = !st.msg;
      App.clear(btnPlay).appendChild(icon(st.playing ? "pause" : "play"));
      btnPlay.setAttribute("aria-label", st.playing ? "Pausar" : "Reproducir");
      btnPlay.disabled = !st.queue.length;
      Array.prototype.forEach.call(lines.children, function (li, i) {
        var on = st.line === i && (st.playing || P.isAlive());
        if (on !== li.classList.contains("on")) {
          li.classList.toggle("on", on);
          if (on && st.playing) lines.scrollTop = Math.max(0, li.offsetTop - (lines.clientHeight - li.offsetHeight) / 2);
        }
      });
      if (sel.value !== st.source && st.source) sel.value = st.source;
    }
    syncAll();
    var off = App.on("player", syncAll);
    return function () { off(); };
  }

  App.views.oido = { title: "Oído", nav: "oido", render: render };
})();
