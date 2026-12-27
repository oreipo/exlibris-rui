import { library, getHouse, saveHouse, getBook, newId } from '../db.js';
import { esc, icon, sheet, toast, confirmSheet, isGrid, cubeExists, isModular, cellName, caseShort, modulesText, parseModules } from '../ui.js';
import { byCell, cellsOf, casePicture, flatPile, shelfMix, ledge } from '../look.js';

let state = { room: null, caseIdx: null, shelf: null, col: 1 };

const count = (n) => `${n.toLocaleString('pt-PT')} ${n === 1 ? 'livro' : 'livros'}`;
const lowerFirst = (t) => t.replace(/^./, (x) => x.toLowerCase());
/** Nome de um sítio da estante: "Armário 2, prateleira 5", "Fila 3, cubo 5" ou "Prateleira 4". */
function spotName(bc, r, c) { return isGrid(bc) || isModular(bc) ? cellName(bc, r, c) : `Prateleira ${r}`; }
const shelfHref = (bc, r, c, id) => `#/prateleira/${encodeURIComponent(bc.id)}/${r}/${c}${id ? `/${encodeURIComponent(id)}` : ''}`;

export function renderShelves(el, focusId) {
  const house = getHouse();
  const books = library();
  const focus = focusId ? getBook(focusId) : null;
  const inRoom = (r) => books.filter((b) => b.loc?.room === r.id).length;
  const countIn = (r, c) => books.filter((b) => b.loc?.room === r.id && b.loc?.case === c.id).length;
  if (focus?.loc?.room) {
    const r = house.rooms.find((x) => x.id === focus.loc.room);
    state = { room: focus.loc.room, caseIdx: Math.max(0, r?.cases.findIndex((c) => c.id === focus.loc.case) ?? 0), shelf: +focus.loc.shelf || null, col: +focus.loc.col || 1 };
  }
  // Por omissão abre a casa com mais livros, na primeira estante que tenha algum
  const room = house.rooms.find((r) => r.id === state.room) || [...house.rooms].sort((a, b) => inRoom(b) - inRoom(a))[0];
  if (room) state.room = room.id;
  if (room && (state.caseIdx === null || state.caseIdx >= room.cases.length)) state.caseIdx = Math.max(0, room.cases.findIndex((c) => countIn(room, c)));
  const bc = room?.cases[state.caseIdx];
  const inCase = bc ? books.filter((b) => b.loc?.room === room.id && b.loc?.case === bc.id) : [];
  const cells = bc ? byCell(bc, inCase) : new Map();
  if (bc && !cellsOf(bc).some(([r, c]) => r === state.shelf && c === state.col) && !cells.has(`${state.shelf}|${state.col}`)) {
    [state.shelf, state.col] = cellsOf(bc).find(([r, c]) => cells.has(`${r}|${c}`)) || cellsOf(bc)[0] || [1, 1];
  }
  const noPlace = books.filter((b) => !b.loc?.room).length;
  const loose = inCase.filter((b) => !b.loc.shelf).length;

  el.className = 'screen';
  el.innerHTML = `
    <h1><button class="house-btn" data-house aria-label="${esc(room?.name || 'Casa')}. Mudar de casa">${esc(room?.name || 'Estantes')} ${icon('down', 26)}</button></h1>
    ${room?.cases.length ? `<div class="case-tabs" role="group" aria-label="Estantes">
      ${room.cases.map((c, i) => `<button class="case-tab ${i === state.caseIdx ? 'on' : ''}" aria-pressed="${i === state.caseIdx}" data-case="${i}">${esc(caseShort(c))}<span>${count(countIn(room, c))}</span></button>`).join('')}
    </div>` : ''}
    ${bc ? `<div class="case-pic" id="case-pic" role="group" aria-label="${esc(room.name)}, ${esc(bc.name)}"></div>
    <div class="card case-card" id="case-card"></div>` : '<div class="card empty"><p class="hint">Ainda não há estantes aqui.</p><button class="btn" data-manage>Criar estante</button></div>'}
    ${loose ? `<a class="card row-link" href="#/livros/estante/${bc.id}">
      <div class="loc-ico">${icon('books')}</div>
      <div style="flex:1"><p style="font-weight:600">${count(loose)} nesta estante</p><p class="small muted">Ainda sem ${isGrid(bc) && !isModular(bc) ? 'cubo' : 'prateleira'}</p></div>${icon('next', 18)}</a>` : ''}
    ${noPlace ? `<a class="card row-link" href="#/livros/semsitio">
      <div class="loc-ico">${icon('pin')}</div>
      <div style="flex:1"><p style="font-weight:600">${count(noPlace)} sem sítio</p><p class="small muted">Toca para lhes dar um lugar</p></div>${icon('next', 18)}</a>` : ''}
  `;

  const draw = () => {
    if (!bc) return;
    const { shelf: r, col: c } = state;
    const list = cells.get(`${r}|${c}`) || [];
    const here = focus && +focus.loc?.shelf === r && (+focus.loc?.col || 1) === c;
    const { svg, spots } = casePicture(bc, cells, { sel: [r, c], focusId: focus?.id });
    const pic = el.querySelector('#case-pic');
    pic.innerHTML = svg + spots.map((s) => `<button data-cell="${s.r}|${s.c}" aria-pressed="${s.r === r && s.c === c}" aria-label="${esc(spotName(bc, s.r, s.c))}: ${count(s.n)}" style="left:${s.x.toFixed(2)}%;top:${s.y.toFixed(2)}%;width:${s.w.toFixed(2)}%;height:${s.h.toFixed(2)}%"></button>`).join('');
    const mix = shelfMix(list);
    const pos = here ? focus.loc.pos : null;
    el.querySelector('#case-card').innerHTML = `<div style="flex:1">
        ${here ? `<p style="margin:0 0 3px;color:var(--gold-text);font-weight:700">${esc(focus.title)}</p>` : ''}
        <h2>${esc(spotName(bc, r, c))}</h2>
        <p>${here ? (pos ? `É o ${pos}.º a contar da esquerda` : 'Está aqui') : list.length ? `${count(list.length)}${mix ? `, ${mix}` : ''}` : 'Sem livros, por enquanto'}</p></div>
      ${list.length ? `<a class="btn" href="${shelfHref(bc, r, c, here ? focus.id : '')}">Abrir</a>` : ''}`;
    // Primeiro toque escolhe a prateleira; segundo toque na mesma abre-a
    pic.querySelectorAll('[data-cell]').forEach((x) => x.onclick = () => {
      const [r2, c2] = x.dataset.cell.split('|').map(Number);
      if (r2 === state.shelf && c2 === state.col) { if ((cells.get(x.dataset.cell) || []).length) location.hash = shelfHref(bc, r2, c2, here ? focus.id : ''); return; }
      state.shelf = r2; state.col = c2;
      draw();
      pic.querySelector(`[data-cell="${r2}|${c2}"]`)?.focus({ preventScroll: true });
    });
  };
  draw();

  const again = () => { if (focusId) location.hash = '#/estantes'; else renderShelves(el); };
  el.querySelectorAll('[data-case]').forEach((x) => x.onclick = () => { state.caseIdx = +x.dataset.case; state.shelf = null; again(); });
  el.querySelector('[data-house]').onclick = () => sheet(`
    <h2 class="title-l">De que casa?</h2>
    ${house.rooms.map((r) => `<button class="opt house-opt ${r.id === room?.id ? 'on' : ''}" data-room="${r.id}"><span style="flex:1">${esc(r.name)}</span><span class="muted">${inRoom(r) ? count(inRoom(r)) : 'sem livros'}</span></button>`).join('')}
    <button class="btn light block" data-manage>${icon('gear', 20)} Mudar casas e estantes</button>`, (sh, close) => {
    sh.querySelectorAll('[data-room]').forEach((x) => x.onclick = () => { close(); state = { room: x.dataset.room, caseIdx: null, shelf: null, col: 1 }; again(); });
    sh.querySelector('[data-manage]').onclick = () => { close(); manageSheet(() => renderShelves(el, focusId)); };
  });
  el.querySelector('.empty [data-manage]')?.addEventListener('click', () => manageSheet(() => renderShelves(el)));
}

