#!/usr/bin/env python3
"""Verifica sintaxe/balanceamento dos módulos JS do projeto.

Usa um scanner de strings/comentários para encontrar colchetes desbalanceados
(erro comum de edição manual) e valida com o parser do Node.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAIRS = {'(': ')', '[': ']', '{': '}'}


def scan(path):
    src = path.read_text(encoding='utf-8')
    i, n, line = 0, len(src), 1
    mode = None
    stack = []
    issues = []
    while i < n:
        ch = src[i]
        if ch == '\n':
            line += 1
            if mode == '//':
                mode = None
            i += 1
            continue
        if mode in ("'", '"', '`'):
            if ch == '\\':
                i += 2
                continue
            if ch == mode:
                mode = None
            i += 1
            continue
        if mode == '/*':
            if ch == '*' and i + 1 < n and src[i + 1] == '/':
                mode = None
                i += 2
                continue
            i += 1
            continue
        if mode == '//':
            i += 1
            continue
        if ch == '/' and i + 1 < n and src[i + 1] == '/':
            mode = '//'; i += 2; continue
        if ch == '/' and i + 1 < n and src[i + 1] == '*':
            mode = '/*'; i += 2; continue
        if ch in "'\"`":
            mode = ch; i += 1; continue
        if ch in '([{':
            stack.append((ch, line))
        elif ch in ')]}':
            if not stack:
                issues.append(f'fechamento extra {ch} na linha {line}')
            else:
                open_ch, open_line = stack.pop()
                if PAIRS[open_ch] != ch:
                    issues.append(f'{open_ch} linha {open_line} fechado com {ch} na linha {line}')
        i += 1
    for open_ch, open_line in stack:
        issues.append(f'{open_ch} aberto na linha {open_line} sem fechamento')
    return issues


def node_parse(path):
    check = subprocess.run(
        ['node', '--experimental-vm-modules', '-e', (
            "const vm=require('vm');const fs=require('fs');"
            "const src=fs.readFileSync(process.argv[1],'utf8');"
            "try{ new vm.SourceTextModule(src); console.log('OK'); }"
            "catch(e){ console.log('ERR ' + e.message); }"
        ), str(path)],
        capture_output=True, text=True,
    )
    out = (check.stdout or '').strip().splitlines()
    return out[-1] if out else 'ERR (sem saída)'


def main():
    targets = sorted(list((ROOT / 'ui' / 'js').rglob('*.js')) + list((ROOT / 'electron').glob('*.js')) + list((ROOT / 'src').rglob('*.js')))
    failed = 0
    for path in targets:
        parse = node_parse(path)
        # O parser do Node é autoritativo; o scanner só detalha onde falhou
        # (template literals com ${...} geram falsos positivos).
        issues = scan(path) if parse != 'OK' else []
        ok = parse == 'OK'
        if not ok:
            failed += 1
            print(f'✗ {path.relative_to(ROOT)}  [{parse}]')
            for issue in issues[:6]:
                print(f'    {issue}')
    print(f'\n{len(targets) - failed}/{len(targets)} arquivos OK')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
