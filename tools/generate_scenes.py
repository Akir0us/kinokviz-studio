from __future__ import annotations
from pathlib import Path


def wrap_scene_svg(bg_top: str, bg_bot: str, body: str) -> str:
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">'
        '<defs>'
        f'<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="{bg_top}"/><stop offset="100%" stop-color="{bg_bot}"/></linearGradient>'
        '</defs>'
        '<rect width="640" height="360" rx="18" fill="url(#bg)"/>'
        f'{body}'
        '</svg>'
    )


SCENES: list[tuple[str, str, str, str]] = [
    (
        "img_up_house.svg",
        "#0c4a6e",
        "#38bdf8",
        '<ellipse cx="140" cy="270" rx="95" ry="30" fill="#fff" opacity="0.72"/><ellipse cx="515" cy="240" rx="110" ry="34" fill="#fff" opacity="0.78"/>'
        '<g stroke="#e2e8f0" stroke-width="1.8" opacity="0.8">'
        '<line x1="320" y1="226" x2="230" y2="90"/><line x1="320" y1="226" x2="280" y2="68"/><line x1="320" y1="226" x2="320" y2="54"/>'
        '<line x1="320" y1="226" x2="365" y2="66"/><line x1="320" y1="226" x2="412" y2="94"/>'
        '</g>'
        '<circle cx="230" cy="84" r="30" fill="#f43f5e"/><circle cx="275" cy="64" r="32" fill="#facc15"/><circle cx="322" cy="54" r="34" fill="#22c55e"/>'
        '<circle cx="368" cy="66" r="31" fill="#a855f7"/><circle cx="410" cy="92" r="29" fill="#fb923c"/><circle cx="255" cy="110" r="28" fill="#38bdf8"/>'
        '<circle cx="348" cy="98" r="28" fill="#ec4899"/><circle cx="300" cy="92" r="30" fill="#f97316"/>'
        '<rect x="266" y="242" width="108" height="72" rx="4" fill="#fde047" stroke="#78350f" stroke-width="4"/>'
        '<polygon points="252,244 320,192 388,244" fill="#0f766e" stroke="#134e4a" stroke-width="4"/>'
        '<rect x="282" y="256" width="26" height="28" fill="#bae6fd"/><rect x="332" y="256" width="26" height="28" fill="#bae6fd"/>'
    ),
    (
        "img_karlsson_roof.svg",
        "#0c1433",
        "#1e2952",
        '<circle cx="525" cy="68" r="32" fill="#fef08a" opacity="0.92"/>'
        '<circle cx="110" cy="54" r="3" fill="#fde68a"/><circle cx="215" cy="36" r="2.5" fill="#fff"/><circle cx="410" cy="48" r="3" fill="#fde68a"/>'
        '<polygon points="20,360 20,235 165,165 310,235 310,360" fill="#9a3412" stroke="#431407" stroke-width="4"/>'
        '<polygon points="270,360 270,220 455,148 625,220 625,360" fill="#b45309" stroke="#451a03" stroke-width="4"/>'
        '<rect x="332" y="132" width="44" height="58" fill="#78350f" stroke="#451a03" stroke-width="3"/>'
        '<rect x="115" y="250" width="96" height="82" rx="6" fill="#fef08a" stroke="#451a03" stroke-width="5"/>'
        '<line x1="163" y1="250" x2="163" y2="332" stroke="#451a03" stroke-width="4"/><line x1="115" y1="291" x2="211" y2="291" stroke="#451a03" stroke-width="4"/>'
        '<rect x="392" y="218" width="124" height="96" rx="14" fill="#1e293b" stroke="#fbbf24" stroke-width="4"/>'
        '<rect x="424" y="242" width="60" height="44" rx="8" fill="#fef08a" stroke="#f59e0b" stroke-width="3"/>'
        '<ellipse cx="454" cy="196" rx="76" ry="11" fill="#e2e8f0" stroke="#475569" stroke-width="3"/>'
        '<rect x="444" y="196" width="20" height="24" rx="4" fill="#94a3b8"/>'
        '<circle cx="454" cy="196" r="11" fill="#ef4444" stroke="#fff" stroke-width="2"/>'
        '<circle cx="290" cy="126" r="24" fill="#ef4444" stroke="#fecaca" stroke-width="3"/>'
        '<path d="M278 126 L302 126 M290 114 L290 138" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
    ),
    (
        "img_cap_shield.svg",
        "#090d16",
        "#1e293b",
        '<circle cx="320" cy="180" r="142" fill="#ef4444" stroke="#991b1b" stroke-width="4"/>'
        '<circle cx="320" cy="180" r="112" fill="#f8fafc"/>'
        '<circle cx="320" cy="180" r="82" fill="#ef4444"/>'
        '<circle cx="320" cy="180" r="52" fill="#1d4ed8"/>'
        '<polygon points="320,132 332,166 368,166 339,188 350,222 320,201 290,222 301,188 272,166 308,166" fill="#f8fafc"/>'
    ),
    (
        "img_one_ring.svg",
        "#090504",
        "#450a0a",
        '<polygon points="80,360 220,225 440,235 580,360" fill="#1c1917"/>'
        '<ellipse cx="320" cy="196" rx="118" ry="118" fill="none" stroke="#f59e0b" stroke-width="34"/>'
        '<ellipse cx="320" cy="196" rx="106" ry="106" fill="none" stroke="#fef08a" stroke-width="5" stroke-dasharray="18 10 8 10"/>'
        '<ellipse cx="320" cy="196" rx="132" ry="132" fill="none" stroke="#fbbf24" stroke-width="3" opacity="0.6"/>'
    ),
    (
        "img_titanic_heart.svg",
        "#020617",
        "#0f172a",
        '<circle cx="525" cy="72" r="32" fill="#f8fafc" opacity="0.9"/>'
        '<path d="M220 278 Q220 142 320 142 Q420 142 420 278" fill="none" stroke="#cbd5e1" stroke-width="4"/>'
        '<path d="M320 284 C272 246 250 202 278 176 C300 156 320 176 320 190 C320 176 340 156 362 176 C390 202 368 246 320 284 Z" fill="#1d4ed8" stroke="#e0f2fe" stroke-width="5"/>'
        '<polygon points="320,192 288,212 320,276 352,212" fill="#38bdf8" opacity="0.45"/>'
        '<path d="M0 326 Q160 302 320 326 Q480 350 640 326 L640 360 L0 360 Z" fill="#0c4a6e"/>'
    ),
    (
        "img_walle_plant.svg",
        "#020617",
        "#1e293b",
        '<circle cx="510" cy="95" r="46" fill="#1d4ed8" opacity="0.8"/><path d="M485 84 Q510 70 532 95 Q512 118 485 102 Z" fill="#22c55e" opacity="0.8"/>'
        '<path d="M250 212 L338 212 L348 272 L422 272 Q444 272 444 316 L242 316 Z" fill="#78350f" stroke="#451a03" stroke-width="4"/>'
        '<path d="M326 212 Q324 148 338 112" fill="none" stroke="#22c55e" stroke-width="7" stroke-linecap="round"/>'
        '<ellipse cx="308" cy="126" rx="28" ry="14" transform="rotate(-24 308 126)" fill="#4ade80"/>'
        '<ellipse cx="364" cy="116" rx="28" ry="14" transform="rotate(24 364 116)" fill="#4ade80"/>'
    ),
    (
        "img_red_blue_pills.svg",
        "#020617",
        "#052e16",
        '<ellipse cx="195" cy="180" rx="108" ry="66" fill="#090d16" stroke="#94a3b8" stroke-width="7"/>'
        '<ellipse cx="445" cy="180" rx="108" ry="66" fill="#090d16" stroke="#94a3b8" stroke-width="7"/>'
        '<line x1="303" y1="168" x2="337" y2="168" stroke="#94a3b8" stroke-width="8"/>'
        '<rect x="148" y="160" width="94" height="40" rx="20" transform="rotate(-18 195 180)" fill="#ef4444" stroke="#fecaca" stroke-width="3"/>'
        '<rect x="398" y="160" width="94" height="40" rx="20" transform="rotate(18 445 180)" fill="#2563eb" stroke="#bfdbfe" stroke-width="3"/>'
    ),
    (
        "img_wilson_ball.svg",
        "#0ea5e9",
        "#38bdf8",
        '<rect x="0" y="255" width="640" height="105" fill="#fde68a"/><rect x="0" y="232" width="640" height="30" fill="#0284c7"/>'
        '<circle cx="320" cy="176" r="88" fill="#f8fafc" stroke="#cbd5e1" stroke-width="5"/>'
        '<path d="M242 146 Q320 112 398 146 M246 212 Q320 242 394 212" fill="none" stroke="#cbd5e1" stroke-width="4"/>'
        '<ellipse cx="320" cy="184" rx="48" ry="52" fill="#dc2626" opacity="0.88"/>'
        '<circle cx="300" cy="166" r="9" fill="#f8fafc"/><circle cx="340" cy="166" r="9" fill="#f8fafc"/>'
        '<path d="M294 202 Q320 218 346 202" fill="none" stroke="#f8fafc" stroke-width="5" stroke-linecap="round"/>'
    ),
    (
        "img_origami_unicorn.svg",
        "#090d16",
        "#311042",
        '<rect x="0" y="276" width="640" height="84" fill="#0f172a"/>'
        '<polygon points="240,264 268,186 355,186 382,272 344,272 330,224 282,224 262,272" fill="#cbd5e1" stroke="#38bdf8" stroke-width="2.5"/>'
        '<polygon points="268,186 244,116 296,136" fill="#f8fafc" stroke="#38bdf8" stroke-width="2.5"/>'
        '<polygon points="256,118 206,68 274,110" fill="#f43f5e"/>'
    ),
    (
        "img_iron_throne.svg",
        "#09090b",
        "#27272a",
        '<g fill="#64748b" stroke="#cbd5e1" stroke-width="2">'
        '<polygon points="200,320 220,76 238,320"/><polygon points="245,320 272,48 292,320"/><polygon points="300,320 320,34 340,320"/>'
        '<polygon points="348,320 368,48 395,320"/><polygon points="402,320 420,76 440,320"/>'
        '</g>'
        '<polygon points="232,210 408,210 432,328 208,328" fill="#334155" stroke="#94a3b8" stroke-width="3"/>'
        '<rect x="256" y="190" width="128" height="24" rx="4" fill="#475569"/>'
    ),
    (
        "img_pepelats.svg",
        "#7c2d12",
        "#f97316",
        '<path d="M0 282 Q190 245 360 276 Q510 302 640 264 L640 360 L0 360 Z" fill="#c2410c"/>'
        '<circle cx="125" cy="78" r="24" fill="#fef08a" opacity="0.8"/><circle cx="520" cy="64" r="14" fill="#fed7aa" opacity="0.7"/>'
        '<path d="M225 274 L268 122 Q320 98 372 122 L415 274 Z" fill="#57534e" stroke="#292524" stroke-width="5"/>'
        '<rect x="296" y="72" width="48" height="44" rx="6" fill="#78716c"/><ellipse cx="320" cy="70" rx="76" ry="8" fill="#cbd5e1"/>'
        '<circle cx="320" cy="202" r="24" fill="#1c1917" stroke="#a8a29e" stroke-width="4"/>'
    ),
    (
        "img_ghost_trap.svg",
        "#090d16",
        "#1e1b4b",
        '<polygon points="210,256 320,64 430,256" fill="#22d3ee" opacity="0.34"/><polygon points="252,256 320,88 388,256" fill="#f43f5e" opacity="0.28"/>'
        '<rect x="210" y="256" width="220" height="58" rx="8" fill="#1e293b" stroke="#fbbf24" stroke-width="4"/>'
        '<rect x="226" y="268" width="28" height="34" fill="#facc15"/><rect x="386" y="268" width="28" height="34" fill="#facc15"/>'
        '<circle cx="234" cy="316" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/><circle cx="406" cy="316" r="14" fill="#0f172a" stroke="#94a3b8" stroke-width="4"/>'
    ),
    (
        "img_director_chair.svg",
        "#0c1428",
        "#1e293b",
        '<rect x="195" y="128" width="160" height="44" rx="8" fill="#dc2626" stroke="#fbbf24" stroke-width="3"/>'
        '<line x1="205" y1="128" x2="195" y2="308" stroke="#cbd5e1" stroke-width="10" stroke-linecap="round"/>'
        '<line x1="345" y1="128" x2="355" y2="308" stroke="#cbd5e1" stroke-width="10" stroke-linecap="round"/>'
        '<rect x="195" y="218" width="160" height="22" rx="6" fill="#dc2626"/>'
        '<polygon points="405,172 490,132 490,228 405,190" fill="#fbbf24" stroke="#fef08a" stroke-width="4"/>'
        '<rect x="385" y="170" width="24" height="22" rx="6" fill="#475569"/>'
        '<circle cx="275" cy="150" r="10" fill="#fef08a"/>'
    ),
    (
        "img_stunt_crashmat.svg",
        "#1e1b4b",
        "#0f172a",
        '<rect x="90" y="70" width="120" height="250" fill="#334155"/><rect x="170" y="242" width="380" height="78" rx="22" fill="#f59e0b" stroke="#fef08a" stroke-width="4"/>'
        '<line x1="210" y1="242" x2="210" y2="320" stroke="#b45309" stroke-width="4"/><line x1="360" y1="242" x2="360" y2="320" stroke="#b45309" stroke-width="4"/><line x1="510" y1="242" x2="510" y2="320" stroke="#b45309" stroke-width="4"/>'
        '<path d="M210 94 Q320 62 365 182" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="10 8"/>'
        '<circle cx="372" cy="184" r="20" fill="#fed7aa"/><path d="M352 204 L394 196 L422 222 L374 236 Z" fill="#ef4444"/>'
    ),
    (
        "img_fixie_screw.svg",
        "#0c1e38",
        "#1e3a5f",
        '<circle cx="320" cy="184" r="108" fill="rgba(56,189,248,0.12)" stroke="#38bdf8" stroke-width="5" stroke-dasharray="12 8"/>'
        '<rect x="250" y="96" width="140" height="36" rx="14" fill="#94a3b8" stroke="#e2e8f0" stroke-width="4"/>'
        '<line x1="320" y1="96" x2="320" y2="122" stroke="#1e293b" stroke-width="8"/>'
        '<rect x="288" y="132" width="64" height="148" rx="10" fill="#64748b" stroke="#cbd5e1" stroke-width="4"/>'
        '<line x1="286" y1="164" x2="354" y2="154" stroke="#e2e8f0" stroke-width="6"/><line x1="286" y1="196" x2="354" y2="186" stroke="#e2e8f0" stroke-width="6"/>'
        '<line x1="286" y1="228" x2="354" y2="218" stroke="#e2e8f0" stroke-width="6"/><line x1="286" y1="260" x2="354" y2="250" stroke="#e2e8f0" stroke-width="6"/>'
    ),
    (
        "img_inside_out_console.svg",
        "#1a1033",
        "#0f172a",
        '<rect x="130" y="218" width="380" height="92" rx="22" fill="#334155" stroke="#94a3b8" stroke-width="4"/>'
        '<circle cx="195" cy="166" r="32" fill="#facc15" stroke="#fef08a" stroke-width="4"/>'
        '<circle cx="258" cy="148" r="32" fill="#38bdf8" stroke="#bae6fd" stroke-width="4"/>'
        '<circle cx="320" cy="136" r="32" fill="#ef4444" stroke="#fecaca" stroke-width="4"/>'
        '<circle cx="382" cy="148" r="32" fill="#a855f7" stroke="#e9d5ff" stroke-width="4"/>'
        '<circle cx="445" cy="166" r="32" fill="#22c55e" stroke="#bbf7d0" stroke-width="4"/>'
        '<circle cx="320" cy="264" r="24" fill="#f97316" stroke="#ffedd5" stroke-width="4"/>'
    ),
    (
        "img_foley_studio.svg",
        "#111827",
        "#1f2937",
        '<rect x="304" y="64" width="32" height="74" rx="16" fill="#94a3b8" stroke="#e2e8f0" stroke-width="3"/><line x1="320" y1="138" x2="320" y2="220" stroke="#cbd5e1" stroke-width="6"/>'
        '<ellipse cx="215" cy="242" rx="64" ry="54" fill="#22c55e" stroke="#86efac" stroke-width="4"/><ellipse cx="215" cy="246" rx="44" ry="38" fill="#4ade80"/>'
        '<path d="M368 186 Q418 168 456 186 L472 288 Q412 308 352 288 Z" fill="#f8fafc" stroke="#cbd5e1" stroke-width="4"/>'
        '<ellipse cx="412" cy="176" rx="34" ry="12" fill="#cbd5e1"/>'
    ),
    (
        "img_dali_mask.svg",
        "#2a090c",
        "#0f172a",
        '<path d="M210 318 L244 218 L396 218 L430 318 Z" fill="#dc2626"/>'
        '<ellipse cx="320" cy="154" rx="56" ry="74" fill="#f8fafc" stroke="#94a3b8" stroke-width="4"/>'
        '<ellipse cx="298" cy="138" rx="13" ry="9" fill="#0f172a"/><ellipse cx="342" cy="138" rx="13" ry="9" fill="#0f172a"/>'
        '<path d="M276 176 Q296 184 320 176 Q344 184 364 176 Q380 158 374 148" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>'
        '<path d="M276 176 Q260 158 266 148" fill="none" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>'
    ),
    (
        "img_dandadan_ufo.svg",
        "#090d1f",
        "#1e1b4b",
        '<ellipse cx="210" cy="96" rx="74" ry="24" fill="#94a3b8"/><ellipse cx="210" cy="84" rx="36" ry="18" fill="#38bdf8"/>'
        '<polygon points="164,116 256,116 300,290 120,290" fill="#4ade80" opacity="0.26"/>'
        '<ellipse cx="430" cy="212" rx="64" ry="68" fill="#f8fafc" stroke="#ef4444" stroke-width="5"/>'
        '<polygon points="384,158 370,114 412,146" fill="#ef4444"/><polygon points="476,158 490,114 448,146" fill="#ef4444"/>'
        '<circle cx="408" cy="204" r="12" fill="#0f172a"/><circle cx="452" cy="204" r="12" fill="#0f172a"/>'
        '<ellipse cx="430" cy="242" rx="22" ry="12" fill="#facc15"/>'
    ),
    (
        "img_mission_plane.svg",
        "#0c4a6e",
        "#082f49",
        '<ellipse cx="340" cy="190" rx="210" ry="52" fill="#e2e8f0" stroke="#94a3b8" stroke-width="4"/>'
        '<polygon points="290,144 370,144 430,82 390,82" fill="#cbd5e1"/><polygon points="150,174 110,118 148,118 182,166" fill="#ef4444"/>'
        '<circle cx="380" cy="196" r="16" fill="#fed7aa"/><path d="M364 214 L394 214 L398 266 L360 266 Z" fill="#0f172a"/>'
    ),
    (
        "img_oscar_eight.svg",
        "#1c1206",
        "#0f172a",
        '<ellipse cx="145" cy="112" rx="24" ry="26" fill="#facc15"/><path d="M122 142 L168 142 L160 262 L130 262 Z" fill="#eab308"/><rect x="116" y="262" width="58" height="32" rx="4" fill="#78350f"/>'
        '<ellipse cx="222" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="215" y="226" width="14" height="44" fill="#eab308"/><rect x="210" y="270" width="24" height="18" fill="#78350f"/>'
        '<ellipse cx="272" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="265" y="226" width="14" height="44" fill="#eab308"/><rect x="260" y="270" width="24" height="18" fill="#78350f"/>'
        '<ellipse cx="322" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="315" y="226" width="14" height="44" fill="#eab308"/><rect x="310" y="270" width="24" height="18" fill="#78350f"/>'
        '<ellipse cx="372" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="365" y="226" width="14" height="44" fill="#eab308"/><rect x="360" y="270" width="24" height="18" fill="#78350f"/>'
        '<ellipse cx="422" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="415" y="226" width="14" height="44" fill="#eab308"/><rect x="410" y="270" width="24" height="18" fill="#78350f"/>'
        '<ellipse cx="472" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="465" y="226" width="14" height="44" fill="#eab308"/><rect x="460" y="270" width="24" height="18" fill="#78350f"/>'
        '<ellipse cx="522" cy="212" rx="10" ry="12" fill="#fbbf24"/><rect x="515" y="226" width="14" height="44" fill="#eab308"/><rect x="510" y="270" width="24" height="18" fill="#78350f"/>'
    ),
    (
        "img_imdb_stars.svg",
        "#0f172a",
        "#1e293b",
        '<rect x="190" y="102" width="260" height="132" rx="26" fill="#f59e0b" stroke="#fef08a" stroke-width="5"/>'
        '<polygon points="320,126 334,158 368,162 342,186 348,220 320,202 292,220 298,186 272,162 306,158" fill="#0f172a"/>'
        '<circle cx="228" cy="168" r="14" fill="#0f172a"/><circle cx="412" cy="168" r="14" fill="#0f172a"/>'
        '<rect x="220" y="256" width="200" height="36" rx="18" fill="#22c55e" opacity="0.28" stroke="#4ade80" stroke-width="3"/>'
    ),
    (
        "img_jaws_shark.svg",
        "#082f49",
        "#0f172a",
        '<rect x="0" y="232" width="640" height="128" fill="#0284c7" opacity="0.55"/>'
        '<path d="M270 236 Q285 110 344 102 Q334 176 374 236 Z" fill="#475569" stroke="#cbd5e1" stroke-width="4"/>'
        '<path d="M120 242 Q220 218 320 242 Q420 266 520 242" fill="none" stroke="#bae6fd" stroke-width="6" stroke-linecap="round"/>'
    ),
    (
        "img_casablanca_plane.svg",
        "#18181b",
        "#09090b",
        '<polygon points="480,0 560,0 240,340 60,340" fill="#fef08a" opacity="0.16"/>'
        '<ellipse cx="320" cy="212" rx="140" ry="26" fill="#52525b" stroke="#e4e4e7" stroke-width="3"/>'
        '<rect x="170" y="196" width="300" height="18" rx="8" fill="#a1a1aa"/>'
        '<circle cx="250" cy="208" r="22" fill="#27272a" stroke="#e4e4e7" stroke-width="3"/><circle cx="390" cy="208" r="22" fill="#27272a" stroke="#e4e4e7" stroke-width="3"/>'
    ),
]


def generate_all_scenes(media_dir: Path) -> list[Path]:
    out = []
    for fname, bg1, bg2, body in SCENES:
        p = media_dir / fname
        p.write_text(wrap_scene_svg(bg1, bg2, body), encoding="utf-8")
        out.append(p)
    return out
