#!/usr/bin/env python3
"""Refaz public/listas/index.json com uma versão (hash) por ficheiro.
Uso: python3 tools/publicar-listas.py [--retirar ficheiro.json ...]  (depois commit + push)
- Listas ativas: public/listas/*.json
- Retirar uma lista (ex.: a de teste): --retirar casa-escritorio-1.json
  O ficheiro passa para public/listas/retiradas/ e a app tira esses livros
  (menos os que tenham citações, empréstimos, edições ou estado mudado à mão)."""
import hashlib, json, pathlib, sys, shutil
d = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'listas'
old = d / 'retiradas'
args = sys.argv[1:]
if args[:1] == ['--retirar']:
    old.mkdir(exist_ok=True)
    for f in args[1:]:
        shutil.move(str(d / f), str(old / f))
lists = [{'file': f.name, 'version': hashlib.sha1(f.read_bytes()).hexdigest()[:12]}
         for f in sorted(d.glob('*.json')) if f.name != 'index.json']
removed = [f'retiradas/{f.name}' for f in sorted(old.glob('*.json'))] if old.exists() else []
(d / 'index.json').write_text(json.dumps({'lists': lists, 'removed': removed}, indent=1) + '\n', encoding='utf-8')
print(len(lists), 'listas ativas,', len(removed), 'retiradas')
