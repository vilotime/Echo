"""Generate the Echo app icon (build/icon.png + build/icon.ico) and AppX tiles.

Mirrors the in-app brand mark: an orange rounded square with three concentric
echo rings. The MSIX/AppX tiles under build/appx are derived from the same mark
so the Store package and the NSIS installer use identical branding. Requires
Pillow (development-only dependency, not used at runtime).
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SIZE = 1024
SCALE = 3
WDIM = SIZE * SCALE
TOP = (213, 102, 67)      # #d56643
BOTTOM = (195, 86, 53)    # #c35635
CREAM = (255, 246, 235)

HERE = Path(__file__).resolve().parent


def gradient_rgba():
    yy, xx = np.mgrid[0:WDIM, 0:WDIM]
    t = (xx + yy) / (2 * (WDIM - 1))
    pixels = np.zeros((WDIM, WDIM, 4), dtype=np.uint8)
    for channel, (start, end) in enumerate(zip(TOP, BOTTOM)):
        pixels[..., channel] = (start + (end - start) * t).astype(np.uint8)
    pixels[..., 3] = 255
    return Image.fromarray(pixels, "RGBA")


def main():
    gradient = gradient_rgba()

    radius = round(300 / 1024 * WDIM)
    mask = Image.new("L", (WDIM, WDIM), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, WDIM - 1, WDIM - 1], radius=radius, fill=255
    )

    icon = Image.new("RGBA", (WDIM, WDIM), (0, 0, 0, 0))
    icon.paste(gradient, (0, 0), mask)

    # Concentric rings, matching .brand-mark in styles.css (44px reference).
    overlay = Image.new("RGBA", (WDIM, WDIM), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    center = WDIM / 2

    def ring(radius_px, stroke_px, alpha):
        half = radius_px
        draw.ellipse(
            [center - half, center - half, center + half, center + half],
            outline=CREAM + (round(alpha * 255),),
            width=round(stroke_px),
        )

    unit = WDIM / 44
    ring(17 * unit, 1.5 * unit, 0.25)
    ring(12 * unit, 1.5 * unit, 0.55)
    inner = 6 * unit
    draw.ellipse(
        [center - inner, center - inner, center + inner, center + inner],
        fill=CREAM + (255,),
    )

    icon = Image.alpha_composite(icon, overlay)
    icon = icon.resize((SIZE, SIZE), Image.Resampling.LANCZOS)

    png_path = HERE / "icon.png"
    ico_path = HERE / "icon.ico"
    icon.save(png_path, optimize=True)
    icon.save(
        ico_path,
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    # Required tiles for the Microsoft Store (MSIX/AppX) package. Use transparent
    # canvases; the package's appx.backgroundColor supplies the surrounding color.
    appx_dir = HERE / "appx"
    appx_dir.mkdir(exist_ok=True)
    for name, size in {
        "StoreLogo.png": (50, 50),
        "Square44x44Logo.png": (44, 44),
        "Square150x150Logo.png": (150, 150),
        "Wide310x150Logo.png": (310, 150),
    }.items():
        canvas = Image.new("RGBA", size, (0, 0, 0, 0))
        side = min(size)
        tile = icon.resize((side, side), Image.Resampling.LANCZOS)
        canvas.alpha_composite(tile, ((size[0] - side) // 2, (size[1] - side) // 2))
        canvas.save(appx_dir / name, optimize=True)

    print("wrote", png_path, ico_path, "and", appx_dir)


if __name__ == "__main__":
    main()
