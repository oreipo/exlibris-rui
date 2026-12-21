import { getSettings, library, saveMany, getHouse } from '../db.js';
import { esc, icon, cover, authorLine, locText, toast, isGrid } from '../ui.js';
import { byIsbn, byTitleAuthor, sameBook, spineColor } from '../books.js';
import { hasAI, readSpines, fileToJpegB64 } from '../ai.js';
import { startBarcode, stopBarcode } from '../scan.js';
import { queueEnrich } from '../enrich.js';
import { pickLocation } from './book.js';

// Sessão de adição (sobrevive à passagem entre "Adicionar" e "Rever").
let pending = []; // { key, picks:[livro], choice, include, doubt, detected, photo, pos }
let photos = []; // { url, status, count }
let loc = null;
let mode = null; // 'barcode' | 'manual' | null

export function leaveAdd() { stopBarcode(); mode = null; }

function candidateKey(b) { return (b.isbn || '') + '|' + (b.title || '').toLowerCase(); }

function alreadyHave(b) { return library().some((x) => sameBook(x, b)); }

function addCandidate(c) {
  const chosen = c.picks[c.choice];
  if (chosen && pending.some((p) => p.picks[p.choice] && sameBook(p.picks[p.choice], chosen))) return false;
  c.dup = chosen ? alreadyHave(chosen) : false;
  c.include = c.include ?? (!c.dup && c.choice >= 0);
  pending.push(c);
  return true;
}

