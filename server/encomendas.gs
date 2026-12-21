/**
 * Ex libris · Encomendas automáticas
 *
 * Pequeno servidor gratuito que corre na conta Google (Gmail) do Rui, em script.google.com.
 * De 30 em 30 minutos:
 *   1. procura no Gmail os emails das livrarias (Wook, Bertrand, Fnac, Almedina, Amazon…) e da CTT;
 *   2. percebe que livros são, a loja, o nº da encomenda e o nº de envio (com IA, se houver chave);
 *   3. vê o estado do envio (encomendado › a caminho › entregue);
 *   4. guarda tudo num ficheiro no Google Drive do Rui.
 * A app no iPhone vai buscar essa lista com um endereço secreto (só ela o conhece).
 *
 * Não há aqui nenhuma chave nem senha: a chave de IA (opcional) fica nas
 * Propriedades do script, dentro da conta do Rui. Instruções em server/LEIA-ME.md.
 */

const APP_URL = 'https://oreipo.github.io/exlibris-rui/';
const MODEL = 'claude-opus-5-5';
const FILE_NAME = 'exlibris-encomendas.json';

// Remetentes que contam como encomendas de livros. Acrescenta aqui outras lojas.
const SENDERS = [
  'wook.pt', 'bertrand.pt', 'fnac.pt', 'almedina.net', 'amazon.es', 'amazon.com', 'amazon.co.uk',
  'livrariaferin.pt', 'livrarialeitura.pt', 'bookdepository.com', 'kuantokusta.pt', 'worten.pt',
  'ctt.pt', 'dpd.pt', 'gls-portugal.pt', 'ups.com', 'correos.es',
];
// Emails reencaminhados à mão (de outras lojas) também contam se tiverem a etiqueta "Livros".
const LABEL = 'Livros';
const DAYS = 120;

// ---------------- Configuração (correr uma vez) ----------------

function configurar() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('TOKEN')) p.setProperty('TOKEN', Utilities.getUuid().replace(/-/g, ''));
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('verificar').timeBased().everyMinutes(30).create();
  verificar();
  Logger.log('Pronto. Agora: Implementar › Nova implementação › Aplicação Web (Executar como: eu; Quem tem acesso: Qualquer pessoa). Depois corre "enviarLigacao".');
}

// Manda por email (para esta mesma conta) o link que liga a app. Abrir no iPhone do Rui.
function enviarLigacao() {
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  const url = ScriptApp.getService().getUrl();
  if (!token || !url) throw new Error('Primeiro corre "configurar" e implementa como Aplicação Web.');
  const link = `${APP_URL}#/ligar?u=${encodeURIComponent(`${url}?t=${token}`)}`;
  Logger.log(link);
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: 'Ex libris: ligar as encomendas automáticas',
    htmlBody: `<p>Abre este link no iPhone, no Safari (ou na app Ex libris já instalada):</p><p><a href="${link}">Ligar as encomendas automáticas</a></p><p style="color:#888">Não partilhes este link: dá acesso à lista de encomendas.</p>`,
  });
}

// ---------------- Endereço que a app consulta ----------------

function doGet(e) {
  const p = PropertiesService.getScriptProperties();
  if (!e || !e.parameter || e.parameter.t !== p.getProperty('TOKEN')) return json({ error: 'sem acesso' });
  if (e.parameter.agora) { try { verificar(); } catch (err) { /* devolve o que houver */ } }
  if (e.parameter.chegou) markArrived(e.parameter.chegou);
  const data = load();
  return json({ orders: data.orders.filter((o) => !o.hidden), checkedAt: data.checkedAt, ai: !!p.getProperty('ANTHROPIC_KEY') });
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------- Trabalho periódico ----------------

function verificar() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const data = load();
    const seen = new Set(data.seen);
    const q = `(${SENDERS.map((s) => `from:${s}`).join(' OR ')} OR label:${LABEL}) newer_than:${DAYS}d`;
    const threads = GmailApp.search(q, 0, 60);
    let n = 0;
    for (const th of threads) {
      for (const m of th.getMessages()) {
        const id = m.getId();
        if (seen.has(id) || n >= 25) continue; // no máximo 25 emails novos por volta
        n += 1;
        try { applyEmail(data, readEmail(m)); } catch (err) { Logger.log(`Email ${id}: ${err}`); }
        seen.add(id);
      }
    }
    checkCarriers(data);
    data.seen = [...seen].slice(-800);
    data.checkedAt = new Date().toISOString();
    save(data);
  } finally {
    lock.releaseLock();
  }
}

