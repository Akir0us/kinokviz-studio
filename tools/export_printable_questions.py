from __future__ import annotations
import html
import json
import subprocess
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
ROOT = TOOLS_DIR.parent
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


def media_preview_html(q: dict, qkey: str, real_map: dict) -> tuple[str, str]:
    m = q.get("media")
    by_path = real_map.get("byPath", {})
    by_rev = real_map.get("byRevealKey", {})
    extra = by_rev.get(qkey, "")

    if not isinstance(m, dict) or not m.get("type"):
        if extra:
            return "Только на ответе (кадр)", f'<img class="thumb" src="{html.escape(extra)}" alt="Кадр на ответе" />'
        return "Текст (без медиа)", '<div class="thumb-placeholder">Текстовый вопрос</div>'

    t = m.get("type")
    if t == "quote":
        txt = html.escape(m.get("quote", ""))
        img = f'<img class="thumb" src="{html.escape(extra)}" alt="Кадр" />' if extra else ""
        return "Цитата", f'<div class="quote-mini">{txt}</div>{img}'
    if t == "rebus":
        emo = html.escape(m.get("emojis", ""))
        img = f'<img class="thumb" src="{html.escape(extra)}" alt="Кадр" />' if extra else ""
        return "Эмоджи-ребус", f'<div class="rebus-mini">{emo}</div>{img}'

    src = m.get("src", "")
    real_src = by_path.get(src, "")
    active_src = real_src or src
    kind_labels = {
        "gif": "GIF-анимация" + (" (+ реал-кадр)" if real_src else ""),
        "silhouette": "Тень / Силуэт" + (" (+ реал-кадр)" if real_map.get("byPath", {}).get(m.get("revealSrc", "")) else ""),
        "image": "Картинка" + (" (+ реал-кадр)" if real_src else ""),
    }
    label = kind_labels.get(t, t)
    imgs = f'<img class="thumb" src="{html.escape(src)}" alt="Медиа" />'
    if real_src and real_src != src:
        imgs += f'<img class="thumb" src="{html.escape(real_src)}" alt="Реал-кадр" title="Домашний реал-кадр" />'
    if m.get("revealSrc"):
        rev_real = by_path.get(m["revealSrc"], "")
        rev = rev_real or m["revealSrc"]
        imgs += f'<img class="thumb" src="{html.escape(rev)}" alt="Ответ-кадр" title="На раскрытии ответа" />'
    return label, f'<div class="thumb-row">{imgs}</div>'


SPARE_IDEAS = [
    ("Волк — «Щас спою!» («Жил-был пёс»)", "Узнать героя по легендарной фразе / тени (силуэт wolf_song уже нарисован в assets/media/sil_wolf_song_q.svg)", "Рекомендация: в 6+ или 35+"),
    ("«Мадагаскар» (Алекс, Марти, Мелман, Глория)", "Назвать всю четвёрку главных героев за 20 секунд (из «Киномании»)", "Рекомендация: в 6+"),
    ("Блиц «Мультфильмы с цифрами в названии»", "Назвать за 30 секунд минимум 5 мультфильмов с цифрой в названии (Трое из Простоквашино, 101 далматинец, Головоломка 2...)", "Рекомендация: в 6+ (400/500) или 12+"),
    ("«Босс-молокосос» / «Гринч»", "Угадать мультфильм по кадру или ребусу (можно поставить вместо сложных позиций в 6+ / 12+)", "Рекомендация: в 6+ или 12+"),
]


