from __future__ import annotations
from pathlib import Path
import sys

TOOLS_DIR = Path(__file__).resolve().parent
MEDIA_DIR = TOOLS_DIR.parent / "assets" / "media"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(TOOLS_DIR))

from generate_gifs import generate_all_gifs
from generate_silhouettes import generate_all_silhouettes
from generate_scenes import generate_all_scenes


def main() -> None:
    gifs = generate_all_gifs(MEDIA_DIR)
    silhouettes = generate_all_silhouettes(MEDIA_DIR)
    scenes = generate_all_scenes(MEDIA_DIR)
    total_bytes = sum(p.stat().st_size for p in [*gifs, *silhouettes, *scenes])
    print(f"Generated GIFs: {len(gifs)}, Silhouettes: {len(silhouettes)}, Scenes: {len(scenes)}")
    print(f"Total files: {len(gifs) + len(silhouettes) + len(scenes)} | Total size: {total_bytes / (1024*1024):.2f} MB")


if __name__ == "__main__":
    main()
