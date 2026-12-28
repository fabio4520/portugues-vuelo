// Prueba del modo archivo único (window.__EMBED__) abierto como file://
// node tools/smoke-single.mjs ruta/al/archivo.html
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import path from "node:path";
const file = path.resolve(process.argv[2] || "dist/portugues-offline.html");
const shot = process.argv[3];
let failed = 0;
const check = (n, ok, d) => { if (!ok) failed++; console.log((ok ? "OK   " : "FALLO ") + n + (d !== undefined ? "  -> " + d : "")); };
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const problems = [], reqs = [];
  page.on("console", (m) => { if (m.type() === "error" || /Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("request", (r) => { if (!/^(blob|data):/.test(r.url()) && r.url() !== pathToFileURL(file).href) reqs.push(r.url()); });
  await page.goto(pathToFileURL(file).href);
  await page.waitForSelector("body.ready", { timeout: 30000 });
  const info = await page.evaluate(async () => ({
    phrases: App.Data.phrases.length, audio: App.Audio.count(), embed: App.Data.embed, off: App.Offline.state.status,
    sw: "serviceWorker" in navigator ? (await navigator.serviceWorker.getRegistrations().catch(() => [])).length : 0,
    persistent: App.Store.persistent
  }));
  check("arranca con datos embebidos", info.phrases > 0 && info.embed && info.off === "embed" && info.sw === 0, JSON.stringify(info));
  for (const h of ["#/frases", "#/oido", "#/repaso", "#/buscar", "#/guia/falsos", "#/guia/gramatica", "#/sos", "#/ajustes"]) {
    await page.evaluate((x) => { location.hash = x; }, h);
    await page.waitForTimeout(150);
    const t = await page.evaluate(() => document.getElementById("view").innerText);
    check("pantalla " + h, t.length > 20 && !/Algo falló/.test(t));
  }
  const a = await page.evaluate(async () => {
    const id = App.Data.phrases[0].id;
    const normal = await App.Audio.playKey(id, {});
    const t0 = performance.now();
    const slow = await App.Audio.playKey(id + "_slow", {});
    return { normal, slow, hasSlow: App.Audio.has(id + "_slow"), rate: App.Audio.el.playbackRate, ms: Math.round(performance.now() - t0) };
  });
  check("audio embebido y lento por velocidad 0,72", a.normal && a.slow && !a.hasSlow && Math.abs(a.rate - 0.72) < 0.01, JSON.stringify(a));
  await page.evaluate(() => { App.Store.setSetting("mode", "shadowing"); App.Store.setSetting("pause", "1"); App.Player.load("cat:" + App.Data.phrases[0].cat, true); location.hash = "#/oido"; });
  await page.waitForTimeout(200);
  await page.locator(".play-big").click();
  await page.waitForFunction(() => App.Player.state.idx >= 1, null, { timeout: 60000 });
  const d = await page.evaluate(() => ({ idx: App.Player.state.idx, dbg: App.Player.debug(), playing: App.Player.state.playing }));
  check("Oído por partes (sin pista unida) avanza sola", d.playing && d.dbg && d.dbg.stitched === false, JSON.stringify(d));
  await page.evaluate(() => App.Player.pause());
  if (shot) await page.screenshot({ path: shot });
  check("sin peticiones de red", reqs.length === 0, reqs.slice(0, 5).join(" "));
  check("sin errores de consola ni CSP", problems.length === 0, problems.slice(0, 8).join("\n      "));
} catch (e) { failed++; console.log("FALLO excepción: " + (e && e.stack || e)); }
finally { await browser.close(); }
process.exit(failed ? 1 : 0);
