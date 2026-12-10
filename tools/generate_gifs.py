from __future__ import annotations
import math
from pathlib import Path
from PIL import Image, ImageDraw

W, H = 480, 270
SW, SH = W * 2, H * 2  # 2x supersampling for crisp anti-aliased GIFs


def new_frame(bg=(10, 18, 38)):
    im = Image.new("RGB", (SW, SH), bg)
    return im, ImageDraw.Draw(im)


def save_gif(path: Path, frames: list[Image.Image], duration: int = 75) -> None:
    resized = [f.resize((W, H), Image.Resampling.LANCZOS).convert("P", palette=Image.Palette.ADAPTIVE, colors=128) for f in frames]
    resized[0].save(
        path,
        save_all=True,
        append_images=resized[1:],
        duration=duration,
        loop=0,
        optimize=True,
    )


def make_pixar_lamp(out: Path) -> None:
    frames = []
    for i in range(24):
        im, d = new_frame((18, 28, 52))
        t = i / 24.0
        # Bright studio floor
        d.rectangle([0, 420, 960, 540], fill=(203, 213, 225))
        d.ellipse([210, 428, 750, 488], fill=(148, 163, 184))
        # Subtle placeholder silhouette tiles for hidden studio name around the big serif letter "I"
        for rx in (190, 315, 595, 720):
            d.rounded_rectangle([rx - 32, 340, rx + 32, 438], radius=8, fill=(51, 65, 85), outline=(100, 116, 139), width=4)

        # Big bold white serif letter I in the center getting squashed by Luxo lamp
        squash = 1.0
        if 0.35 <= t < 0.72:
            squash = max(0.18, 1.0 - 0.82 * math.sin(((t - 0.35) / 0.37) * math.pi))
        elif t >= 0.72:
            squash = 0.18
        ih = int(168 * squash)
        iy_bot = 446
        iy_top = iy_bot - ih
        d.rectangle([454, iy_top, 506, iy_bot], fill=(255, 255, 255), outline=(148, 163, 184), width=3)
        d.rectangle([430, iy_top, 530, iy_top + max(10, int(22 * squash))], fill=(255, 255, 255))
        d.rectangle([430, iy_bot - max(10, int(22 * squash)), 530, iy_bot], fill=(255, 255, 255))

        # Articulated white Luxo Jr. desk lamp hopping in from left onto top of "I"
        if t < 0.45:
            p = t / 0.45
            lx = int(260 + 220 * p)
            hop = abs(math.sin(p * math.pi * 2)) * 130
            ly = int(442 - hop)
        else:
            lx = 480
            bounce = abs(math.sin((t - 0.45) * math.pi * 3)) * 22 if t < 0.75 else 0
            ly = int(iy_top - bounce)

        # Lamp round white base
        d.ellipse([lx - 54, ly - 16, lx + 54, ly + 8], fill=(241, 245, 249), outline=(100, 116, 139), width=4)
        # Lower & upper articulated arms
        elbow_x, elbow_y = lx - 48, ly - 92
        neck_x, neck_y = lx + 8, ly - 178
        d.line([(lx - 6, ly - 10), (elbow_x, elbow_y)], fill=(226, 232, 240), width=14)
        d.line([(elbow_x, elbow_y), (neck_x, neck_y)], fill=(248, 250, 252), width=14)
        d.ellipse([elbow_x - 10, elbow_y - 10, elbow_x + 10, elbow_y + 10], fill=(100, 116, 139))
        # Translucent golden spotlight cone composited cleanly over scene
        beam = Image.new("RGBA", (SW, SH), (0, 0, 0, 0))
        bd = ImageDraw.Draw(beam)
        look_front = t >= 0.72
        if look_front:
            bd.polygon([(neck_x, neck_y + 18), (neck_x - 210, 540), (neck_x + 210, 540)], fill=(253, 224, 71, 72))
        else:
            bd.polygon([(neck_x + 36, neck_y + 24), (lx + 215, 510), (lx + 25, 510)], fill=(253, 224, 71, 64))
        im = Image.alpha_composite(im.convert("RGBA"), beam).convert("RGB")
        d = ImageDraw.Draw(im)

        if look_front:
            d.ellipse([neck_x - 42, neck_y - 10, neck_x + 42, neck_y + 62], fill=(248, 250, 252), outline=(100, 116, 139), width=5)
            d.ellipse([neck_x - 24, neck_y + 8, neck_x + 24, neck_y + 52], fill=(254, 240, 138))
        else:
            d.polygon([(neck_x - 18, neck_y - 24), (neck_x + 56, neck_y - 4), (neck_x + 76, neck_y + 56), (neck_x + 2, neck_y + 36)], fill=(248, 250, 252), outline=(100, 116, 139), width=4)
            d.ellipse([neck_x + 26, neck_y + 20, neck_x + 64, neck_y + 56], fill=(254, 240, 138))
        frames.append(im)
    save_gif(out, frames, 70)


