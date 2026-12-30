import { getBook, saveBook, deleteBook, getHouse, saveHouse, library, saveSettings, newId } from '../db.js';
import { esc, icon, cover, caseShort, authorLine, locText, sheet, toast, confirmSheet, fmtDate, isGrid, cubeExists, norm, byPt, isModular, cellName, quoteHtml, autogrow } from '../ui.js';
import { caseSheet } from './shelves.js';
import { spineColor, coverCandidates, sameBook } from '../books.js';
import { bookPeople } from '../authors.js';
import { bookLang, langLabel, LANGS } from '../booklang.js';
import { byCell, casePicture, ledge } from '../look.js';
import { queueEnrich, enrichStatus, allThemes } from '../enrich.js';
import { fillDetails, noDetails } from '../survey.js';
import { hasAI, readQuotePhoto, fileToJpegB64 } from '../ai.js';
import { orderSheet } from './orders.js';
import { editSavedQuote } from '../quoteedit.js';

export function renderBook(el, id) {
  const b = getBook(id);
  if (!b) { el.className = 'screen'; el.innerHTML = '<p>Este livro já não existe.</p><a class="btn" href="#/biblioteca">Voltar</a>'; return; }
    const st = b.status || 'porler';
  const themeCounts = new Map(allThemes());
  const maxTheme = Math.max(1, ...[...(b.themes || [])].map((t) => themeCounts.get(t) || 1));
  const enr = enrichStatus(b.id);
  const meta = [b.genre, b.year, b.pages && `${b.pages} páginas`, b.publisher, langLabel(b)].filter(Boolean).join(', ');

  el.className = 'screen';
  el.innerHTML = `
    <div class="hero">
      <div class="hero-bar">
        <button class="icon-btn" aria-label="Voltar" data-back>${icon('back')}</button>
        <button class="icon-btn" aria-label="Editar livro" data-edit>${icon('pen', 22)}</button>
      </div>
      <div class="on-ledge">${cover({ ...b, cover: (b.cover || '').replace('zoom=1', 'zoom=2') }, 178, 266)}</div>
      ${ledge}
    </div>
    ${coverTools()}
    <div class="book-head">
      ${b.wish ? '<p class="eyebrow">Lista de desejos</p>' : ''}
      <h1 style="${b.title.length > 48 ? 'font-size:27px' : ''}">${esc(b.title)}</h1>
      ${b.subtitle ? `<p class="muted">${esc(b.subtitle)}</p>` : ''}
      <p class="by">${bookPeople(b).map((a) => `<a href="#/livros/autor/${encodeURIComponent(a)}" style="text-decoration:none">${esc(a)}</a>`).reduce((s, x, i, arr) => s + (i === 0 ? '' : i === arr.length - 1 ? ' e ' : ', ') + x, '') || '<span class="muted">Autor desconhecido</span>'}</p>
      ${b.authorFound && b.authors?.length && !b.check ? '<p class="small muted">O autor não está na lombada: foi encontrado por pesquisa.</p>' : ''}
      ${meta ? `<p class="meta-row">${esc(meta)}</p>` : ''}
    </div>

    ${b.check ? `<div class="card" style="background:var(--cream);display:flex;flex-direction:column;gap:10px">
      <p class="small"><b>${b.unknown ? 'Falta saber que livro é este.' : 'Lido de uma foto, pode ter erros.'}</b>${b.checkNote ? ` ${esc(b.checkNote)}` : ''}${!b.unknown && b.read?.title && (b.edited || !b.checkNote) ? ` Na lombada estava: «${esc(b.read.title)}»${b.read.author ? `, ${esc(b.read.author)}` : ''}.` : ''}</p>
      ${b.unknown ? `<button class="btn block" data-fix>${icon('pen', 18)} Escrever o título</button>`
        : `<div class="row"><button class="btn light" data-fix>Corrigir</button><button class="btn" data-okcheck>${icon('check', 18)} Está certo</button></div>`}
    </div>` : ''}
    ${b.wish ? `
      ${b.order && b.order.status !== 'chegou' ? `<a class="card" href="#/encomendas" style="display:flex;align-items:center;gap:12px;text-decoration:none;background:var(--cream)">
        <div class="loc-ico" style="background:var(--gold);color:var(--ink-2)">${icon('gift')}</div>
        <div style="flex:1"><p class="xs muted">Encomenda${b.order.store ? ' · ' + esc(b.order.store) : ''}</p><p style="font-weight:600">${b.order.status === 'caminho' ? 'A caminho' : 'Encomendado'}</p>${b.order.tracking ? `<p class="xs muted">${esc(b.order.tracking)}</p>` : ''}</div>${icon('next', 18)}</a>`
      : `<button class="btn light block" data-order>${icon('gift', 20)} Encomendar</button>`}
      <button class="btn gold block" data-bought>${icon('check', 20)} Já o tenho: passar para a biblioteca</button>
    ` : `
    ${placeCard(b)}
    ${b.loan?.to ? `
    <div class="card row-link" style="background:var(--cream)">
      <div class="loc-ico">${icon('lend')}</div>
      <div style="flex:1"><p class="small muted">Emprestado a</p><p style="font-weight:600;font-size:18px">${esc(b.loan.to)}</p><p class="small muted">desde ${fmtDate(b.loan.date)}</p></div>
    </div>` : ''}
    <div class="acts">
      <button class="act" ${b.loan?.to ? 'data-return' : 'data-lend'}>${icon('lend', 24)}${b.loan?.to ? 'Já devolveu' : 'Emprestar'}</button>
      <button class="act ${b.fav ? 'on' : ''}" data-fav aria-pressed="${!!b.fav}">${icon('heart', 24, b.fav ? 'style="fill:currentColor"' : '')}Favorito</button>
      <button class="act" data-q>${icon('quote', 24)}Citação</button>
    </div>
    ${(() => {
      // Exemplares a sério do mesmo livro (ex.: um na entrada e outro no corredor)
      const others = b.wish || b.demo ? [] : library().filter((x) => x.id !== b.id && !x.demo && sameBook(x, b));
      if (!others.length) return '';
      return `<div class="card copies"><p style="font-weight:600">Tens ${others.length + 1} exemplares deste livro</p>
        <p class="xs muted">Não é engano: estão em sítios diferentes.</p>
        ${others.map((o) => `<a class="copy-row" href="#/livro/${o.id}">${icon('pin', 16)}<span>${esc(locText(o.loc, { short: true }))}${o.loc?.pos ? ` · ${o.loc.pos}.º a contar da esquerda` : ''}</span>${icon('next', 16)}</a>`).join('')}</div>`;
    })()}

    `}

    <section style="display:flex;flex-direction:column;gap:10px">
      <div class="section-h" style="align-items:center">
        <h2>Resumo</h2>
        ${b.summarySource === 'ia' ? `<span class="ai-badge">${icon('spark', 14)} Gerado por IA</span>` : b.summarySource === 'editora' ? '<span class="ai-badge" style="background:#DCE5D9;color:var(--muted)">Da editora</span>' : b.summarySource === 'traduzido' ? '<span class="ai-badge" style="background:#DCE5D9;color:var(--muted)">Traduzido automaticamente</span>' : b.summarySource === 'rui' ? '<span class="ai-badge" style="background:#DCE5D9;color:var(--muted)">Escrito à mão</span>' : ''}
      </div>
      ${b.summary ? `<p class="summary">${esc(b.summary).replace(/\n+/g, '<br><br>')}</p>`
        : enr === 'a tratar' ? '<div style="display:flex;gap:10px;align-items:center"><span class="spinner"></span><span class="muted small">A preparar o resumo…</span></div>'
        : enr?.startsWith('erro') ? `<p class="hint">Não foi possível gerar o resumo: ${esc(enr.slice(6))}</p>`
        : `<p class="hint">Ainda sem resumo em português.</p>`}
      ${b.summarySource === 'ia' && hasAI() && enr !== 'a tratar' ? '<button class="link" data-enrich style="align-self:flex-start">Refazer o resumo com a IA</button>' : ''}
      ${(!b.summary || (hasAI() && b.summarySource !== 'ia' && b.summarySource !== 'rui')) && enr !== 'a tratar' ? `<button class="btn light" data-enrich>${icon('spark', 18)} ${hasAI() ? 'Gerar resumo e temas com IA' : 'Procurar resumo'}</button>` : ''}
    </section>
    ${b.wish ? '' : `<section style="display:flex;flex-direction:column;gap:10px"><h2 style="font-size:24px">Já o leu?</h2>
    <div class="seg" role="group" aria-label="Estado de leitura">
      ${['porler', 'aler', 'lido'].map((s) => `<button data-st="${s}" class="${st === s ? 'on' : ''}" aria-pressed="${st === s}">${{ porler: 'Por ler', aler: 'A ler', lido: 'Lido' }[s]}</button>`).join('')}
    </div>
    ${st === 'aler' && b.pages ? `
      <div class="card" style="display:flex;flex-direction:column;gap:10px">
        <div class="section-h"><span class="small muted">Vou na página</span><span class="small muted">${Math.round(((b.page || 0) / b.pages) * 100)}%</span></div>
        <div class="row" style="align-items:center"><input type="range" min="0" max="${b.pages}" value="${b.page || 0}" data-page style="flex:4;accent-color:#8A4B16"><input type="number" inputmode="numeric" min="0" max="${b.pages}" value="${b.page || 0}" data-page-n style="flex:1;min-height:40px;border:1px solid #C3CFC0;border-radius:10px;padding:0 8px;font-size:17px;background:#fff"></div>
      </div>` : ''}</section>`}

    ${myQuotes(b).map((q, i) => `<figure class="quote card"><blockquote>${quoteHtml(q.text)}</blockquote><figcaption><span>Citação escolhida${q.page ? ` · p. ${esc(q.page)}` : ''}${q.chapter ? ` · ${esc(q.chapter)}` : ''}</span><button class="link" data-qed="${i}">Editar</button></figcaption>${q.themes?.length ? `<p class="nq-foot" style="margin-top:6px">${q.themes.map((th) => `<em class="tag">${esc(th)}</em>`).join('')}</p>` : ''}</figure>`).join('')}
    ${b.quote?.text && b.quote.source === 'ia' ? `<figure class="quote card"><blockquote>${esc(b.quote.text)}</blockquote><figcaption><span>Citação sugerida pela IA</span></figcaption></figure>` : ''}
    ${(b.keywords || []).length ? `
    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <h2>Palavras-chave</h2>
      <div class="wrap-chips">${b.keywords.map((k) => `<a class="tag" style="text-decoration:none" href="#/livros/palavra/${encodeURIComponent(k)}">${esc(k)}</a>`).join('')}</div>
    </div>` : ''}

    ${(b.themes || []).length ? `
    <div class="card" style="display:flex;flex-direction:column;gap:4px">
      <h2 style="margin-bottom:4px">Temas</h2>
      <p class="xs muted" style="margin-bottom:4px">Toca num tema para ver os outros livros da biblioteca com ele.</p>
      ${[...b.themes].sort(byPt).map((t) => {
        const n = themeCounts.get(t) || 1;
        return `<a class="theme-row" href="#/livros/tema/${encodeURIComponent(t)}" style="text-decoration:none">
          <span style="width:46%;font-weight:600;font-size:16px">${esc(t)}</span>
          <span class="bar"><i style="width:${Math.round((n / maxTheme) * 100)}%"></i></span>
          <span class="xs muted" style="width:62px;text-align:right">${n} ${n === 1 ? 'livro' : 'livros'}</span>
        </a>`;
      }).join('')}
    </div>` : ''}

    <div class="card field">
      <label for="notes" style="font:400 24px var(--serif);color:var(--ink)">Notas</label>
      <textarea id="notes" class="grow" rows="8" placeholder="O que achou, de quem foi oferta, onde o comprou, uma ideia que ficou…">${esc(b.notes || '')}</textarea>
    </div>

    <button class="btn light block" data-more>${icon('dots', 20)} Mais opções</button>
    ${b.isbn ? `<p class="xs muted" style="text-align:center">ISBN ${esc(b.isbn)} · adicionado a ${fmtDate(b.addedAt)}</p>` : ''}
  `;

  const save = async (patch, msg) => { Object.assign(b, patch); await saveBook(b); if (msg) toast(msg); if (!('notes' in patch)) redraw(); };

  el.querySelector('[data-back]').onclick = () => (history.length > 1 ? history.back() : (location.hash = '#/biblioteca'));
  el.querySelector('[data-fav]').onclick = () => save({ fav: !b.fav }, b.fav ? 'Tirado dos favoritos' : 'Nos favoritos');
  el.querySelectorAll('[data-st]').forEach((x) => x.onclick = () => save({ status: x.dataset.st, ...(x.dataset.st === 'lido' ? { readAt: Date.now() } : {}) }));
  const pr = el.querySelector('[data-page]'), pn = el.querySelector('[data-page-n]');
  if (pr) {
    pr.oninput = () => { pn.value = pr.value; };
    pr.onchange = () => save({ page: +pr.value });
    pn.onchange = () => save({ page: Math.max(0, Math.min(b.pages, +pn.value || 0)) });
  }
  el.querySelector('[data-loc]')?.addEventListener('click', async () => {
    const loc = await pickLocation(b.loc, { withPos: true });
    if (loc) save({ loc }, 'Sítio guardado');
  });
  el.querySelector('[data-covershot]')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const { url } = await fileToJpegB64(f, 700);
      await saveBook({ ...getBook(b.id), cover: url, coverPhoto: true });
      toast('Capa guardada');
      renderBook(el, id);
    } catch { toast('Não consegui usar esta foto'); }
  });
  el.querySelector('[data-coverfind]')?.addEventListener('click', () => coverSheet(b, () => renderBook(el, id)));
  el.querySelector('[data-edit]')?.addEventListener('click', () => editSheet(b));
  el.querySelector('[data-lend]')?.addEventListener('click', () => lendSheet(b));
  el.querySelector('[data-return]')?.addEventListener('click', () => save({ loan: null, loanHistory: [...(b.loanHistory || []), { ...b.loan, back: Date.now() }] }, 'Devolvido. Bem-vindo a casa!'));
  el.querySelector('[data-enrich]')?.addEventListener('click', () => { queueEnrich([b.id], { force: true }); setTimeout(() => location.hash === `#/livro/${b.id}` && renderBook(el, id), 50); });
  el.querySelector('[data-q]').onclick = () => quoteSheet(b);
  el.querySelectorAll('[data-qed]').forEach((x) => x.onclick = () => editSavedQuote(b.id, +x.dataset.qed, () => renderBook(el, id)));
  autogrow(el.querySelector('#notes'));
  el.querySelector('#notes').addEventListener('change', (e) => save({ notes: e.target.value }, 'Notas guardadas'));
  el.querySelector('[data-bought]')?.addEventListener('click', async () => {
    const loc = await pickLocation(null, { title: 'Onde vai ficar?' });
    if (loc === null) return;
    await save({ wish: false, loc: loc.room ? loc : null, addedAt: Date.now(), ...(b.order ? { order: { ...b.order, status: 'chegou', arrivedAt: Date.now() } } : {}) }, 'Na biblioteca!');
    queueEnrich([b.id]);
  });
  el.querySelector('[data-order]')?.addEventListener('click', () => orderSheet(b));
  el.querySelector('[data-more]').onclick = () => moreSheet(b);
  el.querySelector('[data-okcheck]')?.addEventListener('click', () => save({ check: false, checkNote: '' }, 'Confirmado'));
  el.querySelector('[data-fix]')?.addEventListener('click', () => editSheet(b));
}

