// Proposta de arrumação por temas, para cada local: que livros vão para que estante.
import { library, getHouse, saveMany } from '../db.js';
import { esc, icon, toast, download, authorLine, locText, confirmSheet } from '../ui.js';
import { hasAI, planShelves } from '../ai.js';
import { queueEnrich, needsEnrich } from '../enrich.js';

let roomId = null;
const plans = new Map(); // roomId -> { cases:[{id,name,sections:[{name, ids}]}] }

const surname = (b) => ((b.authors || [])[0] || '').trim().split(/\s+/).pop() || '';
const byAuthor = (a, b) => surname(a).localeCompare(surname(b), 'pt') || a.title.localeCompare(b.title, 'pt');

function counts(books, key) {
  const m = new Map();
  for (const b of books) for (const v of key(b)) if (v) m.set(v, (m.get(v) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

// Sem IA: secções = tema principal de cada livro; as pequenas juntam-se em "Vários"; enche as estantes por ordem
function planFree(books, cases) {
  const groups = new Map();
  for (const b of books) {
    const k = (b.themes || [])[0] || b.genre || 'Vários';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  const various = [];
  let sections = [];
  for (const [name, list] of groups) {
    if (list.length < 3 || name === 'Vários') various.push(...list);
    else sections.push({ name, list });
  }
  sections.sort((a, b) => b.list.length - a.list.length);
  if (various.length) sections.push({ name: 'Vários', list: various });
  return pack(sections, cases, books.length);
}

function pack(sections, cases, total) {
  const cap = Math.ceil(total / cases.length);
  const out = cases.map((c) => ({ id: c.id, name: c.name, sections: [] }));
  let i = 0; let used = 0;
  for (const s of sections) {
    if (used >= cap && i < out.length - 1) { i += 1; used = 0; }
    out[i].sections.push({ name: s.name, ids: s.list.sort(byAuthor).map((b) => b.id) });
    used += s.list.length;
  }
  return { cases: out };
}

async function planAI(room, books, cases) {
  const themes = counts(books, (b) => b.themes || []).slice(0, 120);
  const genres = counts(books, (b) => [b.genre]).slice(0, 40);
  const r = await planShelves({ place: room.name, shelves: cases.map((c) => c.name), total: books.length, themes, genres });
  const secs = r.sections.map((s) => ({ ...s, list: [] }));
  if (!secs.some((s) => s.name === 'Vários')) secs.push({ name: 'Vários', shelf: cases.length - 1, themes: [], genres: [], list: [] });
  const various = secs.find((s) => s.name === 'Vários');
  for (const b of books) {
    // Fica na secção que tem o tema principal do livro; senão, a que tiver mais temas dele; senão, o género
    const th = b.themes || [];
    let best = null; let score = 0;
    for (const s of secs) {
      let sc = 0;
      th.forEach((t, k) => { if (s.themes.includes(t)) sc += k === 0 ? 3 : 1; });
      if (b.genre && s.genres.includes(b.genre)) sc += 1;
      if (sc > score) { score = sc; best = s; }
    }
    (best || various).list.push(b);
  }
  const out = cases.map((c) => ({ id: c.id, name: c.name, sections: [] }));
  for (const s of secs) {
    if (!s.list.length) continue;
    out[Math.max(0, Math.min(cases.length - 1, s.shelf))].sections.push({ name: s.name, ids: s.list.sort(byAuthor).map((b) => b.id) });
  }
  return { cases: out };
}

export function renderArrange(el) {
  const house = getHouse();
  const withBooks = house.rooms.filter((r) => library().some((b) => b.loc?.room === r.id));
  const room = house.rooms.find((r) => r.id === roomId) || withBooks[0] || house.rooms[0];
  roomId = room?.id;
  const books = library().filter((b) => b.loc?.room === roomId);
  const noThemes = books.filter((b) => !(b.themes || []).length).length;
  const plan = plans.get(roomId);
  const get = (id) => books.find((b) => b.id === id);
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <div style="flex:1"><h1 class="title-l">Arrumar por temas</h1><p class="small muted">Uma proposta para cada local</p></div>
    </div>
    <div class="chips" role="group" aria-label="Locais">${house.rooms.map((r) => `<button class="pill ${r.id === roomId ? 'on' : ''}" data-room="${r.id}">${esc(r.name)} <span style="opacity:.65;font-weight:500">${library().filter((b) => b.loc?.room === r.id).length}</span></button>`).join('')}</div>
    ${room ? `<div class="card" style="display:flex;flex-direction:column;gap:10px">
      <p><b>${books.length} livros</b> em ${esc(room.name)}, para ${room.cases.length} ${room.cases.length === 1 ? 'estante' : 'estantes'}: ${room.cases.map((c) => esc(c.name)).join(', ')}.</p>
      ${noThemes ? `<p class="small" style="color:#8A5A0B">${noThemes} livros ainda não têm temas. ${hasAI() ? 'Os temas vão sendo feitos em segundo plano; a proposta fica melhor quando acabarem.' : 'Sem IA, esses vão para «Vários».'}</p>
        ${hasAI() ? '<button class="btn light block" data-themes>Fazer os temas que faltam</button>' : ''}` : ''}
      <button class="btn gold block" data-plan ${books.length && room.cases.length ? '' : 'disabled'}>${icon('spark', 18)} ${plan ? 'Fazer outra proposta' : 'Propor arrumação'}</button>
    </div>` : ''}
    <div id="plan">${plan ? planHtml(plan, get) : ''}</div>
  `;
  el.querySelectorAll('[data-room]').forEach((x) => x.onclick = () => { roomId = x.dataset.room; renderArrange(el); });
  el.querySelector('[data-themes]')?.addEventListener('click', () => { queueEnrich(books.filter(needsEnrich).map((b) => b.id)); toast('A fazer os temas em segundo plano'); });
  el.querySelector('[data-plan]')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'A pensar…';
    try {
      const p = hasAI() ? await planAI(room, books, room.cases) : planFree(books, room.cases);
      plans.set(roomId, p);
    } catch (err) {
      toast(`A IA falhou (${err.message}). Fiz uma proposta simples.`);
      plans.set(roomId, planFree(books, room.cases));
    }
    renderArrange(el);
  });
  el.querySelector('[data-apply]')?.addEventListener('click', async () => {
    if (!await confirmSheet('Aplicar na app?', 'Cada livro passa a estar na estante proposta. Faz isto quando os livros já estiverem arrumados assim (ou para seguires a lista na app).', 'Aplicar')) return;
    const changed = [];
    for (const c of plan.cases) {
      let pos = 0;
      for (const s of c.sections) for (const id of s.ids) {
        const b = get(id); if (!b) continue;
        pos += 1;
        b.loc = { room: roomId, case: c.id, pos, section: s.name };
        changed.push(b);
      }
    }
    await saveMany(changed);
    toast(`${changed.length} livros arrumados na app`);
  });
  el.querySelector('[data-csv]')?.addEventListener('click', () => {
    const rows = [['Estante', 'Secção', 'Ordem', 'Título', 'Autor', 'Onde está agora']];
    for (const c of plan.cases) {
      let n = 0;
      for (const s of c.sections) for (const id of s.ids) { const b = get(id); if (b) rows.push([c.name, s.name, ++n, b.title, authorLine(b), locText(b.loc)]); }
    }
    const csv = '\ufeff' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    download(`arrumacao-${room.name.toLowerCase()}.csv`, csv, 'text/csv');
  });
  el.querySelectorAll('[data-more]').forEach((x) => x.onclick = () => { x.parentElement.querySelectorAll('.hid').forEach((y) => y.classList.remove('hid')); x.remove(); });
}
renderArrange.live = false;

function planHtml(plan, get) {
  return `
    ${plan.cases.map((c) => {
      const n = c.sections.reduce((t, s) => t + s.ids.length, 0);
      return `<div class="card arr-case">
        <div class="section-h"><h2 style="font-size:19px">${esc(c.name)}</h2><span class="small muted">${n} livros</span></div>
        ${c.sections.length ? c.sections.map((s) => `
          <div class="arr-sec">
            <p class="arr-name">${esc(s.name)} <span>${s.ids.length}</span></p>
            <ol class="arr-list">${s.ids.map((id, i) => { const b = get(id); return b ? `<li class="${i >= 5 ? 'hid' : ''}"><a href="#/livro/${b.id}">${esc(b.title)}</a> <span>${esc(authorLine(b))}</span></li>` : ''; }).join('')}
            ${s.ids.length > 5 ? `<button class="link" data-more>Ver os ${s.ids.length}</button>` : ''}</ol>
          </div>`).join('') : '<p class="small muted">Fica livre.</p>'}
      </div>`;
    }).join('')}
    <div class="row"><button class="btn light" data-csv>${icon('list', 18)} Lista (Excel)</button><button class="btn" data-apply>Aplicar na app</button></div>`;
}
