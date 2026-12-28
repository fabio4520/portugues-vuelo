/* Pantalla 4: Repaso con repetición espaciada (Leitner, 5 cajas). */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon, UI = App.UI;
  var sess = null;
  /* progreso borrado o importado: la sesión en curso ya no vale */
  App.on("progress", function () { sess = null; });

  function scopePhrases(scope) {
    var D = App.Data;
    if (!scope || scope === "todo") return D.phrases;
    if (scope === "_fav") return D.favPhrases();
    if (scope === "_pri1") return D.phrases.filter(function (p) { return p.pri === 1; });
    return D.byCat[scope] || [];
  }

  /* Elige las tarjetas: primero lo vencido, luego lo nuevo; siempre priorizando pri 1. */
  function pick(list, size) {
    var now = Date.now(), Srs = App.Srs;
    var due = [], fresh = [], rest = [];
    list.forEach(function (p) {
      var r = Srs.get(p.id);
      if (!r || !r.b) fresh.push(p);
      else if ((r.d || 0) <= now) due.push(p);
      else rest.push(p);
    });
    due.sort(function (a, b) { return a.pri - b.pri || Srs.get(a.id).d - Srs.get(b.id).d; });
    fresh.sort(function (a, b) { return a.pri - b.pri; }); /* estable: conserva el orden del contenido */
    rest.sort(function (a, b) { return Srs.box(a.id) - Srs.box(b.id) || Srs.get(a.id).d - Srs.get(b.id).d; });
    /* reserva sitio para frases nuevas aunque haya muchas vencidas */
    var maxDue = Math.min(due.length, size);
    var nFresh = Math.min(fresh.length, Math.max(size - maxDue, Math.round(size * 0.4)));
    var nDue = Math.min(due.length, size - nFresh);
    var out = due.slice(0, nDue).concat(fresh.slice(0, size - nDue));
    if (out.length < size) out = out.concat(rest.slice(0, size - out.length));
    return out;
  }

  function chooseExercise(p, pref) {
    var hasAudio = App.Audio.canPlay(p.id, p.pt);
    var canChoose = hasAudio && App.Data.phrases.length >= 3;
    if (pref === "recordar") return "recordar";
    if (pref === "elegir") return canChoose ? "elegir" : "recordar";
    if (pref === "dictado") return hasAudio ? "dictado" : "recordar";
    var box = App.Srs.box(p.id), x = Math.random();
    if (!box || !hasAudio) return "recordar";
    if (box <= 2) return canChoose && x < 0.5 ? "elegir" : "recordar";
    return x < 0.4 ? "dictado" : canChoose && x < 0.7 ? "elegir" : "recordar";
  }

  function startSession(scope, size, pref) {
    var cards = pick(scopePhrases(scope), size);
    sess = { scope: scope, pref: pref, queue: cards.slice(), total: cards.length, done: 0, ok: 0, dud: 0, bad: 0, retried: {}, finished: false };
  }

  /* ---------- comparación del dictado ---------- */
  function words(s) { return String(s).trim().split(/\s+/).filter(Boolean); }
  function diffWords(expected, typed) {
    var a = words(expected), b = words(typed);
    var na = a.map(App.norm), nb = b.map(App.norm);
    var n = a.length, m = b.length, i, j;
    var L = [];
    for (i = 0; i <= n; i++) { L.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) {
      L[i][j] = na[i] && na[i] === nb[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
    var ea = [], eb = [];
    i = 0; j = 0;
    while (i < n && j < m) {
      if (na[i] && na[i] === nb[j]) { ea.push([a[i], true]); eb.push([b[j], true]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) { ea.push([a[i], false]); i++; }
      else { eb.push([b[j], false]); j++; }
    }
    for (; i < n; i++) ea.push([a[i], false]);
    for (; j < m; j++) eb.push([b[j], false]);
    return { expected: ea, typed: eb };
  }
  function diffLine(label, parts, okCls, badCls) {
    var p = h("p", { class: "diff" }, h("span", { class: "diff-label", text: label }));
    parts.forEach(function (w) {
      p.appendChild(h("span", { class: w[1] ? okCls : badCls, text: w[0] }));
      p.appendChild(document.createTextNode(" "));
    });
    return p;
  }
  function gradeDictation(pt, typed) {
    var a = App.norm(pt), b = App.norm(typed);
    if (!b) return 0;
    if (a === b) return 2;
    var max = Math.max(1, Math.floor(a.length / 8));
    return App.lev(a, b, max) <= max ? 1 : 0;
  }

  /* ---------- vistas ---------- */
  function renderHome(root, r) {
    var D = App.Data, S = App.Store, Srs = App.Srs;
    if (!D.phrases.length) {
      root.appendChild(UI.empty("No hay frases para repasar. Abre la app con internet una vez para descargar el contenido."));
      return;
    }
    var scope = r.q.cat && (r.q.cat.charAt(0) === "_" || D.byCat[r.q.cat]) ? r.q.cat : "todo";
    var statsEl = h("div", { class: "stats" });
    var boxesEl = h("div", { class: "boxes" });
    var startBtn = h("button", { type: "button", class: "btn primary wide big" });

    function sync() {
      var list = scopePhrases(scope);
      var s = Srs.summary(list.map(function (p) { return p.id; }));
      var today = (S.stats.days || {})[App.today()] || { n: 0, ok: 0 };
      App.clear(statsEl);
      [[s.vencidas, "Para repasar ya"], [s.nuevas, "Nuevas"], [s.dominadas, "Dominadas"], [today.n, "Hechas hoy"]].forEach(function (x) {
        statsEl.appendChild(h("div", { class: "stat" }, h("strong", { text: String(x[0]) }), h("span", { text: x[1] })));
      });
      App.clear(boxesEl);
      var max = Math.max.apply(null, s.cajas.concat([1]));
      ["Nuevas", "Caja 1", "Caja 2", "Caja 3", "Caja 4", "Caja 5"].forEach(function (name, i) {
        boxesEl.appendChild(h("div", { class: "box-row" }, h("span", { class: "box-name", text: name }), UI.bar(s.cajas[i] * 100 / max, "bar-box b" + i), h("span", { class: "box-n", text: String(s.cajas[i]) })));
      });
      var n = Math.min(Number(S.settings.sessionSize) || 15, list.length);
      startBtn.disabled = !n;
      startBtn.textContent = n ? "Empezar repaso (" + n + " tarjetas)" : "No hay frases en esta selección";
    }

    var sel = h("select", { class: "select", "aria-label": "Qué repasar" });
    sel.appendChild(h("option", { value: "todo", text: "Todas las frases (" + D.phrases.length + ")" }));
    sel.appendChild(h("option", { value: "_pri1", text: "Imprescindibles" }));
    sel.appendChild(h("option", { value: "_fav", text: "Favoritos (" + S.favCount() + ")" }));
    D.categories.forEach(function (c) {
      var n = (D.byCat[c.key] || []).length;
      if (n) sel.appendChild(h("option", { value: c.key, text: c.titulo + " (" + n + ")" }));
    });
    sel.value = scope;
    sel.addEventListener("change", function () { scope = sel.value; sync(); });

    if (sess && !sess.finished && sess.queue.length) {
      root.appendChild(h("button", { type: "button", class: "btn wide resume", onclick: function () { App.go("#/repaso?s=1", true); } },
        icon("play"), h("span", { text: "Continuar la sesión en curso (" + sess.done + "/" + sess.total + ")" })));
    }
    root.appendChild(statsEl);
    root.appendChild(h("label", { class: "field" }, h("span", { class: "field-label", text: "Qué repasar" }), sel));
    root.appendChild(h("div", { class: "opt" }, h("span", { class: "field-label", text: "Ejercicio" }),
      UI.chips([["mixto", "Mixto"], ["recordar", "Recordar"], ["elegir", "Escuchar y elegir"], ["dictado", "Dictado"]], S.settings.exercise,
        function (v) { S.setSetting("exercise", v); }, "Ejercicio")));
    root.appendChild(h("div", { class: "opt" }, h("span", { class: "field-label", text: "Tarjetas por sesión" }),
      UI.chips([["10", "10"], ["15", "15"], ["20", "20"]], S.settings.sessionSize, function (v) { S.setSetting("sessionSize", Number(v)); sync(); }, "Tamaño")));
    startBtn.addEventListener("click", function () {
      startSession(scope, Number(S.settings.sessionSize) || 15, S.settings.exercise);
      if (sess.total) App.go("#/repaso?s=1", true);
    });
    root.appendChild(startBtn);
    root.appendChild(UI.section("Tus cajas", "Cada acierto sube la frase de caja y tarda más en volver. Si fallas, vuelve a la caja 1."));
    root.appendChild(boxesEl);
    var streak = Srs.streak();
    if (streak > 1) root.appendChild(h("p", { class: "muted", text: "Llevas " + streak + " días seguidos repasando." }));
    sync();
  }

  function renderSummary(root) {
    var s = sess;
    root.appendChild(h("section", { class: "card done-card" },
      h("h2", { text: "Sesión terminada" }),
      h("div", { class: "stats" },
        h("div", { class: "stat ok" }, h("strong", { text: String(s.ok) }), h("span", { text: "Fáciles" })),
        h("div", { class: "stat" }, h("strong", { text: String(s.dud) }), h("span", { text: "Con dudas" })),
        h("div", { class: "stat bad" }, h("strong", { text: String(s.bad) }), h("span", { text: "Falladas" }))),
      h("p", { class: "muted", text: s.bad ? "Las falladas volverán pronto. Repetir en voz alta ayuda más que releer." : "Todo acertado. Las frases volverán más adelante para afianzarlas." })));
    root.appendChild(h("button", { type: "button", class: "btn primary wide big", text: "Otra sesión", onclick: function () {
      startSession(s.scope, Number(App.Store.settings.sessionSize) || 15, App.Store.settings.exercise);
      if (sess.total) rerender(); else { sess = null; App.go("#/repaso", true); }
    } }));
    root.appendChild(h("a", { class: "btn wide", href: "#/repaso", text: "Ver estadísticas", onclick: function () { sess = null; } }));
    root.appendChild(h("a", { class: "btn wide", href: "#/plan", text: "Volver al plan" }));
  }

  var rerender = function () {};

  function renderSession(root) {
    rerender = function () { App.clear(root); renderSession(root); window.scrollTo(0, 0); };
    if (!sess || sess.finished || !sess.queue.length) {
      if (sess) { sess.finished = true; renderSummary(root); } else App.go("#/repaso", true);
      return;
    }
    var p = sess.queue[0];
    var kind = chooseExercise(p, sess.pref);
    var answered = false;

    root.appendChild(h("div", { class: "sess-top" },
      UI.bar(sess.done * 100 / Math.max(1, sess.total + Object.keys(sess.retried).length), "bar-big"),
      h("span", { class: "sess-count", text: (sess.done + 1) + " / " + (sess.total + Object.keys(sess.retried).length) }),
      h("button", { type: "button", class: "btn small", text: "Salir", onclick: function () { App.go("#/repaso", true); } })));

    var body = h("section", { class: "card ex ex-" + kind });
    root.appendChild(body);
    var after = h("div", { class: "ex-after" });

    function answerCard() {
      return h("div", { class: "answer" },
        h("p", { class: "pt", lang: "pt-BR", text: p.pt }),
        p.pron ? h("p", { class: "pron-line" }, App.pronNode(p.pron)) : null,
        h("p", { class: "es", text: p.es }),
        p.nota ? h("p", { class: "nota", text: p.nota }) : null,
        h("div", { class: "actions" }, UI.audioBtn(p.id, { text: p.pt }), UI.audioBtn(p.id, { slow: true, text: p.pt }), h("span", { class: "grow" }), UI.favBtn(p.id)));
    }
    function finish(g) {
      App.Srs.grade(p.id, g);
      sess.queue.shift();
      sess.done++;
      if (g === 2) sess.ok++; else if (g === 1) sess.dud++; else sess.bad++;
      if (g === 0 && !sess.retried[p.id]) { sess.retried[p.id] = 1; sess.queue.push(p); }
      App.Audio.stop();
      rerender();
    }
    function nextBtn(g, label) {
      return h("button", { type: "button", class: "btn primary wide big", text: label || "Siguiente", onclick: function () { finish(g); } });
    }

    if (kind === "recordar") {
      body.appendChild(h("p", { class: "ex-kind", text: "¿Cómo se dice en portugués?" }));
      body.appendChild(h("p", { class: "ex-es", text: p.es }));
      if (p.nota) body.appendChild(h("p", { class: "nota", text: p.nota }));
      var reveal = h("button", { type: "button", class: "btn primary wide big", text: "Mostrar respuesta" });
      reveal.addEventListener("click", function () {
        if (answered) return;
        answered = true;
        reveal.remove();
        body.appendChild(answerCard());
        after.appendChild(h("div", { class: "grades" },
          h("button", { type: "button", class: "btn grade g0", onclick: function () { finish(0); } }, h("strong", { text: "No la sabía" }), h("small", { text: "vuelve pronto" })),
          h("button", { type: "button", class: "btn grade g1", onclick: function () { finish(1); } }, h("strong", { text: "Dudé" }), h("small", { text: "misma caja" })),
          h("button", { type: "button", class: "btn grade g2", onclick: function () { finish(2); } }, h("strong", { text: "Fácil" }), h("small", { text: "sube de caja" }))));
        if (App.Audio.has(p.id)) App.Audio.playKey(p.id, { text: p.pt });
      });
      after.appendChild(reveal);
    } else if (kind === "elegir") {
      body.appendChild(h("p", { class: "ex-kind", text: "Escucha y elige qué significa" }));
      body.appendChild(h("div", { class: "actions center" }, UI.audioBtn(p.id, { text: p.pt, label: "Oír otra vez", cls: "primary" }), UI.audioBtn(p.id, { slow: true, text: p.pt })));
      var pool = (App.Data.byCat[p.cat] || []).filter(function (x) { return x.id !== p.id && x.es !== p.es; });
      if (pool.length < 3) pool = App.Data.phrases.filter(function (x) { return x.id !== p.id && x.es !== p.es; });
      var seen = {}, wrong = [];
      App.shuffle(pool).forEach(function (x) { if (wrong.length < 3 && !seen[x.es]) { seen[x.es] = 1; wrong.push(x); } });
      var options = App.shuffle(wrong.concat([p]));
      var optsEl = h("div", { class: "options" });
      options.forEach(function (o) {
        var b = h("button", { type: "button", class: "btn option", text: o.es });
        b.addEventListener("click", function () {
          if (answered) return;
          answered = true;
          var ok = o.id === p.id;
          Array.prototype.forEach.call(optsEl.children, function (c) { c.disabled = true; });
          b.classList.add(ok ? "right" : "wrong");
          if (!ok) Array.prototype.forEach.call(optsEl.children, function (c, i) { if (options[i].id === p.id) c.classList.add("right"); });
          body.appendChild(h("p", { class: "verdict " + (ok ? "ok" : "bad"), text: ok ? "Correcto" : "No era esa" }));
          body.appendChild(answerCard());
          after.appendChild(nextBtn(ok ? 2 : 0));
        });
        optsEl.appendChild(b);
      });
      body.appendChild(optsEl);
      App.Audio.playKey(p.id, { text: p.pt });
    } else {
      body.appendChild(h("p", { class: "ex-kind", text: "Dictado: escribe lo que oyes en portugués" }));
      body.appendChild(h("div", { class: "actions center" }, UI.audioBtn(p.id, { text: p.pt, label: "Oír otra vez", cls: "primary" }), UI.audioBtn(p.id, { slow: true, text: p.pt })));
      var input = h("textarea", { class: "input dict-input", rows: 2, placeholder: "Escribe aquí (las tildes no cuentan)", autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", lang: "pt-BR", "aria-label": "Tu respuesta" });
      var check = h("button", { type: "button", class: "btn primary wide big", text: "Comprobar" });
      var skip = h("button", { type: "button", class: "btn wide", text: "No lo sé, mostrar" });
      function resolve(typed) {
        if (answered) return;
        answered = true;
        input.disabled = true; check.remove(); skip.remove();
        var g = gradeDictation(p.pt, typed);
        var d = diffWords(p.pt, typed);
        body.appendChild(h("p", { class: "verdict " + (g === 2 ? "ok" : g === 1 ? "mid" : "bad"), text: g === 2 ? "Correcto" : g === 1 ? "Casi: revisa las diferencias" : typed.trim() ? "No coincide" : "Así se escribe" }));
        if (typed.trim() && g < 2) body.appendChild(diffLine("Tú: ", d.typed, "w-ok", "w-bad"));
        if (g < 2) body.appendChild(diffLine("Era: ", d.expected, "w-ok", "w-miss"));
        body.appendChild(answerCard());
        after.appendChild(nextBtn(g));
      }
      check.addEventListener("click", function () { resolve(input.value); });
      skip.addEventListener("click", function () { resolve(""); });
      input.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); resolve(input.value); } });
      body.appendChild(input);
      after.appendChild(check);
      after.appendChild(skip);
      App.Audio.playKey(p.id, { text: p.pt });
    }
    root.appendChild(after);
  }

  App.views.repaso = {
    title: "Repaso", nav: "repaso",
    render: function (root, r) {
      if (r.q.s && sess) renderSession(root);
      else if (r.q.s) { App.go("#/repaso", true); }
      else renderHome(root, r);
      return function () { rerender = function () {}; };
    }
  };
})();
