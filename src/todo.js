// Coisas para o Rui ver, uma de cada vez, numa janela na Biblioteca.
// Agora: livros «a confirmar» (lidos de fotos com dúvidas). Outras fontes (ex.: escolher entre duas capas)
// juntam-se com addTodoSource({ id, title, items(), html(item), bind(el, item, done) }).
import { library, getBook, saveBook } from './db.js';
import { esc, icon, cover, authorLine, locText, sheet, toast } from './ui.js';

const DAY = 'exl-todo-day'; // dia em que a janela já abriu sozinha
const SKIP = 'exl-todo-skip'; // { chave: quando } saltados: só voltam no dia seguinte
const RESUME = 'exl-todo-resume'; // foi corrigir: volta a abrir ao regressar à Biblioteca

const today = () => new Date().toISOString().slice(0, 10);
const skipped = () => { try { return JSON.parse(localStorage.getItem(SKIP) || '{}'); } catch { return {}; } };
function skip(key) {
  const s = skipped();
  s[key] = Date.now();
  for (const [k, at] of Object.entries(s)) if (Date.now() - at > 20 * 3600e3) delete s[k];
  localStorage.setItem(SKIP, JSON.stringify(s));
}

// Pela ordem das estantes: assim o Rui confirma os da mesma prateleira seguidos, com os livros à frente
const locKey = (b) => [b.loc?.room || '~', b.loc?.case || '~', String(b.loc?.col || 0).padStart(3, '0'), String(b.loc?.shelf || 0).padStart(3, '0'), String(b.loc?.pos || 0).padStart(4, '0')].join('|');

const checkSource = {
  id: 'check',
  title: 'Livros a confirmar',
  items: () => library().filter((b) => b.check && !b.demo).sort((a, b) => locKey(a).localeCompare(locKey(b))).map((b) => ({ key: `check:${b.id}`, id: b.id })),
  html(item) {
    const b = getBook(item.id);
    if (!b) return '';
    const doubt = b.unknown ? 'Falta saber que livro é este.' : 'Lido de uma foto, pode ter erros.';
    const spine = !b.unknown && b.read?.title && (b.edited || !b.checkNote) ? `Na lombada estava: «${esc(b.read.title)}»${b.read.author ? `, ${esc(b.read.author)}` : ''}.` : '';
    return `
      <div class="todo-book">
        ${cover(b, 84, 126)}
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
          <p class="title" style="font-weight:700;font-size:18px;line-height:1.25">${b.unknown ? 'Livro por identificar' : esc(b.title)}</p>
          ${b.unknown ? '' : `<p class="small muted">${esc(authorLine(b) || 'Autor desconhecido')}</p>`}
          ${b.loc?.room ? `<p class="xs muted" style="display:flex;gap:4px;align-items:flex-start">${icon('pin', 14)}<span>${esc(locText(b.loc, { short: true }))}${b.loc.pos ? ` · ${b.loc.pos}.º a contar da esquerda` : ''}</span></p>` : ''}
        </div>
      </div>
      <p class="small todo-doubt"><b>${doubt}</b>${b.checkNote ? ` ${esc(b.checkNote)}` : ''}${spine ? ` ${spine}` : ''}</p>
      ${b.unknown
        ? `<button class="btn block" data-fix>${icon('pen', 18)} Escrever o título</button>`
        : `<div class="row"><button class="btn light" data-fix>${icon('pen', 18)} Corrigir</button><button class="btn" data-ok>${icon('check', 18)} Está certo</button></div>`}`;
  },
  bind(el, item, done) {
    const b = getBook(item.id);
    el.querySelector('[data-ok]')?.addEventListener('click', async () => {
      await saveBook({ ...b, check: false, checkNote: '' });
      toast('Confirmado', 1200);
      done();
    });
    el.querySelector('[data-fix]')?.addEventListener('click', async () => {
      sessionStorage.setItem(RESUME, '1');
      const { editSheet } = await import('./views/book.js');
      done({ close: true });
      editSheet(getBook(item.id), () => { sessionStorage.removeItem(RESUME); setTimeout(() => openTodo(), 300); });
    });
  },
};

const sources = [checkSource];
export function addTodoSource(src) { if (!sources.some((s) => s.id === src.id)) sources.push(src); }

function pending() {
  const s = skipped();
  const all = [];
  for (const src of sources) for (const it of src.items()) all.push({ ...it, src });
  return { all, todo: all.filter((it) => !s[it.key]) };
}

/** Quantas coisas há para ver (para o cartão da Biblioteca). */
export function todoCount() { return pending().all.length; }

/** Abre a janela com a próxima coisa por ver. */
export function openTodo() {
  if (document.querySelector('.sheet-backdrop')) return;
  const { all, todo } = pending();
  const list = todo.length ? todo : all; // se já saltou tudo, recomeça
  if (!list.length) return;
  const item = list[0];
  const left = all.length;
  sheet(`
    <div class="todo-head">
      <div><p class="eyebrow">${esc(item.src.title)}</p><p class="xs muted">${left === 1 ? 'Falta só este' : `Faltam ${left.toLocaleString('pt-PT')}`}</p></div>
      <button class="icon-btn plain" data-later aria-label="Fechar">${icon('close', 20)}</button>
    </div>
    ${item.src.html(item)}
    <div class="row todo-foot">
      <button class="link" data-skip>Não sei, passar à frente</button>
      <button class="link" data-later>Mais tarde</button>
    </div>`, (el, close) => {
    const done = (o = {}) => { close(); if (!o.close) setTimeout(() => openTodo(), 250); };
    el.querySelectorAll('[data-later]').forEach((x) => x.addEventListener('click', () => { close(); toast('Fica para depois. Está no cartão da Biblioteca.', 2500); }));
    el.querySelector('[data-skip]').addEventListener('click', () => { skip(item.key); done(); });
    item.src.bind(el, item, done);
  });
}

/** Chamado quando a Biblioteca aparece: abre sozinha uma vez por dia (ou ao voltar de corrigir). */
export function maybeOpenTodo() {
  if (!todoCount()) return;
  const resume = sessionStorage.getItem(RESUME);
  if (!resume && localStorage.getItem(DAY) === today()) return;
  clearTimeout(maybeOpenTodo.t);
  maybeOpenTodo.t = setTimeout(() => {
    if (!/^#\/(biblioteca)?$/.test(location.hash || '#/') || document.querySelector('.splash, .sheet-backdrop')) return;
    localStorage.setItem(DAY, today());
    sessionStorage.removeItem(RESUME);
    openTodo();
  }, 1500);
}
