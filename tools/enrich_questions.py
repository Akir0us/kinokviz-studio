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

    data["packs"]["6+"]["finalePool"] = [
        data["packs"]["6+"]["finale"],
        {
            "title": "Магия мультипликации",
            "points": 500,
            "q": "В каком мультфильме 5 разноцветных эмоций управляют пультом в голове девочки Райли?",
            "a": "«Головоломка»",
            "fact": "Радость, Печаль, Гнев, Страх и Брезгливость — каждая нарисованная эмоция светится маленькими искрами!",
            "media": {"type": "image", "src": "assets/media/img_inside_out_console.svg", "badge": "🌟 СУПЕР-ИГРА"}
        },
        {
            "title": "Классика «Союзмультфильма»",
            "points": 500,
            "q": "Кто из героев мультфильма «Жил-был пёс» сказал легендарное: «Щас спою!»?",
            "a": "Добрый Волк",
            "fact": "Волка озвучил Армен Джигарханян, а фраза сразу ушла в народ!",
            "media": {"type": "silhouette", "src": "assets/media/sil_wolf_song_q.svg", "revealSrc": "assets/media/sil_wolf_song_a.svg", "badge": "👤 ТЕНЬ СУПЕР-ИГРЫ"}
        },
        {
            "title": "Секрет съёмок",
            "points": 500,
            "q": "Как в кино называют смелого дублёра, который прыгает с крыш и горит вместо главного актёра?",
            "a": "Каскадёр",
            "fact": "У многих звёзд есть постоянный каскадёр-дублёр, который снимается с ними десятилетиями!",
            "media": {"type": "image", "src": "assets/media/img_stunt_crashmat.svg", "badge": "🌟 СУПЕР-ИГРА"}
        },
        {
            "title": "Герой по цифре",
            "points": 500,
            "q": "Вспомните и назовите за 20 секунд 3 любых мультфильма, в названии которых есть ЦИФРА!",
            "a": "Например: «Трое из Простоквашино», «Три богатыря», «Головоломка 2», «101 далматинец»",
            "fact": "Цифры в названиях помогают зрителям сразу понять счёт или продолжение истории!",
            "media": gif("gif_pixar_lamp.gif", "🌟 СУПЕР-ИГРА (GIF)")
        }
    ]
    data["packs"]["12+"]["finalePool"] = [
        data["packs"]["12+"]["finale"],
        {
            "title": "Саунд-дизайн кино",
            "points": 500,
            "q": "С помощью какого предмета для плавания озвучили легендарное тяжёлое дыхание Дарта Вейдера?",
            "a": "Акваланг для дайвинга",
            "fact": "Микрофон засунули прямо внутрь маски регулятора акваланга!",
            "media": {"type": "silhouette", "src": "assets/media/sil_darth_vader_q.svg", "revealSrc": "assets/media/sil_darth_vader_a.svg", "badge": "👤 ТЕНЬ СУПЕР-ИГРЫ"}
        },
        {
            "title": "Вселенная Marvel",
            "points": 500,
            "q": "Как называется вымышленный металл из Ваканды, из которого сделан щит Капитана Америки?",
            "a": "Вибраниум",
            "fact": "Он полностью поглощает кинетическую энергию удара — поэтому щит отскакивает даже от молота Тора!",
            "media": {"type": "image", "src": "assets/media/img_cap_shield.svg", "badge": "🌟 СУПЕР-ИГРА"}
        },
        {
            "title": "Аниме-рекорд",
            "points": 500,
            "q": "Какое слово произносит Сон Джин-Ву («Поднятие уровня в одиночку»), чтобы призвать теневую армию?",
            "a": "«Восстань!» (Arise!)",
            "fact": "Эпизод с этой фразой стал одним из самых просматриваемых аниме-моментов 2024–2025 годов!",
            "media": gif("gif_solo_arise.gif", "🌟 СУПЕР-ИГРА (GIF)")
        },
        {
            "title": "Секрет Мокап",
            "points": 500,
            "q": "Для чего актёры надевают обтягивающие костюмы с белыми шариками перед десятками камер?",
            "a": "Захват движения (Motion Capture — Мокап)",
            "fact": "Так «оживляют» Халка, Голлума, на’ви в «Аватаре» и драконов!",
            "media": gif("gif_mocap_suit.gif", "🌟 СУПЕР-ИГРА (GIF)")
        }
    ]
    data["packs"]["21+"]["finalePool"] = [
        data["packs"]["21+"]["finale"],
        {
            "title": "Импровизация легенд",
            "points": 500,
            "q": "Какая сцена в «Тёмном рыцаре» с пультом детонатора у больницы была полной импровизацией Хита Леджера?",
            "a": "Он раздражённо потряс и пощёлкал пультом, когда пиротехника сработала с задержкой",
            "fact": "Реакция Джокера оказалась настолько органичной, что её оставили в основном дубле!",
            "media": {"type": "quote", "quote": "«Почему ты такой серьёзный?»", "context": "«Тёмный рыцарь»", "badge": "🌟 СУПЕР-ИГРА"}
        },
        {
            "title": "Киберпанк & Сны",
            "points": 500,
            "q": "Какой предмет служил тотемом Доминика Кобба в «Начало», чтобы отличать сон от реальности?",
            "a": "Волчок (если не падает — он всё ещё спит)",
            "fact": "Кристофер Нолан специально обрезал кадр на финальном колебании волчка!",
            "media": gif("gif_totem_top.gif", "🌟 СУПЕР-ИГРА (GIF)")
        },
        {
            "title": "Культовые сериалы",
            "points": 500,
            "q": "Какое подпольное прозвище носил учитель химии Уолтер Уайт в сериале «Во все тяжкие»?",
            "a": "Хайзенберг",
            "fact": "В честь немецкого физика Вернера Гейзенберга, автора принципа неопределённости!",
            "media": {"type": "silhouette", "src": "assets/media/sil_heisenberg_q.svg", "revealSrc": "assets/media/sil_heisenberg_a.svg", "badge": "👤 ТЕНЬ СУПЕР-ИГРЫ"}
        },
        {
            "title": "Режиссёрский рекорд",
            "points": 500,
            "q": "Сколько дублей одной сцены на лестнице в «Сиянии» заставил сделать Стэнли Кубрик?",
            "a": "127 дублей (мировой рекорд для сцены с диалогом)",
            "fact": "К концу съёмок Шелли Дюваль действительно была на грани нервного срыва — всё пошло в кадр!",
            "media": gif("gif_clapper_24fps.gif", "🌟 СУПЕР-ИГРА (GIF)")
        }
    ]
    data["packs"]["35+"]["finalePool"] = [
        data["packs"]["35+"]["finale"],
        {
            "title": "Золотой Голливуд",
            "points": 500,
            "q": "В каком культовом Ч/Б фильме прозвучала фраза: «У нас всегда будет Париж»?",
            "a": "«Касабланка» (1942)",
            "fact": "Сцена на туманном аэродроме стала образцом романтической классики мирового кино!",
            "media": {"type": "image", "src": "assets/media/img_casablanca_plane.svg", "badge": "🌟 СУПЕР-ИГРА"}
        },
        {
            "title": "Классика «Видика»",
            "points": 500,
            "q": "Звуки каких двух обычных приборов соединили для рёва светового меча в 1977 году?",
            "a": "Мотор старого кинопроектора и наводка микрофона на телевизор",
            "fact": "Бен Бёртт случайно поймал электромагнитный гул телевизора — и родилась кинолегенда!",
            "media": gif("gif_lightsaber.gif", "🌟 СУПЕР-ИГРА (GIF)")
        },
        {
            "title": "Советский экран",
            "points": 500,
            "q": "Какой единственный советский фильм получил главную «Золотую пальмовую ветвь» Каннского кинофестиваля?",
            "a": "«Летят журавли» (1957)",
            "fact": "Движение камеры Сергея Урусевского до сих пор изучают во всех киношколах мира!",
            "media": gif("gif_clapper_24fps.gif", "🌟 СУПЕР-ИГРА (GIF)")
        },
        {
            "title": "Секреты старой школы",
            "points": 500,
            "q": "Как на съёмках «Парка Юрского периода» без графики сделали круги на воде от шагов Ти-Рекса?",
            "a": "Дёргали гитарную струну, натянутую под приборной панелью джипа",
            "fact": "Эту простую физику придумал сам Стивен Спилберг!",
            "media": {"type": "image", "src": "assets/media/img_jaws_shark.svg", "badge": "🌟 СУПЕР-ИГРА"}
        }
    ]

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
