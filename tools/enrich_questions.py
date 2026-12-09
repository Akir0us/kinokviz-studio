from __future__ import annotations
import json
import subprocess
import sys
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
ROOT = TOOLS_DIR.parent
JS_DIR = ROOT / "js"
sys.path.insert(0, str(TOOLS_DIR))

from patches_kids import PATCHES_KIDS, gif
from patches_adult import PATCHES_ADULT


def load_data() -> dict:
    raw = subprocess.check_output(
        ["node", "-e", f'console.log(JSON.stringify(require({json.dumps(str(JS_DIR / "questions_adult.js"))})))'],
        text=True,
        encoding="utf-8",
    )
    return json.loads(raw)


def apply_patches(pack: dict, patches: dict[tuple[int, int], dict]) -> int:
    count = 0
    for (ci, qi), upd in patches.items():
        qobj = pack["categories"][ci]["questions"][qi]
        for k, v in upd.items():
            if v is None:
                qobj.pop(k, None)
            else:
                qobj[k] = v
        count += 1
    return count


def validate_media(pack: dict) -> list[str]:
    missing = []
    for cat in pack["categories"]:
        for q in cat["questions"]:
            m = q.get("media")
            if isinstance(m, dict):
                for key in ("src", "revealSrc"):
                    rel = m.get(key)
                    if rel and not (ROOT / rel).is_file():
                        missing.append(rel)
    fm = pack.get("finale", {}).get("media")
    if isinstance(fm, dict) and fm.get("src") and not (ROOT / fm["src"]).is_file():
        missing.append(fm["src"])
    return missing


def write_questions_files(data: dict) -> None:
    kids_obj = {
        "meta": data["meta"],
        "warmupPrompts": data["warmupPrompts"],
        "packs": {"6+": data["packs"]["6+"], "12+": data["packs"]["12+"]},
    }
    adult_obj = {
        "adultWarmupPrompts": data["adultWarmupPrompts"],
        "packs": {"21+": data["packs"]["21+"], "35+": data["packs"]["35+"]},
    }

    kids_src = (
        "(function (root, factory) {\n"
        "  const data = factory();\n"
        '  if (typeof module === "object" && module.exports) {\n'
        "    module.exports = data;\n"
        "  }\n"
        "  if (root) {\n"
        "    root.KinokvizData = data;\n"
        "  }\n"
        '})(typeof globalThis !== "undefined" ? globalThis : this, function () {\n'
        f"  return /*DATA_START*/ {json.dumps(kids_obj, ensure_ascii=False, indent=2)}; /*DATA_END*/\n"
        "});\n"
    )
    adult_src = (
        "(function (root, factory) {\n"
        "  let baseData = root && root.KinokvizData;\n"
        '  if (!baseData && typeof require === "function") {\n'
        "    try {\n"
        '      baseData = require("./questions.js");\n'
        "    } catch (_) {}\n"
        "  }\n"
        "  const ext = factory();\n"
        "  if (baseData && baseData.packs) {\n"
        "    Object.assign(baseData.packs, ext.packs);\n"
        "    baseData.adultWarmupPrompts = ext.adultWarmupPrompts;\n"
        "  }\n"
        '  if (typeof module === "object" && module.exports) {\n'
        "    module.exports = baseData || ext;\n"
        "  }\n"
        '})(typeof globalThis !== "undefined" ? globalThis : this, function () {\n'
        f"  return {json.dumps(adult_obj, ensure_ascii=False, indent=2)};\n"
        "});\n"
    )
    (JS_DIR / "questions.js").write_text(kids_src, encoding="utf-8")
    (JS_DIR / "questions_adult.js").write_text(adult_src, encoding="utf-8")


def main() -> None:
    data = load_data()
    for pid, pmap in PATCHES_KIDS.items():
        apply_patches(data["packs"][pid], pmap)
    for pid, pmap in PATCHES_ADULT.items():
        apply_patches(data["packs"][pid], pmap)
    for pid in ("21+", "35+"):
        for c in data["packs"][pid]["categories"]:
            for q in c["questions"]:
                m = q.get("media")
                if isinstance(m, dict) and m.get("type") == "rebus":
                    q["q"] = "Разгадай эмоджи-ребус и назови фильм!"
                    m["hint"] = ""
    data["packs"]["6+"]["finale"].update({
        "q": "Что смешного получится на экране, если актёр придёт сниматься на зелёный хромакей в точно такой же ярко-зелёной футболке?!",
        "a": "Тело исчезнет, и в кадре останется только «летающая говорящая голова»!",
        "options": ["Станет супер-героем", "Превратится в «летающую голову»", "Заработает +100 к скрытности"],
        "media": gif("gif_clapper_24fps.gif", "🎞️ ФИНАЛЬНЫЙ КИНО-ПРИКОЛ (GIF)")
    })
    data["packs"]["12+"]["finale"].update({
        "q": "Зачем перед каждым дублем прямо перед носом звезды щёлкают полосатой хлопушкой и зачем это спасает жизнь монтажёру?",
        "a": "Чтобы по резкому щелчку совместить звук и картинку (плюс знать номер дубля!)",
        "options": ["Разбудить сонную звезду", "Совместить звук и картинку на монтаже", "Посчитать бюджет сцены"],
        "media": gif("gif_clapper_24fps.gif", "🎞️ ФИНАЛ • 24 КАДРА (GIF)")
    })

    for pid in ("6+", "12+", "21+", "35+"):
        missing = validate_media(data["packs"][pid])
        if missing:
            raise FileNotFoundError(f"Missing media in {pid}: {missing}")
        mcount = sum(1 for c in data["packs"][pid]["categories"] for q in c["questions"] if q.get("media"))
        print(f"Pack {pid}: {mcount}/30 visual/quote questions verified on disk")

    write_questions_files(data)
    print("Successfully updated js/questions.js and js/questions_adult.js")


if __name__ == "__main__":
    main()
