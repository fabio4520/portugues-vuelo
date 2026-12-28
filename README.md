# Portugués de Brasil para el viaje

PWA para que hispanohablantes estudien durante el vuelo y consulten frases y audios en Brasil sin conexión. Pensada para Chrome en Android. Consulta la [guía del viajero](GUIA.md) para instalarla.

## Estructura

- `content/` contiene los JSON fuente de categorías, frases, diálogos, diccionario, plan, guía y trampas.
- `tools/` contiene el [contrato de datos](tools/CONTRACT.md), la carga y validación del contenido y los scripts de generación.
- `audio/` guarda los MP3 individuales y sus firmas para reanudar la generación. No se publica.
- `docs/` contiene la PWA. La compilación genera `data/`, `packs/` y `precache-manifest.json`, y actualiza la versión en `sw.js`.
- `dist/` recibe `portugues-offline.html`, las pistas en `mp3/` y `audios-mp3.zip`.

## Regenerar

Desde la raíz del proyecto, en PowerShell, crea y activa un entorno virtual e instala la dependencia de voz. Necesitas internet para generar los audios y `ffmpeg` en el `PATH` para crear el ZIP.

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install edge-tts
python tools/gen_audio.py
python tools/build.py
python tools/build_zip.py
```

Si falla la generación de voz, vuelve a ejecutar `python tools/gen_audio.py`. Reutiliza los audios que siguen vigentes. Antes de crear el ZIP, comprueba que la compilación indique `faltan 0`. El script del ZIP omite las frases con audios incompletos.

## Probar y publicar

Dentro de `docs/`, ejecuta `python -m http.server` y abre `http://localhost:8000/`. Espera a que termine la descarga, desconecta la red, vuelve a abrir la app y reproduce una frase.

En GitHub Pages, selecciona la publicación desde una rama, elige la rama que contiene el sitio compilado y selecciona la carpeta `/docs`. Guarda los cambios. Los respaldos de `dist/` quedan fuera del sitio.

## Privacidad y contenido

La app no usa analítica ni hace peticiones a terceros durante su ejecución. El progreso se guarda solo en el teléfono. Al generar el audio, `gen_audio.py` envía a Microsoft Edge TTS únicamente el texto que se va a leer (frases y traducciones, líneas de diálogo, palabras del diccionario y ejemplos de falsos amigos).

El contenido lingüístico se generó y revisó con IA. Puede contener errores.
