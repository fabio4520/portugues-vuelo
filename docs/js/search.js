/* Buscador español -> portugués sobre frases, diccionario, diálogos y falsos amigos.
   Tolerante a tildes, mayúsculas, prefijos y errores leves. Todo local. */
(function () {
  "use strict";
  var App = window.App;
  var entries = null;
  var STOP = { el: 1, la: 1, los: 1, las: 1, un: 1, una: 1, de: 1, del: 1, al: 1, a: 1, en: 1, y: 1, o: 1, que: 1, me: 1, te: 1, se: 1, lo: 1, es: 1, por: 1, para: 1, con: 1, mi: 1, tu: 1, su: 1 };

  function toks(n) { return n ? n.split(" ") : []; }

  function add(type, es, pt, pron, key, extra) {
    var e = { type: type, es: es || "", pt: pt || "", pron: pron || "", key: key || "" };
    if (extra) Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
    e.nes = App.norm(e.es); e.tes = toks(e.nes);
    e.npt = App.norm(e.pt); e.tpt = toks(e.npt);
    if (e.alt) { e.nalt = App.norm(e.alt); e.talt = toks(e.nalt); }
    entries.push(e);
  }

  function build() {
    entries = [];
    var D = App.Data;
    D.phrases.forEach(function (p) { add("frase", p.es, p.pt, p.pron, p.id, { id: p.id, pri: p.pri, nota: p.nota }); });
    D.dictionary.forEach(function (d) { add("palabra", String(d[1]), String(d[2]), d[3] ? String(d[3]) : "", String(d[0])); });
    D.dialogs.forEach(function (dl) {
      dl.lineas.forEach(function (l, i) {
        add("dialogo", l.es, l.pt, l.pron, dl.id + "-" + (i < 9 ? "0" : "") + (i + 1), { ctx: dl.titulo });
      });
    });
    D.traps.falsos_amigos.forEach(function (f) {
      add("falso", String(f.significa || ""), String(f.pt), String(f.pron || ""), String(f.id || ""), {
        alt: String(f.no_es || ""), no_es: String(f.no_es || ""),
        ejemplo_pt: String(f.ejemplo_pt || ""), ejemplo_es: String(f.ejemplo_es || "")
      });
    });
  }

  function fuzzy(q, t) {
    var lq = q.length;
    if (lq < 4) return false;
    var max = lq >= 8 ? 2 : 1;
    if (Math.abs(t.length - lq) <= max && App.lev(q, t, max) <= max) return true;
    /* prefijo con una errata: "resturan" ~ "restaurante" */
    return lq >= 5 && t.length > lq && App.lev(q, t.slice(0, lq), 1) <= 1;
  }

  function field(n, tk, nq, qt) {
    if (!n) return 0;
    if (n === nq) return 100;
    if (n.indexOf(nq) === 0 && (n.length === nq.length || n.charAt(nq.length) === " " || nq.length >= 3)) {
      return 86 - Math.min(22, (n.length - nq.length) * 0.5);
    }
    var at = n.indexOf(" " + nq);
    if (at >= 0 && nq.length >= 3) return 70 - Math.min(20, n.length * 0.2);
    var sum = 0, hit = 0;
    for (var i = 0; i < qt.length; i++) {
      var q = qt[i], best = 0;
      for (var j = 0; j < tk.length && best < 1; j++) {
        var t = tk[j];
        if (t === q) best = 1;
        else if (q.length >= 2 && t.indexOf(q) === 0) best = Math.max(best, 0.8);
        else if (best < 0.55 && fuzzy(q, t)) best = 0.55;
      }
      if (best) hit++;
      sum += best;
    }
    if (!hit) return 0;
    var frac = hit / qt.length;
    if (frac < 0.6) return 0;
    return 14 + 46 * (sum / qt.length) * frac - Math.min(12, tk.length * 0.8);
  }

  var Search = {
    reset: function () { entries = null; },
    size: function () { if (!entries) build(); return entries.length; },
    query: function (text, limit) {
      if (!entries) build();
      var nq = App.norm(text);
      if (nq.length < 2) return [];
      var all = toks(nq);
      var qt = all.filter(function (t) { return !STOP[t]; });
      if (!qt.length) qt = all;
      var single = all.length === 1;
      var res = [];
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        var s = field(e.nes, e.tes, nq, qt);
        var sp = field(e.npt, e.tpt, nq, qt) * 0.92;
        if (sp > s) s = sp;
        if (e.nalt) { var sa = field(e.nalt, e.talt, nq, qt) * 0.85; if (sa > s) s = sa; }
        if (s <= 0) continue;
        if (e.type === "palabra" && single) s += 6;
        else if (e.type === "frase") s += e.pri === 1 ? 4 : e.pri === 2 ? 2 : 0;
        else if (e.type === "falso") s += 3;
        res.push({ e: e, s: s });
      }
      res.sort(function (a, b) { return b.s - a.s || a.e.pt.length - b.e.pt.length; });
      return res.slice(0, limit || 40).map(function (r) { return r.e; });
    }
  };

  App.Search = Search;
})();
