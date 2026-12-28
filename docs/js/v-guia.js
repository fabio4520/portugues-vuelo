/* Pantalla 6: Trampas y guía — falsos amigos, errores típicos, pronunciación y gramática. */
(function () {
  "use strict";
  var App = window.App, h = App.h, UI = App.UI;
  var TABS = [["falsos", "Falsos amigos"], ["errores", "Errores típicos"], ["pronunciacion", "Pronunciación"], ["gramatica", "Gramática"]];

  /* Ejemplo con audio: usa la clave si el texto coincide con algo grabado; si no, voz del teléfono. */
  function example(ex) {
    var pt = String(ex.pt || ""), key = pt ? App.Audio.keyForText(pt) : "";
    return h("li", { class: "example" },
      h("div", { class: "example-text" },
        h("span", { class: "example-pt", lang: "pt-BR", text: pt }),
        App.pronNode(ex.pron ? String(ex.pron) : App.ptToPron(pt), "pron example-pron"),
        ex.es ? h("span", { class: "example-es", text: String(ex.es) }) : null),
      UI.audioBtn(key, { text: pt, label: "", cls: "icon-only" }));
  }
  function examples(list) {
    if (!Array.isArray(list) || !list.length) return null;
    return h("ul", { class: "examples" }, list.filter(function (e) { return e && e.pt; }).map(example));
  }
  function table(t) {
    if (!t || !Array.isArray(t.filas) || !t.filas.length) return null;
    var tb = h("table", { class: "table" });
    if (Array.isArray(t.cabecera) && t.cabecera.length) {
      tb.appendChild(h("thead", null, h("tr", null, t.cabecera.map(function (c) { return h("th", { scope: "col", text: String(c == null ? "" : c) }); }))));
    }
    tb.appendChild(h("tbody", null, t.filas.filter(Array.isArray).map(function (row) {
      return h("tr", null, row.map(function (c, i) {
        return h(i === 0 ? "th" : "td", i === 0 ? { scope: "row", text: String(c == null ? "" : c) } : { lang: "pt-BR", text: String(c == null ? "" : c) });
      }));
    })));
    return h("div", { class: "table-wrap" }, tb);
  }

  function falsos(root) {
    var list = App.Data.traps.falsos_amigos;
    if (!list.length) { root.appendChild(UI.empty("No hay falsos amigos cargados.")); return null; }
    root.appendChild(h("p", { class: "muted intro", text: "Palabras que se parecen al español pero significan otra cosa. Son las que más confunden." }));
    var box = h("div", { class: "cards" });
    root.appendChild(box);
    return UI.lazyList(box, list, function (f) {
      var key = f.id && App.Audio.has(String(f.id)) ? String(f.id) : "";
      return h("article", { class: "card falso" },
        h("p", { class: "pt", lang: "pt-BR", text: String(f.pt) }),
        f.pron ? h("p", { class: "pron-line" }, App.pronNode(String(f.pron))) : null,
        h("p", { class: "means" }, h("span", { class: "lbl ok", text: "Significa" }), h("span", { text: String(f.significa || "") })),
        f.no_es ? h("p", { class: "means" }, h("span", { class: "lbl bad", text: "No es" }), h("span", { text: String(f.no_es) })) : null,
        f.ejemplo_pt ? h("div", { class: "ejemplo-row" },
          h("p", { class: "ejemplo" }, h("span", { lang: "pt-BR", text: String(f.ejemplo_pt) }), f.ejemplo_es ? h("small", { text: String(f.ejemplo_es) }) : null),
          UI.audioBtn(key, { text: String(f.ejemplo_pt), label: "", cls: "icon-only" })) : null);
    }, 30);
  }

  function errores(root) {
    var list = App.Data.traps.errores;
    if (!list.length) { root.appendChild(UI.empty("No hay errores típicos cargados.")); return null; }
    root.appendChild(h("p", { class: "muted intro", text: "Lo que un hispanohablante suele decir mal, y cómo se dice de verdad." }));
    var box = h("div", { class: "cards" });
    root.appendChild(box);
    return UI.lazyList(box, list, function (e) {
      var bien = String(e.bien || "");
      return h("article", { class: "card error" },
        e.mal ? h("p", { class: "mal" }, h("span", { class: "lbl bad", text: "Mal" }), h("s", { lang: "pt-BR", text: String(e.mal) })) : null,
        h("div", { class: "ejemplo-row" },
          h("p", { class: "bien" }, h("span", { class: "lbl ok", text: "Bien" }), h("strong", { lang: "pt-BR", text: bien })),
          UI.audioBtn(App.Audio.keyForText(bien), { text: bien, label: "", cls: "icon-only" })),
        h("p", { class: "pron-line" }, App.pronNode(App.ptToPron(bien))),
        e.explicacion ? h("p", { class: "explain", text: String(e.explicacion) }) : null);
    }, 30);
  }

  function fichas(root, list, kind) {
    if (!list.length) { root.appendChild(UI.empty(kind === "p" ? "No hay reglas de pronunciación cargadas." : "No hay fichas de gramática cargadas.")); return; }
    root.appendChild(h("p", { class: "muted intro", text: kind === "p"
      ? "Las reglas que más cambian respecto al español. Toca cada una para ver ejemplos."
      : "Lo justo de gramática para armar tus propias frases." }));
    list.forEach(function (g, i) {
      var det = h("details", { class: "ficha" },
        h("summary", null, h("span", { class: "ficha-n", text: String(i + 1) }), h("span", { class: "ficha-t", text: String(g.titulo) })),
        h("div", { class: "ficha-body" },
          g.regla ? h("p", { text: String(g.regla) }) : null,
          g.explicacion ? h("p", { text: String(g.explicacion) }) : null,
          table(g.tabla),
          examples(g.ejemplos)));
      if (i === 0) det.open = true;
      root.appendChild(det);
    });
  }

  function render(root, r) {
    var tab = r.args[0];
    if (!TABS.some(function (t) { return t[0] === tab; })) tab = "falsos";
    root.appendChild(h("div", { class: "tabs" }, UI.chips(TABS, tab, function (v) { App.go("#/guia/" + v, true); }, "Secciones")));
    var body = h("div", { class: "guia-body" });
    root.appendChild(body);
    var stop = null;
    if (tab === "falsos") stop = falsos(body);
    else if (tab === "errores") stop = errores(body);
    else if (tab === "pronunciacion") fichas(body, App.Data.guide.pronunciacion, "p");
    else fichas(body, App.Data.guide.gramatica, "g");
    return function () { if (stop) stop(); };
  }

  App.views.guia = { title: "Trampas y guía", nav: "guia", flat: true, render: render };
})();
