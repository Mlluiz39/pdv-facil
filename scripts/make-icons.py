#!/usr/bin/env python3
"""
Gera o ícone do aplicativo (PNG) sem dependências externas.

Desenha um quadrado arredondado terracota com um comprovante estilizado,
usando supersampling para suavizar as bordas. Saída:
  build/icon.png        512x512 (empacotador / instalador)
  ui/assets/icon.png    256x256 (favicon / janela)
"""

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SS = 4  # fator de supersampling


def lerp(a, b, t):
    return a + (b - a) * t


def hex_rgb(value):
    value = value.lstrip('#')
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def inside_rounded_rect(x, y, x0, y0, x1, y1, radius):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = min(max(x, x0 + radius), x1 - radius)
    cy = min(max(y, y0 + radius), y1 - radius)
    if (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2:
        return True
    return (x0 + radius) <= x <= (x1 - radius) or (y0 + radius) <= y <= (y1 - radius)


def receipt_mask(x, y, size):
    """Comprovante branco com borda inferior em zigue-zague."""
    left, right = 0.285 * size, 0.715 * size
    top, bottom = 0.20 * size, 0.70 * size
    zig_bottom = 0.80 * size
    if x < left or x > right:
        return False
    if y < top:
        return False
    if y <= bottom:
        return True
    # Faixa do zigue-zague: triângulos alternados.
    notch = (right - left) / 5
    position = (x - left) % notch
    height = (notch / 2 - abs(position - notch / 2)) / (notch / 2)
    return y <= bottom + height * (zig_bottom - bottom)


def line_mask(x, y, size, index):
    top = (0.30 + index * 0.085) * size
    bottom = top + 0.038 * size
    left = 0.345 * size
    right = (0.655 if index != 2 else 0.545) * size
    return left <= x <= right and top <= y <= bottom


def shade(size):
    """Retorna uma matriz RGBA (0-255) do ícone no tamanho pedido."""
    big = size * SS
    px = bytearray(big * big * 4)
    bg_top = hex_rgb('#e5814e')
    bg_bottom = hex_rgb('#c2541f')
    bg_edge = hex_rgb('#b8481a')
    white = (255, 255, 255)
    ink = hex_rgb('#c2541f')
    radius = 0.225 * big

    for y in range(big):
        t = y / (big - 1)
        base = tuple(int(lerp(bg_top[i], bg_bottom[i], t)) for i in range(3))
        for x in range(big):
            offset = (y * big + x) * 4
            if not inside_rounded_rect(x, y, 0, 0, big - 1, big - 1, radius):
                px[offset + 3] = 0
                continue
            r, g, b = base
            # vinheta sutil nas bordas
            edge = min(x, y, big - 1 - x, big - 1 - y) / (0.06 * big)
            if edge < 1:
                r = int(lerp(bg_edge[0], r, edge))
                g = int(lerp(bg_edge[1], g, edge))
                b = int(lerp(bg_edge[2], b, edge))
            if receipt_mask(x, y, big):
                r, g, b = white
            else:
                for index in range(3):
                    if line_mask(x, y, big, index):
                        r, g, b = ink
                        break
            px[offset] = r
            px[offset + 1] = g
            px[offset + 2] = b
            px[offset + 3] = 255

    # Downsample por média de bloco (anti-aliasing).
    out = bytearray(size * size * 4)
    for y in range(size):
        for x in range(size):
            rs = gs = bs = as_ = 0
            for dy in range(SS):
                row = ((y * SS + dy) * big + x * SS) * 4
                for dx in range(SS):
                    o = row + dx * 4
                    a = px[o + 3]
                    rs += px[o] * a
                    gs += px[o + 1] * a
                    bs += px[o + 2] * a
                    as_ += a
            total = SS * SS
            o = (y * size + x) * 4
            if as_ == 0:
                out[o:o + 4] = b'\x00\x00\x00\x00'
            else:
                out[o] = round(rs / as_)
                out[o + 1] = round(gs / as_)
                out[o + 2] = round(bs / as_)
                out[o + 3] = round(as_ / total)
    return out


def write_png(path, size, rgba):
    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)  # filtro "None"
        raw.extend(rgba[y * stride:(y + 1) * stride])

    def chunk(tag, data):
        out = struct.pack('>I', len(data)) + tag + data
        return out + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)
    print(f'{path.relative_to(ROOT)}  {size}x{size}  {len(png) / 1024:.1f} KB')


def png_bytes(size, rgba):
    """Serializa RGBA em PNG (bytes) para embutir no .ico."""
    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        raw.extend(rgba[y * stride:(y + 1) * stride])

    def chunk(tag, data):
        out = struct.pack('>I', len(data)) + tag + data
        return out + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    header = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')


def write_ico(path, sizes=(16, 24, 32, 48, 64, 128, 256)):
    """ICO com uma imagem PNG por tamanho (Vista+)."""
    images = [(size, png_bytes(size, shade(size))) for size in sizes]
    header = struct.pack('<HHH', 0, 1, len(images))
    entries = b''
    offset = 6 + 16 * len(images)
    for size, data in images:
        dimension = 0 if size >= 256 else size
        entries += struct.pack('<BBBBHHII', dimension, dimension, 0, 0, 1, 32, len(data), offset)
        offset += len(data)
    blob = header + entries + b''.join(data for _, data in images)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(blob)
    print(f'{path.relative_to(ROOT)}  {", ".join(str(s) for s in sizes)}px  {len(blob) / 1024:.1f} KB')


def main():
    write_png(ROOT / 'build' / 'icon.png', 512, shade(512))
    write_png(ROOT / 'ui' / 'assets' / 'icon.png', 256, shade(256))
    write_ico(ROOT / 'build' / 'icon.ico')


if __name__ == '__main__':
    main()
