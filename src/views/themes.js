// Explorar a biblioteca por tema ou por autor: listas por ordem alfabética (ou por número de livros), com pesquisa.
// Temas e autores escritos de formas um pouco diferentes («Sonho»/«Sonhos», «José Saramago»/«Jose Saramago»)
// aparecem juntos, com a forma mais usada.
import { library } from '../db.js';
import { esc, icon, norm, byPt } from '../ui.js';
import { bookPeople } from '../authors.js';
import { langGroups } from '../booklang.js';

export const themeKey = (t) => norm(t).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().replace(/s$/, '');
export const authorKey = (a) => norm(a).replace(/\((coord|org|dir|ed|trad)[^)]*\)/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

function group(books, pick, keyOf) {
  const g = new Map();
  for (const b of books) {
    const seen = new Set();
    for (const v of pick(b)) {
      const k = keyOf(v);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      if (!g.has(k)) g.set(k, { key: k, names: new Map(), n: 0 });
      const e = g.get(k);
      e.n += 1;
      e.names.set(v, (e.names.get(v) || 0) + 1);
    }
  }
  return [...g.values()].map((e) => ({ key: e.key, n: e.n, name: [...e.names.entries()].sort((a, b) => b[1] - a[1])[0][0] }));
}

export const themeGroups = () => group(library(), (b) => b.themes || [], themeKey);
export const authorGroups = () => group(library(), bookPeople, authorKey);
export const noAuthor = () => library().filter((b) => !bookPeople(b).some((a) => authorKey(a)));

let sortBy = 'az';

const seg = (on) => `<div class="seg" role="tablist">
      ${[['temas', 'Temas'], ['autores', 'Autores'], ['linguas', 'Línguas']].map(([id, l]) => `<a href="#/explorar/${id}" class="${on === id ? 'on' : ''}" role="tab" aria-selected="${on === id}">${l}</a>`).join('')}
    </div>`;

/** Livros que não estão em português, por língua. */
export function renderLangs(el) {
  const rows = langGroups();
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <div><p class="eyebrow">Explorar</p><h1 class="title-l">Noutras línguas</h1></div>
    </div>
    ${seg('linguas')}
    ${rows.length ? `<div class="card flush">${rows.map((r) => `<a class="book-row" href="#/livros/lingua/${r.id}" style="padding:13px 16px"><div class="grow"><span class="t">${esc(r.name)}</span></div><span class="num muted" style="font:400 15px var(--serif)">${r.n}</span>${icon('next', 16, 'style="color:#7C8F82"')}</a>`).join('')}</div>`
      : '<div class="card empty"><p class="muted">Ainda não há livros noutras línguas.</p></div>'}
    <p class="hint">Se a língua de um livro estiver errada, corrige-a no lápis da página do livro.</p>`;
}

export function renderThemes(el, kind = 'temas') {
  const isT = kind !== 'autores';
  el.className = 'screen';
  const rows = isT ? themeGroups() : authorGroups();
  const none = isT ? [] : noAuthor();
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <div><p class="eyebrow">Explorar</p><h1 class="title-l">${isT ? 'Por tema' : 'Por autor'}</h1></div>
    </div>
    ${seg(isT ? 'temas' : 'autores')}
    <label class="search">${icon('search', 20)}<input id="th-q" type="search" placeholder="${isT ? 'Procurar um tema…' : 'Procurar um autor…'}" autocomplete="off"></label>
    <div class="row" style="align-items:center;justify-content:space-between;margin:10px 2px">
      <p class="xs muted">${rows.length.toLocaleString('pt-PT')} ${isT ? 'temas' : 'autores'}</p>
      <div class="chips" style="margin:0;padding:2px 0;flex:none"><button class="pill ${sortBy === 'az' ? 'on' : ''}" data-s="az">A a Z</button><button class="pill ${sortBy === 'n' ? 'on' : ''}" data-s="n">Mais livros</button></div>
    </div>
    ${none.length ? `<a class="card" href="#/livros/semautor" style="display:flex;align-items:center;gap:10px;text-decoration:none;color:inherit;padding:13px 16px"><span style="flex:1">Livros sem autor</span><span class="num muted" style="font:400 15px var(--serif)">${none.length}</span>${icon('next', 16)}</a>` : ''}
    <div id="th-list"></div>`;
  const list = el.querySelector('#th-list');
  const href = (r) => `#/livros/${isT ? 'tema' : 'autor'}/${encodeURIComponent(r.name)}`;
  const row = (r) => `<a class="book-row" href="${href(r)}" style="padding:13px 16px"><div class="grow"><span class="t">${esc(r.name)}</span></div><span class="num muted" style="font:400 15px var(--serif)">${r.n}</span>${icon('next', 16, 'style="color:#7C8F82"')}</a>`;
  const draw = (q = '') => {
    const n = norm(q).trim();
    let shown = rows.filter((r) => !n || norm(r.name).includes(n));
    if (!shown.length) { list.innerHTML = `<p class="muted" style="padding:16px">Nenhum ${isT ? 'tema' : 'autor'} com esse nome.</p>`; return; }
    if (sortBy === 'n') {
      shown = shown.sort((a, b) => b.n - a.n || byPt(a.name, b.name));
      list.innerHTML = `<div class="card flush">${shown.map(row).join('')}</div>`;
      return;
    }
    // A a Z, com a letra a separar
    shown = shown.sort((a, b) => byPt(a.name, b.name));
    const by = new Map();
    for (const r of shown) { const L = norm(r.name)[0]?.toUpperCase() || '#'; const k = /[A-Z]/.test(L) ? L : '#'; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    list.innerHTML = [...by.entries()].map(([L, rs]) => `<p class="eyebrow" style="margin:14px 4px 6px">${L}</p><div class="card flush">${rs.map(row).join('')}</div>`).join('');
  };
  draw();
  el.querySelector('#th-q').oninput = (e) => draw(e.target.value);
  el.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
    sortBy = b.dataset.s;
    el.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('on', x === b));
    draw(el.querySelector('#th-q').value);
  }));
}
