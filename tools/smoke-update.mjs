import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const site = path.resolve(process.argv[2]);
const port = 8700 + Math.floor(Math.random() * 200);
const server = spawn("python", ["-m", "http.server", String(port), "--bind", "127.0.0.1", "--directory", site], { stdio: "ignore" });
const base = `http://127.0.0.1:${port}/`;
let failed = 0;
const check = (n, ok, d) => { if (!ok) failed++; console.log((ok ? "OK   " : "FALLO ") + n + (d !== undefined ? "  -> " + d : "")); };
let browser;
try {
  for (let i = 0; i < 40; i++) { try { if ((await fetch(base + "index.html")).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));

  /* (a) descarga interrumpida: los packs p-* fallan; luego se reintenta y solo baja lo que falta */
  let blocked = 0, packReqs = [];
  await ctx.route(/\/packs\/p-.*\.bin/, (route) => { blocked++; route.abort("connectionreset"); });
  page.on("request", (r) => { if (/\/packs\/.*\.bin/.test(r.url())) packReqs.push(r.url().replace(base, "").replace(/\?.*/, "")); });
  await page.goto(base);
  await page.waitForSelector("body.ready");
  await page.waitForFunction(() => App.Offline.state.status === "error", null, { timeout: 120000 });
  const st1 = await page.evaluate(() => ({ ...App.Offline.state, saved: App.Store.get("offline", null), txt: document.querySelector(".off").innerText }));
  check("descarga interrumpida queda en error con % parcial", st1.failed > 0 && st1.pct > 0 && st1.pct < 100 && !st1.saved, JSON.stringify({ failed: st1.failed, pct: st1.pct, blocked, txt: st1.txt.replace(/\n/g, " | ") }));
  const retryVisible = await page.locator(".off button:has-text('Reintentar')").isVisible();
  check("botón Reintentar visible", retryVisible);
  /* sin red y a medias: la app debe abrir igual (núcleo) y avisar */
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector("body.ready");
  await page.waitForFunction(() => ["error", "nomanifest"].includes(App.Offline.state.status), null, { timeout: 20000 });
  const half = await page.evaluate(async () => ({ phrases: App.Data.phrases.length, status: App.Offline.state.status, msg: App.Offline.state.msg, pct: App.Offline.state.pct,
    dictAudio: await App.Audio.playKey(App.Data.dictionary[0][0], {}) }));
  check("a medias y sin red: abre, avisa y suena lo ya bajado", half.phrases > 0 && half.status === "error" && half.dictAudio, JSON.stringify(half));
  await ctx.setOffline(false);
  await ctx.unroute(/\/packs\/p-.*\.bin/);
  await page.reload();
  await page.waitForSelector("body.ready");
  packReqs = [];
  await page.waitForFunction(() => App.Offline.state.status === "done", null, { timeout: 240000 });
  const again = packReqs.filter((u) => !/packs\/p-/.test(u));
  check("reanuda: no vuelve a bajar lo ya guardado", again.length === 0 && packReqs.length > 0, `bajó ${packReqs.length} packs; repetidos: ${again.length}`);

  /* (b) versión nueva publicada */
  const v1 = await page.evaluate(() => App.Offline.state.version);
  const man = JSON.parse(fs.readFileSync(path.join(site, "precache-manifest.json"), "utf8"));
  const v2 = v1 + "-b";
  man.version = v2;
  const cats = JSON.parse(fs.readFileSync(path.join(site, "data/categories.json"), "utf8"));
  cats[0].titulo = "CATEGORIA NUEVA";
  fs.writeFileSync(path.join(site, "data/categories.json"), JSON.stringify(cats));
  fs.writeFileSync(path.join(site, "precache-manifest.json"), JSON.stringify(man));
  const sw = fs.readFileSync(path.join(site, "sw.js"), "utf8").replace(/const VERSION = "[^"]*";/, `const VERSION = "${v2}";`);
  fs.writeFileSync(path.join(site, "sw.js"), sw);
  await page.reload();
  await page.waitForSelector("body.ready");
  const before = await page.evaluate(() => App.Data.categories[0].titulo);
  await page.waitForFunction((v) => App.Offline.state.status === "done" && App.Offline.state.version === v, v2, { timeout: 240000 });
  const upd = await page.evaluate(async () => ({ updated: App.Offline.state.updated, caches: await caches.keys(), txt: document.querySelector(".off").innerText.replace(/\n/g, " | ") }));
  check("versión nueva: se descarga y avisa", upd.updated && upd.caches.every((n) => n.endsWith("-b")), JSON.stringify({ before, ...upd }));
  await page.locator(".off button:has-text('Recargar')").click();
  await page.waitForSelector("body.ready");
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => App.Data.categories[0].titulo);
  check("tras recargar se ve el contenido nuevo", after === "CATEGORIA NUEVA", after);
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForSelector("body.ready");
  const offl = await page.evaluate(async () => ({ t: App.Data.categories[0].titulo, a: await App.Audio.playKey(App.Data.phrases[5].id, {}), css: getComputedStyle(document.getElementById("nav")).position }));
  check("versión nueva funciona sin red", offl.t === "CATEGORIA NUEVA" && offl.a && offl.css === "fixed", JSON.stringify(offl));
  check("sin errores de página", errs.length === 0, errs.join(" | "));
} catch (e) { failed++; console.log("FALLO excepción: " + (e && e.stack || e)); }
finally { if (browser) await browser.close(); server.kill(); }
process.exit(failed ? 1 : 0);
