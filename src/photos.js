// Fotografias da abertura.
// - As que vêm com a app ficam em public/fotos/ e listadas em BUNDLED (com autorização do autor).
// - As escolhidas no iPhone ficam só no aparelho (IndexedDB), nunca no site.
import { createStore, get, set } from 'idb-keyval';
import { fileToJpegB64 } from './ai.js';

export const DEFAULT_CREDIT = 'João Mariano';

// { src: 'fotos/mariscadores-1.jpg', credit: 'João Mariano', caption: 'Mariscadores' }
export const BUNDLED = [];

const store = createStore('exlibris-fotos', 'fotos');
let mine = null;

export async function myPhotos() {
  if (!mine) mine = (await get('list', store)) || [];
  return mine;
}

export async function allPhotos() {
  const base = import.meta.env.BASE_URL || './';
  return [...BUNDLED.map((p) => ({ ...p, src: base + p.src, bundled: true })), ...(await myPhotos()).map((p) => ({ ...p, src: p.url }))];
}

export async function addPhotos(files, credit = DEFAULT_CREDIT) {
  const list = await myPhotos();
  for (const f of files) {
    const { url } = await fileToJpegB64(f, 1600);
    list.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), url, credit, addedAt: Date.now() });
  }
  await set('list', list, store);
  return list;
}

export async function removePhoto(id) {
  mine = (await myPhotos()).filter((p) => p.id !== id);
  await set('list', mine, store);
}

export async function setCredit(id, credit) {
  const p = (await myPhotos()).find((x) => x.id === id);
  if (p) { p.credit = credit; await set('list', mine, store); }
}
