from __future__ import annotations
import io
import json
import urllib.parse
import urllib.request
from pathlib import Path
from PIL import Image
from pptx import Presentation

ROOT = Path(__file__).resolve().parent.parent
REAL_DIR = ROOT / "assets" / "media_real"
REAL_DIR.mkdir(parents=True, exist_ok=True)


def save_resized(blob: bytes, dest: Path, max_w: int = 920) -> None:
    im = Image.open(io.BytesIO(blob))
    if dest.suffix.lower() == ".png":
        if max(im.size) > max_w:
            im.thumbnail((max_w, max_w), Image.Resampling.LANCZOS)
        im.save(dest, format="PNG", optimize=True)
    else:
        if im.mode != "RGB":
            im = im.convert("RGB")
        if max(im.size) > max_w:
            im.thumbnail((max_w, max_w), Image.Resampling.LANCZOS)
        im.save(dest, format="JPEG", quality=86, optimize=True)


def pick_largest_blob(prs: Presentation, slide_1based: int) -> bytes:
    sl = prs.slides[slide_1based - 1]
    blobs = [sh.image.blob for sh in sl.shapes if sh.shape_type == 13 and len(sh.image.blob) > 15000]
    if not blobs:
        raise ValueError(f"No big image on slide {slide_1based}")
    return max(blobs, key=len)


def extract_from_pptx() -> dict[str, str]:
    r1 = Presentation(str(ROOT / "KinoKviz_1_raund.pptx"))
    r2 = Presentation(str(ROOT / "KinoKviz_2_raund.pptx"))
    f28 = Presentation(str(ROOT / "KinoKviz_28_02.pptx"))

    jobs = [
        (f28, 19, "sil_naruto_q.png"),
        (r1, 30, "frame_naruto.jpg"),
        (r1, 24, "frame_winnie.jpg"),
        (f28, 22, "frame_zootopia.jpg"),
        (f28, 30, "frame_squid_game.jpg"),
        (r1, 32, "frame_deathnote_ryuk.jpg"),
        (r1, 14, "frame_sherlock.jpg"),
        (r1, 8, "frame_shawshank.jpg"),
        (r2, 5, "frame_titanic.jpg"),
        (r2, 8, "frame_harry_potter.jpg"),
        (r2, 10, "frame_jack_sparrow.jpg"),
        (r2, 12, "frame_lion_king.jpg"),
        (r2, 18, "frame_brilliant_arm.jpg"),
        (r2, 26, "frame_got.jpg"),
        (r2, 27, "frame_gravity_falls.jpg"),
        (r2, 30, "frame_money_heist.jpg"),
        (r2, 35, "frame_ratatouille.jpg"),
        (r2, 42, "frame_julius_horse.jpg"),
        (r2, 44, "frame_toy_story.jpg"),
        (f28, 37, "frame_lotr.jpg"),
        (f28, 34, "frame_slovo_patsana.jpg"),
        (r1, 37, "frame_disney_oscars.jpg"),
    ]
    saved = {}
    for prs, snum, fname in jobs:
        blob = pick_largest_blob(prs, snum)
        dest = REAL_DIR / fname
        save_resized(blob, dest)
        saved[fname] = f"assets/media_real/{fname}"
    return saved


