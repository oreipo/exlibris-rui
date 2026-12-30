// Língua em que está cada livro. Por ordem: a escolhida à mão, a do levantamento (linguas.json) e a do Google Books.
import { library } from './db.js';
import { norm, byPt } from './ui.js';
import SURVEYED from './linguas.json';

export const LANGS = { pt: 'Português', en: 'Inglês', es: 'Espanhol', fr: 'Francês', de: 'Alemão', it: 'Italiano' };

// [id, língua, título]: só os livros das estantes que não estão em português
const surveyed = new Map(SURVEYED.map(([id, lang, title]) => [id, { lang, title: norm(title) }]));

/** Código da língua, ou '' se não se sabe. */
export function bookLang(b) {
  if (b.langManual !== undefined) return b.langManual;
  const s = surveyed.get(b.id);
  if (s && s.title === norm(b.title)) return s.lang; // com o título corrigido, já pode ser outro livro
  // Livros lidos nas estantes: a pesquisa traz a língua de uma edição qualquer, não a deste exemplar
  if (b.survey) return '';
  // O Google Books dá «en»; o Open Library («eng») mistura as línguas de todas as edições, por isso não conta
  const l = (b.lang || '').toLowerCase().split('-')[0];
  return LANGS[l] ? l : '';
}

/** «Em inglês», ou '' se está em português ou não se sabe. */
export function langLabel(b) {
  const l = bookLang(b);
  return l && l !== 'pt' ? `Em ${LANGS[l].toLowerCase()}` : '';
}

/** Línguas estrangeiras da biblioteca, com o número de livros. */
export function langGroups() {
  const n = new Map();
  for (const b of library()) { const l = bookLang(b); if (l && l !== 'pt') n.set(l, (n.get(l) || 0) + 1); }
  return [...n.entries()].map(([id, count]) => ({ id, name: LANGS[id], n: count })).sort((a, b) => b.n - a.n || byPt(a.name, b.name));
}
