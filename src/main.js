import './style.css';
import { loadAll, loadMeta, onChange, getSettings, getHouse } from './db.js';
import { icon } from './ui.js';
import { renderLibrary, renderBookList, renderSearch } from './views/library.js';
import { renderBook, coverTrip, resumeCoverTrip } from './views/book.js';
import { renderShelves, renderShelf } from './views/shelves.js';
import { renderAdd, renderReview, leaveAdd } from './views/add.js';
import { renderDiscover } from './views/discover.js';
import { renderOrders } from './views/orders.js';
import { loadDemo, hasDemo, clearDemo } from './demo.js';
import { queueEnrich, needsEnrich } from './enrich.js';
import { hasAI } from './ai.js';
import { isPortuguese } from './lang.js';
import { library } from './db.js';
import { renderLists, renderSettings } from './views/lists.js';
import { renderSplash } from './views/splash.js';
import { renderNewBook, leaveNewBook } from './views/newbook.js';
import { renderNotesImport } from './views/notesimport.js';
import { adoptLooseQuotes } from './notesquotes.js';
import { renderCitations } from './views/citations.js';
import { renderThemes, renderLangs } from './views/themes.js';
import { renderIdeas } from './views/ideas.js';
import { renderSurvey } from './views/survey.js';
import { renderArrange } from './views/arrange.js';
import { run as runSurvey, ensurePlaces, retryCovers, mergeDuplicates } from './survey.js';
import { autoOn, syncOrders, connect } from './autoorders.js';
import { syncLists } from './lists.js';
import { loadPending, syncSummaries } from './summaries.js';
import { syncCovers } from './covers.js';
import { toast } from './ui.js';

const app = document.getElementById('app');

const routes = [
  [/^\/?$/, renderLibrary, 'biblioteca'],
  [/^\/biblioteca$/, renderLibrary, 'biblioteca'],
  [/^\/livros\/(\w+)(?:\/(.+))?$/, renderBookList, 'biblioteca'],
  [/^\/livro\/([\w-]+)$/, renderBook, 'biblioteca'],
  [/^\/estantes(?:\/(.+))?$/, renderShelves, 'estantes'],
  [/^\/prateleira\/([^/]+)\/(\d+)\/(\d+)(?:\/(.+))?$/, renderShelf, 'estantes'],
  [/^\/procurar$/, renderSearch, 'biblioteca'],
  [/^\/adicionar$/, renderAdd, null],
  [/^\/novo$/, renderNewBook, null],
  [/^\/rever$/, renderReview, null],
  [/^\/descobrir$/, renderDiscover, 'descobrir'],
  [/^\/listas$/, renderLists, 'listas'],
  [/^\/encomendas$/, renderOrders, 'listas'],
  [/^\/definicoes$/, renderSettings, null],
  [/^\/ideias$/, renderIdeas, 'listas'],
  [/^\/citacoes$/, renderCitations, 'citacoes'],
  [/^\/citacoes\/notas$/, renderNotesImport, 'citacoes'],
  [/^\/temas$/, (el) => renderThemes(el, 'temas'), 'biblioteca'],
  [/^\/explorar(?:\/(temas|autores|linguas))?$/, (el, k) => (k === 'linguas' ? renderLangs(el) : renderThemes(el, k || 'temas')), 'biblioteca'],
  [/^\/levantamento$/, renderSurvey, null],
  [/^\/arrumar$/, renderArrange, null],
  [/^\/abertura(?:\/(\w+))?$/, renderSplash, null],
  [/^\/ligar\?u=(.+)$/, (el, u) => { el.className = 'screen'; el.innerHTML = '<p class="muted">A ligar as encomendas automáticas…</p>'; connect(u).then(() => location.replace('#/encomendas')); }, null],
  [/^\/exemplo$/, (el) => { el.className = 'screen'; el.innerHTML = '<p class="muted">A carregar exemplos…</p>'; (hasDemo() ? Promise.resolve() : loadDemo()).then(() => location.replace('#/biblioteca')); }, null],
];

let current = null;
const trail = []; // ecrãs por onde se passou, com a altura a que se estava: ao voltar, fica-se no mesmo sítio
try { history.scrollRestoration = 'manual'; } catch { /* */ }

