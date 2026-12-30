import { library, wishlist, getSettings, quoteBooks } from '../db.js';
import { orders } from './orders.js';
import { quoteForSession, nextQuote } from '../quotes.js';
import { loadNovelties, cachedNovelties } from '../novelties.js';
import { novStrip, bindNov } from './novstrip.js';
import { esc, icon, cover, authorLine, locText, greeting, norm, statusLabel, quoteHtml, sheet } from '../ui.js';
import { excerpt } from '../notesquotes.js';
import { todoCount, openTodo, maybeOpenTodo } from '../todo.js';
import { themeKey, authorKey, noAuthor } from './themes.js';
import { bookPeople } from '../authors.js';
import { bookLang, langLabel, LANGS } from '../booklang.js';
import { FAMILIES, familyOf, hash, standRow, ledge } from '../look.js';

let filter = 'todos';
let query = '';
let sort = 'recentes';
let view = (() => { try { return localStorage.getItem('exl-view') || 'grelha'; } catch { return 'grelha'; } })();

const FILTERS = [
  ['todos', 'Todos'],
  ['porler', 'Por ler'],
  ['lido', 'Lidos'],
  ['emprestados', 'Emprestados'],
  ['favoritos', 'Favoritos'],
  ['ingles', 'Em inglês'],
];

export function matches(b, q) {
  if (!q) return true;
  const hay = norm([b.title, b.subtitle, ...(b.authors || []), ...(b.themes || []), ...(b.keywords || []), b.genre, b.isbn, locText(b.loc), b.loan?.to, b.notes, langLabel(b)].join(' '));
  return norm(q).split(/\s+/).every((w) => hay.includes(w));
}

function applyFilter(list, f) {
  switch (f) {
    case 'porler': return list.filter((b) => (b.status || 'porler') === 'porler');
    case 'lido': return list.filter((b) => b.status === 'lido');
    case 'aler': return list.filter((b) => b.status === 'aler');
    case 'emprestados': return list.filter((b) => b.loan?.to);
    case 'ingles': return list.filter((b) => bookLang(b) === 'en');
    case 'favoritos': return list.filter((b) => b.fav);
    default: return list;
  }
}

function sorted(list) {
  const by = {
    recentes: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    titulo: (a, b) => a.title.localeCompare(b.title, 'pt'),
    autor: (a, b) => (lastName(a)).localeCompare(lastName(b), 'pt'),
  }[sort];
  return [...list].sort(by);
}
function lastName(b) { const a = (b.authors || [])[0] || ''; return a.split(' ').pop(); }

export function bookRows(list, { empty = 'Nada por aqui.', notes = false } = {}) {
  if (!list.length) return `<div class="card empty"><p class="muted">${esc(empty)}</p></div>`;
  const max = 300;
  const rows = list.slice(0, max).map((b) => `
    <a class="book-row" href="#/livro/${b.id}">
      ${cover(b, 40, 58)}
      <div class="grow">
        <span class="t">${esc(b.title)}</span>
        <span class="m">${esc(authorLine(b) || 'Autor desconhecido')}</span>
        ${b.check && b.checkNote && notes ? `<span class="m note">${esc(b.checkNote)}</span>` : ''}
        <span class="m" style="white-space:normal">${b.loan?.to ? `Emprestado a ${esc(b.loan.to)}` : esc(locText(b.loc, { short: true }))}</span>
      </div>
      ${b.status === 'aler' ? '<span class="badge">A ler</span>' : b.status === 'lido' ? '<span class="badge green">Lido</span>' : ''}
    </a>`).join('');
  const more = list.length > max ? `<p class="hint" style="padding:12px 14px">E mais ${list.length - max}. Usa a pesquisa para encontrar.</p>` : '';
  return `<div class="card flush book-list">${rows}${more}</div>`;
}

