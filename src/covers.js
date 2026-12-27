// Capas procuradas e confirmadas à parte, publicadas no site (pasta capas/).
// Trocam a capa que a app encontrou sozinha, mas nunca a que foi escolhida ou fotografada à mão.
import { getSettings, saveSettings, getBook, saveBook, library } from './db.js';
import { esc, icon, authorLine, locText, toast } from './ui.js';
import { addTodoSource } from './todo.js';

const key = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const base = () => import.meta.env.BASE_URL + 'capas/';

async function applyOne(r) {
  const b = getBook(r.id);
  if (!b || b.unknown || b.coverPhoto) return;
  if (key(b.title) !== key(r.title)) return; // título corrigido: a capa já não serve
  if (b.edited && b.cover && !/books\.google|covers\.openlibrary/.test(b.cover)) return; // endereço escrito à mão
  // Cada capa (ou par de opções) entra uma só vez: se depois foi mudada ou recusada, fica como está
  const mark = r.cover || (r.options || []).join(' ');
  if (!mark || b.siteCover === mark) return;
  await saveBook({ ...b, siteCover: mark, ...(r.cover ? { cover: r.cover, coverOptions: null } : { coverOptions: r.options }) });
}

let busy = false;
export async function syncCovers() {
  if (busy || !navigator.onLine) return;
  busy = true;
  try {
    const res = await fetch(`${base()}index.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const index = await res.json();
    // Uma lista de livros nova ou mudada faz reler as capas, para chegarem aos livros que acabaram de entrar
    const lists = Object.values(getSettings().lists || {}).join(',');
    for (const item of index.files || []) {
      const mark = `${item.version}|${lists}`;
      if (getSettings().covers?.[item.file] === mark) continue;
      const r = await fetch(`${base()}${item.file}?v=${encodeURIComponent(item.version)}`, { cache: 'no-store' });
      if (!r.ok) continue;
      for (const x of (await r.json()).books || []) await applyOne(x);
      await saveSettings({ covers: { ...(getSettings().covers || {}), [item.file]: mark } });
    }
  } catch { /* sem rede: tenta da próxima vez */ } finally { busy = false; }
}

// Livros sem uma capa certa: o Rui escolhe entre as que se encontraram, na janela de tarefas da Biblioteca.
// A escolhida fica guardada no livro (coverPhoto: nada a troca).
const waiting = (b) => b.coverOptions?.length && !b.coverPhoto && !b.unknown && !b.demo;
addTodoSource({
  id: 'cover',
  title: 'Escolher a capa',
  items: () => library().filter(waiting).map((b) => ({ key: `cover:${b.id}`, id: b.id })),
  html(item) {
    const b = getBook(item.id);
    if (!b) return '';
    const one = b.coverOptions.length === 1;
    return `
      <div>
        <p class="title" style="font-weight:700;font-size:18px;line-height:1.25">${esc(b.title)}</p>
        <p class="small muted">${esc(authorLine(b) || 'Autor desconhecido')}</p>
        ${b.loc?.room ? `<p class="xs muted" style="display:flex;gap:4px;align-items:flex-start;margin-top:4px">${icon('pin', 14)}<span>${esc(locText(b.loc, { short: true }))}</span></p>` : ''}
      </div>
      <p class="small">${one ? 'A capa é esta? Se for, toca nela.' : 'Toca na capa igual à do teu livro.'}</p>
      <div class="cover-grid cover-pick">${b.coverOptions.map((u, i) => `<button class="cover-opt" data-cover="${i}" aria-label="Capa ${i + 1}"><img src="${esc(u)}" alt=""></button>`).join('')}</div>
      <button class="btn light block" data-none>${one ? 'Não é esta' : 'Nenhuma destas'}</button>`;
  },
  bind(el, item, done) {
    el.querySelectorAll('[data-cover]').forEach((x) => {
      x.addEventListener('click', async () => {
        const b = getBook(item.id);
        await saveBook({ ...b, cover: b.coverOptions[+x.dataset.cover], coverPhoto: true, coverOptions: null });
        toast('Capa guardada', 1200);
        done();
      });
      // Imagem que já não existe: sai da escolha
      x.querySelector('img').addEventListener('error', () => x.remove());
    });
    el.querySelector('[data-none]').addEventListener('click', async () => {
      await saveBook({ ...getBook(item.id), cover: '', coverOptions: null, coverNone: true }); // coverNone: a pesquisa sozinha não põe outra
      toast('Está bem, fica sem capa por agora', 1500);
      done();
    });
  },
});
