#!/usr/bin/env python3
"""Compose the social card from a real Studio 808 screenshot (requires Pillow)."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps

SIZE = (1200, 630)
DEFAULT_OUTPUT = Path(__file__).resolve().parents[1] / 'public/media/studio-808-share.jpg'


def tracked_text(draw, position, text, font, color, tracking):
    x, y = position
    for char in text:
        draw.text((x, y), char, fill=color, font=font, anchor='lt')
        x += font.getlength(char) + tracking


def shade_for_type(image):
    width, height = image.size
    # Keep the workstation and records clear. Shade the floor and the corner
    # behind the typography instead of dimming the whole studio capture.
    pixels = bytearray(width * height)
    for y in range(height):
        floor = max(0, (y - 325) / (height - 325))
        for x in range(width):
            corner = max(0, 1 - x / 940)
            opacity = min(0.96, 0.82 * floor**1.08 * corner + 0.19 * floor**2)
            pixels[y * width + x] = round(255 * opacity)
    mask = Image.frombytes('L', image.size, bytes(pixels))
    return Image.composite(Image.new('RGB', image.size, '#110c1c'), image, mask)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('screenshot', type=Path, help='Room screenshot without controls or browser chrome')
    parser.add_argument('--fonts-dir', type=Path, required=True, help='Directory with Space Grotesk Regular and Bold')
    parser.add_argument('--trim-left', type=int, default=0, help='Pixels to trim from the left before fitting')
    parser.add_argument('--crop-y', type=float, default=0.5, help='Vertical crop between 0 (top) and 1 (bottom)')
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    if not 0 <= args.crop_y <= 1:
        parser.error('--crop-y must be between 0 and 1')

    with Image.open(args.screenshot) as source:
        source = ImageOps.exif_transpose(source).convert('RGB')
        if args.trim_left < 0 or source.width - args.trim_left < SIZE[0] or source.height < SIZE[1]:
            parser.error(f'screenshot must be at least {SIZE[0]}×{SIZE[1]} pixels after trimming')
        image = ImageOps.fit(
            source.crop((args.trim_left, 0, source.width, source.height)),
            SIZE,
            method=Image.Resampling.LANCZOS,
            centering=(0.5, args.crop_y),
        )

    image = shade_for_type(image)
    draw = ImageDraw.Draw(image)
    regular = args.fonts_dir / 'SpaceGrotesk_400Regular.ttf'
    bold = args.fonts_dir / 'SpaceGrotesk_700Bold.ttf'

    draw.rectangle((60, 447, 83, 449), fill='#f2c28f')
    tracked_text(
        draw, (95, 441), 'LY NGOC VU  /  ZHUGEZ',
        ImageFont.truetype(bold, 17), '#ffdaad', 2.5
    )
    draw.text((58, 473), 'Studio 808', font=ImageFont.truetype(bold, 78), fill='#fff7eb', anchor='lt')
    draw.text((62, 554), 'An interactive 3D portfolio', font=ImageFont.truetype(regular, 28), fill='#f6e4d8', anchor='lt')
    image.save(args.output, format='JPEG', quality=88, optimize=True, progressive=True)


if __name__ == '__main__':
    main()
