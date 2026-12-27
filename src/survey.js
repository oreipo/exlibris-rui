// Levantamento: fotografar todas as estantes de uma vez. As fotos ficam numa fila guardada
// no aparelho (sobrevive a fechar a app) e são lidas uma a uma pela IA; os livros entram
// logo na biblioteca, com o local e a estante onde foram fotografados.
import { createStore, get, set } from 'idb-keyval';
import { allBooks, saveBook, deleteBook, getHouse, saveHouse, library } from './db.js';
import { hasAI, readSpines } from './ai.js';
import { byTitleAuthor, sameBook, spineColor } from './books.js';
import { queueEnrich } from './enrich.js';

// Locais e estantes do Rui (pedido do Vasco, 22 dez)
export const SURVEY_PLACES = [
  { id: 'forum', name: 'Fórum', cases: [['forum-escritorio', 'Estante escritório RM'], ['forum-entrada', 'Estante entrada escritório RM']] },
  { id: 'casa', name: 'Casa', cases: [['casa-escritorio', 'Estante do escritório', { shelves: 6, cols: 5, note: '', missing: ['4.1', '4.2', '5.1', '5.2', '6.1', '6.2'] }], ['casa-corredor', 'Estante do corredor', { shelves: 7, cols: 3, note: '', modules: [{ s: 7 }, { s: 4, d: 6 }, { s: 7 }] }]] },
  { id: 'carapinha', name: 'Carapinha', cases: [['carapinha-entrada', 'Estante da entrada', { shelves: 2, cols: 2, note: '', modules: [{ s: 2 }, { s: 2 }] }], ['carapinha-corredor', 'Estante do corredor', { shelves: 7, cols: 3, note: '', modules: [{ s: 7 }, { s: 7 }, { s: 7 }] }], ['carapinha-quarto', 'Estante do quarto', { shelves: 6, cols: 1, note: '' }], ['carapinha-cave', 'Estante da cave']] },
];

export async function ensurePlaces() {
  const house = getHouse();
  let changed = false;
  for (const p of SURVEY_PLACES) {
    let room = house.rooms.find((r) => r.id === p.id);
    if (!room) { room = { id: p.id, name: p.name, cases: [] }; house.rooms.push(room); changed = true; }
    for (const [id, name, shape] of p.cases) {
      const cur = room.cases.find((c) => c.id === id);
      if (!cur) { room.cases.push({ id, name, note: '', shelves: 5, cols: 1, ...shape }); changed = true; }
      // Estante ainda com a forma de origem e já sabemos como é por dentro (foto de longe)
      else if (shape && (cur.cols || 1) === 1 && cur.shelves === 5) { Object.assign(cur, shape); changed = true; }
      // Forma verdadeira (cubos que não existem), se ainda não foi definida
      else if (shape?.missing && !cur.missing && cur.shelves === shape.shelves && cur.cols === shape.cols) { cur.missing = shape.missing; if (/só têm as 3 filas/.test(cur.note || '')) cur.note = ''; changed = true; }
    }
  }
  // A "Sala" vazia de origem deixa de fazer sentido; os três locais do Rui ficam à frente
  const before = house.rooms.map((r) => r.id).join();
  house.rooms = house.rooms.filter((r) => r.id !== 'sala' || library().some((b) => b.loc?.room === 'sala'));
  const order = SURVEY_PLACES.map((p) => p.id);
  house.rooms.sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 99) - (order.includes(b.id) ? order.indexOf(b.id) : 99));
  if (changed || house.rooms.map((r) => r.id).join() !== before) await saveHouse(house);
}

// ---------- fila de fotos ----------
const store = createStore('exlibris-fila', 'fila');
let queue = null;
let running = false;
const listeners = new Set();
export const stats = { done: 0, found: 0, repeated: 0, failed: 0, last: [] };

export function onSurvey(fn) { listeners.add(fn); return () => listeners.delete(fn); }
const emit = () => listeners.forEach((f) => f());

async function load() { if (!queue) queue = (await get('list', store)) || []; return queue; }
async function persist() { await set('list', queue, store); }

export async function pendingCount() { return (await load()).length; }

export async function addPhotos(items) {
  await load();
  queue.push(...items.map((x) => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), tries: 0, ...x })));
  await persist();
  emit();
  run();
}

