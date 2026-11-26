#!/usr/bin/env python3
"""
Analisa a estrutura visual de um screenshot (referência ou app) e imprime um
"mapa" em texto legível — para comparar layout sem depender de olhar a imagem.

Uso:
  python3 scripts/analyze-screen.py <imagem.png> [--cols 100] [--legend] [--edges]

Saída:
  - mapa de células (cada célula ~13 px), com um caractere por família de cor
  - legenda com contagens
  - (opcional) bordas verticais/horizontais dominantes
"""

import argparse
import subprocess
import sys
from collections import Counter

# Paleta de referência do design (tolera variações de renderização).
PALETTE = [
    ('C', (247, 242, 234), 'creme (fundo)'),
    ('c', (251, 247, 242), 'creme claro (painel)'),
    ('W', (255, 255, 255), 'branco (cartão)'),
    ('-', (250, 245, 237), 'creme muito claro'),
    ('B', (236, 225, 211), 'borda clara'),
    ('b', (221, 206, 187), 'borda média'),
    ('T', (217, 98, 43), 'terracota (ação)'),
    ('t', (252, 231, 220), 'terracota suave'),
    ('G', (26, 111, 69), 'verde (confirmação)'),
    ('g', (220, 245, 230), 'verde suave'),
    ('S', (13, 126, 168), 'azul'),
    ('s', (220, 239, 251), 'azul suave'),
    ('V', (108, 75, 182), 'violeta'),
    ('v', (241, 232, 255), 'violeta suave'),
    ('A', (164, 105, 10), 'âmbar'),
    ('a', (253, 240, 205), 'âmbar suave'),
    ('R', (192, 38, 38), 'vermelho'),
    ('r', (254, 226, 226), 'vermelho suave'),
    ('P', (168, 53, 118), 'rosa'),
    ('p', (252, 228, 239), 'rosa suave'),
    ('I', (63, 79, 168), 'índigo'),
    ('i', (230, 233, 255), 'índigo suave'),
    ('E', (16, 121, 111), 'verde-água'),
    ('e', (220, 243, 239), 'verde-água suave'),
    ('K', (37, 26, 19), 'texto escuro'),
    ('k', (110, 97, 85), 'texto cinza'),
    ('D', (127, 122, 116), 'véu escuro (modal)'),
    ('d', (200, 193, 184), 'cinza claro'),
]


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


def classify(rgb):
    best, best_dist = '?', 10 ** 9
    for char, ref, _ in PALETTE:
        dist = sum((a - b) ** 2 for a, b in zip(rgb, ref))
        if dist < best_dist:
            best, best_dist = char, dist
    # longe de tudo → ruído (texto fino, antialiasing, ícones)
    if best_dist > 5200:
        return '.'
    return best


def cell_colors(raw, width, height, cols):
    cell_w = max(1, width // cols)
    rows = max(1, height // cell_w)
    grid = []
    for gy in range(rows):
        line = []
        y0 = gy * cell_w
        y1 = min(height, y0 + cell_w)
        for gx in range(cols):
            x0 = gx * cell_w
            x1 = min(width, x0 + cell_w)
            rs = gs = bs = n = 0
            step_y = max(1, (y1 - y0) // 4)
            step_x = max(1, (x1 - x0) // 4)
            for y in range(y0, y1, step_y):
                base = y * width * 3
                for x in range(x0, x1, step_x):
                    i = base + x * 3
                    rs += raw[i]
                    gs += raw[i + 1]
                    bs += raw[i + 2]
                    n += 1
            line.append((rs // n, gs // n, bs // n))
        grid.append(line)
    return grid, cell_w


def dominant_edges(raw, width, height):
    """Colunas/linhas onde a cor muda de forma consistente (fronteiras de painel)."""
    def column_profile(x):
        rs = gs = bs = n = 0
        for y in range(0, height, 7):
            i = (y * width + x) * 3
            rs += raw[i]
            gs += raw[i + 1]
            bs += raw[i + 2]
            n += 1
        return (rs // n, gs // n, bs // n)

    vertical = []
    previous = column_profile(0)
    for x in range(1, width):
        current = column_profile(x)
        if sum(abs(a - b) for a, b in zip(current, previous)) > 30:
            vertical.append(x)
        previous = current

    def row_profile(y):
        rs = gs = bs = n = 0
        for x in range(0, width, 7):
            i = (y * width + x) * 3
            rs += raw[i]
            gs += raw[i + 1]
            bs += raw[i + 2]
            n += 1
        return (rs // n, gs // n, bs // n)

    horizontal = []
    previous = row_profile(0)
    for y in range(1, height):
        current = row_profile(y)
        if sum(abs(a - b) for a, b in zip(current, previous)) > 30:
            horizontal.append(y)
        previous = current

    def group(values, gap=6):
        out = []
        for value in values:
            if out and value - out[-1][-1] <= gap:
                out[-1].append(value)
            else:
                out.append([value])
        return [group[-1] for group in out]

    return group(vertical), group(horizontal)


def color_regions(grid, chars, min_cells=8):
    """Caixas delimitadoras por caractere (procura grosseira de blocos)."""
    boxes = {}
    for gy, line in enumerate(grid):
        for gx, rgb in enumerate(line):
            char = classify(rgb)
            if char not in chars:
                continue
            entry = boxes.setdefault(char, [gx, gy, gx, gy, 0])
            entry[0] = min(entry[0], gx)
            entry[1] = min(entry[1], gy)
            entry[2] = max(entry[2], gx)
            entry[3] = max(entry[3], gy)
            entry[4] += 1
    return {char: box for char, box in boxes.items() if box[4] >= min_cells}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('image')
    parser.add_argument('--cols', type=int, default=100)
    parser.add_argument('--edges', action='store_true')
    args = parser.parse_args()

    raw, width, height = load(args.image)
    grid, cell = cell_colors(raw, width, height, args.cols)
    print(f'# {args.image}  {width}x{height}  grade {args.cols}x{len(grid)} (célula {cell}px)\n')

    counts = Counter()
    for gy, line in enumerate(grid):
        chars = []
        for rgb in line:
            char = classify(rgb)
            counts[char] += 1
            chars.append(char)
        print(''.join(chars))

    print('\n# legenda')
    for char, _rgb, label in PALETTE:
        if counts.get(char):
            print(f'  {char}  {counts[char]:5d} células  {label}')
    if counts.get('.'):
        print(f'  .  {counts["."]:5d} células  detalhe/texto fino/ícone')
    if counts.get('?'):
        print(f'  ?  {counts["?"]:5d} células  fora da paleta')

    # maiores blocos por família
    print('\n# blocos (coluna/linha inicial → final)')
    for char in ['W', 'C', 't', 'g', 's', 'T', 'G', 'D', 'B']:
        regions = color_regions(grid, {char})
        if char not in regions:
            continue
        x0, y0, x1, y1, n = regions[char]
        px = lambda v: v * cell
        print(f'  {char}: x {px(x0)}-{px(x1 + 1)} | y {px(y0)}-{px(y1 + 1)} | {n} células')

    if args.edges:
        vertical, horizontal = dominant_edges(raw, width, height)
        print('\n# bordas verticais (x):', vertical[:40])
        print('# bordas horizontais (y):', horizontal[:40])


if __name__ == '__main__':
    sys.exit(main())