export function bookTiles(list, { empty = 'Nada por aqui.' } = {}) {
  if (!list.length) return `<div class="card empty"><p class="muted">${esc(empty)}</p></div>`;
  const max = 240;
  return `<div class="grid">${list.slice(0, max).map((b) => `
    <a class="tile" href="#/livro/${b.id}">
      <div style="position:relative">${cover(b, 0, 0)}
        ${b.status === 'aler' ? '<span class="badge flag">A ler</span>' : b.loan?.to ? '<span class="badge flag">Emprestado</span>' : ''}</div>
      <span class="t">${esc(b.title)}</span>
      <span class="m">${esc((b.authors || [])[0] || '')}</span>
    </a>`).join('')}</div>${list.length > max ? `<p class="hint" style="text-align:center;margin-top:14px">E mais ${list.length - max}. Usa a pesquisa para encontrar.</p>` : ''}`;
}

/** O livro de hoje: o que está a ler ou, se não houver, um da biblioteca, diferente todos os dias. */
function bookOfDay(books) {
  const reading = books.filter((b) => b.status === 'aler').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  if (reading) return { book: reading, reading: true };
  const good = books.filter((b) => b.summary && b.authors?.length && !b.check && !b.unknown);
  const pool = good.filter((b) => b.cover).length >= 30 ? good.filter((b) => b.cover) : good.length ? good : books;
  // A ordem depende do dia e do livro, não da lista: juntar livros a meio do dia não troca a escolha
  const day = new Date().toLocaleDateString('en-CA');
  let best = null, score = -1;
  for (const b of pool) { const h = hash(`${b.id}${day}`) % 1000003; if (h > score) { score = h; best = b; } }
  return { book: best, reading: false };
}

function todayHtml(books) {
  const { book: b, reading } = bookOfDay(books);
  if (!b) return '';
  const pct = reading && b.pages ? Math.min(100, Math.round(((b.page || 0) / b.pages) * 100)) : null;
  const say = (b.summary || '').split(/\n/)[0];
  return `<section>
    <div class="today">
      <a href="#/livro/${b.id}" aria-label="${esc(b.title)}">${cover(b, 150, 222)}</a>
      <div class="txt">
        <p class="eyebrow">${reading ? 'A ler agora' : 'O livro de hoje'}</p>
        <h2 class="${b.title.length > 32 ? 'long' : ''}">${esc(b.title)}</h2>
        ${pct !== null ? `<p class="say num">Página ${b.page || 0} de ${b.pages}</p><div class="progress" style="width:100%"><i style="width:${pct}%"></i></div>`
          : b.title.length > 60 ? '' : say ? `<p class="say">${esc(say)}</p>` : `<p class="say">${esc(authorLine(b))}</p>`}
        <a class="btn" style="margin-top:6px" href="#/livro/${b.id}">Abrir</a>
      </div>
    </div>${ledge}</section>`;
}

/** Prateleiras por família, com as capas de frente. As capas mudam de dia para dia. */
function familyRows(books) {
  const by = new Map();
  for (const b of books) { const f = familyOf(b); if (!f) continue; if (!by.has(f)) by.set(f, []); by.get(f).push(b); }
  const day = new Date().toLocaleDateString('en-CA');
  return FAMILIES.filter(([id]) => (by.get(id) || []).length >= 3).map(([id, name]) => {
    const list = by.get(id);
    const show = list.map((b) => [b, (b.cover ? 0 : 2e6) + (b.unknown ? 4e6 : 0) + (hash(`${day}${b.id}`) % 1000003)]).sort((x, y) => x[1] - y[1]).slice(0, 10).map((x) => x[0]);
    return `<section class="fam"><a class="fam-h" href="#/livros/familia/${id}"><h2>${name}</h2><b aria-label="${list.length} livros, ver todos">${list.length}</b></a>${standRow(show)}</section>`;
  });
}

