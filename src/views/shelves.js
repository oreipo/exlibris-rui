import { library, getHouse, saveHouse, getBook, newId } from '../db.js';
import { esc, icon, cover, authorLine, sheet, toast, confirmSheet } from '../ui.js';
import { spineColor } from '../books.js';

let state = { room: null, caseIdx: 0, shelf: null };

function hash(s) { let h = 0; for (const c of s || '') h = (h * 33 + c.charCodeAt(0)) >>> 0; return h; }

export function renderShelves(el, focusId) {
  const house = getHouse();
  const books = library();
  const focus = focusId ? getBook(focusId) : null;
  if (focus?.loc?.room) {
    const r = house.rooms.find((x) => x.id === focus.loc.room);
    state.room = focus.loc.room;
    state.caseIdx = Math.max(0, r?.cases.findIndex((c) => c.id === focus.loc.case) ?? 0);
    state.shelf = +focus.loc.shelf || null;
  }
  const room = house.rooms.find((r) => r.id === state.room) || house.rooms[0];
  if (room) state.room = room.id;
  if (room && state.caseIdx >= room.cases.length) state.caseIdx = 0;
  const bc = room?.cases[state.caseIdx];
  const inCase = bc ? books.filter((b) => b.loc?.room === room.id && b.loc?.case === bc.id) : [];
  const noPlace = books.filter((b) => !b.loc?.room).length;
  const roomCount = (r) => books.filter((b) => b.loc?.room === r.id).length;

  const shelfBooks = (n) => inCase.filter((b) => +b.loc.shelf === n).sort((a, b) => (a.loc.pos || 999) - (b.loc.pos || 999) || a.title.localeCompare(b.title, 'pt'));

  // Prateleira aberta por omissão: a primeira com livros
  if (bc && (!state.shelf || state.shelf > bc.shelves)) {
    state.shelf = Array.from({ length: bc.shelves }, (_, i) => i + 1).find((n) => shelfBooks(n).length) || 1;
  }
  const step = (n, label, value) => `<div class="step"><span class="step-n">${n}</span><span class="step-l">${label}</span>${value ? `<b>${esc(value)}</b>` : ''}</div>`;

  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar">
      <div><h1 class="title-xl">Estantes</h1><p class="hint" style="margin-top:6px">Onde está cada livro lá em casa.</p></div>
      <button class="icon-btn" aria-label="Organizar divisões e estantes" data-manage>${icon('gear', 20)}</button>
    </div>
    ${focus ? `<div class="notice">${icon('pin', 18)}<span><b>${esc(focus.title)}</b> está a brilhar na prateleira ${esc(focus.loc?.shelf || '?')}${focus.loc?.pos ? `, ${focus.loc.pos}.º a contar da esquerda` : ''}.</span></div>` : ''}

    <div class="path card">
      <div>
        ${step(1, 'Divisão')}
        <div class="chips" role="group" aria-label="Divisões" style="margin-top:8px">
          ${house.rooms.map((r) => `<button class="pill ${r.id === room?.id ? 'on' : ''}" data-room="${r.id}">${esc(r.name)} <span style="opacity:.65;font-weight:500">${roomCount(r)}</span></button>`).join('')}
        </div>
      </div>
      ${room ? `<div>
        ${step(2, 'Estante')}
        <div class="chips" role="group" aria-label="Estantes" style="margin-top:8px">
          ${room.cases.map((c, i) => `<button class="pill ${i === state.caseIdx ? 'on' : ''}" data-case="${i}">${esc(c.name)}${c.note ? ` <span style="opacity:.65;font-weight:500">· ${esc(c.note)}</span>` : ''}</button>`).join('')}
        </div>
      </div>` : ''}
      ${bc ? `<div>${step(3, 'Prateleira', '')}<p class="xs muted" style="margin:4px 0 0 34px">Contadas de cima para baixo. Toca numa prateleira ou num livro.</p></div>` : ''}
    </div>

    ${bc ? `
    <div class="bookcase" aria-label="${esc(room.name)}, ${esc(bc.name)}">
      ${Array.from({ length: bc.shelves }, (_, i) => i + 1).map((n) => {
        const list = shelfBooks(n);
        return `<div class="shelf ${state.shelf === n ? 'sel' : ''}" data-shelf="${n}">
          <button class="lab" data-pick="${n}" aria-label="Prateleira ${n}, ${list.length} livros">${n}</button>
          <div class="spines">
          ${list.length ? list.map((b) => {
            const h = hash(b.title);
            return `<a href="#/livro/${b.id}" class="spine ${focus?.id === b.id ? 'glow' : ''}" style="height:${78 + (h % 16)}%;width:${24 + (h % 9)}px;background:${b.color || spineColor(b.title)}" title="${esc(b.title)}" aria-label="${esc(b.title)}"><span>${esc(b.title)}</span></a>`;
          }).join('') : '<span class="empty-shelf">vazia</span>'}
          </div>
        </div>`;
      }).join('')}
    </div>
    <div id="shelf-list"></div>
    ` : `<div class="card empty"><p class="hint">Ainda não há estantes nesta divisão.</p><button class="btn" data-manage>Criar estante</button></div>`}
    ${noPlace ? `<a class="card" href="#/livros/semsitio" style="display:flex;align-items:center;gap:12px;text-decoration:none">
      <div class="loc-ico" style="background:var(--cream);color:var(--gold-text)">${icon('pin')}</div>
      <div style="flex:1"><p style="font-weight:600">${noPlace} ${noPlace === 1 ? 'livro sem sítio' : 'livros sem sítio'}</p><p class="xs muted">Toca para lhes dar um lugar</p></div>${icon('next', 18)}</a>` : ''}
  `;

  const listEl = el.querySelector('#shelf-list');
  const drawList = () => {
    if (!listEl) return;
    const list = shelfBooks(state.shelf);
    listEl.innerHTML = `<p class="eyebrow" style="margin-bottom:4px">${esc(room.name)} › ${esc(bc.name)}</p>
      <div class="section-h" style="margin-bottom:12px"><h2>Prateleira ${state.shelf} · ${list.length} ${list.length === 1 ? 'livro' : 'livros'}</h2></div>
      ${list.length ? `<div class="card flush book-list">${list.map((b) => `
        <a class="book-row" href="#/livro/${b.id}" style="${focus?.id === b.id ? 'background:#FBF1DC' : ''}">
          ${cover(b, 30, 44)}
          <div class="grow"><span class="t" style="font-size:14px">${esc(b.title)}</span><span class="m">${esc(authorLine(b))}${b.loc.pos ? ` · ${b.loc.pos}.º a contar da esquerda` : ''}</span></div>
          ${b.loan?.to ? `<span class="badge">Com ${esc(b.loan.to)}</span>` : ''}
        </a>`).join('')}</div>` : '<div class="card"><p class="hint">Prateleira vazia. Na câmara, escolhe esta prateleira e fotografa os livros: ficam logo aqui.</p></div>'}`;
  };
  drawList();
  if (focus && state.shelf) setTimeout(() => el.querySelector('.spine.glow')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }), 120);

  el.querySelectorAll('[data-room]').forEach((x) => x.onclick = () => { state = { room: x.dataset.room, caseIdx: 0, shelf: null }; location.hash = '#/estantes'; renderShelves(el); });
  el.querySelectorAll('[data-case]').forEach((x) => x.onclick = () => { state.caseIdx = +x.dataset.case; state.shelf = null; if (focusId) location.hash = '#/estantes'; renderShelves(el); });
  el.querySelectorAll('.shelf').forEach((x) => x.addEventListener('click', (e) => {
    if (e.target.closest('a.spine')) return;
    state.shelf = +x.dataset.shelf;
    el.querySelectorAll('.shelf').forEach((s) => s.classList.toggle('sel', s === x));
    drawList();
    listEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  el.querySelectorAll('[data-manage]').forEach((x) => x.onclick = () => manageSheet(() => renderShelves(el)));
}

function manageSheet(after) {
  const house = getHouse();
  const draw = (el, close) => {
    el.innerHTML = `<span class="grip"></span>
      <h2 class="title-l">Divisões e estantes</h2>
      <p class="hint">Cada livro fica numa divisão › estante › prateleira. As prateleiras contam-se de cima para baixo.</p>
      ${house.rooms.map((r) => `
        <div class="card" style="display:flex;flex-direction:column;gap:10px">
          <div class="section-h"><h3 style="font-size:18px">${esc(r.name)}</h3>
            <span><button class="link" data-rr="${r.id}">Mudar nome</button> · <button class="link" data-dr="${r.id}" style="color:#8C2F2B">Apagar</button></span></div>
          ${r.cases.map((c) => `
            <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:#F5F1E8">
              <div style="flex:1"><p style="font-weight:600;font-size:14px">${esc(c.name)}</p><p class="xs muted">${c.shelves} prateleiras${c.note ? ' · ' + esc(c.note) : ''}</p></div>
              <button class="pill" data-ec="${r.id}|${c.id}">Editar</button>
            </div>`).join('')}
          <button class="btn light" data-ac="${r.id}">${icon('plus', 18)} Nova estante</button>
        </div>`).join('')}
      <button class="btn" data-ar>${icon('plus', 18)} Nova divisão</button>
      <button class="btn light" data-close>Feito</button>`;
    const save = async () => { await saveHouse(house); draw(el, close); };
    el.querySelector('[data-close]').onclick = () => { close(); after(); };
    el.querySelector('[data-ar]').onclick = async () => {
      const name = prompt('Nome da divisão (ex.: Escritório, Quarto, Sótão)');
      if (!name?.trim()) return;
      house.rooms.push({ id: newId(), name: name.trim(), cases: [{ id: newId(), name: 'Estante 1', note: '', shelves: 5 }] });
      save();
    };
    el.querySelectorAll('[data-rr]').forEach((x) => x.onclick = () => {
      const r = house.rooms.find((y) => y.id === x.dataset.rr);
      const name = prompt('Novo nome', r.name);
      if (name?.trim()) { r.name = name.trim(); save(); }
    });
    el.querySelectorAll('[data-dr]').forEach((x) => x.onclick = async () => {
      const r = house.rooms.find((y) => y.id === x.dataset.dr);
      const n = library().filter((b) => b.loc?.room === r.id).length;
      if (house.rooms.length === 1) return toast('Tem de haver pelo menos uma divisão.');
      if (n) return toast(`Ainda há ${n} livros em ${r.name}. Muda-os primeiro.`);
      if (await confirmSheet(`Apagar ${r.name}?`, 'A divisão e as suas estantes desaparecem.', 'Apagar', true)) {
        house.rooms = house.rooms.filter((y) => y !== r); save();
      }
    });
    el.querySelectorAll('[data-ac]').forEach((x) => x.onclick = () => {
      const r = house.rooms.find((y) => y.id === x.dataset.ac);
      const n = prompt('Quantas prateleiras tem esta estante?', '5');
      if (!n) return;
      r.cases.push({ id: newId(), name: `Estante ${r.cases.length + 1}`, note: '', shelves: Math.max(1, Math.min(20, +n || 5)) });
      save();
    });
    el.querySelectorAll('[data-ec]').forEach((x) => x.onclick = () => {
      const [rid, cid] = x.dataset.ec.split('|');
      const r = house.rooms.find((y) => y.id === rid);
      const c = r.cases.find((y) => y.id === cid);
      sheet(`<h2 class="title-l">Editar estante</h2>
        <div class="field"><label for="c-n">Nome</label><input id="c-n" value="${esc(c.name)}"></div>
        <div class="field"><label for="c-o">Nota (ex.: junto à janela)</label><input id="c-o" value="${esc(c.note || '')}"></div>
        <div class="field"><label for="c-s">Número de prateleiras</label><input id="c-s" type="number" inputmode="numeric" min="1" max="20" value="${c.shelves}"></div>
        <div class="row"><button class="btn danger" data-del>Apagar</button><button class="btn" data-ok>Guardar</button></div>`,
      (e2, close2) => {
        e2.querySelector('[data-ok]').onclick = () => {
          c.name = e2.querySelector('#c-n').value.trim() || c.name;
          c.note = e2.querySelector('#c-o').value.trim();
          c.shelves = Math.max(1, Math.min(20, +e2.querySelector('#c-s').value || c.shelves));
          close2(); save();
        };
        e2.querySelector('[data-del]').onclick = () => {
          const n = library().filter((b) => b.loc?.case === c.id).length;
          if (n) return toast(`Ainda há ${n} livros nesta estante. Muda-os primeiro.`);
          if (r.cases.length === 1) return toast('Uma divisão precisa de pelo menos uma estante.');
          r.cases = r.cases.filter((y) => y !== c); close2(); save();
        };
      });
    });
  };
  sheet('', draw);
}
