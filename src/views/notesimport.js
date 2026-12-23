// Trazer citações das Notas: colar uma ou várias notas, ver como ficam separadas, guardar.
import { library, getBook } from '../db.js';
import { esc, icon, sheet, toast, cover, authorLine, norm, quoteHtml } from '../ui.js';
import { parseNotes, findBook, allQuoteKeys, quoteKey, saveNoteQuotes } from '../notesquotes.js';

let draft = '';

export function renderNotesImport(el) {
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar"><a class="icon-btn" href="#/citacoes" aria-label="Voltar">${icon('back', 20)}</a><h1 class="title-l" style="flex:1;margin-left:10px">Citações das Notas</h1></div>
    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <p class="small"><b>1.</b> Nas Notas, abre a nota, toca no texto e escolhe <b>Selecionar tudo</b> e depois <b>Copiar</b>.</p>
      <p class="small"><b>2.</b> Volta aqui, toca na caixa e escolhe <b>Colar</b>. Podes colar várias notas seguidas.</p>
      <p class="xs muted">A primeira linha deve dizer o livro, como "Citações do Livro da Esperança / Jane Goodall". As páginas entre parênteses, como (53), separam as citações.</p>
      <textarea id="nt" rows="9" placeholder="Cola aqui a nota…" style="width:100%;font:15px/1.45 var(--sans);padding:12px;border-radius:12px;border:1px solid var(--line-2);background:#fff;resize:vertical">${esc(draft)}</textarea>
      <div class="row" style="gap:8px">
        <button class="btn light" data-paste>${icon('note', 18)} Colar</button>
        <label class="btn light">${icon('book', 18)} Ficheiros<input type="file" accept=".txt,text/plain" multiple hidden data-files></label>
      </div>
      <button class="btn gold" data-go>Separar as citações</button>
    </div>
    <div id="nt-out" style="display:flex;flex-direction:column;gap:14px;margin-top:14px"></div>`;
  const ta = el.querySelector('#nt');
  ta.oninput = () => { draft = ta.value; };
  el.querySelector('[data-paste]').onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { ta.value = (ta.value ? ta.value + '\n\n' : '') + t; draft = ta.value; } }
    catch { toast('Toca na caixa e escolhe Colar'); ta.focus(); }
  };
  el.querySelector('[data-files]').onchange = async (e) => {
    const texts = await Promise.all([...e.target.files].map((f) => f.text()));
    ta.value = [ta.value, ...texts].filter(Boolean).join('\n\n'); draft = ta.value;
    review(el, ta.value);
  };
  el.querySelector('[data-go]').onclick = () => review(el, ta.value);
}

function review(el, text) {
  const out = el.querySelector('#nt-out');
  const { groups, missing } = parseNotes(text);
  if (!groups.length) { out.innerHTML = '<div class="card"><p class="hint">Não encontrei citações neste texto. Confirma que colaste a nota.</p></div>'; return; }
  const keys = allQuoteKeys();
  const state = groups.map((g) => {
    const book = findBook(g.title, g.author);
    return { ...g, book, on: g.quotes.map((q) => !keys.has(quoteKey(q.text))), dup: g.quotes.map((q) => keys.has(quoteKey(q.text))) };
  });
  const draw = () => {
    const total = state.reduce((n, g) => n + g.on.filter(Boolean).length, 0);
    out.innerHTML = `${missing > 0 ? `<div class="notice">${icon('info', 18)}<span>Uma parte do texto não ficou em nenhuma citação. Confirma antes de guardar.</span></div>` : `<p class="small muted" style="text-align:center">Todo o texto ficou nas citações, tal como estava.</p>`}
      ${state.map((g, gi) => `<div class="card" style="display:flex;flex-direction:column;gap:10px">
        <div class="field"><label>Livro</label><input data-t="${gi}" value="${esc(g.title)}" placeholder="Título do livro"></div>
        <div class="field"><label>Autor</label><input data-a="${gi}" value="${esc(g.author)}" placeholder="Autor"></div>
        <div style="display:flex;align-items:center;gap:10px">${g.book ? `${cover(g.book, 30, 44)}<p class="small" style="flex:1">Junta ao livro <b>${esc(g.book.title)}</b> da biblioteca.</p>` : '<p class="small muted" style="flex:1">Este livro não está na biblioteca. As citações ficam guardadas à mesma.</p>'}<button class="pill" data-pick="${gi}">Mudar</button></div>
        <p class="eyebrow">${g.quotes.length} citações · ${g.on.filter(Boolean).length} escolhidas</p>
        ${g.quotes.map((q, qi) => `<label class="nq ${g.on[qi] ? '' : 'off'}"><input type="checkbox" data-q="${gi}|${qi}" ${g.on[qi] ? 'checked' : ''}>
          <span><span class="xs muted">${q.page ? `p. ${esc(q.page)}` : 'sem página'}${q.chapter ? ` · ${esc(q.chapter)}` : ''}${g.dup[qi] ? ' · já está guardada' : ''}</span>
          <span class="nq-t">${quoteHtml(q.text)}</span></span></label>`).join('')}
      </div>`).join('')}
      <button class="btn gold block" data-save ${total ? '' : 'disabled'}>Guardar ${total} ${total === 1 ? 'citação' : 'citações'}</button>`;
    out.querySelectorAll('[data-q]').forEach((x) => x.onchange = () => { const [gi, qi] = x.dataset.q.split('|').map(Number); state[gi].on[qi] = x.checked; draw(); });
    out.querySelectorAll('[data-t]').forEach((x) => x.onchange = () => { const g = state[+x.dataset.t]; g.title = x.value.trim(); g.book = findBook(g.title, g.author); draw(); });
    out.querySelectorAll('[data-a]').forEach((x) => x.onchange = () => { const g = state[+x.dataset.a]; g.author = x.value.trim(); if (!g.book) g.book = findBook(g.title, g.author); draw(); });
    out.querySelectorAll('[data-pick]').forEach((x) => x.onclick = () => pickBook((b) => { const g = state[+x.dataset.pick]; g.book = b; if (b) { g.title = b.title; g.author = authorLine(b); } draw(); }));
    out.querySelector('[data-save]').onclick = async () => {
      let n = 0;
      for (const g of state) {
        const quotes = g.quotes.filter((_, i) => g.on[i]);
        if (!quotes.length) continue;
        if (!g.title && !g.book) { toast('Falta dizer de que livro são as citações'); return; }
        n += await saveNoteQuotes({ book: g.book, title: g.title, author: g.author, quotes });
      }
      draft = '';
      toast(n ? `Guardei ${n} ${n === 1 ? 'citação' : 'citações'}` : 'Estas citações já estavam guardadas', 3500);
      location.hash = '#/citacoes';
    };
  };
  draw();
  out.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function pickBook(done) {
  const books = library().filter((b) => !b.demo).sort((a, b) => a.title.localeCompare(b.title, 'pt'));
  sheet(`<h2 class="title-l">De que livro são?</h2>
    <label class="search">${icon('search', 20)}<input id="pk-q" type="search" placeholder="Parte do título ou do autor…"></label>
    <div id="pk-list" class="card flush" style="max-height:48vh;overflow:auto;margin-top:10px"></div>
    <button class="btn light" data-none>Não está na biblioteca</button>`, (el, close) => {
    const list = el.querySelector('#pk-list');
    const draw = (term = '') => {
      const t = norm(term);
      list.innerHTML = books.filter((b) => !t || norm(`${b.title} ${authorLine(b)}`).includes(t)).slice(0, 60).map((b) => `<button class="book-row" data-id="${b.id}" style="width:100%;text-align:left;background:none;border:0">${cover(b, 30, 44)}<div class="grow"><span class="t">${esc(b.title)}</span><span class="m">${esc(authorLine(b))}</span></div></button>`).join('') || '<p class="muted" style="padding:14px">Nenhum livro com esse nome.</p>';
      list.querySelectorAll('[data-id]').forEach((x) => x.onclick = () => { close(); done(getBook(x.dataset.id)); });
    };
    draw();
    el.querySelector('#pk-q').oninput = (e) => draw(e.target.value);
    el.querySelector('[data-none]').onclick = () => { close(); done(null); };
  });
}
renderNotesImport.live = false;