export async function run() {
  if (running || !hasAI()) return;
  running = true;
  try {
    await load();
    while (queue.length) {
      const job = queue[0];
      try {
        await processJob(job);
        stats.done += 1;
        queue.shift();
      } catch (e) {
        job.tries += 1;
        job.error = e.message;
        if (job.tries >= 3) { stats.failed += 1; queue.shift(); }
        else { await persist(); emit(); await new Promise((r) => setTimeout(r, 8000 * job.tries)); }
      }
      await persist();
      emit();
    }
  } finally {
    running = false;
    emit();
  }
}

async function processJob(job) {
  const found = await readSpines(job.b64);
  const ids = [];
  for (const d of found) {
    if (!d.title?.trim()) continue;
    let match = null;
    try { match = (await byTitleAuthor(d.title, d.author))[0] || null; } catch { /* sem rede: fica como lido */ }
    const base = match || { title: d.title.trim(), authors: d.author ? [d.author.trim()] : [] };
    // Fotos que se sobrepõem: o mesmo livro na mesma estante só entra uma vez
    const dup = allBooks().find((b) => b.survey && b.loc?.room === job.room && b.loc?.case === job.case && sameBook(b, base));
    if (dup) { stats.repeated += 1; continue; }
    const { source, gid, olkey, published, ...rest } = base;
    const book = await saveBook({
      ...rest,
      status: 'porler',
      color: spineColor(base.title),
      loc: { room: job.room, case: job.case },
      survey: true,
      surveyAt: Date.now(),
      check: d.confidence === 'baixa' || !match,
      read: { title: d.title, author: d.author, alternatives: d.alternatives || [] },
      addedVia: 'levantamento',
    });
    ids.push(book.id);
    stats.found += 1;
    stats.last = [book.title, ...stats.last].slice(0, 6);
  }
  queueEnrich(ids);
}

// ---------- passar o levantamento para outro iPhone ----------
export function surveyExport() {
  return {
    app: 'exlibris-rui',
    kind: 'levantamento',
    version: 1,
    exportedAt: new Date().toISOString(),
    house: getHouse(),
    books: allBooks().filter((b) => b.survey && !b.demo),
  };
}

// Junta as divisões/estantes que faltam, sem apagar nada
export async function mergeHouse(other) {
  const house = getHouse();
  for (const r of other?.rooms || []) {
    let room = house.rooms.find((x) => x.id === r.id);
    if (!room) { house.rooms.push(structuredClone(r)); continue; }
    for (const c of r.cases) if (!room.cases.some((x) => x.id === c.id)) room.cases.push(structuredClone(c));
  }
  await saveHouse(house);
}

// Junta um levantamento: estantes que faltam e livros que ainda não estão nesse local
export async function importSurvey(data) {
  await ensurePlaces();
  await mergeHouse(data.house);
  const added = [];
  let repeated = 0;
  for (const raw of data.books) {
    const b = { ...raw, authors: raw.authors || (raw.author ? [raw.author] : []) };
    delete b.author;
    // Outro exemplar do mesmo livro (copy: 2, 3…) só é repetido se for esse mesmo registo
    const same = allBooks().find((x) => x.id === b.id) || allBooks().find((x) => !b.copy && !x.copy && (!x.demo && x.loc?.room === b.loc?.room && (!b.loc?.case || !x.loc?.case || x.loc.case === b.loc.case) && sameBook(x, b)));
    if (same) {
      repeated += 1;
      const next = { ...same };
      // Já cá estava sem cubo/prateleira: fica com o sítio que o levantamento traz
      if (b.loc?.shelf && !same.loc?.shelf && same.loc?.room === b.loc.room) next.loc = { ...same.loc, ...b.loc };
      // Ainda por confirmar: recebe a nota nova. O que o Rui já confirmou ou corrigiu fica como está.
      if (same.id === b.id && same.check && !same.edited && !same.siteNote) {
        next.check = !!b.check;
        next.checkNote = b.checkNote || '';
        if (b.unknown && !same.unknown) Object.assign(next, { unknown: true, ...noDetails(same) });
      }
      if (['check', 'checkNote', 'unknown'].some((k) => (next[k] || '') !== (same[k] || '')) || next.loc !== same.loc) await saveBook(next);
      continue;
    }
    const saved = await saveBook({ status: 'porler', color: spineColor(b.title), survey: true, addedVia: 'levantamento', ...b });
    added.push(saved.id);
  }
  fillDetails(added);
  return { added: added.length, repeated };
}

// Dados tirados da internet ou da IA para um título errado: limpar (o que foi escrito à mão fica)
export function noDetails(b) {
  return {
    description: '', subjects: [], isbn: '', lang: '', keywords: [], genre: '', coverTriedAt: 0,
    ...(b.coverPhoto ? {} : { cover: '', coverOptions: null, coverNone: false }),
    ...(b.themesManual ? {} : { themes: [] }),
    ...(b.summarySource === 'rui' ? {} : { summary: '', summarySource: null }),
    ...(b.quote?.source === 'rui' ? {} : { quote: undefined }),
  };
}

