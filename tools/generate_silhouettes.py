from __future__ import annotations
from pathlib import Path
from html import escape


def wrap_silhouette_svg(title: str, bg_accent: str, shadow_shapes: str, reveal_shapes: str, is_answer: bool) -> str:
    if not is_answer:
        stage = (
            '<defs>'
            '<radialGradient id="spot" cx="50%" cy="46%" r="54%">'
            f'<stop offset="0%" stop-color="{bg_accent}" stop-opacity="0.52"/>'
            '<stop offset="68%" stop-color="#0d172e" stop-opacity="0.92"/>'
            '<stop offset="100%" stop-color="#050814"/>'
            '</radialGradient>'
            '<filter id="rim"><feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="#fbbf24" flood-opacity="0.6"/></filter>'
            '</defs>'
            '<rect width="640" height="360" rx="18" fill="url(#spot)"/>'
            '<ellipse cx="320" cy="316" rx="220" ry="24" fill="#000" opacity="0.5"/>'
            f'<g filter="url(#rim)" fill="#060912" stroke="{bg_accent}" stroke-width="2.5">{shadow_shapes}</g>'
        )
    else:
        stage = (
            '<defs>'
            '<radialGradient id="spotA" cx="50%" cy="45%" r="58%">'
            f'<stop offset="0%" stop-color="{bg_accent}" stop-opacity="0.72"/>'
            '<stop offset="72%" stop-color="#111d3a" stop-opacity="0.96"/>'
            '<stop offset="100%" stop-color="#060b18"/>'
            '</radialGradient>'
            '</defs>'
            '<rect width="640" height="360" rx="18" fill="url(#spotA)"/>'
            '<ellipse cx="320" cy="316" rx="230" ry="26" fill="rgba(251,191,36,0.22)"/>'
            f'<g>{reveal_shapes}</g>'
            '<rect x="120" y="302" width="400" height="44" rx="14" fill="rgba(6,11,24,0.92)" stroke="#fbbf24" stroke-width="2"/>'
            f'<text x="320" y="330" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="21" font-weight="900" fill="#fef08a">{escape(title)}</text>'
        )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">{stage}</svg>'


