// Prueba la URL publicada: descarga offline completa, corte de red, recarga y audio de todos los packs.
// Uso: node tools/test_live.mjs https://usuario.github.io/repo/
import { chromium } from "playwright";
const base = process.argv[2];
if (!base) { console.error("falta la URL"); process.exit(2); }
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const page = await context.newPage();
const errors = [], terceros = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
page.on("request", (r) => { const u = r.url(); if (/^https?:/.test(u) && !u.startsWith(base)) terceros.push(u); });
let ok = true;
const check = (name, cond, info) => { if (!cond) ok = false; console.log((cond ? "OK   " : "FALLA") + " " + name + "  -> " + (info ?? "")); };

await page.goto(base);
await page.waitForSelector("body.ready", { timeout: 30000 });
const t0 = Date.now();
await page.waitForFunction(() => ["done", "error"].includes(App.Offline.state.status), null, { timeout: 600000 });
const off = await page.evaluate(() => ({ status: App.Offline.state.status, pct: App.Offline.state.pct, files: App.Offline.state.files, label: App.Offline.label() }));
check("descarga offline al 100 % en vivo", off.status === "done" && off.pct === 100, JSON.stringify(off) + " en " + Math.round((Date.now() - t0) / 1000) + " s");

await context.setOffline(true);
await page.reload();
await page.waitForSelector("body.ready", { timeout: 30000 });
const counts = await page.evaluate(() => ({ phrases: App.Data.phrases.length, dict: App.Data.dictionary.length, dialogs: App.Data.dialogs.length, audio: App.Audio.count(), sw: !!navigator.serviceWorker.controller }));
check("sin red: datos cargados", counts.phrases > 600 && counts.dict > 1500 && counts.dialogs === 20 && counts.audio > 3700 && counts.sw, JSON.stringify(counts));

// un audio de cada pack, decodificado de verdad
const packs = await page.evaluate(async () => {
  const idx = await (await fetch("packs/index.json")).json();
  const first = {};
  for (const [k, v] of Object.entries(idx.items)) if (!(v[0] in first)) first[v[0]] = k;
  const ctx = new AudioContext(), out = {};
  for (const [pack, key] of Object.entries(first)) {
    try {
      const [name, o, l] = idx.items[key];
      const buf = await (await fetch("packs/" + name)).arrayBuffer();
      const a = await ctx.decodeAudioData(buf.slice(o, o + l));
      out[pack] = a.duration > 0.3;
    } catch (e) { out[pack] = "ERR " + e.message; }
  }
  return out;
});
const malos = Object.entries(packs).filter(([, v]) => v !== true);
check("sin red: un audio de cada pack se decodifica", malos.length === 0, Object.keys(packs).length + " packs" + (malos.length ? " · fallan " + JSON.stringify(malos) : ""));

const guia = await page.evaluate(() => {
  const g = App.Data.guide, t = App.Data.traps, textos = [];
  g.pronunciacion.forEach((r) => r.ejemplos.forEach((e) => textos.push(e.pt)));
  g.gramatica.forEach((r) => (r.ejemplos || []).forEach((e) => textos.push(e.pt)));
  t.errores.forEach((e) => textos.push(e.bien));
  const sin = textos.filter((x) => x && !App.Audio.has(App.Audio.keyForText(x)));
  return { total: textos.length, sin: sin.length, ej: sin.slice(0, 5) };
});
check("sin red: todos los ejemplos de la guía tienen audio grabado", guia.total > 150 && guia.sin === 0, JSON.stringify(guia));
for (const h of ["#/frases", "#/oido", "#/repaso", "#/buscar", "#/guia", "#/sos"]) {
  await page.evaluate((x) => { location.hash = x; }, h);
  await page.waitForTimeout(300);
  const n = await page.evaluate(() => document.getElementById("view").innerText.trim().length);
  check("sin red: pantalla " + h, n > 50, n + " caracteres");
}
check("sin peticiones a terceros", terceros.length === 0, terceros.slice(0, 3).join(" "));
check("sin errores de consola", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(ok ? "TODO OK" : "HAY FALLAS");
process.exit(ok ? 0 : 1);
