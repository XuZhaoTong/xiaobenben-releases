from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
ASSET_DIR = ROOT / "frontend" / "assets"
SCREENSHOT_DIR = ROOT / "screenshots"


def rgba(hex_color: str, alpha: int = 255) -> tuple[int, int, int, int]:
    hex_color = hex_color.lstrip("#")
    return (
        int(hex_color[0:2], 16),
        int(hex_color[2:4], 16),
        int(hex_color[4:6], 16),
        alpha,
    )


def draw_shadowed_line(draw: ImageDraw.ImageDraw, points, fill, width: int, shadow_offset: int = 2):
    shifted = [(x + shadow_offset, y + shadow_offset) for x, y in points]
    draw.line(shifted, fill=(0, 0, 0, 170), width=width + 2, joint="curve")
    draw.line(points, fill=fill, width=width, joint="curve")


def draw_game_icon(size: int = 64) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Back plate.
    d.rounded_rectangle((7, 7, 57, 57), radius=10, fill=rgba("#071018", 210), outline=rgba("#d9a64f"), width=2)
    d.rounded_rectangle((11, 11, 53, 53), radius=7, outline=rgba("#3c2611"), width=2)

    # Crossed blades.
    gold = rgba("#f0c56b")
    dark_gold = rgba("#8c5a22")
    cyan = rgba("#2dd8cf")
    draw_shadowed_line(d, [(18, 47), (45, 20)], dark_gold, 8)
    draw_shadowed_line(d, [(18, 47), (45, 20)], gold, 4)
    draw_shadowed_line(d, [(46, 47), (19, 20)], dark_gold, 8)
    draw_shadowed_line(d, [(46, 47), (19, 20)], gold, 4)

    d.polygon([(45, 14), (51, 15), (50, 22), (43, 21)], fill=gold, outline=rgba("#fff0b5"))
    d.polygon([(19, 14), (13, 15), (14, 22), (21, 21)], fill=gold, outline=rgba("#fff0b5"))
    d.polygon([(16, 49), (21, 53), (15, 58), (10, 53)], fill=dark_gold, outline=gold)
    d.polygon([(48, 49), (43, 53), (49, 58), (54, 53)], fill=dark_gold, outline=gold)

    # Small cyan gem ties it to the app mark.
    d.polygon([(32, 25), (37, 32), (32, 39), (27, 32)], fill=cyan, outline=rgba("#f4c76a"))
    return img


def draw_players_icon(size: int = 64) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    d.rounded_rectangle((7, 7, 57, 57), radius=10, fill=rgba("#071018", 210), outline=rgba("#d9a64f"), width=2)
    d.rounded_rectangle((11, 11, 53, 53), radius=7, outline=rgba("#3c2611"), width=2)

    gold = rgba("#edc069")
    bronze = rgba("#98662b")
    cyan = rgba("#2dd8cf")

    # Side figures.
    for cx, alpha in ((23, 210), (41, 210)):
        d.ellipse((cx - 7, 18, cx + 7, 32), fill=rgba("#322116", alpha), outline=gold, width=2)
        d.rounded_rectangle((cx - 11, 34, cx + 11, 50), radius=7, fill=rgba("#121921", alpha), outline=bronze, width=2)

    # Center figure, slightly forward.
    d.ellipse((24, 14, 40, 30), fill=rgba("#3a2717"), outline=rgba("#ffe2a0"), width=2)
    d.rounded_rectangle((19, 31, 45, 53), radius=8, fill=rgba("#121921"), outline=gold, width=2)
    d.polygon([(32, 35), (38, 42), (32, 49), (26, 42)], fill=cyan, outline=rgba("#f4c76a"))
    return img


def save_scaled(src: Image.Image, name: str) -> None:
    ASSET_DIR.mkdir(parents=True, exist_ok=True)
    src.save(ASSET_DIR / f"{name}@2x.png")
    src.resize((32, 32), Image.Resampling.LANCZOS).save(ASSET_DIR / f"{name}.png")


def main() -> None:
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
    icons = {
        "nav-games": draw_game_icon(),
        "nav-players": draw_players_icon(),
    }
    for name, image in icons.items():
        save_scaled(image, name)

    preview = Image.new("RGBA", (168, 72), rgba("#070b12"))
    preview.alpha_composite(icons["nav-games"], (16, 4))
    preview.alpha_composite(icons["nav-players"], (88, 4))
    preview.save(SCREENSHOT_DIR / "nav-icons-v29.png")


if __name__ == "__main__":
    main()
