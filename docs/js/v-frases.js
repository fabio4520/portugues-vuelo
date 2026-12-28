/* Pantalla 2: Frases por categoría, con filtros. */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon, UI = App.UI;
  var filters = {};

  function seenCount(list) {
    var n = 0;
    list.forEach(function (p) { if (App.Srs.box(p.id) > 0) n++; });
    return n;
  }

  function catRow(href, title, desc, count, pct, cls) {
    return h("a", { class: "row cat" + (cls ? " " + cls : ""), href: href },
      h("span", { class: "row-main" },
        h("strong", { text: title }),
        desc ? h("small", { text: desc }) : null,
        pct == null ? null : UI.bar(pct, "bar-thin")),
      h("span", { class: "row-count", text: String(count) }),
      h("span", { class: "row-go", "aria-hidden": "true" }, icon("chevron")));
  }

  function renderList(root) {
    var D = App.Data;
    if (!D.phrases.length) {
      root.appendChild(UI.empty("No hay frases cargadas. Abre la app con internet una vez para descargar el contenido."));
      return;
    }
    var favN = App.Store.favCount();
    var pri1 = D.phrases.filter(function (p) { return p.pri === 1; });
    root.appendChild(h("div", { class: "list" },
      catRow("#/frases/_pri1", "Imprescindibles", "Lo que más vas a usar, de todas las categorías", pri1.length, null, "special"),
      catRow("#/frases/_fav", "Favoritos", favN ? "Las que marcaste con la estrella" : "Marca frases con la estrella para tenerlas aquí", favN, null, "special")));
    root.appendChild(UI.section("Categorías"));
    var list = h("div", { class: "list" });
    D.categories.forEach(function (c) {
      var items = D.byCat[c.key] || [];
      if (!items.length) return;
      var seen = seenCount(items);
      list.appendChild(catRow("#/frases/" + encodeURIComponent(c.key), c.titulo, c.desc, items.length, seen * 100 / items.length));
    });
    root.appendChild(list);
  }

  function renderCat(root, key) {
    var D = App.Data, base, title, desc = "";
    if (key === "_fav") { base = D.favPhrases(); title = "Favoritos"; }
    else if (key === "_pri1") { base = D.phrases.filter(function (p) { return p.pri === 1; }); title = "Imprescindibles"; }
    else { base = D.byCat[key] || []; title = D.catTitle(key); desc = D.catByKey[key] ? D.catByKey[key].desc : ""; }
    App.setTitle(title);

    var src = key === "_fav" ? "fav" : key === "_pri1" ? "pri1" : "cat:" + key;
    root.appendChild(h("div", { class: "cat-head" },
      desc ? h("p", { class: "muted", text: desc }) : null,
      h("div", { class: "cat-actions" },
        h("a", { class: "btn", href: "#/oido?src=" + encodeURIComponent(src) }, icon("headphones"), h("span", { text: "Escuchar" })),
        h("a", { class: "btn", href: "#/repaso?cat=" + encodeURIComponent(key) }, icon("repeat"), h("span", { text: "Repasar" })))));

    var cur = filters[key] || "todas";
    var listEl = h("div", { class: "cards" });
    var countEl = h("p", { class: "muted count-line" });
    var stopLazy = null;

    function visible() {
      var items = base;
      if (key === "_fav") items = D.favPhrases();
      if (cur === "pri") items = items.filter(function (p) { return p.pri === 1; });
      else if (cur === "fav") items = items.filter(function (p) { return App.Store.isFav(p.id); });
      else if (cur === "digo") items = items.filter(function (p) { return p.tags.indexOf("decir") >= 0; });
      else if (cur === "oigo") items = items.filter(function (p) { return p.tags.indexOf("oir") >= 0; });
      return items;
    }
    function apply() {
      if (stopLazy) stopLazy();
      App.clear(listEl);
      var items = visible();
      countEl.textContent = items.length + (items.length === 1 ? " frase" : " frases");
      if (!items.length) {
        listEl.appendChild(UI.empty(cur === "fav" || key === "_fav"
          ? "Aún no tienes favoritos aquí. Toca la estrella de una frase para guardarla."
          : "No hay frases con este filtro."));
        return;
      }
      var showCat = key === "_fav" || key === "_pri1";
      stopLazy = UI.lazyList(listEl, items, function (p) { return UI.phraseCard(p, { cat: showCat }); }, 24);
    }

    var opts = [["todas", "Todas"], ["pri", "Imprescindibles"], ["fav", "Favoritas"], ["digo", "Las que digo"], ["oigo", "Las que oigo"]];
    if (key === "_pri1") opts.splice(1, 1);
    if (key === "_fav") opts.splice(2, 1);
    root.appendChild(h("div", { class: "filters" }, UI.chips(opts, cur, function (v) { cur = v; filters[key] = v; apply(); }, "Filtros")));
    root.appendChild(countEl);
    root.appendChild(listEl);
    apply();
    /* al quitar una favorita con el filtro Favoritas activo, la tarjeta sale de la lista al momento */
    var offFavs = App.on("favs", function (id) {
      if (cur !== "fav" && key !== "_fav") return;
      var card = null;
      if (id && !App.Store.isFav(id)) {
        Array.prototype.forEach.call(listEl.children, function (c) { if (c.dataset && c.dataset.id === id) card = c; });
      }
      if (!card) { apply(); return; }
      card.remove();
      var n = visible().length;
      if (!n) apply();
      else countEl.textContent = n + (n === 1 ? " frase" : " frases");
    });
    return function () { offFavs(); if (stopLazy) stopLazy(); };
  }

  App.views.frases = {
    title: "Frases", nav: "frases",
    render: function (root, r) {
      if (r.args[0]) return renderCat(root, r.args[0]);
      return renderList(root);
    }
  };
})();
