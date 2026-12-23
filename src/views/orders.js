// Encomendas: do clique na loja até o livro chegar à estante.
import { allBooks, saveBook, getBook, getSettings } from '../db.js';
import { esc, icon, cover, authorLine, sheet, toast, fmtDate } from '../ui.js';
import { byTitleAuthor, sameBook, spineColor, cleanIsbn } from '../books.js';
import { hasAI, extractOrder, fileToJpegB64 } from '../ai.js';
import { queueEnrich } from '../enrich.js';
import { pickLocation } from './book.js';
import { autoOn, syncOrders, notifyArrived, connect, disconnect } from '../autoorders.js';

export const STORES = [
  { id: 'wook', name: 'Wook', url: (q) => `https://www.wook.pt/pesquisa?keyword=${q}` },
  // Bertrand: pesquisa no caminho do endereço; vai melhor com o ISBN ou só o título (sem autor nem pontuação)
  { id: 'bertrand', name: 'Bertrand', url: (q, b) => `https://www.bertrand.pt/pesquisa/${b?.isbn ? cleanIsbn(b.isbn) : encodeURIComponent(plain(b?.title) || decodeURIComponent(q))}` },
  { id: 'fnac', name: 'Fnac', url: (q) => `https://www.fnac.pt/SearchResult/ResultList.aspx?Search=${q}` },
  { id: 'almedina', name: 'Almedina', url: (q) => `https://www.almedina.net/catalogsearch/result/?q=${q}` },
  { id: 'amazon', name: 'Amazon', url: (q) => `https://www.amazon.es/s?k=${q}&i=stripbooks` },
];

