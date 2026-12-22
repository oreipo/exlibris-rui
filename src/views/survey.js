// Ecrã de levantamento: pensado para quem fotografa todas as estantes, sem ter de rever nada.
import { library, getHouse, importBackup, allBooks } from '../db.js';
import { esc, icon, toast, download } from '../ui.js';
import { hasAI, fileToJpegB64 } from '../ai.js';
import { ensurePlaces, addPhotos, onSurvey, stats, pendingCount, run, surveyExport } from '../survey.js';

const KEY = 'exl-levantamento';
let sel = JSON.parse(localStorage.getItem(KEY) || '{}');
let off = null;

export function renderSurvey(el) {
  ensurePlaces().then(() => draw(el));
}
renderSurvey.live = false;

function draw(el) {
  const house = getHouse();
  const books = library();
  const room = house.rooms.find((r) => r.id === sel.room);
  const bc = room?.cases.find((c) => c.id === sel.case);
  const count = (f) => books.filter(f).length;
  const toCheck = count((b) => b.check);
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <div style="flex:1"><h1 class="title-l">Levantamento</h1><p class="small muted">Fotografar todos os livros, estante a estante</p></div>
    </div>
    ${!hasAI() ? `<div class="notice">${icon('spark', 18)}<span>O levantamento precisa da IA para ler as lombadas. <a href="#/definicoes" style="font-weight:700">Pôr a chave nas Definições</a>.</span></div>` : ''}

    <div class="card sv-step">
      <p class="sv-h"><span class="step-n">1</span> Onde estás?</p>
      <div class="sv-grid">${house.rooms.map((r) => `<button class="sv-btn ${r.id === sel.room ? 'on' : ''}" data-room="${r.id}"><b>${esc(r.name)}</b><span>${count((b) => b.loc?.room === r.id)} livros</span></button>`).join('')}</div>
    </div>

    ${room ? `<div class="card sv-step">
      <p class="sv-h"><span class="step-n">2</span> Que estante?</p>
      <div class="sv-list">${room.cases.map((c) => `<button class="sv-btn wide ${c.id === sel.case ? 'on' : ''}" data-case="${c.id}"><b>${esc(c.name)}</b><span>${count((b) => b.loc?.case === c.id)} livros</span></button>`).join('')}</div>
    </div>` : ''}

    ${bc ? `<div class="card sv-step">
      <p class="sv-h"><span class="step-n">3</span> Fotografar</p>
      <p class="hint">Um bocado da estante de cada vez, de frente e perto, para se lerem as lombadas. Podes repetir partes: os livros repetidos são ignorados. Não é preciso esperar entre fotos.</p>
      <label class="btn gold block sv-cam ${hasAI() ? '' : 'disabled'}">${icon('camera', 26)} Tirar foto<input type="file" accept="image/*" capture="environment" data-shot ${hasAI() ? '' : 'disabled'}></label>
      <label class="btn light block" style="position:relative">${icon('photos', 20)} Escolher várias da galeria<input type="file" accept="image/*" multiple data-shot style="position:absolute;inset:0;opacity:0" ${hasAI() ? '' : 'disabled'}></label>
      <p class="xs muted" style="text-align:center">A guardar em <b>${esc(room.name)} › ${esc(bc.name)}</b></p>
    </div>` : ''}

    <div class="card sv-status" id="sv-status"></div>

    <div class="section-h"><h2>No fim</h2></div>
    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      ${toCheck ? `<a class="btn light block" href="#/livros/confirmar">${icon('check', 20)} Confirmar ${toCheck} ${toCheck === 1 ? 'livro duvidoso' : 'livros duvidosos'}</a>` : ''}
      <button class="btn light block" data-send>${icon('upload', 20)} Enviar o levantamento para o telemóvel do Rui</button>
      <label class="btn light block" style="position:relative">${icon('download', 20)} Juntar levantamento recebido<input type="file" accept="application/json,.json" data-merge style="position:absolute;inset:0;opacity:0"></label>
      <a class="btn block" href="#/arrumar">${icon('shelves', 20)} Propor arrumação por tema</a>
    </div>
  `;

  el.querySelectorAll('[data-room]').forEach((x) => x.onclick = () => { sel = { room: x.dataset.room }; localStorage.setItem(KEY, JSON.stringify(sel)); draw(el); });
  el.querySelectorAll('[data-case]').forEach((x) => x.onclick = () => { sel.case = x.dataset.case; localStorage.setItem(KEY, JSON.stringify(sel)); draw(el); setTimeout(() => el.querySelector('.sv-cam')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); });
  el.querySelectorAll('[data-shot]').forEach((inp) => inp.onchange = async () => {
    const files = [...inp.files];
    inp.value = '';
    if (!files.length || !bc) return;
    const jobs = [];
    for (const f of files) {
      try { const img = await fileToJpegB64(f, 2400, { enhance: true }); jobs.push({ b64: img.b64, room: room.id, case: bc.id }); }
      catch { toast('Não consegui abrir uma das fotos'); }
    }
    if (jobs.length) { await addPhotos(jobs); toast(jobs.length === 1 ? 'Foto guardada. Podes tirar a próxima.' : `${jobs.length} fotos guardadas`); }
  });
  el.querySelector('[data-send]').onclick = async () => {
    const data = surveyExport();
    if (!data.books.length) return toast('Ainda não há livros do levantamento');
    const name = `levantamento-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Levantamento dos livros' }); return; } catch { return; }
    }
    download(name, JSON.stringify(data));
  };
  el.querySelector('[data-merge]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const r = await importBackup(data, { replace: false });
      toast(r?.added !== undefined ? `Juntados ${r.added} livros${r.repeated ? ` (${r.repeated} já cá estavam)` : ''}` : 'Juntado');
      draw(el);
    } catch (err) { toast(err.message || 'Ficheiro inválido'); }
  };

  const status = el.querySelector('#sv-status');
  const paint = async () => {
    if (!status.isConnected) { off?.(); off = null; return; }
    const n = await pendingCount();
    status.innerHTML = `
      <div style="display:flex;align-items:center;gap:12px">
        ${n ? '<span class="spinner"></span>' : `<span style="color:var(--green)">${icon('check', 22)}</span>`}
        <div style="flex:1"><p style="font-weight:600">${n ? `A ler ${n} ${n === 1 ? 'foto' : 'fotos'}…` : 'Tudo lido'}</p>
        <p class="xs muted">Nesta sessão: ${stats.found} livros novos${stats.repeated ? `, ${stats.repeated} repetidos ignorados` : ''}${stats.failed ? `, ${stats.failed} fotos sem leitura` : ''}</p></div>
      </div>
      ${stats.last.length ? `<p class="xs muted" style="margin-top:8px">Últimos: ${stats.last.map(esc).join(' · ')}</p>` : ''}
      ${n && !navigator.onLine ? '<p class="xs" style="color:#8A5A0B;margin-top:6px">Sem rede: as fotos ficam guardadas e são lidas quando houver.</p>' : ''}`;
  };
  off?.();
  off = onSurvey(paint);
  paint();
  run();
}
