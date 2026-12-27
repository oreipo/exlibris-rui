#!/usr/bin/env python3
"""Publica em public/capas/ as capas confirmadas (a app vai buscá-las sozinha).

capas/capas.tsv: código (o de resumos/livros.tsv), «certa» ou «opção», endereço da imagem, edição de onde veio.
«opção»: até duas linhas por livro; é o Rui que escolhe, na janela de tarefas da app.
Uso: python3 tools/publicar-capas.py   (depois commit + push)
"""
import hashlib, json, pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
out, lists = root / 'public' / 'capas', root / 'public' / 'listas'
LISTS = {'E': 'carapinha-entrada-1.json', 'Q': 'carapinha-quarto-1.json', 'C': 'carapinha-corredor-1.json'}
read = lambda p: [l.split('\t') for l in p.read_text(encoding='utf-8').splitlines() if l.strip()]
ids = {r[0]: r[1] for r in read(root / 'resumos' / 'livros.tsv')}
live = {b['id']: b for n in LISTS.values() for b in json.loads((lists / n).read_text(encoding='utf-8'))['books'] if not b.get('unknown')}
books = {k: [] for k in LISTS}
found = {}
for code, kind, url, *_ in read(root / 'capas' / 'capas.tsv'):
    if code not in ids or kind not in ('certa', 'opção'): sys.exit(f'linha errada: {code} {kind}')
    if not url.startswith('https://'): sys.exit(f'{code}: endereço sem https')
    found.setdefault(code, []).append((kind, url))
sure = 0
for code, rows in found.items():
    kinds = {k for k, _ in rows}
    if len(kinds) > 1 or len(rows) > (1 if 'certa' in kinds else 2): sys.exit(f'{code}: uma capa certa ou até duas opções')
    if ids[code] not in live: continue
    pick = {'cover': rows[0][1]} if 'certa' in kinds else {'options': [u for _, u in rows]}
    sure += 'cover' in pick
    books[code[0]].append({'id': ids[code], 'title': live[ids[code]]['title'], **pick})
out.mkdir(exist_ok=True)
files = []
for letter, name in LISTS.items():
    if not books[letter]: continue
    p = out / name
    p.write_text(json.dumps({'app': 'exlibris-rui', 'kind': 'capas', 'books': books[letter]}, ensure_ascii=False), encoding='utf-8')
    files.append({'file': name, 'version': hashlib.sha1(p.read_bytes()).hexdigest()[:12]})
(out / 'index.json').write_text(json.dumps({'files': files}, indent=0) + '\n', encoding='utf-8')
n = sum(map(len, books.values()))
print(sure, 'capas certas,', n - sure, 'para escolher,', len(live) - n, 'sem capa')