const plain = (t) => (t || '').replace(/[¿?¡!:;,.()«»"“”/\\]+/g, ' ').replace(/\s+/g, ' ').trim();

const STATUS = { encomendado: 'Encomendado', caminho: 'A caminho', entregue: 'Entregue', chegou: 'Chegou', cancelado: 'Cancelada' };

export function orders() { return allBooks().filter((b) => b.order && b.order.status !== 'chegou' && b.order.status !== 'cancelado'); }

// ---------- números de envio ----------
const PATTERNS = [
  { carrier: 'CTT', re: /\b([A-Z]{2}\d{9}PT)\b/ },
  { carrier: 'CTT Expresso', re: /\b(E[A-Z]\d{9}PT)\b/ },
  { carrier: 'Correos', re: /\b([A-Z]{2}\d{9}ES)\b/ },
  { carrier: 'Internacional', re: /\b([A-Z]{2}\d{9}[A-Z]{2})\b/ },
  { carrier: 'DPD', re: /\b(0\d{13}[A-Z]?)\b/ },
  { carrier: 'UPS', re: /\b(1Z[0-9A-Z]{16})\b/ },
  { carrier: 'GLS', re: /\b(\d{11,12})\b/ },
];

export function detectTracking(text = '') {
  const t = text.toUpperCase();
  for (const p of PATTERNS) {
    const m = t.match(p.re);
    if (m) return { tracking: m[1], carrier: p.carrier };
  }
  return null;
}

export function detectStore(text = '') {
  const t = text.toLowerCase();
  return STORES.find((s) => t.includes(s.id))?.name || '';
}

export function trackUrl(o) {
  if (!o?.tracking) return '';
  const n = encodeURIComponent(o.tracking);
  if (/^CTT/.test(o.carrier || '') || /PT$/.test(o.tracking)) return `https://appserver.ctt.pt/CustomerArea/PublicArea_Detail?ObjectCodeInput=${n}&SearchInput=${n}`;
  return `https://t.17track.net/pt#nums=${n}`;
}

// ---------- folha "Encomendar" (a partir de um livro) ----------
export function orderSheet(book) {
  const q = encodeURIComponent(`${book.title} ${(book.authors || [])[0] || ''}`.trim());
  sheet(`
    <h2 class="title-l">Encomendar</h2>
    <div style="display:flex;gap:12px;align-items:center">${cover(book, 40, 58)}<div><p style="font-weight:600">${esc(book.title)}</p><p class="small muted">${esc(authorLine(book))}</p></div></div>
    <p class="hint">Abre a loja, faz a encomenda lá, e volta para marcar aqui. Assim fica a seguir o envio.</p>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      ${STORES.map((s) => `<a class="btn light" href="${s.url(q, book)}" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-store="${s.name}">${esc(s.name)}</a>`).join('')}
      <a class="btn light" href="https://www.google.com/search?q=${q}+livro+comprar" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">Google</a>
      <button class="btn light" data-copy>Copiar título</button>
    </div>
    <p class="xs muted">Se uma loja disser "acesso negado", toca em Copiar título e procura-o diretamente no site ou na app da loja.</p>
    <button class="btn gold block" data-done>${icon('check', 20)} Já encomendei</button>
  `, (el, close) => {
    let store = '';
    el.querySelectorAll('[data-store]').forEach((a) => a.addEventListener('click', () => { store = a.dataset.store; }));
    el.querySelector('[data-copy]').onclick = async () => {
      try { await navigator.clipboard.writeText(`${book.title} ${(book.authors || [])[0] || ''}`.trim()); toast('Título copiado'); } catch { toast(book.title); }
    };
    el.querySelector('[data-done]').onclick = async () => {
      close();
      const b = await markOrdered(book, { store });
      editOrderSheet(b);
    };
  });
}

export async function markOrdered(book, patch = {}) {
  let b = book.id ? getBook(book.id) : allBooks().find((x) => x.wish && sameBook(x, book));
  if (!b) {
    const { why, source, gid, olkey, ...rest } = book;
    b = { ...rest, wish: true, color: spineColor(book.title) };
  }
  b.order = { status: 'encomendado', date: Date.now(), ...(b.order || {}), ...patch };
  await saveBook(b);
  return b;
}

/** Dados da encomenda: loja, número de envio, data prevista. */
export function editOrderSheet(b) {
  const o = b.order || {};
  sheet(`
    <h2 class="title-l">Encomenda</h2>
    <p class="small muted">${esc(b.title)}</p>
    <div class="field"><label for="o-s">Loja</label><input id="o-s" list="stores" value="${esc(o.store || '')}">
      <datalist id="stores">${STORES.map((s) => `<option value="${s.name}">`).join('')}</datalist></div>
    <div class="field"><label for="o-t">Número de envio (quando a loja o mandar)</label><input id="o-t" value="${esc(o.tracking || '')}" autocapitalize="characters" placeholder="ex.: RR123456789PT"></div>
    <div class="row">
      <div class="field"><label for="o-c">Transportadora</label><input id="o-c" value="${esc(o.carrier || '')}" placeholder="CTT, DPD…"></div>
      <div class="field"><label for="o-e">Chega por volta de</label><input id="o-e" type="date" value="${esc(o.eta || '')}"></div>
    </div>
    <div class="field"><label for="o-n">Nº da encomenda (opcional)</label><input id="o-n" value="${esc(o.orderNumber || '')}"></div>
    <button class="btn block" data-ok>Guardar</button>
  `, (el, close) => {
    const t = el.querySelector('#o-t'), c = el.querySelector('#o-c');
    t.addEventListener('input', () => { const d = detectTracking(t.value); if (d && !c.value) c.value = d.carrier; });
    el.querySelector('[data-ok]').onclick = async () => {
      const v = (id) => el.querySelector(id).value.trim();
      const tracking = v('#o-t').toUpperCase().replace(/\s/g, '');
      b.order = { ...o, store: v('#o-s'), tracking, carrier: v('#o-c'), eta: v('#o-e'), orderNumber: v('#o-n'), status: tracking && o.status === 'encomendado' ? 'caminho' : (o.status || 'encomendado') };
      await saveBook(b);
      close();
      toast('Encomenda guardada');
    };
  });
}

export async function arrived(b) {
  const loc = await pickLocation(null, { title: 'Chegou! Onde vai ficar?' });
  if (loc === null) return;
  b.order = { ...b.order, status: 'chegou', arrivedAt: Date.now() };
  b.wish = false;
  b.addedAt = Date.now();
  b.status = b.status || 'porler';
  b.loc = loc.room ? loc : null;
  await saveBook(b);
  queueEnrich([b.id]);
  notifyArrived(b);
  toast('Na biblioteca. Boas leituras!');
}

// ---------- ler o email de confirmação ----------
export function emailSheet(after) {
  sheet(`
    <h2 class="title-l">Ler email da encomenda</h2>
    <p class="hint">No Mail, abre o email de confirmação ou de envio da loja, seleciona o texto todo, copia e cola aqui. Também podes usar uma captura de ecrã do email.</p>
    <div class="field"><label for="em">Texto do email</label><textarea id="em" style="min-height:150px" placeholder="Cola aqui…"></textarea></div>
    <div class="row">
      <button class="btn light" data-paste>Colar</button>
      ${hasAI() ? `<label class="btn light" style="position:relative">Captura de ecrã<input type="file" accept="image/*" data-shot style="position:absolute;inset:0;opacity:0"></label>` : ''}
    </div>
    <button class="btn gold block" data-read>${icon('spark', 18)} Ler encomenda</button>
    <div id="em-out"></div>
  `, (el, close) => {
    const ta = el.querySelector('#em'), out = el.querySelector('#em-out');
    el.querySelector('[data-paste]').onclick = async () => {
      try { ta.value = await navigator.clipboard.readText(); } catch { toast('Toca na caixa e escolhe Colar.'); ta.focus(); }
    };
    const handle = async (input) => {
      out.innerHTML = '<div style="display:flex;gap:10px;align-items:center"><span class="spinner"></span><span class="small muted">A ler…</span></div>';
      try {
        const res = await parseOrder(input);
        if (!res.books.length) { out.innerHTML = '<p class="hint">Não encontrei livros neste email. Experimenta outro email ou acrescenta à mão.</p>'; return; }
        const saved = [];
        for (const item of res.books) {
          const match = (await byTitleAuthor(item.title, item.author))[0] || { title: item.title, authors: item.author ? [item.author] : [] };
          const existing = allBooks().find((x) => x.order && x.order.status !== 'chegou' && sameBook(x, match));
          const b = await markOrdered(existing || match, {
            store: res.store || existing?.order?.store || '',
            tracking: res.tracking || existing?.order?.tracking || '',
            carrier: res.carrier || existing?.order?.carrier || '',
            orderNumber: res.orderNumber || existing?.order?.orderNumber || '',
            eta: res.eta || existing?.order?.eta || '',
            status: res.shipped || res.tracking ? 'caminho' : (existing?.order?.status || 'encomendado'),
          });
          saved.push(b);
        }
        close();
        toast(`${saved.length} ${saved.length === 1 ? 'livro' : 'livros'} nas encomendas${res.tracking ? ' · envio ' + res.tracking : ''}`, 3500);
        after?.();
      } catch (e) {
        out.innerHTML = `<p class="hint">Não consegui ler: ${esc(e.message)}</p>`;
      }
    };
    el.querySelector('[data-read]').onclick = () => { if (ta.value.trim()) handle({ text: ta.value }); else ta.focus(); };
    el.querySelector('[data-shot]')?.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (f) handle({ image: (await fileToJpegB64(f, 1600)).b64 });
    });
  });
}

