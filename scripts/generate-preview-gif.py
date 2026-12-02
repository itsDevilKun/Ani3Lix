#!/usr/bin/env python3
"""Generate a 640x360 animated Liquid Glass preview GIF for Telegram Mini App."""

import math
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 640, 360
FRAMES = 32
DEFAULT_LOGO = Path(
    "/data/user/0/ai.antigem/files/home/.gemini/antigravity-cli/brain/"
    "147587bc-9f34-48e6-a583-e0d62849ba5f/.user_uploaded/media_1796147242051_c6746169.jpg"
)
OUT_PATH = Path(__file__).resolve().parent.parent / "docs" / "ani3lix-preview.gif"


def load_font(size: int, bold: bool = False):
    candidates = [
        "/system/fonts/Roboto-Bold.ttf" if bold else "/system/fonts/Roboto-Regular.ttf",
        "/system/fonts/NotoSans-Bold.ttf" if bold else "/system/fonts/NotoSans-Regular.ttf",
        "/data/user/0/ai.antigem/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    ]
    for path in candidates:
        try:
            return ImageFont.truetype(path, size)
        except Exception:
            pass
    return ImageFont.load_default()


def generate_gif(logo_path: Path, out_path: Path):
    font_title = load_font(46, bold=True)
    font_sub = load_font(18, bold=True)
    font_pill = load_font(13, bold=True)

    raw_logo = Image.open(logo_path).convert("RGBA").resize((164, 164), Image.Resampling.LANCZOS)
    mask = Image.new("L", (164, 164), 0)
    ImageDraw.Draw(mask).ellipse((2, 2, 162, 162), fill=255)
    logo_circle = Image.new("RGBA", (164, 164), (0, 0, 0, 0))
    logo_circle.paste(raw_logo, (0, 0), mask)

    frames = []

    for f in range(FRAMES):
        t = f / FRAMES
        angle = t * 2 * math.pi

        bg = Image.new("RGBA", (W, H), (10, 11, 16, 255))

        # Animated ambient glow orbs
        orbs = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(orbs)
        ox1 = int(120 + 45 * math.cos(angle))
        oy1 = int(95 + 30 * math.sin(angle))
        od.ellipse((ox1 - 150, oy1 - 150, ox1 + 150, oy1 + 150), fill=(225, 29, 72, 115))

        ox2 = int(510 + 40 * math.sin(angle))
        oy2 = int(260 + 28 * math.cos(angle))
        od.ellipse((ox2 - 160, oy2 - 160, ox2 + 160, oy2 + 160), fill=(124, 58, 237, 110))
        orbs = orbs.filter(ImageFilter.GaussianBlur(55))
        bg = Image.alpha_composite(bg, orbs)

        # Frosted glass card + top specular edge
        card = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        cd = ImageDraw.Draw(card)
        cd.rounded_rectangle(
            (28, 26, W - 28, H - 26),
            radius=28,
            fill=(255, 255, 255, 18),
            outline=(255, 255, 255, 52),
            width=2,
        )
        cd.line((56, 27, W - 56, 27), fill=(255, 255, 255, 95), width=2)

        # Sweeping gloss sheen across the card
        sheen_x = int(-160 + t * (W + 320))
        sheen = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sd = ImageDraw.Draw(sheen)
        sd.polygon(
            [(sheen_x, 26), (sheen_x + 90, 26), (sheen_x - 30, H - 26), (sheen_x - 120, H - 26)],
            fill=(255, 255, 255, 22),
        )
        sheen_mask = Image.new("L", (W, H), 0)
        ImageDraw.Draw(sheen_mask).rounded_rectangle((28, 26, W - 28, H - 26), radius=28, fill=255)
        sheen_clipped = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        sheen_clipped.paste(sheen, (0, 0), sheen_mask)

        bg = Image.alpha_composite(bg, card)
        bg = Image.alpha_composite(bg, sheen_clipped)

        # Pulsing outer ring around circular logo
        pulse = 0.5 + 0.5 * math.sin(angle)
        ring_alpha = int(120 + 110 * pulse)
        lx, ly = 64, 98
        ring = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        ImageDraw.Draw(ring).ellipse(
            (lx - 8, ly - 8, lx + 172, ly + 172),
            outline=(244, 63, 94, ring_alpha),
            width=4,
        )
        bg = Image.alpha_composite(bg, ring.filter(ImageFilter.GaussianBlur(3)))
        bg.paste(logo_circle, (lx, ly), logo_circle)

        draw = ImageDraw.Draw(bg)
        tx, ty = 262, 92
        draw.text((tx, ty), "Ani3", font=font_title, fill=(255, 255, 255, 255))
        ani_w = draw.textlength("Ani3", font=font_title)
        draw.text((tx + ani_w, ty), "Lix", font=font_title, fill=(244, 63, 94, 255))
        draw.text((tx, ty + 58), "ANIME STREAMING", font=font_sub, fill=(228, 228, 235, 235))

        pills = ["SUB & DUB", "1080P HD", "NO ADS"]
        px, py = tx, ty + 96
        for i, label in enumerate(pills):
            pw = int(draw.textlength(label, font=font_pill)) + 22
            is_lit = (f // 10) % len(pills) == i
            fill_col = (225, 29, 72, 220) if is_lit else (255, 255, 255, 28)
            outline_col = (255, 255, 255, 110) if is_lit else (255, 255, 255, 55)
            draw.rounded_rectangle(
                (px, py, px + pw, py + 28),
                radius=14,
                fill=fill_col,
                outline=outline_col,
                width=1,
            )
            draw.text((px + 11, py + 6), label, font=font_pill, fill=(255, 255, 255, 255))
            px += pw + 8

        draw.text((tx, py + 44), "t.me/Ani3Lix_File_bot", font=font_pill, fill=(161, 161, 170, 220))
        frames.append(bg.convert("P", palette=Image.Palette.ADAPTIVE, colors=256))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        out_path,
        save_all=True,
        append_images=frames[1:],
        duration=55,
        loop=0,
        optimize=True,
    )
    print(f"Generated {out_path} ({out_path.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    logo = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_LOGO
    generate_gif(logo, OUT_PATH)
