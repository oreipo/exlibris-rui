// Citações das Notas do telemóvel: o Rui cola uma nota (ou várias) e a app separa as citações,
// com página e capítulo, e junta-as ao livro certo. Sem IA: o texto fica tal como ele o guardou.
import { allBooks, library, saveBook, deleteBook, getBook, quoteBooks, getSettings } from './db.js';
import { sameBook, spineColor } from './books.js';
import { norm as base } from './ui.js';

const norm = (s) => base(s).replace(/[^a-z0-9]+/g, ' ').trim();

const PAGE = /^\s*\(\s*(?:p(?:ág|ag)?\.?\s*)?(\d{1,4})\s*\)\s*(.*)$/i; // (53) texto · (p. 53) texto
const BARE = /^\s*(?:p(?:ág|ag)?\.?\s*)?(\d{1,3})\s*$/i; // 108 sozinho numa linha (4 algarismos seria um ano)
const CAP = /^\s*\(\s*(cap(?:[íi]tulo)?\.?\s*.*?)\s*\)\s*$/i; // (Cap Maravilhoso intelecto humano)
const HEAD = /^\s*cita[çc](?:[õo]es|[ãa]o)\b/i; // Citações do Livro … / Autor

const letters = (s) => (String(s || '').match(/[\p{L}\p{N}]/gu) || []).length;
export const letterCount = letters;

function parseHeader(line) {
  let s = line.replace(HEAD, '').replace(/^\s*(d[oa]s?|de)\s+/i, '').trim();
  s = s.replace(/^[«"“]|[»"”]$/g, '').trim();
  const m = s.split(/\s+[/|–—-]\s+|\s*\/\s*/);
  return { title: (m[0] || '').trim(), author: (m.slice(1).join(' ') || '').trim() };
}

