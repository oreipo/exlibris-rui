import { getSettings, saveSettings } from './db.js';
// Fila em segundo plano: completar resumos, palavras-chave e temas de cada livro.
import { getBook, saveBook, library } from './db.js';
import { fetchDescription, searchGoogle } from './books.js';
import { isPortuguese, detectLang, translateToPt } from './lang.js';
import { hasAI, enrich, webSummary } from './ai.js';
import { waitsForSite } from './summaries.js';

const queue = [];
const forced = new Set(); // pedidos à mão, na página do livro
let running = false;
const status = new Map(); // id -> 'a tratar' | 'erro: …'

export function enrichStatus(id) { return status.get(id); }

export function allThemes() {
  const counts = new Map();
  for (const b of library()) for (const t of b.themes || []) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export function needsEnrich(b) {
  if (b.wish || b.demo || b.unknown) return false; // unknown: título por escrever
  if (b.summarySource === 'rui') return false; // escrito à mão: não mexer
  if (waitsForSite(b)) return false; // o resumo vai chegar pelo site
  if (!b.summary) return true;
  if (b.summarySource !== 'ia' && !isPortuguese(b.summary)) return true;
  // summaryV 2: resumos mais completos (27 dez); os antigos feitos pela IA são refeitos uma vez
  return hasAI() && (b.summarySource !== 'ia' || b.quote === undefined || b.summaryV !== 2);
}

export function queueEnrich(ids, { force = false } = {}) {
  for (const id of ids) {
    const b = getBook(id);
    if (!b) continue;
    if (b.unknown || (!force && !needsEnrich(b))) continue;
    if (force) forced.add(id);
    if (!queue.includes(id)) queue.push(id);
  }
  run();
}

export function queueLength() { return queue.length + (running ? 1 : 0); }

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    const id = queue.shift();
    const b = getBook(id);
    if (!b) continue;
    if (!forced.has(id) && !needsEnrich(b)) continue; // entretanto chegou o resumo do site
    forced.delete(id);
    status.set(id, 'a tratar');
    try {
      if (!b.description) b.description = await fetchDescription(b);
      if (hasAI()) {
        const out = await enrich(b, allThemes().map(([t]) => t));
        const mine = b.summarySource === 'rui';
        // Livro que a IA não conhece e sem descrição da editora: procurar na web
        if (!mine && !out.known && !(b.description || '').trim()) {
          try { const w = await webSummary(b); if (w) out.summary = w; } catch { /* fica o resumo curto */ }
        }
        Object.assign(b, {
          summary: mine ? b.summary : out.summary,
          keywords: out.keywords,
          themes: b.themesManual ? b.themes : out.themes,
          genre: out.genre,
          quote: b.quote?.source === 'rui' ? b.quote : (out.quote?.trim() ? { text: out.quote.trim(), source: 'ia' } : null),
          summarySource: mine ? 'rui' : 'ia',
          summaryV: 2,
          summarySite: false,
        });
      } else if (!b.summary || !isPortuguese(b.summary)) {
        const pt = await portugueseSummary(b);
        b.summary = pt.text;
        b.summarySource = pt.source;
        b.keywords = b.keywords?.length ? b.keywords : (b.subjects || []).filter(isPortuguese).slice(0, 8);
      }
      status.delete(id);
      if (getSettings().aiError) saveSettings({ aiError: null });
      await saveBook(b);
    } catch (e) {
      status.set(id, `erro: ${e.message}`);
      saveSettings({ aiError: { msg: e.message, at: Date.now() } });
      // Erro de chave/ligação: parar a fila para não gastar pedidos.
      if (/chave|ligação|permissão/i.test(e.message)) { queue.length = 0; }
      await saveBook(b);
    }
  }
  running = false;
}

// Sem IA: 1) descrição que já está em português; 2) outra edição portuguesa no Google Books; 3) tradução automática.
async function portugueseSummary(b) {
  if (b.description && isPortuguese(b.description)) return { text: b.description, source: 'editora' };
  const author = (b.authors || [])[0] || '';
  const res = await searchGoogle(`intitle:${b.title}${author ? ` inauthor:${author}` : ''}`, { max: 10, lang: 'pt' });
  const hit = res.find((r) => r.description && r.description.length > 80 && isPortuguese(r.description));
  if (hit) return { text: hit.description, source: 'editora' };
  if (b.description) {
    try {
      const t = await translateToPt(b.description.slice(0, 2500), detectLang(b.description));
      if (t) return { text: t, source: 'traduzido' };
    } catch { /* sem tradução */ }
  }
  return { text: '', source: '' };
}
