#!/usr/bin/env python3
"""Refaz public/listas/index.json com uma versão (hash) por ficheiro.
Uso: python3 tools/publicar-listas.py  (depois commit + push)"""
import hashlib, json, pathlib
d = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'listas'
lists = [{'file': f.name, 'version': hashlib.sha1(f.read_bytes()).hexdigest()[:12]}
         for f in sorted(d.glob('*.json')) if f.name != 'index.json']
(d / 'index.json').write_text(json.dumps({'lists': lists}, indent=1) + '\n', encoding='utf-8')
print(len(lists), 'listas')
