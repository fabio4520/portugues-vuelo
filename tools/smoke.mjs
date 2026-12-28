// Prueba de humo de la PWA: node tools/smoke.mjs [carpeta-capturas]
// Sirve docs/ en 127.0.0.1, recorre las pantallas en viewport móvil, reproduce audio de pack,
// espera la descarga offline al 100 % y repite con la red cortada y con el servidor apagado.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, "..", "docs");
const shots = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (shots) fs.mkdirSync(shots, { recursive: true });

const freePort = () => new Promise((res, rej) => {
  const s = createServer();
  s.once("error", rej);
  s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); });
});

const results = [];
let failed = 0;
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  if (!ok) failed++;
  console.log((ok ? "OK   " : "FALLO ") + name + (detail !== undefined ? "  -> " + detail : ""));
}

const port = await freePort();
const server = spawn("python", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", docs], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}/`;
let serverUp = true;
const stopServer = () => { if (serverUp) { serverUp = false; try { server.kill(); } catch { /* ya cerrado */ } } };

let browser;
try {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(base + "index.html"); if (r.ok) break; } catch { /* aún no */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: "es-PE"
  });
  const page = await context.newPage();
  const problems = [];
  let phase = "online";
  page.on("console", (m) => {
    /* con el servidor apagado, el intento de comprobar si hay versión nueva falla: es lo esperado */
    if (m.type() === "error" && phase === "sin-servidor" && /ERR_CONNECTION_REFUSED/.test(m.text())) return;
    if (m.type() === "error") problems.push(`[${phase}] console.error: ${m.text()}`);
    else if (/Content Security Policy/i.test(m.text())) problems.push(`[${phase}] CSP: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`[${phase}] pageerror: ${e.message}`));
  page.on("requestfailed", (r) => {
    if (phase === "online") problems.push(`[${phase}] requestfailed: ${r.url()} ${r.failure()?.errorText}`);
  });
  const external = [];
  page.on("request", (r) => { if (!r.url().startsWith(base) && !/^(blob|data):/.test(r.url())) external.push(r.url()); });

  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, name + ".png") }); };
  const go = async (hash) => {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForFunction((h) => location.hash === h && document.body.dataset.view, hash);
    await page.waitForTimeout(120);
  };
  const viewText = () => page.evaluate(() => document.getElementById("view").innerText.trim());

  async function tour(tag) {
    const firstCat = await page.evaluate(() => {
      const c = App.Data.categories.find((x) => (App.Data.byCat[x.key] || []).length);
      return c ? c.key : "";
    });
    const routes = [
      ["#/plan", "plan"], ["#/frases", "frases"], ["#/frases/" + firstCat, "frases-cat"], ["#/oido", "oido"],
      ["#/repaso", "repaso"], ["#/buscar", "buscar"], ["#/guia/falsos", "guia-falsos"], ["#/guia/errores", "guia-errores"],
      ["#/guia/pronunciacion", "guia-pron"], ["#/guia/gramatica", "guia-gram"], ["#/sos", "sos"],
      ["#/ajustes", "ajustes"], ["#/ayuda", "ayuda"]
    ];
    for (const [hash, name] of routes) {
      await go(hash);
      const text = await viewText();
      const bad = /Algo falló/.test(text) || text.length < 20;
      check(`${tag}: pantalla ${name}`, !bad, text.length + " caracteres");
      await shot(`${tag}-${name}`);
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${tag}: sin desborde horizontal`, overflow <= 0, overflow + " px");
  }

  /* ---------- 1. carga ---------- */
  await page.goto(base);
  await page.waitForSelector("body.ready", { timeout: 20000 });
  const counts = await page.evaluate(() => ({
    phrases: App.Data.phrases.length, dialogs: App.Data.dialogs.length, dict: App.Data.dictionary.length,
    fa: App.Data.traps.falsos_amigos.length, plan: App.Data.plan.length, audio: App.Audio.count()
  }));
  check("carga de datos", counts.phrases > 0, JSON.stringify(counts));

  /* ---------- 2. recorrido ---------- */
  await tour("online");

  /* ---------- 3. audio de pack con el botón de una tarjeta ---------- */
  await go("#/frases/" + await page.evaluate(() => App.Data.phrases[0].cat));
  await page.locator(".phrase .btn.au").first().click();
  await page.waitForFunction(() => App.Audio.el.currentTime > 0.2 || App.Audio.el.ended, null, { timeout: 10000 });
  const clip = await page.evaluate(() => ({ src: App.Audio.el.src.slice(0, 5), dur: App.Audio.el.duration, err: App.Audio.el.error && App.Audio.el.error.code }));
  check("audio de pack (botón Oír)", clip.src === "blob:" && clip.dur > 0.3 && !clip.err, JSON.stringify(clip));
  const slow = await page.evaluate(async () => {
    const id = App.Data.phrases[0].id;
    const t0 = performance.now();
    const ok = await App.Audio.playKey(id + "_slow", { text: "x" });
    return { ok, hasSlow: App.Audio.has(id + "_slow"), ms: Math.round(performance.now() - t0) };
  });
  check("audio lento hasta el final", slow.ok && slow.ms > 300, JSON.stringify(slow));

  /* ---------- 4. mostrar al brasileño ---------- */
  await page.locator(".phrase .btn[aria-label^='Mostrar']").first().click();
  await page.waitForSelector("#show:not([hidden])");
  const showInfo = await page.evaluate(() => {
    const t = document.querySelector(".show-pt"), b = document.querySelector(".show-box");
    return { font: parseFloat(getComputedStyle(t).fontSize), fits: t.scrollHeight <= b.clientHeight + 1 && t.scrollWidth <= b.clientWidth + 1 };
  });
  check("mostrar en grande", showInfo.font >= 24 && showInfo.fits, JSON.stringify(showInfo));
  await shot("online-mostrar");
  await page.locator(".show-close").click();
  await page.waitForSelector("#show", { state: "hidden" });

  /* ---------- 5. Oído: pista unida y reproducción continua ---------- */
  const stitched = await page.evaluate(async () => {
    App.Store.setSetting("mode", "escuchar"); App.Store.setSetting("pause", "1"); App.Store.setSetting("reps", 1);
    App.Player.load("cat:" + App.Data.phrases[0].cat, true);
    const out = {};
    for (const mode of ["escuchar", "recordar", "shadowing"]) {
      App.Store.setSetting("mode", mode);
      const tr = await App.Player._track(0);
      if (!tr || !tr.blob) { out[mode] = { stitched: false }; continue; }
      const ab = await tr.blob.arrayBuffer();
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const buf = await ctx.decodeAudioData(ab);
      await ctx.close();
      out[mode] = { stitched: true, expected: +tr.dur.toFixed(2), decoded: +buf.duration.toFixed(2), cues: tr.cues.map((c) => c.cue).join(",") };
    }
    App.Store.setSetting("mode", "escuchar");
    return out;
  });
  for (const mode of Object.keys(stitched)) {
    const s = stitched[mode];
    check(`pista unida (${mode})`, s.stitched && Math.abs(s.expected - s.decoded) < 0.25 && s.expected >= 5, JSON.stringify(s));
  }
  await go("#/oido");
  await page.locator(".play-big").click();
  await page.waitForFunction(() => App.Player.state.playing && App.Player.debug() && App.Audio.owner === "player" && App.Audio.el.currentTime > 0.3, null, { timeout: 10000 });
  const d1 = await page.evaluate(() => ({ dur: App.Audio.el.duration, dbg: App.Player.debug(), meta: navigator.mediaSession.metadata && navigator.mediaSession.metadata.title, ps: navigator.mediaSession.playbackState }));
  check("Oído suena con Media Session", d1.dur >= 5 && d1.dbg.stitched && !!d1.meta && d1.ps === "playing", JSON.stringify(d1));
  await shot("online-oido-sonando");
  await page.waitForFunction(() => App.Player.state.idx >= 1 && App.Audio.el.currentTime > 0.2, null, { timeout: 60000 });
  check("Oído avanza sola a la siguiente", true, "idx " + await page.evaluate(() => App.Player.state.idx));
  await page.locator(".play-big").click();
  const paused = await page.evaluate(() => ({ playing: App.Player.state.playing, paused: App.Audio.el.paused }));
  check("Oído pausa", !paused.playing && paused.paused, JSON.stringify(paused));

  /* diálogos: resaltado por línea */
  if (counts.dialogs) {
    await page.evaluate(() => { App.Store.setSetting("mode", "escuchar"); App.Player.load("dlgs", true); });
    await go("#/oido?src=dlgs");
    await page.locator(".play-big").click();
    await page.waitForFunction(() => App.Player.state.line >= 1 && document.querySelector(".line.on"), null, { timeout: 60000 });
    const dl = await page.evaluate(() => ({ line: App.Player.state.line, on: [...document.querySelectorAll(".line")].findIndex((l) => l.classList.contains("on")), dbg: App.Player.debug() }));
    check("diálogo resalta la línea que suena", dl.line === dl.on && dl.dbg.stitched, JSON.stringify(dl));
    await shot("online-dialogo");
    await page.evaluate(() => App.Player.pause());
  }

  /* ---------- 6. traductor ---------- */
  await go("#/buscar");
  for (const q of ["baño", "cuanto cuesta", "grasias", "cervesa"]) {
    await page.fill(".search-input", q);
    await page.waitForTimeout(200);
    const n = await page.locator(".result").count();
    const first = n ? await page.locator(".result .pt").first().innerText() : "";
    check(`buscar «${q}»`, n > 0, n + " resultados; primero: " + first);
  }
  await shot("online-buscar-resultados");
  await page.fill(".pron-card textarea", "Onde fica o banheiro?");
  const pron = await page.locator(".pron-out").innerText();
  check("¿Cómo se pronuncia?", pron === "ON-dyi FI-ka u ba-ÑEI-ru?", pron);

  /* ---------- 7. repaso ---------- */
  await page.evaluate(() => App.Store.setSetting("exercise", "recordar"));
  await go("#/repaso");
  await page.locator("button.big.primary").click();
  await page.waitForSelector(".ex");
  await page.locator("text=Mostrar respuesta").click();
  await shot("online-repaso-recordar");
  await page.locator(".grade.g2").click();
  await page.waitForSelector(".ex");
  const srs = await page.evaluate(() => Object.keys(App.Store.srs).length);
  check("repaso: calificar guarda la caja", srs === 1, srs + " tarjeta(s) en SRS");
  for (const ex of ["elegir", "dictado"]) {
    await go("#/repaso");
    await page.evaluate((e) => App.Store.setSetting("exercise", e), ex);
    await go("#/plan"); await go("#/repaso");
    await page.locator("button.big.primary").click();
    await page.waitForSelector(".ex-" + ex);
    if (ex === "elegir") {
      const n = await page.locator(".option").count();
      await page.locator(".option").first().click();
      await page.waitForSelector(".verdict");
      check("repaso: escuchar y elegir", n === 4, n + " opciones");
    } else {
      const pt = await page.evaluate(() => App.Data.phraseById[Object.keys(App.Data.phraseById)[0]] && document.querySelector(".ex") ? "" : "");
      await page.fill(".dict-input", "isto nao e a resposta");
      await page.locator("text=Comprobar").click();
      await page.waitForSelector(".verdict");
      const hasDiff = await page.locator(".diff").count();
      check("repaso: dictado muestra diferencias", hasDiff >= 1, hasDiff + " líneas de diferencias" + pt);
    }
    await shot("online-repaso-" + ex);
  }

  /* ---------- 8. descarga offline ---------- */
  await go("#/plan");
  await page.waitForFunction(() => App.Offline.state.status === "done" || App.Offline.state.status === "error", null, { timeout: 240000 });
  const off = await page.evaluate(async () => {
    const s = App.Offline.state, names = await caches.keys();
    const c = await caches.open("ptoff-all-" + s.version);
    return { status: s.status, pct: s.pct, files: s.files, cached: (await c.keys()).length, total: s.total, caches: names, saved: App.Store.get("offline", null), label: App.Offline.label(), persisted: navigator.storage.persisted ? await navigator.storage.persisted() : null };
  });
  check("descarga offline al 100 %", off.status === "done" && off.pct === 100 && off.cached >= off.files && off.saved && off.saved.done, JSON.stringify(off));
  await shot("online-plan-lista");
  const sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active); });
  check("service worker activo", sw);

  /* ---------- 9. sin red ---------- */
  phase = "offline";
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("body.ready", { timeout: 20000 });
  const offCounts = await page.evaluate(() => ({ phrases: App.Data.phrases.length, audio: App.Audio.count(), ctrl: !!navigator.serviceWorker.controller }));
  check("offline: recarga y datos", offCounts.phrases === counts.phrases && offCounts.audio === counts.audio && offCounts.ctrl, JSON.stringify(offCounts));
  await tour("offline");
  const offAudio = await page.evaluate(async () => {
    const ps = App.Data.phrases, out = [];
    for (const p of [ps[0], ps[Math.floor(ps.length / 2)], ps[ps.length - 1]]) out.push(await App.Audio.playKey(p.id, {}));
    const d = App.Data.dictionary[App.Data.dictionary.length - 1];
    if (d) out.push(await App.Audio.playKey(d[0], {}));
    return out;
  });
  check("offline: audio de varios packs", offAudio.every(Boolean), JSON.stringify(offAudio));
  await page.waitForTimeout(1500);
  const offState = await page.evaluate(() => ({ status: App.Offline.state.status, label: App.Offline.label() }));
  check("offline: estado «Lista para usar sin internet»", offState.status === "done", JSON.stringify(offState));

  /* ---------- 10. servidor apagado del todo ---------- */
  phase = "sin-servidor";
  await context.setOffline(false);
  stopServer();
  await new Promise((r) => setTimeout(r, 500));
  await page.goto(base + "#/frases");
  await page.reload();
  await page.waitForSelector("body.ready", { timeout: 20000 });
  const dead = await page.evaluate(async () => ({
    phrases: App.Data.phrases.length,
    audio: await App.Audio.playKey(App.Data.phrases[3 % App.Data.phrases.length].id, {}),
    css: getComputedStyle(document.getElementById("nav")).position
  }));
  check("servidor apagado: la app abre, con estilos y audio", dead.phrases === counts.phrases && dead.audio && dead.css === "fixed", JSON.stringify(dead));
  await page.waitForTimeout(1500);
  const deadState = await page.evaluate(() => App.Offline.state.status);
  check("servidor apagado: sigue marcada como lista", deadState === "done", deadState);

  check("sin peticiones a terceros", external.length === 0, external.slice(0, 5).join(" "));
  check("sin errores de consola ni CSP", problems.length === 0, problems.slice(0, 12).join("\n      "));
} catch (e) {
  failed++;
  console.log("FALLO excepción: " + (e && e.stack || e));
} finally {
  if (browser) await browser.close();
  stopServer();
}
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} comprobaciones correctas` + (failed ? `, ${failed} fallo(s)` : ""));
process.exit(failed ? 1 : 0);
