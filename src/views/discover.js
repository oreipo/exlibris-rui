import { library, wishlist, allBooks, saveBook } from '../db.js';
import { esc, icon, cover, authorLine, toast, byPt } from '../ui.js';
import { byTitleAuthor, searchGoogle, sameBook, spineColor } from '../books.js';
import { hasAI, suggest } from '../ai.js';
import { allThemes } from '../enrich.js';
import { orderSheet } from './orders.js';
import { topAuthors, profile, loadNovelties, cachedNovelties } from '../novelties.js';
import { novStrip, bindNov } from './novstrip.js';

let theme = null;
const memo = new Map(); // chave -> { pick, list }

function owned(b) { return allBooks().some((x) => sameBook(x, b)); }

function cacheKey() { return `exl-sug-${new Date().toISOString().slice(0, 10)}-${theme || 'geral'}`; }

async function loadAI() {
  const key = cacheKey();
  if (memo.has(key)) return memo.get(key);
  const stored = localStorage.getItem(key);
  if (stored) { const v = JSON.parse(stored); memo.set(key, v); return v; }
  const exclude = allBooks().map((b) => `${b.title} — ${authorLine(b)}`);
  const out = await suggest({ profile: profile(), theme, exclude });
  const withCovers = async (s) => {
    const m = (await byTitleAuthor(s.title, s.author))[0];
    return { ...(m || { title: s.title, authors: [s.author] }), title: m?.title || s.title, why: s.why, theme: s.theme };
  };
  const v = { pick: await withCovers(out.pick), list: (await Promise.all(out.suggestions.map(withCovers))).filter((b) => !owned(b)) };
  memo.set(key, v);
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* cheio */ }
  return v;
}

async function loadFree() {
  const key = `free-${theme || 'geral'}`;
  if (memo.has(key)) return memo.get(key);
  let list = [];
  if (theme) {
    list = (await searchGoogle(`subject:${theme}`, { max: 20, lang: 'pt' })).map((b) => ({ ...b, why: `Tema: ${theme}` }));
  } else {
    for (const [a, n] of topAuthors(4)) {
      const res = await searchGoogle(`inauthor:"${a}"`, { max: 10 });
      list.push(...res.filter((b) => !owned(b)).slice(0, 3).map((b) => ({ ...b, why: `${a} · tens ${n} ${n === 1 ? 'livro' : 'livros'} dele` })));
    }
  }
  if (!list.length && !theme) list = (await searchGoogle(topAuthors(1)[0]?.[0] || 'literatura portuguesa', { max: 10 })).map((b) => ({ ...b, why: 'Do autor que mais tens' }));
  const nov = cachedNovelties() || [];
  list = list.filter((b, i) => !owned(b) && !nov.some((x) => sameBook(x, b)) && list.findIndex((x) => sameBook(x, b)) === i);
  // Sem resultados (ex.: pesquisas bloqueadas): mostrar a lista de desejos com o porquê
  if (!list.length) list = wishlist().filter((b) => !b.order && b.wishWhy).map((b) => ({ ...b, why: b.wishWhy }));
  const v = { pick: null, list };
  if (list.length) memo.set(key, v);
  return v;
}

