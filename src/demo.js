// Dados de exemplo, para ver o aspeto da app. Todos marcados com demo: true e fáceis de apagar.
import { allBooks, saveMany, deleteBook, getHouse, saveHouse, saveSettings, getSettings } from './db.js';
import { spineColor, byTitleAuthor } from './books.js';
import { getBook, saveBook } from './db.js';

const DAY = 86400000;
const cov = (isbn) => (isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false` : '');

const HOUSE = {
  rooms: [
    { id: 'demo-sala', name: 'Sala', demo: true, cases: [
      { id: 'demo-sala-1', name: 'Estante de cubos', note: 'junto à janela', shelves: 3, cols: 4 },
      { id: 'demo-sala-2', name: 'Estante 2', note: 'ao lado da lareira', shelves: 4 },
    ] },
    { id: 'demo-escritorio', name: 'Escritório', demo: true, cases: [
      { id: 'demo-esc-1', name: 'Estante 1', note: 'atrás da secretária', shelves: 6 },
    ] },
    { id: 'demo-quarto', name: 'Quarto', demo: true, cases: [
      { id: 'demo-quarto-1', name: 'Mesa de cabeceira', note: '', shelves: 2 },
    ] },
  ],
};

// Na estante de cubos, a «prateleira» da lista abaixo passa a [fila, cubo]
const CUBES = { 'demo-sala-1': { 1: [1, 1], 2: [1, 2], 3: [2, 2], 4: [2, 4] } };

// [título, autor, ano, isbn, divisão, estante, prateleira, estado, extras]
const BOOKS = [
  ['Memorial do Convento', 'José Saramago', '1982', '', 'demo-sala', 'demo-sala-1', 1, 'aler', {
    pages: 448, page: 214, fav: true, genre: 'Romance histórico',
    summary: 'No Portugal de D. João V, a promessa de um convento em Mafra põe milhares de homens a carregar pedra. Ao lado da obra do rei, Baltasar, soldado maneta, e Blimunda, que vê o interior das pessoas, ajudam o padre Bartolomeu de Gusmão a construir em segredo uma máquina voadora. Um romance sobre o poder, a fé e o povo anónimo que faz a História.',
    keywords: ['Mafra', 'Passarola', 'Inquisição', 'D. João V', 'Blimunda', 'Século XVIII'],
    themes: ['Poder e religião', 'Amor', 'Sonho e liberdade', 'Portugal histórico'] }],
  ['Ensaio sobre a Cegueira', 'José Saramago', '1995', '', 'demo-sala', 'demo-sala-1', 1, 'lido', {
    pages: 312, genre: 'Romance', quote: 'Se podes olhar, vê. Se podes ver, repara.',
    summary: 'Uma epidemia de cegueira branca espalha-se sem explicação por uma cidade sem nome. Fechados num manicómio, os primeiros cegos descobrem o melhor e o pior do ser humano, guiados pela única pessoa que continua a ver.',
    keywords: ['Epidemia', 'Cegueira', 'Quarentena', 'Sociedade'], themes: ['Condição humana', 'Poder e religião'] }],
  ['O Ano da Morte de Ricardo Reis', 'José Saramago', '1984', '', 'demo-sala', 'demo-sala-1', 1, 'porler', { pages: 416, themes: ['Portugal histórico', 'Morte'] }],
  ['A Jangada de Pedra', 'José Saramago', '1986', '', 'demo-sala', 'demo-sala-1', 1, 'lido', { pages: 330, themes: ['Viagens', 'Portugal histórico'] }],
  ['Os Maias', 'Eça de Queirós', '1888', '', 'demo-sala', 'demo-sala-1', 2, 'lido', {
    pages: 720, fav: true, genre: 'Romance realista',
    summary: 'A história de três gerações da família Maia, centrada em Carlos da Maia, jovem médico rico e culto que regressa a Lisboa. Um retrato irónico e mordaz da alta sociedade lisboeta do século XIX.',
    keywords: ['Lisboa', 'Ramalhete', 'Século XIX', 'Família'], themes: ['Amor', 'Sociedade portuguesa', 'Decadência'] }],
  ['O Primo Basílio', 'Eça de Queirós', '1878', '', 'demo-sala', 'demo-sala-1', 2, 'lido', { pages: 480, themes: ['Amor', 'Sociedade portuguesa'] }],
  ['A Cidade e as Serras', 'Eça de Queirós', '1901', '', 'demo-sala', 'demo-sala-1', 2, 'porler', { pages: 290, themes: ['Campo e cidade', 'Sociedade portuguesa'] }],
  ['Mensagem', 'Fernando Pessoa', '1934', '', 'demo-sala', 'demo-sala-1', 3, 'lido', {
    pages: 112, fav: true, genre: 'Poesia', quote: 'Tudo vale a pena / Se a alma não é pequena.',
    summary: 'O único livro em português publicado por Pessoa em vida. Em poemas curtos, percorre a história de Portugal, dos fundadores aos Descobrimentos, e termina à espera de um novo tempo.',
    keywords: ['Mar', 'Descobrimentos', 'D. Sebastião', 'Quinto Império'], themes: ['Mar', 'Portugal histórico', 'Sonho e liberdade'] }],
  ['Livro do Desassossego', 'Fernando Pessoa', '1982', '', 'demo-sala', 'demo-sala-1', 3, 'aler', { pages: 560, page: 88, genre: 'Prosa', quote: 'Ler é sonhar pela mão de outrem.', themes: ['Condição humana', 'Solidão'] }],
  ['Poesia de Alberto Caeiro', 'Fernando Pessoa', '1946', '', 'demo-sala', 'demo-sala-1', 3, 'lido', { pages: 260, genre: 'Poesia', themes: ['Natureza', 'Filosofia'] }],
  ['Os Lusíadas', 'Luís de Camões', '1572', '', 'demo-sala', 'demo-sala-1', 4, 'lido', { pages: 520, genre: 'Poesia épica', themes: ['Mar', 'Viagens', 'Portugal histórico'] }],
  ['Terra Sonâmbula', 'Mia Couto', '1992', '', 'demo-sala', 'demo-sala-2', 1, 'porler', { pages: 220, themes: ['Guerra', 'Memória', 'Viagens'], loan: { to: 'Teresa', days: 12 } }],
  ['Jesusalém', 'Mia Couto', '2009', '', 'demo-sala', 'demo-sala-2', 1, 'lido', { pages: 280, themes: ['Memória', 'Família'] }],
  ['A Confissão da Leoa', 'Mia Couto', '2012', '', 'demo-sala', 'demo-sala-2', 1, 'porler', { pages: 260, themes: ['Natureza', 'Condição humana'] }],
  ['Cem Anos de Solidão', 'Gabriel García Márquez', '1967', '', 'demo-sala', 'demo-sala-2', 2, 'lido', { pages: 450, fav: true, genre: 'Realismo mágico', themes: ['Família', 'Memória', 'Solidão'] }],
  ['O Amor nos Tempos de Cólera', 'Gabriel García Márquez', '1985', '', 'demo-sala', 'demo-sala-2', 2, 'porler', { pages: 420, themes: ['Amor', 'Memória'], loan: { to: 'Pedro', days: 40 } }],
  ['Sinais de Fogo', 'Jorge de Sena', '1979', '', 'demo-sala', 'demo-sala-2', 3, 'porler', { pages: 560, themes: ['Portugal histórico', 'Juventude'] }],
  ['A Sibila', 'Agustina Bessa-Luís', '1954', '', 'demo-sala', 'demo-sala-2', 3, 'lido', { pages: 260, themes: ['Família', 'Campo e cidade'] }],
  ['Manual de Pintura e Caligrafia', 'José Saramago', '1977', '', 'demo-sala', 'demo-sala-2', 4, 'porler', { pages: 300, themes: ['Arte', 'Portugal histórico'] }],
  ['O Nome da Rosa', 'Umberto Eco', '1980', '', 'demo-escritorio', 'demo-esc-1', 1, 'lido', { pages: 560, genre: 'Romance histórico', themes: ['Poder e religião', 'Mistério', 'Livros e bibliotecas'] }],
  ['Sapiens', 'Yuval Noah Harari', '2011', '', 'demo-escritorio', 'demo-esc-1', 2, 'lido', { pages: 460, genre: 'Ensaio', themes: ['História da humanidade', 'Ciência'] }],
  ['Portugal, Hoje: O Medo de Existir', 'José Gil', '2004', '', 'demo-escritorio', 'demo-esc-1', 2, 'porler', { pages: 160, genre: 'Ensaio', themes: ['Sociedade portuguesa', 'Filosofia'] }],
  ['História de Portugal', 'José Mattoso', '1993', '', 'demo-escritorio', 'demo-esc-1', 3, 'porler', { pages: 640, genre: 'História', themes: ['Portugal histórico'] }],
  ['Meditações', 'Marco Aurélio', '180', '', 'demo-escritorio', 'demo-esc-1', 4, 'lido', { pages: 200, genre: 'Filosofia', fav: true, themes: ['Filosofia', 'Condição humana'] }],
  ['O Velho e o Mar', 'Ernest Hemingway', '1952', '', 'demo-escritorio', 'demo-esc-1', 5, 'lido', { pages: 130, themes: ['Mar', 'Coragem'] }],
  ['Viagem a Portugal', 'José Saramago', '1981', '', 'demo-escritorio', 'demo-esc-1', 5, 'porler', { pages: 480, themes: ['Viagens', 'Portugal histórico'] }],
  ['Contos Exemplares', 'Sophia de Mello Breyner Andresen', '1962', '', 'demo-quarto', 'demo-quarto-1', 1, 'lido', { pages: 180, genre: 'Contos', themes: ['Condição humana', 'Mar'] }],
  ['O Retorno', 'Dulce Maria Cardoso', '2011', '', 'demo-quarto', 'demo-quarto-1', 1, 'porler', { pages: 270, themes: ['Memória', 'Portugal histórico', 'Família'] }],
  ['As Pessoas Felizes', 'Afonso Cruz', '', '', null, null, 0, 'porler', { pages: 240 }],
];

const WISH = [
  ['Para Onde Vão os Guarda-Chuvas', 'Afonso Cruz', { order: { status: 'caminho', store: 'Wook', tracking: 'RR482913577PT', carrier: 'CTT', days: 2, etaDays: 2 } }],
  ['A Gorda', 'Isabela Figueiredo', { order: { status: 'encomendado', store: 'Bertrand', days: 1 } }],
  ['Pedro Páramo', 'Juan Rulfo', { wishWhy: 'Realismo mágico, como o Cem Anos de Solidão que já tens.' }],
  ['O Livro dos Abraços', 'Eduardo Galeano', { wishWhy: 'Textos curtos sobre memória e afeto.' }],
];

export function hasDemo() { return allBooks().some((b) => b.demo); }

export async function loadDemo() {
  const now = Date.now();
  const house = getHouse();
  house.rooms = house.rooms.filter((x) => !x.demo);
  for (const r of HOUSE.rooms) house.rooms.push(structuredClone(r));
  // A divisão por omissão "Sala" (vazia) dá lugar à de exemplo
  house.rooms = house.rooms.filter((r) => r.demo || r.id !== 'sala' || allBooks().some((b) => b.loc?.room === 'sala'));
  await saveHouse(house);
  const pos = {};
  const books = BOOKS.map(([title, author, year, isbn, room, bc, shelf, status, x], i) => {
    const k = `${bc}-${shelf}`;
    pos[k] = (pos[k] || 0) + 1;
    const { loan, quote, ...rest } = x;
    return {
      id: `demo${i}`, demo: true, title, authors: [author], year, isbn, cover: cov(isbn), color: spineColor(title),
      status, addedAt: now - i * DAY * 3, readAt: status === 'lido' ? now - i * DAY * 9 : undefined,
      loc: room ? { room, case: bc, ...(CUBES[bc]?.[shelf] ? { shelf: CUBES[bc][shelf][0], col: CUBES[bc][shelf][1] } : { shelf }), pos: pos[k] } : null,
      summarySource: rest.summary ? 'ia' : '',
      keywords: [], themes: [], ...rest,
      quote: quote ? { text: quote, source: 'ia' } : undefined,
      loan: loan ? { to: loan.to, date: now - loan.days * DAY } : null,
    };
  });
  const wish = WISH.map(([title, author, x], i) => {
    const o = x.order;
    return {
      id: `demow${i}`, demo: true, wish: true, title, authors: [author], color: spineColor(title), addedAt: now - i * DAY,
      wishWhy: x.wishWhy,
      order: o ? { status: o.status, store: o.store, tracking: o.tracking || '', carrier: o.carrier || '', date: now - o.days * DAY, eta: o.etaDays ? new Date(now + o.etaDays * DAY).toISOString().slice(0, 10) : '' } : undefined,
    };
  });
  await saveMany([...books, ...wish]);
  if (!getSettings().seenSplash) await saveSettings({ seenSplash: true });
  fetchCovers([...books, ...wish].map((b) => b.id));
  return books.length + wish.length;
}

// Capas verdadeiras do Google Books, em segundo plano, uma de cada vez.
const n = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim();
async function fetchCovers(ids) {
  for (const id of ids) {
    const b = getBook(id);
    if (!b || b.cover) continue;
    try {
      const m = (await byTitleAuthor(b.title, b.authors[0])).find((r) => r.cover && (n(r.title).includes(n(b.title)) || n(b.title).includes(n(r.title))));
      if (m) { const cur = getBook(id); if (cur) { cur.cover = m.cover; if (!cur.pages && m.pages) cur.pages = m.pages; await saveBook(cur); } }
    } catch { /* sem capa, fica a cor */ }
    await new Promise((r) => setTimeout(r, 350));
  }
}

export async function clearDemo() {
  for (const b of allBooks().filter((x) => x.demo)) await deleteBook(b.id);
  const house = getHouse();
  house.rooms = house.rooms.filter((r) => !r.demo);
  if (!house.rooms.length) house.rooms.push({ id: 'sala', name: 'Sala', cases: [{ id: 'sala-1', name: 'Estante 1', note: '', shelves: 5 }] });
  await saveHouse(house);
}