const coverTools = () => `<div class="cover-tools"><button class="btn light" data-coverfind>${icon('search', 18)} Procurar capa</button><label class="btn light" aria-label="Fotografar a capa">${icon('camera', 18)} Fotografar<input type="file" accept="image/*" capture="environment" data-covershot hidden></label></div>`;

/** Onde está o livro: a estante em pequeno, com a prateleira a amarelo. Tocar leva lá. */
function placeCard(b) {
  const room = getHouse().rooms.find((r) => r.id === b.loc?.room);
  const bc = room?.cases.find((c) => c.id === b.loc.case);
  if (!room) return `<button class="card row-link" data-loc style="border:0;width:100%;text-align:left"><span class="loc-ico">${icon('pin')}</span><span style="flex:1"><b style="display:block;font-size:18px">Onde está?</b><span class="small muted">Toca para escolher a estante</span></span>${icon('next', 18)}</button>`;
  const r = +b.loc.shelf || 0, c = +b.loc.col || 1;
  const spot = !bc ? room.name : !r ? caseShort(bc) : isGrid(bc) ? cellName(bc, r, c) : `Prateleira ${r}`;
  const mini = bc ? casePicture(bc, byCell(bc, library().filter((x) => x.loc?.case === bc.id)), { sel: r ? [r, c] : null, mini: true, focusId: b.id }).svg : '';
  return `<div class="card" style="padding:0">
    <a class="where" href="#/estantes/${b.id}">
      ${mini ? `<span class="mini">${mini}</span>` : ''}
      <span style="flex:1"><span class="w1" style="display:block">${esc(room.name)}${bc && r ? `, ${esc(caseShort(bc).replace(/^./, (x) => x.toLowerCase()))}` : ''}</span>
      <span class="w2" style="display:block">${esc(spot)}</span>
      ${b.loc.pos ? `<span class="w3" style="display:block">É o ${esc(b.loc.pos)}.º da esquerda</span>` : ''}</span>
    </a>
    <button class="link where-ed" data-loc>Mudar de sítio</button></div>`;
}

