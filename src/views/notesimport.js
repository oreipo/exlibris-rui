// Trazer citações das Notas: colar uma ou várias notas, ver como ficam separadas, guardar.
import { esc, icon, sheet, toast, cover, authorLine, norm, quoteHtml } from '../ui.js';
import { parseNotes, findBook, allQuoteKeys, quoteKey, saveNoteQuotes, letterCount } from '../notesquotes.js';
import { hasAI, splitNotesAI } from '../ai.js';
import { quoteEditSheet, pickLibraryBook, themePicker } from '../quoteedit.js';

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

const aiBtn = () => (hasAI() ? '<button class="btn light block" data-ai>Separar com a IA (cerca de 10 cêntimos por nota)</button>' : '');

function bindAI(el, text) {
  el.querySelector('#nt-out [data-ai]')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'A IA está a separar as citações…';
    try {
      const groups = (await splitNotesAI(text)).map((g) => ({ ...g, quotes: g.quotes.filter((q) => q.text?.trim()) })).filter((g) => g.quotes.length);
      const used = groups.reduce((n, g) => n + letterCount(`${g.title} ${g.author}`) + g.quotes.reduce((m, q) => m + letterCount(`${q.page} ${q.chapter} ${q.text}`), 0), 0);
      review(el, text, { groups, missing: Math.max(0, letterCount(text) - used), ai: true });
    } catch (err) { console.warn('IA notas:', err.message); toast(err.message, 5000); e.target.disabled = false; e.target.textContent = 'Separar com a IA'; }
  });
}

