// Faixa de novidades (capas em carrossel) usada na Biblioteca e no Descobrir
import { wishlist, saveBook } from '../db.js';
import { esc, cover, authorLine, sheet, toast } from '../ui.js';
import { sameBook, spineColor } from '../books.js';
import { releaseLabel } from '../novelties.js';
import { orderSheet } from './orders.js';

export function novStrip(list, { big = false } = {}) {
  const w = big ? 128 : 104;
  const h = Math.round(w * 1.5);
  return `<div class="nov-wrap" style="--h:${h}px"><div class="ledge" aria-hidden="true"></div><div class="nov-strip" role="list">${list.map((b, i) => `
    <button class="nov" data-nov="${i}" role="listitem" style="width:${w}px">
      <span class="nov-cover">${cover(b, w, h)}<em class="nov-badge">${esc(releaseLabel(b).replace(/^Saiu em |^Sai em /, ''))}</em></span>
      <span class="t">${esc(b.title)}</span>
      <span class="m">${esc(authorLine(b))}</span>
    </button>`).join('')}</div></div>`;
}

export async function wantBook(b) {
  if (wishlist().some((w) => sameBook(w, b))) { toast('Já está na lista de desejos'); return false; }
  const { why, source, gid, olkey, published, ...rest } = b;
  await saveBook({ ...rest, wish: true, color: spineColor(b.title), wishWhy: why });
  toast('Na lista de desejos');
  return true;
}

function detail(b) {
  const inList = wishlist().some((w) => sameBook(w, b));
  const desc = (b.description || '').trim();
  sheet(`
    <div style="display:flex;gap:16px;align-items:flex-start">
      ${cover(b, 92, 138)}
      <div style="flex:1;display:flex;flex-direction:column;gap:5px;min-width:0">
        <p class="eyebrow" style="color:var(--gold-text)">${esc(releaseLabel(b))}</p>
        <h2 class="title-l" style="font-size:21px">${esc(b.title)}</h2>
        <p class="small muted">${esc(authorLine(b))}${b.publisher ? ` · ${esc(b.publisher)}` : ''}</p>
      </div>
    </div>
    ${b.why ? `<p class="nov-why">${esc(b.why)}</p>` : ''}
    ${desc ? `<p class="small" style="line-height:1.55;max-height:9.5em;overflow:auto">${esc(desc.slice(0, 900))}${desc.length > 900 ? '…' : ''}</p>` : ''}
    <div class="row">
      <button class="btn light" data-want>${inList ? '♥ Na lista' : 'Quero ler'}</button>
      <button class="btn gold" data-order>Encomendar</button>
    </div>`, (s, close) => {
    s.querySelector('[data-want]').onclick = async (e) => { if (await wantBook(b)) e.target.textContent = '♥ Na lista'; };
    s.querySelector('[data-order]').onclick = () => { close(); orderSheet(b); };
  });
}

export function bindNov(root, list) {
  root.querySelectorAll('[data-nov]').forEach((x) => x.onclick = () => detail(list[+x.dataset.nov]));
}
