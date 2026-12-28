/* Arranque, navegación por hash, tema, mini reproductor y registro del service worker. */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon;
  var view, titleEl, backBtn, cleanup = null, current = null;

  var NAV = [
    ["plan", "Plan", "plane"], ["frases", "Frases", "chat"], ["oido", "Oído", "headphones"],
    ["repaso", "Repaso", "repeat"], ["buscar", "Traductor", "search"], ["guia", "Guía", "book"]
  ];

  App.applyTheme = function () {
    var t = App.Store.settings.theme === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t === "light" ? "#f4f1e8" : "#0c1210");
  };

  App.setTitle = function (t) {
    titleEl.textContent = t;
    document.title = t + " · Portugués offline";
  };

  function parse() {
    var raw = location.hash.replace(/^#\/?/, "");
    var qi = raw.indexOf("?");
    var path = qi < 0 ? raw : raw.slice(0, qi);
    var q = {};
    if (qi >= 0) {
      raw.slice(qi + 1).split("&").forEach(function (kv) {
        if (!kv) return;
        var i = kv.indexOf("=");
        try { q[decodeURIComponent(i < 0 ? kv : kv.slice(0, i))] = i < 0 ? "" : decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* par inválido */ }
      });
    }
    var segs = path.split("/").filter(Boolean).map(function (s) {
      try { return decodeURIComponent(s); } catch (e) { return s; }
    });
    return { name: segs[0] || "plan", args: segs.slice(1), q: q };
  }

  function render() {
    var r = parse();
    var def = App.views[r.name];
    if (!def) { r = { name: "plan", args: [], q: {} }; def = App.views.plan; }
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    if (App.UI.isShowOpen()) App.UI.hideShow(false);
    App.clear(view);
    current = r;
    view.className = "view view-" + r.name + (def.cls ? " " + def.cls : "");
    document.body.dataset.view = r.name;
    App.setTitle(def.title);
    var deep = !def.nav || (r.args.length > 0 && !def.flat);
    backBtn.hidden = !deep;
    backBtn.dataset.to = def.back || "#/" + r.name;
    Array.prototype.forEach.call(document.querySelectorAll("#nav a"), function (a) {
      var on = a.dataset.nav === def.nav;
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    try {
      cleanup = def.render(view, r) || null;
    } catch (e) {
      console.error(e);
      App.clear(view).appendChild(h("div", { class: "empty" }, h("p", { text: "Algo falló al abrir esta pantalla." }),
        h("a", { class: "btn", href: "#/plan", text: "Volver al plan" })));
    }
    window.scrollTo(0, 0);
    syncMini();
  }
  App.rerender = render;

  /* ---------- mini reproductor (cuando Oído suena y estás en otra pantalla) ---------- */
  var mini, miniText, miniBtn;
  function syncMini() {
    if (!mini) return;
    var st = App.Player.state, item = App.Player.current();
    var show = !!item && (st.playing || App.Player.isAlive()) && (!current || current.name !== "oido");
    mini.hidden = !show;
    document.body.classList.toggle("has-mini", show);
    if (!show) return;
    var hide = App.Store.settings.hideText;
    miniText.textContent = item.kind === "p" ? (hide ? st.title + " · " + (st.idx + 1) + "/" + st.queue.length : item.p.pt) : item.d.titulo;
    App.clear(miniBtn).appendChild(icon(st.playing ? "pause" : "play"));
    miniBtn.setAttribute("aria-label", st.playing ? "Pausar" : "Reproducir");
  }

  function buildChrome() {
    view = document.getElementById("view");
    titleEl = document.getElementById("title");
    backBtn = document.getElementById("back");
    backBtn.appendChild(icon("back"));
    backBtn.addEventListener("click", function () {
      if (history.length > 1 && App.navCount > 0) history.back();
      else App.go(backBtn.dataset.to || "#/plan", true);
    });
    document.getElementById("settings-btn").appendChild(icon("sliders"));
    var nav = document.getElementById("nav");
    NAV.forEach(function (n) {
      nav.appendChild(h("a", { href: "#/" + n[0], dataset: { nav: n[0] } },
        h("span", { class: "nav-ic" }, icon(n[2])), h("span", { class: "nav-tx", text: n[1] })));
    });
    mini = document.getElementById("mini");
    miniText = h("a", { class: "mini-text", href: "#/oido" });
    miniBtn = h("button", { type: "button", class: "btn icon-only mini-btn", onclick: function () { App.Player.toggle(); } });
    mini.appendChild(h("span", { class: "mini-ic" }, icon("headphones")));
    mini.appendChild(miniText);
    mini.appendChild(miniBtn);
    mini.appendChild(h("button", { type: "button", class: "btn icon-only mini-btn", "aria-label": "Siguiente", onclick: function () { App.Player.next(); } }, icon("next")));
    App.on("player", syncMini);
  }

  function registerSW() {
    if (window.__EMBED__ || !/^https?:$/.test(location.protocol) || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js").catch(function (e) {
      console.warn("Service worker no registrado: " + (e && e.message));
    });
  }

  App.navCount = 0;
  async function boot() {
    App.applyTheme();
    buildChrome();
    App.Audio.init();
    App.Player.init();
    window.addEventListener("beforeinstallprompt", function (ev) {
      ev.preventDefault();
      App.installPrompt = ev;
      if (current && current.name === "plan") render();
    });
    window.addEventListener("appinstalled", function () { App.installPrompt = null; });
    try {
      await Promise.all([App.Data.load(), App.Audio.loadIndex()]);
    } catch (e) { console.error(e); }
    var bootEl = document.getElementById("boot");
    if (bootEl) bootEl.remove();
    document.body.classList.add("ready");
    window.addEventListener("hashchange", function () { App.navCount++; render(); });
    render();
    registerSW();
    App.Offline.init();
  }

  window.addEventListener("error", function (ev) {
    var b = document.getElementById("boot");
    if (b) b.textContent = "No se pudo iniciar la app: " + (ev.message || "error") + ". Recarga la página.";
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
