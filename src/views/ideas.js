// Ideias do Rui para a app: escrever ou ditar. Ficam guardadas na app para o Vasco ver.
import { getSettings, saveSettings } from '../db.js';
import { esc, icon, toast, fmtDate } from '../ui.js';

function ideas() { return getSettings().ideas || []; }

async function store(list) { await saveSettings({ ideas: list }); }

export function renderIdeas(el) {
  const list = ideas();
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <h1 class="title-l" style="flex:1">Ideias para a app</h1>
    </div>
    <div class="card idea-card">
      <p class="idea-q">O que gostavas que a app fizesse melhor?</p>
      <textarea id="idea" class="idea-text" placeholder="Escreve aqui…" aria-label="A tua ideia"></textarea>
      <p class="small muted idea-mic">${icon('spark', 16)} Não te apetece escrever? Toca no microfone do teclado e diz em voz alta.</p>
      <button class="btn gold block idea-send" data-send>Guardar ideia</button>
    </div>
    ${list.length ? `<div class="section-h"><h2>As tuas ideias</h2></div>
    <div class="card flush">${list.slice().reverse().map((i) => `
      <div class="review-row" style="flex-direction:column;align-items:stretch;gap:4px">
        <p style="white-space:pre-wrap;line-height:1.45">${esc(i.text)}</p>
        <div style="display:flex;align-items:center;gap:6px"><p class="xs muted" style="flex:1">${fmtDate(i.at)}${i.done ? ' · <b style="color:var(--green)">já está feito</b>' : ''}</p>
          <button class="pill" data-done="${i.id}">${i.done ? 'Por fazer' : 'Feito'}</button><button class="pill" data-del="${i.id}" aria-label="Apagar">${icon('trash', 14)}</button></div>
      </div>`).join('')}</div>` : ''}
  `;
  const ta = el.querySelector('#idea');
  el.querySelector('[data-send]').onclick = async (e) => {
    const text = ta.value.trim();
    if (!text) { ta.focus(); return toast('Escreve ou dita a ideia primeiro'); }
    await store([...ideas(), { id: Date.now().toString(36), text, at: Date.now(), done: false }]);
    toast('Guardado. Obrigado!');
    renderIdeas(el);
  };
  el.querySelectorAll('[data-done]').forEach((x) => x.onclick = async () => {
    const l = ideas().map((i) => (i.id === x.dataset.done ? { ...i, done: !i.done } : i));
    await store(l); renderIdeas(el);
  });
  el.querySelectorAll('[data-del]').forEach((x) => x.onclick = async () => { await store(ideas().filter((i) => i.id !== x.dataset.del)); renderIdeas(el); });
}
renderIdeas.live = false;
