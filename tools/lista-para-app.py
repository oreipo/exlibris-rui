#!/usr/bin/env python3
"""Converte uma lista de livros (CSV com ; ) num ficheiro de levantamento para a app.

Colunas: local;estante;titulo;autor;duvida (e, se se souber, coluna;prateleira;ordem;exemplar;nota;identificar)
  local   Fórum | Casa | Carapinha
  estante nome da estante (pode ficar vazio se a foto só diz o local)
  duvida  "sim" se a lombada não se leu bem (fica na lista «A confirmar»)
  nota        o que há a confirmar, em linguagem simples (aparece na app; põe também a dúvida)
  identificar "sim" se o título não se vê (o título descreve a lombada: «Por identificar: …», um diferente para cada
              livro). A app não procura capa nem resumo enquanto o título não for escrito
  coluna      módulo ou cubo, a contar da esquerda
  prateleira  prateleira ou fila, a contar de cima
  ordem       posição do livro, a contar da esquerda
  exemplar    2, 3… quando há mais do que um exemplar do mesmo livro na mesma estante

Uso: python3 lista-para-app.py livros.csv levantamento.json
Na app: Listas › Levantamento dos livros › Juntar levantamento recebido.
"""
import csv, hashlib, json, sys, unicodedata, datetime

PLACES = {
    'forum': ('Fórum', {'forum-escritorio': 'Estante escritório RM', 'forum-entrada': 'Estante entrada escritório RM'}),
    'casa': ('Casa', {'casa-escritorio': 'Estante do escritório', 'casa-corredor': 'Estante do corredor'}),
    'carapinha': ('Carapinha', {'carapinha-entrada': 'Estante da entrada', 'carapinha-corredor': 'Estante do corredor',
                                'carapinha-quarto': 'Estante do quarto', 'carapinha-cave': 'Estante da cave'}),
}

def norm(s):
    s = unicodedata.normalize('NFD', (s or '').strip().lower())
    return ''.join(c for c in s if unicodedata.category(c) != 'Mn')

def find_case(room, name):
    if not name.strip():
        return None
    want = norm(name).replace('estante', '').replace(' do ', ' ').replace(' da ', ' ').strip()
    for cid, cname in PLACES[room][1].items():
        have = norm(cname).replace('estante', '').replace(' do ', ' ').replace(' da ', ' ').strip()
        if want == have or want in have or have in want:
            return cid
    sys.exit(f'Estante desconhecida em {PLACES[room][0]}: {name!r}')

def main(src, dst):
    books, seen = [], set()
    with open(src, newline='', encoding='utf-8-sig') as f:
        for row in csv.DictReader(f, delimiter=';'):
            room = norm(row['local'])
            if room not in PLACES:
                sys.exit(f'Local desconhecido: {row["local"]!r}')
            case = find_case(room, row.get('estante') or '')
            title, author = row['titulo'].strip(), (row.get('autor') or '').strip()
            if not title:
                continue
            key = (room, case, norm(title), norm(author))
            copy = int(row.get('exemplar') or 1)
            if copy > 1:
                key += (copy,)
            if key in seen:
                continue
            seen.add(key)
            bid = 'lev-' + hashlib.sha1('|'.join(str(k) for k in key).encode()).hexdigest()[:12]
            loc = {'room': room, **({'case': case} if case else {})}
            for col, field in (('prateleira', 'shelf'), ('coluna', 'col'), ('ordem', 'pos')):
                if (row.get(col) or '').strip():
                    loc[field] = int(row[col])
            yes = lambda col: norm(row.get(col)) in ('sim', 's', 'x', '1')
            note, unknown = (row.get('nota') or '').strip(), yes('identificar')
            books.append({'id': bid, **({'copy': copy} if copy > 1 else {}), 'title': title, 'authors': [author] if author else [], 'loc': loc,
                          'check': yes('duvida') or bool(note) or unknown,
                          **({'checkNote': note} if note else {}), **({'unknown': True} if unknown else {}),
                          'read': {'title': title, 'author': author}})
    house = {'rooms': [{'id': r, 'name': n, 'cases': [{'id': c, 'name': cn, 'note': '', 'shelves': 5, 'cols': 1} for c, cn in cs.items()]}
                       for r, (n, cs) in PLACES.items()]}
    out = {'app': 'exlibris-rui', 'kind': 'levantamento', 'version': 1,
           'exportedAt': datetime.datetime.now().isoformat(timespec='seconds'), 'house': house, 'books': books}
    with open(dst, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False)
    print(f'{len(books)} livros → {dst}')

if __name__ == '__main__':
    main(*sys.argv[1:3])
