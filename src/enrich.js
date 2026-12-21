// Fila em segundo plano: completar resumos, palavras-chave e temas de cada livro.
import { getBook, saveBook, library } from './db.js';
import { fetchDescription } from './books.js';
import { hasAI, enrich } from './ai.js';

const queue = [];
let running = false;
const status = new Map(); // id -> 'a tratar' | 'erro: …'

export function enrichStatus(id) { return status.get(id); }

export function allThemes() {
  const counts = new Map();
  for (const b of library()) for (const t of b.themes || []) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

export function needsEnrich(b) {
  if (b.wish || b.demo) return false;
  if (!b.summary) return true;
  return hasAI() && (b.summarySource !== 'ia' || b.quote === undefined);
}

export function queueEnrich(ids, { force = false } = {}) {
  for (const id of ids) {
    const b = getBook(id);
    if (!b) continue;
    if (!force && !needsEnrich(b)) continue;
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
    status.set(id, 'a tratar');
    try {
      if (!b.description) b.description = await fetchDescription(b);
      if (hasAI()) {
        const out = await enrich(b, allThemes().map(([t]) => t));
        Object.assign(b, {
          summary: out.summary,
          keywords: out.keywords,
          themes: out.themes,
          genre: out.genre,
          quote: out.quote?.trim() ? { text: out.quote.trim(), source: 'ia' } : (b.quote?.source === 'rui' ? b.quote : null),
          summarySource: 'ia',
        });
      } else if (!b.summary) {
        b.summary = b.description || '';
        b.summarySource = b.description ? 'editora' : '';
        b.keywords = b.keywords?.length ? b.keywords : (b.subjects || []).slice(0, 8);
      }
      status.delete(id);
      await saveBook(b);
    } catch (e) {
      status.set(id, `erro: ${e.message}`);
      // Erro de chave/ligação: parar a fila para não gastar pedidos.
      if (/chave|ligação|permissão/i.test(e.message)) { queue.length = 0; }
      await saveBook(b);
    }
  }
  running = false;
}
