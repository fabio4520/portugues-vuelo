/* Carga de datos: window.__EMBED__.data o fetch("data/*.json"). Cualquier archivo puede faltar o venir vacío. */
(function () {
  "use strict";
  var App = window.App;
  var EMBED = window.__EMBED__ && typeof window.__EMBED__ === "object" ? window.__EMBED__ : null;

  function arr(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return x && typeof x === "object" && !Array.isArray(x) ? x : {}; }
  function str(x) { return x == null ? "" : String(x); }

  function loadOne(name) {
    if (EMBED && EMBED.data && EMBED.data[name] != null) return Promise.resolve(EMBED.data[name]);
    if (EMBED) return Promise.resolve(null);
    return fetch("data/" + name + ".json")
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  var Data = {
    embed: !!EMBED,
    ready: false,
    categories: [], phrases: [], dialogs: [], dictionary: [],
    traps: { falsos_amigos: [], errores: [] },
    guide: { pronunciacion: [], gramatica: [] },
    plan: [],
    byCat: {}, phraseById: {}, catByKey: {},

    load: function () {
      var names = ["categories", "phrases", "dialogs", "dictionary", "traps", "guide", "plan"];
      var self = this;
      return Promise.all(names.map(loadOne)).then(function (res) {
        var raw = {};
        names.forEach(function (n, i) { raw[n] = res[i]; });
        self.apply(raw);
        self.ready = true;
        return self;
      });
    },

    apply: function (raw) {
      var self = this;
      self.phrases = arr(raw.phrases).filter(function (p) { return p && p.id && p.pt; }).map(function (p) {
        return {
          id: str(p.id), cat: str(p.cat) || "otros", pt: str(p.pt), es: str(p.es), pron: str(p.pron),
          nota: str(p.nota), tags: arr(p.tags).map(str), pri: Number(p.pri) || 2
        };
      });
      self.byCat = {}; self.phraseById = {};
      self.phrases.forEach(function (p) {
        (self.byCat[p.cat] = self.byCat[p.cat] || []).push(p);
        self.phraseById[p.id] = p;
      });

      self.categories = arr(raw.categories).filter(function (c) { return c && c.key; }).map(function (c) {
        return { key: str(c.key), titulo: str(c.titulo) || str(c.key), desc: str(c.desc) };
      });
      self.catByKey = {};
      self.categories.forEach(function (c) { self.catByKey[c.key] = c; });
      /* categorías presentes en frases pero no declaradas */
      Object.keys(self.byCat).forEach(function (k) {
        if (!self.catByKey[k]) {
          var c = { key: k, titulo: k.charAt(0).toUpperCase() + k.slice(1), desc: "" };
          self.categories.push(c); self.catByKey[k] = c;
        }
      });

      self.dialogs = arr(raw.dialogs).filter(function (d) { return d && d.id && Array.isArray(d.lineas) && d.lineas.length; }).map(function (d) {
        return {
          id: str(d.id), titulo: str(d.titulo) || str(d.id), contexto: str(d.contexto),
          lineas: d.lineas.filter(function (l) { return l && l.pt; }).map(function (l) {
            return { quien: str(l.quien) || "A", pt: str(l.pt), es: str(l.es), pron: str(l.pron) };
          })
        };
      });

      self.dictionary = arr(raw.dictionary).filter(function (e) { return Array.isArray(e) && e.length >= 3 && e[1] && e[2]; });

      var t = obj(raw.traps);
      self.traps = {
        falsos_amigos: arr(t.falsos_amigos).filter(function (f) { return f && f.pt; }),
        errores: arr(t.errores).filter(function (e) { return e && (e.bien || e.mal); })
      };
      var g = obj(raw.guide);
      self.guide = {
        pronunciacion: arr(g.pronunciacion).filter(function (x) { return x && x.titulo; }),
        gramatica: arr(g.gramatica).filter(function (x) { return x && x.titulo; })
      };
      self.plan = arr(raw.plan).filter(function (b) { return b && b.titulo; }).map(function (b, i) {
        return {
          id: str(b.id) || "b" + (i + 1), titulo: str(b.titulo), minutos: Number(b.minutos) || 0,
          descripcion: str(b.descripcion),
          pasos: arr(b.pasos).filter(function (s) { return s && (s.texto || s.tipo); }).map(function (s) {
            return { tipo: str(s.tipo), cat: s.cat ? str(s.cat) : "", texto: str(s.texto) };
          })
        };
      });
    },

    catTitle: function (key) {
      var c = this.catByKey[key];
      return c ? c.titulo : key;
    },
    favPhrases: function () {
      var favs = App.Store.favs;
      return this.phrases.filter(function (p) { return favs[p.id]; });
    }
  };

  App.Data = Data;
})();
