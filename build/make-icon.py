"""Generate the Echo app icon (build/icon.png + build/icon.ico) and AppX tiles.

The rounded mark is used for the NSIS/macOS/Linux icon and for Windows shell
assets where the icon is shown without a system plate. A fully opaque version
is used for the Microsoft Store listing icon, StoreLogo, and the 1:1 Store logo
box art, so Store compositing can never turn transparent corners into
white/solid blocks.

Requires Pillow (development-only dependency, not used at runtime).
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
APPX_DIR = HERE / "appx"
STORE_DIR = HERE.parent / "store"

ICO_SIZES = [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 128, 256]
TARGET_SIZES = [16, 20, 24, 30, 32, 36, 40, 48, 60, 64, 72, 80, 96, 256]
SCALE_FACTORS = [1.25, 1.5, 2, 2.5, 3, 4]


def gradient_rgba(dim=WDIM):
    yy, xx = np.mgrid[0:dim, 0:dim]
    t = (xx + yy) / (2 * (dim - 1))
    pixels = np.zeros((dim, dim, 4), dtype=np.uint8)
    for channel, (start, end) in enumerate(zip(TOP, BOTTOM)):
        pixels[..., channel] = (start + (end - start) * t).astype(np.uint8)
    pixels[..., 3] = 255
    return Image.fromarray(pixels, "RGBA")


def echo_artwork(rounded, size=SIZE):
    dim = size * SCALE
    gradient = gradient_rgba(dim)

    if rounded:
        radius = round(300 / 1024 * dim)
        mask = Image.new("L", (dim, dim), 0)
        ImageDraw.Draw(mask).rounded_rectangle(
            [0, 0, dim - 1, dim - 1], radius=radius, fill=255
        )
        icon = Image.new("RGBA", (dim, dim), (0, 0, 0, 0))
        icon.paste(gradient, (0, 0), mask)
    else:
        icon = gradient.copy()

    # Concentric rings, matching .brand-mark in styles.css (44px reference).
    overlay = Image.new("RGBA", (dim, dim), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    center = dim / 2

    def ring(radius_px, stroke_px, alpha):
        half = radius_px
        draw.ellipse(
            [center - half, center - half, center + half, center + half],
            outline=CREAM + (round(alpha * 255),),
            width=round(stroke_px),
        )

    unit = dim / 44
    ring(17 * unit, 1.5 * unit, 0.25)
    ring(12 * unit, 1.5 * unit, 0.55)
    inner = 6 * unit
    draw.ellipse(
        [center - inner, center - inner, center + inner, center + inner],
        fill=CREAM + (255,),
    )

    icon = Image.alpha_composite(icon, overlay)
    return icon.resize((size, size), Image.Resampling.LANCZOS)


def resize_tile(icon, width, height=None):
    return icon.resize((width, height or width), Image.Resampling.LANCZOS)


def wide_tile(icon, width, height):
    canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    side = min(width, height)
    tile = resize_tile(icon, side)
    canvas.alpha_composite(tile, ((width - side) // 2, (height - side) // 2))
    return canvas


def scaled_px(base, factor):
    return int(base * factor + 0.5)


def main():
    rounded = echo_artwork(rounded=True)
    opaque = echo_artwork(rounded=False)

    png_path = HERE / "icon.png"
    ico_path = HERE / "icon.ico"
    rounded.save(png_path, optimize=True)
    rounded.save(
        ico_path,
        sizes=[(size, size) for size in ICO_SIZES],
    )

    APPX_DIR.mkdir(exist_ok=True)

    # StoreLogo is shown in the Microsoft Store preview / store listing. Keep
    # it fully opaque to avoid theme-dependent white corners when composited.
    resize_tile(opaque, 50).save(APPX_DIR / "StoreLogo.png", optimize=True)
    resize_tile(rounded, 44).save(APPX_DIR / "Square44x44Logo.png", optimize=True)
    resize_tile(rounded, 150).save(
        APPX_DIR / "Square150x150Logo.png", optimize=True
    )
    wide_tile(rounded, 310, 150).save(
        APPX_DIR / "Wide310x150Logo.png", optimize=True
    )

    # Pre-scaled assets for Store and Windows shell display. The base assets
    # above are the 100% versions; these are the intermediate/high-DPI variants.
    for factor in SCALE_FACTORS:
        suffix = ".scale-" + str(int(factor * 100 + 0.5))
        resize_tile(opaque, scaled_px(50, factor)).save(
            APPX_DIR / ("StoreLogo" + suffix + ".png"), optimize=True
        )
        resize_tile(rounded, scaled_px(44, factor)).save(
            APPX_DIR / ("Square44x44Logo" + suffix + ".png"), optimize=True
        )
        resize_tile(rounded, scaled_px(150, factor)).save(
            APPX_DIR / ("Square150x150Logo" + suffix + ".png"), optimize=True
        )
        wide_tile(
            rounded,
            scaled_px(310, factor),
            scaled_px(150, factor),
        ).save(APPX_DIR / ("Wide310x150Logo" + suffix + ".png"), optimize=True)

    # Windows 10/11 use target-size app icons for the taskbar, search, and
    # Start app list. Without the two unplated theme variants Windows puts its
    # own solid plate behind the icon, which hides our rounded silhouette.
    for size in TARGET_SIZES:
        tile = resize_tile(rounded, size)
        for suffix in ("", "_altform-unplated", "_altform-lightunplated"):
            tile.save(
                APPX_DIR
                / ("Square44x44Logo.targetsize-" + str(size) + suffix + ".png"),
                optimize=True,
            )

    # Partner Center's Store listing requires a 300x300 1:1 app tile icon.
    # Upload this opaque copy so the dark-theme preview never fills transparent
    # rounded corners with a solid color.
    STORE_DIR.mkdir(exist_ok=True)
    resize_tile(opaque, 300).save(
        STORE_DIR / "listing-logo-300.png", optimize=True
    )

    # Partner Center's "Microsoft Store logos" 1:1 box art. The Store applies
    # its own corner mask, so this master must stay full-bleed and opaque.
    echo_artwork(rounded=False, size=1080).save(
        STORE_DIR / "store-logo-1080.png", optimize=True
    )

    print(
        "wrote",
        png_path,
        ico_path,
        APPX_DIR,
        "and",
        STORE_DIR / "listing-logo-300.png",
        STORE_DIR / "store-logo-1080.png",
    )


if __name__ == "__main__":
    main()
