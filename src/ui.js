// Pequenos utilitários de interface.
import { spineColor, inkOn } from './books.js';
import { getHouse } from './db.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const P = {
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
  books: '<path d="M5 4h5v16H5zM10 4h4v16h-4zM15 5l4-1 3 15-4 1z"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  lend: '<path d="M4 12h12M12 7l5 5-5 5M20 4v16"/>',
  shelves: '<path d="M4 3v18M20 3v18M4 9h16M4 15h16M4 21h16M8 9V5M11 9V4M14 15v-4M17 15v-4"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  quote: '<path d="M10 7H5v6h5zM10 13c0 3-2 4-4 4M20 7h-5v6h5zM20 13c0 3-2 4-4 4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  dots: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  barcode: '<path d="M4 6v12M7 6v12M11 6v12M14 6v12M18 6v12M20 6v12"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  photos: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="9" r="1.5"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h0a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v0a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  hand: '<path d="M7 11V6a2 2 0 1 1 4 0v5M11 10V4a2 2 0 1 1 4 0v6M15 10V6a2 2 0 1 1 4 0v8a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.4L3 14a2 2 0 0 1 3.4-2L7 13"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="1"/><path d="M12 8v13M3 12h18M12 8c-2-4-6-4-6-1.5S10 8 12 8zm0 0c2-4 6-4 6-1.5S14 8 12 8z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6"/>',
};

