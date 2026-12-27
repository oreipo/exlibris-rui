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
];

export function matches(b, q) {
  if (!q) return true;
  const hay = norm([b.title, b.subtitle, ...(b.authors || []), ...(b.themes || []), ...(b.keywords || []), b.genre, b.isbn, locText(b.loc), b.loan?.to, b.notes].join(' '));
  return norm(q).split(/\s+/).every((w) => hay.includes(w));
}

function applyFilter(list, f) {
  switch (f) {
    case 'porler': return list.filter((b) => (b.status || 'porler') === 'porler');
    case 'lido': return list.filter((b) => b.status === 'lido');
    case 'aler': return list.filter((b) => b.status === 'aler');
    case 'emprestados': return list.filter((b) => b.loan?.to);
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
        <span class="m">${b.loan?.to ? `Emprestado a ${esc(b.loan.to)}` : esc(locText(b.loc, { short: true }))}</span>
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
      <div style="position:relative">${cover(b, 0, 0).replace('style="width:0px;height:0px;', 'style="')}
        ${b.status === 'aler' ? '<span class="badge flag">A ler</span>' : b.loan?.to ? '<span class="badge flag">Emprestado</span>' : ''}</div>
      <span class="t">${esc(b.title)}</span>
      <span class="m">${esc((b.authors || [])[0] || '')}</span>
    </a>`).join('')}</div>${list.length > max ? `<p class="hint" style="text-align:center;margin-top:14px">E mais ${list.length - max}. Usa a pesquisa para encontrar.</p>` : ''}`;
}

export function renderLibrary(el) {
  const s = getSettings();
  const books = library();
  const total = books.length;
  const read = books.filter((b) => b.status === 'lido').length;
  const loans = books.filter((b) => b.loan?.to).length;
  const reading = books.filter((b) => b.status === 'aler').sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];

  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar">
      <div><p class="eyebrow">${greeting()}, ${esc(s.name)}</p><h1 class="title-xl" style="margin-top:4px">A tua biblioteca</h1></div>
      <a href="#/listas" class="icon-btn dark" aria-label="Listas e definições">${esc((s.name || 'R')[0])}</a>
    </div>
    <figure class="quote" id="quote"></figure>
    <label class="search">
      ${icon('search', 20)}
      <span class="sr-only">Pesquisar</span>
      <input id="q" type="search" placeholder="Título, autor, tema ou local…" value="${esc(query)}" autocomplete="off">
    </label>
    ${total ? `<div class="explore-row">
      <a class="explore-btn" href="#/explorar/temas">${icon('compass', 20)}<span>Por tema</span></a>
      <a class="explore-btn" href="#/explorar/autores">${icon('pen', 20)}<span>Por autor</span></a>
    </div>` : ''}
    ${reading ? `
    <a class="reading" href="#/livro/${reading.id}">
      ${reading.cover ? `<div class="bg" style="background-image:url('${esc(reading.cover)}')"></div>` : `<div class="bg" style="background:${reading.color || '#8C2F2B'}"></div>`}
      ${cover(reading, 76, 114)}
      <div style="flex:1;display:flex;flex-direction:column;gap:5px;min-width:0">
        <p class="eyebrow">A ler agora</p>
        <p class="title">${esc(reading.title)}</p>
        <p class="sub">${esc(authorLine(reading))}</p>
        ${reading.pages ? `<div style="margin-top:auto" class="progress"><i style="width:${Math.min(100, Math.round(((reading.page || 0) / reading.pages) * 100))}%"></i></div>
        <p class="sub num" style="font-size:12px">Página ${reading.page || 0} de ${reading.pages} · ${Math.min(100, Math.round(((reading.page || 0) / reading.pages) * 100))}%</p>` : ''}
      </div>
    </a>` : ''}
    ${total ? `
    <div class="stats">
      <a class="stat" href="#/livros/todos"><b>${total.toLocaleString('pt-PT')}</b><span>livros</span></a>
      <a class="stat" href="#/citacoes"><b>${quoteCount().toLocaleString('pt-PT')}</b><span>citações</span></a>
      <a class="stat" href="#/livros/emprestados"><b>${loans}</b><span>emprestados</span></a>
    </div>` : ''}
    ${orders().length ? `<a class="card" href="#/encomendas" style="display:flex;align-items:center;gap:12px;text-decoration:none">
      <div class="loc-ico" style="background:var(--gold);color:var(--ink-2)">${icon('gift')}</div>
      <div style="flex:1"><p style="font-weight:600">${orders().length} ${orders().length === 1 ? 'encomenda' : 'encomendas'} a caminho</p><p class="xs muted">${esc(orders().map((b) => b.title).slice(0, 2).join(' · '))}</p></div>${icon('next', 18)}</a>` : ''}
    ${(() => { const n = todoCount(); return n ? `<button class="card todo-card" data-todo>
      <div class="loc-ico" style="background:var(--gold);color:var(--ink-2)">${icon('check')}</div>
      <div style="flex:1;text-align:left"><p style="font-weight:600">${n === 1 ? 'Há 1 livro para confirmar' : `Há ${n.toLocaleString('pt-PT')} livros para confirmar`}</p><p class="xs muted">Um de cada vez: toca para continuar</p></div>${icon('next', 18)}</button>` : ''; })()}
    ${getSettings().aiError && Date.now() - getSettings().aiError.at < 864e5 ? `<a class="card" href="#/definicoes" style="display:block;text-decoration:none;border:1px solid #E8B4AE;background:#FFF4F2"><p class="small" style="font-weight:600;color:#B3261E">Os resumos não estão a ser feitos</p><p class="xs muted">${esc(getSettings().aiError.msg)} Toca para ver nas Definições.</p></a>` : ''}
    ${total >= 3 ? `<section id="lib-nov" hidden>
      <div class="section-h" style="margin-bottom:10px"><div><p class="eyebrow">Acabados de sair</p><h2 style="margin-top:2px">Novidades para ti</h2></div><a class="link" href="#/descobrir">Ver tudo</a></div>
      <div id="lib-nov-list"></div>
    </section>` : ''}
    ${total ? `
    <div class="chips" role="group" aria-label="Filtros">
      ${FILTERS.map(([id, l]) => `<button class="pill ${filter === id ? 'on' : ''}" data-f="${id}">${l}</button>`).join('')}
    </div>
    <div class="section-h">
      <h2 id="count"></h2>
      <div style="display:flex;align-items:center;gap:8px">
      <label class="small muted" style="display:flex;align-items:center;gap:4px"><span class="sr-only">Ordenar</span>
        <select id="sort" style="border:0;background:none;font-weight:600;color:var(--ink);font-size:13.5px">
          <option value="recentes" ${sort === 'recentes' ? 'selected' : ''}>Recentes</option>
          <option value="titulo" ${sort === 'titulo' ? 'selected' : ''}>Título</option>
          <option value="autor" ${sort === 'autor' ? 'selected' : ''}>Autor</option>
        </select>
      </label>
      <div class="view-toggle" role="group" aria-label="Vista">
        <button data-v="grelha" class="${view === 'grelha' ? 'on' : ''}" aria-label="Capas">${icon('photos', 16)}</button>
        <button data-v="lista" class="${view === 'lista' ? 'on' : ''}" aria-label="Lista">${icon('list', 16)}</button>
      </div></div>
    </div>
    <div id="results"></div>` : `
    <div class="card empty">
      ${icon('book', 40, 'style="color:#C98A1B"')}
      <h2>Ainda não há livros</h2>
      <p class="hint">Começa por uma prateleira: tira uma foto às lombadas, ou lê o código de barras de um livro.</p>
      <a class="btn" href="#/novo">${icon('camera', 20)} Adicionar livros</a>
    </div>`}
  `;

  const qEl = el.querySelector('#quote');
  const drawQuote = (q) => {
    const ex = excerpt(q.text);
    qEl.innerHTML = `<blockquote>${ex.cut ? esc(ex.text) : quoteHtml(q.text)}</blockquote>${ex.cut ? '<button class="link" data-full style="margin:-4px 0 8px">Ler a citação toda</button>' : ''}
      <figcaption>${q.bookId ? `<a href="#/livro/${q.bookId}">` : '<span>'}${esc(q.author)}${q.title ? `, <i>${esc(q.title)}</i>` : ''}${q.bookId ? '</a>' : '</span>'}
      <button class="link" data-nq aria-label="Outra citação">Outra</button></figcaption>`;
    qEl.querySelector('[data-nq]').onclick = () => drawQuote(nextQuote());
    qEl.querySelector('[data-full]')?.addEventListener('click', () => sheet(`<figure class="quote" style="padding:8px 4px 0 30px"><blockquote style="font-size:17px">${quoteHtml(q.text)}</blockquote><figcaption><span>${esc(q.author)}${q.title ? `, <i>${esc(q.title)}</i>` : ''}${q.page ? ` · p. ${esc(q.page)}` : ''}</span></figcaption></figure>`));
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
  el.querySelector('[data-todo]')?.addEventListener('click', () => openTodo());
  maybeOpenTodo();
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
