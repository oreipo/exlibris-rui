// Novidades: livros acabados de sair, escolhidos a partir do que o Rui já tem e leu.
import { library, allBooks } from './db.js';
import { searchGoogle, sameBook } from './books.js';
import { hasAI, rankNew } from './ai.js';
import { allThemes } from './enrich.js';
import { authorLine } from './ui.js';

// Autores com peso: os lidos e favoritos contam a dobrar
export function topAuthors(n = 8, weighted = false) {
  const m = new Map();
  for (const b of library()) {
    const w = weighted ? 1 + (b.status === 'lido' ? 1 : 0) + (b.fav ? 2 : 0) : 1;
    for (const a of b.authors || []) m.set(a, (m.get(a) || 0) + w);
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
const dayKey = () => `exl-nov-${new Date().toISOString().slice(0, 10)}-${library().length}`;

export function cachedNovelties() {
  if (memo) return memo;
  try { const v = localStorage.getItem(dayKey()); if (v) memo = JSON.parse(v); } catch { /* nada */ }
  return memo;
}

export function loadNovelties({ fresh = false } = {}) {
  if (!fresh && cachedNovelties()) return Promise.resolve(memo);
  if (inflight) return inflight;
  if (!fresh && Date.now() - lastEmpty < 120000) return Promise.resolve([]);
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
  if (!list.length) { lastEmpty = Date.now(); return list; }
  memo = list;
  { try { localStorage.setItem(dayKey(), JSON.stringify(list)); } catch { /* cheio */ } }
  return list;
}
