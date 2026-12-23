// Armazenamento local (IndexedDB) — tudo fica no iPhone.
import { createStore, get, set, del, entries, clear } from 'idb-keyval';

const booksStore = createStore('exlibris-livros', 'livros');
const metaStore = createStore('exlibris-meta', 'meta');

let cache = null; // Map id -> livro
const listeners = new Set();

export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { listeners.forEach((fn) => fn()); }

export async function loadAll() {
  if (cache) return cache;
  const all = await entries(booksStore);
  cache = new Map(all);
  return cache;
}

export function allBooks() { return cache ? [...cache.values()] : []; }
export function library() { return allBooks().filter((b) => !b.wish && !b.quotesOnly); }
/** Livros com citações: os da biblioteca e os registos só de citações (livros que ele não tem). */
export function quoteBooks() { return allBooks().filter((b) => !b.wish); }
export function wishlist() { return allBooks().filter((b) => b.wish); }
export function getBook(id) { return cache?.get(id); }

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export async function saveBook(book) {
  book.updatedAt = Date.now();
  if (!book.id) book.id = newId();
  if (!book.addedAt) book.addedAt = Date.now();
  cache.set(book.id, book);
  await set(book.id, book, booksStore);
  emit();
  return book;
}

export async function saveMany(books) {
  for (const b of books) {
    b.updatedAt = Date.now();
    if (!b.id) b.id = newId();
    if (!b.addedAt) b.addedAt = Date.now();
    cache.set(b.id, b);
    await set(b.id, b, booksStore);
  }
  emit();
}

export async function deleteBook(id) {
  cache.delete(id);
  await del(id, booksStore);
  emit();
}

// ---------- Definições e casa (divisões / estantes) ----------
const DEFAULT_SETTINGS = {
  name: 'Rui',
  from: 'Vasco',
  dedication: 'Para quem guarda mundos inteiros em estantes. Que nunca te falte um livro à mão.',
  apiKey: '',
  model: 'claude-opus-5-5',
  seenSplash: false,
  lastLoc: null,
};

const DEFAULT_HOUSE = {
  rooms: [
    { id: 'sala', name: 'Sala', cases: [{ id: 'sala-1', name: 'Estante 1', note: '', shelves: 5 }] },
  ],
};

let settings = null;
let house = null;

export async function loadMeta() {
  settings = { ...DEFAULT_SETTINGS, ...((await get('settings', metaStore)) || {}) };
  house = (await get('house', metaStore)) || structuredClone(DEFAULT_HOUSE);
  return { settings, house };
}
export function getSettings() { return settings; }
export async function saveSettings(patch) {
  settings = { ...settings, ...patch };
  await set('settings', settings, metaStore);
  emit();
}
export function getHouse() { return house; }
export async function saveHouse(h) {
  house = h;
  await set('house', house, metaStore);
  emit();
}

// ---------- Cópia de segurança ----------
export function exportBackup() {
  const { apiKey, ordersUrl, ...safeSettings } = settings;
  return {
    app: 'exlibris-rui',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    house,
    books: allBooks(),
  };
}

export async function importBackup(data, { replace = false } = {}) {
  if (!data || data.app !== 'exlibris-rui' || !Array.isArray(data.books)) {
    throw new Error('Este ficheiro não parece ser uma cópia da biblioteca.');
  }
  if (data.kind === 'levantamento') {
    // Levantamento (feito noutro telemóvel ou a partir de fotos): junta estantes e livros sem repetir
    const { importSurvey } = await import('./survey.js');
    return importSurvey(data);
  }
  if (replace) {
    await clear(booksStore);
    cache = new Map();
  }
  {
    if (data.house) await saveHouse(data.house);
    if (data.settings) await saveSettings({ ...data.settings, apiKey: settings.apiKey, ordersUrl: settings.ordersUrl });
  }
  await saveMany(data.books);
  return data.books.length;
}