export function renderLibrary(el) {
  const s = getSettings();
  const books = library();
  const total = books.length;
  const loans = books.filter((b) => b.loan?.to).length;
  const rows = familyRows(books);

  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="gap:6px">
      <div style="flex:1"><p class="muted">${total ? `${total.toLocaleString('pt-PT')} livros` : 'A tua biblioteca'}</p><h1 class="hello">${greeting()}, ${esc(s.name)}</h1></div>
      ${total ? `<a href="#/procurar" class="icon-btn" aria-label="Procurar um livro">${icon('search', 23)}</a>` : ''}
      <a href="#/listas" class="icon-btn dark" aria-label="Listas e definições">${esc((s.name || 'R')[0])}</a>
    </div>
    ${total ? todayHtml(books) : ''}
    ${(() => { const n = todoCount(); return n ? `<button class="card todo-card" data-todo>
      <div class="loc-ico">${icon('check')}</div>
      <div style="flex:1;text-align:left"><p style="font-weight:600">${n === 1 ? 'Há 1 livro para confirmar' : `Há ${n.toLocaleString('pt-PT')} livros para confirmar`}</p><p class="small muted">Um de cada vez: toca para continuar</p></div>${icon('next', 18)}</button>` : ''; })()}
    ${orders().length ? `<a class="card row-link" href="#/encomendas">
      <div class="loc-ico">${icon('gift')}</div>
      <div style="flex:1"><p style="font-weight:600">${orders().length} ${orders().length === 1 ? 'encomenda' : 'encomendas'} a caminho</p><p class="small muted">${esc(orders().map((b) => b.title).slice(0, 2).join(', '))}</p></div>${icon('next', 18)}</a>` : ''}
    ${getSettings().aiError && Date.now() - getSettings().aiError.at < 864e5 ? `<a class="card" href="#/definicoes" style="display:block;text-decoration:none;border:1px solid #E8B4AE;background:#FFF4F2"><p style="font-weight:600;color:#9B302B">Os resumos não estão a ser feitos</p><p class="small muted">${esc(getSettings().aiError.msg)} Toca para ver nas Definições.</p></a>` : ''}
    ${rows.shift() || ''}
    <figure class="quote card" id="quote"></figure>
    ${rows.shift() || ''}
    ${total >= 3 ? `<section id="lib-nov" class="fam" hidden>
      <a class="fam-h" href="#/descobrir"><h2>Acabados de sair</h2><b>Ver todos</b></a>
      <div id="lib-nov-list"></div>
    </section>` : ''}
    ${rows.join('')}
    ${total ? `
    <div class="section-h" style="margin-bottom:-8px"><h2>Procurar de outra forma</h2></div>
    <div class="explore-row">
      <a class="explore-btn" href="#/explorar/temas">${icon('compass', 20)}<span>Por tema</span></a>
      <a class="explore-btn" href="#/explorar/autores">${icon('pen', 20)}<span>Por autor</span></a>
      <a class="explore-btn wide" href="#/explorar/linguas">${icon('book', 20)}<span>Noutras línguas</span></a>
    </div>
    <div class="stats">
      <a class="stat" href="#/procurar"><b>${total.toLocaleString('pt-PT')}</b><span>livros</span></a>
      <a class="stat" href="#/citacoes"><b>${quoteCount().toLocaleString('pt-PT')}</b><span>citações</span></a>
      <a class="stat" href="#/livros/emprestados"><b>${loans}</b><span>emprestados</span></a>
    </div>` : `
    <div class="card empty">
      ${icon('books', 40, 'style="color:var(--gold-text)"')}
      <h2>Ainda não há livros</h2>
      <p class="hint">Começa por um livro: tira uma foto à capa ou escreve o título.</p>
      <a class="btn" href="#/novo">${icon('plus', 20)} Juntar um livro</a>
    </div>`}
  `;

  const qEl = el.querySelector('#quote');
  const drawQuote = (q) => {
    const ex = excerpt(q.text);
    qEl.innerHTML = `<blockquote>${ex.cut ? esc(ex.text) : quoteHtml(q.text)}</blockquote>${ex.cut ? '<button class="link" data-full style="margin:-4px 0 8px">Ler a citação toda</button>' : ''}
      <figcaption>${q.bookId ? `<a href="#/livro/${q.bookId}">` : '<span>'}${esc(q.author)}${q.title ? `, <i>${esc(q.title)}</i>` : ''}${q.bookId ? '</a>' : '</span>'}
      <button class="link" data-nq aria-label="Outra citação">Outra</button></figcaption>`;
    qEl.querySelector('[data-nq]').onclick = () => drawQuote(nextQuote());
    qEl.querySelector('[data-full]')?.addEventListener('click', () => sheet(`<figure class="quote" style="padding:8px 4px 0 34px"><blockquote style="font-size:17px">${quoteHtml(q.text)}</blockquote><figcaption><span>${esc(q.author)}${q.title ? `, <i>${esc(q.title)}</i>` : ''}${q.page ? ` · p. ${esc(q.page)}` : ''}</span></figcaption></figure>`));
  };
  drawQuote(quoteForSession());
  const novSec = el.querySelector('#lib-nov');
  if (novSec) {
    const drawNov = (list) => {
      if (!novSec.isConnected || !list?.length) return;
      const l = list.slice(0, 8);
      novSec.querySelector('#lib-nov-list').innerHTML = novStrip(l);
      bindNov(novSec, l);
      novSec.hidden = false;
    };
    const c = cachedNovelties();
    if (c) drawNov(c); else loadNovelties().then(drawNov).catch(() => {});
  }
  el.querySelector('[data-todo]')?.addEventListener('click', () => openTodo());
  maybeOpenTodo();
}

/** Procurar: a caixa de pesquisa com todos os livros, filtros e ordem. */
export function renderSearch(el) {
  const books = library();
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start;gap:14px">
      <button class="icon-btn" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <h1 class="title-l">Procurar</h1>
    </div>
    <label class="search">
      ${icon('search', 22)}
      <span class="sr-only">Procurar</span>
      <input id="q" type="search" placeholder="Título, autor, tema ou local" value="${esc(query)}" autocomplete="off">
    </label>
    <div class="chips" role="group" aria-label="Filtros">
      ${FILTERS.map(([id, l]) => `<button class="pill ${filter === id ? 'on' : ''}" data-f="${id}">${l}</button>`).join('')}
    </div>
    <div class="section-h" style="align-items:center">
      <h2 id="count"></h2>
      <div style="display:flex;align-items:center;gap:8px">
      <label style="display:flex;align-items:center"><span class="sr-only">Ordenar</span>
        <select id="sort" style="border:0;background:none;font-weight:600;color:var(--ink);font-size:16px;min-height:44px">
          <option value="recentes" ${sort === 'recentes' ? 'selected' : ''}>Recentes</option>
          <option value="titulo" ${sort === 'titulo' ? 'selected' : ''}>Título</option>
          <option value="autor" ${sort === 'autor' ? 'selected' : ''}>Autor</option>
        </select>
      </label>
      <div class="view-toggle" role="group" aria-label="Vista">
        <button data-v="grelha" class="${view === 'grelha' ? 'on' : ''}" aria-label="Capas">${icon('photos', 18)}</button>
        <button data-v="lista" class="${view === 'lista' ? 'on' : ''}" aria-label="Lista">${icon('list', 18)}</button>
      </div></div>
    </div>
    <div id="results"></div>`;
  const results = el.querySelector('#results');
  const count = el.querySelector('#count');
  const draw = () => {
    if (!results) return;
    const list = sorted(applyFilter(books, filter).filter((b) => matches(b, query)));
    count.textContent = query ? `${list.length} encontrados` : `${list.length} ${list.length === 1 ? 'livro' : 'livros'}`;
    const empty = query ? 'Nenhum livro corresponde à pesquisa.' : 'Nada por aqui.';
    results.innerHTML = view === 'grelha' ? bookTiles(list, { empty }) : bookRows(list, { empty });
  };
  draw();
  el.querySelector('#q').addEventListener('input', (e) => { query = e.target.value; draw(); });
  el.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    el.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  }));
  el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.v;
    try { localStorage.setItem('exl-view', view); } catch { /* nada */ }
    el.querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  }));
  el.querySelector('#sort')?.addEventListener('change', (e) => { sort = e.target.value; draw(); });
  if (!query) el.querySelector('#q').focus({ preventScroll: true });
}

