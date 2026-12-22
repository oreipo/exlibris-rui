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
  el.querySelector('[data-guide]')?.addEventListener('click', () => {
    const html = guideHtml(room, plan, get);
    const name = `guia-arrumacao-${room.name.toLowerCase()}.html`;
    const file = new File([html], name, { type: 'text/html' });
    if (navigator.canShare?.({ files: [file] })) navigator.share({ files: [file], title: name }).catch(() => {});
    else download(name, html, 'text/html');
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
    <button class="btn gold block" data-guide>${icon('book', 18)} Guia para arrumar, em persa</button>
    <div class="row"><button class="btn light" data-csv>${icon('list', 18)} Lista (Excel)</button><button class="btn" data-apply>Aplicar na app</button></div>`;
}

// Guia em persa (para quem arruma), estante a estante, com os títulos como estão nas lombadas
const fa = (n) => Number(n).toLocaleString('fa-IR');
function guideHtml(room, plan, get) {
  const e = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cases = plan.cases.filter((c) => c.sections.some((s) => s.ids.length));
  return `<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>راهنمای چیدن کتاب‌ها · ${e(room.name)}</title>
<style>
body{font-family:Tahoma,"Vazirmatn","Noto Naskh Arabic",system-ui,sans-serif;background:#F6F2EA;color:#141B33;margin:0;padding:20px;line-height:1.8;font-size:17px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:21px;margin:0}.place{direction:ltr;display:inline-block;background:#EDBE63;border-radius:999px;padding:2px 14px;font-weight:700;font-family:system-ui,sans-serif}
.how{background:#fff;border-radius:14px;padding:12px 16px;margin:14px 0 20px}
.case{background:#fff;border-radius:16px;padding:16px;margin-bottom:18px;break-before:page}
.case .name{direction:ltr;text-align:right;font-family:system-ui,sans-serif;color:#5E6475;font-size:15px}
.sec{margin:14px 0 6px;padding-top:8px;border-top:2px solid #EDE7DA;font-weight:700}
.sec small{direction:ltr;unicode-bidi:isolate;color:#8D92A0;font-weight:400;font-family:system-ui,sans-serif;margin-right:6px}
ol{margin:0;padding:0;list-style:none}
li{display:flex;gap:10px;align-items:baseline;padding:6px 0;border-bottom:1px solid #F0EBE1}
li .n{min-width:2.2em;color:#946010;font-weight:700}
li .box{width:18px;height:18px;border:2px solid #141B33;border-radius:4px;flex:none;align-self:center}
li .t{direction:ltr;unicode-bidi:isolate;text-align:left;flex:1;font-family:system-ui,sans-serif}
li .t b{display:block}li .t span{color:#5E6475;font-size:14px}
@media print{body{background:#fff}.case,.how{box-shadow:none;border:1px solid #ddd}}
</style></head><body>
<h1>راهنمای چیدن کتاب‌ها</h1>
<p><span class="place">${e(room.name)}</span></p>
<div class="how">
<p>برای هر قفسه، کتاب‌های فهرست را <b>به همین ترتیب</b> بچینید.</p>
<p>از <b>ردیف بالا</b> و از <b>سمت چپ</b> شروع کنید. وقتی ردیف پر شد، به ردیف پایین‌تر بروید.</p>
<p>هر کتاب را که گذاشتید، در مربع کنار آن علامت بزنید.</p>
<p>اگر کتابی را پیدا نکردید، آن را خالی بگذارید و ادامه دهید.</p>
</div>
${cases.map((c, ci) => {
  let n = 0;
  return `<div class="case"><h2>قفسه‌ی ${fa(ci + 1)} از ${fa(cases.length)}</h2><p class="name">${e(c.name)}</p>
  ${c.sections.filter((s) => s.ids.length).map((s, si) => `<p class="sec">بخش ${fa(si + 1)} <small>${e(s.name)}</small></p><ol>${s.ids.map((id) => { const b = get(id); if (!b) return ''; n += 1; const r = b.read || {}; return `<li><span class="n">${fa(n)}</span><span class="box"></span><span class="t"><b>${e(r.title || b.title)}</b><span>${e(r.author || (b.authors || []).join(', '))}</span></span></li>`; }).join('')}</ol>`).join('')}
  </div>`;
}).join('')}
</body></html>`;
}
