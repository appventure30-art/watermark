"""Open Graph image generator for ScrubMark share pages.

Produces a 1200×630 composite that shows the BEFORE on the left and the
AFTER on the right, separated by a glowing lime divider. Used for social
unfurls (Twitter, Slack, WhatsApp, Discord, …) when someone pastes a
ScrubMark share URL.
"""
from __future__ import annotations

import io
import os
import subprocess
import tempfile
from PIL import Image, ImageDraw, ImageFont

OG_W = 1200
OG_H = 630
LIME = "#a8ff3e"
CYAN = "#00d4ff"
BG = "#0d1117"
PANEL = "#161b22"
MUTED = "#8b949e"

FONT_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FONT_MONO = "/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf"


def _load_font(path: str, size: int) -> ImageFont.FreeTypeFont:
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


def _decode_image(blob: bytes, content_type: str) -> Image.Image:
    """For videos, grab the first frame with ffmpeg. For images, decode."""
    if content_type.startswith("video/"):
        with tempfile.TemporaryDirectory() as tmp:
            in_path = os.path.join(tmp, "in.bin")
            out_path = os.path.join(tmp, "frame.png")
            with open(in_path, "wb") as f:
                f.write(blob)
            try:
                subprocess.run(
                    [
                        "ffmpeg",
                        "-y",
                        "-i",
                        in_path,
                        "-frames:v",
                        "1",
                        "-q:v",
                        "2",
                        out_path,
                    ],
                    capture_output=True,
                    timeout=30,
                    check=False,
                )
                if os.path.exists(out_path):
                    return Image.open(out_path).convert("RGB")
            except Exception:
                pass
        # Fallback: solid panel
        return Image.new("RGB", (640, 360), PANEL)
    return Image.open(io.BytesIO(blob)).convert("RGB")


def _cover_resize(img: Image.Image, w: int, h: int) -> Image.Image:
    """Resize-and-center-crop so img fully covers a w×h frame."""
    src_w, src_h = img.size
    if src_w == 0 or src_h == 0:
        return Image.new("RGB", (w, h), PANEL)
    scale = max(w / src_w, h / src_h)
    nw = int(src_w * scale)
    nh = int(src_h * scale)
    resized = img.resize((nw, nh), Image.LANCZOS)
    left = (nw - w) // 2
    top = (nh - h) // 2
    return resized.crop((left, top, left + w, top + h))


def generate_og_image(
    before_bytes: bytes,
    after_bytes: bytes,
    before_ct: str,
    after_ct: str,
    title: str | None = None,
) -> bytes:
    bg = Image.new("RGB", (OG_W, OG_H), BG)

    half_w = OG_W // 2
    inner_h = OG_H - 90  # leave bottom band for branding
    top_pad = 0

    before_img = _cover_resize(_decode_image(before_bytes, before_ct), half_w, inner_h)
    after_img = _cover_resize(_decode_image(after_bytes, after_ct), half_w, inner_h)
    bg.paste(before_img, (0, top_pad))
    bg.paste(after_img, (half_w, top_pad))

    draw = ImageDraw.Draw(bg, "RGBA")

    # Centre divider with glow
    for off, alpha in ((6, 40), (4, 80), (2, 160), (0, 255)):
        draw.line(
            [(half_w, 0), (half_w, inner_h)],
            fill=(168, 255, 62, alpha),
            width=2 + off,
        )

    # Top labels
    label_font = _load_font(FONT_MONO, 22)
    badge_font = _load_font(FONT_BOLD, 22)
    _draw_pill(draw, 24, 24, "BEFORE", label_font, fg=(255, 255, 255), bg=(0, 0, 0, 180))
    _draw_pill(
        draw,
        OG_W - 24 - _text_width(draw, "AFTER", badge_font) - 32,
        24,
        "AFTER",
        badge_font,
        fg=(0, 0, 0),
        bg=(168, 255, 62, 255),
    )

    # Bottom brand band
    draw.rectangle([(0, OG_H - 90), (OG_W, OG_H)], fill=BG)
    draw.rectangle([(0, OG_H - 90), (OG_W, OG_H - 88)], fill=(168, 255, 62, 255))

    # Logo block
    draw.rectangle(
        [(36, OG_H - 70), (84, OG_H - 22)],
        fill=(168, 255, 62, 255),
    )
    logo_font = _load_font(FONT_BOLD, 28)
    draw.text((48, OG_H - 64), "S", font=logo_font, fill=(0, 0, 0))

    title_font = _load_font(FONT_BOLD, 30)
    sub_font = _load_font(FONT_MONO, 16)
    headline = title or "Watermark removed with ScrubMark"
    draw.text((104, OG_H - 70), headline[:60], font=title_font, fill=(255, 255, 255))
    draw.text(
        (104, OG_H - 34),
        "Free · in-browser · share before/after links",
        font=sub_font,
        fill=(139, 148, 158),
    )

    buf = io.BytesIO()
    bg.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _text_width(draw: ImageDraw.ImageDraw, text: str, font) -> int:
    try:
        left, _, right, _ = draw.textbbox((0, 0), text, font=font)
        return right - left
    except Exception:
        return len(text) * 10


def _draw_pill(draw, x, y, text, font, fg, bg):
    pad_x = 16
    pad_y = 8
    tw = _text_width(draw, text, font)
    th = font.size if hasattr(font, "size") else 20
    draw.rounded_rectangle(
        [(x, y), (x + tw + pad_x * 2, y + th + pad_y * 2)],
        radius=6,
        fill=bg,
    )
    draw.text((x + pad_x, y + pad_y - 2), text, font=font, fill=fg)
