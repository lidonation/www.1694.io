"""Regenerate the shell artwork with Pillow 11.3.0 (AVIF and WebP support)."""

from pathlib import Path

from PIL import Image

images = Path(__file__).resolve().parents[1] / "public" / "img"
for name in ("bgorange", "bgblue"):
    with Image.open(images / f"{name}.png") as original:
        for width in (600, original.width):
            image = original.resize(
                (width, round(original.height * width / original.width)),
                Image.Resampling.LANCZOS,
            )
            suffix = "-600" if width == 600 else ""
            for extension in ("avif", "webp"):
                image.save(images / f"{name}{suffix}.{extension}", quality=60)
