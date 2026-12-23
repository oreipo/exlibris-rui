// Todos os temas da biblioteca, por ordem alfabética, com pesquisa.
import { allThemes } from '../enrich.js';
import { esc, icon, norm, byPt } from '../ui.js';

export function renderThemes(el) {
  el.className = 'screen';
  const all = allThemes().sort((a, b) => byPt(a[0], b[0]));
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <h1 class="title-l" style="flex:1">Temas</h1>
    </div>
    <label class="search">${icon('search', 20)}<input id="th-q" type="search" placeholder="Procurar um tema…" aria-label="Procurar tema" autocomplete="off"></label>
    <p class="xs muted" style="margin:10px 2px">${all.length} temas. Toca num para ver os livros.</p>
    <div class="card flush" id="th-list"></div>`;
  const list = el.querySelector('#th-list');
  const draw = (q = '') => {
    const n = norm(q);
    const rows = all.filter(([t]) => !n || norm(t).includes(n));
    list.innerHTML = rows.map(([t, c]) => `<a class="book-row" href="#/livros/tema/${encodeURIComponent(t)}" style="padding:13px 16px"><div class="grow"><span class="t">${esc(t)}</span></div><span class="num muted" style="font:600 15px var(--serif)">${c}</span>${icon('next', 16, 'style="color:#B5B9C4"')}</a>`).join('') || '<p class="muted" style="padding:16px">Nenhum tema com esse nome.</p>';
  };
  draw();
  el.querySelector('#th-q').oninput = (e) => draw(e.target.value);
}