export function icon(name, size = 22, extra = '') {
  const fill = name === 'star' || name === 'dots' ? 'currentColor' : 'none';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[name] || ''}</svg>`;
}

/** Capa: a verdadeira, se houver; senão uma desenhada, com o título em cima e o autor na faixa de baixo. w = 0: ocupa a largura toda. */
export function cover(book, w = 44, h = 64) {
  const title = book.title || '', bg = spineColor(title), ink = inkOn(bg);
  const img = book.cover ? `<img src="${esc(book.cover)}" alt="" loading="lazy" onerror="this.parentElement.classList.remove('has-img');this.remove()">` : '';
  // Tamanho da letra (em % da largura): a palavra mais comprida tem de caber inteira
  const longest = Math.max(4, ...title.split(/\s+/).map((x) => x.length));
  const fs = Math.min(14.5, 130 / longest, title.length > 60 ? 8.5 : title.length > 34 ? 10.5 : 14.5).toFixed(1);
  const size = w ? `width:${w}px;height:${h}px;` : '';
  return `<div class="cover ${book.cover ? 'has-img' : ''}" style="${size}background-color:${bg};color:${ink};--fs:${fs};--band:${ink === '#24160E' ? 'rgba(255,255,255,.24)' : 'rgba(0,0,0,.16)'}"><span class="ct">${esc(title)}</span><span class="ca">${esc((book.authors || [])[0] || '')}</span>${img}</div>`;
}

export function authorLine(book) { return (book.authors || []).join(', '); }

// Estante em grelha de cubos (filas × colunas), como as do Rui
/** Nome curto da estante: "Estante do corredor" → "Corredor". */
export function caseShort(bc) { const n = (bc?.name || '').replace(/^Estante\s+(d[aoe]s?\s+)?/i, '') || bc?.name || ''; return n.charAt(0).toUpperCase() + n.slice(1); }
export function isGrid(bc) { return (bc?.cols || 1) > 1; }
/** Estantes com forma irregular: cubos que não existem (ex.: "4.1" = fila 4, cubo 1). */
export function cubeExists(bc, r, c) {
  if (isModular(bc)) return r <= (bc.modules[c - 1]?.s || 0);
  return !(bc?.missing || []).includes(`${r}.${c}`);
}
/** Estante feita de módulos lado a lado, cada um com as suas prateleiras corridas (e gavetas). */
export function isModular(bc) { return Array.isArray(bc?.modules) && bc.modules.length > 0; }
/** Nome do sítio dentro da estante: "Fila 3, cubo 5" ou "Armário 2, prateleira 3". */
export function cellName(bc, r, c, short = false) {
  if (isModular(bc)) return `Armário ${c}, prateleira ${r}`;
  return short ? `Fila ${r} · Cubo ${c}` : `Fila ${r}, cubo ${c}`;
}
/** "7, 4+6, 7" ⇄ módulos (o número depois do + são gavetas). */
export function modulesText(bc) { return (bc?.modules || []).map((m) => m.s + (m.d ? `+${m.d}` : '')).join(', '); }
export function parseModules(txt) {
  const mods = String(txt || '').split(/[,;]/).map((x) => x.trim()).filter(Boolean).map((x) => {
    const [s, d] = x.split('+').map((n) => parseInt(n, 10) || 0);
    return { s: Math.max(1, Math.min(20, s || 1)), ...(d > 0 ? { d: Math.min(20, d) } : {}) };
  });
  return mods.length >= 2 ? mods.slice(0, 8) : null;
}

export function locText(loc, { short = false } = {}) {
  if (!loc?.room) return 'Sem sítio definido';
  const house = getHouse();
  const room = house.rooms.find((r) => r.id === loc.room);
  if (!room) return 'Sem sítio definido';
  const bc = room.cases.find((c) => c.id === loc.case);
  const parts = [room.name];
  if (bc) parts.push(short ? caseShort(bc) : bc.name);
  if (isGrid(bc) && loc.shelf) parts.push(cellName(bc, loc.shelf, loc.col || 1, short));
  else if (loc.shelf) parts.push(short ? `Prat. ${loc.shelf}` : `Prateleira ${loc.shelf}`);
  return parts.join(' › ') + (loc.section && !short ? ` · ${loc.section}` : '');
}

export function statusLabel(s) { return { porler: 'Por ler', aler: 'A ler', lido: 'Lido' }[s] || 'Por ler'; }

let toastTimer;
export function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/** Folha que sobe do fundo. `render(close)` devolve HTML; `bind(el, close)` liga eventos. */
export function sheet(html, bind) {
  const root = document.getElementById('sheet-root');
  const wrap = document.createElement('div');
  wrap.className = 'sheet-backdrop';
  wrap.innerHTML = `<div class="sheet" role="dialog" aria-modal="true"><span class="grip"></span>${html}</div>`;
  const close = () => wrap.remove();
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  root.appendChild(wrap);
  bind?.(wrap.querySelector('.sheet'), close);
  return close;
}

export function confirmSheet(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise((resolve) => {
    sheet(`<h2 class="title-l">${esc(title)}</h2><p class="hint">${esc(text)}</p>
      <div class="row"><button class="btn light" data-no>Cancelar</button><button class="btn ${danger ? 'danger' : ''}" data-ok>${esc(okLabel)}</button></div>`,
    (el, close) => {
      el.querySelector('[data-no]').onclick = () => { close(); resolve(false); };
      el.querySelector('[data-ok]').onclick = () => { close(); resolve(true); };
    });
  });
}

export function greeting() {
  const h = new Date().getHours();
  if (h < 6) return 'Boa noite';
  if (h < 13) return 'Bom dia';
  if (h < 20) return 'Boa tarde';
  return 'Boa noite';
}

export function fmtDate(ts) {
  return new Date(ts).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function norm(s) { return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

export function download(name, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Ordem alfabética portuguesa, sem ligar a maiúsculas nem acentos. */
export const byPt = (a, b) => a.localeCompare(b, 'pt', { sensitivity: 'base' });

/** Texto de citação para HTML: mantém as mudanças de linha (e os " / " dos versos). */
export function quoteHtml(text) { return esc(text).replace(/ \/ /g, '<br>').replace(/\n/g, '<br>'); }

/** Caixa de texto que cresce com o que se escreve. */
export function autogrow(ta) {
  if (!ta) return;
  const fit = () => { ta.style.height = 'auto'; ta.style.height = `${ta.scrollHeight + 3}px`; };
  ta.addEventListener('input', fit);
  requestAnimationFrame(fit);
  setTimeout(fit, 300);
}
