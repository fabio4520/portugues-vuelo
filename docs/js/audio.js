/* Audio: clave -> bytes (packs o __EMBED__), un único <audio> reutilizado, utilidades MP3 y voz sintética. */
(function () {
  "use strict";
  var App = window.App;
  var EMBED_AUDIO = window.__EMBED__ && window.__EMBED__.audio && typeof window.__EMBED__.audio === "object"
    ? window.__EMBED__.audio : null;

  /* ================= MP3: lectura de cabeceras, silencio y unión ================= */
  var BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  var BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
  var SR = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

  function header(b, i) {
    if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
    var ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3;
    if (ver === 1 || layer !== 1) return null; /* solo Layer III */
    var bri = b[i + 2] >> 4, sri = (b[i + 2] >> 2) & 3, pad = (b[i + 2] >> 1) & 1;
    if (bri === 0 || bri === 15 || sri === 3) return null;
    var br = (ver === 3 ? BR1 : BR2)[bri] * 1000, sr = SR[ver][sri];
    var spf = ver === 3 ? 1152 : 576;
    var len = Math.floor((ver === 3 ? 144 : 72) * br / sr) + pad;
    var mono = (b[i + 3] >> 6) === 3;
    return { ver: ver, sr: sr, br: br, spf: spf, len: len, pad: pad, mono: mono };
  }

  /* Recorre el clip: devuelve formato, rango útil (sin ID3 ni cabecera Xing/Info) y duración exacta. */
  function scan(b) {
    var i = 0, n = b.length;
    if (n > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
      i = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f));
      if (b[5] & 0x10) i += 10;
    }
    var first = -1, end = -1, frames = 0, h0 = null, guard = 0;
    while (i + 4 <= n) {
      var h = header(b, i);
      if (!h) {
        if (first >= 0 && n - i === 128 && b[i] === 0x54 && b[i + 1] === 0x41 && b[i + 2] === 0x47) break; /* ID3v1 */
        i++; if (++guard > 65536) break;
        continue;
      }
      if (first < 0) {
        /* confirma con la cabecera siguiente para no confundir datos con sincronía */
        var nx = i + h.len;
        if (nx + 4 <= n && !header(b, nx)) { i++; continue; }
        h0 = h;
        var side = h.ver === 3 ? (h.mono ? 17 : 32) : (h.mono ? 9 : 17);
        var t = i + 4 + side;
        var tag = t + 4 <= n ? String.fromCharCode(b[t], b[t + 1], b[t + 2], b[t + 3]) : "";
        if (tag === "Xing" || tag === "Info") { i += h.len; first = i; end = i; continue; }
        first = i;
      } else if (h.sr !== h0.sr || h.ver !== h0.ver) { i++; continue; }
      frames++;
      i += h.len;
      end = Math.min(i, n);
    }
    if (!h0 || frames < 1) return null;
    return {
      ver: h0.ver, sr: h0.sr, mono: h0.mono, spf: h0.spf, first: first, end: end, frames: frames,
      dur: frames * h0.spf / h0.sr, hdr: [b[first], b[first + 1], b[first + 2], b[first + 3]], brLen: h0.len - h0.pad
    };
  }

  /* Tramas MP3 de silencio con el mismo formato que el clip de referencia
     (cabecera válida + información lateral y datos a cero = silencio digital). */
  function silence(info, sec) {
    var frameDur = info.spf / info.sr;
    var count = Math.max(1, Math.round(sec / frameDur));
    var len = info.brLen;
    var out = new Uint8Array(count * len);
    var b1 = info.hdr[1] | 1;            /* sin CRC */
    var b2 = info.hdr[2] & ~2 & 0xff;    /* sin relleno */
    for (var k = 0; k < count; k++) {
      var o = k * len;
      out[o] = 0xff; out[o + 1] = b1; out[o + 2] = b2; out[o + 3] = info.hdr[3];
    }
    return { bytes: out, dur: count * frameDur };
  }

  function sameFormat(a, b) { return a && b && a.ver === b.ver && a.sr === b.sr && a.mono === b.mono; }

  /* WAV de silencio (para pausas cuando no se pueden unir los MP3). */
  function silenceWav(sec) {
    var rate = 8000, n = Math.max(1, Math.round(sec * rate));
    var buf = new ArrayBuffer(44 + n), v = new DataView(buf), u = new Uint8Array(buf);
    function w(o, s) { for (var i = 0; i < s.length; i++) u[o + i] = s.charCodeAt(i); }
    w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE"); w(12, "fmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
    w(36, "data"); v.setUint32(40, n, true);
    u.fill(128, 44);
    return new Blob([buf], { type: "audio/wav" });
  }

  App.Mp3 = { scan: scan, silence: silence, sameFormat: sameFormat, silenceWav: silenceWav };

  /* ================= Índice de packs y bytes por clave ================= */
  var index = { version: "", packs: {}, items: {} };
  var packBlobs = new Map(); /* nombre -> Promise<Blob>; pocos a la vez */
  var MAX_PACKS = 4;

  function b64ToBytes(b64) {
    var s = String(b64);
    var c = s.indexOf(",");
    if (s.slice(0, 5) === "data:" && c > 0) s = s.slice(c + 1);
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function packBlob(name) {
    var p = packBlobs.get(name);
    if (p) { packBlobs.delete(name); packBlobs.set(name, p); return p; }
    p = (async function () {
      var url = "packs/" + name, resp = null;
      if (window.caches) { try { resp = await window.caches.match(url); } catch (e) { resp = null; } }
      if (!resp) resp = await fetch(url);
      if (!resp.ok) throw new Error("pack " + resp.status);
      return resp.blob();
    })();
    packBlobs.set(name, p);
    p.catch(function () { if (packBlobs.get(name) === p) packBlobs.delete(name); });
    while (packBlobs.size > MAX_PACKS) packBlobs.delete(packBlobs.keys().next().value);
    return p;
  }

  /* ================= Elemento <audio> único ================= */
  var el = null, token = 0, curUrl = null, curResolve = null;

  function finish(result) {
    var r = curResolve;
    curResolve = null;
    if (r) r(result);
  }

  var Audio = {
    el: null,
    owner: "",            /* "clip" | "player" */
    lastError: "",

    init: function () {
      el = this.el = document.getElementById("au");
      el.addEventListener("ended", function () { finish("ended"); });
      el.addEventListener("error", function () { if (el.getAttribute("src")) finish("error"); });
      if ("speechSynthesis" in window) {
        try {
          window.speechSynthesis.getVoices();
          window.speechSynthesis.addEventListener("voiceschanged", function () { App.emit("voices"); });
        } catch (e) { /* nada */ }
      }
    },

    loadIndex: function () {
      if (EMBED_AUDIO) return Promise.resolve();
      return fetch("packs/index.json")
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (j && j.items && typeof j.items === "object") {
            index = { version: String(j.version || ""), packs: j.packs || {}, items: j.items, extra: Array.isArray(j.extra) ? j.extra : [] };
            packBlobs.clear();
            App.emit("audioindex");
          }
        })
        .catch(function () { /* sin índice: se usará la voz del teléfono */ });
    },
    version: function () { return index.version; },
    count: function () { return EMBED_AUDIO ? Object.keys(EMBED_AUDIO).length : Object.keys(index.items).length; },

    has: function (key) {
      if (!key) return false;
      if (EMBED_AUDIO) return typeof EMBED_AUDIO[key] === "string" && EMBED_AUDIO[key].length > 0;
      return Object.prototype.hasOwnProperty.call(index.items, key);
    },

    /* Promise<Uint8Array|null> */
    bytes: function (key) {
      if (!this.has(key)) return Promise.resolve(null);
      if (EMBED_AUDIO) {
        try { return Promise.resolve(b64ToBytes(EMBED_AUDIO[key])); } catch (e) { return Promise.resolve(null); }
      }
      var it = index.items[key];
      return packBlob(it[0]).then(function (blob) {
        return blob.slice(it[1], it[1] + it[2]).arrayBuffer();
      }).then(function (ab) {
        return ab.byteLength ? new Uint8Array(ab) : null;
      }).catch(function () { return null; });
    },

    /* Reproduce un Blob en el elemento único. Resuelve con "ended" | "error" | "blocked" | "cancel". */
    start: function (blob, rate, owner) {
      finish("cancel");
      var my = ++token;
      var url = URL.createObjectURL(blob);
      var old = curUrl;
      curUrl = url;
      this.owner = owner || "clip";
      this.cancelSpeech();
      el.src = url;
      if (old) URL.revokeObjectURL(old);
      rate = rate || 1;
      el.defaultPlaybackRate = rate;
      el.playbackRate = rate;
      var self = this;
      return new Promise(function (resolve) {
        curResolve = resolve;
        var p = el.play();
        if (p && p.catch) {
          p.catch(function (err) {
            if (my !== token || curResolve !== resolve) return;
            var name = (err && err.name) || "";
            if (name === "AbortError") return; /* pausa o cambio de pista: no es un fallo */
            self.lastError = name;
            finish(name === "NotAllowedError" ? "blocked" : "error");
          });
        }
      });
    },

    stop: function () {
      token++;
      finish("cancel");
      if (el) { try { el.pause(); } catch (e) { /* nada */ } }
      this.cancelSpeech();
    },

    /* Reproducción suelta de una clave (botones). opts: {rate, text, lang}
       Si falta <id>_slow usa <id> a 0.72; si no hay audio, voz sintética con opts.text. */
    playKey: async function (key, opts) {
      opts = opts || {};
      var rate = opts.rate || 1, k = key;
      if (k && !this.has(k) && /_slow$/.test(k)) { k = k.replace(/_slow$/, ""); rate *= 0.72; }
      if (App.Player) App.Player.interrupt();
      if (k && this.has(k)) {
        var b = await this.bytes(k);
        if (b) {
          var res = await this.start(new Blob([b], { type: "audio/mpeg" }), rate * (App.Store.settings.rate || 1), "clip");
          if (res === "ended" || res === "cancel") return true;
          if (res === "blocked") { App.toast("Toca de nuevo para reproducir"); return false; }
        }
      }
      /* sin audio grabado: voz del teléfono, salvo que conste que no hay voz portuguesa */
      if (opts.text && this.ttsSupported() && this.voiceStatus() !== "none") {
        this.stop();
        if (await this.speak(opts.text, opts.lang || "pt-BR", rate < 1 ? 0.7 : 0.95)) return true;
      }
      App.toast(!opts.text ? "Este audio no está disponible sin conexión"
        : k && this.has(k) ? "Este audio no está descargado y falta la voz portuguesa del teléfono"
        : "Sin audio grabado; instala la voz portuguesa del teléfono", 4500);
      return false;
    },
    canPlay: function (key, text) {
      return this.has(key) || (/_slow$/.test(key || "") && this.has(String(key).replace(/_slow$/, ""))) ||
        (!!text && this.ttsSupported());
    },

    /* ---------- voz sintética ---------- */
    ttsSupported: function () { return "speechSynthesis" in window && "SpeechSynthesisUtterance" in window; },
    voices: function () {
      try { return window.speechSynthesis.getVoices() || []; } catch (e) { return []; }
    },
    pickVoice: function (lang) {
      var want = String(lang).toLowerCase().replace("_", "-");
      var vs = this.voices(), exact = null, loose = null;
      vs.forEach(function (v) {
        var l = String(v.lang || "").toLowerCase().replace("_", "-");
        if (l === want && (!exact || v.localService)) exact = v;
        else if (l.slice(0, 2) === want.slice(0, 2) && !loose) loose = v;
      });
      return exact || loose;
    },
    /* "ok" hay voz pt · "none" hay voces pero ninguna pt · "unknown" el navegador no las lista · "nosupport" */
    voiceStatus: function () {
      if (!this.ttsSupported()) return "nosupport";
      var vs = this.voices();
      if (!vs.length) return "unknown";
      return this.pickVoice("pt-BR") ? "ok" : "none";
    },
    cancelSpeech: function () {
      if (this.ttsSupported()) { try { window.speechSynthesis.cancel(); } catch (e) { /* nada */ } }
    },
    speak: function (text, lang, rate) {
      var self = this;
      if (!this.ttsSupported() || !text) return Promise.resolve(false);
      return new Promise(function (resolve) {
        var done = false;
        function end(ok) { if (!done) { done = true; resolve(ok); } }
        try {
          window.speechSynthesis.cancel();
          var u = new window.SpeechSynthesisUtterance(String(text));
          u.lang = lang || "pt-BR";
          var v = self.pickVoice(u.lang);
          if (v) u.voice = v;
          u.rate = rate || 1;
          u.onend = function () { end(true); };
          /* interrumpida por otro audio o por una pausa: no es un fallo de voz */
          u.onerror = function (ev) { end(!!ev && (ev.error === "interrupted" || ev.error === "canceled")); };
          window.speechSynthesis.speak(u);
          setTimeout(function () { end(false); }, 8000 + String(text).length * 150);
        } catch (e) { end(false); }
      });
    },

    /* Busca una clave de audio para un texto en portugués ya conocido (frases, diccionario, diálogos). */
    keyForText: function (pt) {
      if (!textIndex) {
        textIndex = {};
        var D = App.Data, self = this;
        /* textos sueltos con audio grabado: ejemplos de la guía y correcciones */
        ((index.extra && index.extra.length ? index.extra : (window.__EMBED__ && window.__EMBED__.extra)) || []).forEach(function (x) { if (x && self.has(String(x[1]))) textIndex[App.norm(x[0])] = String(x[1]); });
        D.dictionary.forEach(function (e) { if (self.has(e[0])) textIndex[App.norm(e[2])] = e[0]; });
        D.dialogs.forEach(function (d) {
          d.lineas.forEach(function (l, i) {
            var k = d.id + "-" + (i < 9 ? "0" : "") + (i + 1);
            if (self.has(k)) textIndex[App.norm(l.pt)] = k;
          });
        });
        D.traps.falsos_amigos.forEach(function (f) { if (f.id && f.ejemplo_pt && self.has(f.id)) textIndex[App.norm(f.ejemplo_pt)] = f.id; });
        D.phrases.forEach(function (p) { if (self.has(p.id)) textIndex[App.norm(p.pt)] = p.id; });
      }
      return textIndex[App.norm(pt)] || "";
    }
  };
  var textIndex = null;
  App.on("audioindex", function () { textIndex = null; });

  App.Audio = Audio;
})();
