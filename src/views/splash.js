import { nextQuote } from '../quotes.js';
// Ecrã de abertura: várias capas à escolha (Definições › Abertura).
import { getSettings, saveSettings } from '../db.js';
import { esc, icon } from '../ui.js';
import { allPhotos } from '../photos.js';

export const SPLASHES = [
  { id: 'foto', name: 'Mariscadores (fotografias)' },
  { id: 'tinta', name: 'Tinta e lombadas' },
  { id: 'exlibris', name: 'Ex libris clássico' },
  { id: 'estante', name: 'Estante à luz' },
  { id: 'livro', name: 'Livro aberto' },
  { id: 'moderno', name: 'Tipográfico' },
];


function bookIcon(color = '#FFD67A', size = 56) {
  return `<svg width="${size}" height="${Math.round(size * 0.72)}" viewBox="0 0 56 40" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M28 8C21 3 11 3 4 6v28c7-3 17-3 24 2 7-5 17-5 24-2V6c-7-3-17-3-24 2z"/><path d="M28 8v28"/></svg>`;
}

function tinta(s) {
  const bars = [[10, 150, 22], [34, 120, 16], [52, 170, 28], [82, 135, 18], [102, 185, 24], [128, 110, 14], [144, 160, 30], [176, 130, 20], [198, 175, 18], [218, 115, 26], [246, 155, 16], [264, 125, 24], [290, 180, 20], [312, 140, 28], [342, 165, 18], [362, 125, 22]];
  return `<div class="splash">
    <svg class="books-bg" viewBox="0 0 390 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#1D4435">${bars.map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="${300 - y}"/>`).join('')}</g></svg>
    <div class="rise">${bookIcon()}<p class="ex">Ex libris</p><h1>${esc(s.name)}</h1><p class="sub">Biblioteca de casa</p></div>
    <p class="ded">${esc(s.dedication)}</p>
    <p class="from">Bom Natal! · ${esc(s.from)}</p>
    <button class="btn gold" data-enter>Entrar na biblioteca ${icon('move', 18)}</button>
  </div>`;
}

function exlibris(s) {
  // Ex-libris à antiga: papel, moldura gravada e selo com a inicial
  const ini = esc((s.name || 'R')[0]);
  return `<div class="sp sp-exlibris">
    <div class="plate rise">
      <svg class="frame" viewBox="0 0 300 420" preserveAspectRatio="none" aria-hidden="true">
        <rect x="6" y="6" width="288" height="408" rx="4" fill="none" stroke="#1E3229" stroke-width="2"/>
        <rect x="14" y="14" width="272" height="392" rx="2" fill="none" stroke="#1E3229" stroke-width=".8"/>
        ${[[14, 14], [286, 14], [14, 406], [286, 406]].map(([x, y]) => `<g transform="translate(${x} ${y})"><circle r="7" fill="#F6F2EA" stroke="#1E3229" stroke-width="1"/><circle r="2.4" fill="#C98A1B"/></g>`).join('')}
      </svg>
      <p class="ex">Ex libris</p>
      <div class="seal"><span>${ini}</span></div>
      <h1>${esc(s.name)}</h1>
      <div class="rule"><span></span>${bookIcon('#C98A1B', 30)}<span></span></div>
      <p class="ded">${esc(s.dedication)}</p>
      <p class="from">Bom Natal! · ${esc(s.from)}</p>
    </div>
    <button class="btn" data-enter>Abrir a biblioteca ${icon('move', 18)}</button>
  </div>`;
}

function estante(s) {
  // Uma estante inteira, iluminada por um candeeiro quente
  const cols = ['#8C2F2B', '#24463A', '#2E5E6E', '#A65F3B', '#5B3F6B', '#C98A1B', '#3A4F7A', '#6B7A8F', '#9A4A5E', '#3F5B3A', '#7A5C1E', '#E8D9B5'];
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const shelves = [0, 1, 2, 3, 4, 5].map((r) => {
    let x = 14; const y = 40 + r * 132; const out = [];
    while (x < 376) {
      const w = 9 + Math.round(rnd() * 14); const h = 70 + Math.round(rnd() * 46);
      if (rnd() < 0.08) { out.push(`<rect x="${x}" y="${y + 118 - h + 10}" width="${h * 0.9}" height="${w}" rx="1" fill="${cols[Math.floor(rnd() * cols.length)]}"/>`); x += h * 0.9 + 3; continue; }
      out.push(`<rect x="${x}" y="${y + 118 - h}" width="${w}" height="${h}" rx="1" fill="${cols[Math.floor(rnd() * cols.length)]}"/><rect x="${x + 2}" y="${y + 118 - h + 10}" width="${w - 4}" height="2" fill="rgba(255,255,255,.25)"/>`);
      x += w + 1.5;
    }
    return `${out.join('')}<rect x="0" y="${y + 118}" width="390" height="14" fill="#C89A5C"/>`;
  }).join('');
  return `<div class="sp sp-estante">
    <svg class="shelf-art" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="390" height="844" fill="#2A1D14"/>${shelves}
      <defs><radialGradient id="lamp" cx="50%" cy="38%" r="65%"><stop offset="0" stop-color="#FFD48A" stop-opacity=".0"/><stop offset=".55" stop-color="#12281F" stop-opacity=".55"/><stop offset="1" stop-color="#12281F" stop-opacity=".92"/></radialGradient></defs>
      <rect width="390" height="844" fill="url(#lamp)"/>
    </svg>
    <div class="glass rise">
      <p class="ex">Ex libris</p>
      <h1>${esc(s.name)}</h1>
      <p class="ded">${esc(s.dedication)}</p>
      <p class="from">Bom Natal! · ${esc(s.from)}</p>
      <button class="btn gold block" data-enter>Entrar ${icon('move', 18)}</button>
    </div>
  </div>`;
}

function livro(s) {
  // Livro aberto: à esquerda o ex-libris, à direita a dedicatória manuscrita
  return `<div class="sp sp-livro">
    <div class="open-book rise">
      <div class="page left">
        <p class="ex">Ex libris</p>
        <div class="seal sm"><span>${esc((s.name || 'R')[0])}</span></div>
        <h1>${esc(s.name)}</h1>
      </div>
      <div class="page right">
        <p class="ded">${esc(s.dedication)}</p>
        <p class="from">${esc(s.from)}<br><span>Bom Natal!</span></p>
      </div>
      <div class="ribbon"></div>
    </div>
    <button class="btn gold" data-enter>Virar a página ${icon('move', 18)}</button>
  </div>`;
}

function moderno(s) {
  return `<div class="sp sp-moderno">
    <p class="top">Ex libris · Biblioteca de casa</p>
    <h1 class="rise">${esc(s.name)}<span>.</span></h1>
    <div class="bottom">
      <div class="line"></div>
      <p class="ded">${esc(s.dedication)}</p>
      <p class="from">${esc(s.from)} — Bom Natal!</p>
      <button class="btn gold" data-enter>Entrar ${icon('move', 18)}</button>
    </div>
  </div>`;
}

// Molduras da parede, em % de um quadro de 350 × 418: uma ao alto e quatro ao baixo
const FRAMES = [
  { tall: true, x: 0, y: 0, w: 150, h: 214 },
  { x: 162, y: 0, w: 188, h: 130 },
  { x: 162, y: 142, w: 188, h: 132 },
  { x: 162, y: 286, w: 188, h: 132 },
  { x: 0, y: 226, w: 150, h: 106 },
];

function foto(s) {
  // As fotografias todas, emolduradas numa parede por cima da prateleira de carvalho; por baixo, a dedicatória
  const pct = (n, of) => `${((n / of) * 100).toFixed(2)}%`;
  return `<div class="sp sp-foto">
    <div class="ph-wall">
      ${FRAMES.map((f) => `<div class="ph-frame" data-frame="${f.tall ? 'tall' : 'wide'}" style="left:${pct(f.x, 350)};top:${pct(f.y, 418)};width:${pct(f.w, 350)};height:${pct(f.h, 418)}"></div>`).join('')}
      <div class="ph-name"><p>Ex libris</p><h1>${esc(s.name)}</h1></div>
    </div>
    <div class="ledge" aria-hidden="true"></div>
    <p class="ph-credit"></p>
    <div class="ph-text rise">
      <p class="ded">${esc(s.dedication)}</p>
      <p class="from">Bom Natal! ${esc(s.from)}</p>
    </div>
    <button class="btn block" data-enter>Entrar na biblioteca</button>
  </div>`;
}

const isTall = (p) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalHeight > i.naturalWidth); i.onerror = () => ok(null); i.src = p.src; });

async function startPhotos(el) {
  const photos = await allPhotos();
  const tall = await Promise.all(photos.map(isTall));
  if (!el.isConnected || !el.querySelector('.ph-wall')) return;
  // Cada vez que se abre a app, as fotografias trocam de moldura (e, se houver mais de cinco, aparecem outras)
  let turn = 0;
  try { turn = +localStorage.getItem('exl-photo-i') || 0; localStorage.setItem('exl-photo-i', String((turn + 1) % 5040)); } catch { /* */ }
  const pools = { tall: photos.filter((_, i) => tall[i] === true), wide: photos.filter((_, i) => tall[i] === false) };
  const used = { tall: 0, wide: 0 };
  const shown = [];
  el.querySelectorAll('.ph-frame').forEach((f) => {
    const pool = pools[f.dataset.frame].length ? pools[f.dataset.frame] : pools.tall.length ? pools.tall : pools.wide;
    if (!pool.length) { f.remove(); return; }
    const p = pool[(turn + used[f.dataset.frame]++) % pool.length];
    f.innerHTML = `<img src="${esc(p.src)}" alt="">`;
    shown.push(p);
  });
  const names = [...new Set(shown.map((p) => p.credit).filter(Boolean))];
  el.querySelector('.ph-credit').textContent = names.length ? `Mariscadores, fotografias de ${names.join(' e ')}` : '';
}

const RENDER = { tinta, exlibris, estante, livro, moderno, foto };

export function renderSplash(el, style) {
  const s = getSettings();
  const id = RENDER[style] ? style : (RENDER[s.splash] ? s.splash : 'foto');
  el.className = '';
  el.innerHTML = RENDER[id](s);
  if (id === 'foto') startPhotos(el);
  el.querySelector('[data-enter]').onclick = async () => {
    await saveSettings({ seenSplash: true });
    nextQuote();
    let to = '#/biblioteca';
    try { to = sessionStorage.getItem('exl-resume') || to; sessionStorage.removeItem('exl-resume'); } catch { /* */ }
    location.hash = to;
  };
}
renderSplash.live = false;
