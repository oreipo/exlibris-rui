import { bookPeople } from './authors.js';
// Novidades: livros acabados de sair, escolhidos a partir do que o Rui já tem e leu.
import { library, allBooks, saveSettings } from './db.js';
import { searchGoogle, sameBook } from './books.js';
import { hasAI, rankNew, findNewReleases } from './ai.js';
import { allThemes } from './enrich.js';
import { authorLine } from './ui.js';

// Autores com peso: os lidos e favoritos contam a dobrar
export function topAuthors(n = 8, weighted = false) {
  const m = new Map();
  for (const b of library()) {
    const w = weighted ? 1 + (b.status === 'lido' ? 1 : 0) + (b.fav ? 2 : 0) : 1;
    for (const a of bookPeople(b)) m.set(a, (m.get(a) || 0) + w);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export function profile() {
  const lib = library();
  const authors = topAuthors(20).map(([a, n]) => `${a} (${n})`).join(', ');
  const themes = allThemes().slice(0, 25).map(([t, n]) => `${t} (${n})`).join(', ');
  const loved = lib.filter((b) => b.fav || b.status === 'lido').slice(0, 40).map((b) => `${b.title} — ${authorLine(b)}${b.fav ? ' ★' : ''}`).join('\n');
  const recent = [...lib].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 25).map((b) => `${b.title} — ${authorLine(b)}`).join('\n');
  return `Total: ${lib.length} livros.\nAutores mais presentes: ${authors}\nTemas mais presentes: ${themes}\nFavoritos e lidos:\n${loved}\nOutros livros:\n${recent}`;
}

function owned(b) { return allBooks().some((x) => sameBook(x, b)); }

function pubDate(b) {
  const p = b.published || b.year || '';
  const [y, m = '06', d = '15'] = p.split('-');
  return y ? new Date(+y, +m - 1, +d) : null;
}

// Saiu nos últimos 15 meses (ou sai nos próximos 2: pré-venda)
function isRecent(b) {
  const d = pubDate(b);
  if (!d) return false;
  const now = Date.now();
  return d.getTime() > now - 456 * 864e5 && d.getTime() < now + 62 * 864e5;
}

export function releaseLabel(b) {
  const d = pubDate(b);
  if (!d) return '';
  const hasMonth = (b.published || '').length >= 7;
  const M = ['jan.', 'fev.', 'mar.', 'abr.', 'maio', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.'];
  const when = hasMonth ? `${M[d.getMonth()]} ${d.getFullYear()}` : String(d.getFullYear());
  return d.getTime() > Date.now() ? `Sai em ${when}` : `Saiu em ${when}`;
}

let memo = null;
let inflight = null;
let lastEmpty = 0;
const today = () => new Date().toISOString().slice(0, 10);
const dayKey = () => `exl-nov-${today()}`;
const LAST = 'exl-nov-last'; // últimas novidades que deram certo (para nunca ficar vazio)
const WEB_OK = 'exl-nov-web-ok'; // quando a última pesquisa na web com a IA deu certo (paga: 1 por semana)
const WEB_TRY = 'exl-nov-web-try'; // última tentativa (se falhar, volta a tentar 6 h depois)
const WEEK = 7 * 864e5;
const webDue = () => hasAI() && Date.now() - (+localStorage.getItem(WEB_OK) || 0) > WEEK && Date.now() - (+localStorage.getItem(WEB_TRY) || 0) > 6 * 36e5;

export function cachedNovelties() {
  if (memo) return memo;
  try { const v = localStorage.getItem(dayKey()); if (v) memo = JSON.parse(v); } catch { /* nada */ }
  return memo;
}

function lastGood() {
  try { return (JSON.parse(localStorage.getItem(LAST) || '[]') || []).filter((b) => !owned(b)); } catch { return []; }
}

// Sem chave e sem Google: Open Library, ordenado pelos mais recentes
async function searchOLNew(q) {
  try {
    const r = await fetch(`https://openlibrary.org/search.json?${q}&sort=new&limit=12&fields=key,title,author_name,first_publish_year,publish_date,isbn,cover_i,publisher,subject`);
    if (!r.ok) return [];
    const data = await r.json();
    return (data.docs || []).map((d) => {
      const years = (d.publish_date || []).map((s) => +(String(s).match(/(19|20)\d\d/) || [0])[0]).filter(Boolean);
      const y = Math.max(d.first_publish_year || 0, ...years, 0);
      return {
        source: 'openlibrary', olkey: d.key, title: d.title, authors: d.author_name || [],
        isbn: (d.isbn || []).find((i) => i.length === 13) || '', year: y ? String(y) : '', published: y ? String(y) : '',
        publisher: (d.publisher || [])[0] || '', subjects: (d.subject || []).slice(0, 8),
        cover: d.cover_i ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg` : '', description: '',
      };
    });
  } catch { return []; }
}

// Com chave: a IA procura na web os lançamentos (uma vez por semana)
async function webNovelties() {
  if (!webDue() || library().length < 3) return [];
  localStorage.setItem(WEB_TRY, String(Date.now()));
  const books = await findNewReleases({ profile: profile(), today: today() });
  if (books.length) localStorage.setItem(WEB_OK, String(Date.now()));
  return books.map((b) => {
    const isbn = String(b.isbn || '').replace(/[^0-9X]/gi, '');
    return {
      source: 'web', title: b.title, authors: [b.author], published: b.published || '', year: (b.published || '').slice(0, 4),
      publisher: b.publisher || '', isbn, why: b.why || '', description: b.description || '',
      cover: isbn.length >= 10 ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '',
    };
  }).filter((b) => !owned(b));
}

export function loadNovelties({ fresh = false } = {}) {
  if (!fresh && cachedNovelties()) return Promise.resolve(memo);
  if (inflight) return inflight;
  if (!fresh && Date.now() - lastEmpty < 120000 && !webDue()) return Promise.resolve(lastGood());
  // Com chave: entre pesquisas semanais, ficam as novidades guardadas
  if (!fresh && hasAI() && !webDue() && localStorage.getItem(WEB_OK) && lastGood().length) { memo = lastGood(); return Promise.resolve(memo); }
  inflight = fetchNovelties().finally(() => { inflight = null; });
  return inflight;
}

async function fetchNovelties() {
  const found = [];
  const add = (list, score, why) => {
    for (const b of list) {
      if (!b.title || !b.authors?.length || !isRecent(b) || owned(b)) continue;
      const prev = found.find((x) => sameBook(x, b));
      if (prev) { if (score > prev.score) Object.assign(prev, { score, why }); continue; }
      found.push({ ...b, score, why });
    }
  };

  // 1. Com chave de IA: pesquisa na web (o Google Books recusa muitas vezes os pedidos)
  try {
    const web = await webNovelties();
    if (web.length) return keep(web.slice(0, 12));
  } catch (e) { console.warn('Novidades pela web:', e.message); saveSettings({ aiError: { msg: `Novidades: ${e.message}`, at: Date.now() } }); }

  const authors = topAuthors(6, true);
  const themes = allThemes().slice(0, 3).map(([t]) => t);
  const jobs = [
    ...authors.map(([a]) => searchGoogle(`inauthor:"${a}"`, { max: 15, orderBy: 'newest' })
      .then((r) => add(r, 3, `Novo livro de ${a}, um dos autores que mais tens`))),
    ...themes.map((t) => searchGoogle(t, { max: 20, lang: 'pt', orderBy: 'newest' })
      .then((r) => add(r, 2, `Novidade sobre ${t.toLowerCase()}, um tema forte na tua biblioteca`))),
    searchGoogle('subject:fiction', { max: 30, lang: 'pt', orderBy: 'newest' }).then((r) => add(r, 1, 'Ficção acabada de sair em português')),
    searchGoogle('romance', { max: 30, lang: 'pt', orderBy: 'newest' }).then((r) => add(r, 1, 'Acabado de sair em português')),
  ];
  await Promise.allSettled(jobs);
  // 2. Se o Google não respondeu: Open Library
  if (found.length < 4) {
    await Promise.allSettled([
      ...authors.slice(0, 5).map(([a]) => searchOLNew(`author=${encodeURIComponent(a)}`).then((r) => add(r, 3, `Novo livro de ${a}, um dos autores que mais tens`))),
      ...themes.map((t) => searchOLNew(`q=${encodeURIComponent(t)}&language=por`).then((r) => add(r, 2, `Novidade sobre ${t.toLowerCase()}, um tema forte na tua biblioteca`))),
    ]);
  }

  const recency = (b) => pubDate(b)?.getTime() || 0;
  let list = found.sort((a, b) => b.score - a.score || (b.cover ? 1 : 0) - (a.cover ? 1 : 0) || recency(b) - recency(a));

  if (hasAI() && list.length > 3) {
    try {
      const candidates = list.slice(0, 30);
      const picks = await rankNew({ profile: profile(), candidates });
      if (picks.length) list = picks.map((p) => ({ ...candidates[p.n], why: p.why }));
    } catch { /* fica a ordem sem IA */ }
  }

  list = list.slice(0, 12).map(({ score, ...b }) => b);
  if (!list.length) {
    lastEmpty = Date.now();
    // 3. Nada respondeu: mostrar as últimas novidades que se conseguiram ver
    return lastGood();
  }
  return keep(list);
}

function keep(list) {
  memo = list;
  try {
    for (const k of Object.keys(localStorage)) if (/^exl-nov-\d{4}/.test(k) && k !== dayKey()) localStorage.removeItem(k);
    localStorage.setItem(dayKey(), JSON.stringify(list));
    localStorage.setItem(LAST, JSON.stringify(list));
  } catch { /* cheio */ }
  return list;
}