export function renderAdd(el) {
  if (!loc) loc = getSettings().lastLoc || null;
  const ai = hasAI();
  el.className = 'dark-screen';
  el.innerHTML = `
    <div class="screen no-tabs" style="gap:16px">
      <div class="topbar">
        <a href="#/biblioteca" class="icon-btn" aria-label="Fechar">${icon('close', 20)}</a>
        <p style="font-weight:600;font-size:16px">Adicionar livros</p>
        <span style="width:44px"></span>
      </div>

      <button class="add-option" data-loc style="padding:12px 16px">
        <div class="ico" style="width:40px;height:40px">${icon('pin', 20)}</div>
        <div style="flex:1"><span>Guardar em</span><b style="font-size:15px">${esc(loc?.room ? locText(loc, { short: true }) : 'Escolher prateleira…')}</b></div>
        <span class="pill" style="background:#F2C46B;border:0;color:#141B31;font-weight:700">Mudar</span>
      </button>

      ${mode === 'barcode' ? `
        <div class="viewfinder"><video id="cam" playsinline muted></video><div class="aim"></div></div>
        <p class="small" style="text-align:center;color:#C9CEDC">Aponta para o código de barras nas costas do livro. Podes ler vários seguidos.</p>
        <button class="btn light" data-stop>Parar a câmara</button>
      ` : mode === 'manual' ? `
        <label class="search" style="background:#1B2440;border-color:#2C3658">
          ${icon('search', 20)}
          <span class="sr-only">Título e autor</span>
          <input id="mq" type="search" placeholder="Título e autor" style="color:#fff" autocomplete="off">
        </label>
        <div id="mres" style="display:flex;flex-direction:column;gap:8px"></div>
        <button class="btn light" data-stop>Fechar pesquisa</button>
      ` : `
        <label class="add-option hero-opt" ${ai ? '' : 'style="opacity:.6"'}>
          <div class="ico">${icon('camera', 26)}</div>
          <div style="flex:1"><b>Fotografar lombadas</b><span>Uma ou várias prateleiras ou cubos por foto, de frente e com luz</span></div>
          ${ai ? '<input type="file" accept="image/*" capture="environment" data-photo aria-label="Tirar foto às lombadas">' : ''}
        </label>
        ${ai ? `<label class="add-option" style="padding:12px 16px">
          <div class="ico" style="width:40px;height:40px">${icon('photos', 20)}</div>
          <div style="flex:1"><b style="font-size:15px">Escolher fotos da galeria</b><span>Várias de uma vez</span></div>
          <input type="file" accept="image/*" multiple data-photo aria-label="Escolher fotos">
        </label>` : `<div class="notice">${icon('spark', 18)}<span>Para ler lombadas por foto é preciso ligar a IA. <a href="#/definicoes" style="font-weight:700">Ligar nas Definições</a>. Entretanto, o código de barras funciona sem IA.</span></div>`}
        <button class="add-option" data-mode="barcode">
          <div class="ico">${icon('barcode', 24)}</div>
          <div style="flex:1"><b>Ler código de barras</b><span>O ISBN nas costas do livro. Rápido e exato.</span></div>
        </button>
        <button class="add-option" data-mode="manual">
          <div class="ico">${icon('pen', 24)}</div>
          <div style="flex:1"><b>Escrever título</b><span>Para livros antigos sem código</span></div>
        </button>
      `}

      ${photos.length ? `<div style="display:flex;flex-direction:column;gap:8px">
        ${photos.map((p) => `<div style="display:flex;gap:12px;align-items:center;padding:8px;border-radius:14px;background:rgba(255,255,255,.06)">
          <img src="${p.url}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:8px">
          <div style="flex:1" class="small">${p.status === 'a ler' ? 'A ler lombadas…' : p.status === 'a procurar' ? `A procurar ${p.count} livros…` : p.status === 'ok' ? `${p.count} livros lidos` : esc(p.status)}</div>
          ${p.status === 'a ler' || p.status === 'a procurar' ? '<span class="spinner"></span>' : p.status === 'ok' ? `<span style="color:#6FD39B">${icon('check', 20)}</span>` : ''}
        </div>`).join('')}</div>` : ''}

      ${pending.length ? `
        <div style="display:flex;flex-direction:column;gap:6px">
          <p class="small" style="color:#C9CEDC">${pending.length} ${pending.length === 1 ? 'livro' : 'livros'} nesta sessão</p>
          <div style="display:flex;gap:4px;overflow:hidden">${pending.slice(-14).map((c) => { const b = c.picks[c.choice] || { title: c.detected?.title || '?' }; return cover(b, 30, 44); }).join('')}</div>
        </div>
        <a class="btn gold block" href="#/rever">Rever e guardar ${pending.length} ${pending.length === 1 ? 'livro' : 'livros'} ${icon('next', 18)}</a>
      ` : ''}
    </div>
  `;

  el.querySelector('[data-loc]').onclick = async () => {
    const l = await pickLocation(loc, { title: 'Onde vão ficar estes livros?', gridHint: 'Se a foto apanhar vários cubos, toca no de cima à esquerda' });
    if (l) { loc = l.room ? l : null; renderAdd(el); }
  };
  el.querySelectorAll('[data-mode]').forEach((x) => x.onclick = () => { mode = x.dataset.mode; renderAdd(el); });
  el.querySelector('[data-stop]')?.addEventListener('click', () => { leaveAdd(); renderAdd(el); });
  el.querySelectorAll('[data-photo]').forEach((inp) => inp.onchange = () => {
    const files = [...inp.files];
    if (files.length) processPhotos(files, el);
  });

  if (mode === 'barcode') {
    const video = el.querySelector('#cam');
    startBarcode(video, async (isbn) => {
      if (navigator.vibrate) navigator.vibrate(40);
      toast('A procurar…', 1200);
      const b = await byIsbn(isbn);
      if (!b) { toast(`Não encontrei o ISBN ${isbn}. Experimenta escrever o título.`, 3500); return; }
      const ok = addCandidate({ key: candidateKey(b), picks: [b], choice: 0, doubt: false, source: 'isbn' });
      toast(ok ? (alreadyHave(b) ? `Já tens "${b.title}"` : `✓ ${b.title}`) : 'Este já está na lista', 2200);
      if (ok) renderAddKeepCamera(el);
    }).catch((e) => {
      toast(e?.name === 'NotAllowedError' ? 'Sem acesso à câmara. Autoriza nas definições do Safari.' : 'Não consegui abrir a câmara.', 4000);
      mode = null; renderAdd(el);
    });
  }

  if (mode === 'manual') {
    const q = el.querySelector('#mq'), res = el.querySelector('#mres');
    setTimeout(() => q.focus(), 50);
    let t;
    q.oninput = () => {
      clearTimeout(t);
      const v = q.value.trim();
      if (v.length < 3) { res.innerHTML = ''; return; }
      t = setTimeout(async () => {
        res.innerHTML = '<div style="display:flex;gap:10px;align-items:center"><span class="spinner"></span><span class="small">A procurar…</span></div>';
        const list = await byTitleAuthor(v);
        if (q.value.trim() !== v) return;
        res.innerHTML = list.length ? list.slice(0, 6).map((b, i) => `
          <button class="add-option" data-pick="${i}" style="padding:10px 12px">
            ${cover(b, 34, 50)}
            <div style="flex:1;min-width:0"><b style="font-size:14px">${esc(b.title)}</b><span>${esc(authorLine(b))}${b.year ? ' · ' + b.year : ''}${b.publisher ? ' · ' + esc(b.publisher) : ''}</span></div>
            ${icon('plus', 20)}
          </button>`).join('') + `<button class="add-option" data-raw style="padding:10px 12px"><div style="flex:1"><b style="font-size:14px">Não está aqui</b><span>Guardar só "${esc(v)}"</span></div>${icon('plus', 20)}</button>`
          : `<button class="add-option" data-raw style="padding:10px 12px"><div style="flex:1"><b style="font-size:14px">Não encontrei</b><span>Guardar só "${esc(v)}"</span></div>${icon('plus', 20)}</button>`;
        res.querySelectorAll('[data-pick]').forEach((x) => x.onclick = () => {
          const b = list[+x.dataset.pick];
          addCandidate({ key: candidateKey(b), picks: [b], choice: 0, doubt: false, source: 'manual' });
          toast(`✓ ${b.title}`);
          q.value = ''; res.innerHTML = ''; renderAdd(el);
        });
        res.querySelector('[data-raw]')?.addEventListener('click', () => {
          const b = { title: v, authors: [], source: 'manual' };
          addCandidate({ key: candidateKey(b), picks: [b], choice: 0, doubt: false, source: 'manual' });
          toast(`✓ ${v}`);
          renderAdd(el);
        });
      }, 450);
    };
  }
}
renderAdd.live = false;

