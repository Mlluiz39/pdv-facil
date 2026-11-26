#!/usr/bin/env python3
"""
Compara estruturalmente duas telas (referência x app) em uma grade de cores.

Saída:
  - concordância por célula (%)
  - mapa de diferenças ('=' igual, 'x' diferente) para inspeção
  - famílias de cor com desvio relevante

Uso: python3 scripts/compare-screens.py <referencia.png> <app.png> [--cols 96]
"""

import argparse
import subprocess
import sys
from collections import Counter

PALETTE = [
    ('C', (247, 242, 234)), ('c', (251, 247, 242)), ('W', (255, 255, 255)),
    ('-', (250, 245, 237)), ('B', (236, 225, 211)), ('b', (221, 206, 187)),
    ('T', (217, 98, 43)), ('t', (252, 231, 220)), ('G', (26, 111, 69)),
    ('g', (220, 245, 230)), ('S', (13, 126, 168)), ('s', (220, 239, 251)),
    ('V', (108, 75, 182)), ('v', (241, 232, 255)), ('A', (164, 105, 10)),
    ('a', (253, 240, 205)), ('R', (192, 38, 38)), ('r', (254, 226, 226)),
    ('P', (168, 53, 118)), ('p', (252, 228, 239)), ('I', (63, 79, 168)),
    ('i', (230, 233, 255)), ('E', (16, 121, 111)), ('e', (220, 243, 239)),
    ('K', (37, 26, 19)), ('k', (110, 97, 85)), ('D', (127, 122, 116)),
    ('d', (200, 193, 184)),
]

# famílias: variações suaves contam como equivalentes para medidas de estrutura
FAMILY = {
    'C': 'creme', 'c': 'creme', '-': 'creme', 'W': 'branco',
    'B': 'borda', 'b': 'borda', 'd': 'borda',
    'T': 'brand', 't': 'brand', 'G': 'verde', 'g': 'verde', 'E': 'verde', 'e': 'verde',
    'S': 'azul', 's': 'azul', 'I': 'azul', 'i': 'azul',
    'V': 'violeta', 'v': 'violeta', 'A': 'ambar', 'a': 'ambar',
    'R': 'vermelho', 'r': 'vermelho', 'P': 'rosa', 'p': 'rosa',
    'K': 'texto', 'k': 'texto', 'D': 'veu', '.': 'texto',
}


def load(path):
    info = subprocess.run(
        ['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path],
        capture_output=True, text=True,
    ).stdout.strip()
    width, height = [int(v) for v in info.split(',')[:2]]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         capture_output=True).stdout
    return raw, width, height


def classify(rgb):
    best, best_dist = '?', 10 ** 9
    for char, ref in PALETTE:
        dist = sum((a - b) ** 2 for a, b in zip(rgb, ref))
        if dist < best_dist:
            best, best_dist = char, dist
    return '.' if best_dist > 5200 else best


def grid_of(path, cols):
    raw, width, height = load(path)
    cell = max(1, width // cols)
    rows = max(1, height // cell)
    grid = []
    for gy in range(rows):
        line = []
        for gx in range(cols):
            x0, y0 = gx * cell, gy * cell
            x1, y1 = min(width, x0 + cell), min(height, y0 + cell)
            rs = gs = bs = n = 0
            for y in range(y0, y1, max(1, (y1 - y0) // 4)):
                base = y * width * 3
                for x in range(x0, x1, max(1, (x1 - x0) // 4)):
                    i = base + x * 3
                    rs += raw[i]; gs += raw[i + 1]; bs += raw[i + 2]; n += 1
            line.append(classify((rs // n, gs // n, bs // n)))
        grid.append(line)
    return grid, cell


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('reference')
    parser.add_argument('app')
    parser.add_argument('--cols', type=int, default=96)
    parser.add_argument('--map', action='store_true')
    args = parser.parse_args()

    ref, cell = grid_of(args.reference, args.cols)
    app, _ = grid_of(args.app, args.cols)
    rows = min(len(ref), len(app))
    cols = min(len(ref[0]), len(app[0]))

    same = 0
    total = 0
    diff_map = []
    ref_families = Counter()
    app_families = Counter()
    for gy in range(rows):
        line = []
        for gx in range(cols):
            a = FAMILY.get(ref[gy][gx], 'outro')
            b = FAMILY.get(app[gy][gx], 'outro')
            ref_families[a] += 1
            app_families[b] += 1
            total += 1
            if a == b:
                same += 1
                line.append('.')
            else:
                line.append('x')
        diff_map.append(''.join(line))

    print(f'# referência: {args.reference}')
    print(f'# app:        {args.app}')
    print(f'# grade: {cols}x{rows} (célula {cell}px)')
    print(f'# concordância estrutural: {same * 100 / total:.1f}% ({same}/{total} células)\n')

    print('# famílias (referência → app)')
    for family, count in ref_families.most_common():
        other = app_families.get(family, 0)
        delta = other - count
        flag = '' if abs(delta) <= max(12, count * 0.25) else '  ← desvio'
        print(f'  {family:>9}: {count:>5} → {other:>5}  (Δ {delta:+d}){flag}')

    if args.map:
        print('\n# mapa de diferenças ( . = igual, x = diferente )')
        for line in diff_map:
            print(line)

    return 0 if same * 100 / total >= 60 else 1


if __name__ == '__main__':
    sys.exit(main())
