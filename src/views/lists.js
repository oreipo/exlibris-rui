import { library, wishlist, getSettings, saveSettings, exportBackup, importBackup, allBooks } from '../db.js';
import { esc, icon, toast, download, locText, statusLabel, confirmSheet, authorLine } from '../ui.js';
import { orders } from './orders.js';
import { queueEnrich, needsEnrich, queueLength } from '../enrich.js';
import { hasAI, testKey } from '../ai.js';
import { hasDemo, loadDemo, clearDemo } from '../demo.js';
import { SPLASHES } from './splash.js';
import { myPhotos, addPhotos, removePhoto, BUNDLED, DEFAULT_CREDIT } from '../photos.js';

export function renderLists(el) {
  const lib = library();
  const c = (f) => lib.filter(f).length;
  const items = [
    ['emprestados', 'Emprestados', 'hand', c((b) => b.loan?.to), 'A quem e desde quando'],
    ['encomendas', 'Encomendas', 'gift', orders().length, 'Seguir envios até chegarem'],
    ['desejos', 'Lista de desejos', 'heart', wishlist().filter((b) => !b.order || b.order.status === 'chegou').length, 'Livros que quer ler'],
    ['aler', 'A ler', 'book', c((b) => b.status === 'aler'), ''],
    ['porler', 'Por ler', 'book', c((b) => (b.status || 'porler') === 'porler'), ''],
    ['lido', 'Lidos', 'check', c((b) => b.status === 'lido'), ''],
    ['favoritos', 'Favoritos', 'star', c((b) => b.fav), ''],
    ['semsitio', 'Sem sítio', 'pin', c((b) => !b.loc?.room), 'Livros sem estante definida'],
    ...(c((b) => b.check) ? [['confirmar', 'A confirmar', 'check', c((b) => b.check), 'Lidos de fotos com dúvidas']] : []),
  ];
  el.className = 'screen';
  el.innerHTML = `
    <div class="topbar"><h1 class="title-xl">Listas</h1>
      <a href="#/definicoes" class="icon-btn" aria-label="Definições">${icon('gear', 20)}</a></div>
    <div class="card flush">
      ${items.map(([id, label, ic, n, sub]) => `
        <a class="book-row" href="${id === 'encomendas' ? '#/encomendas' : `#/livros/${id}`}" style="padding:14px">
          <div class="list-ico" style="${ic === 'star' ? 'color:#C98A1B' : ''}">${icon(ic, 20)}</div>
          <div class="grow"><span class="t">${label}</span>${sub ? `<span class="m">${sub}</span>` : ''}</div>
          <span class="num" style="font:600 17px var(--serif);color:var(--muted)">${n}</span>${icon('next', 18, 'style="color:#B5B9C4"')}
        </a>`).join('')}
    </div>
    <a class="card idea-link" href="#/citacoes">
      <div class="loc-ico" style="background:var(--cream);color:var(--gold-d, #C98A1B)">${icon('quote', 22)}</div>
      <div style="flex:1"><p style="font:600 18px var(--serif)">Citações</p><p class="small muted">Todas as frases guardadas dos teus livros</p></div>${icon('next', 18)}
    </a>
    <a class="card idea-link" href="#/temas">
      <div class="loc-ico" style="background:var(--fill);color:var(--ink)">${icon('list', 22)}</div>
      <div style="flex:1"><p style="font:600 18px var(--serif)">Temas</p><p class="small muted">Todos os temas, por ordem alfabética</p></div>${icon('next', 18)}
    </a>
    <a class="card idea-link" href="#/levantamento">
      <div class="loc-ico" style="background:var(--ink);color:var(--gold)">${icon('camera', 22)}</div>
      <div style="flex:1"><p style="font:600 18px var(--serif)">Levantamento dos livros</p><p class="small muted">Fotografar todas as estantes e arrumar por temas</p></div>${icon('next', 18)}
    </a>
    <a class="card idea-link" href="#/ideias">
      <div class="loc-ico" style="background:var(--gold);color:var(--ink-2)">${icon('spark', 22)}</div>
      <div style="flex:1"><p style="font:600 18px var(--serif)">Ideias para a app</p><p class="small muted">Escreve o que gostavas de ver melhorado</p></div>${icon('next', 18)}
    </a>
    <div class="section-h"><h2>Guardar e partilhar</h2></div>
    <div class="card" style="display:flex;flex-direction:column;gap:10px">
      <p class="hint">Os livros ficam guardados só neste iPhone. Faz de vez em quando uma cópia de segurança (por ex. para o iCloud Drive).</p>
      <button class="btn light block" data-backup>${icon('download', 20)} Cópia de segurança</button>
      <button class="btn light block" data-csv>${icon('list', 20)} Exportar lista (Excel)</button>
      <label class="btn light block" style="position:relative">${icon('upload', 20)} Repor de uma cópia<input type="file" accept="application/json,.json" data-restore style="position:absolute;inset:0;opacity:0"></label>
    </div>
  `;
  el.querySelector('[data-backup]').onclick = () => {
    const d = new Date().toISOString().slice(0, 10);
    download(`biblioteca-rui-${d}.json`, JSON.stringify(exportBackup()));
    saveSettings({ lastBackup: Date.now() });
  };
  el.querySelector('[data-csv]').onclick = () => {
    const rows = [['Título', 'Autor', 'Ano', 'Editora', 'ISBN', 'Onde está', 'Estado', 'Favorito', 'Emprestado a', 'Temas', 'Palavras-chave']];
    for (const b of library()) rows.push([b.title, authorLine(b), b.year, b.publisher, b.isbn, locText(b.loc), statusLabel(b.status), b.fav ? 'Sim' : '', b.loan?.to || '', (b.themes || []).join('; '), (b.keywords || []).join('; ')]);
    const csv = '\ufeff' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
    download(`biblioteca-rui-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv');
  };
  el.querySelector('[data-restore]').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.kind === 'levantamento') {
        const r = await importBackup(data);
        toast(`Juntados ${r.added} livros${r.repeated ? ` (${r.repeated} já cá estavam)` : ''}`);
        return;
      }
      const replace = allBooks().length ? await confirmSheet('Repor cópia', `A cópia tem ${data.books?.length || 0} livros. Queres substituir os ${allBooks().length} que estão agora na app? Se disseres que não, são juntados.`, 'Substituir') : true;
      const n = await importBackup(data, { replace });
      toast(`${n} livros repostos`);
    } catch (err) {
      toast(err.message, 4000);
    }
  };
}

function renderSettingsInner(el) {
  const s = getSettings();
  const missing = library().filter(needsEnrich).length;
  el.className = 'screen no-tabs';
  el.innerHTML = `
    <div class="topbar" style="justify-content:flex-start">
      <button class="icon-btn plain" aria-label="Voltar" onclick="history.back()">${icon('back')}</button>
      <h1 class="title-l">Definições</h1>
    </div>
    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <h2 style="font-size:19px">Inteligência artificial</h2>
      <p class="hint">A IA lê as lombadas nas fotos, escreve os resumos e temas, sugere livros e lê os emails das encomendas. Usa uma chave da Anthropic (Claude), que fica guardada só neste iPhone.</p>
      <div class="field"><label for="key">Chave da API</label><input id="key" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(s.apiKey)}"></div>
      <div class="field"><label for="model">Modelo</label>
        <select id="model">
          <option value="claude-opus-5-5" ${s.model === 'claude-opus-5-5' ? 'selected' : ''}>Claude Opus 5.5 (melhor leitura)</option>
          <option value="claude-sonnet-5-5" ${s.model === 'claude-sonnet-5-5' ? 'selected' : ''}>Claude Sonnet 5.5 (mais barato)</option>
          <option value="claude-haiku-5-5" ${s.model === 'claude-haiku-5-5' ? 'selected' : ''}>Claude Haiku 5.5 (o mais barato)</option>
        </select></div>
      <div class="field"><label for="gkey">Chave do Google Books (opcional, só se as pesquisas falharem muito)</label><input id="gkey" type="password" autocomplete="off" value="${esc(s.googleKey || '')}"></div>
      <button class="btn block" data-savekey>Guardar</button>
      ${hasAI() ? `<button class="btn light block" data-testkey>${icon('spark', 18)} Testar a chave</button>` : ''}
      ${s.aiError ? `<p class="small" style="color:#B3261E">Último problema da IA: ${esc(s.aiError.msg)}</p>` : ''}
      ${hasAI() && missing ? `<button class="btn light block" data-all>${icon('spark', 18)} Fazer resumos dos ${missing} livros que faltam</button>` : ''}
      ${queueLength() ? `<p class="small muted">${queueLength()} livros na fila…</p>` : ''}
    </div>
    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <h2 style="font-size:19px">Abertura</h2>
      <div class="field"><label for="nm">Nome</label><input id="nm" value="${esc(s.name)}"></div>
      <div class="field"><label for="ded">Dedicatória</label><textarea id="ded">${esc(s.dedication)}</textarea></div>
      <div class="field"><label for="fr">De</label><input id="fr" value="${esc(s.from)}"></div>
      <div class="field"><span class="lbl">Capa da abertura</span>
        <div class="wrap-chips">${SPLASHES.map((x) => `<a class="pill ${(s.splash || 'foto') === x.id ? 'on' : ''}" href="#/abertura/${x.id}" data-sp="${x.id}">${esc(x.name)}</a>`).join('')}</div>
        <p class="xs muted">Toca para ver. A escolhida é a que está marcada.</p></div>
      <div class="field"><span class="lbl">Fotografias da abertura</span>
        <div class="ph-grid" id="ph-grid"></div>
        <label class="btn light block" style="cursor:pointer">${icon('photos', 18)} Escolher fotos do iPhone<input type="file" accept="image/*" multiple hidden id="ph-add"></label>
        <p class="xs muted">Aparecem em ecrã inteiro na capa «Mariscadores», a passar devagar, com o nome do fotógrafo (${esc(DEFAULT_CREDIT)}). Ficam guardadas só neste aparelho.</p></div>
      <div class="row"><a class="btn light" href="#/abertura">Ver abertura</a><button class="btn" data-savep>Guardar</button></div>
    </div>
    <div class="card" style="display:flex;flex-direction:column;gap:12px">
      <h2 style="font-size:21px">Dados de exemplo</h2>
      <p class="hint">${hasDemo() ? 'A app tem livros de exemplo para se ver como fica. Apaga-os antes de oferecer: os livros verdadeiros não são tocados.' : 'Enche a app com uns 30 livros a fingir, para ver como fica.'}</p>
      ${hasDemo() ? `<button class="btn danger block" data-demo-clear>${icon('trash', 18)} Apagar dados de exemplo</button>` : `<button class="btn light block" data-demo>${icon('book', 18)} Carregar dados de exemplo</button>`}
    </div>
    <p class="xs muted" style="text-align:center">${library().length} livros · ${s.lastBackup ? `última cópia a ${new Date(s.lastBackup).toLocaleDateString('pt-PT')}` : 'ainda sem cópia de segurança'}</p>
  `;
  el.querySelector('[data-savekey]').onclick = async () => {
    await saveSettings({ apiKey: el.querySelector('#key').value.trim(), model: el.querySelector('#model').value, googleKey: el.querySelector('#gkey').value.trim() });
    toast('Guardado');
    // Chave nova: tratar já dos resumos e temas dos livros que já cá estão
    if (hasAI()) queueEnrich(library().filter(needsEnrich).map((b) => b.id));
    renderSettings(el);
  };
  el.querySelector('[data-testkey]')?.addEventListener('click', async (e) => {
    e.target.disabled = true; e.target.textContent = 'A testar…';
    try {
      await testKey();
      await saveSettings({ aiError: null });
      toast('A chave funciona. Os resumos vão sendo feitos.', 3500);
      queueEnrich(library().filter(needsEnrich).map((b) => b.id));
    } catch (err) {
      await saveSettings({ aiError: { msg: err.message, at: Date.now() } });
    }
    renderSettings(el);
  });
  el.querySelector('[data-all]')?.addEventListener('click', () => {
    queueEnrich(library().filter(needsEnrich).map((b) => b.id));
    toast('A tratar dos resumos em segundo plano');
    renderSettings(el);
  });
  el.querySelector('[data-demo]')?.addEventListener('click', async () => { const k = await loadDemo(); toast(`${k} livros de exemplo carregados`); location.hash = '#/biblioteca'; });
  el.querySelector('[data-demo-clear]')?.addEventListener('click', async () => {
    if (await confirmSheet('Apagar os exemplos?', 'Saem todos os livros, divisões e encomendas de exemplo. Os livros verdadeiros ficam.', 'Apagar', true)) { await clearDemo(); toast('Exemplos apagados'); renderSettings(el); }
  });
  const grid = el.querySelector('#ph-grid');
  const drawPhotos = async () => {
    const mine = await myPhotos();
    grid.innerHTML = BUNDLED.map((p) => `<div class="ph-th" style="background-image:url('${esc(p.src)}')"></div>`).join('') +
      mine.map((p) => `<div class="ph-th" style="background-image:url('${p.url}')"><button data-rm="${p.id}" aria-label="Tirar esta foto">×</button></div>`).join('');
    grid.hidden = !grid.innerHTML;
    grid.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { await removePhoto(b.dataset.rm); drawPhotos(); });
  };
  drawPhotos();
  el.querySelector('#ph-add').onchange = async (e) => {
    const files = [...e.target.files];
    if (!files.length) return;
    toast('A guardar fotos…');
    try { await addPhotos(files); await saveSettings({ splash: 'foto' }); toast(`${files.length} ${files.length === 1 ? 'foto guardada' : 'fotos guardadas'}`); renderSettings(el); }
    catch { toast('Não consegui guardar as fotos'); }
  };
  el.querySelectorAll('[data-sp]').forEach((a) => a.addEventListener('click', () => saveSettings({ splash: a.dataset.sp })));
  el.querySelector('[data-savep]').onclick = async () => {
    await saveSettings({ name: el.querySelector('#nm').value.trim() || 'Rui', dedication: el.querySelector('#ded').value.trim(), from: el.querySelector('#fr').value.trim() });
    toast('Guardado');
  };
}
export function renderSettings(el, ...a) {
  const r = renderSettingsInner(el, ...a);
  const v = (document.querySelector('script[type="module"][src*="assets/index-"]')?.getAttribute('src') || '').match(/index-([\w-]+)\.js/)?.[1] || 'dev';
  el.insertAdjacentHTML('beforeend', `<p class="xs muted" style="text-align:center;margin:18px 0 8px">Versão da app: ${esc(v)}</p>`);
  return r;
}
renderSettings.live = false;
