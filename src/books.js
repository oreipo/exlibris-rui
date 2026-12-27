// Procura de livros em fontes gratuitas: Google Books e Open Library.
import { getSettings } from './db.js';

const GB = 'https://www.googleapis.com/books/v1/volumes';
const OL = 'https://openlibrary.org';

export function cleanIsbn(s) { return (s || '').replace(/[^0-9Xx]/g, '').toUpperCase(); }

function https(url) { return url ? url.replace(/^http:/, 'https:') : ''; }

function fromGoogle(item) {
  const v = item.volumeInfo || {};
  const ids = v.industryIdentifiers || [];
  const isbn13 = ids.find((i) => i.type === 'ISBN_13')?.identifier;
  const isbn10 = ids.find((i) => i.type === 'ISBN_10')?.identifier;
  const img = v.imageLinks?.thumbnail || v.imageLinks?.smallThumbnail || '';
  return {
    source: 'google',
    gid: item.id,
    title: v.subtitle && v.title.length < 40 ? `${v.title}` : v.title || '',
    subtitle: v.subtitle || '',
    authors: v.authors || [],
    isbn: isbn13 || isbn10 || '',
    year: (v.publishedDate || '').slice(0, 4),
    published: v.publishedDate || '',
    publisher: v.publisher || '',
    pages: v.pageCount || null,
    lang: v.language || '',
    cover: https(img).replace('&edge=curl', ''),
    description: stripHtml(v.description || ''),
    subjects: v.categories || [],
  };
}

function stripHtml(s) {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim();
}

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Falha na pesquisa (${r.status})`);
  return r.json();
}

export async function searchGoogle(q, { max = 8, lang, orderBy } = {}) {
  const params = new URLSearchParams({ q, maxResults: String(max), printType: 'books' });
  if (lang) params.set('langRestrict', lang);
  if (orderBy) params.set('orderBy', orderBy);
  const key = getSettings()?.googleKey;
  if (key) params.set('key', key);
  try {
    const data = await getJson(`${GB}?${params}`);
    return (data.items || []).map(fromGoogle).filter((b) => b.title);
  } catch {
    return [];
  }
}

async function searchOpenLibrary(q, max = 6) {
  try {
    const data = await getJson(`${OL}/search.json?q=${encodeURIComponent(q)}&limit=${max}&fields=key,title,author_name,first_publish_year,isbn,cover_i,subject,number_of_pages_median,publisher,language`);
    return (data.docs || []).map((d) => ({
      source: 'openlibrary',
      olkey: d.key,
      title: d.title,
      subtitle: '',
      authors: d.author_name || [],
      isbn: (d.isbn || []).find((i) => i.length === 13) || (d.isbn || [])[0] || '',
      year: d.first_publish_year ? String(d.first_publish_year) : '',
      publisher: (d.publisher || [])[0] || '',
      pages: d.number_of_pages_median || null,
      lang: (d.language || [])[0] || '',
      cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '',
      description: '',
      subjects: (d.subject || []).slice(0, 12),
    }));
  } catch {
    return [];
  }
}

/** Procura por ISBN (código de barras). */
export async function byIsbn(raw) {
  const isbn = cleanIsbn(raw);
  if (!isbn) return null;
  const g = await searchGoogle(`isbn:${isbn}`, { max: 1 });
  if (g[0]) {
    if (!g[0].cover) g[0].cover = `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`;
    if (!g[0].isbn) g[0].isbn = isbn;
    return g[0];
  }
  try {
    const d = await getJson(`${OL}/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
    const b = d[`ISBN:${isbn}`];
    if (!b) return null;
    return {
      source: 'openlibrary',
      title: b.title,
      subtitle: b.subtitle || '',
      authors: (b.authors || []).map((a) => a.name),
      isbn,
      year: (b.publish_date || '').match(/\d{4}/)?.[0] || '',
      publisher: b.publishers?.[0]?.name || '',
      pages: b.number_of_pages || null,
      lang: '',
      cover: b.cover?.medium || '',
      description: '',
      subjects: (b.subjects || []).map((s) => s.name).slice(0, 12),
    };
  } catch {
    return null;
  }
}