WIKI_TARGETS: list[tuple[str, str, str]] = [
    ("en", "Solo Leveling", "frame_solo_leveling.jpg"),
    ("en", "Satoru Gojo", "frame_gojo.jpg"),
    ("en", "Dandadan", "frame_dandadan.jpg"),
    ("en", "A Minecraft Movie", "frame_minecraft.jpg"),
    ("en", "Inside Out 2", "frame_inside_out_2.jpg"),
    ("ru", "Уэнздей", "frame_wednesday.jpg"),
    ("en", "Minions (film)", "frame_minions.jpg"),
    ("en", "Shrek", "frame_shrek.jpg"),
    ("en", "Cheburashka", "frame_cheburashka.jpg"),
    ("en", "My Neighbor Totoro", "frame_totoro.jpg"),
    ("en", "Up (2009 film)", "frame_up.jpg"),
    ("en", "WALL-E", "frame_walle.jpg"),
    ("en", "Mickey Mouse", "frame_mickey.jpg"),
    ("en", "Pikachu", "frame_pikachu.jpg"),
    ("en", "Aladdin (1992 Disney film)", "frame_aladdin.jpg"),
    ("en", "Cinderella (1950 animated film)", "frame_cinderella.jpg"),
    ("en", "Anakin Skywalker", "frame_vader.jpg"),
    ("en", "Yoda", "frame_yoda.jpg"),
    ("en", "Spider-Man", "frame_spiderman.jpg"),
    ("ru", "Матрица (фильм)", "frame_matrix.jpg"),
    ("ru", "Назад в будущее (фильм)", "frame_delorean.jpg"),
    ("ru", "Терминатор 2: Судный день", "frame_terminator.jpg"),
    ("en", "Alien (film)", "frame_alien.jpg"),
    ("en", "Charlie Chaplin", "frame_chaplin.jpg"),
    ("ru", "Ёжик в тумане", "frame_hedgehog_fog.jpg"),
    ("en", "RoboCop (character)", "frame_robocop.jpg"),
    ("en", "Walter White (character)", "frame_heisenberg.jpg"),
    ("en", "Captain America's shield", "frame_cap_america.jpg"),
    ("en", "Ghostbusters", "frame_ghostbusters.jpg"),
    ("ru", "Изгой (фильм, 2000)", "frame_cast_away.jpg"),
    ("ru", "Бегущий по лезвию", "frame_blade_runner.jpg"),
    ("en", "Kikoriki", "frame_krosh.jpg"),
    ("ru", "Малыш и Карлсон (мультфильм)", "frame_karlsson.jpg"),
    ("ru", "Кин-дза-дза!", "frame_kindzadza.jpg"),
    ("en", "Luxo Jr.", "frame_pixar.jpg"),
    ("en", "Sonic the Hedgehog (film)", "frame_sonic.jpg"),
]


def fetch_wiki_image(lang: str, title: str, dest: Path) -> bool:
    if dest.is_file() and dest.stat().st_size > 4000:
        return True
    api_url = f"https://{lang}.wikipedia.org/api/rest_v1/page/summary/{urllib.parse.quote(title)}"
    headers = {"User-Agent": "KINOKVIZ-HomePack/2.3 (non-commercial offline quiz)"}
    try:
        req = urllib.request.Request(api_url, headers=headers)
        with urllib.request.urlopen(req, timeout=8) as r:
            info = json.loads(r.read().decode("utf-8"))
        img_url = (info.get("originalimage") or {}).get("source") or (info.get("thumbnail") or {}).get("source")
        if not img_url:
            return False
        req2 = urllib.request.Request(img_url, headers=headers)
        with urllib.request.urlopen(req2, timeout=10) as r2:
            blob = r2.read()
        if len(blob) < 3000:
            return False
        save_resized(blob, dest)
        return True
    except Exception:
        return False


