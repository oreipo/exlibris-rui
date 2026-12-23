// Biblioteca de citações: todas as frases guardadas, de todos os livros.
import { library, getBook, quoteBooks } from '../db.js';
import { esc, icon, sheet, cover, authorLine, norm, quoteHtml } from '../ui.js';
import { myQuotes, quoteSheet } from './book.js';
import { editSavedQuote, quoteThemeCounts } from '../quoteedit.js';

function allQuotes() {
  const out = [];
  for (const b of quoteBooks()) {
    myQuotes(b).forEach((q, qi) => out.push({ ...q, mine: true, book: b, qi }));
    if (b.quote?.text && b.quote.source !== 'rui') out.push({ ...b.quote, mine: false, book: b });
  }
  // As do Rui primeiro, as mais recentes no topo
  return out.sort((a, b) => (b.mine - a.mine) || ((b.at || 0) - (a.at || 0)));
}

let theme = null;

export function renderCitations(el, filter = 'todas') {
  el.className = 'screen';
  const all = allQuotes();
  const mineN = all.filter((q) => q.mine).length;
  const draw = (f, term = '') => {
    const t = norm(term);
    const list = all.filter((q) => (f === 'rui' ? q.mine : f === 'ia' ? !q.mine : true))
      .filter((q) => !theme || (q.themes || []).includes(theme))
      .filter((q) => !t || norm(`${q.text} ${q.book.title} ${authorLine(q.book)} ${(q.themes || []).join(' ')}`).includes(t));
    el.querySelector('#cit-list').innerHTML = list.length ? list.map((q) => `
      <${q.book.quotesOnly ? 'div' : 'a'} class="card quote cit" ${q.book.quotesOnly ? '' : `href="#/livro/${q.book.id}"`} style="display:block;text-decoration:none;padding:20px 20px 16px 44px">
        <blockquote class="${q.text.length > 420 ? 'long' : ''}">${quoteHtml(q.text)}</blockquote>
        <figcaption><span><b>${esc(q.book.title)}</b>${authorLine(q.book) ? ` · ${esc(authorLine(q.book))}` : ''}${q.page ? ` · p. ${esc(q.page)}` : ''}${q.chapter ? ` · ${esc(q.chapter)}` : ''}</span></figcaption>
        ${q.themes?.length ? `<p class="nq-foot" style="margin-top:8px">${q.themes.map((th) => `<em class="tag">${esc(th)}</em>`).join('')}</p>` : ''}
        <p class="xs" style="margin-top:6px;display:flex;justify-content:space-between;gap:8px;color:${q.mine ? 'var(--gold-d, #C98A1B)' : 'var(--muted)'}"><span>${q.mine ? 'Guardada pelo Rui' : 'Sugerida pela IA'}${q.book.quotesOnly ? ' · livro que não está na biblioteca' : ''}</span>${q.mine ? `<button class="link" data-qe="${q.book.id}|${q.qi}">Editar</button>` : ''}</p>
      </${q.book.quotesOnly ? 'div' : 'a'}>`).join('') : `<p class="muted" style="text-align:center;padding:24px 0">${all.length ? 'Nenhuma citação com essa procura.' : 'Ainda não há citações. Toca em “Juntar uma citação” para guardar a primeira.'}</p>`;
    el.querySelectorAll('[data-f]').forEach((c) => c.classList.toggle('on', c.dataset.f === f));
    el.querySelectorAll('[data-th]').forEach((c) => c.classList.toggle('on', c.dataset.th === theme));
    el.querySelectorAll('[data-qe]').forEach((x) => x.onclick = (e) => { e.preventDefault(); e.stopPropagation(); const [id, qi] = x.dataset.qe.split('|'); editSavedQuote(id, +qi, () => renderCitations(el, f)); });
  };
  const themes = quoteThemeCounts();
  if (theme && !themes.some(([th]) => th === theme)) theme = null;
  el.innerHTML = `
    <div class="topbar"><h1 class="title-xl">Citações</h1></div>
    <button class="btn gold block" data-add>${icon('camera', 20)} Juntar uma citação</button>
    <a class="btn light block" href="#/citacoes/notas" style="margin-top:8px">${icon('note', 20)} Trazer citações das Notas</a>
    <label class="search" style="margin-top:12px">${icon('search', 20)}<input id="cit-q" type="search" placeholder="Procurar uma frase, livro ou autor…" aria-label="Procurar citações"></label>
    <div class="filters" style="margin:12px 0;display:flex;gap:8px;flex-wrap:wrap">
      <button class="pill" data-f="todas">Todas ${all.length}</button>
      <button class="pill" data-f="rui">Do Rui ${mineN}</button>
      <button class="pill" data-f="ia">Da IA ${all.length - mineN}</button>
    </div>
    ${themes.length ? `<p class="eyebrow" style="margin:4px 0 6px">Temas</p><div class="chips" role="group" aria-label="Temas das citações" style="margin-bottom:12px">${themes.map(([th, n]) => `<button class="pill" data-th="${esc(th)}">${esc(th)} <span style="opacity:.6">${n}</span></button>`).join('')}</div>` : ''}
    <div id="cit-list" style="display:flex;flex-direction:column;gap:12px"></div>
  `;
  let f = filter;
  const q = el.querySelector('#cit-q');
  draw(f);
  q.oninput = () => draw(f, q.value);
  el.querySelectorAll('[data-f]').forEach((c) => c.onclick = () => { f = c.dataset.f; draw(f, q.value); });
  el.querySelectorAll('[data-th]').forEach((c) => c.onclick = () => { theme = theme === c.dataset.th ? null : c.dataset.th; draw(f, q.value); });
  el.querySelector('[data-add]').onclick = () => pickBook();
  el.querySelector('#cit-list').addEventListener('click', (e) => {
    const bq = e.target.closest('blockquote.long');
    if (!bq) return;
    if (!bq.classList.contains('open')) { e.preventDefault(); bq.classList.add('open'); }
  });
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