// Linha curta solta antes de uma página, sem pontuação final: título de capítulo
function looksLikeChapter(lines, i) {
  const l = lines[i].trim();
  if (!l || l.length > 60 || /[.?!:;,»"”…)-]$/.test(l) || !/^\p{Lu}/u.test(l)) return false;
  if (i > 0 && lines[i - 1].trim()) return false;
  for (let j = i + 1; j < lines.length; j++) {
    if (!lines[j].trim()) continue;
    return PAGE.test(lines[j]) || BARE.test(lines[j]) || CAP.test(lines[j]);
  }
  return false;
}

function tidy(text) {
  return text
    .replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2') // prova-\nvelmente → provavelmente
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Separa um texto (uma ou mais notas) em grupos { title, author, quotes:[{text,page,chapter}] }. */
export function parseNotes(raw) {
  const lines = String(raw || '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n');
  const groups = [];
  let g = null, cur = null, chapter = '';
  let used = 0; // letras aproveitadas (para confirmar que nada ficou de fora)
  const close = () => {
    if (cur) {
      const text = tidy(cur.lines.join('\n'));
      if (text) { g.quotes.push({ text, page: cur.page, chapter: cur.chapter }); used += letters(text); }
    }
    cur = null;
  };
  const start = (page) => { close(); if (!g) { g = { title: '', author: '', quotes: [] }; groups.push(g); } cur = { page, chapter, lines: [] }; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (HEAD.test(line) && /\S/.test(line.replace(HEAD, ''))) {
      close(); chapter = '';
      g = { ...parseHeader(line), quotes: [] }; groups.push(g);
      used += letters(line);
      continue;
    }
    let m;
    if ((m = line.match(CAP))) { close(); chapter = m[1].replace(/^cap(?:[íi]tulo)?\.?\s*/i, '').trim(); used += letters(line); continue; }
    if (looksLikeChapter(lines, i)) { close(); chapter = line.trim(); used += letters(line); continue; }
    if ((m = line.match(PAGE))) { start(m[1]); used += letters(m[1]); if (m[2].trim()) cur.lines.push(m[2]); continue; }
    if ((m = line.match(BARE))) { start(m[1]); used += letters(m[1]); continue; }
    if (!cur) { if (!line.trim()) continue; start(''); }
    cur.lines.push(line);
  }
  close();
  const missing = letters(lines.join('\n')) - used;
  return { groups: groups.filter((x) => x.quotes.length), missing };
}

const qkey = (t) => norm(t).replace(/[^a-z0-9]/g, '').slice(0, 160);

/** Livro da biblioteca que corresponde ao título e autor da nota (ou null). */
export function findBook(title, author) {
  if (!title) return null;
  const t = norm(title), a = norm(author).split(' ').filter((w) => w.length > 2);
  const lib = library().filter((b) => !b.quotesOnly && !b.demo);
  const score = (b) => {
    const bt = norm(b.title), ba = norm((b.authors || []).join(' '));
    let s = 0;
    if (bt === t) s += 3; else if (t.length > 5 && (bt.includes(t) || t.includes(bt))) s += 2; else return 0;
    if (a.length && a.some((w) => ba.includes(w))) s += 2; else if (a.length && ba) s -= 1;
    return s;
  };
  const best = lib.map((b) => [b, score(b)]).filter(([, s]) => s >= 2).sort((x, y) => y[1] - x[1])[0];
  return best ? best[0] : null;
}

export function existingKeys(book) {
  if (!book) return new Set();
  const list = [...(book.quotes || []), ...(book.quote?.text ? [book.quote] : [])];
  // A chave do texto original conta também: uma citação editada não volta ao colar a mesma nota
  return new Set(list.flatMap((q) => [qkey(q.text), q.origKey].filter(Boolean)));
}

export function quoteKey(text) { return qkey(text); }
/** Todas as citações já guardadas, de qualquer livro (para não repetir ao colar a mesma nota). */
export function allQuoteKeys() { return new Set([...quoteBooks().flatMap((b) => [...existingKeys(b)]), ...(getSettings().deletedQuotes || [])]); }

/** Guarda as citações escolhidas. Sem livro na biblioteca: fica um registo só de citações (não aparece como livro dele). */
export async function saveNoteQuotes({ book, title, author, quotes }) {
  let target = book ? getBook(book.id) : allBooks().find((b) => b.quotesOnly && sameBook(b, { title, authors: author ? [author] : [] }));
  if (!target) target = { title, authors: author ? [author] : [], quotesOnly: true, color: spineColor(title), quotes: [] };
  const keys = existingKeys(target);
  const fresh = quotes.filter((q) => !keys.has(qkey(q.text)) && !keys.has(q.origKey)).map((q, i) => ({
    text: q.text, page: q.page || '', chapter: q.chapter || '', themes: q.themes || [], source: 'rui', from: 'notas',
    origKey: q.origKey || qkey(q.text), ...(q.edited ? { edited: true } : {}), at: Date.now() - i,
  }));
  if (!fresh.length) return 0;
  await saveBook({ ...target, quotes: [...(target.quotes || []), ...fresh] });
  return fresh.length;
}

/** Quando um livro com citações soltas chega à biblioteca, as citações passam para ele. */
export async function adoptLooseQuotes() {
  let n = 0;
  for (const loose of allBooks().filter((b) => b.quotesOnly)) {
    const real = findBook(loose.title, (loose.authors || [])[0] || '') || library().find((b) => !b.quotesOnly && sameBook(b, loose));
    if (!real) continue;
    const keys = existingKeys(real);
    const add = (loose.quotes || []).filter((q) => !keys.has(qkey(q.text)));
    await saveBook({ ...getBook(real.id), quotes: [...(real.quotes || []), ...add] });
    await deleteBook(loose.id);
    n += add.length;
  }
  return n;
}

/** Uma frase da citação, palavra por palavra, para o topo da Biblioteca. */
export function excerpt(text, max = 220) {
  const t = String(text || '').replace(/\s*\n\s*/g, ' ').trim();
  if (t.length <= max) return { text: t, cut: false };
  // Não partir em abreviaturas (Dr., Dra., Sr., p., etc.)
  const safe = t.replace(/\b(Dra?|Sra?|Srs|Prof|Profa|Exma?|St|Sto|Sta|p|pp|cap|etc|vs|n\.?º)\./gi, '$1\u2024');
  const sentences = (safe.match(/[^.!?…]+[.!?…]+[»"”]?/g) || []).map((s) => s.replace(/\u2024/g, '.'));
  const good = sentences.map((s) => s.trim().replace(/^[-–—~»"“]\s*/, '')).find((s) => s.length >= 40 && s.length <= max);
  if (good) return { text: good, cut: true };
  return { text: t.slice(0, max).replace(/\s+\S*$/, '') + '…', cut: true };
}