def build_real_map(saved: dict[str, str]) -> dict:
    by_path: dict[str, str] = {}
    by_reveal_key: dict[str, str] = {}

    def link_path(virtual_rel: str, real_key: str) -> None:
        if real_key in saved:
            by_path[virtual_rel] = saved[real_key]

    link_path("assets/media/sil_naruto_q.svg", "sil_naruto_q.png")
    for cid, real_name in [
        ("naruto", "frame_naruto.jpg"),
        ("cheburashka", "frame_cheburashka.jpg"),
        ("shrek", "frame_shrek.jpg"),
        ("mickey", "frame_mickey.jpg"),
        ("krosh", "frame_krosh.jpg"),
        ("winnie_balloon", "frame_winnie.jpg"),
        ("harry_potter", "frame_harry_potter.jpg"),
        ("darth_vader", "frame_vader.jpg"),
        ("yoda", "frame_yoda.jpg"),
        ("totoro", "frame_totoro.jpg"),
        ("sherlock", "frame_sherlock.jpg"),
        ("heisenberg", "frame_heisenberg.jpg"),
        ("xenomorph", "frame_alien.jpg"),
        ("chaplin", "frame_chaplin.jpg"),
        ("hedgehog_fog", "frame_hedgehog_fog.jpg"),
        ("robocop", "frame_robocop.jpg"),
        ("gojo", "frame_gojo.jpg"),
        ("bill_cipher", "frame_gravity_falls.jpg"),
        ("minion", "frame_minions.jpg"),
    ]:
        link_path(f"assets/media/sil_{cid}_a.svg", real_name)

    for src_name, real_name in [
        ("img_up_house.svg", "frame_up.jpg"),
        ("img_karlsson_roof.svg", "frame_karlsson.jpg"),
        ("img_cap_shield.svg", "frame_cap_america.jpg"),
        ("img_one_ring.svg", "frame_lotr.jpg"),
        ("img_titanic_heart.svg", "frame_titanic.jpg"),
        ("img_walle_plant.svg", "frame_walle.jpg"),
        ("img_red_blue_pills.svg", "frame_matrix.jpg"),
        ("img_wilson_ball.svg", "frame_cast_away.jpg"),
        ("img_origami_unicorn.svg", "frame_blade_runner.jpg"),
        ("img_iron_throne.svg", "frame_got.jpg"),
        ("img_pepelats.svg", "frame_kindzadza.jpg"),
        ("img_ghost_trap.svg", "frame_ghostbusters.jpg"),
        ("gif_julius_horse.gif", "frame_julius_horse.jpg"),
        ("gif_solo_arise.gif", "frame_solo_leveling.jpg"),
        ("gif_creeper_boom.gif", "frame_minecraft.jpg"),
        ("gif_genie_lamp.gif", "frame_aladdin.jpg"),
        ("gif_pokeball.gif", "frame_pikachu.jpg"),
        ("gif_glass_slipper.gif", "frame_cinderella.jpg"),
        ("gif_spider_web.gif", "frame_spiderman.jpg"),
        ("gif_delorean_88.gif", "frame_delorean.jpg"),
        ("gif_matrix_rain.gif", "frame_matrix.jpg"),
        ("gif_terminator_eye.gif", "frame_terminator.jpg"),
    ]:
        link_path(f"assets/media/{src_name}", real_name)

    reveal_pairs = [
        ("6+:0:4", "frame_pixar.jpg"),
        ("6+:1:2", "frame_zootopia.jpg"),
        ("6+:1:3", "frame_winnie.jpg"),
        ("6+:2:4", "frame_toy_story.jpg"),
        ("6+:4:4", "frame_sonic.jpg"),
        ("6+:5:4", "frame_inside_out_2.jpg"),
        ("12+:2:0", "frame_squid_game.jpg"),
        ("12+:2:1", "frame_wednesday.jpg"),
        ("12+:2:3", "frame_shawshank.jpg"),
        ("12+:2:4", "frame_money_heist.jpg"),
        ("12+:3:1", "frame_inside_out_2.jpg"),
        ("12+:3:4", "frame_ratatouille.jpg"),
        ("12+:4:3", "frame_dandadan.jpg"),
        ("12+:4:4", "frame_deathnote_ryuk.jpg"),
        ("12+:5:1", "frame_jack_sparrow.jpg"),
        ("12+:5:4", "frame_disney_oscars.jpg"),
        ("21+:2:2", "frame_lion_king.jpg"),
        ("35+:4:2", "frame_brilliant_arm.jpg"),
    ]
    for qk, real_name in reveal_pairs:
        if real_name in saved:
            by_reveal_key[qk] = saved[real_name]

    return {
        "packName": "KINOKVIZ Real Media Home Pack",
        "filesCount": len(saved),
        "byPath": by_path,
        "byRevealKey": by_reveal_key,
    }


def main() -> None:
    saved = extract_from_pptx()
    ok_wiki = 0
    for lang, title, fname in WIKI_TARGETS:
        dest = REAL_DIR / fname
        if fetch_wiki_image(lang, title, dest):
            saved[fname] = f"assets/media_real/{fname}"
            ok_wiki += 1
        else:
            print("Wiki skipped:", lang, title)

    rmap = build_real_map(saved)
    (REAL_DIR / "real_map.json").write_text(json.dumps(rmap, ensure_ascii=False, indent=2), encoding="utf-8")

    # Package clean drop-in ZIP inside kinokviz/dist_pack/ (ignored by Git!)
    import zipfile
    dist_dir = ROOT / "dist_pack"
    dist_dir.mkdir(exist_ok=True)
    zip_path = dist_dir / "KINOKVIZ_RealMedia_Pack.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for p in sorted(REAL_DIR.iterdir()):
            if p.is_file():
                zf.write(p, f"assets/media_real/{p.name}")

    print(f"Real pack built! Total real files: {len(saved)} (wiki={ok_wiki}) | map paths={len(rmap['byPath'])}, reveals={len(rmap['byRevealKey'])}")
    print(f"ZIP ready: {zip_path} ({zip_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