function tabbar(active) {
  const t = (id, label, ic) => `<a href="#/${id}" class="tab ${active === id ? 'on' : ''}" ${active === id ? 'aria-current="page"' : ''}>${icon(ic, 25)}<span>${label}</span></a>`;
  return `<nav class="tabbar" aria-label="Separadores">
    ${t('biblioteca', 'Biblioteca', 'books')}
    ${t('estantes', 'Estantes', 'shelves')}
    <a href="#/novo" class="tab cam" aria-label="Livro novo"><span class="cam-btn">${icon('plus', 30)}</span></a>
    ${t('descobrir', 'Descobrir', 'compass')}
    ${t('citacoes', 'Citações', 'quote')}
  </nav>`;
}

export function route() {
  const path = decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
  if (!/^\/(abertura|ligar|exemplo|adicionar|rever)/.test(path)) { try { localStorage.setItem('exl-last', JSON.stringify({ hash: location.hash, at: Date.now() })); } catch { /* */ } }
  if (!path.startsWith('/adicionar') && !path.startsWith('/rever')) leaveAdd();
  if (!path.startsWith('/novo')) leaveNewBook();
  for (const [re, view, tab] of routes) {
    const m = path.match(re);
    if (m) {
      const same = current?.path === path;
      current = { path, view, tab, params: m.slice(1) };
      let scroll = 0;
      if (same) scroll = window.scrollY;
      else {
        if (trail.length) trail[trail.length - 1].y = window.scrollY;
        const back = trail[trail.length - 2];
        if (back?.path === path) { trail.pop(); scroll = back.y; } else { trail.push({ path, y: 0 }); if (trail.length > 40) trail.shift(); }
      }
      app.innerHTML = '';
      const screen = document.createElement('div');
      if (same) screen.dataset.refresh = '1'; // redesenho do mesmo ecrã: sem animação de entrada
      app.appendChild(screen);
      try {
        view(screen, ...current.params);
      } catch (err) {
        // Um ecrã que falha não pode prender a app: esquecer o último ecrã e ir para a biblioteca
        console.error(err);
        try { localStorage.removeItem('exl-last'); } catch { /* */ }
        if (path !== '/biblioteca') { location.replace('#/biblioteca'); return; }
      }
      if (tab) app.insertAdjacentHTML('beforeend', tabbar(tab));
      window.scrollTo(0, scroll);
      return;
    }
  }
  location.hash = '#/biblioteca';
}

/** Volta a desenhar o ecrã atual (ex.: depois de guardar). */
export function refresh() {
  if (!current || current.view.live === false) return;
  route();
}