const LIST_TITLES = {
  todos: 'Todos os livros', porler: 'Por ler', lido: 'Lidos', aler: 'A ler', emprestados: 'Emprestados', favoritos: 'Favoritos',
};

/** Lista simples: /livros/<filtro> ou /livros/tema/<nome> ou /livros/autor/<nome> */
export function renderBookList(el, kind, arg) {
  let list; let title; let sub = '';
  if (kind === 'tema') {
    const k = themeKey(arg);
    list = library().filter((b) => (b.themes || []).some((x) => themeKey(x) === k));
    title = arg; sub = 'Tema';
  } else if (kind === 'autor') {
    const k = authorKey(arg);
    list = library().filter((b) => [...(b.authors || []), ...bookPeople(b)].some((x) => authorKey(x) === k));
    title = arg; sub = 'Autor';
  } else if (kind === 'familia') {
    list = library().filter((b) => familyOf(b) === arg);
    title = FAMILIES.find((f) => f[0] === arg)?.[1] || 'Livros';
  } else if (kind === 'lingua') {
    list = library().filter((b) => bookLang(b) === arg);
    title = LANGS[arg] ? `Em ${LANGS[arg].toLowerCase()}` : 'Livros'; sub = 'Língua';
  } else if (kind === 'palavra') {
    list = library().filter((b) => (b.keywords || []).includes(arg));
    title = arg; sub = 'Palavra-chave';
  } else if (kind === 'desejos') {
    list = wishlist().filter((b) => !b.order || b.order.status === 'chegou');
    title = 'Lista de desejos';
  } else if (kind === 'estante') {
    list = library().filter((b) => b.loc?.case === arg).sort((a, b) => (a.loc.pos || 1e6) - (b.loc.pos || 1e6));
    title = locText(list[0]?.loc || null, { short: true }).split(' › ').slice(-1)[0] || 'Estante'; sub = 'Pela ordem da arrumação';
  } else if (kind === 'confirmar') {
    list = library().filter((b) => b.check);
    title = 'Livros a confirmar'; sub = 'Lidos de fotos com dúvidas. Toca e confirma ou corrige';
  } else if (kind === 'semautor') {
    list = noAuthor();
    title = 'Livros sem autor'; sub = 'Toca num livro e escreve o autor';
  } else if (kind === 'semsitio') {
    list = library().filter((b) => !b.loc?.room);
    title = 'Livros sem sítio'; sub = 'Toca num livro e escolhe Definir';
  } else {
    list = applyFilter(library(), kind);
    title = LIST_TITLES[kind] || 'Livros';
  }
  if (kind !== 'estante') list = [...list].sort((a, b) => a.title.localeCompare(b.title, 'pt'));
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <div>${sub ? `<p class="eyebrow">${esc(sub)}</p>` : ''}<h1 class="title-l">${esc(title)}</h1></div>
    </div>
    <p class="muted small">${list.length} ${list.length === 1 ? 'livro' : 'livros'}</p>
    ${bookRows(list, { notes: kind === 'confirmar' })}
  `;
}

export { statusLabel };

function quoteCount() {
  return quoteBooks().reduce((n, b) => n + (b.quotes?.length || 0) + (b.quote?.text && !(b.quotes || []).some((q) => q.text === b.quote.text) ? 1 : 0), 0);
}
