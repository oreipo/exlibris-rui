// Listas de livros publicadas no site (pasta listas/): a app vai buscá-las sozinha
// e junta os livros sem repetir. Cada lista tem uma versão; se mudar, volta a juntar
// (acerta cubos e prateleiras dos livros que já cá estão).
import { getSettings, saveSettings, getBook, deleteBook } from './db.js';
import { importSurvey } from './survey.js';
import { toast } from './ui.js';

// Mudar este sufixo faz com que as listas já lidas sejam lidas outra vez (n2: notas do que há a confirmar)
const READ = '#n2';
let busy = false;
export async function syncLists() {
  if (busy || !navigator.onLine) return;
  busy = true;
  try {
    const base = import.meta.env.BASE_URL + 'listas/';
    const res = await fetch(`${base}index.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const index = await res.json();
    const seen = { ...(getSettings().lists || {}) };
    let added = 0;
    for (const item of index.lists || []) {
      if (seen[item.file] === item.version + READ) continue;
      const r = await fetch(`${base}${item.file}?v=${encodeURIComponent(item.version)}`, { cache: 'no-store' });
      if (!r.ok) continue;
      const data = await r.json();
      if (data.kind !== 'levantamento') continue;
      const out = await importSurvey(data);
      added += out.added;
      seen[item.file] = item.version + READ;
      await saveSettings({ lists: seen });
    }
    // Listas retiradas (ex.: a de teste, trocada pelo levantamento verdadeiro): tirar esses livros,
    // exceto os que tenham coisas feitas à mão (citações, empréstimo, edição, lido)
    const gone = { ...(getSettings().listsRemoved || {}) };
    let removed = 0;
    for (const file of index.removed || []) {
      if (gone[file]) continue;
      const r = await fetch(`${base}${file}?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) continue;
      const data = await r.json();
      for (const raw of data.books || []) {
        const b = getBook(raw.id);
        if (!b) continue;
        const touched = b.edited || b.quotes?.length || b.quote?.source === 'rui' || b.loan?.to || b.loanHistory?.length || (b.status && b.status !== 'porler') || b.fav || b.coverPhoto || b.notes;
        if (!touched) { await deleteBook(b.id); removed += 1; }
      }
      gone[file] = Date.now();
      delete seen[file.split('/').pop()];
      await saveSettings({ listsRemoved: gone, lists: seen });
    }
    if (added) toast(`Chegaram ${added} livros novos à biblioteca`, 4000);
    else if (removed) toast(`Saíram ${removed} livros da lista de teste`, 4000);
  } catch { /* sem rede ou lista estragada: tenta da próxima vez */ } finally { busy = false; }
}