async function start() {
  await Promise.all([loadAll(), loadMeta()]);
  // Fórum, Casa e Carapinha, com as 8 estantes, existem sempre (sem mexer no que já lá está)
  await ensurePlaces();
  if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
  window.addEventListener('hashchange', route);
  window.addEventListener('exl-redraw', refresh);
  // Redesenhar quando os dados mudam, mas sem tremer: esperar que as mudanças acalmem
  // (com 1000+ livros, a IA e as capas gravam muitas vezes seguidas) e nunca enquanto se mexe no ecrã.
  let timer = null, firstAt = 0, touchedAt = 0;
  ['scroll', 'touchstart', 'touchmove', 'pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { touchedAt = Date.now(); }, { passive: true }));
  const later = () => {
    // Se as gravações nunca param (capas e resumos em segundo plano), não adiar para sempre:
    // passados 12 s, o redesenho já marcado deixa de ser empurrado
    if (timer && firstAt && Date.now() - firstAt > 12000) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const typing = document.activeElement?.matches?.('input, textarea, select');
      if (Date.now() - touchedAt < 2500 || typing) { later(); return; }
      firstAt = 0; refresh();
    }, 900);
  };
  onChange(() => { if (!firstAt) firstAt = Date.now(); later(); });
  // Dados de exemplo antigos: atualizar para a estante de cubos
  if (hasDemo() && getHouse().rooms.some((r) => r.cases.some((c) => c.id === 'demo-sala-1' && !c.cols))) await loadDemo();
  if (location.hash.startsWith('#/exemplo')) {
    if (!hasDemo()) await loadDemo();
    location.replace('#/biblioteca');
  }
  // Ao abrir: mostrar sempre a abertura com a dedicatória e uma foto nova
  // (exceto se o telemóvel fechou a app enquanto se foi ao Google buscar uma capa: volta-se logo ao livro)
  const trip = coverTrip();
  if (trip) {
    location.replace(`#/livro/${trip}`);
    setTimeout(resumeCoverTrip, 400);
  } else if (!location.hash.startsWith('#/ligar') && !location.hash.includes('abertura')) {
    // Depois da abertura vai sempre para a Biblioteca (pedido do Vasco)
    const resume = '#/biblioteca';
    try { sessionStorage.setItem('exl-resume', resume); } catch { /* */ }
    location.replace('#/abertura');
  }
  route();
  // Voltar à app depois de a fechar (ficou em segundo plano): abertura outra vez e depois a Biblioteca.
  // Só se esteve fora mais de 2 minutos, para não interromper quem foi à câmara, às fotos ou à partilha,
  // e nunca a meio de adicionar livros ou com uma janela aberta (pode haver texto por guardar).
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    const away = hiddenAt && Date.now() - hiddenAt > 2 * 60 * 1000;
    hiddenAt = 0;
    const busy = /^#\/(adicionar|rever|abertura|levantamento|novo)/.test(location.hash) || document.querySelector('.sheet, .sheet-wrap, dialog[open]');
    if (away && !busy) {
      try { sessionStorage.setItem('exl-resume', '#/biblioteca'); } catch { /* */ }
      location.hash = '#/abertura';
    }
  });
  // Encomendas automáticas: ao abrir, de 30 em 30 minutos, e ao voltar à app
  if (autoOn()) syncOrders({ quiet: false });
  setInterval(() => syncOrders({ quiet: false }), 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - (getSettings().ordersSyncedAt || 0) > 10 * 60 * 1000) syncOrders({ quiet: false });
  });
  // Fotos do levantamento que ficaram por ler
  runSurvey();
  // Listas de livros feitas a partir das fotos, publicadas no site
  const ready = loadPending().then(() => syncLists()).then(() => syncSummaries()).then(() => syncCovers());
  // Livros de exemplo: saem sozinhos (Vasco, 27 dez: «Retira os livros de exemplo»; repetiam títulos, ex.: O Velho e o Mar)
  ready.then(async () => {
    if (hasDemo() && !location.hash.startsWith('#/exemplo')) { await clearDemo(); toast('Tirei os livros de exemplo: agora só ficam os do Rui', 4000); }
  }).catch(() => {});
  ready.then(() => mergeDuplicates()).then(async (n) => { await adoptLooseQuotes().catch(() => 0); return n; }).then((n) => { if (n) toast(`Juntei ${n} livros que estavam repetidos`, 4000); setTimeout(retryCovers, 20000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { syncLists().then(syncSummaries).then(syncCovers); checkUpdate(); } });
  setTimeout(checkUpdate, 4000);
  // Resumos que ficaram noutra língua: procurar versão em português
  // Com chave de IA: todos os livros que ainda não têm resumo e temas feitos pela IA (também os que já cá estavam)
  if (hasAI()) ready.catch(() => {}).then(() => setTimeout(() => queueEnrich(library().filter(needsEnrich).map((b) => b.id)), 8000));
  else queueEnrich(library().filter((b) => b.summary && b.summarySource !== 'ia' && !isPortuguese(b.summary)).map((b) => b.id));
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

// O iPhone não recarrega uma app do ecrã principal ao voltar a ela: ver se há versão nova e recarregar
export function appVersion() { return (document.querySelector('script[type="module"][src*="assets/index-"]')?.getAttribute('src') || '').match(/index-([\w-]+)\.js/)?.[1] || 'dev'; }
let checking = false;
async function checkUpdate() {
  if (checking || !import.meta.env.PROD) return;
  checking = true;
  try {
    const html = await (await fetch(`./index.html?v=${Date.now()}`, { cache: 'no-store' })).text();
    const latest = html.match(/assets\/index-([\w-]+)\.js/)?.[1];
    const busy = /^#\/(adicionar|rever|levantamento|citacoes\/notas|novo)/.test(location.hash) || document.querySelector('.sheet');
    if (latest && latest !== appVersion() && !busy) {
      try { sessionStorage.setItem('exl-resume', '#/biblioteca'); } catch { /* */ }
      location.reload();
    }
  } catch { /* sem rede */ }
  checking = false;
}

start();
