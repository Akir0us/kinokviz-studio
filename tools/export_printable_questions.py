from __future__ import annotations
import html
import io
import json
import subprocess
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
ROOT = TOOLS_DIR.parent
KOCHUYKA_DIR = ROOT.parent
PORTABLE_DIR = KOCHUYKA_DIR / "КИНОКВИЗ_ПОРТАТИВНЫЙ"
JS_DIR = ROOT / "js"
REAL_MAP_PATH = ROOT / "assets" / "media_real" / "real_map.json"


def load_all_data() -> tuple[dict, dict]:
    raw = subprocess.check_output(
        ["node", "-e", f'console.log(JSON.stringify(require({json.dumps(str(JS_DIR / "questions_adult.js"))})))'],
        text=True,
        encoding="utf-8",
    )
    data = json.loads(raw)
    real_map = {}
    if REAL_MAP_PATH.is_file():
        real_map = json.loads(REAL_MAP_PATH.read_text(encoding="utf-8"))
    return data, real_map


def media_summary_and_src(q: dict, qkey: str, real_map: dict) -> tuple[str, str, str]:
    """Return (label, primary_rel_for_html, best_raster_rel_for_docx)."""
    m = q.get("media")
    by_path = real_map.get("byPath", {})
    by_rev = real_map.get("byRevealKey", {})
    extra = by_rev.get(qkey, "")

    if not isinstance(m, dict) or not m.get("type"):
        if extra:
            return "Кадр на ответе", extra, extra
        return "Только текст", "", ""

    t = m.get("type")
    if t == "quote":
        return "Цитата", extra, extra
    if t == "rebus":
        return "Эмоджи-ребус", extra, extra

    src = m.get("src", "")
    rev_src = m.get("revealSrc", "")
    real_q = by_path.get(src, "")
    real_a = by_path.get(rev_src, "") if rev_src else ""

    type_name = {"gif": "GIF-анимация", "silhouette": "Тень / Силуэт", "image": "Картинка"}.get(t, t)
    # Pick best image for Word thumbnail (prefer raster jpg/png/gif)
    raster = ""
    for cand in (real_q, real_a, extra, src):
        if cand and cand.lower().endswith((".jpg", ".jpeg", ".png", ".gif")) and (ROOT / cand).is_file():
            raster = cand
            break
    html_src = real_q or src
    if real_a and not html_src:
        html_src = real_a
    return type_name, html_src, raster


def media_html_cell(q: dict, qkey: str, real_map: dict) -> tuple[str, str]:
    m = q.get("media")
    by_path = real_map.get("byPath", {})
    by_rev = real_map.get("byRevealKey", {})
    extra = by_rev.get(qkey, "")

    if not isinstance(m, dict) or not m.get("type"):
        if extra:
            return "Кадр (на ответе)", f'<img class="thumb" src="{html.escape(extra)}" alt="Кадр" />'
        return "Текст", '<span class="muted">—</span>'

    t = m.get("type")
    if t == "quote":
        qt = html.escape(m.get("quote", ""))
        im = f'<img class="thumb" src="{html.escape(extra)}" alt="Кадр" />' if extra else ""
        return "Цитата", f'<div class="mini-card">{qt}</div>{im}'
    if t == "rebus":
        em = html.escape(m.get("emojis", ""))
        im = f'<img class="thumb" src="{html.escape(extra)}" alt="Кадр" />' if extra else ""
        return "Ребус", f'<div class="mini-rebus">{em}</div>{im}'

    src = m.get("src", "")
    real_q = by_path.get(src, "")
    rev_src = m.get("revealSrc", "")
    real_a = by_path.get(rev_src, "") if rev_src else ""
    label = {"gif": "GIF", "silhouette": "Тень", "image": "Картинка"}.get(t, t)

    thumbs = []
    if src:
        thumbs.append(f'<img class="thumb" src="{html.escape(src)}" alt="{html.escape(label)}" />')
    if real_q and real_q != src:
        thumbs.append(f'<img class="thumb" src="{html.escape(real_q)}" alt="Реал-кадр" />')
    elif real_a:
        thumbs.append(f'<img class="thumb" src="{html.escape(real_a)}" alt="Кадр ответа" />')
    return label, f'<div class="thumb-row">{"".join(thumbs)}</div>'


