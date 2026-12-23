// Editar uma citação (texto, página, capítulo, livro, temas) e escolher temas.
import { quoteBooks, library, getBook, saveBook, getSettings, saveSettings } from './db.js';
import { esc, icon, sheet, toast, norm, byPt, cover, authorLine } from './ui.js';
import { allThemes } from './enrich.js';

/** Temas que existem: os dos livros e os das citações. */
export function allQuoteThemes() {
  const s = new Set(allThemes().map(([t]) => t));
  for (const b of quoteBooks()) for (const q of b.quotes || []) for (const t of q.themes || []) s.add(t);
  return [...s].sort(byPt);
}

/** Contagem de citações por tema, por ordem alfabética. */
export function quoteThemeCounts() {
  const m = new Map();
  for (const b of quoteBooks()) for (const q of b.quotes || []) for (const t of q.themes || []) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => byPt(a[0], b[0]));
}

/** Escolha de temas com procura e tema novo. Devolve () => [temas escolhidos]. */
export function themePicker(root, initial = []) {
  const chosen = new Set(initial);
  const options = [...new Set([...initial, ...allQuoteThemes()])].sort(byPt);
  root.innerHTML = `<div style="display:flex;gap:8px;margin-bottom:8px"><input type="search" data-tq placeholder="Procurar ou escrever um tema novo…" style="flex:1" autocomplete="off"><button class="btn light" type="button" data-tadd>Juntar</button></div><div class="theme-pick" data-tbox></div>`;
  const inp = root.querySelector('[data-tq]'), box = root.querySelector('[data-tbox]');
  const draw = () => {
    const f = norm(inp.value);
    const shown = options.map((t, i) => [t, i]).filter(([t]) => !f || norm(t).includes(f)).sort((a, b) => (chosen.has(b[0]) - chosen.has(a[0])) || byPt(a[0], b[0]));
    box.innerHTML = shown.map(([t, i]) => `<button type="button" class="pill ${chosen.has(t) ? 'on' : ''}" data-th="${i}">${esc(t)}</button>`).join('') || `<p class="xs muted">${f ? 'Nenhum tema com esse nome. Toca em Juntar para o criar.' : 'Ainda não há temas. Escreve um em cima.'}</p>`;
    box.querySelectorAll('[data-th]').forEach((x) => x.onclick = () => { const t = options[+x.dataset.th]; chosen.has(t) ? chosen.delete(t) : chosen.add(t); draw(); });
  };
  const add = () => {
    const t = inp.value.trim().replace(/^./, (c) => c.toUpperCase());
    if (!t) return;
    const same = options.find((o) => o.toLowerCase() === t.toLowerCase());
    if (!same) { options.push(t); options.sort(byPt); }
    chosen.add(same || t); inp.value = ''; draw();
  };
  root.querySelector('[data-tadd]').onclick = add;
  inp.oninput = draw;
  inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
  draw();
  return () => [...chosen].sort(byPt);
}

/**
 * Folha de edição. q = { text, page, chapter, themes }.
 * opts: { title, bookLabel, onPickBook, onSave(q), onDelete(), onSplit([a, b]), onMergePrev() }
 */
export function quoteEditSheet(q, opts) {
  sheet(`<h2 class="title-l">${esc(opts.title || 'Editar citação')}</h2>
    ${opts.onPickBook ? `<div class="field"><label>Livro</label><button class="btn light" data-book style="justify-content:flex-start">${icon('book', 18)} <span data-bl>${esc(opts.bookLabel || 'Escolher livro')}</span></button></div>` : ''}
    <div class="field"><label for="qe-t">Texto</label><textarea id="qe-t" rows="9" style="font:16px/1.5 var(--serif, Literata, serif)">${esc(q.text)}</textarea>
      ${opts.onSplit ? '<span class="xs muted">Para separar em duas, põe o cursor onde a segunda começa e toca em Separar.</span>' : ''}</div>
    <div class="row">
      <div class="field"><label for="qe-p">Página</label><input id="qe-p" inputmode="numeric" value="${esc(q.page || '')}"></div>
      <div class="field"><label for="qe-c">Capítulo</label><input id="qe-c" value="${esc(q.chapter || '')}"></div>
    </div>
    <div class="field"><label>Temas da citação</label><div data-themes></div></div>
    ${opts.onSplit || opts.onMergePrev ? `<div class="row">${opts.onSplit ? '<button class="btn light" data-split>Separar aqui</button>' : ''}${opts.onMergePrev ? '<button class="btn light" data-merge>Juntar à anterior</button>' : ''}</div>` : ''}
    <div class="row">${opts.onDelete ? '<button class="btn danger" data-del>Apagar</button>' : ''}<button class="btn" data-ok>Guardar</button></div>`, (el, close) => {
    const themes = themePicker(el.querySelector('[data-themes]'), q.themes || []);
    const ta = el.querySelector('#qe-t');
    const read = () => ({ ...q, text: ta.value.trim(), page: el.querySelector('#qe-p').value.trim(), chapter: el.querySelector('#qe-c').value.trim(), themes: themes() });
    el.querySelector('[data-book]')?.addEventListener('click', () => opts.onPickBook((label) => { el.querySelector('[data-bl]').textContent = label; }));
    el.querySelector('[data-ok]').onclick = () => {
      const v = read();
      if (!v.text) return toast('A citação não pode ficar vazia');
      close(); opts.onSave(v);
    };
    el.querySelector('[data-del]')?.addEventListener('click', () => { close(); opts.onDelete(); });
    el.querySelector('[data-merge]')?.addEventListener('click', () => { close(); opts.onMergePrev(); });
    el.querySelector('[data-split]')?.addEventListener('click', () => {
      const at = ta.selectionStart || 0;
      const a = ta.value.slice(0, at).trim(), b = ta.value.slice(at).trim();
      if (!a || !b) return toast('Põe o cursor no sítio onde a segunda citação começa');
      const v = read();
      close(); opts.onSplit([{ ...v, text: a }, { ...v, text: b }]);
    });
  });
}

