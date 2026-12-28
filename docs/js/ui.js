/* Componentes compartidos: botones de audio, tarjeta de frase, selector por fichas, pantalla «mostrar». */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon;
  var UI = {};

  /* Botón de audio. o: {slow, text, label, cls, lang} */
  UI.audioBtn = function (key, o) {
    o = o || {};
    var k = o.slow && key ? key + "_slow" : key;
    var can = App.Audio.canPlay(k, o.text);
    var label = o.label != null ? o.label : (o.slow ? "Lento" : "Oír");
    var b = h("button", {
      type: "button", class: "btn au" + (o.slow ? " au-slow" : "") + (o.cls ? " " + o.cls : ""),
      "aria-label": (o.slow ? "Oír lento" : "Oír") + (o.text ? ": " + o.text : ""),
      disabled: !can, title: can ? null : "Audio no disponible"
    }, icon(o.slow ? "slow" : "play"), label ? h("span", { text: label }) : null);
    b.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (b.classList.contains("on")) { App.Audio.stop(); return; }
      b.classList.add("on");
      App.Audio.playKey(k, { text: o.text, lang: o.lang, rate: o.slow && !k ? 0.72 : 1 }).then(function () {
        b.classList.remove("on");
      }, function () { b.classList.remove("on"); });
    });
    return b;
  };

  UI.favBtn = function (id) {
    var b = h("button", { type: "button", class: "btn icon-only fav", "aria-label": "Favorito" }, icon("star"));
    function sync() {
      var on = App.Store.isFav(id);
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    }
    b.addEventListener("click", function (ev) { ev.stopPropagation(); App.Store.toggleFav(id); sync(); });
    sync();
    return b;
  };

  UI.showBtn = function (pt, es, key) {
    return h("button", {
      type: "button", class: "btn icon-only", "aria-label": "Mostrar en grande al brasileño", title: "Mostrar en grande",
      onclick: function (ev) { ev.stopPropagation(); UI.show(pt, es, key); }
    }, icon("expand"));
  };

  /* Tarjeta de frase. o: {big, cat} */
  UI.phraseCard = function (p, o) {
    o = o || {};
    var tags = [];
    if (p.pri === 1) tags.push(h("span", { class: "tag tag-pri", text: "Imprescindible" }));
    if (p.tags.indexOf("oir") >= 0) tags.push(h("span", { class: "tag tag-oir", text: "Te lo dicen" }));
    if (p.tags.indexOf("jerga") >= 0) tags.push(h("span", { class: "tag", text: "Jerga" }));
    else if (p.tags.indexOf("informal") >= 0) tags.push(h("span", { class: "tag", text: "Informal" }));
    else if (p.tags.indexOf("formal") >= 0) tags.push(h("span", { class: "tag", text: "Formal" }));
    if (o.cat) tags.push(h("span", { class: "tag tag-cat", text: App.Data.catTitle(p.cat) }));
    return h("article", { class: "card phrase" + (o.big ? " big" : ""), dataset: { id: p.id } },
      tags.length ? h("div", { class: "tags" }, tags) : null,
      h("p", { class: "pt", lang: "pt-BR", text: p.pt }),
      p.pron ? h("p", { class: "pron-line" }, App.pronNode(p.pron)) : null,
      h("p", { class: "es", text: p.es }),
      p.nota ? h("p", { class: "nota", text: p.nota }) : null,
      h("div", { class: "actions" },
        UI.audioBtn(p.id, { text: p.pt }),
        UI.audioBtn(p.id, { slow: true, text: p.pt }),
        h("span", { class: "grow" }),
        UI.favBtn(p.id),
        UI.showBtn(p.pt, p.es, p.id))
    );
  };

  /* Selector por fichas. options: [[valor, etiqueta]] */
  UI.chips = function (options, current, onChange, label) {
    var wrap = h("div", { class: "chips", role: "group", "aria-label": label || null });
    options.forEach(function (opt) {
      var b = h("button", { type: "button", class: "chip", text: opt[1], "aria-pressed": String(opt[0]) === String(current) ? "true" : "false" });
      b.addEventListener("click", function () {
        Array.prototype.forEach.call(wrap.children, function (c) { c.setAttribute("aria-pressed", "false"); });
        b.setAttribute("aria-pressed", "true");
        onChange(opt[0]);
      });
      wrap.appendChild(b);
    });
    setTimeout(function () {
      var on = wrap.querySelector('[aria-pressed="true"]');
      if (on && on.offsetLeft + on.offsetWidth > wrap.clientWidth) wrap.scrollLeft = on.offsetLeft - 24;
    }, 0);
    return wrap;
  };

  UI.toggle = function (label, on, onChange, hint) {
    var input = h("input", { type: "checkbox", class: "switch-input", checked: !!on });
    input.addEventListener("change", function () { onChange(input.checked); });
    return h("label", { class: "switch" },
      h("span", { class: "switch-text" }, h("span", { text: label }), hint ? h("small", { text: hint }) : null),
      input, h("span", { class: "switch-ui", "aria-hidden": "true" }));
  };

  UI.bar = function (pct, cls) {
    var fill = h("span", { class: "bar-fill" });
    fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    var bar = h("span", { class: "bar" + (cls ? " " + cls : ""), role: "presentation" }, fill);
    bar.set = function (v) { fill.style.width = Math.max(0, Math.min(100, v)) + "%"; };
    return bar;
  };

  UI.empty = function (text, extra) {
    return h("div", { class: "empty" }, h("p", { text: text }), extra || null);
  };

  UI.section = function (title, hint) {
    return h("div", { class: "sec-head" }, h("h2", { text: title }), hint ? h("p", { class: "muted", text: hint }) : null);
  };

  /* Render por tandas para listas largas. */
  UI.lazyList = function (container, items, renderItem, chunk) {
    chunk = chunk || 30;
    var at = 0, sentinel = null, io = null;
    function more() {
      var frag = document.createDocumentFragment();
      var end = Math.min(items.length, at + chunk);
      for (; at < end; at++) frag.appendChild(renderItem(items[at], at));
      if (sentinel) container.insertBefore(frag, sentinel); else container.appendChild(frag);
      if (at >= items.length && sentinel) {
        if (io) io.disconnect();
        sentinel.remove(); sentinel = null;
      }
    }
    if (items.length > chunk) {
      sentinel = h("button", { type: "button", class: "btn wide more", text: "Mostrar más", onclick: more });
      container.appendChild(sentinel);
      if ("IntersectionObserver" in window) {
        io = new IntersectionObserver(function (es) {
          if (es.some(function (e) { return e.isIntersecting; })) more();
        }, { rootMargin: "600px" });
        io.observe(sentinel);
      }
    }
    more();
    return function () { if (io) io.disconnect(); };
  };

  /* ---------- Pantalla «mostrar al brasileño» ---------- */
  var showOpen = false;
  function fit(text, box) {
    var size = 150;
    text.style.fontSize = size + "px";
    while (size > 24 && (text.scrollHeight > box.clientHeight || text.scrollWidth > box.clientWidth)) {
      size -= size > 60 ? 8 : 4;
      text.style.fontSize = size + "px";
    }
  }
  UI.show = function (pt, es, key) {
    var ov = document.getElementById("show");
    App.clear(ov);
    var text = h("p", { class: "show-pt", lang: "pt-BR", text: pt });
    var box = h("div", { class: "show-box" }, text);
    ov.appendChild(h("div", { class: "show-top" },
      h("span", { class: "show-es", text: es || "" }),
      h("button", { type: "button", class: "btn icon-only show-close", "aria-label": "Cerrar", onclick: function () { UI.hideShow(true); } }, icon("x"))));
    ov.appendChild(box);
    ov.appendChild(h("div", { class: "show-bottom" }, UI.audioBtn(key, { text: pt, label: "Oír", cls: "primary" }), UI.audioBtn(key, { slow: true, text: pt })));
    ov.hidden = false;
    document.documentElement.classList.add("no-scroll");
    fit(text, box);
    if (!showOpen) {
      showOpen = true;
      try { history.pushState({ show: 1 }, ""); } catch (e) { /* nada */ }
    }
    UI._refit = function () { fit(text, box); };
  };
  UI.hideShow = function (viaButton) {
    if (!showOpen) return;
    if (viaButton) { try { history.back(); return; } catch (e) { /* cae abajo */ } }
    showOpen = false;
    var ov = document.getElementById("show");
    ov.hidden = true;
    App.clear(ov);
    document.documentElement.classList.remove("no-scroll");
    UI._refit = null;
  };
  UI.isShowOpen = function () { return showOpen; };
  window.addEventListener("popstate", function () { if (showOpen) UI.hideShow(false); });
  window.addEventListener("resize", function () { if (UI._refit) UI._refit(); });

  App.UI = UI;
})();
