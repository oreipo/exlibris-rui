// Encomendas automáticas: a app vai buscar a lista ao pequeno servidor (Google Apps Script)
// que lê os emails das livrarias na conta do Rui. Ver server/LEIA-ME.md.
import { allBooks, saveBook, getSettings, saveSettings } from './db.js';
import { byTitleAuthor, sameBook, spineColor } from './books.js';
import { toast } from './ui.js';

const STATUS_FROM_SERVER = { encomendado: 'encomendado', caminho: 'caminho', entregue: 'entregue', cancelado: 'cancelado' };
const RANK = { encomendado: 1, caminho: 2, entregue: 3, chegou: 4, cancelado: 5 };

export function autoOn() { return !!getSettings().ordersUrl; }

let inflight = null;
export function syncOrders(opts = {}) {
  if (!autoOn()) return Promise.resolve(null);
  if (!inflight) inflight = doSync(opts).finally(() => { inflight = null; });
  return inflight;
}

async function doSync({ now = false, quiet = false } = {}) {
  const url = getSettings().ordersUrl + (now ? '&agora=1' : '');
  let data;
  try {
    const r = await fetch(url, { redirect: 'follow' });
    data = await r.json();
  } catch {
    if (!quiet) toast('Não consegui ver as encomendas agora');
    return null;
  }
  if (data.error) { if (!quiet) toast('O endereço das encomendas já não é válido'); return null; }
  const news = [];
  for (const o of data.orders || []) {
    const books = o.books?.length ? o.books : [{ title: ['Encomenda', o.store, o.orderNumber && `nº ${o.orderNumber}`].filter(Boolean).join(' '), author: '', unknown: true }];
    for (let i = 0; i < books.length; i += 1) {
      const msg = await upsert(o, books[i], `${o.id}:${i}`);
      if (msg) news.push(msg);
    }
  }
  await saveSettings({ ordersSyncedAt: Date.now(), ordersCheckedAt: data.checkedAt || null });
  if (news.length && !quiet) toast(news.length === 1 ? news[0] : `${news.length} novidades nas encomendas`);
  return { orders: (data.orders || []).length, news };
}

async function upsert(o, item, autoId) {
  const status = STATUS_FROM_SERVER[o.status] || 'encomendado';
  const fields = {
    store: o.store || '', number: o.orderNumber || '', tracking: o.trackingNumber || '', carrier: o.carrier || '',
    eta: o.eta || '', auto: true, autoId, autoOrder: o.id,
  };
  const all = allBooks();
  let b = all.find((x) => x.order?.autoId === autoId)
    || (!item.unknown && all.find((x) => x.order && x.order.status !== 'chegou' && !x.order.autoId && sameBook(x, { title: item.title, authors: [item.author] })))
    || (o.orderNumber && all.find((x) => x.order && !x.order.autoId && x.order.number === o.orderNumber));

  if (!b) {
    if (status === 'cancelado') return null;
    let meta = null;
    if (!item.unknown) { try { meta = (await byTitleAuthor(item.title, item.author))[0]; } catch { /* sem rede */ } }
    const { source, gid, olkey, published, ...rest } = meta || {};
    b = {
      ...rest,
      title: meta?.title || item.title,
      authors: meta?.authors?.length ? meta.authors : (item.author ? [item.author] : []),
      wish: true,
      color: spineColor(item.title),
      order: { ...fields, status, date: Date.parse(o.date) || Date.now() },
    };
    await saveBook(b);
    return `Nova encomenda: «${b.title}»`;
  }

  const before = b.order?.status;
  if (before === 'chegou') { if (!b.order.autoId) { b.order = { ...b.order, ...fields, status: 'chegou' }; await saveBook(b); } return null; }
  const next = (RANK[status] || 0) > (RANK[before] || 0) ? status : before;
  const changed = next !== before || ['tracking', 'eta', 'store', 'number'].some((k) => fields[k] && fields[k] !== b.order?.[k]);
  if (!changed && b.order?.autoId) return null;
  b.order = { ...b.order, ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== '')), status: next };
  await saveBook(b);
  if (next !== before) {
    if (next === 'caminho') return `«${b.title}» já vem a caminho`;
    if (next === 'entregue') return `«${b.title}» foi entregue`;
    if (next === 'cancelado') return `«${b.title}»: encomenda cancelada`;
  }
  return null;
}

// Quando todos os livros de uma encomenda chegaram à estante, o servidor deixa de a mostrar
export function notifyArrived(book) {
  const id = book.order?.autoOrder;
  if (!id || !autoOn()) return;
  const rest = allBooks().filter((x) => x.order?.autoOrder === id && x.order.status !== 'chegou');
  if (!rest.length) fetch(`${getSettings().ordersUrl}&chegou=${encodeURIComponent(id)}`).catch(() => {});
}

export async function connect(url) {
  if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url) || !/[?&]t=/.test(url)) {
    toast('Este link não parece ser o das encomendas');
    return false;
  }
  await saveSettings({ ordersUrl: url });
  const r = await syncOrders({ now: true, quiet: true });
  if (!r) { toast('Ligado, mas ainda não consegui falar com o servidor'); return true; }
  toast(r.orders ? `Ligado! ${r.orders} ${r.orders === 1 ? 'encomenda encontrada' : 'encomendas encontradas'}` : 'Ligado! Ainda sem encomendas nos emails');
  return true;
}

export async function disconnect() { await saveSettings({ ordersUrl: '', ordersSyncedAt: null, ordersCheckedAt: null }); }
