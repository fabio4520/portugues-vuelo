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

  /* ---------- validación de un progreso importado ---------- */
  var MAX_IMPORT = 2 * 1024 * 1024;
  var KEY_RE = /^[A-Za-z0-9_.:\-]{1,80}$/;
  function goodKey(k) { return KEY_RE.test(k) && k !== "__proto__" && k !== "constructor" && k !== "prototype"; }
  function num(v, min, max) { return typeof v === "number" && isFinite(v) && v >= min && v <= max; }
  function plain(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function oneOf(list) { return function (v) { return list.indexOf(v) >= 0; }; }
  function bool(v) { return typeof v === "boolean"; }
  var SETTING_OK = {
    theme: oneOf(["dark", "light"]),
    rate: function (v) { return num(v, 0.5, 1.5); },
    pause: function (v) { return v === "auto" || ((typeof v === "string" || typeof v === "number") && num(Number(v), 0.5, 10)); },
    reps: function (v) { return num(v, 1, 5); },
    mode: oneOf(["escuchar", "recordar", "shadowing"]),
    onlyPri1: bool, shuffle: bool, wake: bool, hideText: bool,
    sessionSize: function (v) { return num(v, 5, 50); },
    exercise: oneOf(["mixto", "recordar", "elegir", "dictado"]),
    oidoSrc: function (v) { return typeof v === "string" && v.length <= 100; }
  };
  function flags(src, name) {
    var out = {}, keys = Object.keys(src);
    if (keys.length > 20000) return name + " tiene demasiadas entradas";
    for (var i = 0; i < keys.length; i++) {
      if (!goodKey(keys[i])) return name + " tiene una clave no válida";
      var v = src[keys[i]];
      if (v !== 1 && v !== true) return name + " tiene un valor no válido";
      out[keys[i]] = 1;
    }
    return out;
  }
  function checkImport(data) {
    function bad(msg) { return { error: "Archivo no válido: " + msg + "." }; }
    if (!plain(data) || data.app !== "portugues-offline") return bad("no es un progreso de esta app");
    var size = 0;
    try { size = JSON.stringify(data).length; } catch (e) { return bad("no se puede leer"); }
    if (size > MAX_IMPORT) return bad("es demasiado grande");
    var parts = ["favs", "srs", "plan", "stats", "settings"], i, k, keys;
    for (i = 0; i < parts.length; i++) {
      if (data[parts[i]] != null && !plain(data[parts[i]])) return bad("«" + parts[i] + "» no tiene el formato esperado");
    }
    var favs = flags(data.favs || {}, "favoritos");
    if (typeof favs === "string") return bad(favs);
    var plan = flags(data.plan || {}, "el plan");
    if (typeof plan === "string") return bad(plan);
    var srs = {};
    keys = Object.keys(data.srs || {});
    if (keys.length > 20000) return bad("el repaso tiene demasiadas entradas");
    for (i = 0; i < keys.length; i++) {
      var r = data.srs[keys[i]];
      if (!goodKey(keys[i]) || !plain(r)) return bad("el repaso tiene una entrada no válida");
      if (!num(r.b, 0, 5) || r.b !== Math.floor(r.b) || !num(r.d, 0, 1e14)) return bad("el repaso tiene valores no válidos");
      if ((r.n != null && !num(r.n, 0, 1e7)) || (r.ok != null && !num(r.ok, 0, 1e7)) || (r.t != null && !num(r.t, 0, 1e14))) return bad("el repaso tiene valores no válidos");
      srs[keys[i]] = { b: r.b, d: r.d, n: r.n || 0, ok: r.ok || 0, t: r.t || 0 };
    }
    var stats = {};
    if (data.stats && data.stats.days != null) {
      if (!plain(data.stats.days)) return bad("las estadísticas no tienen el formato esperado");
      stats.days = {};
      keys = Object.keys(data.stats.days);
      if (keys.length > 5000) return bad("las estadísticas tienen demasiadas entradas");
      for (i = 0; i < keys.length; i++) {
        var d = data.stats.days[keys[i]];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(keys[i]) || !plain(d) || !num(d.n, 0, 1e7) || !num(d.ok, 0, 1e7)) return bad("las estadísticas tienen valores no válidos");
        stats.days[keys[i]] = { n: d.n, ok: d.ok };
      }
    }
    var settings = {};
    keys = Object.keys(data.settings || {});
    for (i = 0; i < keys.length; i++) {
      k = keys[i];
      if (!Object.prototype.hasOwnProperty.call(SETTING_OK, k)) return bad("ajuste desconocido «" + String(k).slice(0, 30) + "»");
      if (!SETTING_OK[k](data.settings[k])) return bad("el ajuste «" + k + "» tiene un valor no válido");
      settings[k] = data.settings[k];
    }
    return { favs: favs, srs: srs, plan: plan, stats: stats, settings: settings };
  }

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
    /* Devuelve {ok:true} o {ok:false, error}. Si algo no cuadra no se toca el progreso actual. */
    importAll: function (data) {
      var v = checkImport(data);
      if (v.error) return { ok: false, error: v.error };
      this.favs = v.favs; this.srs = v.srs; this.plan = v.plan; this.stats = v.stats;
      this.settings = Object.assign({}, DEFAULTS, v.settings);
      set("favs", this.favs); set("srs", this.srs); set("plan", this.plan);
      set("stats", this.stats); this.saveSettings();
      App.emit("favs");
      App.emit("progress");
      return { ok: true };
    },
    clearProgress: function () {
      this.favs = {}; this.srs = {}; this.plan = {}; this.stats = {};
      del("favs"); del("srs"); del("plan"); del("stats");
      App.emit("favs");
      App.emit("progress");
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
