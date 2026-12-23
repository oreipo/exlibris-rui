// Biblioteca de citações: todas as frases guardadas, de todos os livros.
import { library, getBook } from '../db.js';
import { esc, icon, sheet, cover, authorLine, norm } from '../ui.js';
import { myQuotes, quoteSheet } from './book.js';

function allQuotes() {
  const out = [];
  for (const b of library()) {
    for (const q of myQuotes(b)) out.push({ ...q, mine: true, book: b });
    if (b.quote?.text && b.quote.source !== 'rui') out.push({ ...b.quote, mine: false, book: b });
  }
  // As do Rui primeiro, as mais recentes no topo
  return out.sort((a, b) => (b.mine - a.mine) || ((b.at || 0) - (a.at || 0)));
}

export function renderCitations(el, filter = 'todas') {
  el.className = 'screen';
  const all = allQuotes();
  const mineN = all.filter((q) => q.mine).length;
  const draw = (f, term = '') => {
    const t = norm(term);
    const list = all.filter((q) => (f === 'rui' ? q.mine : f === 'ia' ? !q.mine : true))
      .filter((q) => !t || norm(`${q.text} ${q.book.title} ${authorLine(q.book)}`).includes(t));
    el.querySelector('#cit-list').innerHTML = list.length ? list.map((q) => `
      <a class="card quote cit" href="#/livro/${q.book.id}" style="display:block;text-decoration:none;padding:20px 20px 16px 44px">
        <blockquote>${esc(q.text).replace(/ \/ /g, '<br>')}</blockquote>
        <figcaption><span><b>${esc(q.book.title)}</b>${authorLine(q.book) ? ` · ${esc(authorLine(q.book))}` : ''}${q.page ? ` · p. ${esc(q.page)}` : ''}</span></figcaption>
        <p class="xs" style="margin-top:6px;color:${q.mine ? 'var(--gold-d, #C98A1B)' : 'var(--muted)'}">${q.mine ? 'Guardada pelo Rui' : 'Sugerida pela IA'}</p>
      </a>`).join('') : `<p class="muted" style="text-align:center;padding:24px 0">${all.length ? 'Nenhuma citação com essa procura.' : 'Ainda não há citações. Toca em “Juntar uma citação” para guardar a primeira.'}</p>`;
    el.querySelectorAll('[data-f]').forEach((c) => c.classList.toggle('on', c.dataset.f === f));
  };
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <h1 class="title-l" style="flex:1">Citações</h1>
    </div>
    <button class="btn gold block" data-add>${icon('camera', 20)} Juntar uma citação</button>
    <label class="search" style="margin-top:12px">${icon('search', 20)}<input id="cit-q" type="search" placeholder="Procurar uma frase, livro ou autor…" aria-label="Procurar citações"></label>
    <div class="filters" style="margin:12px 0;display:flex;gap:8px;flex-wrap:wrap">
      <button class="pill" data-f="todas">Todas ${all.length}</button>
      <button class="pill" data-f="rui">Do Rui ${mineN}</button>
      <button class="pill" data-f="ia">Da IA ${all.length - mineN}</button>
    </div>
    <div id="cit-list" style="display:flex;flex-direction:column;gap:12px"></div>
  `;
  let f = filter;
  const q = el.querySelector('#cit-q');
  draw(f);
  q.oninput = () => draw(f, q.value);
  el.querySelectorAll('[data-f]').forEach((c) => c.onclick = () => { f = c.dataset.f; draw(f, q.value); });
  el.querySelector('[data-add]').onclick = () => pickBook();
}

// Escolher o livro a que pertence a citação e abrir a folha de guardar
function pickBook() {
  const books = library().slice().sort((a, b) => a.title.localeCompare(b.title, 'pt'));
  sheet(`
    <h2 class="title-l">De que livro é?</h2>
    <label class="search">${icon('search', 20)}<input id="pk-q" type="search" placeholder="Escreve parte do título ou do autor…" aria-label="Procurar livro"></label>
    <div id="pk-list" class="card flush" style="max-height:52vh;overflow:auto;margin-top:10px"></div>
  `, (el, close) => {
    const list = el.querySelector('#pk-list');
    const draw = (term = '') => {
      const t = norm(term);
      const found = books.filter((b) => !t || norm(`${b.title} ${authorLine(b)}`).includes(t)).slice(0, 60);
      list.innerHTML = found.map((b) => `<button class="book-row" data-id="${b.id}" style="width:100%;text-align:left;background:none;border:0">${cover(b, 34, 50)}<div class="grow"><span class="t">${esc(b.title)}</span><span class="m">${esc(authorLine(b))}</span></div></button>`).join('') || '<p class="muted" style="padding:14px">Nenhum livro com esse nome.</p>';
      list.querySelectorAll('[data-id]').forEach((x) => x.onclick = () => { close(); quoteSheet(getBook(x.dataset.id)); });
    };
    draw();
    el.querySelector('#pk-q').oninput = (e) => draw(e.target.value);
  });
}