/** O que a pessoa acabou de fazer vê-se logo, sem esperar que as gravações em segundo plano acalmem. */
const redraw = () => window.dispatchEvent(new Event('exl-redraw'));

function moreSheet(b) {
  sheet(`
    <h2 class="title-l">${esc(b.title)}</h2>
    ${!b.wish && !b.loan?.to ? `<button class="btn light block" data-a="lend">${icon('hand', 20)} Emprestar…</button>` : ''}
    <button class="btn light block" data-a="edit">${icon('pen', 20)} Editar livro</button>
    <button class="btn light block" data-a="enrich">${icon('refresh', 20)} Refazer resumo e temas</button>
    <button class="btn danger block" data-a="del">${icon('trash', 20)} Apagar livro</button>
  `, (el, close) => {
    el.querySelectorAll('[data-a]').forEach((x) => x.onclick = async () => {
      close();
      const a = x.dataset.a;
      if (a === 'lend') lendSheet(b);
      if (a === 'edit') editSheet(b);
      if (a === 'enrich') { queueEnrich([b.id], { force: true }); toast('A refazer…'); }
      if (a === 'del' && await confirmSheet('Apagar este livro?', `"${b.title}" sai da biblioteca. Não dá para desfazer.`, 'Apagar', true)) {
        await deleteBook(b.id);
        toast('Livro apagado');
        location.hash = '#/biblioteca';
      }
    });
  });
}