def make_clapper_24fps(out: Path) -> None:
    frames = []
    for i in range(24):
        im, d = new_frame((12, 16, 30))
        ang = (i / 24.0) * math.pi * 2
        d.polygon([(380, 220), (960, 40), (960, 480), (380, 310)], fill=(36, 46, 72))
        cx, cy, r = 270, 270, 155
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(24, 30, 48), outline=(251, 191, 36), width=14)
        for s in range(5):
            sa = ang + s * (math.pi * 2 / 5)
            hx, hy = cx + math.cos(sa) * 86, cy + math.sin(sa) * 86
            d.ellipse([hx - 34, hy - 34, hx + 34, hy + 34], fill=(12, 16, 30), outline=(251, 191, 36), width=4)
        d.ellipse([cx - 26, cy - 26, cx + 26, cy + 26], fill=(251, 191, 36))
        # Film frames bar
        shift = int((i * 18) % 90)
        d.rectangle([470, 170, 910, 360], fill=(16, 22, 38), outline=(56, 189, 248), width=6)
        for p in range(-1, 6):
            px = 485 + p * 90 - shift
            if 472 <= px <= 880:
                d.rectangle([px, 180, px + 26, 200], fill=(248, 250, 252))
                d.rectangle([px, 330, px + 26, 350], fill=(248, 250, 252))
        # Blinking counter indicator bars
        for b in range(6):
            col = (251, 191, 36) if (i // 4) >= b else (45, 55, 80)
            d.rectangle([515 + b * 58, 232, 555 + b * 58, 298], fill=col)
        frames.append(im)
    save_gif(out, frames, 60)


def make_genie_lamp(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((18, 12, 42))
        t = i / 18.0
        for s in range(14):
            sx = (s * 73 + i * 7) % 920 + 20
            sy = (s * 41) % 340 + 20
            rr = 3 + ((i + s) % 4)
            d.ellipse([sx - rr, sy - rr, sx + rr, sy + rr], fill=(253, 224, 71))
        wobble = int(math.sin(t * math.pi * 4) * 6)
        d.rounded_rectangle([240, 415, 680, 475], radius=24, fill=(139, 44, 98), outline=(251, 191, 36), width=5)
        # Magic smoke spiral
        for k in range(10):
            prog = (k / 10.0 + t) % 1.0
            sx = 640 + math.sin(prog * 7 + t * 6) * (30 + prog * 95)
            sy = 330 - prog * 280
            sr = int(16 + prog * 48)
            col = (34, 211, 238) if k % 2 == 0 else (56, 189, 248)
            d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], fill=col)
        # Golden lamp body
        lx, ly = 455 + wobble, 375
        d.polygon([(lx - 135, ly - 35), (lx - 75, ly - 5), (lx - 90, ly + 25)], fill=(251, 191, 36))
        d.ellipse([lx - 95, ly - 38, lx + 95, ly + 42], fill=(245, 158, 11), outline=(254, 240, 138), width=6)
        d.polygon([(lx + 75, ly - 15), (lx + 185, ly - 58), (lx + 165, ly - 15), (lx + 65, ly + 20)], fill=(251, 191, 36))
        d.ellipse([lx - 26, ly - 62, lx + 26, ly - 24], fill=(253, 224, 71))
        frames.append(im)
    save_gif(out, frames, 70)