// Atualiza só a parte de baixo, sem reiniciar a câmara.
function renderAddKeepCamera(el) {
  const btn = el.querySelector('a.btn.gold');
  const label = `Rever e guardar ${pending.length} ${pending.length === 1 ? 'livro' : 'livros'} `;
  if (btn) { btn.innerHTML = label + icon('next', 18); return; }
  el.querySelector('.screen').insertAdjacentHTML('beforeend', `<a class="btn gold block" href="#/rever">${label}${icon('next', 18)}</a>`);
}

async function processPhotos(files, el) {
  const rerender = () => { if (location.hash === '#/adicionar') renderAdd(el); };
  for (const file of files) {
    const entry = { url: '', status: 'a ler', count: 0 };
    let img;
    try {
      img = await fileToJpegB64(file, 2400, { enhance: true });
    } catch {
      toast('Não consegui abrir esta foto.');
      continue;
    }
    entry.url = img.url;
    photos.push(entry);
    rerender();
    try {
      const found = await readSpines(img.b64);
      entry.status = 'a procurar'; entry.count = found.length; rerender();
      const startPos = 1;
      const results = await Promise.all(found.map(async (d, i) => {
        const matches = await byTitleAuthor(d.title, d.author);
        let picks = matches.slice(0, 3);
        // Alternativas sugeridas pela IA, quando há dúvida
        if (d.confidence === 'baixa') {
          for (const alt of d.alternatives || []) {
            const m = (await byTitleAuthor(alt.title, alt.author))[0];
            if (m && !picks.some((p) => sameBook(p, m))) picks.push(m);
          }
          picks = picks.slice(0, 4);
        }
        const doubt = d.confidence === 'baixa' || !picks.length;
        return { key: candidateKey(picks[0] || d), detected: d, picks, choice: picks.length ? 0 : -1, doubt, include: picks.length ? undefined : d.confidence === 'alta', photo: entry.url, pos: d.position || startPos + i, cell: { r: Math.max(0, (d.cubeRow || 1) - 1), c: Math.max(0, (d.cubeCol || 1) - 1) }, source: 'foto' };
      }));
      results.forEach(addCandidate);
      entry.status = 'ok';
    } catch (e) {
      entry.status = e.message;
    }
    rerender();
  }
}