/** Prateleira aberta: os livros deitados, de dez em dez, pela ordem em que estão. */
export function renderShelf(el, caseId, shelf, col, focusId) {
  const house = getHouse();
  const room = house.rooms.find((r) => r.cases.some((c) => c.id === caseId));
  const bc = room?.cases.find((c) => c.id === caseId);
  el.className = 'screen';
  if (!bc) { el.innerHTML = '<p>Esta estante já não existe.</p><a class="btn" href="#/estantes">Ver as estantes</a>'; return; }
  const r = +shelf, c = +col;
  state = { room: room.id, caseIdx: room.cases.indexOf(bc), shelf: r, col: c };
  const cells = byCell(bc, library().filter((b) => b.loc?.room === room.id && b.loc?.case === bc.id));
  const list = cells.get(`${r}|${c}`) || [];
  const order = cellsOf(bc).filter(([a, b]) => cells.has(`${a}|${b}`));
  const at = order.findIndex(([a, b]) => a === r && b === c);
  const [before, after] = [order[at - 1], order[at + 1]];
  const three = isModular(bc) || isGrid(bc);
  const groups = [];
  for (let i = 0; i < list.length; i += 10) groups.push(list.slice(i, i + 10));
  const name = (a, b, n) => (a === b ? `O ${a}.º` : a === 1 && n === 10 ? 'Do primeiro ao décimo' : `Do ${a === 1 ? 'primeiro' : `${a}.º`} ao ${b}.º`);
  const title = isModular(bc) ? `Prateleira ${r}` : spotName(bc, r, c);
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start;gap:14px">
      <a class="icon-btn" href="#/estantes" aria-label="Voltar às estantes">${icon('back')}</a>
      <div><h1 class="title-l">${esc(title)}</h1><p class="muted">${esc(caseShort(bc))}${isModular(bc) ? `, armário ${c}` : ''}, ${count(list.length)}</p></div>
    </div>
    ${groups.map((g, i) => `<section><p class="pile-h">${name(i * 10 + 1, i * 10 + g.length, g.length)}</p><div class="pile">${flatPile(g, focusId)}</div>${ledge}</section>`).join('') || '<div class="card"><p class="hint">Esta prateleira está vazia.</p></div>'}
    ${before || after ? `<div class="row">${[[before, 'A anterior', 'back'], [after, 'A seguinte', 'next']].map(([x, l, ic]) => (x ? `<a class="btn light" href="${shelfHref(bc, x[0], x[1])}">${ic === 'back' ? icon('back', 18) : ''}${l}${ic === 'next' ? icon('next', 18) : ''}</a>` : '<span></span>')).join('')}</div>${three && after ? `<p class="small muted" style="text-align:center;margin-top:-8px">A seguir: ${esc(lowerFirst(spotName(bc, after[0], after[1])))}</p>` : ''}` : ''}
  `;
  if (focusId) setTimeout(() => el.querySelector('.flat.glow')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 200);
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
            <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;background:#EDF2EB">
              <div style="flex:1"><p style="font-weight:600;font-size:14px">${esc(c.name)}</p><p class="xs muted">${isModular(c) ? `${c.modules.length} armários (${esc(modulesText(c))})` : isGrid(c) ? `${c.shelves} filas × ${c.cols} cubos` : `${c.shelves} prateleiras`}${c.note ? ' · ' + esc(c.note) : ''}</p></div>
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
          <button class="${kind === 'mod' ? 'on' : ''}" data-t="mod">Armários</button>
          <button class="${kind === 'rows' ? 'on' : ''}" data-t="rows">Prateleiras</button>
        </div>
        ${kind === 'mod' ? `<div class="mod-case demo" aria-hidden="true">${(parseModules(modTxt) || []).map((m) => `<div class="mod">${'<span class="cube mshelf"></span>'.repeat(m.s)}${'<span class="drawer"><i></i></span>'.repeat(m.d || 0)}</div>`).join('')}</div>
        <div class="field"><label for="c-m">Prateleiras de cada armário, da esquerda para a direita</label><input id="c-m" value="${esc(modTxt)}" inputmode="text"><span class="xs muted">Ex.: 7, 4+6, 7 (o número depois do + são gavetas)</span></div>`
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
