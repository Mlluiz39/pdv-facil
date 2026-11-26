#!/usr/bin/env python3
"""
Segmenta um screenshot em retângulos de cor uniforme (cartões, barras, campos)
e imprime os principais blocos com posição e tamanho em pixels.

Uso: python3 scripts/segment-screen.py <imagem.png> [--min-area 4000] [--top 30]
"""

import argparse
import subprocess
import sys
from collections import deque


def load(path):
    info = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path],
        capture_output=True, text=True,
    ).stdout.strip()
    width, height = [int(v) for v in info.split(',')[:2]]
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        capture_output=True,
    ).stdout
    return raw, width, height


def quantize(rgb, step=10):
    return tuple((value // step) * step for value in rgb)


def segment(path, min_area=4000, min_side=16, step=3):
    raw, width, height = load(path)
    # amostragem (grade) para acelerar
    cols, rows = width // step, height // step
    labels = [[None] * cols for _ in range(rows)]
    colors = []
    for gy in range(rows):
        base = gy * step * width * 3
        for gx in range(cols):
            i = base + gx * step * 3
            labels[gy][gx] = quantize((raw[i], raw[i + 1], raw[i + 2]))

    seen = [[False] * cols for _ in range(rows)]
    blobs = []
    for gy in range(rows):
        for gx in range(cols):
            if seen[gy][gx]:
                continue
            color = labels[gy][gx]
            queue = deque([(gx, gy)])
            seen[gy][gx] = True
            count = 0
            x0 = x1 = gx
            y0 = y1 = gy
            while queue:
                cx, cy = queue.popleft()
                count += 1
                x0 = min(x0, cx); x1 = max(x1, cx)
                y0 = min(y0, cy); y1 = max(y1, cy)
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < cols and 0 <= ny < rows and not seen[ny][nx] and labels[ny][nx] == color:
                        seen[ny][nx] = True
                        queue.append((nx, ny))
            area = count * step * step
            w = (x1 - x0 + 1) * step
            h = (y1 - y0 + 1) * step
            if area >= min_area and w >= min_side and h >= min_side:
                blobs.append({
                    'x': x0 * step, 'y': y0 * step, 'w': w, 'h': h,
                    'area': area, 'color': color,
                    'fill': area / max(1, w * h),
                })
    blobs.sort(key=lambda b: -b['area'])
    return blobs


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('image')
    parser.add_argument('--min-area', type=int, default=3000)
    parser.add_argument('--top', type=int, default=28)
    args = parser.parse_args()

    blobs = segment(args.image, min_area=args.min_area)
    print(f'# {args.image} — {len(blobs)} blocos (área >= {args.min_area}px²)\n')
    print(f'{"#":>3} {"posição":>16} {"tamanho":>12} {"área":>8} {"preench.":>8}  cor')
    for index, blob in enumerate(blobs[: args.top]):
        r, g, b = blob['color']
        print(
            f'{index:>3} ({blob["x"]:>4},{blob["y"]:>4})   {blob["w"]:>5}x{blob["h"]:<5} '
            f'{blob["area"]:>8} {blob["fill"]*100:>7.0f}%  #{r:02x}{g:02x}{b:02x}'
        )


if __name__ == '__main__':
    sys.exit(main())