CHARACTERS: list[tuple[str, str, str, str, str]] = [
    (
        "cheburashka",
        "ЧЕБУРАШКА",
        "#fbbf24",
        '<circle cx="212" cy="145" r="64"/><circle cx="428" cy="145" r="64"/><circle cx="320" cy="145" r="76"/><ellipse cx="320" cy="252" rx="56" ry="62"/><ellipse cx="288" cy="306" rx="26" ry="15"/><ellipse cx="352" cy="306" rx="26" ry="15"/>',
        '<circle cx="212" cy="145" r="64" fill="#6b3e26"/><circle cx="212" cy="145" r="46" fill="#d6a57a"/>'
        '<circle cx="428" cy="145" r="64" fill="#6b3e26"/><circle cx="428" cy="145" r="46" fill="#d6a57a"/>'
        '<ellipse cx="320" cy="248" rx="56" ry="62" fill="#6b3e26"/><ellipse cx="320" cy="252" rx="34" ry="42" fill="#f3d5b5"/>'
        '<circle cx="320" cy="145" r="74" fill="#6b3e26"/><ellipse cx="320" cy="154" rx="56" ry="52" fill="#f3d5b5"/>'
        '<circle cx="294" cy="140" r="14" fill="#1e293b"/><circle cx="346" cy="140" r="14" fill="#1e293b"/>'
        '<circle cx="290" cy="135" r="4" fill="#fff"/><circle cx="342" cy="135" r="4" fill="#fff"/>'
        '<path d="M298 176 Q320 194 342 176" fill="none" stroke="#5c2d16" stroke-width="5" stroke-linecap="round"/>'
        '<circle cx="242" cy="285" r="24" fill="#f97316"/>'
    ),
    (
        "shrek",
        "ШРЕК",
        "#4ade80",
        '<g transform="translate(0,16)">'
        '<path d="M196 106 Q168 92 152 78 Q144 68 154 62 Q166 58 174 72 Q188 86 212 96 Z"/>'
        '<path d="M324 106 Q352 92 368 78 Q376 68 366 62 Q354 58 346 72 Q332 86 308 96 Z"/>'
        '<ellipse cx="156" cy="70" rx="14" ry="11" transform="rotate(-48 156 70)"/>'
        '<ellipse cx="364" cy="70" rx="14" ry="11" transform="rotate(48 364 70)"/>'
        '<path d="M210 116 Q210 64 260 64 Q310 64 310 116 Q312 158 292 174 L334 190 Q368 206 364 304 L156 304 Q152 206 186 190 L228 174 Q208 158 210 116 Z"/>'
        '<path d="M446 168 L434 114 L452 114 L466 160 L480 114 L498 114 L484 168 Q512 178 522 200 Q502 214 480 214 L478 242 Q504 248 510 304 L424 304 Q428 248 450 238 L448 210 Q426 200 446 168 Z"/>'
        '</g>',
        '<g transform="translate(0,16)">'
        '<path d="M196 106 Q168 92 152 78 Q144 68 154 62 Q166 58 174 72 Q188 86 212 96 Z" fill="#65a30d"/>'
        '<path d="M324 106 Q352 92 368 78 Q376 68 366 62 Q354 58 346 72 Q332 86 308 96 Z" fill="#65a30d"/>'
        '<ellipse cx="156" cy="70" rx="14" ry="11" transform="rotate(-48 156 70)" fill="#84cc16"/>'
        '<ellipse cx="364" cy="70" rx="14" ry="11" transform="rotate(48 364 70)" fill="#84cc16"/>'
        '<path d="M156 304 Q152 206 186 190 L228 174 L292 174 L334 190 Q368 206 364 304 Z" fill="#e7dec8"/>'
        '<path d="M196 186 L240 186 L242 304 L194 304 Z" fill="#5c3a21"/><path d="M280 186 L324 186 L326 304 L278 304 Z" fill="#5c3a21"/>'
        '<ellipse cx="260" cy="122" rx="52" ry="56" fill="#84cc16"/>'
        '<circle cx="240" cy="112" r="9" fill="#fff"/><circle cx="280" cy="112" r="9" fill="#fff"/>'
        '<circle cx="240" cy="112" r="4.5" fill="#422006"/><circle cx="280" cy="112" r="4.5" fill="#422006"/>'
        '<ellipse cx="260" cy="130" rx="14" ry="10" fill="#65a30d"/><path d="M236 150 Q260 166 284 150" fill="none" stroke="#365314" stroke-width="5"/>'
        '<path d="M446 168 L434 114 L452 114 L466 160 L480 114 L498 114 L484 168 Q512 178 522 200 Q502 214 480 214 L478 242 Q504 248 510 304 L424 304 Q428 248 450 238 L448 210 Q426 200 446 168 Z" fill="#94a3b8"/>'
        '</g>'
    ),
    (
        "mickey",
        "МИККИ МАУС",
        "#f43f5e",
        '<circle cx="235" cy="94" r="52"/><circle cx="405" cy="94" r="52"/><circle cx="320" cy="158" r="68"/><ellipse cx="320" cy="252" rx="44" ry="48"/><ellipse cx="272" cy="306" rx="34" ry="16"/><ellipse cx="368" cy="306" rx="34" ry="16"/>',
        '<circle cx="235" cy="94" r="52" fill="#0f172a"/><circle cx="405" cy="94" r="52" fill="#0f172a"/><circle cx="320" cy="158" r="68" fill="#0f172a"/>'
        '<ellipse cx="320" cy="176" rx="48" ry="38" fill="#fed7aa"/><ellipse cx="300" cy="146" rx="12" ry="20" fill="#fff"/><ellipse cx="340" cy="146" rx="12" ry="20" fill="#fff"/>'
        '<circle cx="302" cy="152" r="6" fill="#000"/><circle cx="338" cy="152" r="6" fill="#000"/><ellipse cx="320" cy="176" rx="14" ry="10" fill="#000"/>'
        '<rect x="276" y="232" width="88" height="58" rx="22" fill="#ef4444"/><ellipse cx="304" cy="260" rx="8" ry="12" fill="#fff"/><ellipse cx="336" cy="260" rx="8" ry="12" fill="#fff"/>'
        '<ellipse cx="272" cy="304" rx="34" ry="15" fill="#facc15"/><ellipse cx="368" cy="304" rx="34" ry="15" fill="#facc15"/>'
    ),
    (
        "krosh",
        "КРОШ (СМЕШАРИКИ)",
        "#38bdf8",
        '<ellipse cx="278" cy="92" rx="22" ry="72" transform="rotate(-14 278 92)"/><ellipse cx="362" cy="92" rx="22" ry="72" transform="rotate(14 362 92)"/><circle cx="320" cy="206" r="88"/><ellipse cx="282" cy="302" rx="26" ry="14"/><ellipse cx="358" cy="302" rx="26" ry="14"/>',
        '<ellipse cx="278" cy="92" rx="22" ry="72" transform="rotate(-14 278 92)" fill="#38bdf8"/><ellipse cx="362" cy="92" rx="22" ry="72" transform="rotate(14 362 92)" fill="#38bdf8"/>'
        '<circle cx="320" cy="206" r="88" fill="#38bdf8"/><ellipse cx="294" cy="186" rx="16" ry="22" fill="#fff"/><ellipse cx="346" cy="186" rx="16" ry="22" fill="#fff"/>'
        '<circle cx="298" cy="188" r="7" fill="#0f172a"/><circle cx="342" cy="188" r="7" fill="#0f172a"/><circle cx="320" cy="208" r="10" fill="#fb7185"/>'
        '<path d="M286 226 Q320 258 354 226" fill="none" stroke="#0c4a6e" stroke-width="5"/><rect x="306" y="236" width="12" height="14" rx="3" fill="#fff"/><rect x="322" y="236" width="12" height="14" rx="3" fill="#fff"/>'
        '<ellipse cx="282" cy="302" rx="26" ry="14" fill="#0284c7"/><ellipse cx="358" cy="302" rx="26" ry="14" fill="#0284c7"/>'
    ),
    (
        "winnie_balloon",
        "ВИННИ-ПУХ",
        "#fbbf24",
        '<circle cx="430" cy="92" r="56"/><line x1="418" y1="148" x2="368" y2="232" stroke="#fbbf24" stroke-width="4"/><circle cx="244" cy="144" r="20"/><circle cx="316" cy="144" r="20"/><circle cx="280" cy="184" r="48"/><ellipse cx="280" cy="260" rx="52" ry="52"/>',
        '<circle cx="430" cy="92" r="56" fill="#38bdf8" stroke="#bae6fd" stroke-width="4"/><line x1="418" y1="148" x2="368" y2="232" stroke="#fde68a" stroke-width="3"/>'
        '<circle cx="244" cy="144" r="20" fill="#b45309"/><circle cx="316" cy="144" r="20" fill="#b45309"/><circle cx="280" cy="184" r="48" fill="#d97706"/>'
        '<ellipse cx="280" cy="260" rx="52" ry="52" fill="#b45309"/><ellipse cx="280" cy="264" rx="34" ry="38" fill="#f59e0b"/>'
        '<circle cx="264" cy="174" r="6" fill="#1e293b"/><circle cx="296" cy="174" r="6" fill="#1e293b"/><ellipse cx="280" cy="190" rx="10" ry="7" fill="#1e293b"/>'
        '<path d="M326 236 L372 228" stroke="#d97706" stroke-width="16" stroke-linecap="round"/>'
    ),
    (
        "harry_potter",
        "ГАРРИ ПОТТЕР",
        "#f59e0b",
        '<path d="M142 258 L54 238 L76 254 L46 266 L76 276 L56 292 L144 268 Z"/>'
        '<line x1="140" y1="262" x2="456" y2="176" stroke="#fbbf24" stroke-width="9" stroke-linecap="round"/>'
        '<path d="M286 130 Q222 140 146 196 Q178 214 214 210 Q256 202 290 186 Z"/>'
        '<path d="M282 126 Q230 106 172 120 Q200 132 182 142 Q232 130 280 140 Z"/>'
        '<path d="M282 128 Q314 120 340 142 L316 200 L272 194 Z"/>'
        '<path d="M276 192 L248 242 L268 278 L244 292 L222 284 L236 244 L256 196 Z"/>'
        '<path d="M318 144 L366 192 L354 200 L308 154 Z"/>'
        '<path d="M324 130 L416 114 L418 126 L330 144 Z"/>'
        '<path d="M288 94 Q282 60 314 56 L326 44 L334 60 L350 54 L346 74 Q362 82 354 104 Q346 124 322 124 Q294 122 288 94 Z"/>'
        '<circle cx="466" cy="104" r="10"/><path d="M460 96 Q440 68 416 78 Q434 94 456 102 Z"/><path d="M472 96 Q494 68 518 78 Q498 94 476 102 Z"/>',
        '<path d="M142 258 L54 238 L76 254 L46 266 L76 276 L56 292 L144 268 Z" fill="#b45309" stroke="#f59e0b" stroke-width="2"/>'
        '<line x1="140" y1="262" x2="456" y2="176" stroke="#78350f" stroke-width="9" stroke-linecap="round"/>'
        '<path d="M286 130 Q222 140 146 196 Q178 214 214 210 Q256 202 290 186 Z" fill="#1e293b" stroke="#475569" stroke-width="2"/>'
        '<path d="M282 128 Q314 120 340 142 L316 200 L272 194 Z" fill="#7f1d1d"/>'
        '<path d="M276 192 L248 242 L268 278 L244 292 L222 284 L236 244 L256 196 Z" fill="#334155"/>'
        '<path d="M282 126 Q230 106 172 120 Q200 132 182 142 Q232 130 280 140 Z" fill="#dc2626"/>'
        '<path d="M236 122 L248 122 L244 134 L232 134 Z" fill="#facc15"/><path d="M206 120 L218 120 L214 132 L202 132 Z" fill="#facc15"/>'
        '<path d="M318 144 L366 192 L354 200 L308 154 Z" fill="#7f1d1d"/><path d="M324 130 L416 114 L418 126 L330 144 Z" fill="#7f1d1d"/>'
        '<circle cx="322" cy="95" r="27" fill="#fed7aa"/>'
        '<path d="M288 94 Q282 60 314 56 L326 44 L334 60 L350 54 L346 74 Q362 82 354 100 Q332 76 294 94 Z" fill="#1c1917"/>'
        '<circle cx="315" cy="96" r="8" fill="none" stroke="#0f172a" stroke-width="2.5"/><circle cx="335" cy="96" r="8" fill="none" stroke="#0f172a" stroke-width="2.5"/>'
        '<line x1="323" y1="96" x2="327" y2="96" stroke="#0f172a" stroke-width="2.5"/>'
        '<path d="M326 78 L322 86 L328 86 L324 93" fill="none" stroke="#facc15" stroke-width="2.5"/>'
        '<circle cx="466" cy="104" r="10" fill="#fbbf24" stroke="#fef08a" stroke-width="2"/>'
        '<path d="M460 96 Q440 68 416 78 Q434 94 456 102 Z" fill="#f8fafc"/><path d="M472 96 Q494 68 518 78 Q498 94 476 102 Z" fill="#f8fafc"/>'
    ),
    (
        "yoda",
        "МАСТЕР ЙОДА",
        "#4ade80",
        '<polygon points="256,144 128,118 248,176"/><polygon points="384,144 512,118 392,176"/><circle cx="320" cy="152" r="56"/><path d="M244 210 Q320 190 396 210 L414 316 L226 316 Z"/><line x1="430" y1="210" x2="444" y2="318" stroke="#4ade80" stroke-width="10"/>',
        '<polygon points="256,144 128,118 248,176" fill="#65a30d"/><polygon points="384,144 512,118 392,176" fill="#65a30d"/>'
        '<path d="M244 210 Q320 190 396 210 L414 316 L226 316 Z" fill="#d6c7a9"/><path d="M276 208 L320 272 L364 208 Z" fill="#854d0e"/>'
        '<circle cx="320" cy="152" r="56" fill="#84cc16"/><circle cx="298" cy="144" r="9" fill="#0f172a"/><circle cx="342" cy="144" r="9" fill="#0f172a"/>'
        '<line x1="430" y1="205" x2="444" y2="318" stroke="#78350f" stroke-width="10"/><line x1="196" y1="265" x2="196" y2="95" stroke="#22c55e" stroke-width="10" stroke-linecap="round"/>'
    ),
    (
        "darth_vader",
        "ДАРТ ВЕЙДЕР",
        "#f43f5e",
        '<path d="M164 318 Q174 224 252 206 L272 192 Q238 190 226 172 L248 134 Q256 64 320 64 Q384 64 392 134 L414 172 Q402 190 368 192 L388 206 Q456 222 468 318 Z"/>'
        '<rect x="448" y="218" width="18" height="46" rx="4" transform="rotate(28 457 241)"/>'
        '<line x1="468" y1="218" x2="544" y2="72" stroke="#f43f5e" stroke-width="11" stroke-linecap="round"/>',
        '<path d="M164 318 Q174 224 252 206 L388 206 Q456 222 468 318 Z" fill="#0f172a"/>'
        '<rect x="290" y="232" width="60" height="54" rx="8" fill="#1e293b" stroke="#64748b" stroke-width="2"/>'
        '<rect x="300" y="242" width="14" height="14" fill="#ef4444"/><rect x="324" y="242" width="14" height="14" fill="#38bdf8"/>'
        '<path d="M226 172 L248 134 Q256 64 320 64 Q384 64 392 134 L414 172 Q368 196 320 196 Q272 196 226 172 Z" fill="#1e293b" stroke="#475569" stroke-width="3"/>'
        '<path d="M254 128 Q320 112 386 128" fill="none" stroke="#64748b" stroke-width="4"/>'
        '<polygon points="282,130 310,138 292,150" fill="#020617"/><polygon points="358,130 330,138 348,150" fill="#020617"/>'
        '<polygon points="320,148 290,192 350,192" fill="#334155"/><rect x="448" y="218" width="18" height="46" rx="4" transform="rotate(28 457 241)" fill="#94a3b8"/>'
        '<line x1="468" y1="218" x2="544" y2="72" stroke="#ef4444" stroke-width="10" stroke-linecap="round"/>'
    ),
]


