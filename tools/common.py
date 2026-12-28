"""Carga y validación del contenido fuente (content/*.json). Usado por gen_audio.py y build.py."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
AUDIO = ROOT / "audio"
DOCS = ROOT / "docs"
DIST = ROOT / "dist"

FORBIDDEN = re.compile(r"[/()\[\]]")
PHRASE_KEYS = {"id", "cat", "pt", "es", "pron", "nota", "tags", "pri"}
TAGS = {"decir", "oir", "formal", "informal", "jerga"}


def norm_pron(pron):
    """Unifica la convención: los monosílabos (palabras sin guion) van siempre en minúscula."""
    return re.sub(r"(?<![\w-])[A-ZÑ]+(?![\w-])", lambda m: m.group(0).lower(), pron)


def _read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _one(name):
    """Lee content/<name>.json; si no existe, usa content/_sample_<name>.json; si tampoco, None."""
    for p in (CONTENT / f"{name}.json", CONTENT / f"_sample_{name}.json"):
        if p.exists():
            return _read(p)
    return None


def load():
    """Devuelve (data, problemas). data tiene las claves de docs/data/."""
    problems = []
    cats = _read(CONTENT / "categories.json")
    cat_keys = {c["key"] for c in cats}

    phrase_files = sorted(p for p in CONTENT.glob("phrases_*.json"))
    real = [p for p in phrase_files if "_sample" not in p.name]
    phrases, seen, seen_pt = [], set(), set()
    for path in (real or phrase_files):
        for ph in _read(path):
            missing = PHRASE_KEYS - set(ph)
            if missing:
                problems.append(f"{path.name}: {ph.get('id')} sin claves {sorted(missing)}")
                continue
            if ph["id"] in seen:
                problems.append(f"{path.name}: id duplicado {ph['id']}")
                continue
            if ph["cat"] not in cat_keys:
                problems.append(f"{path.name}: {ph['id']} categoría desconocida {ph['cat']}")
                continue
            if FORBIDDEN.search(ph["pt"]):
                problems.append(f"{path.name}: {ph['id']} pt con caracteres prohibidos: {ph['pt']}")
            bad = set(ph["tags"]) - TAGS
            if bad:
                ph["tags"] = [t for t in ph["tags"] if t in TAGS]
            if ph["pri"] not in (1, 2, 3):
                ph["pri"] = 2
            clave_pt = ph["pt"].strip().lower()
            if clave_pt in seen_pt:  # misma frase en dos lotes: queda la primera
                continue
            seen_pt.add(clave_pt)
            seen.add(ph["id"])
            phrases.append(ph)
    order = {c["key"]: i for i, c in enumerate(cats)}
    phrases.sort(key=lambda p: (order[p["cat"]], p["id"]))

    dialogs = _one("dialogs") or []
    for d in dialogs:
        for ln in d["lineas"]:
            if FORBIDDEN.search(ln["pt"]):
                problems.append(f"dialogs: {d['id']} línea con caracteres prohibidos: {ln['pt']}")

    dict_files = sorted(CONTENT.glob("dict_*.json"))
    real = [p for p in dict_files if "_sample" not in p.name]
    dictionary, seen_es = [], set()
    for path in (real or dict_files):
        for entry in _read(path):
            if not (isinstance(entry, list) and len(entry) == 3 and all(isinstance(x, str) and x.strip() for x in entry)):
                problems.append(f"{path.name}: entrada inválida {entry!r}")
                continue
            es, pt, pron = (x.strip() for x in entry)
            if es.lower() in seen_es:
                continue
            if FORBIDDEN.search(pt):
                problems.append(f"{path.name}: pt con caracteres prohibidos: {pt}")
            seen_es.add(es.lower())
            dictionary.append([es, pt, pron])
    dictionary = [[f"d{i + 1:04d}", *e] for i, e in enumerate(dictionary)]

    traps = _one("traps") or {"falsos_amigos": [], "errores": []}
    guide = _one("guide") or {"pronunciacion": [], "gramatica": []}
    plan = _one("plan") or []

    for ph in phrases:
        ph["pron"] = norm_pron(ph["pron"])
    for d in dialogs:
        for ln in d["lineas"]:
            ln["pron"] = norm_pron(ln.get("pron", ""))
    for e in dictionary:
        e[3] = norm_pron(e[3])
    for fa in traps.get("falsos_amigos", []):
        fa["pron"] = norm_pron(fa.get("pron", ""))
    for regla in guide.get("pronunciacion", []):
        for ej in regla.get("ejemplos", []):
            ej["pron"] = norm_pron(ej.get("pron", ""))

    data = {
        "categories": cats, "phrases": phrases, "dialogs": dialogs,
        "dictionary": dictionary, "traps": traps, "guide": guide, "plan": plan,
    }
    return data, problems


def extras(data):
    """Textos en portugués sin id propio (ejemplos de la guía, correcciones de errores) → [(clave, texto)]."""
    import hashlib
    textos = []
    for regla in data["guide"].get("pronunciacion", []):
        textos += [e.get("pt", "") for e in regla.get("ejemplos", [])]
    for ficha in data["guide"].get("gramatica", []):
        textos += [e.get("pt", "") for e in ficha.get("ejemplos", [])]
    textos += [e.get("bien", "") for e in data["traps"].get("errores", [])]
    textos += [fa.get("pt", "") for fa in data["traps"].get("falsos_amigos", [])]
    out, vistos = [], set()
    for t in textos:
        t = t.strip()
        if not t or t.lower() in vistos:
            continue
        vistos.add(t.lower())
        out.append(("x-" + hashlib.sha1(t.encode("utf-8")).hexdigest()[:10], t))
    return out


if __name__ == "__main__":
    data, problems = load()
    for k, v in data.items():
        n = len(v) if isinstance(v, list) else {kk: len(vv) for kk, vv in v.items()}
        print(f"{k}: {n}")
    for p in problems:
        print("PROBLEMA:", p, file=sys.stderr)