function readEmail(m) {
  const text = `De: ${m.getFrom()}\nAssunto: ${m.getSubject()}\nData: ${m.getDate().toISOString()}\n\n${m.getPlainBody() || ''}`.slice(0, 14000);
  const key = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_KEY');
  const parsed = key ? withAI(text, key) : withRules(text, m.getFrom());
  parsed.date = m.getDate().toISOString();
  return parsed;
}

// ---------------- Perceber o email ----------------

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['isBookOrder', 'books', 'store', 'orderNumber', 'trackingNumber', 'carrier', 'eta', 'status'],
  properties: {
    isBookOrder: { type: 'boolean', description: 'true se o email é sobre uma encomenda ou envio que inclui livros (confirmação, envio, entrega, aviso da transportadora)' },
    books: {
      type: 'array',
      description: 'Só livros (ignora portes, sacos, outros artigos). Vazio se o email não diz quais são (ex.: aviso da CTT).',
      items: { type: 'object', additionalProperties: false, required: ['title', 'author'], properties: { title: { type: 'string' }, author: { type: 'string' } } },
    },
    store: { type: 'string', description: 'Nome da loja, vazio se não se sabe' },
    orderNumber: { type: 'string' },
    trackingNumber: { type: 'string', description: 'Número de seguimento do envio, vazio se ainda não há' },
    carrier: { type: 'string', description: 'Transportadora (CTT, DPD, GLS, UPS…), vazio se não se sabe' },
    eta: { type: 'string', description: 'Data prevista de entrega em AAAA-MM-DD, vazio se não há' },
    status: { type: 'string', enum: ['encomendado', 'caminho', 'entregue', 'cancelado'], description: 'Estado que este email indica' },
  },
};

function withAI(text, key) {
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
    payload: JSON.stringify({
      model: MODEL,
      max_tokens: 4000,
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: 'Lês emails de encomendas de livros de um leitor português e extrais os dados. Títulos como aparecem no email.',
      messages: [{ role: 'user', content: text }],
    }),
  });
  const body = JSON.parse(res.getContentText());
  if (res.getResponseCode() !== 200 || body.stop_reason === 'refusal' || body.stop_reason === 'max_tokens') {
    Logger.log(`IA falhou (${res.getResponseCode()}): ${res.getContentText().slice(0, 300)}`);
    return withRules(text, '');
  }
  const out = (body.content || []).find((c) => c.type === 'text');
  return JSON.parse(out.text);
}

const TRACK = [
  { carrier: 'CTT', re: /\b([A-Z]{2}\d{9}PT)\b/ },
  { carrier: 'Correos', re: /\b([A-Z]{2}\d{9}ES)\b/ },
  { carrier: 'Internacional', re: /\b([A-Z]{2}\d{9}[A-Z]{2})\b/ },
  { carrier: 'DPD', re: /\b(0\d{13}[A-Z]?)\b/ },
  { carrier: 'UPS', re: /\b(1Z[0-9A-Z]{16})\b/ },
];

