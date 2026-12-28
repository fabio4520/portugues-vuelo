/* Persistencia: localStorage con respaldo en memoria (en content:// puede fallar). */
(function () {
  "use strict";
  var App = window.App;
  var P = "ptoff.";
  var mem = {};
  var ok = false;
  try {
    window.localStorage.setItem(P + "t", "1");
    window.localStorage.removeItem(P + "t");
    ok = true;
  } catch (e) { ok = false; }

  function get(key, def) {
    var raw = null;
    try { raw = ok ? window.localStorage.getItem(P + key) : null; } catch (e) { raw = null; }
    if (raw == null) raw = Object.prototype.hasOwnProperty.call(mem, key) ? mem[key] : null;
    if (raw == null) return def;
    try {
      var v = JSON.parse(raw);
      return v == null ? def : v;
    } catch (e) { return def; }
  }
  function set(key, val) {
    var raw = JSON.stringify(val);
    mem[key] = raw;
    if (ok) { try { window.localStorage.setItem(P + key, raw); } catch (e) { /* cuota o bloqueo: queda en memoria */ } }
  }
  function del(key) {
    delete mem[key];
    if (ok) { try { window.localStorage.removeItem(P + key); } catch (e) { /* nada */ } }
  }
  function obj(v) { return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }

  var DEFAULTS = {
    theme: "dark", rate: 1, pause: "auto", reps: 1, mode: "escuchar",
    onlyPri1: false, shuffle: false, wake: false, hideText: false,
    sessionSize: 15, exercise: "mixto", oidoSrc: ""
  };

  var Store = {
    persistent: ok,
    get: get, set: set, del: del,
    settings: Object.assign({}, DEFAULTS, obj(get("settings", {}))),
    favs: obj(get("favs", {})),
    srs: obj(get("srs", {})),
    plan: obj(get("plan", {})),
    stats: obj(get("stats", {})),

    saveSettings: function () { set("settings", this.settings); },
    setSetting: function (k, v) { this.settings[k] = v; this.saveSettings(); App.emit("settings", k); },

    isFav: function (id) { return !!this.favs[id]; },
    toggleFav: function (id) {
      if (this.favs[id]) delete this.favs[id]; else this.favs[id] = 1;
      set("favs", this.favs);
      App.emit("favs", id);
      return !!this.favs[id];
    },
    favCount: function () { return Object.keys(this.favs).length; },

    planDone: function (key) { return !!this.plan[key]; },
    setPlanDone: function (key, on) {
      if (on) this.plan[key] = 1; else delete this.plan[key];
      set("plan", this.plan);
    },

    exportAll: function () {
      return {
        app: "portugues-offline", formato: 1, fecha: new Date().toISOString(),
        settings: this.settings, favs: this.favs, srs: this.srs, plan: this.plan, stats: this.stats
      };
    },
    importAll: function (data) {
      if (!data || typeof data !== "object" || data.app !== "portugues-offline") return false;
      this.favs = obj(data.favs); this.srs = obj(data.srs);
      this.plan = obj(data.plan); this.stats = obj(data.stats);
      this.settings = Object.assign({}, DEFAULTS, obj(data.settings));
      set("favs", this.favs); set("srs", this.srs); set("plan", this.plan);
      set("stats", this.stats); this.saveSettings();
      return true;
    },
    clearProgress: function () {
      this.favs = {}; this.srs = {}; this.plan = {}; this.stats = {};
      del("favs"); del("srs"); del("plan"); del("stats");
      App.emit("favs");
    }
  };

  /* ---------- Repetición espaciada (Leitner, 5 cajas) ----------
     Intervalos cortos al principio: sirve para un vuelo de varias horas y para el viaje. */
  var MIN = 60000, HOUR = 60 * MIN;
  var INTERVAL = [0, 10 * MIN, HOUR, 5 * HOUR, 24 * HOUR, 72 * HOUR];

  var Srs = {
    INTERVAL: INTERVAL,
    get: function (id) { return Store.srs[id] || null; },
    box: function (id) { var r = Store.srs[id]; return r ? r.b || 0 : 0; },
    isDue: function (id, now) { var r = Store.srs[id]; return !!r && (r.d || 0) <= (now || Date.now()); },
    /* nota: 0 no la sabía · 1 dudé · 2 fácil */
    grade: function (id, g) {
      var now = Date.now();
      var r = Store.srs[id] || { b: 0, n: 0, ok: 0 };
      if (g === 0) r.b = 1;
      else if (g === 1) r.b = Math.max(1, r.b || 1);
      else r.b = r.b ? Math.min(5, r.b + 1) : 3;
      r.d = now + (g === 0 ? MIN : INTERVAL[r.b]);
      r.n = (r.n || 0) + 1;
      if (g > 0) r.ok = (r.ok || 0) + 1;
      r.t = now;
      Store.srs[id] = r;
      set("srs", Store.srs);
      var day = App.today();
      var days = (Store.stats.days = obj(Store.stats.days));
      var d = (days[day] = days[day] || { n: 0, ok: 0 });
      d.n++; if (g > 0) d.ok++;
      set("stats", Store.stats);
      return r;
    },
    summary: function (ids) {
      var now = Date.now(), s = { total: ids.length, nuevas: 0, vencidas: 0, cajas: [0, 0, 0, 0, 0, 0], dominadas: 0 };
      ids.forEach(function (id) {
        var r = Store.srs[id];
        if (!r || !r.b) { s.nuevas++; s.cajas[0]++; return; }
        s.cajas[r.b]++;
        if (r.b >= 4) s.dominadas++;
        if ((r.d || 0) <= now) s.vencidas++;
      });
      return s;
    },
    streak: function () {
      var days = obj(Store.stats.days), n = 0, d = new Date();
      if (!days[App.today(d)]) d.setDate(d.getDate() - 1);
      while (days[App.today(d)]) { n++; d.setDate(d.getDate() - 1); }
      return n;
    }
  };

  App.Store = Store;
  App.Srs = Srs;
})();