// Capa, ISBN, ano e editora a partir do Google Books, em segundo plano; depois resumo e temas
const n = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, '').trim();
export async function fillDetails(ids) {
  for (const id of ids) {
    const b = allBooks().find((x) => x.id === id);
    if (!b || b.unknown) continue; // sem título ainda não há nada para procurar
    if (!b.cover || !b.isbn) {
      await saveBook({ ...b, coverTriedAt: Date.now() });
      try {
        const m = (await byTitleAuthor(b.title, (b.authors || [])[0] || '')).find((r) => n(r.title).includes(n(b.title)) || n(b.title).includes(n(r.title)));
        if (m) {
          const cur = allBooks().find((x) => x.id === id);
          for (const k of [...(cur.coverNone ? [] : ['cover']), 'isbn', 'year', 'publisher', 'pages', 'description', 'subjects', 'lang']) if (!cur[k] && m[k]) cur[k] = m[k];
          if (!cur.authors?.length && m.authors?.length) cur.authors = m.authors;
          if (!cur.cover && !cur.coverNone && cur.isbn) cur.cover = await olCover(cur.isbn);
          await saveBook(cur);
        }
      } catch { /* sem rede: fica para depois */ }
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  queueEnrich(ids);
}

// Capa pelo ISBN no Open Library (só se existir mesmo)
function olCover(isbn) {
  const url = `https://covers.openlibrary.org/b/isbn/${String(isbn).replace(/[^0-9X]/gi, '')}-M.jpg?default=false`;
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i.naturalWidth > 10 ? url : ''); i.onerror = () => res(''); i.src = url; });
}

// Livros sem capa: volta a tentar ao abrir a app (o Google Books às vezes recusa por excesso de pedidos)
export function retryCovers() {
  const due = allBooks().filter((b) => !b.demo && !b.unknown && !b.cover && !b.coverOptions?.length && !b.coverNone && Date.now() - (b.coverTriedAt || 0) > 3 * 3600 * 1000).slice(0, 80);
  if (due.length) fillDetails(due.map((b) => b.id));
}

// Livros repetidos (mesmo ISBN, ou mesmo título e autor) juntam-se num só, sem perder nada:
// fica o que tem sítio na estante, e dos outros vêm resumos, citações, empréstimos e edições à mão.
const nk = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
export async function mergeDuplicates() {
  const groups = new Map();
  for (const b of allBooks()) {
    if (b.wish || b.demo || b.quotesOnly || b.copy > 1) continue; // copy: segundo exemplar a sério
    const key = `${nk(b.title)}|${nk((b.authors || [])[0])}`;
    if (!nk(b.title)) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  let merged = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    // Dois exemplares em sítios diferentes podem ser mesmo dois livros: só junta se não estiverem em estantes diferentes
    const cases = new Set(list.map((b) => b.loc?.case).filter(Boolean));
    if (cases.size > 1) continue;
    const score = (b) => (b.loc?.shelf ? 10 : 0) + (b.edited ? 5 : 0) + Object.values(b).filter((v) => v !== '' && v != null).length / 100;
    list.sort((a, b) => score(b) - score(a));
    const base = { ...list[0] };
    for (const o of list.slice(1)) {
      for (const [k, v] of Object.entries(o)) if ((base[k] === undefined || base[k] === '' || base[k] === null || (Array.isArray(base[k]) && !base[k].length)) && v !== undefined) base[k] = v;
      if (o.summarySource === 'rui' && base.summarySource !== 'rui') Object.assign(base, { summary: o.summary, summarySource: 'rui' });
      if (o.themesManual && !base.themesManual) Object.assign(base, { themes: o.themes, themesManual: true });
      const qs = [...(base.quotes || []), ...(o.quotes || []), ...(o.quote?.source === 'rui' ? [o.quote] : [])];
      base.quotes = qs.filter((q, i) => q?.text && qs.findIndex((x) => x.text === q.text) === i);
      base.loanHistory = [...(base.loanHistory || []), ...(o.loanHistory || [])];
      if (!base.loan?.to && o.loan?.to) base.loan = o.loan;
      if (o.fav) base.fav = true;
      if (o.status && o.status !== 'porler' && (!base.status || base.status === 'porler')) base.status = o.status;
      await deleteBook(o.id);
      merged += 1;
    }
    await saveBook(base);
  }
  return merged;
}