SPARE_IDEAS = [
    ("Волк — «Щас спою!» («Жил-был пёс»)", "Узнать героя по фразе или тени (силуэт wolf_song готов в assets/media/sil_wolf_song_q.svg)", "В 6+ или 35+"),
    ("«Мадагаскар» (Алекс, Марти, Мелман, Глория)", "Назвать всю четвёрку главных героев за 20 секунд (из «Киномании»)", "В 6+"),
    ("Блиц «Мультфильмы с цифрами в названии»", "Назвать минимум 5 мультфильмов с цифрой в названии (Трое из Простоквашино, 101 далматинец, Головоломка 2...)", "В 6+ или 12+"),
    ("«Босс-молокосос» / «Гринч»", "Добавить вопросом с кадром вместо сложных позиций", "В 6+ или 12+"),
]


def export_html_and_md(
    data: dict,
    real_map: dict,
    pack_order: list[str] | None = None,
    html_out_path: Path | None = None,
    md_out_path: Path | None = None,
    base_href: str = "",
) -> tuple[Path, Path]:
    pack_order = pack_order or ["6+", "12+", "21+", "35+"]
    pack_colors = {"6+": "#0ea5e9", "12+": "#8b5cf6", "21+": "#e11d48", "35+": "#b45309"}

    sections_html = []
    md_lines = [
        "# КИНОКВИЗ — Таблица вопросов для редакции и печати",
        "",
        "> Удобнее всего печатать или править таблицу в **ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.docx** (Word / Google Docs / Pages) или в **ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.html** (браузер + Ctrl+P).",
        "",
    ]

    for pid in pack_order:
        pack = data["packs"][pid]
        accent = pack_colors.get(pid, "#0f172a")
        md_lines.append(f"## {pid} — {pack['label']} ({pack['ageRange']})")
        md_lines.append("")
        md_lines.append("| Код | Цена | Тема | Визуал | Вопрос и варианты | Ответ и факт | Правка / Куда перенести |")
        md_lines.append("|---|---|---|---|---|---|---|")

        table_rows = []
        for ci, cat in enumerate(pack["categories"]):
            cat_title = f"{cat.get('icon', '')} {cat['title']}".strip()
            for qi, q in enumerate(cat["questions"]):
                qkey = f"{pid}:{ci}:{qi}"
                slot_code = f"{pid} ({ci},{qi})"
                mtype, mhtml = media_html_cell(q, qkey, real_map)
                opts = q.get("options") or []
                opts_html = (
                    "<div class='opts'>Варианты: " + " • ".join(html.escape(o) for o in opts) + "</div>"
                    if opts else ""
                )
                fact = q.get("fact", "")
                fact_html = f"<div class='fact'>{html.escape(fact)}</div>" if fact else ""

                table_rows.append(f"""
                <tr class="q-row" data-code="{html.escape(slot_code)}" data-orig-q="{html.escape(q['q'])}" data-orig-a="{html.escape(q['a'])}">
                  <td class="col-code">
                    <div class="code-pill">{html.escape(slot_code)}</div>
                    <div class="pts-tag">{q['points']} б.</div>
                  </td>
                  <td class="col-cat">
                    <div class="cat-name">{html.escape(cat_title)}</div>
                    <span class="m-badge">{html.escape(mtype)}</span>
                  </td>
                  <td class="col-vis">{mhtml}</td>
                  <td class="col-q">
                    <div class="ed-q" contenteditable="true">{html.escape(q['q'])}</div>
                    {opts_html}
                  </td>
                  <td class="col-a">
                    <div class="ed-a" contenteditable="true">{html.escape(q['a'])}</div>
                    {fact_html}
                  </td>
                  <td class="col-act">
                    <div class="act-checks">
                      <label><input type="radio" name="act-{html.escape(qkey)}" value="OK" checked /> Оставить</label>
                      <label><input type="radio" name="act-{html.escape(qkey)}" value="DROP" /> Убрать</label>
                      <label><input type="radio" name="act-{html.escape(qkey)}" value="HARD" /> Сложно</label>
                    </div>
                    <div class="move-row">
                      В: <select class="move-sel">
                        <option value="">—</option>
                        <option value="6+">6+</option>
                        <option value="12+">12+</option>
                        <option value="21+">21+</option>
                        <option value="35+">35+</option>
                      </select>
                    </div>
                    <input class="note-inp" type="text" placeholder="Заметка..." />
                  </td>
                </tr>""")

                q_clean = q["q"].replace("|", "/")
                a_clean = q["a"].replace("|", "/")
                md_lines.append(f"| `{slot_code}` | {q['points']} | {cat_title} | {mtype} | {q_clean} | **{a_clean}** | [ ] ОК / [ ] Убрать |")

        fin = pack.get("finale") or {}
        fin_html = (
            f"<div class='finale-box'><b>🏆 Финал ({html.escape(pid)}):</b> {html.escape(fin.get('q', ''))} → <b>{html.escape(fin.get('a', ''))}</b></div>"
            if fin else ""
        )
        sections_html.append(f"""
        <section class="pack-section" id="pack-{html.escape(pid)}">
          <div class="pack-banner" style="border-left: 6px solid {accent};">
            <h2>{html.escape(pid)} — {html.escape(pack['label'])} ({html.escape(pack['ageRange'])})</h2>
            <p>{html.escape(pack['description'])}</p>
          </div>
          <table class="q-table">
            <thead>
              <tr>
                <th>Код</th>
                <th>Тема / Тип</th>
                <th>Картинка / Тень</th>
                <th>Вопрос (можно править кликом)</th>
                <th>Ответ и кинофакт</th>
                <th>Статус / Перенос</th>
              </tr>
            </thead>
            <tbody>{''.join(table_rows)}</tbody>
          </table>
          {fin_html}
        </section>""")
        md_lines.append("")

    spare_rows = "".join(
        f"<tr><td><b>{html.escape(t)}</b></td><td>{html.escape(d)}</td><td>{html.escape(r)}</td><td><input class='note-inp' type='text' placeholder='Куда поставить...'/></td></tr>"
        for t, d, r in SPARE_IDEAS
    )

    doc_html = f"""<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  {f'<base href="{html.escape(base_href)}" />' if base_href else ''}
  <title>КИНОКВИЗ — Таблица вопросов ({html.escape(', '.join(pack_order))})</title>
  <style>
    @page {{ size: A4 landscape; margin: 9mm; }}
    * {{ box-sizing: border-box; }}
    body {{ font-family: "Segoe UI", Arial, sans-serif; margin: 0; padding: 14px 18px 40px; color: #0f172a; background: #f1f5f9; font-size: 12px; }}
    .toolbar {{ position: sticky; top: 0; z-index: 30; background: #0f172a; color: #f8fafc; padding: 10px 14px; border-radius: 10px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 14px; box-shadow: 0 6px 20px rgba(15,23,42,0.22); }}
    .toolbar h1 {{ margin: 0; font-size: 15px; color: #fbbf24; }}
    .toolbar-btns {{ display: flex; flex-wrap: wrap; gap: 6px; }}
    .btn {{ padding: 6px 11px; border-radius: 7px; border: 1px solid #475569; background: #1e293b; color: #fff; font-weight: 700; cursor: pointer; text-decoration: none; font-size: 12px; }}
    .btn-primary {{ background: #f59e0b; color: #111827; border-color: #fbbf24; }}
    .pack-section {{ background: #fff; border: 1px solid #cbd5e1; border-radius: 12px; padding: 12px 14px; margin-bottom: 18px; page-break-after: always; }}
    .pack-banner {{ padding: 4px 12px; margin-bottom: 10px; background: #f8fafc; border-radius: 6px; }}
    .pack-banner h2 {{ margin: 0 0 2px; font-size: 16px; }}
    .pack-banner p {{ margin: 0; font-size: 11px; color: #475569; }}
    .q-table {{ width: 100%; border-collapse: collapse; table-layout: fixed; }}
    .q-table th {{ background: #0f172a; color: #f8fafc; text-align: left; padding: 6px 7px; font-size: 11px; border: 1px solid #334155; }}
    .q-table td {{ border: 1px solid #cbd5e1; padding: 6px 7px; vertical-align: top; word-wrap: break-word; }}
    .q-table tbody tr:nth-child(even) {{ background: #f8fafc; }}
    .q-row {{ break-inside: avoid; }}
    .col-code {{ width: 8%; text-align: center; }}
    .col-cat {{ width: 14%; }}
    .col-vis {{ width: 15%; text-align: center; }}
    .col-q {{ width: 25%; }}
    .col-a {{ width: 22%; }}
    .col-act {{ width: 16%; font-size: 11px; }}
    .code-pill {{ font-weight: 800; background: #fef3c7; border-radius: 5px; padding: 2px 4px; font-size: 11px; margin-bottom: 3px; }}
    .pts-tag {{ font-weight: 800; color: #b45309; }}
    .cat-name {{ font-weight: 700; margin-bottom: 4px; }}
    .m-badge {{ display: inline-block; font-size: 10px; font-weight: 700; color: #1d4ed8; background: #dbeafe; padding: 1px 6px; border-radius: 5px; }}
    .thumb-row {{ display: flex; flex-wrap: wrap; gap: 3px; justify-content: center; }}
    .thumb {{ max-width: 72px; max-height: 48px; object-fit: contain; border-radius: 4px; border: 1px solid #cbd5e1; background: #0f172a; }}
    .mini-card, .mini-rebus {{ font-size: 10px; background: #eef2ff; padding: 3px 5px; border-radius: 4px; border: 1px solid #c7d2fe; margin-bottom: 3px; }}
    .ed-q {{ font-weight: 600; padding: 2px 4px; border-radius: 4px; border: 1px dashed transparent; }}
    .ed-q:hover, .ed-a:hover {{ border-color: #94a3b8; background: #fffbeb; }}
    .ed-a {{ font-weight: 700; color: #166534; padding: 2px 4px; border-radius: 4px; border: 1px dashed transparent; }}
    .opts {{ margin-top: 4px; font-size: 11px; color: #334155; }}
    .fact {{ margin-top: 4px; font-size: 11px; color: #475569; }}
    .act-checks {{ display: flex; flex-direction: column; gap: 2px; margin-bottom: 4px; }}
    .move-row {{ margin-bottom: 4px; }}
    .note-inp {{ width: 100%; padding: 3px 5px; border: 1px dashed #94a3b8; border-radius: 4px; font-size: 11px; }}
    .finale-box {{ margin-top: 8px; padding: 7px 10px; background: #fffbeb; border: 1px solid #f59e0b; border-radius: 7px; font-size: 11.5px; }}
    .muted {{ color: #94a3b8; }}
    @media print {{
      body {{ padding: 0; background: #fff; font-size: 10px; }}
      .toolbar, .note-inp::placeholder {{ display: none; }}
      .pack-section {{ border: none; padding: 0; margin: 0; }}
      .thumb {{ max-width: 60px; max-height: 40px; }}
      .q-table thead {{ display: table-header-group; }}
    }}
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <h1>📋 КИНОКВИЗ — Таблица всех 120 вопросов (печать A4 альбом + правка прямо в таблице)</h1>
      <div style="font-size:11px;color:#cbd5e1;">Кликай по любому вопросу/ответу, чтобы поправить текст, ставь галочки «Убрать / Перенести» — или жми «Печать / PDF».</div>
    </div>
    <div class="toolbar-btns">
      <a class="btn" href="#pack-6+">6+</a>
      <a class="btn" href="#pack-12+">12+</a>
      <a class="btn" href="#pack-21+">21+</a>
      <a class="btn" href="#pack-35+">35+</a>
      <button class="btn" onclick="window.print()">🖨️ Печать / PDF</button>
      <button class="btn btn-primary" onclick="copyChanges()">📋 Скопировать правки для ИИ</button>
    </div>
  </div>
  {''.join(sections_html)}
  <section class="pack-section">
    <div class="pack-banner"><h2>💡 Запасные идеи из «Киномании»</h2></div>
    <table class="q-table">
      <thead><tr><th>Идея</th><th>Описание</th><th>Куда подойдёт</th><th>Пометка</th></tr></thead>
      <tbody>{spare_rows}</tbody>
    </table>
  </section>
  <script>
    function copyChanges() {{
      const lines = [];
      document.querySelectorAll(".q-row").forEach((row) => {{
        const code = row.getAttribute("data-code");
        const actEl = row.querySelector("input[type='radio']:checked");
        const act = actEl ? actEl.value : "OK";
        const move = row.querySelector(".move-sel").value;
        const note = row.querySelector(".note-inp").value.trim();
        const curQ = row.querySelector(".ed-q").textContent.trim();
        const curA = row.querySelector(".ed-a").textContent.trim();
        const qEdited = curQ !== row.getAttribute("data-orig-q");
        const aEdited = curA !== row.getAttribute("data-orig-a");
        if (act !== "OK" || move || note || qEdited || aEdited) {{
          const parts = [code + " [" + act + "]"];
          if (move) parts.push("Перенести в " + move);
          if (qEdited) parts.push("Новый вопрос: " + curQ);
          if (aEdited) parts.push("Новый ответ: " + curA);
          if (note) parts.push("Заметка: " + note);
          lines.push(parts.join(" | "));
        }}
      }});
      const text = lines.length ? lines.join("\\n") : "Правок пока не отмечено.";
      if (navigator.clipboard && navigator.clipboard.writeText) {{
        navigator.clipboard.writeText(text).then(() => alert("Скопировано (" + lines.length + " шт.):\\n\\n" + text));
      }} else {{
        prompt("Скопируй правки:", text);
      }}
    }}
  </script>
</body>
</html>
"""

    html_out = html_out_path or (ROOT / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.html")
    md_out = md_out_path or (ROOT / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.md")
    html_out.parent.mkdir(parents=True, exist_ok=True)
    html_out.write_text(doc_html, encoding="utf-8")
    if md_out_path is not False:
        md_out.parent.mkdir(parents=True, exist_ok=True)
        md_out.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return html_out, md_out


def export_docx(data: dict, real_map: dict, out_paths: list[Path], pack_order: list[str] | None = None) -> list[Path]:
    from PIL import Image
    from docx import Document
    from docx.enum.section import WD_ORIENT
    from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
    from docx.oxml import OxmlElement, parse_xml
    from docx.oxml.ns import nsdecls, qn
    from docx.shared import Cm, Pt, RGBColor

    def set_cell_bg(cell, hex_col: str) -> None:
        shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_col}"/>')
        cell._tc.get_or_add_tcPr().append(shading)

    def set_repeat_header(row) -> None:
        trPr = row._tr.get_or_add_trPr()
        trPr.append(OxmlElement("w:tblHeader"))

    def set_cant_split(row) -> None:
        trPr = row._tr.get_or_add_trPr()
        trPr.append(OxmlElement("w:cantSplit"))

    def set_table_borders(table) -> None:
        tblPr = table._tbl.tblPr
        borders = parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            '<w:top w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            '<w:left w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            '<w:right w:val="single" w:sz="6" w:space="0" w:color="CBD5E1"/>'
            '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'
            "</w:tblBorders>"
        )
        tblPr.append(borders)

    def raster_to_png_stream(rel_path: str) -> io.BytesIO | None:
        fp = ROOT / rel_path
        if not fp.is_file():
            return None
        try:
            with Image.open(fp) as im:
                im = im.convert("RGB")
                im.thumbnail((220, 150))
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=82)
                buf.seek(0)
                return buf
        except Exception:
            return None

    doc = Document()
    sec = doc.sections[0]
    sec.orientation = WD_ORIENT.LANDSCAPE
    sec.page_width = Cm(29.7)
    sec.page_height = Cm(21.0)
    sec.top_margin = Cm(1.0)
    sec.bottom_margin = Cm(1.0)
    sec.left_margin = Cm(1.0)
    sec.right_margin = Cm(1.0)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Calibri"
    normal_style.font.size = Pt(9.5)

    col_widths = [Cm(1.8), Cm(3.4), Cm(3.1), Cm(8.5), Cm(6.7), Cm(4.2)]
    headers = ["Код / Цена", "Тема и тип", "Визуал", "Вопрос и варианты (можно править)", "Ответ и кинофакт", "Статус / Перенос"]

    pack_order = pack_order or ["6+", "12+", "21+", "35+"]
    pack_hex = {"6+": "0284C7", "12+": "7C3AED", "21+": "BE123C", "35+": "B45309"}

    for idx, pid in enumerate(pack_order):
        if idx > 0:
            doc.add_page_break()
        pack = data["packs"][pid]

        h = doc.add_paragraph()
        h.paragraph_format.space_before = Pt(0)
        h.paragraph_format.space_after = Pt(2)
        run_t = h.add_run(f"КИНОКВИЗ • Группа {pid}: {pack['label']} ({pack['ageRange']})")
        run_t.bold = True
        run_t.font.size = Pt(14)
        run_t.font.color.rgb = RGBColor.from_string(pack_hex[pid])

        sub = doc.add_paragraph()
        sub.paragraph_format.space_before = Pt(0)
        sub.paragraph_format.space_after = Pt(6)
        r_sub = sub.add_run(pack["description"] + "   |   Правьте текст прямо в таблице или отмечайте крестиком на распечатке.")
        r_sub.font.size = Pt(9)
        r_sub.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

        table = doc.add_table(rows=1, cols=6)
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        table.autofit = False
        set_table_borders(table)

        hdr_row = table.rows[0]
        set_repeat_header(hdr_row)
        set_cant_split(hdr_row)
        for ci_h, htext in enumerate(headers):
            cell = hdr_row.cells[ci_h]
            cell.width = col_widths[ci_h]
            set_cell_bg(cell, "0F172A")
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(2)
            p.paragraph_format.space_after = Pt(2)
            r = p.add_run(htext)
            r.bold = True
            r.font.size = Pt(9)
            r.font.color.rgb = RGBColor(0xF8, 0xFA, 0xFC)

        row_idx = 0
        for ci, cat in enumerate(pack["categories"]):
            cat_title = f"{cat.get('icon', '')} {cat['title']}".strip()
            for qi, q in enumerate(cat["questions"]):
                row_idx += 1
                qkey = f"{pid}:{ci}:{qi}"
                slot_code = f"{pid} ({ci},{qi})"
                row = table.add_row()
                set_cant_split(row)
                bg = "F8FAFC" if row_idx % 2 == 0 else "FFFFFF"

                for c_i in range(6):
                    row.cells[c_i].width = col_widths[c_i]
                    row.cells[c_i].vertical_alignment = WD_ALIGN_VERTICAL.TOP
                    set_cell_bg(row.cells[c_i], bg)

                # 0: Code + Points
                p0 = row.cells[0].paragraphs[0]
                p0.paragraph_format.space_before = Pt(2)
                p0.paragraph_format.space_after = Pt(2)
                r_c = p0.add_run(f"{slot_code}\n")
                r_c.bold = True
                r_c.font.size = Pt(9)
                r_pts = p0.add_run(f"{q['points']} б.")
                r_pts.bold = True
                r_pts.font.size = Pt(9)
                r_pts.font.color.rgb = RGBColor(0xB4, 0x53, 0x09)

                # 1: Category + Type
                type_label, html_src, raster = media_summary_and_src(q, qkey, real_map)
                p1 = row.cells[1].paragraphs[0]
                p1.paragraph_format.space_before = Pt(2)
                p1.paragraph_format.space_after = Pt(2)
                r_cat = p1.add_run(f"{cat_title}\n")
                r_cat.bold = True
                r_cat.font.size = Pt(8.5)
                r_typ = p1.add_run(f"[{type_label}]")
                r_typ.font.size = Pt(8.5)
                r_typ.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

                # 2: Visual preview
                p2 = row.cells[2].paragraphs[0]
                p2.paragraph_format.space_before = Pt(2)
                p2.paragraph_format.space_after = Pt(2)
                m = q.get("media") or {}
                if raster:
                    stream = raster_to_png_stream(raster)
                    if stream:
                        p2.add_run().add_picture(stream, width=Cm(2.6))
                    else:
                        p2.add_run(Path(raster).name).font.size = Pt(8)
                elif isinstance(m, dict) and m.get("type") == "quote":
                    rq = p2.add_run(str(m.get("quote", ""))[:80])
                    rq.italic = True
                    rq.font.size = Pt(8)
                elif isinstance(m, dict) and m.get("type") == "rebus":
                    p2.add_run(str(m.get("emojis", ""))).font.size = Pt(10)
                elif html_src:
                    p2.add_run(f"Вектор:\n{Path(html_src).stem}").font.size = Pt(8)
                else:
                    p2.add_run("—").font.size = Pt(8.5)

                # 3: Question + options
                p3 = row.cells[3].paragraphs[0]
                p3.paragraph_format.space_before = Pt(2)
                p3.paragraph_format.space_after = Pt(2)
                r_q = p3.add_run(q["q"])
                r_q.font.size = Pt(9)
                opts = q.get("options") or []
                if opts:
                    r_o = p3.add_run("\nВарианты: " + " | ".join(opts))
                    r_o.italic = True
                    r_o.font.size = Pt(8.5)
                    r_o.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

                # 4: Answer + fact
                p4 = row.cells[4].paragraphs[0]
                p4.paragraph_format.space_before = Pt(2)
                p4.paragraph_format.space_after = Pt(2)
                r_a = p4.add_run(q["a"])
                r_a.bold = True
                r_a.font.size = Pt(9)
                r_a.font.color.rgb = RGBColor(0x16, 0x65, 0x34)
                fact = q.get("fact", "")
                if fact:
                    r_f = p4.add_run(f"\n{fact}")
                    r_f.font.size = Pt(8)
                    r_f.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

                # 5: Action / Move box
                p5 = row.cells[5].paragraphs[0]
                p5.paragraph_format.space_before = Pt(2)
                p5.paragraph_format.space_after = Pt(2)
                r_box = p5.add_run("☐ Оставить   ☐ Убрать\n☐ Сложно\nПеренести в: ______\nЗаметка:")
                r_box.font.size = Pt(8)

        fin = pack.get("finale") or {}
        if fin:
            pf = doc.add_paragraph()
            pf.paragraph_format.space_before = Pt(5)
            rf = pf.add_run(f"🏆 Финал {pid}: {fin.get('q', '')}  →  Ответ: {fin.get('a', '')}")
            rf.bold = True
            rf.font.size = Pt(9.5)

        warmups = data.get("adultWarmupPrompts") if pid in ("21+", "35+") else data.get("warmupPrompts")
        if warmups:
            pw = doc.add_paragraph()
            pw.paragraph_format.space_before = Pt(3)
            rw_h = pw.add_run("⚡ Разминка / Антракт: ")
            rw_h.bold = True
            rw_h.font.size = Pt(8.5)
            rw_b = pw.add_run(" | ".join(f"{w.get('title', '')}: {w.get('text', '')}" for w in warmups))
            rw_b.font.size = Pt(8.5)
            rw_b.font.color.rgb = RGBColor(0x47, 0x55, 0x69)

    if len(pack_order) > 1 or pack_order[0] in ("6+", "12+"):
        doc.add_page_break()
        hs = doc.add_paragraph()
        rs = hs.add_run("💡 Запасные идеи из «Киномании» (если захотите добавить или заменить)")
        rs.bold = True
        rs.font.size = Pt(13)
        for title, desc, rec in SPARE_IDEAS:
            p = doc.add_paragraph(style="List Bullet")
            r1 = p.add_run(f"{title} — ")
            r1.bold = True
            p.add_run(f"{desc} ({rec})")

    saved = []
    for p in out_paths:
        p.parent.mkdir(parents=True, exist_ok=True)
        try:
            doc.save(str(p))
            saved.append(p)
        except PermissionError:
            print(f"Skipped locked (currently open in Word): {p}")
    return saved


