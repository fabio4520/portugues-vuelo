"""Genera audio/<clave>.mp3 con edge-tts para todo el contenido. Reanudable: solo rehace lo que cambió.

Uso: .venv/Scripts/python tools/gen_audio.py [--limit N]
Envía únicamente el texto de las frases al servicio de voz.
"""
import asyncio
import hashlib
import json
import re
import sys

import edge_tts

from common import AUDIO, extras, load

VOZ_F = "pt-BR-FranciscaNeural"
VOZ_M = "pt-BR-AntonioNeural"
VOZ_ES = "es-PE-CamilaNeural"
LENTO = "-30%"
CONCURRENCIA = 8
HASHES = AUDIO / "_hashes.json"


def jobs(data):
    """Lista de (clave, texto, voz, velocidad)."""
    out = []
    for i, ph in enumerate(data["phrases"]):
        voz = VOZ_F if i % 2 == 0 else VOZ_M
        out.append((ph["id"], ph["pt"], voz, "+0%"))
        out.append((ph["id"] + "_slow", ph["pt"], voz, LENTO))
        out.append((ph["id"] + "_es", ph["es"], VOZ_ES, "+0%"))
    for d in data["dialogs"]:
        for n, ln in enumerate(d["lineas"], 1):
            voz = VOZ_F if ln.get("quien", "A") == "A" else VOZ_M
            out.append((f"{d['id']}-{n:02d}", ln["pt"], voz, "+0%"))
    for did, _es, pt, _pron in data["dictionary"]:
        out.append((did, pt, VOZ_F, "-10%"))
    for fa in data["traps"].get("falsos_amigos", []):
        out.append((fa["id"], fa["ejemplo_pt"], VOZ_M, "+0%"))
    for clave, texto in extras(data):
        out.append((clave, re.sub(r"\s*\([^)]*\)", "", texto).replace("/", ", "), VOZ_F, "-10%"))
    return out


def firma(texto, voz, vel):
    return hashlib.sha1(f"{texto}|{voz}|{vel}".encode("utf-8")).hexdigest()[:16]


async def uno(sem, clave, texto, voz, vel, hashes, fallos):
    destino = AUDIO / f"{clave}.mp3"
    async with sem:
        for intento in range(5):
            try:
                await edge_tts.Communicate(texto, voz, rate=vel).save(str(destino))
                if destino.stat().st_size > 500:
                    hashes[clave] = firma(texto, voz, vel)
                    return
            except Exception as e:  # red inestable: reintenta
                err = e
            await asyncio.sleep(1.5 * (intento + 1))
        fallos.append((clave, texto, str(locals().get("err", "archivo vacío"))))


async def main():
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    data, _ = load()
    AUDIO.mkdir(exist_ok=True)
    hashes = json.loads(HASHES.read_text(encoding="utf-8")) if HASHES.exists() else {}
    todos = jobs(data)
    pendientes = [j for j in todos
                  if hashes.get(j[0]) != firma(j[1], j[2], j[3]) or not (AUDIO / f"{j[0]}.mp3").exists()]
    if limit:
        pendientes = pendientes[:limit]
    print(f"audios totales: {len(todos)} · por generar: {len(pendientes)}", flush=True)
    sem, fallos = asyncio.Semaphore(CONCURRENCIA), []
    lote = 200
    for i in range(0, len(pendientes), lote):
        await asyncio.gather(*(uno(sem, *j, hashes, fallos) for j in pendientes[i:i + lote]))
        HASHES.write_text(json.dumps(hashes), encoding="utf-8")
        print(f"  {min(i + lote, len(pendientes))}/{len(pendientes)}", flush=True)
    # borra audios huérfanos (claves que ya no existen)
    vigentes = {j[0] for j in todos}
    huerfanos = [p for p in AUDIO.glob("*.mp3") if p.stem not in vigentes]
    for p in huerfanos:
        p.unlink()
        hashes.pop(p.stem, None)
    HASHES.write_text(json.dumps(hashes), encoding="utf-8")
    print(f"listo · fallos: {len(fallos)} · huérfanos borrados: {len(huerfanos)}")
    for f in fallos[:20]:
        print("FALLO:", f)
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    asyncio.run(main())