/** Procura por título e autor (usado depois de ler lombadas ou escrever à mão). */
export async function byTitleAuthor(title, author = '') {
  const q = [title && `intitle:${title}`, author && `inauthor:${author}`].filter(Boolean).join(' ');
  let res = await searchGoogle(q, { max: 6 });
  if (!res.length) res = await searchGoogle(`${title} ${author}`, { max: 6 });
  if (!res.length) res = await searchOpenLibrary(`${title} ${author}`);
  // Preferir edições em português quando existem
  res.sort((a, b) => score(b, title, author) - score(a, title, author));
  return res;
}

function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }

function score(b, title, author) {
  let s = 0;
  const t = norm(title), bt = norm(b.title);
  if (bt === t) s += 5; else if (bt.includes(t) || t.includes(bt)) s += 3;
  if (author && b.authors.some((a) => norm(a).split(' ').some((w) => w.length > 2 && norm(author).includes(w)))) s += 3;
  if (b.lang === 'pt') s += 1.5;
  if (b.cover) s += 1;
  if (b.description) s += 0.5;
  return s;
}

export function sameBook(a, b) {
  if (a.isbn && b.isbn && cleanIsbn(a.isbn) === cleanIsbn(b.isbn)) return true;
  return norm(a.title) === norm(b.title) && norm((a.authors || [])[0]) === norm((b.authors || [])[0]);
}

/** Descrição em falta? Tenta o Open Library (obra). */
export async function fetchDescription(book) {
  if (book.description) return book.description;
  try {
    const res = await searchOpenLibrary(`${book.title} ${(book.authors || [])[0] || ''}`, 1);
    const key = res[0]?.olkey;
    if (!key) return '';
    const w = await getJson(`${OL}${key}.json`);
    const d = typeof w.description === 'string' ? w.description : w.description?.value;
    return d ? stripHtml(d) : '';
  } catch {
    return '';
  }
}

// Cor da "lombada" para livros sem capa: estável a partir do título.
// Cores das lombadas e das capas desenhadas (as do redesenho «carvalho claro»)
const SPINE = ['#24513F', '#C2562D', '#E9C46A', '#2F5D7C', '#F4EFE4', '#8E3B46', '#7FA08A', '#D98F4E', '#3B3F58', '#B7C7B4'];
/** Cor do texto que se lê bem sobre uma lombada. */
export function inkOn(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.22 ? '#24160E' : '#FFF2D6';
}
export function spineColor(title = '') {
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return SPINE[h % SPINE.length];
}

// Várias capas possíveis para um livro (Google Books + Open Library), para o Rui escolher
export async function coverCandidates(book) {
  const title = book.title || '', author = (book.authors || [])[0] || '';
  const out = [];
  const push = (url, from) => { if (url && !out.some((x) => x.url === url)) out.push({ url: https(url), from }); };
  const isbn = cleanIsbn(book.isbn);
  const jobs = [
    searchGoogle(`intitle:${title}${author ? ` inauthor:${author}` : ''}`, { max: 12 }).then((r) => r.forEach((b) => push(b.cover && b.cover.replace('zoom=1', 'zoom=2'), 'Google'))),
    getJson(`${OL}/search.json?title=${encodeURIComponent(title)}${author ? `&author=${encodeURIComponent(author)}` : ''}&limit=8&fields=cover_i,cover_edition_key,edition_key`)
      .then((d) => (d.docs || []).forEach((x) => x.cover_i && push(`https://covers.openlibrary.org/b/id/${x.cover_i}-L.jpg`, 'Open Library'))).catch(() => {}),
  ];
  if (isbn) push(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`, 'Open Library');
  await Promise.allSettled(jobs);
  return out.slice(0, 18);
}