def make_pokeball(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((14, 20, 42))
        t = i / 18.0
        tilt = math.sin(t * math.pi * 4) * 0.28
        cx, cy, r = 480 + int(math.sin(t * math.pi * 4) * 18), 285, 135
        d.ellipse([320, 412, 640, 455], fill=(8, 12, 26))
        d.pieslice([cx - r, cy - r, cx + r, cy + r], 180, 360, fill=(239, 68, 68), outline=(15, 23, 42), width=10)
        d.pieslice([cx - r, cy - r, cx + r, cy + r], 0, 180, fill=(248, 250, 252), outline=(15, 23, 42), width=10)
        dy = int(math.sin(tilt) * 40)
        d.line([(cx - r + 4, cy - dy), (cx + r - 4, cy + dy)], fill=(15, 23, 42), width=22)
        d.ellipse([cx - 38, cy - 38, cx + 38, cy + 38], fill=(248, 250, 252), outline=(15, 23, 42), width=14)
        glow = (250, 204, 21) if i % 3 != 0 else (255, 255, 255)
        d.ellipse([cx - 18, cy - 18, cx + 18, cy + 18], fill=glow)
        # Yellow electric lightning bolts
        for side in (-1, 1):
            bx = cx + side * (175 + (i % 3) * 14)
            by = 190 + (i % 4) * 12
            d.polygon([(bx, by), (bx + side * 42, by - 55), (bx + side * 12, by - 10), (bx + side * 56, by + 35), (bx + side * 6, by + 48)], fill=(250, 204, 21))
        frames.append(im)
    save_gif(out, frames, 70)


def make_glass_slipper(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((14, 24, 58))
        t = i / 18.0
        # Staircase steps
        for s in range(4):
            d.rectangle([120 + s * 170, 440 - s * 40, 860, 540], fill=(24 + s * 8, 40 + s * 10, 92 + s * 12))
        # Midnight clock circle
        cx, cy, cr = 230, 175, 105
        d.ellipse([cx - cr, cy - cr, cx + cr, cy + cr], fill=(248, 250, 252), outline=(251, 191, 36), width=10)
        ang = -math.pi / 2 + (1.0 - abs(math.sin(t * math.pi))) * -0.45
        d.line([(cx, cy), (cx + math.cos(ang) * 78, cy + math.sin(ang) * 78)], fill=(15, 23, 42), width=8)
        d.line([(cx, cy), (cx, cy - 68)], fill=(239, 68, 68), width=7)
        # Crystal slipper on step
        d.polygon([(490, 315), (675, 315), (710, 285), (630, 268), (545, 282), (510, 225), (470, 238)], fill=(125, 211, 252), outline=(240, 249, 255), width=6)
        d.rectangle([482, 315, 512, 362], fill=(186, 230, 253))
        for p in range(10):
            ang_p = t * math.pi * 2 + p * 0.65
            px = 590 + math.cos(ang_p) * (95 + (p % 3) * 28)
            py = 250 + math.sin(ang_p) * (65 + (p % 2) * 24)
            rr = 4 + ((i + p) % 5)
            d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(253, 224, 71))
        frames.append(im)
    save_gif(out, frames, 75)


def make_lightsaber(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((6, 9, 20))
        t = i / 18.0
        for s in range(18):
            d.ellipse([(s * 61) % 940, (s * 43) % 520, (s * 61) % 940 + 4, (s * 43) % 520 + 4], fill=(203, 213, 225))
        ext = min(1.0, abs(math.sin(t * math.pi)) * 1.25 + 0.12)
        # Hilt left (cyan)
        d.rounded_rectangle([90, 240, 230, 290], radius=10, fill=(148, 163, 184), outline=(226, 232, 240), width=4)
        bx = 230 + int(250 * ext)
        d.rounded_rectangle([230, 248, bx, 282], radius=14, fill=(34, 211, 238))
        d.rounded_rectangle([230, 257, max(236, bx - 6), 273], radius=8, fill=(240, 253, 255))
        # Hilt right (red)
        d.rounded_rectangle([730, 240, 870, 290], radius=10, fill=(100, 116, 139), outline=(226, 232, 240), width=4)
        rx = 730 - int(245 * ext)
        d.rounded_rectangle([rx, 248, 730, 282], radius=14, fill=(244, 63, 94))
        d.rounded_rectangle([min(724, rx + 6), 257, 730, 273], radius=8, fill=(255, 241, 242))
        if ext > 0.85:
            for k in range(8):
                ang = t * 14 + k * 0.8
                d.line([(480, 265), (480 + math.cos(ang) * 75, 265 + math.sin(ang) * 75)], fill=(253, 224, 71), width=5)
        frames.append(im)
    save_gif(out, frames, 65)


def make_spider_web(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((12, 16, 36))
        t = i / 18.0
        for b, h in enumerate([210, 290, 180, 320, 240, 260]):
            bx = b * 165
            d.rectangle([bx, 540 - h, bx + 140, 540], fill=(22, 30, 58))
        d.line([(0, 420), (int(960 * t), int(420 - 340 * t))], fill=(248, 250, 252), width=8)
        cx, cy = 480, 250
        for r_idx in range(3):
            rr = int(((t * 180 + r_idx * 65) % 210) + 25)
            col = (244, 63, 94) if r_idx % 2 == 0 else (56, 189, 248)
            d.arc([cx - rr, cy - rr, cx + rr, cy + rr], 20, 150, fill=col, width=7)
            d.arc([cx - rr, cy - rr, cx + rr, cy + rr], 200, 330, fill=col, width=7)
        d.ellipse([cx - 38, cy - 48, cx + 38, cy + 48], fill=(220, 38, 38), outline=(15, 23, 42), width=6)
        d.polygon([(cx - 26, cy - 6), (cx - 6, cy - 16), (cx - 10, cy + 4)], fill=(248, 250, 252))
        d.polygon([(cx + 26, cy - 6), (cx + 6, cy - 16), (cx + 10, cy + 4)], fill=(248, 250, 252))
        frames.append(im)
    save_gif(out, frames, 65)


def make_magic_snitch(out: Path) -> None:
    frames = []
    for i in range(20):
        im, d = new_frame((10, 20, 44))
        t = i / 20.0
        cx = int(480 + math.sin(t * math.pi * 2) * 230)
        cy = int(265 + math.sin(t * math.pi * 4) * 75)
        for tr in range(1, 7):
            tp = (t - tr * 0.03) % 1.0
            tx = int(480 + math.sin(tp * math.pi * 2) * 230)
            ty = int(265 + math.sin(tp * math.pi * 4) * 75)
            d.ellipse([tx - 10 + tr, ty - 10 + tr, tx + 10 - tr, ty + 10 - tr], fill=(253, 224, 71))
        flap = math.sin(t * math.pi * 16) * 58
        d.polygon([(cx - 20, cy), (cx - 145, cy - 48 - flap), (cx - 115, cy - flap // 2)], fill=(226, 232, 240))
        d.polygon([(cx + 20, cy), (cx + 145, cy - 48 - flap), (cx + 115, cy - flap // 2)], fill=(226, 232, 240))
        d.ellipse([cx - 32, cy - 32, cx + 32, cy + 32], fill=(251, 191, 36), outline=(254, 249, 195), width=5)
        frames.append(im)
    save_gif(out, frames, 55)


def make_matrix_rain(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((3, 12, 8))
        for col_i in range(24):
            x = col_i * 40 + 10
            head = ((col_i * 73 + i * 32) % 580) - 40
            for seg in range(7):
                yy = (head - seg * 28) % 540
                g = max(55, 255 - seg * 32)
                d.rectangle([x, yy, x + 14, yy + 18], fill=(24 if seg else 185, g, 65 if seg else 185))
        # Iconic rimless sunglasses outline in center
        d.ellipse([235, 205, 455, 330], fill=(8, 12, 16), outline=(74, 222, 128), width=8)
        d.ellipse([505, 205, 725, 330], fill=(8, 12, 16), outline=(74, 222, 128), width=8)
        d.line([(455, 252), (505, 252)], fill=(74, 222, 128), width=9)
        frames.append(im)
    save_gif(out, frames, 65)


def make_totem_top(out: Path) -> None:
    frames = []
    for i in range(20):
        im, d = new_frame((14, 16, 24))
        t = i / 20.0
        d.rectangle([80, 365, 880, 540], fill=(42, 26, 18))
        cx = 480 + int(math.sin(t * math.pi * 4) * 14)
        tilt = math.sin(t * math.pi * 4) * 10
        d.ellipse([cx - 85, 375, cx + 85, 410], fill=(18, 10, 8))
        d.polygon([(cx + tilt, 130), (cx - 22 + tilt, 225), (cx + 22 + tilt, 225)], fill=(203, 213, 225))
        d.polygon([(cx - 125, 265 + tilt // 2), (cx + 125, 265 - tilt // 2), (cx, 392)], fill=(148, 163, 184), outline=(241, 245, 249), width=5)
        d.ellipse([cx - 125, 240, cx + 125, 290], fill=(226, 232, 240), outline=(251, 191, 36), width=5)
        hl_x = cx + int(math.sin(t * math.pi * 6) * 75)
        d.ellipse([hl_x - 24, 252, hl_x + 24, 276], fill=(255, 255, 255))
        frames.append(im)
    save_gif(out, frames, 60)


def make_delorean_88(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((8, 10, 24))
        t = i / 18.0
        d.rectangle([0, 360, 960, 540], fill=(18, 22, 34))
        # Twin flame tracks burning forward
        len_f = int(160 + t * 560)
        d.rectangle([100, 395, 100 + len_f, 418], fill=(249, 115, 22))
        d.rectangle([100, 445, 100 + len_f, 468], fill=(251, 191, 36))
        # DeLorean side silhouette & flux glow
        cx = 220 + int(t * 480)
        d.polygon([(cx - 120, 375), (cx - 45, 300), (cx + 60, 300), (cx + 150, 355), (cx + 145, 392), (cx - 120, 392)], fill=(148, 163, 184), outline=(56, 189, 248), width=5)
        d.ellipse([cx - 90, 360, cx - 30, 420], fill=(15, 23, 42), outline=(226, 232, 240), width=7)
        d.ellipse([cx + 45, 360, cx + 105, 420], fill=(15, 23, 42), outline=(226, 232, 240), width=7)
        # 88 MPH glowing digital LED counter bar
        d.rounded_rectangle([320, 55, 640, 165], radius=14, fill=(10, 14, 28), outline=(56, 189, 248), width=6)
        bars = 8 + (i // 3)
        for b in range(min(12, bars)):
            col = (244, 63, 94) if b >= 8 else (34, 211, 238)
            d.rectangle([345 + b * 22, 82, 360 + b * 22, 138], fill=col)
        frames.append(im)
    save_gif(out, frames, 70)


def make_terminator_eye(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((14, 6, 8))
        t = i / 18.0
        # Molten steel bubbling bottom
        d.rectangle([0, 415, 960, 540], fill=(234, 88, 12))
        d.ellipse([180 + int(math.sin(t * 6) * 40), 400, 340 + int(math.sin(t * 6) * 40), 455], fill=(253, 224, 71))
        # Chrome endoskeleton skull & glowing red optic
        d.rounded_rectangle([340, 85, 620, 385], radius=95, fill=(148, 163, 184), outline=(226, 232, 240), width=6)
        d.ellipse([385, 195, 455, 255], fill=(15, 23, 42))
        d.ellipse([505, 195, 575, 255], fill=(15, 23, 42))
        pulse = 18 + int(abs(math.sin(t * math.pi * 2)) * 12)
        d.ellipse([540 - pulse, 225 - pulse, 540 + pulse, 225 + pulse], fill=(239, 68, 68))
        d.ellipse([532, 217, 548, 233], fill=(255, 240, 240))
        d.rectangle([415, 315, 545, 360], fill=(30, 41, 59))
        for t_idx in range(6):
            d.rectangle([422 + t_idx * 20, 320, 437 + t_idx * 20, 355], fill=(226, 232, 240))
        # Red HUD scanline
        sy = int((t * 400) % 400) + 40
        d.line([(60, sy), (900, sy)], fill=(239, 68, 68), width=4)
        frames.append(im)
    save_gif(out, frames, 70)


def make_creeper_boom(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((14, 28, 48))
        d.rectangle([0, 405, 960, 540], fill=(34, 139, 34))
        d.rectangle([0, 430, 960, 540], fill=(92, 64, 51))
        cx, cy = 480, 265
        if i < 12:
            flash = i % 2 == 1 and i >= 6
            sc = 1.0 + (i / 12.0) * 0.22
            s = int(115 * sc)
            col = (240, 253, 244) if flash else (34, 197, 94)
            eye = (15, 23, 42)
            d.rectangle([cx - s, cy - s, cx + s, cy + s], fill=col, outline=(22, 101, 52), width=8)
            ew = int(42 * sc)
            d.rectangle([cx - s + ew // 2, cy - s + ew // 2, cx - 10, cy - 10], fill=eye)
            d.rectangle([cx + 10, cy - s + ew // 2, cx + s - ew // 2, cy - 10], fill=eye)
            d.rectangle([cx - 26, cy - 8, cx + 26, cy + 48], fill=eye)
            d.rectangle([cx - 48, cy + 16, cx + 48, cy + 84], fill=eye)
        else:
            k = (i - 11) * 38
            cols = [(34, 197, 94), (250, 204, 21), (56, 189, 248), (244, 63, 94)]
            for b in range(16):
                ang = (math.pi * 2 * b) / 16
                bx = cx + math.cos(ang) * k * 1.4
                by = cy + math.sin(ang) * k
                d.rectangle([bx - 16, by - 16, bx + 16, by + 16], fill=cols[b % 4])
        frames.append(im)
    save_gif(out, frames, 75)


def make_julius_horse(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((24, 16, 46))
        t = i / 18.0
        bob = int(math.sin(t * math.pi * 4) * 10)
        jaw = int(abs(math.sin(t * math.pi * 6)) * 22)
        d.ellipse([260, 410, 700, 480], fill=(15, 10, 30))
        d.polygon([(380, 390), (420, 210 + bob), (540, 210 + bob), (560, 390)], fill=(146, 64, 14))
        d.ellipse([395, 110 + bob, 575, 255 + bob], fill=(180, 83, 9))
        d.ellipse([490, 175 + bob + jaw, 625, 265 + bob + jaw], fill=(217, 119, 6))
        d.ellipse([440, 140 + bob, 495, 195 + bob], fill=(255, 255, 255))
        d.ellipse([465, 156 + bob, 485, 180 + bob], fill=(15, 23, 42))
        d.ellipse([505, 140 + bob, 555, 192 + bob], fill=(255, 255, 255))
        d.ellipse([524, 156 + bob, 544, 180 + bob], fill=(15, 23, 42))
        d.arc([405, 92 + bob, 555, 152 + bob], 190, 350, fill=(250, 204, 21), width=12)
        frames.append(im)
    save_gif(out, frames, 70)


def make_solo_arise(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((8, 6, 22))
        t = i / 18.0
        for p in range(12):
            px = 220 + (p * 48)
            py = int(500 - ((t * 420 + p * 37) % 440))
            rr = 8 + (p % 4) * 4
            d.ellipse([px - rr, py - rr, px + rr, py + rr], fill=(139, 92, 246))
        d.polygon([(480, 90), (350, 380), (610, 380)], fill=(30, 27, 75), outline=(168, 85, 247), width=6)
        d.ellipse([415, 155, 545, 265], fill=(15, 23, 42), outline=(56, 189, 248), width=5)
        pulse = 12 + int(abs(math.sin(t * math.pi * 4)) * 8)
        d.ellipse([450 - pulse // 2, 205 - pulse // 3, 468 + pulse // 2, 218 + pulse // 3], fill=(56, 189, 248))
        d.ellipse([492 - pulse // 2, 205 - pulse // 3, 510 + pulse // 2, 218 + pulse // 3], fill=(56, 189, 248))
        frames.append(im)
    save_gif(out, frames, 65)


def make_greenscreen_magic(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((14, 165, 68))
        t = i / 18.0
        bob = int(math.sin(t * math.pi * 4) * 6)
        phase = i % 18
        if phase < 9:
            # Green screen studio with actor wearing a bright green hoodie
            d.rectangle([60, 40, 900, 500], fill=(22, 195, 78), outline=(187, 247, 208), width=4)
            # Torso in same chroma green fading out cleanly
            col_body = (22, 180, 74) if phase < 4 else (22, 195, 78)
            d.rounded_rectangle([395, 225 + bob, 565, 455 + bob], radius=36, fill=col_body, outline=(134, 239, 172), width=3 if phase < 6 else 1)
        else:
            # Space background magically keyed in! Body disappears -> floating head!
            d.rectangle([60, 40, 900, 500], fill=(10, 14, 42), outline=(56, 189, 248), width=4)
            for s in range(18):
                sx = 100 + ((s * 97 + i * 19) % 760)
                sy = 70 + ((s * 59) % 390)
                d.ellipse([sx - 3, sy - 3, sx + 3, sy + 3], fill=(248, 250, 252))
            d.ellipse([690, 90, 810, 210], fill=(245, 158, 11))
            d.ellipse([398, 225 + bob, 562, 455 + bob], outline=(34, 211, 238), width=2)
        # Head always visible & surprised eyes!
        d.ellipse([425, 115 + bob, 535, 225 + bob], fill=(254, 215, 170), outline=(15, 23, 42), width=4)
        d.arc([430, 108 + bob, 530, 165 + bob], 180, 360, fill=(69, 26, 3), width=18)
        d.ellipse([452, 155 + bob, 470, 175 + bob], fill=(255, 255, 255))
        d.ellipse([490, 155 + bob, 508, 175 + bob], fill=(255, 255, 255))
        d.ellipse([458, 161 + bob, 466, 171 + bob], fill=(15, 23, 42))
        d.ellipse([496, 161 + bob, 504, 171 + bob], fill=(15, 23, 42))
        d.ellipse([468, 188 + bob, 492, 206 + bob], fill=(153, 27, 27))
        frames.append(im)
    save_gif(out, frames, 95)


def make_mocap_suit(out: Path) -> None:
    frames = []
    for i in range(16):
        im, d = new_frame((10, 15, 34))
        t = i / 16.0
        jump = int(abs(math.sin(t * math.pi * 2)) * 42)
        arm = int(math.sin(t * math.pi * 4) * 28)
        # Left: actor in tight suit covered with white ping-pong tracker balls
        ax = 290
        ay = 260 - jump
        d.line([(ax, ay - 45), (ax, ay + 45)], fill=(30, 41, 59), width=36)
        d.line([(ax, ay - 25), (ax - 55, ay - arm)], fill=(30, 41, 59), width=18)
        d.line([(ax, ay - 25), (ax + 55, ay + arm)], fill=(30, 41, 59), width=18)
        d.line([(ax - 12, ay + 45), (ax - 32, ay + 125)], fill=(30, 41, 59), width=20)
        d.line([(ax + 12, ay + 45), (ax + 32, ay + 125)], fill=(30, 41, 59), width=20)
        d.ellipse([ax - 32, ay - 108, ax + 32, ay - 44], fill=(254, 215, 170))
        # White ping-pong tracking markers!
        for mx, my in [(ax, ay - 35), (ax, ay + 10), (ax - 55, ay - arm), (ax + 55, ay + arm), (ax - 32, ay + 125), (ax + 32, ay + 125), (ax - 16, ay - 78), (ax + 16, ay - 78)]:
            d.ellipse([mx - 8, my - 8, mx + 8, my + 8], fill=(248, 250, 252), outline=(56, 189, 248), width=2)
        # Signal arrow
        d.line([(405, 250), (545, 250)], fill=(56, 189, 248), width=6)
        # Right: giant green CGI Hulk mirroring motion!
        gx = 670
        gy = 245 - jump
        d.rounded_rectangle([gx - 68, gy - 70, gx + 68, gy + 55], radius=24, fill=(22, 163, 74), outline=(134, 239, 172), width=4)
        d.line([(gx - 65, gy - 35), (gx - 120, gy - arm)], fill=(22, 163, 74), width=34)
        d.line([(gx + 65, gy - 35), (gx + 120, gy + arm)], fill=(22, 163, 74), width=34)
        d.line([(gx - 28, gy + 55), (gx - 42, gy + 145)], fill=(126, 34, 206), width=34)
        d.line([(gx + 28, gy + 55), (gx + 42, gy + 145)], fill=(126, 34, 206), width=34)
        d.ellipse([gx - 42, gy - 135, gx + 42, gy - 55], fill=(34, 197, 94), outline=(187, 247, 208), width=3)
        frames.append(im)
    save_gif(out, frames, 70)


def make_thing_hand(out: Path) -> None:
    frames = []
    for i in range(16):
        im, d = new_frame((14, 10, 28))
        t = i / 16.0
        cx = int(280 + math.sin(t * math.pi * 2) * 180)
        bob = int(abs(math.cos(t * math.pi * 4)) * 12)
        # Stone castle floor line
        d.rectangle([0, 390, 960, 540], fill=(30, 27, 55))
        d.ellipse([cx - 85, 378, cx + 85, 422], fill=(8, 6, 18))
        # Five fingers walking like spider!
        f1 = int(math.sin(t * math.pi * 4) * 18)
        f2 = -f1
        for fx, off in [(-54, f1), (-24, f2), (8, f1), (38, f2), (66, f1)]:
            d.line([(cx + fx * 0.5, 255 - bob), (cx + fx, 330 - bob), (cx + fx + 6, 392 + off)], fill=(238, 198, 164), width=22)
        # Palm + wrist cuff with stitches (Thing!)
        d.rounded_rectangle([cx - 52, 205 - bob, cx + 52, 285 - bob], radius=24, fill=(238, 198, 164), outline=(180, 120, 90), width=4)
        d.line([(cx - 32, 240 - bob), (cx + 32, 240 - bob)], fill=(127, 29, 29), width=4)
        for sx in range(-22, 26, 14):
            d.line([(cx + sx, 232 - bob), (cx + sx, 248 - bob)], fill=(127, 29, 29), width=4)
        frames.append(im)
    save_gif(out, frames, 65)


def make_ironman_arc(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((18, 8, 14))
        t = i / 18.0
        pulse = int(abs(math.sin(t * math.pi * 2)) * 24)
        # Crimson-gold Iron Man chest armor glow + Arc Reactor
        d.polygon([(240, 110), (720, 110), (820, 320), (650, 500), (310, 500), (140, 320)], fill=(127, 29, 29), outline=(250, 204, 21), width=8)
        d.ellipse([360 - pulse // 2, 160 - pulse // 2, 600 + pulse // 2, 400 + pulse // 2], fill=(56, 189, 248))
        d.ellipse([395, 195, 565, 365], fill=(14, 165, 233), outline=(224, 242, 254), width=10)
        d.polygon([(480, 222), (426, 322), (534, 322)], fill=(224, 242, 254))
        for k in range(6):
            ang = t * math.pi * 2 + k * math.pi / 3
            sx = 480 + int(math.cos(ang) * (135 + pulse))
            sy = 280 + int(math.sin(ang) * (135 + pulse))
            d.ellipse([sx - 7, sy - 7, sx + 7, sy + 7], fill=(250, 204, 21))
        frames.append(im)
    save_gif(out, frames, 65)


def make_squid_shapes(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((14, 10, 20))
        t = i / 18.0
        bob = int(math.sin(t * math.pi * 4) * 14)
        pink = (244, 63, 94) if (i % 6 < 4) else (251, 113, 133)
        d.rounded_rectangle([140, 120, 820, 420], radius=34, fill=(28, 22, 34), outline=pink, width=6)
        d.ellipse([215, 195 + bob, 355, 335 + bob], outline=pink, width=16)
        d.polygon([(480, 190 - bob), (400, 335 - bob), (560, 335 - bob)], outline=pink, width=16)
        d.rectangle([605, 195 + bob, 745, 335 + bob], outline=pink, width=16)
        frames.append(im)
    save_gif(out, frames, 75)


def make_dandadan_turbo(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((12, 10, 30))
        t = i / 18.0
        ux = 260 + int(math.sin(t * math.pi * 2) * 85)
        d.polygon([(ux - 70, 145), (ux + 70, 145), (ux + 145, 440), (ux - 145, 440)], fill=(34, 197, 94))
        d.ellipse([ux - 105, 90, ux + 105, 145], fill=(148, 163, 184), outline=(226, 232, 240), width=4)
        d.ellipse([ux - 52, 65, ux + 52, 115], fill=(56, 189, 248))
        # Turbo Granny Maneki-neko bouncing!
        cy = 310 + int(abs(math.cos(t * math.pi * 4)) * 32)
        d.ellipse([540, cy - 80, 740, cy + 120], fill=(248, 250, 252), outline=(239, 68, 68), width=8)
        d.polygon([(565, cy - 55), (540, cy - 125), (610, cy - 80)], fill=(239, 68, 68))
        d.polygon([(715, cy - 55), (740, cy - 125), (670, cy - 80)], fill=(239, 68, 68))
        d.ellipse([590, cy - 18, 622, cy + 14], fill=(15, 23, 42))
        d.ellipse([658, cy - 18, 690, cy + 14], fill=(15, 23, 42))
        d.ellipse([616, cy + 32, 664, cy + 56], fill=(250, 204, 21))
        frames.append(im)
    save_gif(out, frames, 70)


def make_anxiety_console(out: Path) -> None:
    frames = []
    for i in range(18):
        im, d = new_frame((22, 14, 38))
        t = i / 18.0
        d.rounded_rectangle([180, 290, 780, 445], radius=34, fill=(51, 65, 85), outline=(148, 163, 184), width=5)
        cols = [(250, 204, 21), (56, 189, 248), (239, 68, 68), (168, 85, 247), (34, 197, 94)]
        for k, c in enumerate(cols):
            by = 195 + int(math.sin(t * math.pi * 4 + k) * 14)
            bx = 230 + k * 125
            d.ellipse([bx - 42, by - 42, bx + 42, by + 42], fill=c, outline=(248, 250, 252), width=4)
        # Orange Anxiety panic button flashing!
        flash = (249, 115, 22) if (i % 4 < 2) else (254, 215, 170)
        d.ellipse([430, 322, 530, 412], fill=flash, outline=(255, 237, 213), width=6)
        frames.append(im)
    save_gif(out, frames, 75)


def generate_all_gifs(media_dir: Path) -> list[Path]:
    jobs = [
        ("gif_pixar_lamp.gif", make_pixar_lamp),
        ("gif_clapper_24fps.gif", make_clapper_24fps),
        ("gif_genie_lamp.gif", make_genie_lamp),
        ("gif_pokeball.gif", make_pokeball),
        ("gif_glass_slipper.gif", make_glass_slipper),
        ("gif_lightsaber.gif", make_lightsaber),
        ("gif_spider_web.gif", make_spider_web),
        ("gif_magic_snitch.gif", make_magic_snitch),
        ("gif_matrix_rain.gif", make_matrix_rain),
        ("gif_totem_top.gif", make_totem_top),
        ("gif_delorean_88.gif", make_delorean_88),
        ("gif_terminator_eye.gif", make_terminator_eye),
        ("gif_creeper_boom.gif", make_creeper_boom),
        ("gif_julius_horse.gif", make_julius_horse),
        ("gif_solo_arise.gif", make_solo_arise),
        ("gif_greenscreen_magic.gif", make_greenscreen_magic),
        ("gif_mocap_suit.gif", make_mocap_suit),
        ("gif_thing_hand.gif", make_thing_hand),
        ("gif_ironman_arc.gif", make_ironman_arc),
        ("gif_squid_shapes.gif", make_squid_shapes),
        ("gif_dandadan_turbo.gif", make_dandadan_turbo),
        ("gif_anxiety_console.gif", make_anxiety_console),
    ]
    out_files = []
    for name, fn in jobs:
        p = media_dir / name
        fn(p)
        out_files.append(p)
    return out_files