// Onde fica cada livro: o sítio escolhido é o compartimento de cima à esquerda da foto;
// a IA diz em que fila/coluna da foto está cada livro.
function caseOf(l) { return getHouse().rooms.find((r) => r.id === l?.room)?.cases.find((x) => x.id === l.case); }
function placeFor(c) {
  if (!loc?.room) return null;
  const bc = caseOf(loc);
  const r = c.cell?.r || 0, k = c.cell?.c || 0;
  const shelf = Math.min(bc?.shelves || 99, (+loc.shelf || 1) + r);
  const out = { room: loc.room, case: loc.case, shelf, pos: c.pos || '' };
  if (isGrid(bc)) out.col = Math.min(bc.cols, (+loc.col || 1) + k);
  return out;
}
function multiCell() { return pending.some((c) => c.cell && (c.cell.r || c.cell.c)); }

// ---------------- Rever ----------------
export function renderReview(el) {
  if (!loc) loc = getSettings().lastLoc || null;
  const include = pending.filter((c) => c.include);
  el.className = 'screen no-tabs';
  if (!pending.length) {
    el.innerHTML = `<div class="topbar" style="justify-content:flex-start"><a href="#/adicionar" class="icon-btn plain" aria-label="Voltar">${icon('back')}</a><h1 class="title-l">Nada para rever</h1></div>
      <a class="btn" href="#/adicionar">Adicionar livros</a>`;
    return;
  }
  const doubts = pending.filter((c) => c.doubt && c.include !== false);
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <a href="#/adicionar" class="icon-btn plain" aria-label="Voltar à câmara">${icon('back')}</a>
      <div style="flex:1"><h1 class="title-l">Confirmar ${pending.length} ${pending.length === 1 ? 'livro' : 'livros'}</h1>
      <p class="small muted">${doubts.length ? `${doubts.length} com dúvidas · ` : ''}toca para incluir ou tirar</p></div>
    </div>
    <div class="card dark" style="display:flex;align-items:center;gap:12px;padding:12px 14px">
      <div class="loc-ico" style="background:rgba(242,196,107,.16);width:40px;height:40px">${icon('shelves', 20)}</div>
      <div style="flex:1"><p class="xs" style="color:#C9CEDC">${multiCell() ? 'Compartimento de cima à esquerda da foto' : 'Guardar todos em'}</p><p style="font-weight:600">${esc(loc?.room ? locText(loc, { short: true }) : 'Sem sítio definido')}</p></div>
      <button class="pill" data-loc style="background:#F2C46B;border:0;color:#141B31;font-weight:700">Mudar</button>
    </div>
    <div class="card flush">
      ${pending.map((c, i) => row(c, i)).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:8px">
      <button class="btn block" data-save ${include.length ? '' : 'disabled'}>${icon('check', 20)} Guardar ${include.length} ${include.length === 1 ? 'livro' : 'livros'}</button>
      <button class="btn light block" data-discard>Descartar esta sessão</button>
    </div>
  `;

  el.querySelector('[data-loc]').onclick = async () => {
    const l = await pickLocation(loc, { title: 'Onde vão ficar estes livros?', gridHint: 'Toca no cubo de cima à esquerda que aparece na foto' });
    if (l) { loc = l.room ? l : null; renderReview(el); }
  };
  el.querySelectorAll('[data-inc]').forEach((x) => x.onclick = () => { const c = pending[+x.dataset.inc]; c.include = !c.include; renderReview(el); });
  el.querySelectorAll('[data-choice]').forEach((x) => x.onclick = () => {
    const [i, ch] = x.dataset.choice.split('|').map(Number);
    const c = pending[i];
    c.choice = ch;
    c.include = ch >= -1 && ch !== -2;
    if (ch >= 0) c.dup = alreadyHave(c.picks[ch]);
    renderReview(el);
  });
  el.querySelector('[data-discard]').onclick = () => { pending = []; photos = []; location.hash = '#/biblioteca'; };
  el.querySelector('[data-save]').onclick = async () => {
    const toSave = pending.filter((c) => c.include).map((c) => {
      const base = c.choice >= 0 ? c.picks[c.choice] : { title: c.detected?.title || '?', authors: c.detected?.author ? [c.detected.author] : [] };
      const { source, gid, olkey, ...rest } = base;
      return {
        ...rest,
        status: 'porler',
        color: spineColor(base.title),
        loc: placeFor(c),
        addedVia: c.source,
      };
    });
    await saveMany(toSave);
    queueEnrich(toSave.map((b) => b.id));
    pending = []; photos = [];
    toast(`${toSave.length} ${toSave.length === 1 ? 'livro guardado' : 'livros guardados'}. Os resumos vão aparecendo.`, 3500);
    location.hash = '#/biblioteca';
  };
}
renderReview.live = false;

function row(c, i) {
  const b = c.choice >= 0 ? c.picks[c.choice] : null;
  const detected = c.detected ? `“${esc(c.detected.title)}”${c.detected.author ? ' · ' + esc(c.detected.author) : ''}` : '';
  const check = `<button class="check ${c.include ? 'on' : ''}" data-inc="${i}" aria-label="${c.include ? 'Tirar' : 'Incluir'}" aria-pressed="${!!c.include}">${c.include ? icon('check', 14) : ''}</button>`;
  if (c.doubt) {
    return `<div class="review-row doubt" style="gap:10px">
      <div style="display:flex;align-items:center;gap:12px">
        ${c.photo ? `<img src="${c.photo}" alt="" style="width:38px;height:54px;object-fit:cover;border-radius:4px">` : ''}
        <div style="flex:1"><p style="font-weight:600">${detected || 'Livro'}</p>${multiCell() && placeFor(c) ? `<p class="xs muted">${esc(locText(placeFor(c), { short: true }).split(' › ').pop())}</p>` : ''}<p class="small" style="color:#7A4E08">${c.picks.length ? 'Lombada pouco nítida. É qual destes?' : 'Não encontrei este livro nas bases.'}</p></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        ${c.picks.map((p, k) => `<button class="opt ${c.choice === k && c.include ? 'on' : ''}" data-choice="${i}|${k}">${cover(p, 26, 38)}<span style="flex:1"><b>${esc(p.title)}</b><br><span class="xs muted">${esc(authorLine(p))}${p.year ? ' · ' + p.year : ''}${alreadyHave(p) ? ' · já tens' : ''}</span></span></button>`).join('')}
        ${c.detected ? `<button class="opt ${c.choice === -1 && c.include ? 'on' : ''}" data-choice="${i}|-1"><span style="flex:1">Guardar só como está escrito</span></button>` : ''}
        <button class="opt ${!c.include ? 'on' : ''}" data-choice="${i}|-2"><span style="flex:1">Não é um livro / ignorar</span></button>
      </div>
    </div>`;
  }
  return `<div class="review-row" style="${c.include ? '' : 'opacity:.55'}">
    ${b ? cover(b, 38, 54) : ''}
    <div style="flex:1;min-width:0">
      <p style="font-weight:600;font-size:15px">${esc(b?.title || c.detected?.title)}</p>
      <p class="small muted">${esc(b ? authorLine(b) : c.detected?.author || '')}${b?.year ? ' · ' + b.year : ''}</p>
      ${c.dup ? '<p class="xs" style="color:#8A5A0B;font-weight:600">Já tens este livro</p>' : ''}
      ${multiCell() && placeFor(c) ? `<p class="xs muted">${icon('pin', 12)} ${esc(locText(placeFor(c), { short: true }).split(' › ').pop())}</p>` : ''}
    </div>
    ${check}
  </div>`;
}