export function quoteSheet(b) {
  sheet(`
    <h2 class="title-l">Citação</h2>
    <p class="hint">Aparece de vez em quando no início da biblioteca.</p>
    ${hasAI() ? `<label class="btn gold block" style="position:relative;min-height:56px">${icon('camera', 22)} Fotografar a página
      <input type="file" accept="image/*" capture="environment" data-qphoto style="position:absolute;inset:0;opacity:0" aria-label="Fotografar a página"></label>
      <p class="xs muted" style="margin-top:-4px">Se sublinhares a frase ou a apontares com o dedo, a app apanha logo essa.</p>
      <div id="q-opts"></div>`
    : `<div class="notice">${icon('spark', 18)}<span>Para ler a citação numa foto é preciso ligar a IA nas <a href="#/definicoes" style="font-weight:700">Definições</a>.</span></div>`}
    <div class="field"><label for="qt">Frase do livro</label><textarea id="qt" placeholder="Escreve ou dita a frase…"></textarea></div>
    <div class="field"><label for="qp">Página (opcional)</label><input id="qp" inputmode="numeric" value="" style="max-width:120px"></div>
    <button class="btn block" data-ok>Guardar citação</button>
  `, (el, close) => {
    const ta = el.querySelector('#qt');
    const opts = el.querySelector('#q-opts');
    el.querySelector('[data-qphoto]')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      opts.innerHTML = '<div class="card" style="display:flex;gap:12px;align-items:center;box-shadow:none;background:var(--fill)"><span class="spinner"></span><span class="muted">A ler a página…</span></div>';
      try {
        const img = await fileToJpegB64(f, 2400, { enhance: true });
        const r = await readQuotePhoto(img.b64, b);
        const list = [...new Set([r.marked, ...r.passages].map((t) => (t || '').trim()).filter(Boolean))];
        if (r.page && !el.querySelector('#qp').value) el.querySelector('#qp').value = r.page;
        if (!list.length) { opts.innerHTML = '<p class="small muted">Não consegui ler a página. Tenta com mais luz e a página direita.</p>'; return; }
        if (r.marked) ta.value = r.marked.trim();
        opts.innerHTML = `<p class="small" style="font-weight:600;margin-bottom:6px">${r.marked ? 'Apanhei a parte marcada. Ou escolhe outra:' : 'Qual destas?'}</p>
          <div style="display:flex;flex-direction:column;gap:6px">${list.map((t, i) => `<button class="opt q-opt ${ta.value === t ? 'on' : ''}" data-qi="${i}"><span style="flex:1;font:400 15px/1.45 var(--serif);text-align:left">${esc(t)}</span></button>`).join('')}</div>
          <p class="xs muted" style="margin-top:6px">Depois podes cortar ou corrigir na caixa de baixo.</p>`;
        opts.querySelectorAll('[data-qi]').forEach((x) => x.onclick = () => {
          ta.value = list[+x.dataset.qi];
          opts.querySelectorAll('.q-opt').forEach((y) => y.classList.toggle('on', y === x));
        });
      } catch (err) {
        opts.innerHTML = `<p class="small muted">Não consegui ler a foto: ${esc(err.message)}</p>`;
      }
    });
    el.querySelector('[data-ok]').onclick = async () => {
      const t = ta.value.trim();
      const page = el.querySelector('#qp').value.trim();
      if (!t) { close(); return; }
      // Cada citação nova junta-se às outras; nenhuma se perde
      const cur = getBook(b.id);
      const list = [...myQuotes(cur), { text: t, source: 'rui', at: Date.now(), ...(page ? { page } : {}) }];
      await saveBook({ ...cur, quotes: list, quote: cur.quote?.source === 'rui' ? null : cur.quote });
      close(); toast('Citação guardada'); redraw();
    };
  });
}

