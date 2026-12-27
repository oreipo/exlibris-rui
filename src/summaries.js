// Resumos escritos à parte e publicados no site (pasta resumos/): chegam prontos, sem gastar a chave da IA.
// Nunca mudam o que foi escrito ou corrigido à mão neste aparelho.
import { getSettings, saveSettings, getBook, saveBook } from './db.js';

const key = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const base = () => import.meta.env.BASE_URL + 'resumos/';

/** Livros cujo resumo ainda vai chegar pelo site: a IA do telemóvel não os trata (a não ser que se peça nesse livro). */
export function waitsForSite(b) {
  return !b.edited && (getSettings().summariesPending || []).includes(b.id);
}

async function readIndex() {
  const res = await fetch(`${base()}index.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) return null;
  const index = await res.json();
  if (JSON.stringify(index.pending || []) !== JSON.stringify(getSettings().summariesPending || [])) await saveSettings({ summariesPending: index.pending || [] });
  return index;
}

/** Antes de juntar as listas: saber que livros vão receber resumo daqui. */
export async function loadPending() { try { return await readIndex(); } catch { return null; } }

async function applyOne(r) {
  const b = getBook(r.id);
  if (!b || b.unknown || key(b.title) !== key(r.title)) return false; // título corrigido: o resumo já não serve
  const next = { ...b };
  // Autor encontrado por pesquisa, só para livros que não o tinham na lombada
  if (r.authors && !b.edited && !(b.read?.author || '').trim() && !b.siteAuthorDone) {
    Object.assign(next, { authors: r.authors, authorFound: true, siteAuthorDone: true });
  }
  // Dúvida para o Rui confirmar: aparece uma vez; depois de confirmada não volta
  if (r.note && !b.edited && b.siteNote !== r.note && (b.check || !b.siteNote)) Object.assign(next, { check: true, checkNote: r.note, siteNote: r.note });
  // Resumo: não mexe no que foi escrito à mão nem no que a IA deste telemóvel já fez com o pedido novo
  const own = b.summarySource === 'rui' || (b.summary && b.summarySource === 'ia' && b.summaryV === 2 && !b.summarySite);
  if (r.summary && !own && b.summary !== r.summary) {
    Object.assign(next, {
      summary: r.summary, summarySource: 'ia', summaryV: 2, summarySite: true,
      keywords: r.keywords || [], genre: r.genre || '',
      themes: b.themesManual ? b.themes : r.themes || [],
      quote: b.quote?.source === 'rui' ? b.quote : r.quote ? { text: r.quote, source: 'ia' } : null,
    });
  }
  if (Object.keys(next).every((k) => next[k] === b[k])) return false;
  await saveBook(next);
  return true;
}

let busy = false;
export async function syncSummaries() {
  if (busy || !navigator.onLine) return;
  busy = true;
  try {
    const index = await readIndex();
    // Uma lista de livros nova ou mudada faz reler os resumos, para chegarem aos livros que acabaram de entrar
    const lists = Object.values(getSettings().lists || {}).join(',');
    for (const item of index?.files || []) {
      const mark = `${item.version}|${lists}`;
      if (getSettings().summaries?.[item.file] === mark) continue;
      const r = await fetch(`${base()}${item.file}?v=${encodeURIComponent(item.version)}`, { cache: 'no-store' });
      if (!r.ok) continue;
      for (const x of (await r.json()).books || []) await applyOne(x);
      await saveSettings({ summaries: { ...(getSettings().summaries || {}), [item.file]: mark } });
    }
  } catch { /* sem rede: tenta da próxima vez */ } finally { busy = false; }
}
