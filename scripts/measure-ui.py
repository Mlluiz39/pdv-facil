#!/usr/bin/env python3
"""
Mede a interface de um screenshot em números objetivos:
  - altura da barra superior e posição dos grupos de texto (menu)
  - margens do conteúdo e grade de cartões (colunas, larguras, vãos)
  - altura de linha de texto (aproximação do tamanho de fonte)
  - raio aparente dos cantos dos cartões

Uso: python3 scripts/measure-ui.py <imagem.png> [--band 0:78]
"""

import argparse
import subprocess
import sys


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


def luma(raw, width, x, y):
    i = (y * width + x) * 3
    return 0.299 * raw[i] + 0.587 * raw[i + 1] + 0.114 * raw[i + 2]


def text_clusters(raw, width, y0, y1, x0=0, x1=None, threshold=150, gap=10, min_pixels=6):
    """Grupos de colunas com pixels escuros (texto/ícones) dentro de uma faixa."""
    x1 = x1 or width
    columns = []
    for x in range(x0, x1, 2):
        dark = 0
        for y in range(y0, y1, 2):
            if luma(raw, width, x, y) < threshold:
                dark += 1
        columns.append((x, dark))

    runs = []
    current = None
    last_dark_x = None
    for x, dark in columns:
        if dark >= 1:
            if current is None:
                current = [x, x]
            else:
                current[1] = x
            last_dark_x = x
        elif current is not None and last_dark_x is not None and x - last_dark_x > gap:
            runs.append(current)
            current = None
    if current is not None:
        runs.append(current)

    out = []
    for start, end in runs:
        pixels = sum(1 for x, dark in columns if start <= x <= end and dark >= 1)
        if pixels * 2 >= min_pixels:
            out.append((start, end, end - start))
    return out


def vertical_text_extent(raw, width, x0, x1, y0, y1, threshold=150):
    """Primeira e última linha com texto em uma coluna (altura da linha)."""
    first = last = None
    for y in range(y0, y1):
        dark = 0
        for x in range(x0, x1, 2):
            if luma(raw, width, x, y) < threshold:
                dark += 1
                if dark >= 2:
                    break
        if dark >= 2:
            first = y if first is None else first
            last = y
    return first, last


def horizontal_edges(raw, width, height, step=4, threshold=26):
    """Linhas onde a média muda bruscamente (limites de barra/cartão)."""
    def row_avg(y):
        total = 0
        n = 0
        for x in range(0, width, step):
            total += luma(raw, width, x, y)
            n += 1
        return total / n

    edges = []
    previous = row_avg(0)
    for y in range(1, height):
        current = row_avg(y)
        if abs(current - previous) > threshold:
            edges.append(y)
        previous = current
    grouped = []
    for y in edges:
        if grouped and y - grouped[-1][-1] <= 3:
            grouped[-1].append(y)
        else:
            grouped.append([y])
    return [group[-1] for group in grouped]


def card_columns(raw, width, height, y, step=2):
    """Intervalos horizontais de branco em uma linha (colunas de cartões)."""
    runs = []
    current = None
    for x in range(0, width, step):
        i = (y * width + x) * 3
        r, g, b = raw[i], raw[i + 1], raw[i + 2]
        is_white = r > 248 and g > 248 and b > 245
        if is_white:
            if current is None:
                current = [x, x]
            else:
                current[1] = x
        elif current is not None:
            runs.append(tuple(current))
            current = None
    if current is not None:
        runs.append(tuple(current))
    return [run for run in runs if run[1] - run[0] > 40]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('image')
    args = parser.parse_args()

    raw, width, height = load(args.image)
    print(f'# {args.image}  {width}x{height}\n')

    edges = horizontal_edges(raw, width, height)
    print('# quebras horizontais (y):', edges[:14])

    topbar_bottom = edges[0] if edges else 78
    print(f'# barra superior: y 0..{topbar_bottom}  (altura {topbar_bottom}px)')

    clusters = text_clusters(raw, width, 4, max(10, topbar_bottom - 4), gap=12)
    print('# grupos de texto na barra superior (x inicial-fim, largura):')
    for start, end, size in clusters:
        top, bottom = vertical_text_extent(raw, width, start, end, 0, topbar_bottom)
        height_px = (bottom - top + 1) if top is not None else 0
        print(f'    x {start:>4}-{end:<4} largura {size:>3}px | altura do texto {height_px:>2}px | y {top}-{bottom}')

    # margens do conteúdo: primeira/última coluna com cartão branco
    probe = min(height - 6, topbar_bottom + 120)
    runs = card_columns(raw, width, height, probe)
    if runs:
        print(f'\n# faixa y={probe} (cartões brancos):')
        for start, end in runs:
            print(f'    x {start:>4}-{end:<4} largura {end - start + 1:>4}px')
        print(f'    margem esquerda {runs[0][0]}px | margem direita {width - runs[-1][1]}px')
        if len(runs) > 1:
            gaps = [runs[i + 1][0] - runs[i][1] - 1 for i in range(len(runs) - 1)]
            print(f'    vãos entre colunas: {gaps}')

    # linhas de texto do conteúdo (para estimar tamanho de fonte)
    content_start = topbar_bottom + 10
    rows = []
    for y in range(content_start, height, 2):
        dark = 0
        for x in range(60, min(width - 60, 900), 4):
            if luma(raw, width, x, y) < 130:
                dark += 1
        rows.append((y, dark))
    bands = []
    for y, dark in rows:
        if dark >= 3:
            if bands and y - bands[-1][1] <= 4:
                bands[-1][1] = y
            else:
                bands.append([y, y])
    heights = [b[1] - b[0] + 1 for b in bands][:16]
    print(f'\n# faixas de texto no conteúdo (altura em px): {heights}')
    print('   (altura ~10-13px ≈ fonte 13-15px com acentuação)')


if __name__ == '__main__':
    sys.exit(main())
