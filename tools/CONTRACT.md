# Contrato de datos y arquitectura

App offline (PWA) para que un hispanohablante aprenda portugués de Brasil en un vuelo y lo use en el viaje (turismo + amigos, familia o pareja). Todos los agentes trabajan contra este contrato. No lo modifiques; si algo no encaja, repórtalo en tu respuesta final.

## Carpetas

```
docs/        Sitio publicado (GitHub Pages sirve esta carpeta). Rutas siempre relativas.
  index.html, *.css, *.js, sw.js, manifest.webmanifest, icons/   ← agente de desarrollo
  data/*.json              ← GENERADO por tools/build.py. No editar a mano.
  packs/index.json, *.bin  ← GENERADO (audio empaquetado)
  precache-manifest.json   ← GENERADO
content/     JSON fuente escritos por los agentes de contenido (y categories.json, plan.json del orquestador)
audio/       MP3 sueltos generados (no se publican)
tools/       gen_audio.py y build.py (del orquestador), pruebas
dist/        portugues-offline.html (archivo único) y ZIP de MP3
```

## Categorías de frases (clave → título)

basico Básicos de supervivencia · aeropuerto Aeropuerto y migración · transporte Transporte · hotel Hotel y Airbnb · direcciones Direcciones y ubicación · restaurante Restaurante, bar y lanchonete · compras Compras y dinero · playa Playa y paseos · salud Farmacia, salud y emergencias · problemas Problemas e imprevistos · numeros Números, horas y fechas · conocer Conocer gente · amigos Amigos y familia · pareja Pareja y coqueteo · noche Salir de noche · jerga Jerga y WhatsApp · opiniones Opiniones y sentimientos · oir Lo que te van a decir

## Esquemas en `docs/data/` (lo que consume la app)

`categories.json`
```json
[{"key":"basico","titulo":"Básicos de supervivencia","desc":"Lo mínimo para no quedarte callado"}]
```

`phrases.json`
```json
[{"id":"basico-001","cat":"basico","pt":"Você pode me ajudar?","es":"¿Me puedes ayudar?",
  "pron":"vo-SE PO-dyi mi a-zhu-DAR?","nota":"","tags":["decir"],"pri":1}]
```
- `id`: `<cat>-NNN`, tres dígitos desde 001, único.
- `tags`: subconjunto de `decir` (la dices tú), `oir` (te la dicen a ti), `formal`, `informal`, `jerga`.
- `pri`: 1 imprescindible, 2 útil, 3 extra.
- `nota`: aclaración breve en español; `""` si no hace falta.

`dialogs.json`
```json
[{"id":"dlg-01","titulo":"Pidiendo en un restaurante","contexto":"Llegas a un restaurante por kilo en São Paulo.",
  "lineas":[{"quien":"A","pt":"Boa noite! Mesa para quantos?","es":"¡Buenas noches! ¿Mesa para cuántos?","pron":"bo-a NOI-chi! ME-za PA-ra KUAN-tus?"}]}]
```
- `quien`: `"A"` o `"B"` (dos voces distintas en el audio).

`dictionary.json`: lista de `[id, es, pt, pron]`, por ejemplo `["d0001","hablar","falar","fa-LAR"]`.

`traps.json`
```json
{"falsos_amigos":[{"id":"fa-001","pt":"esquisito","significa":"raro, extraño","no_es":"exquisito (eso es «delicioso»)",
   "ejemplo_pt":"Que cheiro esquisito!","ejemplo_es":"¡Qué olor tan raro!","pron":"es-ki-ZI-tu"}],
 "errores":[{"mal":"Eu gosto café","bien":"Eu gosto de café","explicacion":"«gostar» siempre lleva «de»."}]}
```

`guide.json`
```json
{"pronunciacion":[{"titulo":"La o final suena u","regla":"...","ejemplos":[{"pt":"obrigado","pron":"o-bri-GA-du","es":"gracias"}]}],
 "gramatica":[{"titulo":"Ser y estar","explicacion":"...","ejemplos":[{"pt":"Eu sou peruano","es":"Soy peruano"}],
   "tabla":{"cabecera":["","ser","estar"],"filas":[["eu","sou","estou"]]}}]}
```
`tabla` es opcional.

`plan.json` (plan de estudio del vuelo)
```json
[{"id":"b01","titulo":"Despegue: sonidos","minutos":25,"descripcion":"...",
  "pasos":[{"tipo":"guia","texto":"Lee las reglas de pronunciación"},
           {"tipo":"frases","cat":"basico","texto":"Escucha y repite"},
           {"tipo":"oido","cat":"basico","texto":"..."},{"tipo":"repaso","cat":"basico","texto":"..."},
           {"tipo":"dialogos","texto":"..."},{"tipo":"trampas","texto":"..."}]}]
```
`tipo` ∈ `guia | frases | oido | repaso | dialogos | trampas`; `cat` es opcional.

## Audio

Clave de audio → contenido:

| Clave | Qué es |
|---|---|
| `<fraseId>` | frase en portugués, velocidad normal |
| `<fraseId>_slow` | frase en portugués, lenta |
| `<fraseId>_es` | traducción en español |
| `<dialogId>-<nn>` | línea `nn` (01, 02…) del diálogo, portugués |
| `<dictId>` | palabra del diccionario, portugués |
| `<falsoAmigoId>` | `ejemplo_pt` del falso amigo |

