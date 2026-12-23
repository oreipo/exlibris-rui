// Listas de livros publicadas no site (pasta listas/): a app vai buscá-las sozinha
// e junta os livros sem repetir. Cada lista tem uma versão; se mudar, volta a juntar
// (acerta cubos e prateleiras dos livros que já cá estão).
import { getSettings, saveSettings } from './db.js';
import { importSurvey } from './survey.js';
import { toast } from './ui.js';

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
      if (seen[item.file] === item.version) continue;
      const r = await fetch(`${base}${item.file}?v=${encodeURIComponent(item.version)}`, { cache: 'no-store' });
      if (!r.ok) continue;
      const data = await r.json();
      if (data.kind !== 'levantamento') continue;
      const out = await importSurvey(data);
      added += out.added;
      seen[item.file] = item.version;
      await saveSettings({ lists: seen });
    }
    if (added) toast(`Chegaram ${added} livros novos à biblioteca`, 4000);
  } catch { /* sem rede ou lista estragada: tenta da próxima vez */ } finally { busy = false; }
}
