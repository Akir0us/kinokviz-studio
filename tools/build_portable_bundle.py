from __future__ import annotations
import json
import shutil
import subprocess
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
SRC_ROOT = TOOLS_DIR.parent
BUNDLE_DIR = SRC_ROOT.parent / "КИНОКВИЗ_ПОРТАТИВНЫЙ"

FILES = [
    "КИНОКВИЗ.exe",
    "Запустить_КИНОКВИЗ.bat",
    "ЛЕЧЕНИЕ_КИНОКВИЗ.bat",
    "ЗАПУСК_ДЛЯ_MAC.command",
    "kinokviz_mac_server.py",
    "КАК_ЗАПУСТИТЬ.txt",
    "ПРОГРАММА_И_КНОПКИ.html",
    "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.html",
    "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.md",
    "index.html",
    "projector.html",
    "doctor.html",
    "buzzer.html",
    "server.js",
    "version.json",
]

DIRS = ["css", "js", "lib", "assets"]


def build_bundle() -> Path:
    if BUNDLE_DIR.exists():
        shutil.rmtree(BUNDLE_DIR)
    BUNDLE_DIR.mkdir(parents=True, exist_ok=True)

    for rel in FILES:
        src = SRC_ROOT / rel
        if not src.is_file():
            raise FileNotFoundError(f"Missing source file for portable bundle: {src}")
        dst = BUNDLE_DIR / rel
        if rel == "ЗАПУСК_ДЛЯ_MAC.command":
            raw = src.read_bytes().replace(b"\r\n", b"\n")
            dst.write_bytes(raw)
        else:
            shutil.copy2(src, dst)

    for drel in DIRS:
        src_d = SRC_ROOT / drel
        dst_d = BUNDLE_DIR / drel
        shutil.copytree(src_d, dst_d)

    docx_src = SRC_ROOT.parent / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.docx"
    if docx_src.is_file():
        shutil.copy2(docx_src, BUNDLE_DIR / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.docx")
    per_group_src = SRC_ROOT.parent / "ПЕЧАТЬ_ВОПРОСЫ_ПО_ГРУППАМ"
    if per_group_src.is_dir():
        shutil.copytree(per_group_src, BUNDLE_DIR / "ПЕЧАТЬ_ВОПРОСЫ_ПО_ГРУППАМ", dirs_exist_ok=True)

    # Verify both Windows .exe and Mac Python server from inside portable bundle
    win_diag = subprocess.check_output(
        [str(BUNDLE_DIR / "КИНОКВИЗ.exe"), "--dry-run"],
        cwd=str(BUNDLE_DIR),
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    mac_diag = subprocess.check_output(
        ["python", str(BUNDLE_DIR / "kinokviz_mac_server.py"), "--root", str(BUNDLE_DIR), "--dry-run"],
        cwd=str(BUNDLE_DIR),
        text=True,
        encoding="utf-8",
    )
    mac_json = json.loads(mac_diag)
    if not mac_json.get("ok") or not mac_json.get("diagnose", {}).get("ok"):
        raise RuntimeError(f"Portable Mac diagnose failed: {mac_diag}")

    # Remove .runtime created by dry-run so bundle stays pristine
    rt = BUNDLE_DIR / ".runtime"
    if rt.exists():
        shutil.rmtree(rt)

    print("Portable bundle ready:", BUNDLE_DIR)
    print("  Real media mapped:", mac_json["diagnose"]["realMediaMapped"])
    print("  Win dry-run bytes:", len(win_diag))
    return BUNDLE_DIR


if __name__ == "__main__":
    build_bundle()