function lendSheet(b) {
  const known = [...new Set(library().flatMap((x) => [x.loan?.to, ...(x.loanHistory || []).map((h) => h.to)]).filter(Boolean))];
  sheet(`
    <h2 class="title-l">Emprestar</h2>
    <div class="field"><label for="to">A quem?</label><input id="to" list="people" placeholder="Nome" autocomplete="off">
    <datalist id="people">${known.map((p) => `<option value="${esc(p)}">`).join('')}</datalist></div>
    <button class="btn block" data-ok>Guardar empréstimo</button>
  `, (el, close) => {
    const inp = el.querySelector('#to');
    setTimeout(() => inp.focus(), 100);
    el.querySelector('[data-ok]').onclick = async () => {
      const to = inp.value.trim();
      if (!to) return inp.focus();
      b.loan = { to, date: Date.now() };
      await saveBook(b);
      close();
      toast(`Emprestado a ${to}`);
      redraw();
    };
  });
}

export function editSheet(b, after) {
  sheet(`
    <h2 class="title-l">Editar livro</h2>
    <div class="field"><label for="e-t">Título</label><input id="e-t" value="${b.unknown ? '' : esc(b.title)}" ${b.unknown ? 'placeholder="Escreve o título do livro"' : ''}></div>
    <div class="field"><label for="e-a">Autor(es), separados por vírgula</label><input id="e-a" value="${esc(authorLine(b))}"></div>
    <div class="row">
      <div class="field"><label for="e-y">Ano</label><input id="e-y" inputmode="numeric" value="${esc(b.year || '')}"></div>
      <div class="field"><label for="e-p">Páginas</label><input id="e-p" inputmode="numeric" value="${esc(b.pages || '')}"></div>
    </div>
    <div class="field"><label for="e-e">Editora</label><input id="e-e" value="${esc(b.publisher || '')}"></div>
    <div class="field"><label for="e-l">Língua</label><select id="e-l"><option value="">Não sei</option>${Object.entries(LANGS).map(([id, l]) => `<option value="${id}" ${bookLang(b) === id ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="field"><label>Temas</label>
      <div style="display:flex;gap:8px;margin-bottom:8px"><input id="e-nt" type="search" placeholder="Procurar ou escrever um tema novo…" style="flex:1" autocomplete="off"><button class="btn light" data-addth type="button">Juntar</button></div>
      <div class="theme-pick" id="e-th"></div>
    </div>
    <div class="field"><label for="e-s">Resumo</label><textarea id="e-s" rows="7">${esc(b.summary || '')}</textarea></div>
    <div class="field"><label for="e-c">Endereço da capa (opcional)</label><input id="e-c" value="${esc(b.cover || '')}"></div>
    <button class="btn block" data-ok>Guardar</button>
  `, (el, close) => {
    // Temas: os já usados na biblioteca (os deste livro primeiro) e os novos que se juntarem
    const chosen = new Set(b.themes || []);
    const options = [...new Set([...(b.themes || []), ...allThemes().map(([t]) => t)])].sort(byPt);
    const box = el.querySelector('#e-th');
    const drawThemes = () => {
      const f = norm(el.querySelector('#e-nt').value);
      // Os escolhidos primeiro, depois os outros; tudo por ordem alfabética
      const shown = options.map((t, i) => [t, i]).filter(([t]) => !f || norm(t).includes(f)).sort((a, b) => (chosen.has(b[0]) - chosen.has(a[0])) || byPt(a[0], b[0]));
      box.innerHTML = shown.map(([t, i]) => `<button type="button" class="pill ${chosen.has(t) ? 'on' : ''}" data-th="${i}">${esc(t)}</button>`).join('') || `<p class="xs muted">${f ? 'Nenhum tema com esse nome. Toca em Juntar para o criar.' : 'Ainda não há temas. Escreve um em cima.'}</p>`;
      box.querySelectorAll('[data-th]').forEach((x) => x.onclick = () => { const t = options[+x.dataset.th]; chosen.has(t) ? chosen.delete(t) : chosen.add(t); drawThemes(); });
    };
    drawThemes();
    const addTheme = () => {
      const inp = el.querySelector('#e-nt');
      const t = inp.value.trim().replace(/^./, (c) => c.toUpperCase());
      if (!t) return;
      const same = options.find((o) => o.toLowerCase() === t.toLowerCase());
      if (!same) { options.push(t); options.sort(byPt); }
      chosen.add(same || t);
      inp.value = '';
      drawThemes();
    };
    el.querySelector('[data-addth]').onclick = addTheme;
    el.querySelector('#e-nt').oninput = drawThemes;
    el.querySelector('#e-nt').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addTheme(); } };
    el.querySelector('[data-ok]').onclick = async () => {
      const v = (id) => el.querySelector(id).value.trim();
      const newThemes = [...chosen];
      if (newThemes.join('|') !== (b.themes || []).join('|')) Object.assign(b, { themes: newThemes, themesManual: true });
      const lang = v('#e-l');
      if (lang !== bookLang(b)) b.langManual = lang;
      const typed = v('#e-t');
      const still = b.unknown && !typed; // continua sem se saber que livro é
      const retitled = b.check && !still && typed && typed !== b.title;
      const was = { cover: b.cover || '', year: String(b.year || ''), pages: String(b.pages || ''), publisher: b.publisher || '' };
      Object.assign(b, {
        title: typed || b.title,
        authors: v('#e-a').split(',').map((s) => s.trim()).filter(Boolean),
        year: v('#e-y'), pages: +v('#e-p') || null, publisher: v('#e-e'), cover: v('#e-c'),
        ...(still ? {} : { check: false, checkNote: '', unknown: false, edited: true, authorFound: false }),
        ...(v('#e-c') && v('#e-c') !== was.cover ? { coverPhoto: true } : {}), // capa posta à mão: nada a troca
      });
      // Resumo escrito ou corrigido à mão: a IA e as pesquisas já não lhe mexem
      const sum = v('#e-s');
      if (sum !== (b.summary || '').trim()) Object.assign(b, { summary: sum, summarySource: sum ? 'rui' : null });
      // Título corrigido: a capa, o resumo e o resto que vieram do título errado saem e são procurados de novo
      if (retitled) {
        const { cover, ...rest } = noDetails(b);
        Object.assign(b, rest);
        if (cover === '' && b.cover === was.cover) b.cover = '';
        for (const [k, id] of [['year', '#e-y'], ['pages', '#e-p'], ['publisher', '#e-e']]) if (v(id) === was[k]) b[k] = k === 'pages' ? null : '';
      }
      await saveBook(b);
      if (retitled) fillDetails([b.id]);
      close();
      toast('Guardado');
      redraw();
      after?.(b);
    };
  });
}

/** Escolher divisão › estante › prateleira (e opcionalmente a posição). Devolve loc ou null. */
export function pickLocation(current, { withPos = false, title = 'Onde está?', gridHint = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const house = getHouse();
    let loc = { room: current?.room || house.rooms[0]?.id, case: current?.case, shelf: current?.shelf || 1, col: current?.col || 1, pos: current?.pos || '' };
    const draw = (el, close) => {
      const room = house.rooms.find((r) => r.id === loc.room) || house.rooms[0];
      if (room && !room.cases.find((c) => c.id === loc.case)) loc.case = room.cases[0]?.id;
      const bc = room?.cases.find((c) => c.id === loc.case);
      if (bc && (loc.shelf > bc.shelves || (isModular(bc) && loc.shelf > (bc.modules[(loc.col || 1) - 1]?.s || 0)))) loc.shelf = 1;
      const grid = isGrid(bc);
      if (bc && grid && loc.col > bc.cols) loc.col = 1;
      el.innerHTML = `<span class="grip"></span>
        <h2 class="title-l">${esc(title)}</h2>
        <div class="field"><span class="lbl">Divisão</span>
          <div class="wrap-chips">${house.rooms.map((r) => `<button class="pill ${r.id === room?.id ? 'on' : ''}" data-room="${r.id}">${esc(r.name)}</button>`).join('')}
          <button class="pill" data-newroom>${icon('plus', 16)} Nova</button></div></div>
        ${room ? `<div class="field"><span class="lbl">Estante</span>
          <div class="wrap-chips">${room.cases.map((c) => `<button class="pill ${c.id === bc?.id ? 'on' : ''}" data-case="${c.id}">${esc(c.name)}</button>`).join('')}
          <button class="pill" data-newcase>${icon('plus', 16)} Nova</button></div></div>` : ''}
        ${bc && isModular(bc) ? `<div class="field"><span class="lbl">${esc(gridHint ? gridHint.replace(/cubos?/g, 'prateleira') : 'Prateleira: toca no sítio certo (a 1.ª é a de cima)')}</span>
          <div class="mod-case pick">${bc.modules.map((m, i) => `<div class="mod">${Array.from({ length: m.s }, (_, j) => `<button class="${j + 1 === +loc.shelf && i + 1 === +loc.col ? 'on' : ''}" data-cell="${j + 1}|${i + 1}" aria-label="${esc(cellName(bc, j + 1, i + 1))}">${j + 1}</button>`).join('')}${'<span class="drawer"><i></i></span>'.repeat(m.d || 0)}</div>`).join('')}</div></div>` : ''}
        ${bc && grid && !isModular(bc) ? `<div class="field"><span class="lbl">${esc(gridHint || 'Cubo: toca no sítio certo (a 1.ª fila é a de cima)')}</span>
          <div class="cube-pick" style="grid-template-columns:repeat(${bc.cols},minmax(0,1fr))">${Array.from({ length: bc.shelves * bc.cols }, (_, k) => { const r = Math.floor(k / bc.cols) + 1, c = (k % bc.cols) + 1; if (!cubeExists(bc, r, c)) return '<span></span>'; return `<button class="${r === +loc.shelf && c === +loc.col ? 'on' : ''}" data-cell="${r}|${c}" aria-label="Fila ${r}, cubo ${c}">${r}.${c}</button>`; }).join('')}</div></div>` : ''}
        ${bc && !grid ? `<div class="field"><span class="lbl">Prateleira (de cima para baixo)</span>
          <div class="wrap-chips">${Array.from({ length: bc.shelves }, (_, i) => i + 1).map((n) => `<button class="pill ${n === +loc.shelf ? 'gold-on' : ''}" data-shelf="${n}" style="min-width:44px;justify-content:center">${n}</button>`).join('')}</div></div>` : ''}
        ${withPos ? `<div class="field"><label for="pos">Posição na prateleira, a contar da esquerda (opcional)</label><input id="pos" type="number" inputmode="numeric" min="1" value="${esc(loc.pos)}"></div>` : ''}
        <div class="row"><button class="btn light" data-clear>Sem sítio</button><button class="btn" data-ok ${bc ? '' : 'disabled'}>Guardar</button></div>`;
      el.querySelectorAll('[data-room]').forEach((x) => x.onclick = () => { loc.room = x.dataset.room; loc.case = null; draw(el, close); });
      el.querySelectorAll('[data-case]').forEach((x) => x.onclick = () => { loc.case = x.dataset.case; draw(el, close); });
      el.querySelectorAll('[data-shelf]').forEach((x) => x.onclick = () => { loc.shelf = +x.dataset.shelf; loc.col = 1; draw(el, close); });
      el.querySelectorAll('[data-cell]').forEach((x) => x.onclick = () => { [loc.shelf, loc.col] = x.dataset.cell.split('|').map(Number); draw(el, close); });
      el.querySelector('[data-newroom]').onclick = async () => {
        const name = prompt('Nome da divisão (ex.: Escritório, Quarto, Sótão)');
        if (!name?.trim()) return;
        const r = { id: newId(), name: name.trim(), cases: [] };
        house.rooms.push(r); await saveHouse(house);
        const c = await caseSheet(r);
        if (!c) { r.cases.push({ id: newId(), name: 'Estante 1', note: '', shelves: 5 }); await saveHouse(house); }
        loc.room = r.id; loc.case = r.cases[0].id; draw(el, close);
      };
      el.querySelector('[data-newcase]')?.addEventListener('click', async () => {
        const c = await caseSheet(room);
        if (c) loc.case = c.id;
        draw(el, close);
      });
      el.querySelector('[data-clear]').onclick = () => { done = true; close(); resolve({}); };
      el.querySelector('[data-ok]').onclick = async () => {
        if (withPos) loc.pos = +el.querySelector('#pos').value || '';
        done = true; close();
        await saveSettings({ lastLoc: { room: loc.room, case: loc.case, shelf: loc.shelf, col: loc.col } });
        resolve({ ...loc });
      };
    };
    const closeSheet = sheet('', (el, close) => draw(el, close));
    // Fechar tocando fora: devolve null
    const backdrop = document.querySelector('#sheet-root .sheet-backdrop:last-child');
    backdrop?.addEventListener('click', (e) => { if (e.target === backdrop && !done) resolve(null); });
    void closeSheet;
  });
}

/** Citações guardadas pelo Rui (inclui a antiga, de quando só havia uma por livro). */
export function myQuotes(b) {
  const list = [...(b.quotes || [])];
  if (b.quote?.source === 'rui' && b.quote.text && !list.some((q) => q.text === b.quote.text)) list.unshift(b.quote);
  return list;
}

// Capa colada: imagem, ou o que os telemóveis copiam em vez dela (endereço da imagem, ligação do Google, HTML).
// Devolve a capa pronta a guardar, ou '' se não houver nenhuma.
const loads = (url) => new Promise((res) => {
  const i = new Image(), end = (ok) => { clearTimeout(t); res(ok); }, t = setTimeout(() => res(false), 8000);
  i.onload = () => end(i.naturalWidth >= 40 && i.naturalHeight >= 40); i.onerror = () => end(false);
  i.referrerPolicy = 'no-referrer'; i.src = url;
});
async function coverFromText(html, text) {
  const urls = [];
  if (html) for (const i of new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img[src]')) urls.push(i.getAttribute('src'));
  for (const u of (text || '').match(/https?:\/\/[^\s"'<>]+/g) || []) {
    // Ligação de um resultado do Google Imagens: traz lá dentro o endereço da imagem
    try { const inner = new URL(u).searchParams.get('imgurl'); if (inner) urls.push(inner); } catch { /* não é um endereço */ }
    urls.push(u);
  }
  if (/^data:image\//.test((text || '').trim())) urls.push(text.trim());
  for (const u of urls.slice(0, 6)) {
    if (/^data:image\/(png|jpe?g|webp|gif)[;,]/.test(u)) { if (await loads(u)) return u; continue; }
    if (!/^https?:\/\//.test(u)) continue;
    const url = u.replace(/^http:/, 'https:');
    if (await loads(url)) return url;
  }
  return '';
}
async function pastedCover() {
  let html = '', text = '';
  const get = async (item, t) => { try { return await item.getType(t); } catch { return null; } };
  for (const item of await navigator.clipboard.read()) {
    for (const t of item.types.filter((x) => x.startsWith('image/'))) {
      const blob = await get(item, t);
      if (blob?.size) try { return (await fileToJpegB64(blob, 700)).url; } catch { /* formato que não se abre: tentar o endereço */ }
    }
    // O Safari (iPhone) dá muitas vezes o endereço em text/uri-list
    for (const t of ['text/html', 'text/uri-list', 'text/plain']) {
      if (!item.types.includes(t)) continue;
      const s = await (await get(item, t))?.text() || '';
      if (t === 'text/html') html += s; else text += ` ${s}`;
    }
  }
  return coverFromText(html, text);
}

// Foi ao Google buscar a capa: se o iPhone fechar a app entretanto, ao abrir volta-se a este livro
const COVER_TRIP = 'exl-cover-trip';
export function coverTrip() {
  try {
    const t = JSON.parse(localStorage.getItem(COVER_TRIP) || 'null');
    return t && Date.now() - t.at < 15 * 60 * 1000 && getBook(t.id) ? t.id : null;
  } catch { return null; }
}
export function resumeCoverTrip() {
  const id = coverTrip();
  localStorage.removeItem(COVER_TRIP);
  if (id) coverSheet(getBook(id), () => window.dispatchEvent(new Event('exl-redraw')));
}

// Procurar capa: mostra as capas encontradas; a escolhida fica (a pesquisa automática não a troca)
function coverSheet(b, after) {
  const q = `${b.title} ${(b.authors || [])[0] || ''} livro capa`.trim();
  const pick = async (url, msg = 'Capa guardada') => { localStorage.removeItem(COVER_TRIP); await saveBook({ ...getBook(b.id), cover: url, coverPhoto: true, coverOptions: null, coverTriedAt: Date.now() }); toast(msg); after(); };
  const canPaste = !!navigator.clipboard?.read;
  sheet(`<h2 class="title-l">Procurar capa</h2>
    <p class="hint">Toca na capa certa.</p>
    <div class="cover-grid" data-grid><p class="small muted">A procurar capas…</p></div>
    <a class="btn light" data-google target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(q)}">${icon('search', 18)} Procurar no Google Imagens</a>
    <p class="xs muted" style="margin-top:-6px">${canPaste ? 'No Google, fica com o dedo em cima da capa, escolhe «Copiar imagem» (ou «Copiar»), volta aqui e toca em «Colar a capa copiada». Se aparecer a palavra «Colar», toca nela também.' : 'No Google, carrega na capa, guarda a imagem no telemóvel e depois escolhe-a aqui em baixo.'}</p>
    ${canPaste ? `<button class="btn" data-paste>${icon('image', 18)} Colar a capa copiada</button>` : ''}
    <div data-pastebox ${canPaste ? 'hidden' : ''}><p class="small" style="margin-bottom:6px">Fica com o dedo dentro desta caixa e escolhe «Colar»:</p>
      <div contenteditable="true" inputmode="none" role="textbox" aria-label="Colar a capa aqui" style="min-height:52px;border:2px dashed #C98A1B;border-radius:12px;padding:12px;background:#fff;-webkit-user-select:text;user-select:text"></div></div>
    <label class="btn light">${icon('image', 18)} Escolher imagem do telemóvel<input type="file" accept="image/*" data-gal hidden></label>`, (el, close) => {
    el.querySelector('[data-gal]').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try { const { url } = await fileToJpegB64(f, 700); close(); pick(url); } catch { toast('Não consegui usar esta imagem'); }
    };
    el.querySelector('[data-google]').addEventListener('click', () => localStorage.setItem(COVER_TRIP, JSON.stringify({ id: b.id, at: Date.now() })));
    const nothing = () => toast('O que está copiado não é uma imagem. Abre a capa no Google, fica com o dedo em cima dela e escolhe «Copiar imagem».', 5000);
    // Plano B: um campo onde se cola com o dedo, para telemóveis que não deixam a app ler o que está copiado
    const byHand = () => { const box = el.querySelector('[data-pastebox]'); box.hidden = false; box.querySelector('[contenteditable]').focus(); };
    el.querySelector('[data-paste]')?.addEventListener('click', async () => {
      let url;
      try { url = await pastedCover(); } catch { byHand(); return; }
      if (url) { close(); pick(url); } else { nothing(); byHand(); }
    });
    const field = el.querySelector('[data-pastebox] [contenteditable]');
    const use = async (get) => { try { const url = await get(); if (url) { close(); pick(url); } else nothing(); } catch { nothing(); } };
    field.addEventListener('paste', (e) => {
      const d = e.clipboardData, f = [...(d?.files || [])].find((x) => x.type.startsWith('image/'));
      const html = d?.getData('text/html') || '', text = `${d?.getData('text/uri-list') || ''} ${d?.getData('text/plain') || ''}`;
      if (!f && !html && !text.trim()) return; // o Safari às vezes não diz o que é: deixa colar e apanha-se a imagem em baixo
      e.preventDefault();
      use(async () => (f ? (await fileToJpegB64(f, 700)).url : coverFromText(html, text)));
    });
    field.addEventListener('input', () => {
      const src = field.querySelector('img')?.src;
      field.textContent = '';
      if (src) use(async () => (/^(blob|data):/.test(src) ? (await fileToJpegB64(await (await fetch(src)).blob(), 700)).url : coverFromText('', src)));
    });
    coverCandidates(b).then((found) => {
      // As opções já encontradas para este livro vêm primeiro
      const mine = (b.coverOptions || []).map((url) => ({ url, from: 'sugestão' }));
      const list = [...mine, ...found.filter((c) => !mine.some((m) => m.url === c.url))];
      const grid = el.querySelector('[data-grid]');
      if (!grid?.isConnected) return;
      const none = '<p class="small muted" style="grid-column:1/-1">Não encontrei capas. Experimenta o Google Imagens.</p>';
      if (!list.length) { grid.innerHTML = none; return; }
      grid.innerHTML = list.map((c, i) => `<button class="cover-opt ${c.url === b.cover ? 'on' : ''}" data-c="${i}" aria-label="Capa ${i + 1} (${esc(c.from)})"><img src="${esc(c.url)}" alt="" referrerpolicy="no-referrer"></button>`).join('');
      grid.querySelectorAll('img').forEach((img) => {
        const gone = () => { img.parentElement?.remove(); if (!grid.querySelector('.cover-opt')) grid.innerHTML = none; };
        img.onerror = gone;
        // O Open Library devolve 1×1 px quando não tem capa
        img.onload = () => { if (img.naturalWidth < 40) gone(); };
      });
      grid.querySelectorAll('[data-c]').forEach((x) => x.onclick = () => { close(); pick(list[+x.dataset.c].url); });
    });
  });
}