export function renderDiscover(el) {
  const lib = library();
  const themes = allThemes().slice(0, 12).map(([t]) => t).sort(byPt);
  const authors = topAuthors(6);
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar">
      <h1 class="title-xl">Descobrir</h1>
      <a class="icon-btn" href="#/livros/desejos" aria-label="Lista de desejos" data-wish>${icon('heart', 20)}</a>
    </div>
    ${lib.length < 5 ? `<div class="card empty"><p class="hint">Quantos mais livros estiverem na biblioteca, melhores as sugestões. Adiciona umas prateleiras primeiro.</p><a class="btn" href="#/adicionar">Adicionar livros</a></div>` : ''}
    ${!hasAI() ? `<div class="notice">${icon('spark', 18)}<span>Estas sugestões vêm dos autores e temas que já tens. Com a IA ligada, ficam pensadas à medida e explicam porquê. <a href="#/definicoes" style="font-weight:700">Ligar</a></span></div>` : ''}
    ${lib.length ? `<section class="nov-hero" id="nov">
      <div class="section-h"><div><p class="eyebrow" style="color:#F2C46B">Acabados de sair</p><h2 style="margin-top:2px">Novidades para ti</h2></div></div>
      <div id="nov-list" style="margin-top:14px"><div class="nov-skel"><i></i><i></i><i></i><i></i></div><p class="xs" style="color:#B9BFD0;margin:10px 0 12px">À procura do que saiu dos teus autores e temas…</p></div>
    </section>` : ''}
    <div class="section-h" style="margin-top:6px"><h2>Sugestões para ti</h2></div>
    ${themes.length ? `<div class="chips" role="group" aria-label="Temas">
      <button class="pill ${!theme ? 'gold-on' : ''}" data-theme="">Para ti</button>
      ${themes.map((t) => `<button class="pill ${theme === t ? 'gold-on' : ''}" data-theme="${esc(t)}">${esc(t)}</button>`).join('')}
      <a class="pill" href="#/temas">Todos os temas ${icon('next', 14)}</a>
    </div>` : ''}
    <div id="sug"><div class="card" style="display:flex;gap:12px;align-items:center"><span class="spinner"></span><span class="muted">À procura de livros para ti…</span></div></div>
    ${authors.length && !theme ? `
      <div class="section-h"><h2>Autores que tens</h2></div>
      <div class="chips">${authors.map(([a, n]) => `<a class="pill" href="#/livros/autor/${encodeURIComponent(a)}">${esc(a)} <span style="opacity:.6">${n}</span></a>`).join('')}</div>` : ''}
  `;
  el.querySelectorAll('[data-theme]').forEach((x) => x.onclick = () => { theme = x.dataset.theme || null; renderDiscover(el); });

  const novBox = el.querySelector('#nov-list');
  if (novBox) {
    const drawNov = (list) => {
      if (!novBox.isConnected) return;
      if (!list.length) { novBox.innerHTML = '<p class="small" style="color:#C9CEDC;padding-bottom:14px">Não consegui ver as novidades agora. Tenta mais logo, com rede.</p>'; return; }
      novBox.innerHTML = novStrip(list, { big: true });
      bindNov(novBox, list);
    };
    const c = cachedNovelties();
    if (c) drawNov(c); else loadNovelties().then(drawNov).catch(() => drawNov([]));
  }

  const box = el.querySelector('#sug');
  if (lib.length < 1) { box.innerHTML = ''; return; }
  (hasAI() ? loadAI() : loadFree()).then((v) => {
    if (!box.isConnected) return;
    box.innerHTML = `
      ${v.pick ? `
      <div class="card dark" style="display:flex;flex-direction:column;gap:12px;margin-bottom:18px">
        <p class="eyebrow" style="color:#F2C46B">Sugestão do dia</p>
        <div class="suggest-card">
          ${cover(v.pick, 72, 106)}
          <div style="flex:1;display:flex;flex-direction:column;gap:4px">
            <p style="font:600 19px/1.2 var(--serif)">${esc(v.pick.title)}</p>
            <p class="small" style="color:#C9CEDC">${esc(authorLine(v.pick))}</p>
            <p class="small" style="line-height:1.45;margin-top:4px">${esc(v.pick.why)}</p>
          </div>
        </div>
        <div class="row">${actions(v.pick, 'p')}</div>
      </div>` : ''}
      ${v.list.length ? `<div class="section-h" style="margin-bottom:10px"><h2>${theme ? esc(theme) : 'Mais sugestões'}</h2></div>
      <div class="card flush">${v.list.map((b, i) => `
        <div class="book-row" style="align-items:flex-start">
          ${cover(b, 44, 64)}
          <div class="grow">
            <span class="t">${esc(b.title)}</span>
            <span class="m">${esc(authorLine(b))}</span>
            <span class="small muted" style="white-space:normal">${esc(b.why || '')}</span>
            <div style="display:flex;gap:6px;margin-top:6px">${actions(b, i, true)}</div>
          </div>
        </div>`).join('')}</div>` : '<div class="card"><p class="hint">Sem sugestões para já. Experimenta outro tema.</p></div>'}
      ${hasAI() ? '<button class="link" data-more style="align-self:center;margin-top:12px">Outras sugestões</button>' : ''}`;
    const find = (k) => (k === 'p' ? v.pick : v.list[+k]);
    box.querySelectorAll('[data-want]').forEach((x) => x.onclick = async () => {
      const b = find(x.dataset.want);
      if (wishlist().some((w) => sameBook(w, b))) return toast('Já está na lista de desejos');
      const { why, source, gid, olkey, ...rest } = b;
      await saveBook({ ...rest, wish: true, color: spineColor(b.title), wishWhy: why });
      x.textContent = '♥ Na lista';
      toast('Na lista de desejos');
    });
    box.querySelectorAll('[data-order]').forEach((x) => x.onclick = () => orderSheet(find(x.dataset.order)));
    box.querySelector('[data-more]')?.addEventListener('click', () => { const k = cacheKey(); memo.delete(k); localStorage.removeItem(k); renderDiscover(el); });
  }).catch((e) => {
    if (box.isConnected) box.innerHTML = `<div class="card"><p class="hint">Não consegui buscar sugestões: ${esc(e.message)}</p></div>`;
  });
}
renderDiscover.live = false;

function actions(b, k, small = false) {
  const cls = small ? 'pill' : 'btn light';
  const want = wishlist().some((w) => sameBook(w, b));
  return `<button class="${cls}" data-want="${k}" style="${small ? '' : 'flex:1;min-height:42px'}">${want ? '♥ Na lista' : 'Quero ler'}</button>
    <button class="${small ? 'pill' : 'btn gold'}" data-order="${k}" style="${small ? '' : 'flex:1;min-height:42px'}">Encomendar</button>`;
}
