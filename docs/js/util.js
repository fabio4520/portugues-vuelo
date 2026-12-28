/* Utilidades base: DOM sin innerHTML, eventos, iconos, texto. */
(function () {
  "use strict";
  var App = (window.App = window.App || {});
  App.views = {};

  /* ---------- eventos internos ---------- */
  var listeners = {};
  App.on = function (ev, fn) {
    (listeners[ev] = listeners[ev] || []).push(fn);
    return function () {
      var l = listeners[ev] || [];
      var i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    };
  };
  App.emit = function (ev, data) {
    (listeners[ev] || []).slice().forEach(function (fn) {
      try { fn(data); } catch (e) { console.error(e); }
    });
  };

  /* ---------- DOM ---------- */
  function append(el, kid) {
    if (kid == null || kid === false || kid === true) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    if (kid instanceof Node) el.appendChild(kid);
    else el.appendChild(document.createTextNode(String(kid)));
  }
  App.h = function (tag, props) {
    var el = document.createElement(tag);
    var i = 1;
    if (props && typeof props === "object" && !(props instanceof Node) && !Array.isArray(props)) {
      i = 2;
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
        else if (k === "dataset") Object.keys(v).forEach(function (d) { el.dataset[d] = v[d]; });
        else if (typeof v !== "string" && k in el) el[k] = v;
        else el.setAttribute(k, v === true ? "" : String(v));
      });
    }
    for (; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };
  App.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };

  /* ---------- iconos (SVG construido por DOM) ---------- */
  var ICONS = {
    play: ["f", "M7.5 4.6v14.8L19.5 12z"],
    pause: ["f", "M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"],
    prev: ["s", "M6 5v14", "f", "M19 5.5v13L9 12z"],
    next: ["s", "M18 5v14", "f", "M5 5.5v13L15 12z"],
    star: ["s", "M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"],
    expand: ["s", "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"],
    back: ["s", "M15 5l-7 7 7 7"],
    chevron: ["s", "M9 5l7 7-7 7"],
    sliders: ["s", "M4 7h8M18 7h2M4 17h2M12 17h8M15 5a2 2 0 100 4 2 2 0 000-4zM9 15a2 2 0 100 4 2 2 0 000-4z"],
    search: ["s", "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20"],
    check: ["s", "M5 12.5l4.5 4.5L19 7.5"],
    x: ["s", "M6 6l12 12M18 6L6 18"],
    plane: ["s", "M3 11l18-7-7 18-3-8zM11 14l4-4"],
    chat: ["s", "M4 5h16v11H10l-5 4v-4H4z"],
    headphones: ["s", "M4 14v-2a8 8 0 0116 0v2M4 14h3v6H5.5A1.5 1.5 0 014 18.5zM20 14h-3v6h1.5a1.5 1.5 0 001.5-1.5z"],
    repeat: ["s", "M4 12a8 8 0 0113.7-5.7L20 8M20 4v4h-4M20 12a8 8 0 01-13.7 5.7L4 16M4 20v-4h4"],
    book: ["s", "M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11"],
    eye: ["s", "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z"],
    eyeoff: ["s", "M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12zM4 4l16 16"],
    speaker: ["s", "M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM15.5 9a4 4 0 010 6M18 6.5a7.5 7.5 0 010 11"],
    download: ["s", "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14"],
    phone: ["s", "M6 3h4l1.5 5-2.5 1.5a11 11 0 005.5 5.5L16 12.5l5 1.5v4a2 2 0 01-2 2A16 16 0 014 5a2 2 0 012-2z"],
    help: ["s", "M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.2-1.5 2.3M12 17v.5"],
    warn: ["s", "M12 4l9 16H3zM12 10v4.5M12 17.4v.4"],
    slow: ["s", "M4 15a6 6 0 0112 0zM16 13.5h2.5a1.5 1.5 0 000-3H17M6 15v3M13 15v3M2.5 15H18"]
  };
  var NS = "http://www.w3.org/2000/svg";
  App.icon = function (name, cls) {
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "ic" + (cls ? " " + cls : ""));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var def = ICONS[name] || ICONS.x;
    for (var i = 0; i < def.length; i += 2) {
      var p = document.createElementNS(NS, "path");
      p.setAttribute("d", def[i + 1]);
      p.setAttribute("class", def[i] === "f" ? "ic-f" : "ic-s");
      svg.appendChild(p);
    }
    return svg;
  };

  /* ---------- texto ---------- */
  App.norm = function (s) {
    return String(s == null ? "" : s)
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  };

  /* Distancia de edición con corte: devuelve max+1 si la supera. */
  App.lev = function (a, b, max) {
    if (a === b) return 0;
    var la = a.length, lb = b.length;
    if (max == null) max = Math.max(la, lb);
    if (Math.abs(la - lb) > max) return max + 1;
    if (!la) return lb;
    if (!lb) return la;
    var prev = new Array(lb + 1), cur = new Array(lb + 1), i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      var rowMin = cur[0], ca = a.charCodeAt(i - 1);
      for (j = 1; j <= lb; j++) {
        var cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
          v = Math.min(v, prev[j - 1]); /* transposición aproximada */
        }
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      var t = prev; prev = cur; cur = t;
    }
    return prev[lb];
  };

  /* Pronunciación figurada: resalta las sílabas tónicas (MAYÚSCULAS). */
  App.pronNode = function (pron, cls) {
    var el = App.h("span", { class: cls || "pron" });
    String(pron || "").split(/([A-ZÑ]{1,})/).forEach(function (part, i) {
      if (!part) return;
      if (i % 2) el.appendChild(App.h("b", { text: part }));
      else el.appendChild(document.createTextNode(part));
    });
    return el;
  };

  App.fmtBytes = function (n) {
    n = Number(n) || 0;
    if (n >= 1048576) return (n / 1048576).toFixed(n >= 10485760 ? 0 : 1).replace(".", ",") + " MB";
    if (n >= 1024) return Math.round(n / 1024) + " kB";
    return n + " B";
  };

  App.shuffle = function (arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };

  App.today = function (d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  };

  /* ---------- aviso breve ---------- */
  var toastTimer = 0;
  App.toast = function (msg, ms) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2600);
  };

  App.go = function (hash, replace) {
    if (hash.charAt(0) !== "#") hash = "#" + hash;
    if (replace) location.replace(hash);
    else location.hash = hash;
  };
})();