function review(el, text, given = null) {
  const out = el.querySelector('#nt-out');
  const parsed = given || parseNotes(text);
  const { groups } = parsed;
  // Tolerância pequena para a IA (pode deixar de fora palavras como "pág.")
  const missing = given?.ai ? (parsed.missing > Math.max(12, letterCount(text) * 0.02) ? parsed.missing : 0) : parsed.missing;
  if (!groups.length) { out.innerHTML = `<div class="card"><p class="hint">Não encontrei citações neste texto. Confirma que colaste a nota.</p></div>${aiBtn()}`; bindAI(el, text); return; }
  const keys = allQuoteKeys();
  const state = groups.map((g) => ({
    title: g.title, author: g.author, book: findBook(g.title, g.author),
    quotes: g.quotes.map((q) => { const k = quoteKey(q.text); return { text: q.text, page: q.page || '', chapter: q.chapter || '', themes: [], origKey: k, dup: keys.has(k), on: !keys.has(k) }; }),
  }));
  const draw = () => {
    const total = state.reduce((n, g) => n + g.quotes.filter((q) => q.on).length, 0);
    out.innerHTML = `${missing > 0 ? `<div class="notice">${icon('info', 18)}<span>Uma parte do texto não ficou em nenhuma citação. Confirma antes de guardar.</span></div>` : `<p class="small muted" style="text-align:center">Todo o texto ficou nas citações, tal como estava.</p>`}
      ${given?.ai ? '<p class="xs muted" style="text-align:center">Separadas pela IA.</p>' : hasAI() ? `<p class="xs muted" style="text-align:center">Ficou mal separado?</p>${aiBtn()}` : ''}
      ${state.map((g, gi) => `<div class="card" style="display:flex;flex-direction:column;gap:10px">
        <div class="field"><label>Livro</label><input data-t="${gi}" value="${esc(g.title)}" placeholder="Título do livro"></div>
        <div class="field"><label>Autor</label><input data-a="${gi}" value="${esc(g.author)}" placeholder="Autor"></div>
        <div style="display:flex;align-items:center;gap:10px">${g.book ? `${cover(g.book, 30, 44)}<p class="small" style="flex:1">Junta ao livro <b>${esc(g.book.title)}</b> da biblioteca.</p>` : '<p class="small muted" style="flex:1">Este livro não está na biblioteca. As citações ficam guardadas à mesma.</p>'}<button class="pill" data-pick="${gi}">Mudar</button></div>
        <p class="eyebrow">${g.quotes.length} citações · ${g.quotes.filter((q) => q.on).length} escolhidas</p>
        <button class="btn light" data-bulk="${gi}">Dar temas às citações escolhidas</button>
        ${g.quotes.map((q, qi) => `<div class="nq ${q.on ? '' : 'off'}"><input type="checkbox" data-q="${gi}|${qi}" ${q.on ? 'checked' : ''} aria-label="Guardar esta citação">
          <span><span class="xs muted">${q.page ? `p. ${esc(q.page)}` : 'sem página'}${q.chapter ? ` · ${esc(q.chapter)}` : ''}${q.dup ? ' · já está guardada' : ''}${q.edited ? ' · editada' : ''}</span>
          <span class="nq-t">${quoteHtml(q.text)}</span>
          <span class="nq-foot">${(q.themes || []).map((th) => `<em class="tag">${esc(th)}</em>`).join('')}<button class="link" data-ed="${gi}|${qi}">Editar${q.themes?.length ? '' : ' e pôr temas'}</button></span></span></div>`).join('')}
      </div>`).join('')}
      <button class="btn gold block" data-save ${total ? '' : 'disabled'}>Guardar ${total} ${total === 1 ? 'citação' : 'citações'}</button>`;
    bindAI(el, text);
    out.querySelectorAll('[data-q]').forEach((x) => x.onchange = () => { const [gi, qi] = x.dataset.q.split('|').map(Number); state[gi].quotes[qi].on = x.checked; draw(); });
    out.querySelectorAll('[data-ed]').forEach((x) => x.onclick = () => {
      const [gi, qi] = x.dataset.ed.split('|').map(Number);
      const list = state[gi].quotes, q = list[qi];
      quoteEditSheet(q, {
        onSave: (v) => { list[qi] = { ...v, edited: v.text !== q.text || q.edited, on: true }; draw(); },
        onDelete: () => { list[qi] = { ...q, on: false }; draw(); },
        onSplit: ([a, b]) => { list.splice(qi, 1, { ...a, edited: true, on: true }, { ...b, edited: true, on: true, origKey: `${q.origKey}#2`, dup: false }); draw(); },
        onMergePrev: qi > 0 ? () => { const p = list[qi - 1]; list.splice(qi - 1, 2, { ...p, text: `${p.text}\n\n${q.text}`, themes: [...new Set([...(p.themes || []), ...(q.themes || [])])], edited: true, on: true }); draw(); } : null,
      });
    });
    out.querySelectorAll('[data-bulk]').forEach((x) => x.onclick = () => {
      const g = state[+x.dataset.bulk];
      const n = g.quotes.filter((q) => q.on).length;
      if (!n) return toast('Escolhe primeiro as citações');
      sheet(`<h2 class="title-l">Temas para ${n} ${n === 1 ? 'citação' : 'citações'}</h2><p class="hint">Os temas que escolheres juntam-se a todas as citações escolhidas deste livro.</p><div data-themes></div><button class="btn block" data-ok>Dar estes temas</button>`, (s, close) => {
        const get = themePicker(s.querySelector('[data-themes]'));
        s.querySelector('[data-ok]').onclick = () => { const th = get(); for (const q of g.quotes) if (q.on) q.themes = [...new Set([...(q.themes || []), ...th])]; close(); draw(); };
      });
    });
    out.querySelectorAll('[data-t]').forEach((x) => x.onchange = () => { const g = state[+x.dataset.t]; g.title = x.value.trim(); g.book = findBook(g.title, g.author); draw(); });
    out.querySelectorAll('[data-a]').forEach((x) => x.onchange = () => { const g = state[+x.dataset.a]; g.author = x.value.trim(); if (!g.book) g.book = findBook(g.title, g.author); draw(); });
    out.querySelectorAll('[data-pick]').forEach((x) => x.onclick = () => pickLibraryBook((b) => { const g = state[+x.dataset.pick]; g.book = b; if (b) { g.title = b.title; g.author = authorLine(b); } draw(); }, 'De que livro são?'));
    out.querySelector('[data-save]').onclick = async () => {
      let n = 0;
      for (const g of state) {
        const quotes = g.quotes.filter((q) => q.on);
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

renderNotesImport.live = false;