CHARACTERS.extend([
    (
        "naruto",
        "НАРУТО УЗУМАКИ",
        "#f97316",
        '<polygon points="260,115 232,74 282,92 296,54 320,86 350,52 360,92 406,74 378,116"/><circle cx="320" cy="142" r="46"/><path d="M270 190 L370 190 L398 315 L242 315 Z"/><path d="M258 118 Q186 120 144 92 L152 108 Q195 130 258 128 Z"/>',
        '<path d="M258 118 Q186 120 144 92 L152 108 Q195 130 258 128 Z" fill="#1d4ed8"/>'
        '<path d="M270 190 L370 190 L398 315 L242 315 Z" fill="#f97316"/><path d="M294 190 L346 190 L346 250 L294 250 Z" fill="#1e293b"/>'
        '<circle cx="320" cy="142" r="46" fill="#fed7aa"/><polygon points="260,115 232,74 282,92 296,54 320,86 350,52 360,92 406,74 378,116" fill="#facc15"/>'
        '<rect x="272" y="102" width="96" height="22" rx="4" fill="#1d4ed8"/><rect x="296" y="105" width="48" height="16" rx="3" fill="#cbd5e1"/>'
        '<circle cx="300" cy="142" r="6" fill="#2563eb"/><circle cx="340" cy="142" r="6" fill="#2563eb"/><path d="M302 168 Q320 180 338 168" fill="none" stroke="#7c2d12" stroke-width="4"/>'
    ),
    (
        "totoro",
        "МОЙ СОСЕД ТОТОРО",
        "#94a3b8",
        '<g transform="translate(0,14) scale(0.92)" style="transform-origin:320px 300px">'
        '<path d="M250 112 L240 46 L278 96 Q300 90 320 90 Q340 90 362 96 L400 46 L390 112 Q424 148 430 212 Q434 294 378 308 L368 318 L342 318 L338 310 Q320 312 302 310 L298 318 L272 318 L262 308 Q206 294 210 212 Q216 148 250 112 Z"/>'
        '<path d="M318 90 L318 70 Q332 60 344 74 Q332 86 318 78" stroke="#94a3b8" stroke-width="3"/>'
        '<line x1="226" y1="136" x2="176" y2="128" stroke="#94a3b8" stroke-width="4"/><line x1="224" y1="148" x2="170" y2="148" stroke="#94a3b8" stroke-width="4"/><line x1="226" y1="160" x2="178" y2="168" stroke="#94a3b8" stroke-width="4"/>'
        '<line x1="414" y1="136" x2="464" y2="128" stroke="#94a3b8" stroke-width="4"/><line x1="416" y1="148" x2="470" y2="148" stroke="#94a3b8" stroke-width="4"/><line x1="414" y1="160" x2="462" y2="168" stroke="#94a3b8" stroke-width="4"/>'
        '<path d="M460 156 Q518 118 576 156 Z"/><line x1="518" y1="132" x2="518" y2="254" stroke="#94a3b8" stroke-width="5"/>'
        '<circle cx="496" cy="212" r="14"/><path d="M484 228 L508 228 L516 286 L476 286 Z"/><rect x="486" y="286" width="8" height="28"/><rect x="498" y="286" width="8" height="28"/>'
        '</g>',
        '<path d="M250 112 L240 46 L278 96 Q300 90 320 90 Q340 90 362 96 L400 46 L390 112 Q424 148 430 212 Q434 294 378 308 L262 308 Q206 294 210 212 Q216 148 250 112 Z" fill="#64748b"/>'
        '<ellipse cx="320" cy="236" rx="84" ry="68" fill="#fef3c7"/>'
        '<path d="M318 90 L318 70 Q334 58 346 74 Q332 88 318 78 Z" fill="#4ade80"/>'
        '<path d="M278 214 Q290 202 302 214 M308 214 Q320 202 332 214 M338 214 Q350 202 362 214" fill="none" stroke="#64748b" stroke-width="5"/>'
        '<circle cx="282" cy="134" r="11" fill="#fff"/><circle cx="358" cy="134" r="11" fill="#fff"/><circle cx="282" cy="134" r="5" fill="#0f172a"/><circle cx="358" cy="134" r="5" fill="#0f172a"/>'
        '<path d="M460 156 Q518 118 576 156 Z" fill="#ef4444"/><line x1="518" y1="132" x2="518" y2="254" stroke="#cbd5e1" stroke-width="5"/>'
    ),
    (
        "sherlock",
        "ШЕРЛОК ХОЛМС",
        "#fbbf24",
        '<path d="M242 104 Q306 50 370 104 L394 114 L222 114 Z"/><circle cx="305" cy="146" r="46"/><path d="M246 196 Q305 186 364 196 L390 315 L220 315 Z"/><path d="M342 162 Q382 184 398 158 L412 164 Q392 198 340 168 Z"/><circle cx="436" cy="216" r="34" fill="none" stroke="#fbbf24" stroke-width="8"/><line x1="412" y1="240" x2="386" y2="280" stroke="#fbbf24" stroke-width="10"/>',
        '<path d="M246 196 Q305 186 364 196 L390 315 L220 315 Z" fill="#475569"/><path d="M242 104 Q306 50 370 104 L394 114 L222 114 Z" fill="#78350f"/>'
        '<circle cx="305" cy="146" r="46" fill="#fed7aa"/><path d="M342 162 Q382 184 398 158 L412 164 Q392 198 340 168 Z" fill="#451a03"/>'
        '<circle cx="436" cy="216" r="34" fill="rgba(56,189,248,0.28)" stroke="#f59e0b" stroke-width="8"/><line x1="412" y1="240" x2="386" y2="280" stroke="#92400e" stroke-width="10"/>'
    ),
    (
        "heisenberg",
        "ХАЙЗЕНБЕРГ (УОЛТЕР УАЙТ)",
        "#f59e0b",
        '<rect x="242" y="92" width="156" height="18" rx="6"/><path d="M266 50 L374 50 L384 94 L256 94 Z"/><circle cx="320" cy="148" r="50"/><path d="M230 315 Q240 210 320 210 Q400 210 410 315 Z"/>',
        '<path d="M230 315 Q240 210 320 210 Q400 210 410 315 Z" fill="#0f172a"/><circle cx="320" cy="148" r="50" fill="#fed7aa"/>'
        '<rect x="278" y="132" width="38" height="22" rx="4" fill="#020617"/><rect x="324" y="132" width="38" height="22" rx="4" fill="#020617"/><line x1="316" y1="140" x2="324" y2="140" stroke="#020617" stroke-width="5"/>'
        '<path d="M294 176 Q320 164 346 176 L342 196 Q320 202 298 196 Z" fill="#451a03"/>'
        '<rect x="242" y="92" width="156" height="18" rx="6" fill="#1e293b"/><path d="M266 50 L374 50 L384 94 L256 94 Z" fill="#0f172a"/>'
    ),
    (
        "xenomorph",
        "ЧУЖОЙ (КСЕНОМОРФ)",
        "#22c55e",
        '<path d="M190 124 Q300 42 465 92 Q505 112 470 144 Q385 162 320 176 L355 245 Q300 288 230 314 L185 314 Q235 235 245 182 Q175 168 190 124 Z"/>',
        '<path d="M190 124 Q300 42 465 92 Q505 112 470 144 Q385 162 320 176 L355 245 Q300 288 230 314 L185 314 Q235 235 245 182 Q175 168 190 124 Z" fill="#1e293b" stroke="#4ade80" stroke-width="4"/>'
        '<path d="M240 102 Q335 66 435 98" fill="none" stroke="#94a3b8" stroke-width="6"/><polygon points="348,162 396,154 388,168" fill="#cbd5e1"/><polygon points="282,190 250,248 274,254" fill="#334155"/>'
    ),
    (
        "chaplin",
        "ЧАРЛИ ЧАПЛИН",
        "#e2e8f0",
        '<ellipse cx="320" cy="96" rx="54" ry="12"/><path d="M280 50 Q320 34 360 50 L368 94 L272 94 Z"/><circle cx="320" cy="134" r="36"/><path d="M276 174 L364 174 L380 286 L260 286 Z"/><path d="M262 308 L296 308 L292 292 L266 292 Z"/><path d="M344 308 L378 308 L374 292 L348 292 Z"/><path d="M402 182 L416 312" stroke="#e2e8f0" stroke-width="7"/><path d="M402 182 Q420 162 436 180" fill="none" stroke="#e2e8f0" stroke-width="7"/>',
        '<path d="M276 174 L364 174 L380 286 L260 286 Z" fill="#1e293b"/><rect x="308" y="176" width="24" height="58" fill="#f8fafc"/>'
        '<circle cx="320" cy="134" r="36" fill="#e2e8f0"/><rect x="308" y="144" width="24" height="9" rx="2" fill="#0f172a"/>'
        '<circle cx="306" cy="126" r="5" fill="#0f172a"/><circle cx="334" cy="126" r="5" fill="#0f172a"/>'
        '<ellipse cx="320" cy="96" rx="54" ry="12" fill="#0f172a"/><path d="M280 50 Q320 34 360 50 L368 94 L272 94 Z" fill="#0f172a"/>'
        '<path d="M402 182 L416 312" stroke="#cbd5e1" stroke-width="7"/><path d="M402 182 Q420 162 436 180" fill="none" stroke="#cbd5e1" stroke-width="7"/>'
    ),
    (
        "hedgehog_fog",
        "ЁЖИК В ТУМАНЕ",
        "#cbd5e1",
        '<polygon points="236,158 214,132 248,136 238,108 272,118 274,88 302,106 318,80 336,108 364,96 368,128 380,154 362,250 250,250 Z"/><ellipse cx="366" cy="182" rx="34" ry="20"/><circle cx="242" cy="242" r="24"/><line x1="205" y1="210" x2="278" y2="232" stroke="#cbd5e1" stroke-width="6"/>',
        '<rect x="120" y="218" width="400" height="86" rx="30" fill="rgba(226,232,240,0.18)"/>'
        '<polygon points="236,158 214,132 248,136 238,108 272,118 274,88 302,106 318,80 336,108 364,96 368,128 380,154 362,250 250,250 Z" fill="#334155"/>'
        '<ellipse cx="352" cy="184" rx="44" ry="28" fill="#d6c7a9"/><circle cx="394" cy="178" r="6" fill="#0f172a"/><circle cx="354" cy="172" r="7" fill="#0f172a"/>'
        '<circle cx="238" cy="242" r="26" fill="#f8fafc" stroke="#94a3b8" stroke-width="3"/><line x1="200" y1="212" x2="274" y2="230" stroke="#78350f" stroke-width="6"/>'
    ),
    (
        "robocop",
        "РОБОКОП",
        "#38bdf8",
        '<path d="M262 128 Q266 64 320 64 Q374 64 378 128 L372 192 L268 192 Z"/><rect x="266" y="114" width="108" height="16" rx="5"/><path d="M205 224 L435 224 L452 316 L188 316 Z"/>',
        '<path d="M205 224 L435 224 L452 316 L188 316 Z" fill="#64748b" stroke="#cbd5e1" stroke-width="3"/><path d="M275 232 L365 232 L352 296 L288 296 Z" fill="#334155"/>'
        '<path d="M262 128 Q266 64 320 64 Q374 64 378 128 L372 192 L268 192 Z" fill="#94a3b8" stroke="#e2e8f0" stroke-width="3"/>'
        '<path d="M286 150 L354 150 L346 188 L294 188 Z" fill="#fed7aa"/><rect x="264" y="114" width="112" height="18" rx="5" fill="#0f172a"/>'
        '<line x1="274" y1="123" x2="366" y2="123" stroke="#ef4444" stroke-width="4"/>'
    ),
    (
        "gojo",
        "САТОРУ ГОДЖО (МАГИЧЕСКАЯ БИТВА)",
        "#a855f7",
        '<polygon points="262,110 238,68 282,88 302,44 322,82 350,46 364,88 402,68 378,112"/><circle cx="320" cy="144" r="46"/><path d="M258 192 L382 192 L404 316 L236 316 Z"/><rect x="386" y="138" width="14" height="58" rx="6"/><rect x="404" y="144" width="14" height="52" rx="6"/>',
        '<path d="M258 192 L382 192 L404 316 L236 316 Z" fill="#0f172a" stroke="#6366f1" stroke-width="2"/><circle cx="320" cy="144" r="46" fill="#fed7aa"/>'
        '<polygon points="262,110 238,68 282,88 302,44 322,82 350,46 364,88 402,68 378,112" fill="#f8fafc"/>'
        '<rect x="272" y="120" width="96" height="32" rx="6" fill="#020617"/><circle cx="320" cy="176" r="18" fill="none" stroke="#38bdf8" stroke-width="3"/>'
        '<rect x="386" y="138" width="14" height="58" rx="6" fill="#fed7aa"/><rect x="404" y="144" width="14" height="52" rx="6" fill="#fed7aa"/>'
    ),
    (
        "bill_cipher",
        "БИЛЛ ШИФР (ГРАВИТИ ФОЛЗ)",
        "#facc15",
        '<rect x="304" y="40" width="32" height="44"/><rect x="292" y="82" width="56" height="9"/><polygon points="320,92 216,282 424,282"/><polygon points="300,290 320,302 340,290 340,312 320,300 300,312"/>',
        '<rect x="304" y="40" width="32" height="44" fill="#0f172a"/><rect x="292" y="82" width="56" height="9" fill="#0f172a"/>'
        '<polygon points="320,92 216,282 424,282" fill="#facc15" stroke="#ca8a04" stroke-width="4"/>'
        '<ellipse cx="320" cy="186" rx="34" ry="20" fill="#fff" stroke="#0f172a" stroke-width="3"/><rect x="316" y="169" width="8" height="34" rx="4" fill="#0f172a"/>'
        '<line x1="238" y1="246" x2="402" y2="246" stroke="#ca8a04" stroke-width="3"/><polygon points="300,256 320,266 340,256 340,276 320,266 300,276" fill="#0f172a"/>'
    ),
    (
        "minion",
        "МИНЬОНЫ (ГАДКИЙ Я)",
        "#facc15",
        '<rect x="252" y="80" width="136" height="218" rx="68"/><ellipse cx="294" cy="148" rx="28" ry="28"/><ellipse cx="346" cy="148" rx="28" ry="28"/><line x1="306" y1="78" x2="294" y2="54" stroke="#facc15" stroke-width="6"/><line x1="320" y1="78" x2="320" y2="48" stroke="#facc15" stroke-width="6"/><line x1="334" y1="78" x2="346" y2="54" stroke="#facc15" stroke-width="6"/>',
        '<rect x="252" y="80" width="136" height="218" rx="68" fill="#facc15"/><path d="M252 212 L388 212 L388 242 Q388 298 320 298 Q252 298 252 242 Z" fill="#2563eb"/>'
        '<rect x="252" y="138" width="136" height="18" fill="#0f172a"/><circle cx="294" cy="148" r="28" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/><circle cx="346" cy="148" r="28" fill="#cbd5e1" stroke="#64748b" stroke-width="4"/>'
        '<circle cx="294" cy="148" r="18" fill="#fff"/><circle cx="346" cy="148" r="18" fill="#fff"/><circle cx="296" cy="148" r="7" fill="#451a03"/><circle cx="344" cy="148" r="7" fill="#451a03"/>'
        '<path d="M294 192 Q320 212 346 192" fill="none" stroke="#0f172a" stroke-width="4"/>'
    ),
    (
        "dracula",
        "ГРАФ ДРАКУЛА",
        "#ef4444",
        '<path d="M238 192 L192 94 L274 128 L366 128 L448 94 L402 192 L424 312 L216 312 Z"/>'
        '<polygon points="274,116 250,104 276,128"/><polygon points="366,116 390,104 364,128"/>'
        '<path d="M284 96 Q290 54 320 50 Q350 54 356 96 L342 152 Q320 168 298 152 Z"/>',
        '<path d="M238 192 L192 94 L274 128 L366 128 L448 94 L402 192 L424 312 L216 312 Z" fill="#0f172a" stroke="#ef4444" stroke-width="3"/>'
        '<path d="M214 114 L276 142 L364 142 L426 114 L388 198 L252 198 Z" fill="#dc2626"/>'
        '<path d="M288 188 L352 188 L368 312 L272 312 Z" fill="#1e293b"/>'
        '<path d="M284 96 Q290 54 320 50 Q350 54 356 96 L342 152 Q320 168 298 152 Z" fill="#e2e8f0"/>'
        '<path d="M284 92 Q320 76 356 92 L346 58 L320 78 L294 58 Z" fill="#0f172a"/>'
        '<circle cx="308" cy="112" r="6" fill="#020617"/><circle cx="332" cy="112" r="6" fill="#020617"/>'
        '<path d="M304 134 L336 134" stroke="#0f172a" stroke-width="3"/><polygon points="308,134 314,146 320,134" fill="#fff"/><polygon points="322,134 328,146 334,134" fill="#fff"/>'
    ),
    (
        "wolf_song",
        "ВОЛК («ЖИЛ-БЫЛ ПЁС»)",
        "#94a3b8",
        '<path d="M242 128 L256 76 L284 114 L318 112 L346 76 L354 126 Q388 138 396 156 L356 172 L364 308 L234 308 L242 204 Z"/>'
        '<path d="M244 260 Q188 266 162 292 Q196 306 244 290 Z"/>',
        '<path d="M244 260 Q188 266 162 292 Q196 306 244 290 Z" fill="#64748b"/>'
        '<path d="M234 204 L364 204 L368 308 L230 308 Z" fill="#64748b"/>'
        '<ellipse cx="300" cy="256" rx="34" ry="44" fill="#cbd5e1"/>'
        '<path d="M242 128 L256 76 L284 114 L318 112 L346 76 L354 126 Q388 138 396 156 L356 172 L252 172 Z" fill="#475569"/>'
        '<circle cx="332" cy="132" r="9" fill="#fef08a"/><circle cx="334" cy="132" r="4" fill="#0f172a"/>'
        '<circle cx="392" cy="154" r="8" fill="#0f172a"/>'
    ),
])


def generate_all_silhouettes(media_dir: Path) -> list[Path]:
    out_files = []
    for cid, title, accent, shadow_svg, reveal_svg in CHARACTERS:
        q_path = media_dir / f"sil_{cid}_q.svg"
        a_path = media_dir / f"sil_{cid}_a.svg"
        q_path.write_text(wrap_silhouette_svg(title, accent, shadow_svg, reveal_svg, False), encoding="utf-8")
        a_path.write_text(wrap_silhouette_svg(title, accent, shadow_svg, reveal_svg, True), encoding="utf-8")
        out_files.extend([q_path, a_path])
    return out_files
