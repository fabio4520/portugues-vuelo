/* Pantalla 5: Traductor — buscador local español -> portugués y «¿Cómo se pronuncia?». */
(function () {
  "use strict";
  var App = window.App, h = App.h, icon = App.icon, UI = App.UI;
  var lastQuery = "", lastPron = "";
  var TYPE = { frase: "Frase", palabra: "Palabra", dialogo: "Diálogo", falso: "Falso amigo" };

  function resultCard(e) {
    var key = e.key && App.Audio.has(e.key) ? e.key : "";
    var body = [
      h("div", { class: "tags" }, h("span", { class: "tag tag-" + e.type, text: TYPE[e.type] || "" }),
        e.ctx ? h("span", { class: "tag tag-cat", text: e.ctx }) : null),
      h("p", { class: "res-es", text: e.es })
    ];
    if (e.type === "falso") {
      body.push(h("p", { class: "pt", lang: "pt-BR", text: e.pt }));
      if (e.pron) body.push(h("p", { class: "pron-line" }, App.pronNode(e.pron)));
      if (e.no_es) body.push(h("p", { class: "nota", text: "Ojo, no es: " + e.no_es }));
      if (e.ejemplo_pt) body.push(h("p", { class: "ejemplo" }, h("span", { lang: "pt-BR", text: e.ejemplo_pt }), e.ejemplo_es ? h("small", { text: e.ejemplo_es }) : null));
      body.push(h("div", { class: "actions" },
        UI.audioBtn(key, { text: e.ejemplo_pt || e.pt, label: "Oír el ejemplo" }),
        h("span", { class: "grow" }), UI.showBtn(e.pt, e.es, "")));
    } else {
      body.push(h("p", { class: "pt", lang: "pt-BR", text: e.pt }));
      body.push(h("p", { class: "pron-line" }, App.pronNode(e.pron || App.ptToPron(e.pt))));
      if (e.nota) body.push(h("p", { class: "nota", text: e.nota }));
      body.push(h("div", { class: "actions" },
        UI.audioBtn(key, { text: e.pt }),
        e.type === "frase" ? UI.audioBtn(key, { slow: true, text: e.pt }) : null,
        h("span", { class: "grow" }),
        e.type === "frase" && e.id ? UI.favBtn(e.id) : null,
        UI.showBtn(e.pt, e.es, key)));
    }
    return h("article", { class: "card result" }, body);
  }

  function voiceNote() {
    var s = App.Audio.voiceStatus();
    if (s === "ok") return { ok: true, text: "Tu teléfono tiene voz en portugués: puedes oír cualquier texto." };
    if (s === "nosupport") return { ok: false, text: "Este navegador no puede leer texto en voz alta. Usa la pronunciación escrita." };
    var how = " Para instalarla: Ajustes de Android → Sistema → Idiomas → Salida de texto a voz → ajustes del motor de Google → Instalar datos de voz → Português (Brasil). Hazlo con wifi antes del vuelo.";
    if (s === "none") return { ok: false, text: "Tu teléfono no tiene instalada una voz en portugués, así que no puede leer texto libre." + how };
    return { ok: false, text: "No se pudo comprobar si hay voz en portugués. Prueba el botón: si no suena o suena en español, falta la voz." + how };
  }

  function render(root) {
    var D = App.Data;
    var input = h("input", {
      type: "search", class: "input search-input", placeholder: "Escribe en español: baño, cuánto cuesta…",
      autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", enterkeyhint: "search",
      "aria-label": "Buscar en español", value: lastQuery
    });
    var results = h("div", { class: "cards results", "aria-live": "polite" });
    var info = h("p", { class: "muted count-line" });
    var timer = 0, limit = 30;

    function run() {
      var q = input.value;
      lastQuery = q;
      App.clear(results);
      if (App.norm(q).length < 2) {
        info.textContent = App.Search.size()
          ? "Busca entre " + App.Search.size() + " frases y palabras guardadas. Funciona sin internet."
          : "No hay contenido cargado para buscar.";
        return;
      }
      var found = App.Search.query(q, limit + 1);
      if (!found.length) {
        info.textContent = "";
        results.appendChild(UI.empty("No encontré «" + q.trim() + "». Prueba con una sola palabra o con un sinónimo.",
          h("p", { class: "muted", text: "Para traducir texto libre necesitas Google Translate con el portugués descargado (mira la nota de abajo)." })));
        return;
      }
      var more = found.length > limit;
      var shown = more ? found.slice(0, limit) : found;
      info.textContent = shown.length + (more ? "+ resultados" : shown.length === 1 ? " resultado" : " resultados");
      var frag = document.createDocumentFragment();
      shown.forEach(function (e) { frag.appendChild(resultCard(e)); });
      results.appendChild(frag);
      if (more) {
        results.appendChild(h("button", { type: "button", class: "btn wide more", text: "Mostrar más", onclick: function () { limit += 30; run(); } }));
      }
    }
    input.addEventListener("input", function () {
      clearTimeout(timer);
      limit = 30;
      timer = setTimeout(run, 70);
    });
    input.addEventListener("keydown", function (ev) { if (ev.key === "Enter") input.blur(); });

    root.appendChild(h("div", { class: "search-box" }, icon("search"), input,
      h("button", { type: "button", class: "btn icon-only clear-btn", "aria-label": "Borrar", onclick: function () { input.value = ""; run(); input.focus(); } }, icon("x"))));
    root.appendChild(info);
    root.appendChild(results);

    /* ----- ¿Cómo se pronuncia? ----- */
    var ta = h("textarea", {
      class: "input", rows: 2, placeholder: "Escribe o pega texto en portugués", lang: "pt-BR",
      autocapitalize: "off", autocomplete: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Texto en portugués"
    });
    ta.value = lastPron;
    var out = h("p", { class: "pron-out pron-line", "aria-live": "polite" });
    var voice = h("p", { class: "voice-note" });
    var speakBtn = h("button", { type: "button", class: "btn" }, icon("speaker"), h("span", { text: "Oírlo" }));
    var slowBtn = h("button", { type: "button", class: "btn" }, icon("slow"), h("span", { text: "Lento" }));
    function syncPron() {
      lastPron = ta.value;
      App.clear(out);
      var t = ta.value.trim();
      if (t) out.appendChild(App.pronNode(App.ptToPron(t)));
      else out.textContent = "La pronunciación aparecerá aquí.";
      out.classList.toggle("placeholder", !t);
    }
    function syncVoice() {
      var v = voiceNote();
      voice.textContent = v.text;
      voice.classList.toggle("ok", v.ok);
      var none = App.Audio.voiceStatus() === "nosupport";
      speakBtn.disabled = none; slowBtn.disabled = none;
    }
    function say(rate) {
      var t = ta.value.trim();
      if (!t) { App.toast("Escribe primero un texto en portugués"); return; }
      var key = App.Audio.keyForText(t);
      if (key) { App.Audio.playKey(rate < 1 ? key + "_slow" : key, { text: t }); return; }
      if (App.Player) App.Player.interrupt();
      App.Audio.stop();
      App.Audio.speak(t, "pt-BR", rate).then(function (ok) {
        if (!ok) App.toast("No se pudo leer en voz alta: falta la voz en portugués", 4000);
      });
    }
    ta.addEventListener("input", syncPron);
    speakBtn.addEventListener("click", function () { say(0.95); });
    slowBtn.addEventListener("click", function () { say(0.7); });

    root.appendChild(UI.section("¿Cómo se pronuncia?", "Pronunciación figurada aproximada, calculada por reglas. Lee las MAYÚSCULAS con más fuerza."));
    root.appendChild(h("section", { class: "card pron-card" }, ta, out, h("div", { class: "actions" }, speakBtn, slowBtn), voice));

    root.appendChild(h("aside", { class: "note" },
      h("strong", { text: "Para traducir texto libre sin internet" }),
      h("p", { text: "Esta app no traduce frases nuevas: solo busca entre las que trae guardadas. Para traducir cualquier texto, usa la app Google Translate y, con wifi antes del vuelo, descarga en ella los idiomas español y portugués para usarlos sin conexión." })));

    syncPron(); syncVoice(); run();
    var offVoices = App.on("voices", syncVoice);
    if (!D.phrases.length && !D.dictionary.length) info.textContent = "No hay contenido cargado para buscar.";
    return function () { clearTimeout(timer); offVoices(); };
  }

  App.views.buscar = { title: "Traductor", nav: "buscar", render: render };
})();