def export_all() -> tuple[Path, Path, list[Path]]:
    data, real_map = load_all_data()
    h, m = export_html_and_md(data, real_map)
    docx_targets = [KOCHUYKA_DIR / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.docx"]
    if PORTABLE_DIR.exists():
        docx_targets.append(PORTABLE_DIR / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.docx")
    saved_docx = export_docx(data, real_map, docx_targets)

    # Also export dedicated per-age-group DOCX & HTML files
    per_group_dirs = [KOCHUYKA_DIR / "ПЕЧАТЬ_ВОПРОСЫ_ПО_ГРУППАМ"]
    if PORTABLE_DIR.exists():
        per_group_dirs.append(PORTABLE_DIR / "ПЕЧАТЬ_ВОПРОСЫ_ПО_ГРУППАМ")
    for pid in ("6+", "12+", "21+", "35+"):
        targets = [d / f"ВОПРОСЫ_{pid}.docx" for d in per_group_dirs]
        saved_docx.extend(export_docx(data, real_map, targets, pack_order=[pid]))
        if PORTABLE_DIR.exists():
            export_html_and_md(
                data,
                real_map,
                pack_order=[pid],
                html_out_path=PORTABLE_DIR / "ПЕЧАТЬ_ВОПРОСЫ_ПО_ГРУППАМ" / f"ВОПРОСЫ_{pid}.html",
                md_out_path=PORTABLE_DIR / "ПЕЧАТЬ_ВОПРОСЫ_ПО_ГРУППАМ" / f"ВОПРОСЫ_{pid}.md",
                base_href="../",
            )
    return h, m, saved_docx


if __name__ == "__main__":
    h, m, docx_list = export_all()
    print("Exported:", h.name, m.name, [str(x) for x in docx_list])
