// Fotografias da abertura.
// - As que vêm com a app ficam em public/fotos/ e listadas em BUNDLED (com autorização do autor).
// - As escolhidas no iPhone ficam só no aparelho (IndexedDB), nunca no site.
import { createStore, get, set } from 'idb-keyval';
import { fileToJpegB64 } from './ai.js';

export const DEFAULT_CREDIT = 'João Mariano';

// Mariscadores, de João Mariano (amigo do Rui; usadas com autorização).
// hero: grande o suficiente para ecrã inteiro. print: pequenas, mostradas como provas em papel.
export const BUNDLED = [
  { src: 'fotos/mariscador-rochedo.jpg', credit: 'João Mariano', caption: 'Mariscadores', hero: true, size: 'auto 130%', pos: '56% 100%' },
  { src: 'fotos/mariscador-falesia.jpg', credit: 'João Mariano', print: true },
  { src: 'fotos/mariscadores-tres.jpg', credit: 'João Mariano', print: true },
  { src: 'fotos/mariscador-espuma.jpg', credit: 'João Mariano', print: true },
  { src: 'fotos/mariscadores-onda.jpg', credit: 'João Mariano', print: true },
];

const store = createStore('exlibris-fotos', 'fotos');
let mine = null;

export async function myPhotos() {
  if (!mine) mine = (await get('list', store)) || [];
  return mine;
}

const base = () => import.meta.env.BASE_URL || './';

// Fotos para ecrã inteiro: as grandes que vêm com a app e as escolhidas no iPhone
export async function allPhotos() {
  return [...BUNDLED.filter((p) => p.hero).map((p) => ({ ...p, src: base() + p.src, bundled: true })), ...(await myPhotos()).map((p) => ({ ...p, src: p.url }))];
}

export function prints() { return BUNDLED.filter((p) => p.print).map((p) => ({ ...p, src: base() + p.src })); }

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
