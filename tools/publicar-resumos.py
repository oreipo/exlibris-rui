#!/usr/bin/env python3
"""Junta os resumos escritos em resumos/*.txt e publica-os em public/resumos/ (a app vai buscá-los sozinha).

resumos/livros.tsv   código, id, título e autor de cada livro (o código não muda; livros novos entram no fim)
resumos/*.txt        um bloco por livro:
    #E012 | género | tema; tema | palavra; palavra
    @autor: Nome; Nome          (opcional: livro sem autor na lombada, autor encontrado por pesquisa)
    @nota: o que há a confirmar (opcional: vai para «A confirmar»)
    @citação: …                 (opcional: só citações verdadeiras)
    @igual: E010                (opcional: usa o resumo de outro livro)
    Parágrafos do resumo, separados por linha em branco.

Uso: python3 tools/publicar-resumos.py   (depois commit + push)
Os livros destas listas ainda sem resumo ficam em «pending»: a IA do telemóvel não gasta a chave neles.
"""
import hashlib, json, pathlib, re, sys
root = pathlib.Path(__file__).resolve().parent.parent
src, out, lists = root / 'resumos', root / 'public' / 'resumos', root / 'public' / 'listas'
LISTS = {'E': 'carapinha-entrada-1.json', 'Q': 'carapinha-quarto-1.json', 'C': 'carapinha-corredor-1.json'}

tsv = src / 'livros.tsv'
rows = [l.split('\t') for l in tsv.read_text(encoding='utf-8').splitlines()] if tsv.exists() else []
known = {r[1] for r in rows}
live = {}
for letter, name in LISTS.items():
    n = sum(r[0][0] == letter for r in rows)
    for b in json.loads((lists / name).read_text(encoding='utf-8'))['books']:
        if b.get('unknown'):
            continue
        live[b['id']] = b
        if b['id'] not in known:
            rows.append([f'{letter}{n:03d}', b['id'], b['title'], ', '.join(b['authors']), b.get('checkNote', '')])
            n += 1
tsv.write_text('\n'.join('\t'.join((r + [''] * 5)[:5]) for r in rows) + '\n', encoding='utf-8')
by_code = {r[0]: r for r in rows}

entries = {}
split = lambda s: [x.strip() for x in s.split(';') if x.strip()]
for f in sorted(src.glob('*.txt')):
    for block in re.split(r'^#(?=[EQC]\d{3})', f.read_text(encoding='utf-8'), flags=re.M)[1:]:
        head, _, body = block.partition('\n')
        parts = [p.strip() for p in head.split('|')]
        code, e = parts[0], {}
        if code not in by_code: sys.exit(f'{f.name}: código desconhecido {code}')
        if code in entries: sys.exit(f'{f.name}: {code} repetido')
        for k, v in re.findall(r'^@(\S+?): *(.+)$', body, flags=re.M):
            if k not in ('autor', 'nota', 'citação', 'igual'): sys.exit(f'{code}: campo desconhecido @{k}')
            e[k] = v.strip()
        text = re.sub(r'^@.*\n?', '', body, flags=re.M).strip()
        if len(parts) == 4:
            e.update(genre=parts[1], themes=split(parts[2]), keywords=split(parts[3]))
        elif 'igual' not in e: sys.exit(f'{code}: cabeçalho incompleto')
        if text: e['summary'] = re.sub(r'\n{2,}', '\n\n', text)
        entries[code] = e
books = {k: [] for k in LISTS}
for code, e in sorted(entries.items()):
    if 'igual' in e: e = {**entries[e['igual']], **e}
    if not e.get('summary'): sys.exit(f'{code}: sem resumo')
    _, bid, title = by_code[code][:3]
    if bid not in live: continue
    books[code[0]].append({'id': bid, 'title': live[bid]['title'], 'summary': e['summary'], 'genre': e['genre'], 'themes': e['themes'], 'keywords': e['keywords'],
                           **({'authors': split(e['autor'])} if 'autor' in e else {}), **({'note': e['nota']} if 'nota' in e else {}),
                           **({'quote': e['citação']} if 'citação' in e else {})})
out.mkdir(exist_ok=True)
files = []
for letter, name in LISTS.items():
    if not books[letter]: continue
    p = out / name
    p.write_text(json.dumps({'app': 'exlibris-rui', 'kind': 'resumos', 'books': books[letter]}, ensure_ascii=False), encoding='utf-8')
    files.append({'file': name, 'version': hashlib.sha1(p.read_bytes()).hexdigest()[:12]})
done = {b['id'] for v in books.values() for b in v}
pending = [i for i in live if i not in done]
(out / 'index.json').write_text(json.dumps({'files': files, 'pending': pending}, indent=0) + '\n', encoding='utf-8')
print(len(done), 'resumos publicados,', len(pending), 'à espera')