/** Escolher um livro da biblioteca (ou nenhum). done(book|null) */
export function pickLibraryBook(done, title = 'De que livro é?') {
  const books = library().filter((b) => !b.demo).sort((a, b) => a.title.localeCompare(b.title, 'pt'));
  sheet(`<h2 class="title-l">${esc(title)}</h2>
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

// ---------- guardar alterações de uma citação já guardada ----------
function listOf(b) {
  const list = [...(b.quotes || [])];
  if (b.quote?.source === 'rui' && b.quote.text && !list.some((x) => x.text === b.quote.text)) list.unshift(b.quote);
  return list;
}
async function writeList(b, list) {
  await saveBook({ ...getBook(b.id), quotes: list, quote: b.quote?.source === 'rui' ? null : b.quote });
}

/** Lembrar o que foi apagado, para não voltar ao colar a mesma nota. */
export async function rememberDeleted(q) {
  const k = q.origKey || q.key;
  if (!k) return;
  const s = getSettings().deletedQuotes || [];
  if (!s.includes(k)) await saveSettings({ deletedQuotes: [...s, k].slice(-3000) });
}

/** Abrir a edição de uma citação guardada (índice na lista de citações do Rui desse livro). */
export function editSavedQuote(bookId, index, after) {
  const b = getBook(bookId);
  const list = listOf(b);
  const q = list[index];
  if (!q) return;
  let move = undefined; // livro novo (ou null = "não está na biblioteca")
  quoteEditSheet(q, {
    bookLabel: b.quotesOnly ? `${b.title} (não está na biblioteca)` : b.title,
    onPickBook: (setLabel) => pickLibraryBook((nb) => { move = nb; setLabel(nb ? nb.title : `${b.title} (não está na biblioteca)`); }, 'Mudar para que livro?'),
    onSave: async (v) => {
      const nq = { ...v, edited: true };
      if (move && move.id !== b.id) {
        list.splice(index, 1); await writeList(b, list);
        await saveBook({ ...getBook(move.id), quotes: [...(getBook(move.id).quotes || []), nq] });
        if (b.quotesOnly && !list.length) { const { deleteBook } = await import('./db.js'); await deleteBook(b.id); }
      } else { list[index] = nq; await writeList(b, list); }
      toast('Citação guardada'); after?.();
    },
    onDelete: async () => {
      list.splice(index, 1); await writeList(b, list); await rememberDeleted(q);
      if (b.quotesOnly && !list.length) { const { deleteBook } = await import('./db.js'); await deleteBook(b.id); }
      toast('Citação apagada'); after?.();
    },
    onSplit: async ([a, c]) => { list.splice(index, 1, { ...a, edited: true }, { ...c, edited: true, at: (q.at || Date.now()) - 1 }); await writeList(b, list); toast('Ficaram duas citações'); after?.(); },
    onMergePrev: index > 0 ? async () => { const p = list[index - 1]; list.splice(index - 1, 2, { ...p, text: `${p.text}\n\n${q.text}`, themes: [...new Set([...(p.themes || []), ...(q.themes || [])])], edited: true }); await writeList(b, list); toast('Citações juntas'); after?.(); } : null,
  });
}
