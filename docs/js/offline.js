/* Descarga offline: guarda en caché todo lo listado en precache-manifest.json,
   con progreso por bytes, reanudable, con reintentos. */
(function () {
  "use strict";
  var App = window.App;
  var PREFIX = "ptoff-";
  var ALL = PREFIX + "all-";
  var CONCURRENCY = 3, TRIES = 3;

  var state = {
    status: "idle",   /* idle | checking | downloading | done | error | unsupported | embed | nomanifest */
    total: 0, loaded: 0, pct: 0, version: "", failed: 0, files: 0, updated: false, msg: ""
  };
  var running = false, lastEmit = 0, emitTimer = 0;
  /* pasadas automáticas tras una descarga incompleta (vuelve la red o quedaron faltantes) */
  var again = false, passes = 0, MAX_PASSES = 5;

  function emit(force) {
    state.pct = state.total ? Math.min(100, Math.floor(state.loaded * 100 / state.total)) : 0;
    var now = Date.now();
    if (force || now - lastEmit > 150) {
      lastEmit = now; clearTimeout(emitTimer);
      App.emit("offline", state);
    } else {
      clearTimeout(emitTimer);
      emitTimer = setTimeout(function () { lastEmit = Date.now(); App.emit("offline", state); }, 160);
    }
  }
  function set(status, msg) { state.status = status; state.msg = msg || ""; emit(true); }
  function saved() { return App.Store.get("offline", null); }
  function abs(url) { return new URL(url, location.href).href; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function supported() {
    return !App.Data.embed && /^https?:$/.test(location.protocol) && "caches" in window && "serviceWorker" in navigator;
  }

  async function fetchManifest() {
    if (navigator.onLine !== false) try {
      var r = await fetch("precache-manifest.json?nocache=" + Date.now(), { cache: "no-store" });
      if (r.ok) {
        var m = await r.json();
        if (m && Array.isArray(m.files)) return { m: m, fresh: true };
      }
    } catch (e) { /* sin red */ }
    try {
      var c = await window.caches.match("precache-manifest.json");
      if (c) {
        var mc = await c.json();
        if (mc && Array.isArray(mc.files)) return { m: mc, fresh: false };
      }
    } catch (e) { /* nada */ }
    return null;
  }

  async function downloadOne(cache, f, version, progress) {
    var lastErr = null;
    for (var attempt = 0; attempt < TRIES; attempt++) {
      var got = 0, counted = 0;
      var count = function () {
        var c = Math.min(got, f.bytes);
        if (c !== counted) { progress(c - counted); counted = c; }
      };
      try {
        var sep = f.url.indexOf("?") >= 0 ? "&" : "?";
        var resp = await fetch(f.url + sep + "nocache=" + encodeURIComponent(version), { cache: "no-store" });
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var chunks = [];
        if (resp.body && resp.body.getReader) {
          var reader = resp.body.getReader();
          for (;;) {
            var step = await reader.read();
            if (step.done) break;
            chunks.push(step.value);
            got += step.value.byteLength;
            count();
          }
        } else {
          var ab = await resp.arrayBuffer();
          chunks.push(ab); got = ab.byteLength;
          count();
        }
        if (!got) throw new Error("vacío");
        var type = resp.headers.get("Content-Type") || "application/octet-stream";
        await cache.put(abs(f.url), new Response(new Blob(chunks, { type: type }), {
          status: 200, headers: { "Content-Type": type, "Content-Length": String(got) }
        }));
        /* el tamaño real puede diferir del declarado: cuenta el archivo como completo */
        if (counted !== f.bytes) { progress(f.bytes - counted); counted = f.bytes; }
        return true;
      } catch (e) {
        lastErr = e;
        if (counted) { progress(-counted); counted = 0; }
        if (attempt < TRIES - 1) await sleep(700 * (attempt + 1) * (attempt + 1));
      }
    }
    console.warn("No se pudo descargar " + f.url, lastErr && lastErr.message);
    return false;
  }

  async function run(force) {
    if (!supported()) {
      set(App.Data.embed ? "embed" : "unsupported");
      return;
    }
    var prev = saved();
    if (state.status !== "done") set("checking");
    var got = await fetchManifest();
    if (!got) {
      if (prev && prev.done && (await window.caches.has(ALL + prev.version))) {
        state.version = prev.version; state.total = state.loaded = prev.bytes || 1;
        set("done");
      } else set("nomanifest", navigator.onLine === false ? "Sin conexión" : "No se encontró la lista de archivos");
      return;
    }
    var m = got.m, version = String(m.version || "sin-version");
    var files = m.files.filter(function (f) { return f && typeof f.url === "string" && f.url; }).map(function (f) {
      return { url: f.url, bytes: Math.max(1, Number(f.bytes) || 1) };
    });
    var cache = await window.caches.open(ALL + version);
    var have = {};
    if (!force) (await cache.keys()).forEach(function (req) { have[req.url] = 1; });
    var missing = files.filter(function (f) { return !have[abs(f.url)]; });

    state.version = version; state.files = files.length; state.failed = 0;
    state.total = files.reduce(function (s, f) { return s + f.bytes; }, 0);
    state.loaded = state.total - missing.reduce(function (s, f) { return s + f.bytes; }, 0);

    if (missing.length) {
      if (!got.fresh) {
        /* sin red y con huecos: no se puede completar ahora */
        state.failed = missing.length;
        set("error", "Sin conexión: faltan " + missing.length + " archivos");
        return;
      }
      set("downloading");
      if (navigator.storage && navigator.storage.persist) {
        try { await navigator.storage.persist(); } catch (e) { /* opcional */ }
      }
      var queue = missing.slice(), failed = 0;
      var worker = async function () {
        while (queue.length) {
          var f = queue.shift();
          var ok = await downloadOne(cache, f, version, function (delta) { state.loaded += delta; emit(); });
          if (!ok) failed++;
        }
      };
      var workers = [];
      for (var i = 0; i < CONCURRENCY; i++) workers.push(worker());
      await Promise.all(workers);
      if (failed) {
        state.failed = failed;
        set("error", failed === 1 ? "Falta 1 archivo" : "Faltan " + failed + " archivos");
        return;
      }
    }

    /* completo: guarda el manifiesto, marca y limpia cachés de versiones anteriores */
    try {
      await cache.put(abs("precache-manifest.json"), new Response(JSON.stringify(m), { headers: { "Content-Type": "application/json" } }));
    } catch (e) { /* nada */ }
    state.loaded = state.total;
    var wasOther = !!(prev && prev.done && prev.version && prev.version !== version);
    App.Store.set("offline", { done: true, version: version, bytes: state.total, files: files.length, ts: Date.now() });
    try {
      var names = await window.caches.keys();
      /* se conserva el núcleo del service worker de esta misma versión como respaldo */
      await Promise.all(names.filter(function (n) { return n.indexOf(PREFIX) === 0 && n !== ALL + version && n !== PREFIX + "core-" + version; })
        .map(function (n) { return window.caches.delete(n); }));
    } catch (e) { /* nada */ }
    if (wasOther || (force && missing.length)) state.updated = wasOther;
    set("done");
    if (missing.length) App.Audio.loadIndex();
  }

  var Offline = {
    state: state,
    supported: supported,
    start: function (force, auto) {
      var self = this;
      if (!auto) passes = 0;
      /* llega «online» o un reintento mientras corre: se anota para relanzar al terminar */
      if (running) { again = true; return Promise.resolve(); }
      running = true; again = false;
      return run(!!force).catch(function (e) {
        console.warn("Descarga offline: " + (e && e.message));
        set("error", "No se pudo completar la descarga");
      }).then(function () {
        running = false;
        if (state.status !== "error" && state.status !== "nomanifest") { passes = 0; return; }
        if ((again || navigator.onLine !== false) && passes < MAX_PASSES) {
          var wait = again ? 400 : 1500 * (passes + 1);
          passes++; again = false;
          setTimeout(function () {
            if (!running && state.status !== "done") self.start(false, true);
          }, wait);
        }
      });
    },
    init: function () {
      var self = this;
      if (!supported()) { set(App.Data.embed ? "embed" : "unsupported"); return; }
      if (navigator.storage && navigator.storage.persist) {
        try { navigator.storage.persist().catch(function () {}); } catch (e) { /* opcional */ }
      }
      var prev = saved();
      if (prev && prev.done) {
        state.version = prev.version; state.total = state.loaded = prev.bytes || 1; state.files = prev.files || 0;
        set("done");
      }
      window.addEventListener("online", function () {
        if (state.status !== "done") self.start();
      });
      setTimeout(function () { self.start(); }, 900);
    },
    /* Texto corto para la cabecera del plan y ajustes */
    label: function () {
      switch (state.status) {
        case "done": return "Lista para usar sin internet";
        case "downloading": return "Descarga offline: " + state.pct + " %";
        case "checking": return "Comprobando descarga offline…";
        case "error": return "Descarga offline incompleta: " + state.pct + " %";
        case "nomanifest": return "Descarga offline pendiente";
        case "embed": return "Archivo único: todo incluido";
        case "unsupported": return "Este navegador no puede guardar la app para usarla sin internet";
        default: return "Preparando descarga offline…";
      }
    }
  };

  App.Offline = Offline;
})();
