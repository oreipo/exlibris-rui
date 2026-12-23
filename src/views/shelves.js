import { library, getHouse, saveHouse, getBook, newId } from '../db.js';
import { esc, icon, cover, authorLine, sheet, toast, confirmSheet, isGrid, cubeExists, isModular, cellName, modulesText, parseModules } from '../ui.js';
import { spineColor } from '../books.js';

let state = { room: null, caseIdx: 0, shelf: null, col: 1 };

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
    state.col = +focus.loc.col || 1;
  }
  const room = house.rooms.find((r) => r.id === state.room) || house.rooms[0];
  if (room) state.room = room.id;
  if (room && state.caseIdx >= room.cases.length) state.caseIdx = 0;
  const bc = room?.cases[state.caseIdx];
  const inCase = bc ? books.filter((b) => b.loc?.room === room.id && b.loc?.case === bc.id) : [];
  const noPlace = books.filter((b) => !b.loc?.room).length;
  const roomCount = (r) => books.filter((b) => b.loc?.room === r.id).length;

  const grid = isGrid(bc);
  const mod = isModular(bc);
  const unit = mod ? 'prateleira' : 'cubo';
  const shelfBooks = (n, col = state.col) => inCase.filter((b) => +b.loc.shelf === n && (!grid || (+b.loc.col || 1) === col)).sort((a, b) => (a.loc.pos || 999) - (b.loc.pos || 999) || a.title.localeCompare(b.title, 'pt'));

  // Prateleira aberta por omissão: a primeira com livros
  if (bc && (!state.shelf || state.shelf > bc.shelves || (grid && state.col > bc.cols))) {
    state.col = 1;
    if (grid) {
      const first = inCase.filter((b) => b.loc.shelf).sort((a, b) => a.loc.shelf - b.loc.shelf || (a.loc.col || 1) - (b.loc.col || 1))[0];
      state.shelf = first ? +first.loc.shelf : 1; state.col = first ? +first.loc.col || 1 : 1;
    } else state.shelf = Array.from({ length: bc.shelves }, (_, i) => i + 1).find((n) => shelfBooks(n).length) || 1;
  }
  const spineHtml = (b) => { const h = hash(b.title); return `<a href="#/livro/${b.id}" class="spine ${focus?.id === b.id ? 'glow' : ''}" style="height:${78 + (h % 16)}%;width:${24 + (h % 9)}px;background:${b.color || spineColor(b.title)}" title="${esc(b.title)}" aria-label="${esc(b.title)}"><span>${esc(b.title)}</span></a>`; };
  const step = (n, label, value) => `<div class="step"><span class="step-n">${n}</span><span class="step-l">${label}</span>${value ? `<b>${esc(value)}</b>` : ''}</div>`;

  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar">
      <div><h1 class="title-xl">Estantes</h1><p class="hint" style="margin-top:6px">Onde está cada livro lá em casa.</p></div>
      <button class="icon-btn" aria-label="Organizar divisões e estantes" data-manage>${icon('gear', 20)}</button>
    </div>
    ${focus ? `<div class="notice">${icon('pin', 18)}<span><b>${esc(focus.title)}</b> está a brilhar ${grid ? `na ${esc(cellName(bc, focus.loc?.shelf || '?', focus.loc?.col || 1).replace(/^./, (x) => x.toLowerCase()))}` : `na prateleira ${esc(focus.loc?.shelf || '?')}`}${focus.loc?.pos ? `, ${focus.loc.pos}.º a contar da esquerda` : ''}.</span></div>` : ''}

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
      ${bc ? `<div>${step(3, grid && !mod ? 'Cubo' : 'Prateleira', '')}<p class="xs muted" style="margin:4px 0 0 34px">${mod ? 'Módulos da esquerda para a direita, prateleiras de cima para baixo. Toca numa prateleira ou num livro.' : grid ? 'Filas de cima para baixo, cubos da esquerda para a direita. Toca num cubo ou num livro.' : 'Contadas de cima para baixo. Toca numa prateleira ou num livro.'}</p></div>` : ''}
    </div>

    ${bc && mod ? `
    <div class="mod-case" aria-label="${esc(room.name)}, ${esc(bc.name)}">
      ${bc.modules.map((m, i) => { const c = i + 1; return `<div class="mod" style="flex:${m.s >= 6 ? 1.15 : 1}">
        ${Array.from({ length: m.s }, (_, j) => { const r = j + 1; const list = shelfBooks(r, c); return `<button class="cube mshelf ${state.shelf === r && state.col === c ? 'sel' : ''} ${focus?.loc?.shelf == r && (focus?.loc?.col || 1) == c ? 'has-focus' : ''}" data-cell="${r}|${c}" aria-label="${esc(cellName(bc, r, c))}: ${list.length} livros">
          <span class="cube-spines">${list.slice(0, 18).map((b) => `<i style="background:${b.color || spineColor(b.title)};height:${70 + (hash(b.title) % 26)}%"></i>`).join('')}</span>
          <span class="cube-n">${list.length || ''}</span></button>`; }).join('')}
        ${Array.from({ length: m.d || 0 }, () => '<span class="drawer" aria-hidden="true"><i></i></span>').join('')}
      </div>`; }).join('')}
    </div>` : ''}
    ${bc && grid && !mod ? `
    <div class="cube-case" style="grid-template-columns:repeat(${bc.cols},minmax(0,1fr))" aria-label="${esc(room.name)}, ${esc(bc.name)}">
      ${Array.from({ length: bc.shelves * bc.cols }, (_, k) => {
        const r = Math.floor(k / bc.cols) + 1, c = (k % bc.cols) + 1;
        const list = shelfBooks(r, c);
        if (!cubeExists(bc, r, c) && !list.length) return '<span class="cube-void" aria-hidden="true"></span>';
        return `<button class="cube ${state.shelf === r && state.col === c ? 'sel' : ''} ${focus?.loc?.shelf == r && (focus?.loc?.col || 1) == c ? 'has-focus' : ''}" data-cell="${r}|${c}" aria-label="Fila ${r}, cubo ${c}: ${list.length} livros">
          <span class="cube-spines">${list.slice(0, 14).map((b) => `<i style="background:${b.color || spineColor(b.title)};height:${70 + (hash(b.title) % 26)}%"></i>`).join('')}</span>
          <span class="cube-n">${list.length || ''}</span>
        </button>`;
      }).join('')}
    </div>` : ''}
    ${bc && !grid ? `
    <div class="bookcase" aria-label="${esc(room.name)}, ${esc(bc.name)}">
      ${Array.from({ length: bc.shelves }, (_, i) => i + 1).map((n) => {
        const list = shelfBooks(n);
        return `<div class="shelf ${state.shelf === n ? 'sel' : ''}" data-shelf="${n}">
          <button class="lab" data-pick="${n}" aria-label="Prateleira ${n}, ${list.length} livros">${n}</button>
          <div class="spines">
          ${list.length ? list.map(spineHtml).join('') : '<span class="empty-shelf">vazia</span>'}
          </div>
        </div>`;
      }).join('')}
    </div>` : ''}
    ${bc && inCase.some((b) => !b.loc.shelf) ? `<a class="card" href="#/livros/estante/${bc.id}" style="display:flex;align-items:center;gap:12px;text-decoration:none">
      <div class="loc-ico">${icon('book')}</div>
      <div style="flex:1"><p style="font-weight:600">${inCase.filter((b) => !b.loc.shelf).length} livros nesta estante</p><p class="xs muted">Do levantamento ou da arrumação, ainda sem ${grid ? unit : 'prateleira'}</p></div>${icon('next', 18)}</a>` : ''}
    ${bc ? `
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
      <div class="section-h" style="margin-bottom:12px"><h2>${grid ? cellName(bc, state.shelf, state.col) : `Prateleira ${state.shelf}`} · ${list.length} ${list.length === 1 ? 'livro' : 'livros'}</h2></div>
      ${grid && list.length ? `<div class="spines solo">${list.map(spineHtml).join('')}</div>` : ''}
      ${list.length ? `<div class="card flush book-list">${list.map((b) => `
        <a class="book-row" href="#/livro/${b.id}" style="${focus?.id === b.id ? 'background:#FBF1DC' : ''}">
          ${cover(b, 30, 44)}
          <div class="grow"><span class="t" style="font-size:14px">${esc(b.title)}</span><span class="m">${esc(authorLine(b))}${b.loc.pos ? ` · ${b.loc.pos}.º a contar da esquerda` : ''}</span></div>
          ${b.loan?.to ? `<span class="badge">Com ${esc(b.loan.to)}</span>` : ''}
        </a>`).join('')}</div>` : `<div class="card"><p class="hint">${grid && !mod ? 'Cubo vazio. Na câmara, escolhe este cubo e fotografa os livros: ficam logo aqui.' : 'Prateleira vazia. Na câmara, escolhe esta prateleira e fotografa os livros: ficam logo aqui.'}</p></div>`}`;
  };
  drawList();
  if (focus && state.shelf) setTimeout(() => el.querySelector('.spine.glow')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }), 120);

  el.querySelectorAll('[data-room]').forEach((x) => x.onclick = () => { state = { room: x.dataset.room, caseIdx: 0, shelf: null, col: 1 }; location.hash = '#/estantes'; renderShelves(el); });
  el.querySelectorAll('[data-case]').forEach((x) => x.onclick = () => { state.caseIdx = +x.dataset.case; state.shelf = null; if (focusId) location.hash = '#/estantes'; renderShelves(el); });
  el.querySelectorAll('[data-cell]').forEach((x) => x.onclick = () => {
    [state.shelf, state.col] = x.dataset.cell.split('|').map(Number);
    el.querySelectorAll('.cube').forEach((s2) => s2.classList.toggle('sel', s2 === x));
    drawList();
    listEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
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
      <p class="hint">Cada livro fica numa divisão › estante › prateleira ou cubo. Contam-se de cima para baixo e da esquerda para a direita.</p>
      ${house.rooms.map((r) => `
        <div class="card" style="display:flex;flex-direction:column;gap:10px">
          <div class="section-h"><h3 style="font-size:18px">${esc(r.name)}</h3>
            <span><button class="link" data-rr="${r.id}">Mudar nome</button> · <button class="link" data-dr="${r.id}" style="color:#8C2F2B">Apagar</button></span></div>
          ${r.cases.map((c) => `
            <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:#F5F1E8">
              <div style="flex:1"><p style="font-weight:600;font-size:14px">${esc(c.name)}</p><p class="xs muted">${isModular(c) ? `${c.modules.length} módulos (${esc(modulesText(c))})` : isGrid(c) ? `${c.shelves} filas × ${c.cols} cubos` : `${c.shelves} prateleiras`}${c.note ? ' · ' + esc(c.note) : ''}</p></div>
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
    el.querySelectorAll('[data-ac]').forEach((x) => x.onclick = async () => {
      const r = house.rooms.find((y) => y.id === x.dataset.ac);
      await caseSheet(r); draw(el, close);
    });
    el.querySelectorAll('[data-ec]').forEach((x) => x.onclick = async () => {
      const [rid, cid] = x.dataset.ec.split('|');
      const r = house.rooms.find((y) => y.id === rid);
      await caseSheet(r, r.cases.find((y) => y.id === cid)); draw(el, close);
    });
  };
  sheet('', draw);
}

// Criar ou editar uma estante: prateleiras corridas ou grelha de cubos (filas × colunas)
export function caseSheet(room, existing = null) {
  return new Promise((resolve) => {
    const c = existing || { id: newId(), name: `Estante ${room.cases.length + 1}`, note: '', shelves: 4, cols: 4 };
    let kind = existing ? (isModular(existing) ? 'mod' : isGrid(existing) ? 'grid' : 'rows') : 'grid';
    let modTxt = modulesText(c) || '7, 4+6, 7';
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
    const draw = (el, close) => {
      const grid = kind === 'grid';
      el.innerHTML = `<span class="grip"></span>
        <h2 class="title-l">${existing ? 'Editar estante' : 'Nova estante'}</h2>
        <div class="seg" role="group" aria-label="Tipo de estante" style="grid-template-columns:1fr 1fr 1fr">
          <button class="${kind === 'grid' ? 'on' : ''}" data-t="grid">Cubos</button>
          <button class="${kind === 'mod' ? 'on' : ''}" data-t="mod">Módulos</button>
          <button class="${kind === 'rows' ? 'on' : ''}" data-t="rows">Prateleiras</button>
        </div>
        ${kind === 'mod' ? `<div class="mod-case demo" aria-hidden="true">${(parseModules(modTxt) || []).map((m) => `<div class="mod">${'<span class="cube mshelf"></span>'.repeat(m.s)}${'<span class="drawer"><i></i></span>'.repeat(m.d || 0)}</div>`).join('')}</div>
        <div class="field"><label for="c-m">Prateleiras de cada módulo, da esquerda para a direita</label><input id="c-m" value="${esc(modTxt)}" inputmode="text"><span class="xs muted">Ex.: 7, 4+6, 7 (o número depois do + são gavetas)</span></div>`
        : grid ? `<div class="cube-demo shape" style="grid-template-columns:repeat(${c.cols || 4},1fr)">${Array.from({ length: c.shelves * (c.cols || 4) }, (_, k) => { const r = Math.floor(k / (c.cols || 4)) + 1, cc = (k % (c.cols || 4)) + 1; return `<button type="button" class="${cubeExists(c, r, cc) ? '' : 'off'}" data-m="${r}.${cc}" aria-label="Fila ${r}, cubo ${cc}${cubeExists(c, r, cc) ? '' : ' (não existe)'}"></button>`; }).join('')}</div>
        <p class="xs muted" style="text-align:center;margin-top:-4px">Para a estante ficar com a forma verdadeira, toca nos cubos que não existem.</p>`
        : `<div class="cube-demo" aria-hidden="true" style="grid-template-columns:1fr">${Array.from({ length: Math.min(8, c.shelves) }, () => '<i></i>').join('')}</div>`}
        ${kind === 'mod' ? '' : `<div class="row">
          <div class="field"><label for="c-s">${grid ? 'Filas (de cima a baixo)' : 'Prateleiras'}</label><input id="c-s" type="number" inputmode="numeric" min="1" max="20" value="${c.shelves}"></div>
          ${grid ? `<div class="field"><label for="c-c">Cubos por fila</label><input id="c-c" type="number" inputmode="numeric" min="2" max="20" value="${Math.max(2, c.cols || 4)}"></div>` : ''}
        </div>`}
        <div class="field"><label for="c-n">Nome</label><input id="c-n" value="${esc(c.name)}"></div>
        <div class="field"><label for="c-o">Nota (ex.: junto à janela)</label><input id="c-o" value="${esc(c.note || '')}"></div>
        <div class="row">${existing ? '<button class="btn danger" data-del>Apagar</button>' : '<button class="btn light" data-cancel>Cancelar</button>'}<button class="btn" data-ok>Guardar</button></div>`;
      const read = () => {
        c.name = el.querySelector('#c-n').value.trim() || c.name;
        c.note = el.querySelector('#c-o').value.trim();
        if (kind === 'mod') {
          modTxt = el.querySelector('#c-m').value;
          const mods = parseModules(modTxt);
          if (mods) { c.modules = mods; c.cols = mods.length; c.shelves = Math.max(...mods.map((m) => m.s)); }
          return;
        }
        delete c.modules;
        c.shelves = Math.max(1, Math.min(20, +el.querySelector('#c-s').value || c.shelves));
        c.cols = grid ? Math.max(2, Math.min(20, +el.querySelector('#c-c').value || c.cols || 4)) : 1;
      };
      el.querySelectorAll('[data-m]').forEach((x) => x.onclick = () => {
        read();
        const m = new Set(c.missing || []);
        m.has(x.dataset.m) ? m.delete(x.dataset.m) : m.add(x.dataset.m);
        c.missing = [...m];
        draw(el, close);
      });
      el.querySelectorAll('[data-t]').forEach((x) => x.onclick = () => { read(); kind = x.dataset.t; if (kind === 'mod' && !c.modules) { const mods = parseModules(modTxt); c.modules = mods; c.cols = mods.length; c.shelves = Math.max(...mods.map((m) => m.s)); } if (kind !== 'mod') delete c.modules; if (kind === 'grid' && c.cols < 2) c.cols = 4; draw(el, close); });
      el.querySelectorAll('#c-s, #c-c, #c-m').forEach((x) => x.onchange = () => { read(); draw(el, close); });
      el.querySelector('[data-ok]').onclick = async () => {
        read();
        if (!existing) room.cases.push(c);
        await saveHouse(getHouse());
        close(); finish(c);
      };
      el.querySelector('[data-cancel]')?.addEventListener('click', () => { close(); finish(null); });
      el.querySelector('[data-del]')?.addEventListener('click', async () => {
        const n = library().filter((b) => b.loc?.case === c.id).length;
        if (n) return toast(`Ainda há ${n} livros nesta estante. Muda-os primeiro.`);
        if (room.cases.length === 1) return toast('Uma divisão precisa de pelo menos uma estante.');
        room.cases = room.cases.filter((y) => y !== c);
        await saveHouse(getHouse());
        close(); finish(null);
      });
    };
    sheet('', draw);
  });
}
