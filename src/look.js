// O aspeto dos livros e das estantes: famílias de temas, capas em pé, livros deitados e o desenho da estante.
import { esc, cover, isGrid, isModular, cubeExists } from './ui.js';
import { spineColor, inkOn } from './books.js';

// ---------- famílias (as prateleiras da Biblioteca) ----------
export const FAMILIES = [
  ['romances', 'Romances e contos', 'romances'],
  ['historia', 'História', 'história'],
  ['vidas', 'Vidas e memórias', 'biografias e memórias'],
  ['sociedade', 'Política e sociedade', 'política e sociedade'],
  ['fe', 'Fé e sentido', 'livros de fé'],
  ['mundo', 'Timor, África, viagens', 'livros de viagens e de outras terras'],
  ['ideias', 'Ideias e ciência', 'livros de ideias'],
  ['infancia', 'Revistas e BD', 'revistas e BD'],
];
const G = {
  infancia: ['Revista', 'Banda desenhada', 'Enciclopédia', 'Infantil', 'Juvenil'],
  romances: ['Romance', 'Romance histórico', 'Contos', 'Conto', 'Novela', 'Poesia', 'Literatura', 'Teatro', 'Crónicas', 'Policial', 'Antologia'],
  fe: ['Espiritualidade', 'Religião', 'Sermões'],
  vidas: ['Biografia', 'Memórias', 'Testemunhos'],
};
const T = {
  fe: ['Fé', 'Jesuítas', 'Igreja'],
  historia: ['História de Portugal', 'História do mundo', 'Realeza', 'Idade Média'],
  mundo: ['África', 'Viagens', 'Brasil'],
  sociedade: ['Política', 'Sociedade', 'Economia', 'Educação', 'Justiça', 'Poder'],
};
/** Família de um livro, pelo género e pelos temas. Sem género nem temas ainda não tem família. */
export function familyOf(b) {
  const g = b.genre || '', themes = b.themes || [];
  if (!g && !themes.length) return null;
  const has = (k) => (T[k] || []).some((t) => themes.includes(t));
  if (G.infancia.includes(g)) return 'infancia';
  if (themes.includes('Timor-Leste')) return 'mundo';
  if (G.romances.includes(g)) return 'romances';
  if (G.fe.includes(g) || has('fe')) return 'fe';
  if (G.vidas.includes(g)) return 'vidas';
  if (g === 'História' || has('historia')) return 'historia';
  if (has('mundo')) return 'mundo';
  if (has('sociedade')) return 'sociedade';
  return 'ideias';
}

/** "metade romances", "sobretudo história": de que é feita uma prateleira. */
export function shelfMix(list) {
  const n = new Map();
  for (const b of list) { const f = familyOf(b); if (f) n.set(f, (n.get(f) || 0) + 1); }
  const top = [...n].sort((a, b) => b[1] - a[1])[0];
  if (!top || list.length < 4) return '';
  const share = top[1] / list.length;
  const name = FAMILIES.find((f) => f[0] === top[0])[2];
  if (share >= 0.85) return `quase tudo ${name}`;
  if (share > 0.57) return `sobretudo ${name}`;
  if (share >= 0.45) return `metade ${name}`;
  return 'de vários temas';
}

export const ledge = '<div class="ledge" aria-hidden="true"></div>';

/** Capas de frente, em pé numa prateleira. */
export function standRow(list, w = 104) {
  return `<div><div class="stand">${list.map((b, i) => `<a href="#/livro/${b.id}" aria-label="${esc(b.title)}${b.authors?.[0] ? `, ${esc(b.authors[0])}` : ''}">${cover(b, w, Math.round(w * 1.44) + (i % 2) * 8)}</a>`).join('')}</div>${ledge}</div>`;
}

// ---------- livros deitados ----------
export function hash(s) { let h = 0; for (const c of s || '') h = (h * 33 + c.charCodeAt(0)) >>> 0; return h; }
const mainTitle = (t) => { const m = t.split(/:\s/)[0]; return m.length >= 4 ? m : t; };

export function flatPile(list, focusId) {
  let prev = null;
  const heads = new Map();
  for (const b of list) { const m = mainTitle(b.title); heads.set(m, (heads.get(m) || 0) + 1); }
  return list.map((b) => {
    // Título sem o subtítulo, a não ser que assim ficassem dois iguais na mesma prateleira
    const short = mainTitle(b.title), t = heads.get(short) > 1 ? b.title : short;
    const h = hash(b.title);
    let bg = spineColor(b.title);
    if (bg === prev) bg = spineColor(`${b.title}.`);
    prev = bg;
    const size = t.length <= 24 ? 21 : t.length <= 30 ? 19 : t.length <= 36 ? 17 : 16;
    const lent = b.loan?.to ? '<em>Emprestado</em>' : '';
    return `<a class="flat ${b.id === focusId ? 'glow' : ''}" href="#/livro/${b.id}" style="width:${lent ? 96 : 95 - (h % 5) * 2.4}%;margin-left:${lent ? 0 : (h % 3) * 1.8}%;min-height:${48 + (h % 3) * 4}px;font-size:${size}px;background-color:${bg};color:${inkOn(bg)}"><span>${esc(t)}</span>${lent}</a>`;
  }).join('');
}

// ---------- a estante inteira ----------
/** Os livros de cada sítio da estante, pela ordem em que estão: "prateleira|armário" → lista. */
export function byCell(bc, books) {
  const m = new Map();
  const grid = isGrid(bc) || isModular(bc);
  for (const b of books) {
    if (!b.loc?.shelf) continue;
    const k = `${+b.loc.shelf}|${grid ? +b.loc.col || 1 : 1}`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(b);
  }
  for (const l of m.values()) l.sort((a, b) => (a.loc.pos || 999) - (b.loc.pos || 999) || a.title.localeCompare(b.title, 'pt'));
  return m;
}

