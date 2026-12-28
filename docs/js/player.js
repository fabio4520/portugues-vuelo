/* Oído: reproductor continuo. Cada elemento se une en UNA pista MP3 (audio + silencios)
   para que el navegador la trate como contenido largo y siga sonando con la pantalla bloqueada.
   Si no se puede unir, reproduce por partes en el mismo <audio> (pausas = WAV en silencio). */
(function () {
  "use strict";
  var App = window.App;
  var A = App.Audio, Mp3 = App.Mp3;

  var st = {
    source: "", title: "", queue: [], idx: 0,
    playing: false, loading: false, cue: "", line: -1, rep: 0, msg: ""
  };
  var gen = 0, alive = false, curTrack = null, trackCache = {}, fails = 0, wake = null;
  var segIdx = 0, segInTts = false;
  /* Chrome solo muestra notificación y mantiene en segundo plano el audio de 5 s o más. */
  var MIN_TRACK = 5.3;

  function S() { return App.Store.settings; }
  function emit() { App.emit("player", st); syncWake(); syncSession(); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  /* ---------- cola ---------- */
  function buildQueue(source) {
    var D = App.Data, items = [], title = "";
    if (source === "fav") { items = D.favPhrases(); title = "Favoritos"; }
    else if (source === "pri1") { items = D.phrases.filter(function (p) { return p.pri === 1; }); title = "Imprescindibles"; }
    else if (source === "dlgs") { return { title: "Diálogos", queue: D.dialogs.map(function (d) { return { kind: "d", d: d }; }) }; }
    else if (source.indexOf("dlg:") === 0) {
      var id = source.slice(4);
      var all = D.dialogs, at = 0;
      all.forEach(function (d, i) { if (d.id === id) at = i; });
      /* empieza en el diálogo elegido y sigue con los demás */
      var rot = all.slice(at).concat(all.slice(0, at));
      return { title: "Diálogos", queue: rot.map(function (d) { return { kind: "d", d: d }; }) };
    } else if (source.indexOf("cat:") === 0) {
      var key = source.slice(4);
      items = D.byCat[key] || [];
      title = D.catTitle(key);
    }
    if (S().onlyPri1) {
      var p1 = items.filter(function (p) { return p.pri === 1; });
      if (p1.length) items = p1;
    }
    if (S().shuffle) items = App.shuffle(items);
    return { title: title, queue: items.map(function (p) { return { kind: "p", p: p }; }) };
  }

  /* ---------- construcción de pistas ---------- */
  async function clip(key) {
    var b = await A.bytes(key);
    if (!b) return null;
    var info = null;
    try { info = Mp3.scan(b); } catch (e) { info = null; }
    return { bytes: b, info: info, dur: info ? info.dur : Math.max(1, b.length / 6000) };
  }
  function autoPause(dur, factor, extra) {
    var p = S().pause;
    if (p === "auto" || !Number(p)) return Math.min(12, Math.max(1, dur * factor + extra));
    return Number(p);
  }
  function aud(c, cue, line, rate) { return { k: "a", bytes: c.bytes, info: c.info, dur: c.dur, rate: rate || 1, cue: cue, line: line == null ? -1 : line }; }
  function sil(sec, line) { return { k: "s", sec: sec, cue: "pause", line: line == null ? -1 : line }; }
  function tts(text, lang, cue, line) { return { k: "t", text: text, lang: lang, cue: cue, line: line == null ? -1 : line }; }

  async function buildParts(item) {
    var mode = S().mode, parts = [];
    if (item.kind === "p") {
      var p = item.p;
      var got = await Promise.all([clip(p.id), clip(p.id + "_slow"), clip(p.id + "_es")]);
      var pt = got[0], slow = got[1], es = got[2];
      var canTts = A.ttsSupported();
      var ptPart = pt ? aud(pt, "pt") : (canTts ? tts(p.pt, "pt-BR", "pt") : null);
      if (!ptPart) return null;
      var slowPart = slow ? aud(slow, "slow") : (pt ? aud(pt, "slow", -1, 0.72) : tts(p.pt, "pt-BR", "slow"));
      var esPart = es ? aud(es, "es") : (canTts && p.es ? tts(p.es, "es-ES", "es") : null);
      var d = pt ? pt.dur : 2.5;
      if (mode === "recordar") {
        if (esPart) parts.push(esPart, sil(autoPause(d, 1.5, 1.5)));
        parts.push(slowPart, sil(0.5), ptPart, sil(1));
      } else if (mode === "shadowing") {
        var ds = slow ? slow.dur : d * 1.35;
        parts.push(slowPart, sil(autoPause(ds, 1.15, 0.6)), ptPart, sil(autoPause(d, 1.15, 0.6)));
      } else {
        parts.push(ptPart, sil(S().pause === "auto" ? 0.9 : Number(S().pause) || 0.9));
        if (esPart) parts.push(esPart, sil(0.9));
      }
      return parts;
    }
    var dlg = item.d, shadow = mode !== "escuchar";
    var clips = await Promise.all(dlg.lineas.map(function (l, i) { return clip(dlg.id + "-" + pad2(i + 1)); }));
    var any = false;
    dlg.lineas.forEach(function (l, i) {
      var c = clips[i];
      if (c) { parts.push(aud(c, "pt", i)); any = true; }
      else if (A.ttsSupported()) { parts.push(tts(l.pt, "pt-BR", "pt", i)); any = true; }
      else return;
      var dur = c ? c.dur : 2.5;
      parts.push(sil(shadow ? autoPause(dur, 1.2, 0.6) : 0.7, i));
    });
    if (!any) return null;
    parts.push(sil(1.2, dlg.lineas.length - 1));
    return parts;
  }

  /* Une las partes en un solo MP3 si todas comparten formato y velocidad. */
  function stitch(parts) {
    var ref = null, i, p;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      if (p.k === "t") return null;
      if (p.k === "a") {
        if (!p.info || p.rate !== 1) return null;
        if (!ref) ref = p.info;
        else if (!Mp3.sameFormat(ref, p.info)) return null;
      }
    }
    if (!ref) return null;
    var rate = S().rate || 1, chunks = [], cues = [], t = 0;
    for (i = 0; i < parts.length; i++) {
      p = parts[i];
      var dur;
      if (p.k === "a") {
        chunks.push(p.bytes.subarray(p.info.first, p.info.end));
        dur = p.info.dur;
      } else {
        /* la pausa no debe acortarse al cambiar la velocidad */
        var s = Mp3.silence(ref, p.sec * rate);
        chunks.push(s.bytes);
        dur = s.dur;
      }
      cues.push({ t0: t, t1: t + dur, cue: p.cue, line: p.line });
      t += dur;
    }
    if (t < MIN_TRACK) {
      var extra = Mp3.silence(ref, MIN_TRACK - t);
      chunks.push(extra.bytes);
      cues.push({ t0: t, t1: t + extra.dur, cue: "pause", line: parts[parts.length - 1].line });
      t += extra.dur;
    }
    return { blob: new Blob(chunks, { type: "audio/mpeg" }), cues: cues, dur: t };
  }

  function sig() { var s = S(); return [s.mode, s.pause, s.rate].join("|"); }
  function getTrack(idx) {
    var item = st.queue[idx];
    if (!item) return Promise.resolve(null);
    var key = idx + "|" + sig();
    if (!trackCache[key]) {
      trackCache[key] = buildParts(item).then(function (parts) {
        if (!parts || !parts.length) return null;
        var joined = null;
        try { joined = stitch(parts); } catch (e) { joined = null; }
        return { parts: parts, blob: joined && joined.blob, cues: joined && joined.cues, dur: joined ? joined.dur : 0 };
      }).catch(function () { return null; });
    }
    return trackCache[key];
  }
  function prune() {
    var keep = {};
    keep[st.idx + "|" + sig()] = 1; keep[(st.idx + 1) + "|" + sig()] = 1;
    Object.keys(trackCache).forEach(function (k) { if (!keep[k]) delete trackCache[k]; });
  }

  /* ---------- reproducción ---------- */
  function setCue(cue, line) {
    if (st.cue === cue && st.line === line) return;
    st.cue = cue; st.line = line;
    App.emit("player", st);
  }

  async function playSegments(track, my, from) {
    var rate = S().rate || 1;
    for (var i = from || 0; i < track.parts.length; i++) {
      if (my !== gen) return "cancel";
      var p = track.parts[i], res;
      segIdx = i; segInTts = false;
      setCue(p.cue, p.line);
      if (p.k === "a") res = await A.start(new Blob([p.bytes], { type: "audio/mpeg" }), p.rate * rate, "player");
      else if (p.k === "s") res = await A.start(Mp3.silenceWav(p.sec), 1, "player");
      else {
        segInTts = true;
        A.owner = "player";
        res = (await A.speak(p.text, p.lang, p.cue === "slow" ? 0.7 : 0.95)) ? "ended" : "error";
        segInTts = false;
      }
      if (my !== gen) return "cancel";
      if (res === "blocked" || res === "cancel") return res;
    }
    return "ended";
  }

  async function playIdx(my, from) {
    var item = st.queue[st.idx];
    if (!item) { halt("No hay nada que reproducir en esta lista."); return; }
    st.loading = true; emit();
    var track = await getTrack(st.idx);
    if (my !== gen) return;
    st.loading = false;
    if (!track) {
      if (++fails >= Math.min(st.queue.length, 25)) { halt("No hay audio disponible para esta lista."); return; }
      advance(my);
      return;
    }
    curTrack = track; alive = true;
    setMeta(item);
    prune();
    getTrack(st.idx + 1); /* prepara la siguiente para no dejar huecos */
    emit();
    var res;
    if (track.blob && !from) {
      setCue(track.cues[0].cue, track.cues[0].line);
      res = await A.start(track.blob, S().rate || 1, "player");
    } else if (track.blob && from) {
      res = await A.start(track.blob, S().rate || 1, "player");
    } else res = await playSegments(track, my, from);
    if (my !== gen) return;
    if (res === "cancel") return;
    if (res === "blocked") {
      alive = false; st.playing = false; st.msg = "Toca reproducir para empezar"; emit();
      return;
    }
    if (res === "error") { if (++fails >= 5) { halt("No se pudo reproducir el audio."); return; } }
    else fails = 0;
    st.rep++;
    if (st.rep < (Number(S().reps) || 1)) { playIdx(my); return; }
    advance(my);
  }

  function advance(my) {
    st.rep = 0; st.cue = ""; st.line = -1;
    if (st.idx + 1 >= st.queue.length) {
      st.idx = 0;
      halt("Fin de la lista. Toca reproducir para repetirla.");
      return;
    }
    st.idx++;
    playIdx(my);
  }

  function halt(msg) {
    gen++; alive = false; curTrack = null;
    st.playing = false; st.loading = false; st.msg = msg || ""; st.cue = ""; st.line = -1;
    if (A.owner === "player") A.stop();
    emit();
  }

  /* ---------- Media Session y Wake Lock ---------- */
  function setMeta(item) {
    if (!("mediaSession" in navigator) || !window.MediaMetadata) return;
    try {
      var hide = S().hideText;
      navigator.mediaSession.metadata = new window.MediaMetadata({
        title: item.kind === "p" ? (hide ? "Frase " + (st.idx + 1) : item.p.pt) : item.d.titulo,
        artist: item.kind === "p" ? (hide ? "" : item.p.es) : "Diálogo",
        album: st.title + " · " + (st.idx + 1) + "/" + st.queue.length,
        artwork: App.Data.embed ? [] : [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" }
        ]
      });
    } catch (e) { /* nada */ }
  }
  function syncSession() {
    if (!("mediaSession" in navigator)) return;
    try { navigator.mediaSession.playbackState = st.playing ? "playing" : (alive ? "paused" : "none"); } catch (e) { /* nada */ }
  }
  function initSession() {
    if (!("mediaSession" in navigator)) return;
    var map = {
      play: function () { Player.play(); },
      pause: function () { Player.pause(); },
      previoustrack: function () { Player.prev(true); },
      nexttrack: function () { Player.next(true); },
      stop: function () { Player.pause(); }
    };
    Object.keys(map).forEach(function (k) {
      try { navigator.mediaSession.setActionHandler(k, map[k]); } catch (e) { /* acción no soportada */ }
    });
  }
  function syncWake() {
    var want = !!(S().wake && st.playing && document.visibilityState === "visible");
    if (want && !wake && navigator.wakeLock && navigator.wakeLock.request) {
      navigator.wakeLock.request("screen").then(function (w) {
        wake = w;
        w.addEventListener("release", function () { if (wake === w) wake = null; });
        if (!(S().wake && st.playing)) { w.release().catch(function () {}); }
      }).catch(function () { /* no disponible o denegado */ });
    } else if (!want && wake) {
      var w0 = wake; wake = null;
      w0.release().catch(function () {});
    }
  }

  /* ---------- API ---------- */
  var Player = {
    state: st,
    init: function () {
      initSession();
      var el = A.el;
      el.addEventListener("timeupdate", function () {
        if (A.owner !== "player" || !curTrack || !curTrack.cues) return;
        var t = el.currentTime, cues = curTrack.cues;
        for (var i = 0; i < cues.length; i++) {
          if (t < cues[i].t1 || i === cues.length - 1) { setCue(cues[i].cue, cues[i].line); break; }
        }
      });
      /* pausa o reanudación desde fuera (auriculares, otra app, notificación) */
      el.addEventListener("pause", function () {
        if (A.owner !== "player" || !st.playing || !alive) return;
        if (el.ended || (el.duration && el.currentTime >= el.duration - 0.25)) return;
        st.playing = false; emit();
      });
      el.addEventListener("play", function () {
        if (A.owner !== "player" || st.playing || !alive) return;
        st.playing = true; st.msg = ""; emit();
      });
      document.addEventListener("visibilitychange", syncWake);
      App.on("settings", function (k) {
        if (k === "mode" || k === "pause" || k === "rate" || k === "reps") {
          trackCache = {};
          if (st.playing) { if (k === "mode") Player.jump(st.idx); }
          else if (alive || curTrack) {
            /* en pausa: la pista a medias era del ajuste anterior; al reanudar se arma de nuevo */
            gen++; alive = false; curTrack = null;
            st.rep = 0; st.cue = ""; st.line = -1;
            if (A.owner === "player") A.stop();
            emit();
          }
        } else if (k === "onlyPri1" || k === "shuffle") {
          if (st.source) Player.load(st.source, true);
        } else if (k === "wake") syncWake();
      });
      App.on("favs", function () { if (st.source === "fav" && !st.playing) Player.load("fav", true); });
    },

    load: function (source, force) {
      if (!force && source === st.source && st.queue.length) return;
      gen++; alive = false; curTrack = null; trackCache = {}; fails = 0;
      if (A.owner === "player") A.stop();
      var q = buildQueue(source);
      st.source = source; st.title = q.title; st.queue = q.queue;
      st.idx = 0; st.rep = 0; st.playing = false; st.loading = false; st.cue = ""; st.line = -1; st.msg = "";
      emit();
    },

    play: function () {
      if (!st.queue.length || st.playing) return;
      st.playing = true; st.msg = "";
      if (alive && curTrack && A.owner === "player" && !segInTts && A.el.getAttribute("src") && !A.el.ended) {
        var p = A.el.play();
        if (p && p.catch) p.catch(function () { /* se reintenta al tocar de nuevo */ });
        emit();
        return;
      }
      var my = ++gen;
      playIdx(my, curTrack && !curTrack.blob && alive ? segIdx : 0);
    },
    pause: function () {
      if (!st.playing) return;
      st.playing = false;
      if (segInTts) { gen++; A.cancelSpeech(); }
      else if (A.owner === "player") { try { A.el.pause(); } catch (e) { /* nada */ } }
      emit();
    },
    toggle: function () { if (st.playing) this.pause(); else this.play(); },

    /* Otro sonido (botón de una tarjeta) toma el <audio>: la sesión se corta y luego se retoma desde el inicio de la pista. */
    interrupt: function () {
      if (!alive && !st.playing) return;
      gen++; alive = false; curTrack = null;
      st.playing = false; st.loading = false;
      emit();
    },

    jump: function (i, autoplay) {
      if (!st.queue.length) return;
      var n = st.queue.length;
      st.idx = ((i % n) + n) % n;
      st.rep = 0; st.cue = ""; st.line = -1; st.msg = "";
      var was = st.playing || autoplay;
      var my = ++gen;
      alive = false; curTrack = null;
      if (was) { st.playing = true; playIdx(my); }
      else { if (A.owner === "player") A.stop(); emit(); }
    },
    next: function (autoplay) { this.jump(st.idx + 1, autoplay); },
    prev: function (autoplay) { this.jump(st.idx - 1, autoplay); },

    /* Diálogos: saltar a una línea */
    seekLine: function (line) {
      var item = st.queue[st.idx];
      if (!item || item.kind !== "d") return;
      if (alive && curTrack && curTrack.cues && A.owner === "player") {
        for (var i = 0; i < curTrack.cues.length; i++) {
          var c = curTrack.cues[i];
          if (c.line === line && c.cue !== "pause") {
            try { A.el.currentTime = c.t0 + 0.01; } catch (e) { /* nada */ }
            setCue(c.cue, c.line);
            if (!st.playing) this.play();
            return;
          }
        }
      }
      /* sin pista unida o sin sesión: arranca la pista y salta al llegar */
      var self = this, my = ++gen;
      alive = false; curTrack = null; st.playing = true; st.msg = "";
      getTrack(st.idx).then(function (track) {
        if (my !== gen) return;
        if (track && !track.blob) {
          var from = 0;
          track.parts.forEach(function (p, i) { if (!from && p.line === line && p.k !== "s") from = i; });
          playIdx(my, from);
          return;
        }
        playIdx(my);
        if (track && track.cues) {
          var c0 = null;
          track.cues.forEach(function (c) { if (!c0 && c.line === line && c.cue !== "pause") c0 = c; });
          if (c0 && c0.t0 > 0) {
            var el = A.el;
            var onMeta = function () {
              el.removeEventListener("loadedmetadata", onMeta);
              if (my === gen) { try { el.currentTime = c0.t0 + 0.01; setCue(c0.cue, c0.line); } catch (e) { /* nada */ } }
            };
            el.addEventListener("loadedmetadata", onMeta);
          }
        }
        void self;
      });
    },

    current: function () { return st.queue[st.idx] || null; },
    isAlive: function () { return alive; },
    /* para pruebas: información de la pista en curso */
    debug: function () {
      return curTrack ? { stitched: !!curTrack.blob, dur: curTrack.dur, parts: curTrack.parts.length, cues: curTrack.cues ? curTrack.cues.length : 0 } : null;
    },
    _track: function (idx) { return getTrack(idx == null ? st.idx : idx); }
  };

  App.Player = Player;
})();
