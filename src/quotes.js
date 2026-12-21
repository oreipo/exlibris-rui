// Citação do dia na abertura da Biblioteca: primeiro dos livros que o Rui tem.
import { library } from './db.js';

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
  const own = library()
    .filter((b) => b.quote?.text)
    .map((b) => ({ text: b.quote.text, author: (b.authors || [])[0] || '', title: b.title, bookId: b.id }));
  const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const authors = new Set(library().flatMap((b) => (b.authors || []).map(norm)));
  // Clássicos de autores que ele tem contam como "dele"
  const classicsOwned = CLASSICS.filter((q) => authors.has(norm(q.author)));
  let pool = own.length >= 3 ? own : [...own, ...classicsOwned];
  if (pool.length < 3) pool = [...pool, ...CLASSICS];
  let last = '';
  try { last = sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || ''; } catch { /* sem armazenamento */ }
  const options = pool.length > 1 ? pool.filter((q) => q.text !== last) : pool;
  const q = options[Math.floor(Math.random() * options.length)];
  return q;
}

/** Guarda a escolhida para a sessão: muda a cada abertura da app, não a cada toque. */
let current = null;
export function quoteForSession() {
  if (current) return current;
  try {
    const s = sessionStorage.getItem('exl-quote-now');
    if (s) { current = JSON.parse(s); return current; }
  } catch { /* nada */ }
  current = pickQuote();
  try {
    sessionStorage.setItem('exl-quote-now', JSON.stringify(current));
    localStorage.setItem(KEY, current.text);
  } catch { /* nada */ }
  return current;
}

export function nextQuote() {
  try { sessionStorage.removeItem('exl-quote-now'); } catch { /* nada */ }
  current = null;
  return quoteForSession();
}