/** Sítios da estante, armário a armário e de cima para baixo. */
export function cellsOf(bc) {
  const out = [];
  if (isModular(bc)) bc.modules.forEach((m, i) => { for (let r = 1; r <= m.s; r++) out.push([r, i + 1]); });
  else if (isGrid(bc)) for (let r = 1; r <= bc.shelves; r++) { for (let c = 1; c <= bc.cols; c++) if (cubeExists(bc, r, c)) out.push([r, c]); }
  else for (let r = 1; r <= bc.shelves; r++) out.push([r, 1]);
  return out;
}

/** Desenho da estante, com o número verdadeiro de livros em cada sítio. `sel` = [prateleira, armário]. */
export function casePicture(bc, cells, { sel = null, mini = false, focusId = null } = {}) {
  const W = mini ? 92 : 366, gap = mini ? 3 : 7, pad = mini ? 2 : 3;
  const mods = isModular(bc) ? bc.modules : null;
  const cols = mods ? mods.length : isGrid(bc) ? bc.cols : 1;
  const rows = mods ? Math.max(...mods.map((m) => m.s + (m.d || 0) * 0.5)) : bc.shelves;
  const cw = (W - gap * (cols + 1)) / cols;
  const ideal = mini ? 116 / rows - gap : 463 / rows - gap;
  const rh = Math.max(mini ? 6 : 34, Math.min(ideal, mini ? 34 : cols > 3 ? cw * 1.05 : 150));
  const H = rows * (rh + gap) + gap;
  const place = cellsOf(bc);
  // Um sítio que já não existe no desenho mas ainda tem livros continua a ver-se
  for (const k of cells.keys()) { const [r, c] = k.split('|').map(Number); if (r <= rows && c <= cols && !place.some((p) => p[0] === r && p[1] === c)) place.push([r, c]); }
  const f = (n) => n.toFixed(1);
  let frame = '', holes = '', marks = '';
  const spines = new Map();
  const spots = [];
  const slots = place.map(([r, c]) => ({ r, c, h: rh, y: gap + (r - 1) * (rh + gap) }));
  if (mods) mods.forEach((m, i) => {
    const total = m.s + (m.d || 0) * 0.5, unit = (H - gap) / total - gap;
    slots.filter((s) => s.c === i + 1).forEach((s) => { s.h = unit; s.y = gap + (s.r - 1) * (unit + gap); });
    const top = gap + m.s * (unit + gap), dh = m.d ? (H - top) / m.d : 0;
    for (let d = 0; d < (m.d || 0); d++) {
      const x = gap + i * (cw + gap);
      frame += `<rect x="${f(x - gap)}" y="${f(top + d * dh - gap)}" width="${f(cw + gap * 2)}" height="${f(dh + gap)}" fill="#fff"/>`;
      holes += `<rect x="${f(x)}" y="${f(top + d * dh)}" width="${f(cw)}" height="${f(Math.max(1, dh - gap))}" fill="#F4F6F2" stroke="#D5DDD2"/><rect x="${f(x + cw * 0.38)}" y="${f(top + d * dh + (dh - gap) / 2 - 1)}" width="${f(cw * 0.24)}" height="2" fill="#A9B8AB"/>`;
    }
  });
  for (const { r, c, y, h } of slots) {
    const x = gap + (c - 1) * (cw + gap);
    const on = sel && sel[0] === r && sel[1] === c;
    frame += `<rect x="${f(x - gap)}" y="${f(y - gap)}" width="${f(cw + gap * 2)}" height="${f(h + gap * 2)}" fill="#fff"/>`;
    holes += `<rect x="${f(x)}" y="${f(y)}" width="${f(cw)}" height="${f(h)}" fill="${on ? '#FFD67A' : '#E9DCC4'}"/>`;
    const list = cells.get(`${r}|${c}`) || [];
    const step = Math.min(mini ? 2 : cols === 1 ? 9 : 5.2, (cw - pad * 2) / Math.max(1, list.length)), bw = Math.max(step - 0.5, step * 0.72);
    list.forEach((b, i) => {
      const bh = h * (0.56 + (hash(b.title) % 26) / 100), bx = x + pad + i * step;
      if (b.id === focusId) {
        const fw = Math.max(bw, mini ? 3 : 7), fx = Math.min(Math.max(bx + bw / 2 - fw / 2, x), x + cw - fw);
        marks += `<rect x="${f(fx)}" y="${f(y + h * 0.06)}" width="${f(fw)}" height="${f(h * 0.94)}" fill="#8A4B16" stroke="#fff" stroke-width="${mini ? 0.6 : 1.5}"/>`;
        return;
      }
      const col = spineColor(b.title);
      spines.set(col, `${spines.get(col) || ''}M${f(bx)} ${f(y + h - bh)}h${bw.toFixed(2)}v${f(bh)}h-${bw.toFixed(2)}z`);
    });
    if (on && !mini) marks = `<rect x="${f(x - 2)}" y="${f(y - 2)}" width="${f(cw + 4)}" height="${f(h + 4)}" fill="none" stroke="#8A4B16" stroke-width="4"/>${marks}`;
    spots.push({ r, c, n: list.length, x: (x / W) * 100, y: (y / H) * 100, w: (cw / W) * 100, h: (h / H) * 100 });
  }
  const svg = `<svg aria-hidden="true" viewBox="0 0 ${W} ${f(H)}">${frame}${holes}${[...spines].map(([c, d]) => `<path d="${d}" fill="${c}"/>`).join('')}${marks}</svg>`;
  return { svg, spots };
}