/** Com IA: lê tudo. Sem IA: procura o número de envio e a loja no texto. */
async function parseOrder({ text, image }) {
  if (hasAI()) {
    const r = await extractOrder({ text, image });
    const det = detectTracking(r.trackingNumber || text || '');
    return {
      books: r.books,
      store: r.store || detectStore(text),
      tracking: (r.trackingNumber || det?.tracking || '').toUpperCase().replace(/\s/g, ''),
      carrier: r.carrier || det?.carrier || '',
      orderNumber: r.orderNumber,
      eta: r.eta,
      shipped: r.shipped,
    };
  }
  const det = detectTracking(text);
  // Sem IA não dá para saber o título com segurança: tenta linhas com "Título"/"Livro".
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const guess = lines.find((l) => /^(t[ií]tulo|livro|artigo|produto)\s*[:\-]/i.test(l));
  const title = guess ? guess.replace(/^[^:\-]+[:\-]\s*/, '') : '';
  return { books: title ? [{ title, author: '' }] : [], store: detectStore(text), tracking: det?.tracking || '', carrier: det?.carrier || '', orderNumber: '', eta: '', shipped: !!det };
}

// ---------- ecrã Encomendas ----------
export function renderOrders(el) {
  const list = orders().sort((a, b) => (b.order.date || 0) - (a.order.date || 0));
  const done = allBooks().filter((b) => b.order?.status === 'chegou').sort((a, b) => (b.order.arrivedAt || 0) - (a.order.arrivedAt || 0)).slice(0, 8);
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <h1 class="title-l" style="flex:1">Encomendas</h1>
    </div>
    ${autoCard()}
    <button class="btn gold block" data-email>${icon('spark', 18)} Ler email da encomenda</button>
    <button class="btn light block" data-manual>${icon('plus', 18)} Acrescentar à mão</button>
    ${list.length ? `<div class="card flush">${list.map((b) => {
      const o = b.order;
      return `<div class="review-row" style="flex-direction:column;align-items:stretch;gap:10px">
        <div style="display:flex;gap:12px;align-items:center">
          ${cover(b, 40, 58)}
          <div style="flex:1;min-width:0">
            <p style="font-weight:600">${esc(b.title)}</p>
            <p class="small muted">${esc([o.store, o.date && `desde ${fmtDate(o.date)}`].filter(Boolean).join(' · '))}</p>
            ${o.eta ? `<p class="xs" style="color:#8A5A0B;font-weight:600">Chega por volta de ${fmtDate(new Date(o.eta).getTime())}</p>` : ''}
          </div>
          <span class="badge ${o.status === 'caminho' || o.status === 'entregue' ? 'green' : ''}">${STATUS[o.status] || 'Encomendado'}</span>
        </div>
        ${o.status === 'entregue' ? '<p class="xs" style="color:var(--green);font-weight:600">Já foi entregue. Toca em «Chegou» para o arrumar na estante.</p>' : ''}
        ${o.tracking ? `<p class="xs muted">${esc(o.carrier || 'Envio')} · ${esc(o.tracking)}${o.auto ? ' · seguido automaticamente' : ''}</p>` : (o.auto ? '<p class="xs muted">Seguido automaticamente pelos emails da loja</p>' : '')}
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          ${o.tracking ? `<a class="pill" href="${trackUrl(o)}" target="_blank" rel="noopener">Seguir envio</a>` : ''}
          <button class="pill" data-edit="${b.id}">${o.tracking ? 'Editar' : 'Pôr nº de envio'}</button>
          <button class="pill on" data-arrived="${b.id}">Chegou</button>
        </div>
      </div>`;
    }).join('')}</div>` : `<div class="card empty">${icon('gift', 36, 'style="color:#C98A1B"')}<h2>Nenhuma encomenda a caminho</h2><p class="hint">Quando encomendares um livro, cola aqui o email de confirmação da loja. A app percebe qual é o livro e o número de envio.</p></div>`}
    ${done.length ? `<div class="section-h"><h2>Chegaram</h2></div><div class="card flush book-list">${done.map((b) => `<a class="book-row" href="#/livro/${b.id}">${cover(b, 30, 44)}<div class="grow"><span class="t" style="font-size:14px">${esc(b.title)}</span><span class="m">${esc(b.order.store || '')} · ${fmtDate(b.order.arrivedAt)}</span></div></a>`).join('')}</div>` : ''}
  `;
  el.querySelector('[data-email]').onclick = () => emailSheet();
  el.querySelector('[data-sync]')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'A verificar…';
    const r = await syncOrders({ now: true });
    if (r && !r.news.length) toast('Tudo em dia');
    renderOrders(el);
  });
  el.querySelector('[data-connect]')?.addEventListener('click', () => connectSheet(() => renderOrders(el)));
  el.querySelector('[data-off]')?.addEventListener('click', async () => { await disconnect(); toast('Encomendas automáticas desligadas'); renderOrders(el); });
  el.querySelector('[data-manual]').onclick = () => manualOrderSheet();
  el.querySelectorAll('[data-edit]').forEach((x) => x.onclick = () => editOrderSheet(getBook(x.dataset.edit)));
  el.querySelectorAll('[data-arrived]').forEach((x) => x.onclick = () => arrived(getBook(x.dataset.arrived)));
}

function ago(t) {
  if (!t) return 'ainda não';
  const m = Math.round((Date.now() - (typeof t === 'number' ? t : Date.parse(t))) / 60000);
  if (m < 1) return 'agora mesmo';
  if (m < 60) return `há ${m} min`;
  if (m < 60 * 24) return `há ${Math.round(m / 60)} h`;
  return `a ${fmtDate(typeof t === 'number' ? t : Date.parse(t))}`;
}

function autoCard() {
  const s = getSettings();
  if (autoOn()) {
    return `<div class="card auto-card on">
      <div class="loc-ico" style="background:var(--green-bg);color:var(--green)">${icon('spark', 20)}</div>
      <div style="flex:1;min-width:0"><p style="font-weight:600">Automático ligado</p><p class="xs muted">Os emails das livrarias são lidos sozinhos. Última verificação ${ago(s.ordersCheckedAt || s.ordersSyncedAt)}. <button class="link" data-off style="font-size:inherit;padding:0;min-height:0;background:none">Desligar</button></p></div>
      <button class="pill" data-sync>Verificar agora</button>
    </div>`;
  }
  return `<div class="card auto-card">
    <div class="loc-ico">${icon('spark', 20)}</div>
    <div style="flex:1;min-width:0"><p style="font-weight:600">Encomendas automáticas</p><p class="xs muted">Liga a app ao email e as encomendas aparecem e atualizam-se sozinhas.</p></div>
    <button class="pill" data-connect>Ligar</button>
  </div>`;
}

function connectSheet(after) {
  sheet(`
    <h2 class="title-l">Ligar encomendas automáticas</h2>
    <p class="hint">O Vasco prepara isto uma vez no computador e manda-te um email com um link «Ligar as encomendas automáticas». Abre esse link aqui no iPhone e fica feito.</p>
    <p class="hint">Se tiveres o endereço à mão, também o podes colar aqui:</p>
    <div class="field"><label for="ourl">Endereço do servidor</label><input id="ourl" placeholder="https://script.google.com/macros/s/…/exec?t=…" autocomplete="off"></div>
    <button class="btn block" data-go>Ligar</button>`, (el, close) => {
    el.querySelector('[data-go]').onclick = async () => { if (await connect(el.querySelector('#ourl').value.trim())) { close(); after?.(); } };
  });
}

function manualOrderSheet() {
  sheet(`
    <h2 class="title-l">Nova encomenda</h2>
    <div class="field"><label for="m-t">Título</label><input id="m-t"></div>
    <div class="field"><label for="m-a">Autor</label><input id="m-a"></div>
    <button class="btn block" data-ok>Continuar</button>
  `, (el, close) => {
    el.querySelector('[data-ok]').onclick = async () => {
      const t = el.querySelector('#m-t').value.trim(), a = el.querySelector('#m-a').value.trim();
      if (!t) return el.querySelector('#m-t').focus();
      close();
      const match = (await byTitleAuthor(t, a))[0] || { title: t, authors: a ? [a] : [] };
      const b = await markOrdered(match);
      editOrderSheet(b);
    };
  });
}
