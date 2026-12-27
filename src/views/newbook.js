// Ficha de livro novo: preencher à mão e/ou tirar uma foto ao livro (ou ler o código de barras) e os campos enchem-se sozinhos.
import { getSettings, saveSettings, saveBook, library } from '../db.js';
import { esc, icon, toast, locText, autogrow, cover, confirmSheet } from '../ui.js';
import { byIsbn, byTitleAuthor, sameBook, spineColor, cleanIsbn } from '../books.js';
import { hasAI, readBookPhoto, fileToJpegB64 } from '../ai.js';
import { startBarcode, stopBarcode } from '../scan.js';
import { queueEnrich } from '../enrich.js';
import { pickLocation } from './book.js';
import { themePicker } from '../quoteedit.js';

let form = null; // rascunho (sobrevive a sair e voltar ao ecrã)
const empty = () => ({ title: '', subtitle: '', authors: '', year: '', publisher: '', pages: '', isbn: '', summary: '', notes: '', status: 'porler', themes: [], cover: '', coverPhoto: false, description: '', subjects: [], lang: '', loc: getSettings().lastLoc || null });

export function leaveNewBook() { stopBarcode(); }

export function renderNewBook(el) {
  if (!form) form = empty();
  const ai = hasAI();
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar">
      <a href="#/biblioteca" class="icon-btn" aria-label="Fechar">${icon('close', 20)}</a>
      <h1 class="title-l" style="flex:1;margin-left:10px">Livro novo</h1>
    </div>
    <div class="nb-fill">
      <label class="btn gold">${icon('camera', 20)} ${ai ? 'Tirar foto ao livro' : 'Foto da capa'}<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
      <button class="btn light" data-scan>${icon('barcode', 20)} Código de barras</button>
    </div>
    <p class="xs muted" style="margin-top:-4px">${ai ? 'Tira foto à capa, à contracapa ou à página de rosto: a app lê o título, o autor e o resto, e procura o resumo e a capa.' : 'Sem a IA, a foto fica como capa. O código de barras preenche os campos sozinho.'}</p>
    <div id="nb-scan"></div>
    <div id="nb-status"></div>

    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <div style="display:flex;gap:14px;align-items:flex-start">
        <div data-cov>${cover({ title: form.title || 'Livro', cover: form.cover, color: spineColor(form.title || 'x') }, 64, 96)}</div>
        <div style="flex:1;display:flex;flex-direction:column;gap:10px">
          <div class="field"><label for="nb-t">Título</label><input id="nb-t" data-f="title" value="${esc(form.title)}"></div>
          <div class="field"><label for="nb-a">Autor(es)</label><input id="nb-a" data-f="authors" value="${esc(form.authors)}" placeholder="Separados por vírgula"></div>
        </div>
      </div>
      <button class="btn light" data-search>${icon('search', 18)} Procurar este título e preencher</button>
      <div id="nb-res"></div>
      <div class="row">
        <div class="field"><label for="nb-y">Ano</label><input id="nb-y" data-f="year" inputmode="numeric" value="${esc(form.year)}"></div>
        <div class="field"><label for="nb-p">Páginas</label><input id="nb-p" data-f="pages" inputmode="numeric" value="${esc(form.pages)}"></div>
      </div>
      <div class="field"><label for="nb-e">Editora</label><input id="nb-e" data-f="publisher" value="${esc(form.publisher)}"></div>
      <div class="field"><label for="nb-i">ISBN</label><input id="nb-i" data-f="isbn" inputmode="numeric" value="${esc(form.isbn)}"></div>
      <div class="field"><label>Onde vai ficar</label><button class="btn light" data-loc style="justify-content:flex-start">${icon('pin', 18)} ${esc(form.loc?.room ? locText(form.loc, { short: true }) : 'Escolher estante…')}</button></div>
      <div class="field"><label>Estado</label><div class="seg" style="grid-template-columns:1fr 1fr 1fr">${[['porler', 'Por ler'], ['aler', 'A ler'], ['lido', 'Lido']].map(([k, l]) => `<button type="button" class="${form.status === k ? 'on' : ''}" data-st="${k}">${l}</button>`).join('')}</div></div>
      <div class="field"><label>Temas</label><div data-themes></div></div>
      <div class="field"><label for="nb-s">Resumo${ai ? ' (se ficar vazio, a IA escreve-o)' : ''}</label><textarea id="nb-s" data-f="summary" class="grow" rows="5">${esc(form.summary)}</textarea></div>
      <div class="field"><label for="nb-n">Notas</label><textarea id="nb-n" data-f="notes" class="grow" rows="6" placeholder="O que achou, de quem foi oferta, uma ideia que ficou…">${esc(form.notes)}</textarea></div>
    </div>
    <div class="row"><button class="btn light" data-clear>Limpar</button><button class="btn gold" data-save>Guardar livro</button></div>
    <a class="btn light block" href="#/adicionar">${icon('camera', 18)} Vários livros de uma vez (fotos às lombadas)</a>`;

  const status = el.querySelector('#nb-status');
  const getThemes = themePicker(el.querySelector('[data-themes]'), form.themes);
  el.querySelectorAll('textarea.grow').forEach(autogrow);
  const readFields = () => {
    el.querySelectorAll('[data-f]').forEach((x) => { form[x.dataset.f] = x.value; });
    form.themes = getThemes();
  };
  const redraw = () => { readFields(); renderNewBook(el); };
  // Enche só os campos vazios (o que o Rui escreveu fica)
  const fill = (b, { force = false } = {}) => {
    readFields();
    const set = (k, v) => { if (v && (force || !String(form[k] || '').trim())) form[k] = String(v); };
    set('title', b.title); set('subtitle', b.subtitle);
    set('authors', (b.authors || []).join(', ')); set('year', b.year); set('publisher', b.publisher);
    set('pages', b.pages); set('isbn', b.isbn);
    if (b.cover && (!form.cover || (!form.coverPhoto && force))) { form.cover = b.cover; form.coverPhoto = false; }
    if (b.description && !form.description) form.description = b.description;
    if (b.subjects?.length && !form.subjects.length) form.subjects = b.subjects;
    if (b.lang) form.lang = b.lang;
    renderNewBook(el);
  };
  const busy = (msg) => { status.innerHTML = msg ? `<div class="notice"><span class="spinner"></span><span>${esc(msg)}</span></div>` : ''; };

  el.querySelector('[data-photo]').onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    readFields();
    try {
      const small = await fileToJpegB64(f, 700);
      if (!form.cover) { form.cover = small.url; form.coverPhoto = true; }
      if (!ai) { renderNewBook(el); toast('Foto guardada como capa'); return; }
      busy('A ler o livro na foto…');
      const big = await fileToJpegB64(f, 1600);
      const r = await readBookPhoto(big.b64);
      const isbn = cleanIsbn(r.isbn);
      busy('A procurar a ficha completa…');
      let found = isbn ? await byIsbn(isbn) : null;
      if (!found && r.title) found = (await byTitleAuthor(r.title, r.authors?.[0] || ''))[0] || null;
      // O que se leu na foto manda; a pesquisa completa o resto
      fill({ ...(found || {}), ...Object.fromEntries(Object.entries({ title: r.title, subtitle: r.subtitle, authors: r.authors?.length ? r.authors : null, publisher: r.publisher, year: r.year, isbn }).filter(([, v]) => v)) });
      toast(r.title ? `Li "${r.title}"` : 'Não consegui ler o título. Escreve-o à mão.', 3000);
    } catch (err) { busy(''); toast(err.message || 'Não consegui ler a foto', 4000); }
  };

  el.querySelector('[data-scan]').onclick = () => {
    const box = el.querySelector('#nb-scan');
    if (box.innerHTML) { stopBarcode(); box.innerHTML = ''; return; }
    box.innerHTML = '<div class="viewfinder"><video id="nb-cam" playsinline muted></video><div class="aim"></div></div><p class="xs muted" style="text-align:center">Aponta para o código de barras nas costas do livro.</p>';
    startBarcode(box.querySelector('video'), async (isbn) => {
      stopBarcode(); box.innerHTML = '';
      if (navigator.vibrate) navigator.vibrate(40);
      busy('A procurar…');
      const b = await byIsbn(isbn);
      if (!b) { busy(''); readFields(); form.isbn = isbn; renderNewBook(el); toast(`Não encontrei o ISBN ${isbn}. Preenche à mão.`, 3500); return; }
      fill(b);
    }).catch((err) => { box.innerHTML = ''; toast(err?.name === 'NotAllowedError' ? 'Sem acesso à câmara. Autoriza nas definições do Safari.' : 'Não consegui abrir a câmara.', 4000); });
  };

  el.querySelector('[data-search]').onclick = async () => {
    readFields();
    if (!form.title.trim()) return toast('Escreve primeiro o título');
    const res = el.querySelector('#nb-res');
    res.innerHTML = '<div style="display:flex;gap:10px;align-items:center"><span class="spinner"></span><span class="small">A procurar…</span></div>';
    const list = await byTitleAuthor(form.title, form.authors.split(',')[0] || '');
    res.innerHTML = list.length ? `<p class="xs muted">Toca no certo para preencher:</p>${list.slice(0, 5).map((b, i) => `<button class="book-row" data-pick="${i}" style="width:100%;text-align:left;background:none;border:0">${cover(b, 30, 44)}<div class="grow"><span class="t">${esc(b.title)}</span><span class="m">${esc((b.authors || []).join(', '))}${b.year ? ` · ${esc(b.year)}` : ''}${b.publisher ? ` · ${esc(b.publisher)}` : ''}</span></div></button>`).join('')}` : '<p class="small muted">Não encontrei. Preenche à mão.</p>';
    res.querySelectorAll('[data-pick]').forEach((x) => x.onclick = () => fill(list[+x.dataset.pick], { force: true }));
  };

  el.querySelector('[data-loc]').onclick = async () => {
    readFields();
    const l = await pickLocation(form.loc, { title: 'Onde vai ficar?', withPos: true });
    if (l) { form.loc = l.room ? l : null; renderNewBook(el); }
  };
  el.querySelectorAll('[data-st]').forEach((x) => x.onclick = () => { form.status = x.dataset.st; redraw(); });
  el.querySelector('[data-clear]').onclick = () => { form = empty(); renderNewBook(el); };

  el.querySelector('[data-save]').onclick = async () => {
    readFields();
    const title = form.title.trim();
    if (!title) return toast('Falta o título');
    const authors = form.authors.split(',').map((s) => s.trim()).filter(Boolean);
    const book = {
      title, subtitle: form.subtitle.trim(), authors, year: form.year.trim(), publisher: form.publisher.trim(),
      pages: +form.pages || null, isbn: cleanIsbn(form.isbn), cover: form.cover, coverPhoto: form.coverPhoto || undefined,
      description: form.description, subjects: form.subjects, lang: form.lang,
      status: form.status, color: spineColor(title), loc: form.loc, notes: form.notes.trim(), addedVia: 'ficha',
      themes: form.themes, themesManual: form.themes.length ? true : undefined,
      ...(form.summary.trim() ? { summary: form.summary.trim(), summarySource: 'rui' } : {}),
    };
    const dup = library().find((x) => sameBook(x, book));
    if (dup && !(await confirmSheet(`Já tens "${dup.title}"`, 'Queres guardar outro exemplar?', 'Guardar outro'))) return;
    const saved = await saveBook(book);
    if (form.loc?.room) await saveSettings({ lastLoc: { room: form.loc.room, case: form.loc.case, shelf: form.loc.shelf, col: form.loc.col } });
    queueEnrich([saved.id]);
    form = null;
    toast(`"${title}" guardado`);
    location.hash = `#/livro/${saved.id}`;
  };
}
renderNewBook.live = false;
