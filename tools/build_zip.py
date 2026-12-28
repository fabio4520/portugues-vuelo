"""Crea dist/audios-mp3.zip: una lección MP3 por categoría (español → pausa → portugués lento → portugués normal)
y un MP3 por diálogo, para oír con la pantalla apagada en cualquier reproductor.

Uso: .venv/Scripts/python tools/build_zip.py
"""
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

from common import AUDIO, DIST, load

FF = ["ffmpeg", "-v", "error", "-y"]
FMT = ["-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k"]


def silencio(tmp, seg):
    p = tmp / f"sil_{int(seg * 1000)}.mp3"
    if not p.exists():
        subprocess.run([*FF, "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", str(seg), *FMT, str(p)], check=True)
    return p


def unir(tmp, partes, destino, titulo, pista):
    lista = tmp / "lista.txt"
    lista.write_text("".join(f"file '{p.as_posix()}'\n" for p in partes), encoding="utf-8")
    subprocess.run([*FF, "-f", "concat", "-safe", "0", "-i", str(lista), *FMT,
                    "-metadata", f"title={titulo}", "-metadata", "album=Portugués para el viaje",
                    "-metadata", f"track={pista}", str(destino)], check=True)


def main():
    data, _ = load()
    DIST.mkdir(exist_ok=True)
    salida = DIST / "mp3"
    salida.mkdir(exist_ok=True)
    for old in salida.glob("*.mp3"):
        old.unlink()
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        s_corto, s_medio, s_largo = silencio(tmp, 0.4), silencio(tmp, 1.6), silencio(tmp, 2.2)
        pista = 0
        for cat in data["categories"]:
            frases = [p for p in data["phrases"] if p["cat"] == cat["key"]]
            partes = []
            for ph in frases:
                es, lento, normal = (AUDIO / f"{ph['id']}{s}.mp3" for s in ("_es", "_slow", ""))
                if not (es.exists() and lento.exists() and normal.exists()):
                    continue
                partes += [es, s_medio, lento, s_medio, normal, s_largo]
            if not partes:
                continue
            pista += 1
            nombre = f"{pista:02d} {cat['titulo']}.mp3".replace(",", "")
            unir(tmp, partes, salida / nombre, cat["titulo"], pista)
            print(nombre, flush=True)
        for d in data["dialogs"]:
            partes = []
            for n in range(1, len(d["lineas"]) + 1):
                p = AUDIO / f"{d['id']}-{n:02d}.mp3"
                if p.exists():
                    partes += [p, s_corto]
            if not partes:
                continue
            pista += 1
            titulo = f"Diálogo: {d['titulo']}"
            nombre = f"{pista:02d} Diálogo - {d['titulo']}.mp3".replace(",", "").replace("?", "").replace(":", "")
            unir(tmp, partes, salida / nombre, titulo, pista)
            print(nombre, flush=True)
    destino = DIST / "audios-mp3.zip"
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_STORED) as z:
        for p in sorted(salida.glob("*.mp3")):
            z.write(p, p.name)
    print(f"{destino} · {destino.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    sys.exit(main())