// Sem IA: regras simples (apanha a loja, os números e o estado; o título vem do assunto)
function withRules(text, from) {
  const up = text.toUpperCase();
  const low = text.toLowerCase();
  let trackingNumber = '', carrier = '';
  for (const t of TRACK) { const m = up.match(t.re); if (m) { trackingNumber = m[1]; carrier = t.carrier; break; } }
  const num = text.match(/encomenda[ \t]*(?:n\.?[ \t]*º|nº|n\.|número|#)?[ \t]*:?[ \t]*#?([A-Z0-9-]*\d[A-Z0-9-]{3,})/i) || text.match(/order[ \t]*(?:#|number|n\.?º)?[ \t]*:?[ \t]*#?([0-9]{3}-[0-9]{7}-[0-9]{7}|[A-Z0-9-]*\d[A-Z0-9-]{4,})/i);
  const stores = { wook: 'Wook', bertrand: 'Bertrand', fnac: 'Fnac', almedina: 'Almedina', amazon: 'Amazon', worten: 'Worten' };
  const key = Object.keys(stores).find((k) => (from + low).includes(k));
  let status = 'encomendado';
  if (/entregue|foi entregue|delivered|entregámos/.test(low)) status = 'entregue';
  else if (/enviad|expedid|a caminho|em trânsito|em transito|shipped|saiu para entrega|em distribuição/.test(low)) status = 'caminho';
  if (/cancelad/.test(low)) status = 'cancelado';
  const subject = (text.match(/Assunto: (.*)/) || [])[1] || '';
  const isBookOrder = !!(key || trackingNumber || num) && !/newsletter|promo|desconto|campanha|novidades/i.test(subject);
  return { isBookOrder, books: [], subject, store: key ? stores[key] : '', orderNumber: num ? num[1] : '', trackingNumber, carrier, eta: '', status };
}

// ---------------- Juntar ao que já se sabe ----------------

const RANK = { encomendado: 1, caminho: 2, entregue: 3, cancelado: 4 };

function applyEmail(data, p) {
  if (!p.isBookOrder) return;
  const same = (o) => (p.orderNumber && o.orderNumber === p.orderNumber) || (p.trackingNumber && o.trackingNumber === p.trackingNumber);
  let o = data.orders.find(same);
  if (!o) {
    // Um aviso da transportadora sem livros nem nº de encomenda não chega para criar uma encomenda
    if (!p.books.length && !p.orderNumber) return;
    o = { id: Utilities.getUuid().slice(0, 8), books: [], store: '', orderNumber: '', trackingNumber: '', carrier: '', eta: '', status: 'encomendado', date: p.date, events: [] };
    data.orders.push(o);
  }
  if (p.books.length && !o.books.length) o.books = p.books;
  for (const k of ['store', 'orderNumber', 'trackingNumber', 'carrier', 'eta']) if (p[k]) o[k] = p[k];
  if ((RANK[p.status] || 0) > (RANK[o.status] || 0)) {
    o.status = p.status;
    o.events.push({ status: p.status, at: p.date, from: 'email' });
  }
  o.updatedAt = new Date().toISOString();
}

// Para envios dos CTT que ainda não foram entregues, espreita a página pública de seguimento
function checkCarriers(data) {
  for (const o of data.orders) {
    if (o.status !== 'caminho' || !/PT$/.test(o.trackingNumber || '')) continue;
    try {
      const n = encodeURIComponent(o.trackingNumber);
      const html = UrlFetchApp.fetch(`https://appserver.ctt.pt/CustomerArea/PublicArea_Detail?ObjectCodeInput=${n}&SearchInput=${n}`, { muteHttpExceptions: true }).getContentText().toLowerCase();
      if (/objeto entregue|entregue ao destinat|foi entregue/.test(html)) {
        o.status = 'entregue';
        o.events.push({ status: 'entregue', at: new Date().toISOString(), from: 'ctt' });
        o.updatedAt = new Date().toISOString();
      }
    } catch (err) { /* página indisponível: tenta na próxima volta */ }
  }
}

function markArrived(id) {
  const data = load();
  const o = data.orders.find((x) => x.id === id);
  if (o) { o.hidden = true; save(data); }
}

// ---------------- Guardar no Google Drive ----------------

function file() {
  const it = DriveApp.getFilesByName(FILE_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFile(FILE_NAME, JSON.stringify({ orders: [], seen: [] }), 'application/json');
}

function load() {
  try { const d = JSON.parse(file().getBlob().getDataAsString()); d.orders = d.orders || []; d.seen = d.seen || []; return d; } catch (e) { return { orders: [], seen: [] }; }
}

function save(d) { file().setContent(JSON.stringify(d)); }