def export_all() -> tuple[Path, Path]:
    data, real_map = load_all_data()
    pack_order = ["6+", "12+", "21+", "35+"]

    sections_html = []
    md_lines = [
        "# КИНОКВИЗ — Полный список вопросов для редакции и переноса",
        "",
        "> Распечатай или открой HTML-версию `ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.html` (она с картинками и галочками).",
        "> Формат кода вопроса: `Пакет (Категория, Вопрос)` — например `12+ (1,3)`. Назови эти коды, чтобы перенести/заменить любые слоты!",
        "",
    ]

    for pid in pack_order:
        pack = data["packs"][pid]
        md_lines.append(f"## Возрастная группа {pid}: {pack['label']} ({pack['ageRange']})")
        md_lines.append("")

        blocks = []
        for ci, cat in enumerate(pack["categories"]):
            md_lines.append(f"### Категория {ci + 1}: {cat.get('icon', '')} {cat['title']}")
            rows_html = []
            for qi, q in enumerate(cat["questions"]):
                qkey = f"{pid}:{ci}:{qi}"
                mtype, mhtml = media_preview_html(q, qkey, real_map)
                opts = q.get("options") or []
                opts_html = (
                    "<div class='opts'><b>Варианты:</b> " + " | ".join(html.escape(o) for o in opts) + "</div>"
                    if opts else ""
                )
                fact = q.get("fact", "")
                fact_html = f"<div class='fact'><b>Факт:</b> {html.escape(fact)}</div>" if fact else ""
                slot_code = f"{pid} ({ci},{qi})"
                rows_html.append(f"""
                <article class="q-card" data-code="{html.escape(slot_code)}">
                  <div class="q-head">
                    <span class="q-code">{html.escape(slot_code)} • {q['points']} б.</span>
                    <span class="q-media-badge">{html.escape(mtype)}</span>
                    <div class="q-actions">
                      <label><input type="radio" name="act-{html.escape(qkey)}" value="OK" checked /> ✅ Оставить</label>
                      <label><input type="radio" name="act-{html.escape(qkey)}" value="DROP" /> ❌ Убрать</label>
                      <label><input type="radio" name="act-{html.escape(qkey)}" value="HARD" /> 🤯 Сложно</label>
                      <label>Перенести в:
                        <select class="move-sel">
                          <option value="">—</option>
                          <option value="6+">6+</option>
                          <option value="12+">12+</option>
                          <option value="21+">21+</option>
                          <option value="35+">35+</option>
                        </select>
                      </label>
                    </div>
                  </div>
                  <div class="q-body">
                    <div class="q-main">
                      <div class="q-text">{html.escape(q['q'])}</div>
                      {opts_html}
                      <div class="q-ans"><b>Ответ:</b> {html.escape(q['a'])}</div>
                      {fact_html}
                      <input class="note-inp" type="text" placeholder="Пометка карандашом / на что заменить..." />
                    </div>
                    <div class="q-media-col">{mhtml}</div>
                  </div>
                </article>""")

                md_lines.append(f"- [ ] `{slot_code}` **[{q['points']} б.]** ({mtype}) — {q['q']}")
                md_lines.append(f"  - Ответ: **{q['a']}**" + (f" | Варианты: {', '.join(opts)}" if opts else ""))
                if fact:
                    md_lines.append(f"  - Факт: {fact}")
            blocks.append(f"""
            <div class="cat-block">
              <h3>{html.escape(cat.get('icon', ''))} {html.escape(cat['title'])}</h3>
              {''.join(rows_html)}
            </div>""")
            md_lines.append("")

        fin = pack.get("finale") or {}
        fin_html = ""
        if fin:
            fin_html = f"""
            <div class="finale-box">
              <b>🏆 Финал группы {html.escape(pid)}:</b> {html.escape(fin.get('q', ''))}<br/>
              <b>Ответ:</b> {html.escape(fin.get('a', ''))}
            </div>"""
            md_lines.append(f"**🏆 Финал ({pid}):** {fin.get('q', '')} -> **{fin.get('a', '')}**\n")

        sections_html.append(f"""
        <section class="pack-section" id="pack-{html.escape(pid)}">
          <header class="pack-header">
            <h2>{html.escape(pid)} — {html.escape(pack['label'])} ({html.escape(pack['ageRange'])})</h2>
            <p>{html.escape(pack['description'])}</p>
          </header>
          {''.join(blocks)}
          {fin_html}
        </section>""")

    spare_cards = "".join(
        f"<li><b>{html.escape(t)}</b> — {html.escape(d)} <i>({html.escape(r)})</i></li>"
        for t, d, r in SPARE_IDEAS
    )
    md_lines.append("## Запасные идеи (можно перенести в любую группу)")
    for t, d, r in SPARE_IDEAS:
        md_lines.append(f"- [ ] **{t}** — {d} ({r})")

    full_html = f"""<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <title>КИНОКВИЗ — Лист редакции и печати вопросов</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{ font-family: "Segoe UI", Arial, sans-serif; margin: 0; padding: 18px 24px 60px; color: #111827; background: #f8fafc; font-size: 13px; }}
    .toolbar {{ position: sticky; top: 0; z-index: 20; background: #0f172a; color: #f8fafc; padding: 12px 16px; border-radius: 12px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; margin-bottom: 18px; box-shadow: 0 8px 24px rgba(15,23,42,0.22); }}
    .toolbar h1 {{ margin: 0; font-size: 17px; color: #fbbf24; }}
    .toolbar-btns {{ display: flex; flex-wrap: wrap; gap: 8px; }}
    .btn {{ padding: 7px 12px; border-radius: 8px; border: 1px solid #475569; background: #1e293b; color: #fff; font-weight: 700; cursor: pointer; text-decoration: none; font-size: 12px; }}
    .btn-primary {{ background: #f59e0b; color: #111827; border-color: #fbbf24; }}
    .pack-section {{ background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 16px 20px; margin-bottom: 24px; page-break-after: always; }}
    .pack-header {{ border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; }}
    .pack-header h2 {{ margin: 0 0 4px; font-size: 20px; }}
    .pack-header p {{ margin: 0; color: #475569; }}
    .cat-block {{ margin-bottom: 14px; }}
    .cat-block h3 {{ margin: 12px 0 8px; padding: 5px 10px; background: #e2e8f0; border-radius: 8px; font-size: 14px; }}
    .q-card {{ border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; margin-bottom: 8px; break-inside: avoid; background: #ffffff; }}
    .q-head {{ display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px dashed #e2e8f0; padding-bottom: 5px; margin-bottom: 6px; }}
    .q-code {{ font-weight: 800; color: #0f172a; background: #fef3c7; padding: 2px 8px; border-radius: 6px; }}
    .q-media-badge {{ font-size: 11px; font-weight: 700; color: #1d4ed8; background: #dbeafe; padding: 2px 8px; border-radius: 6px; }}
    .q-actions {{ display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 12px; }}
    .q-actions select {{ font-size: 12px; padding: 1px 4px; }}
    .q-body {{ display: grid; grid-template-columns: 1fr 220px; gap: 12px; align-items: start; }}
    .q-text {{ font-weight: 700; margin-bottom: 4px; }}
    .opts {{ color: #334155; font-size: 12px; margin-bottom: 3px; }}
    .q-ans {{ color: #166534; margin-bottom: 3px; }}
    .fact {{ color: #475569; font-size: 12px; }}
    .note-inp {{ width: 100%; margin-top: 6px; padding: 4px 8px; border: 1px dashed #94a3b8; border-radius: 6px; font-size: 12px; }}
    .q-media-col {{ display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }}
    .thumb-row {{ display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }}
    .thumb {{ max-width: 104px; max-height: 68px; object-fit: contain; border-radius: 6px; border: 1px solid #cbd5e1; background: #0f172a; }}
    .thumb-placeholder {{ font-size: 11px; color: #64748b; border: 1px dashed #cbd5e1; padding: 8px 10px; border-radius: 6px; }}
    .quote-mini, .rebus-mini {{ font-size: 11px; background: #f1f5f9; padding: 6px 8px; border-radius: 6px; border: 1px solid #cbd5e1; max-width: 215px; }}
    .finale-box {{ margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: #fffbeb; border: 1px solid #f59e0b; }}
    .spare-box {{ background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 16px 20px; }}
    @media print {{
      body {{ padding: 0; background: #fff; font-size: 11px; }}
      .toolbar, .note-inp::placeholder {{ display: none; }}
      .pack-section {{ border: none; padding: 0; margin: 0; }}
      .q-body {{ grid-template-columns: 1fr 165px; }}
      .thumb {{ max-width: 78px; max-height: 52px; }}
    }}
  </style>
</head>
<body>
  <div class="toolbar">
    <div>
      <h1>📋 КИНОКВИЗ — Лист редакции (120 вопросов • 6+ / 12+ / 21+ / 35+)</h1>
      <div style="font-size:12px;color:#cbd5e1;">Можно распечатать (Ctrl+P) для ручных пометок ИЛИ отметить галочками на экране и скопировать готовый список правок!</div>
    </div>
    <div class="toolbar-btns">
      <a class="btn" href="#pack-6+">6+</a>
      <a class="btn" href="#pack-12+">12+</a>
      <a class="btn" href="#pack-21+">21+</a>
      <a class="btn" href="#pack-35+">35+</a>
      <button class="btn" onclick="window.print()">🖨️ Печать / PDF (A4)</button>
      <button class="btn btn-primary" onclick="copyChanges()">📋 Скопировать правки для ИИ</button>
    </div>
  </div>

  {''.join(sections_html)}

  <section class="spare-box">
    <h2>💡 Запасные ходы из «Киномании» (если захотите добавить или заменить)</h2>
    <ul>{spare_cards}</ul>
  </section>

  <script>
    function copyChanges() {{
      const lines = [];
      document.querySelectorAll(".q-card").forEach((card) => {{
        const code = card.getAttribute("data-code");
        const actEl = card.querySelector("input[type='radio']:checked");
        const act = actEl ? actEl.value : "OK";
        const move = card.querySelector(".move-sel").value;
        const note = card.querySelector(".note-inp").value.trim();
        if (act !== "OK" || move || note) {{
          const qTxt = card.querySelector(".q-text").textContent.slice(0, 70);
          const parts = [code + " [" + act + "]"];
          if (move) parts.push("Перенести в " + move);
          if (note) parts.push("Заметка: " + note);
          parts.push("— " + qTxt);
          lines.push(parts.join(" | "));
        }}
      }});
      const text = lines.length ? lines.join("\\n") : "Пока нет отмеченных правок (все вопросы стоят как «Оставить»).";
      if (navigator.clipboard && navigator.clipboard.writeText) {{
        navigator.clipboard.writeText(text).then(() => alert("Скопировано в буфер (" + lines.length + " шт.):\\n\\n" + text));
      }} else {{
        prompt("Скопируй этот список правок:", text);
      }}
    }}
  </script>
</body>
</html>
"""

    html_out = ROOT / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.html"
    md_out = ROOT / "ВОПРОСЫ_ДЛЯ_РЕДАКЦИИ.md"
    html_out.write_text(full_html, encoding="utf-8")
    md_out.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return html_out, md_out


if __name__ == "__main__":
    h, m = export_all()
    print("Exported:", h.name, "and", m.name)
