// Citação do dia na abertura da Biblioteca: primeiro dos livros que o Rui tem.
import { library, quoteBooks } from './db.js';

// Citações conhecidas, usadas quando ainda não há citações dos livros dele.
const CLASSICS = [
  { text: 'Tudo vale a pena / Se a alma não é pequena.', author: 'Fernando Pessoa', title: 'Mensagem' },
  { text: 'Deus quer, o homem sonha, a obra nasce.', author: 'Fernando Pessoa', title: 'Mensagem' },
  { text: 'Ler é sonhar pela mão de outrem.', author: 'Fernando Pessoa', title: 'Livro do Desassossego' },
  { text: 'Não sou nada. / Nunca serei nada. / Não posso querer ser nada. / À parte isso, tenho em mim todos os sonhos do mundo.', author: 'Álvaro de Campos', title: 'Tabacaria' },
  { text: 'Sou do tamanho do que vejo / E não do tamanho da minha altura.', author: 'Alberto Caeiro', title: 'O Guardador de Rebanhos' },
  { text: 'Se podes olhar, vê. Se podes ver, repara.', author: 'José Saramago', title: 'Ensaio sobre a Cegueira' },
  { text: 'Quando eu morrer voltarei para buscar / Os instantes que não vivi junto do mar.', author: 'Sophia de Mello Breyner Andresen', title: 'Poesia' },
  { text: 'Amor é fogo que arde sem se ver.', author: 'Luís de Camões', title: 'Rimas' },
  { text: 'O poeta é um fingidor. / Finge tão completamente / Que chega a fingir que é dor / A dor que deveras sente.', author: 'Fernando Pessoa', title: 'Autopsicografia' },
];

const KEY = 'exl-last-quote';

export function pickQuote() {
  const books = library();
  const mine = [], ai = [];
  for (const b of quoteBooks()) {
    const meta = { author: (b.authors || [])[0] || '', title: b.title, bookId: b.quotesOnly ? null : b.id, page: '' };
    const list = [...(b.quotes || [])];
    if (b.quote?.text && !list.some((q) => q.text === b.quote.text)) list.push(b.quote);
    for (const q of list) if (q?.text) (q.source === 'rui' ? mine : ai).push({ ...meta, text: q.text, page: q.page || '', mine: q.source === 'rui' });
  }
  const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const authors = new Set(books.flatMap((b) => (b.authors || []).map(norm)));
  const classicsOwned = CLASSICS.filter((q) => authors.has(norm(q.author)));
  // As que o Rui guardou contam a triplicar; os clássicos só entram enquanto há poucas
  let pool = [...mine, ...mine, ...mine, ...ai];
  if (mine.length + ai.length < 6) pool = [...pool, ...classicsOwned, ...(mine.length + ai.length < 3 ? CLASSICS : [])];
  if (!pool.length) pool = CLASSICS;
  let last = '';
  try { last = localStorage.getItem(KEY) || ''; } catch { /* sem armazenamento */ }
  const options = pool.filter((q) => q.text !== last);
  const from = options.length ? options : pool;
  return from[Math.floor(Math.random() * from.length)];
}

/** Uma citação por abertura da app (muda também ao voltar à app, tal como a fotografia). */
let current = null;
export function quoteForSession() {
  if (current) return current;
  current = pickQuote();
  try { localStorage.setItem(KEY, current.text); } catch { /* nada */ }
  return current;
}

export function nextQuote() {
  current = null;
  return quoteForSession();
}
