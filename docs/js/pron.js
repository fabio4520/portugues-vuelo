/* ptToPron: pronunciación figurada aproximada por reglas, según la convención del contrato.
   Es una ayuda, no una transcripción exacta. */
(function () {
  "use strict";
  var App = window.App;

  var BASE = { "á": "a", "à": "a", "â": "a", "ã": "a", "é": "e", "ê": "e", "í": "i", "ó": "o", "ô": "o", "õ": "o", "ú": "u", "ü": "u" };
  var STRESS_MARK = "áéíóúâêô";
  var VOWELS = "aeiouyáàâãéêíóôõúü";

  /* Palabras frecuentes que las reglas no resuelven bien. */
  var EXC = {
    "muito": "MUIN-tu", "muita": "MUIN-ta", "muitos": "MUIN-tus", "muitas": "MUIN-tas",
    "táxi": "TAK-si", "taxi": "TAK-si", "táxis": "TAK-sis", "fixo": "FIK-su", "sexo": "SEK-su",
    "próximo": "PRO-si-mu", "próxima": "PRO-si-ma", "máximo": "MA-si-mu", "trouxe": "TROU-si",
    "porque": "por-KE", "ao": "au", "aos": "aus",
    "cinquenta": "sin-KUEN-ta", "tranquilo": "tran-KUI-lu", "tranquila": "tran-KUI-la", "frequente": "fre-KUEN-chi",
    "ok": "o-KEI", "wifi": "uai-FAI", "whatsapp": "uats-A-pi", "show": "shou", "shopping": "SHO-pin",
    "pix": "piks", "uber": "U-ber", "internet": "in-ter-NE-chi", "airbnb": "er-bi-en-BI", "online": "on-LAI-ni"
  };

  function isV(c) { return !!c && VOWELS.indexOf(c) >= 0; }
  function baseOf(c) { return BASE[c] || (c === "y" ? "i" : c); }
  function isEI(c) { var b = baseOf(c || ""); return b === "e" || b === "i"; }

  /* Divide la palabra en unidades: vocales y consonantes (dígrafos juntos). */
  function units(w) {
    var U = [], i = 0, n = w.length;
    function V(g, len, o) {
      var c = g.charAt(0);
      U.push({ v: true, g: g, b: baseOf(c), o: o || null, acc: STRESS_MARK.indexOf(c) >= 0, til: c === "ã" || c === "õ" });
      i += len;
    }
    function C(g, len, o) { U.push({ v: false, g: g, o: o == null ? null : o }); i += len; }
    while (i < n) {
      var c = w.charAt(i), c2 = w.charAt(i + 1), c3 = w.charAt(i + 2), two = c + c2;
      if (isV(c)) {
        if (two === "ão") V("ão", 2, "aun");
        else if (two === "ãe") V("ãe", 2, "ain");
        else if (two === "õe") V("õe", 2, "oin");
        else if (c === "ã") V("ã", 1, "an");
        else if (c === "õ") V("õ", 1, "on");
        else V(c, 1);
        continue;
      }
      if (c + c2 + c3 === "tch") C("tch", 3, "ch");
      else if (two === "nh") C("nh", 2, "ñ");
      else if (two === "lh") C("lh", 2, "ly");
      else if (two === "ch") C("ch", 2, "sh");
      else if (two === "rr") C("rr", 2, "j");
      else if (two === "ss") C("ss", 2, "s");
      else if (two === "qu" && isV(c3)) C("qu", 2, isEI(c3) ? "k" : "ku");
      else if (two === "gu" && isV(c3)) C("gu", 2, "gu");
      else if ((two === "sc" || two === "xc") && isEI(c3)) C(two, 2, "s");
      else if (c === "c") C("c", 1, isEI(c2) ? "s" : "k");
      else if (c === "ç") C("ç", 1, "s");
      else if (c === "g") C("g", 1, isEI(c2) ? "zh" : "g");
      else if (c === "j") C("j", 1, "zh");
      else if (c === "q") C("q", 1, "k");
      else if (c === "h") C("h", 1, "");
      else if (c === "w") C("w", 1, "u");
      else if (/[a-zñ]/.test(c)) C(c, 1);
      else i++; /* apóstrofos y otros signos */
    }
    return U;
  }

  function word(raw) {
    var w = raw.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(EXC, w)) return EXC[w];
    var U = units(w);
    if (!U.some(function (u) { return u.v; })) return w;

    /* --- sílabas --- */
    var syl = [], cons = [], cur = null;
    function joins(prev, u, idx) {
      if (!prev || prev.o || u.o || u.acc) return false;
      if (u.g !== "i" && u.g !== "u") return false;
      var pb = prev.b;
      if (!(pb === "a" || pb === "e" || pb === "o" || (pb === "u" && u.g === "i") || (pb === "i" && u.g === "u"))) return false;
      var nx = U[idx + 1], nx2 = U[idx + 2];
      if (nx && !nx.v) {
        if (nx.g === "nh") return false;
        if ("lrzmn".indexOf(nx.g) >= 0 && nx.g.length === 1 && (!nx2 || !nx2.v)) return false;
      }
      return true;
    }
    function cluster(a, b) {
      return a.g.length === 1 && b.g.length === 1 && "lr".indexOf(b.g) >= 0 && "pbtdcgfvk".indexOf(a.g) >= 0;
    }
    U.forEach(function (u, idx) {
      if (!u.v) { cons.push(idx); return; }
      if (cur && !cons.length && cur.nu.length === 1 && joins(U[cur.nu[0]], u, idx)) { cur.nu.push(idx); return; }
      var s = { on: [], nu: [idx], co: [] };
      if (!cur) s.on = cons;
      else {
        var k = cons.length;
        if (k === 1) s.on = cons;
        else if (k >= 2) {
          var cut = cluster(U[cons[k - 2]], U[cons[k - 1]]) ? k - 2 : k - 1;
          cur.co = cons.slice(0, cut);
          s.on = cons.slice(cut);
        }
      }
      syl.push(s); cur = s; cons = [];
    });
    cur.co = cur.co.concat(cons);

    /* --- sílaba tónica --- */
    var mono = syl.length === 1, stress = -1, tilde = -1;
    syl.forEach(function (s, si) {
      s.nu.forEach(function (ui) {
        if (U[ui].acc && stress < 0) stress = si;
        if (U[ui].til) tilde = si;
      });
    });
    if (stress < 0) stress = tilde;
    if (stress < 0) {
      var letters = w.replace(/[^a-zà-ÿ]/g, "");
      stress = /(a|e|o|as|es|os|am|em|ens)$/.test(letters) ? Math.max(0, syl.length - 2) : syl.length - 1;
    }

    /* --- transcripción por sílaba --- */
    var out = syl.map(function (s, si) {
      var last = si === syl.length - 1;
      var v0 = U[s.nu[0]], v1 = s.nu.length > 1 ? U[s.nu[1]] : null;
      var coda = s.co.map(function (i) { return U[i]; });
      var codaG = coda.map(function (u) { return u.g; }).join("");
      var nu;
      if (v0.o) nu = v0.o;
      else {
        var b = v0.b;
        var reduce = last && !v1 && !v0.acc && (si !== stress || mono) && (codaG === "" || codaG === "s");
        if (reduce && b === "e") b = "i";
        else if (reduce && b === "o") b = "u";
        nu = b + (v1 ? v1.b : "");
      }
      var co = "";
      coda.forEach(function (u, j) {
        var g = u.g;
        if (g === "m" || g === "n") {
          if (j === 0 && !v1 && !v0.o) {
            if (last && v0.b === "e" && (codaG === "m" || codaG === "ns")) nu = "ei";
            else if (last && v0.b === "a" && codaG === "m" && si !== stress) nu = "au";
          }
          co += "n";
        } else if (g === "l") co += "u";
        else if (g === "z" || g === "x") co += "s";
        else co += (u.o != null ? u.o : g);
      });
      var on = "";
      s.on.forEach(function (ui, j) {
        var u = U[ui], g = u.g, prev = U[ui - 1], next = U[ui + 1];
        var lastOn = j === s.on.length - 1;
        if (u.o != null) { on += u.o; return; }
        if (g === "t") on += lastOn && nu.charAt(0) === "i" ? "ch" : "t";
        else if (g === "d") on += lastOn && nu.charAt(0) === "i" ? "dy" : "d";
        else if (g === "s") on += prev && prev.v && next && next.v ? "z" : "s";
        else if (g === "r") on += ui === 0 || (prev && !prev.v && "nls".indexOf(prev.g) >= 0) ? "j" : "r";
        else if (g === "x") {
          if (ui === 0) on += "sh";
          else if (ui === 1 && prev && prev.v && prev.b === "e" && next && next.v) on += "z";
          else on += "sh";
        } else on += g;
      });
      var text = (on + nu + co).replace(/uu+/g, "u").replace(/ii+/g, "i");
      return si === stress && !mono ? text.toUpperCase() : text;
    });
    return out.join("-");
  }

  App.ptToPron = function (text) {
    return String(text == null ? "" : text).split(/\s+/).map(function (tok) {
      var m = /^[^0-9A-Za-zÀ-ÿ]*(.*?)([^0-9A-Za-zÀ-ÿ]*)$/.exec(tok);
      if (!m || !m[1]) return "";
      var tail = m[2].replace(/[^?!]/g, "");
      if (/^[0-9.,:]+$/.test(m[1])) return m[1] + tail;
      return m[1].split("-").filter(Boolean).map(word).join(" ") + tail;
    }).filter(Boolean).join(" ");
  };
})();
