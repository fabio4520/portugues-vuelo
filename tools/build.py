"""Compila el sitio: valida contenido, escribe docs/data, empaqueta audio en docs/packs,
genera docs/precache-manifest.json, sella la versión en sw.js y crea dist/portugues-offline.html.

Uso: .venv/Scripts/python tools/build.py [--no-single]
"""
import base64
import json
import re
import sys
from datetime import datetime

from common import AUDIO, DIST, DOCS, extras, load

DICT_POR_PACK = 400


def dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def audio_bytes(clave):
    p = AUDIO / f"{clave}.mp3"
    return p.read_bytes() if p.exists() and p.stat().st_size > 500 else None


def plan_packs(data):
    """Devuelve {nombre_pack: [claves]}."""
    packs = {}
    for ph in data["phrases"]:
        packs.setdefault(f"p-{ph['cat']}.bin", []).extend([ph["id"], ph["id"] + "_slow", ph["id"] + "_es"])
    for d in data["dialogs"]:
        packs.setdefault("dlg.bin", []).extend(f"{d['id']}-{n:02d}" for n in range(1, len(d["lineas"]) + 1))
    for i, entry in enumerate(data["dictionary"]):
        packs.setdefault(f"dict-{i // DICT_POR_PACK + 1}.bin", []).append(entry[0])
    for fa in data["traps"].get("falsos_amigos", []):
        packs.setdefault("fa.bin", []).append(fa["id"])
    for clave, _texto in extras(data):
        packs.setdefault("x.bin", []).append(clave)
    return packs


def main():
    data, problems = load()
    for p in problems:
        print("PROBLEMA:", p)
    version = datetime.now().strftime("%Y%m%d-%H%M%S")

    # 1. datos
    out = DOCS / "data"
    out.mkdir(parents=True, exist_ok=True)
    for name, obj in data.items():
        (out / f"{name}.json").write_text(dump(obj), encoding="utf-8")

    # 2. packs de audio
    pdir = DOCS / "packs"
    pdir.mkdir(exist_ok=True)
    for old in pdir.glob("*.bin"):
        old.unlink()
    items, sizes, faltan = {}, {}, []
    for name, claves in plan_packs(data).items():
        blob = bytearray()
        for clave in claves:
            b = audio_bytes(clave)
            if b is None:
                faltan.append(clave)
                continue
            items[clave] = [name, len(blob), len(b)]
            blob += b
        if blob:
            (pdir / name).write_bytes(blob)
            sizes[name] = len(blob)
    (pdir / "index.json").write_text(dump({"version": version, "packs": sizes, "items": items,
                                              "extra": [[t, k] for k, t in extras(data) if k in items]}), encoding="utf-8")

    # 3. versión en sw.js
    sw = DOCS / "sw.js"
    if sw.exists():
        txt = sw.read_text(encoding="utf-8")
        nuevo, n = re.subn(r'const VERSION = "[^"]*";', f'const VERSION = "{version}";', txt, count=1)
        if n != 1:
            print("PROBLEMA: sw.js no tiene la línea const VERSION = \"...\";")
        else:
            sw.write_text(nuevo, encoding="utf-8")

    # 4. manifiesto de precache
    excluir = {"precache-manifest.json", "sw.js"}
    files = []
    for p in sorted(DOCS.rglob("*")):
        rel = p.relative_to(DOCS).as_posix()
        if p.is_file() and rel not in excluir and not rel.startswith("descargas/"):
            files.append({"url": rel, "bytes": p.stat().st_size})
    (DOCS / "precache-manifest.json").write_text(dump({"version": version, "files": files}), encoding="utf-8")

    total = sum(f["bytes"] for f in files)
    print(f"versión {version}")
    print(f"frases {len(data['phrases'])} · diálogos {len(data['dialogs'])} · diccionario {len(data['dictionary'])} "
          f"· falsos amigos {len(data['traps'].get('falsos_amigos', []))} · bloques plan {len(data['plan'])}")
    print(f"audios empaquetados {len(items)} · faltan {len(faltan)} · sitio {total / 1e6:.1f} MB en {len(files)} archivos")
    if faltan:
        print("faltan (primeros 10):", faltan[:10])

    # 5. archivo único
    if "--no-single" not in sys.argv and (DOCS / "index.html").exists():
        single(data, items)
    return 1 if (problems or faltan) else 0


def single(data, items):
    """dist/portugues-offline.html: todo en línea; audio normal de frases + diálogos."""
    html = (DOCS / "index.html").read_text(encoding="utf-8")
    audio = {}
    for clave in items:
        if clave.endswith(("_slow", "_es")) or re.fullmatch(r"d\d{4}", clave):
            continue
        audio[clave] = base64.b64encode(audio_bytes(clave)).decode("ascii")
    embed = "<script>window.__EMBED__=" + dump({"data": data, "audio": audio, "extra": [[t, k] for k, t in extras(data) if k in audio]}).replace("</", "<\\/") + ";</script>"

    def css(m):
        p = DOCS / m.group(1)
        return f"<style>{p.read_text(encoding='utf-8')}</style>" if p.exists() else m.group(0)

    def js(m):
        p = DOCS / m.group(1)
        return ("<script>" + p.read_text(encoding="utf-8").replace("</script", "<\\/script") + "</script>") if p.exists() else m.group(0)

    html = re.sub(r'<link\s+rel="stylesheet"\s+href="([^"]+)"\s*/?>', css, html)
    primero = re.search(r'<script\s+src="[^"]+"[^>]*>\s*</script>', html)
    if primero:
        html = html[:primero.start()] + embed + "\n" + html[primero.start():]
    else:
        html = html.replace("</body>", embed + "</body>")
    html = re.sub(r'<script\s+src="([^":]+)"[^>]*>\s*</script>', js, html)
    csp = ("default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
           "img-src data:; media-src data: blob:; base-uri 'none'; form-action 'none'")
    html = re.sub(r'(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]*(")',
                  lambda m: m.group(1) + csp + m.group(2), html)
    html = re.sub(r'<link\s+rel="(manifest|icon|apple-touch-icon)"[^>]*>', "", html)
    DIST.mkdir(exist_ok=True)
    destino = DIST / "portugues-offline.html"
    destino.write_text(html, encoding="utf-8")
    print(f"archivo único: {destino} · {destino.stat().st_size / 1e6:.1f} MB · {len(audio)} audios")


if __name__ == "__main__":
    sys.exit(main())