Lo que no tiene clave (ejemplos de la guía, texto libre) se lee con `speechSynthesis` y voz `pt-BR` si el teléfono la tiene.

`docs/packs/index.json`
```json
{"version":"20261228-1","packs":{"p-basico.bin":2345678},"items":{"basico-001":["p-basico.bin",0,14321]}}
```
Cada `.bin` es la concatenación de MP3. `items[clave] = [pack, offset, longitud]`. La app descarga el pack (ArrayBuffer), corta `slice(offset, offset+longitud)`, crea `Blob({type:"audio/mpeg"})` y lo reproduce con `URL.createObjectURL`.

`docs/precache-manifest.json`
```json
{"version":"20261228-1","files":[{"url":"index.html","bytes":1234},{"url":"packs/p-basico.bin","bytes":2345678}]}
```
Lista todo lo que debe quedar en caché para funcionar offline.

`sw.js` debe contener exactamente una línea `const VERSION = "dev";` que `build.py` reescribe en cada compilación.

## Modo archivo único (`dist/portugues-offline.html`)

`build.py` toma `docs/index.html` y sustituye cada `<link rel="stylesheet" href="X">` y cada `<script src="X"></script>` local por su contenido en línea, y antes inserta:
```html
<script>window.__EMBED__ = {data:{"phrases":[...],"categories":[...], ...}, audio:{"basico-001":"<base64 mp3>"}};</script>
```
Por eso: scripts clásicos (sin módulos ES, sin `import`), y la app debe:
- leer datos de `window.__EMBED__.data[nombre]` si existe, en vez de `fetch("data/nombre.json")`;
- leer audio de `window.__EMBED__.audio[clave]` (base64) si existe, en vez de los packs;
- si falta `<id>_slow`, usar `<id>` con `playbackRate` 0.72; si falta cualquier otra clave, usar `speechSynthesis` o deshabilitar el botón;
- no registrar el service worker si existe `window.__EMBED__` o si el protocolo no es `http(s)`;
- envolver `localStorage` en `try/catch` con respaldo en memoria (en `content://` puede fallar).

## Convención de pronunciación figurada (`pron`)

Pensada para que un hispanohablante la lea en voz alta tal cual.

- Minúsculas; sílabas separadas por guion; palabras por espacio; **sílaba tónica en MAYÚSCULAS**. Monosílabos átonos (de, me, o, a, que) en minúscula. Sin tildes. Conserva `?` y `!` finales.
- Vocales finales átonas: `o` → `u`, `e` → `i` (obrigado → `o-bri-GA-du`; nome → `NO-mi`).
- `te/ti` → `chi`; `de/di` → `dyi` (noite → `NOI-chi`; dia → `DYI-a`; cidade → `si-DA-dyi`).
- `nh` → `ñ`; `lh` → `ly` (amanhã → `a-ma-ÑAN`; trabalho → `tra-BA-lyu`).
- `ch` y `x` cuando suena igual → `sh` (chave → `SHA-vi`; peixe → `PEI-shi`).
- `j`, `ge`, `gi` → `zh` (hoje → `O-zhi`; gente → `ZHEN-chi`).
- `r` inicial y `rr` → `j` (Rio → `JI-u`; carro → `KA-ju`). `r` en otra posición → `r` (porta → `POR-ta`; falar → `fa-LAR`).
- `s` entre vocales y `z` → `z` (casa → `KA-za`). `ç`, `ss`, `ce`, `ci` → `s`.
- `v` → `v`. `qu`/`c` dura → `k` (quero → `KE-ru`). `h` muda.
- `l` al final de sílaba → `u` (Brasil → `bra-ZIU`; legal → `le-GAU`).
- Nasales: `ão` → `aun` (não → `naun`; avião → `a-vi-AUN`); `ã/an` → `an`; `-em/-ém` → `ein` (tem → `tein`; também → `tan-BEIN`); `-im` → `in` (sim → `sin`); `-om` → `on` (bom → `bon`); `õe` → `oin` (limões → `li-MOINS`); `ãe` → `ain` (mãe → `main`); `um` → `un`.
- Ejemplos: «Quanto custa?» → `KUAN-tu KUS-ta?` · «Eu gostaria de um café» → `eu gos-ta-RI-a dyi un ka-FE` · «A gente se fala amanhã» → `a ZHEN-chi si FA-la a-ma-ÑAN`.

## Reglas de contenido

- Portugués **de Brasil**, natural y hablado (você, a gente, tá, pra, né), no europeo. Lo que un brasileño dice de verdad, no traducción literal del español.
- Español neutro latinoamericano (tuteo).
- El campo `pt` se convierte en audio con una voz sintética: nada de barras, paréntesis, corchetes ni marcadores tipo `[nome]`. Usa un ejemplo concreto o termina en `...`. Una sola forma por entrada.
- Género: si la frase cambia según quién habla, escribe en `pt` la forma masculina y pon la femenina en `nota` («Si habla una mujer: obrigada»). Si cambia según a quién se le habla, no asumas el género de la otra persona: prefiere formas neutras o da la otra forma en `nota`.
- No incluyas nombres de personas reales ni datos personales. Nombres de ejemplo genéricos (Ana, Lucas, João).
- JSON válido, UTF-8, con todas las tildes y diacríticos correctos en español y portugués.
