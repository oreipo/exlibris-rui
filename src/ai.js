// IA (Claude): ler lombadas, resumos/temas e sugestões. A chave fica só neste aparelho.
import Anthropic from '@anthropic-ai/sdk';
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { getSettings } from './db.js';

export function hasAI() { return !!getSettings()?.apiKey; }

function client() {
  const { apiKey } = getSettings();
  if (!apiKey) throw new Error('Falta a chave da IA. Vai a Listas › Definições.');
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

async function ask({ content, schema, effort = 'low', maxTokens = 16000, system }) {
  const { model } = getSettings();
  let res;
  try {
    const m = model || 'claude-opus-5-5';
    // O Haiku não tem modelo de recurso no servidor: só Opus/Sonnet levam "fallbacks"
    const fb = /haiku/.test(m) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
    res = await client().beta.messages.parse({
      model: m,
      max_tokens: maxTokens,
      ...fb,
      system,
      output_config: { effort, format: betaJSONSchemaOutputFormat(schema) },
      messages: [{ role: 'user', content }],
    });
  } catch (e) {
    throw new Error(friendlyError(e));
  }
  if (res.stop_reason === 'refusal') throw new Error('A IA não conseguiu tratar este pedido.');
  if (res.stop_reason === 'max_tokens') throw new Error('A resposta da IA ficou cortada. Tenta com menos livros por foto.');
  if (!res.parsed_output) throw new Error('A IA respondeu num formato inesperado.');
  return res.parsed_output;
}

function friendlyError(e) {
  const msg = String(e?.message || '');
  if (/credit balance/i.test(msg)) return 'A conta da IA não tem créditos. Carrega créditos em console.anthropic.com (Plans & Billing).';
  if (e instanceof Anthropic.NotFoundError) return 'Este modelo não está disponível para esta chave. Experimenta outro modelo nas Definições.';
  if (e instanceof Anthropic.AuthenticationError) return 'A chave da IA não é válida. Confirma-a nas Definições.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'A chave da IA não tem permissão para este modelo.';
  if (e instanceof Anthropic.RateLimitError) return 'Muitos pedidos seguidos. Espera um minuto e tenta outra vez.';
  if (e instanceof Anthropic.APIConnectionError) return 'Sem ligação à internet.';
  if (e instanceof Anthropic.APIError) return `Erro da IA (${e.status ?? '?'}): ${e.message}`;
  return e?.message || 'Erro desconhecido.';
}

const SYSTEM = 'És o bibliotecário pessoal de um leitor português. Escreves sempre em português de Portugal (nunca do Brasil): "facto", "equipa", "ecrã", "autocarro".';

// ---------- 1. Ler lombadas ----------
const SPINES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['books'],
  properties: {
    books: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cubeRow', 'cubeCol', 'position', 'title', 'author', 'confidence', 'alternatives'],
        properties: {
          cubeRow: { type: 'integer', description: 'Em que fila de compartimentos/prateleiras da FOTO está, a contar de cima, a começar em 1 (a fila mais acima que aparece na foto, mesmo cortada, é a 1)' },
          cubeCol: { type: 'integer', description: 'Em que coluna de compartimentos da FOTO está, a contar da esquerda, a começar em 1. Se a estante não tem divisórias verticais, é sempre 1' },
          position: { type: 'integer', description: 'Ordem dentro desse compartimento, da esquerda para a direita, a começar em 1' },
          title: { type: 'string' },
          author: { type: 'string', description: 'Vazio se não se vê' },
          confidence: { type: 'string', enum: ['alta', 'baixa'] },
          alternatives: {
            type: 'array',
            description: 'Só se confidence for baixa: até 3 leituras alternativas plausíveis',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'author'],
              properties: { title: { type: 'string' }, author: { type: 'string' } },
            },
          },
        },
      },
    },
  },
};

export async function readSpines(imageB64, mediaType = 'image/jpeg') {
  const out = await ask({
    system: SYSTEM,
    effort: 'high',
    schema: SPINES_SCHEMA,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageB64 } },
      {
        type: 'text',
        text:
          'Esta foto mostra uma estante com lombadas de livros. Pode ser uma estante de cubos (compartimentos em grelha) e a foto pode apanhar vários cubos de uma vez, ' +
          'incluindo cubos cortados nas margens. A foto pode estar escura, tremida ou de lado.\n\n' +
          'Para cada livro diz em que compartimento da foto está (cubeRow a contar de cima, cubeCol a contar da esquerda, ambos a começar em 1) ' +
          'e a ordem dentro do compartimento, da esquerda para a direita.\n\n' +
          'Regras:\n' +
          '- Lê o título e o autor tal como estão escritos. Os livros podem estar em português, inglês, espanhol ou outra língua: não traduzas.\n' +
          '- As lombadas costumam ter o texto na vertical; há livros inclinados ou deitados. Roda mentalmente a imagem para ler.\n' +
          '- Usa o teu conhecimento de livros reais para completar títulos cortados, desfocados ou abreviados, e o autor quando só se vê o título (ou o contrário). ' +
          'Quando não tiveres a certeza, marca confidence "baixa" e dá até 3 alternativas plausíveis.\n' +
          '- Inclui também os livros de que só consegues ler parte, com confidence "baixa", mas não inventes livros onde não se lê nada.\n' +
          '- Não repitas o mesmo livro. Ignora objetos que não sejam livros, editoras e números de coleção.\n' +
          'Se não houver livros, devolve uma lista vazia.',
      },
    ],
  });
  return out.books.sort((a, b) => a.cubeRow - b.cubeRow || a.cubeCol - b.cubeCol || a.position - b.position);
}

// ---------- 1b. Ler uma citação numa foto de página ----------
const PAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['marked', 'passages', 'page'],
  properties: {
    marked: { type: 'string', description: 'Texto sublinhado, marcado, entre parênteses a lápis ou apontado com o dedo, palavra por palavra. Vazio se nada estiver marcado.' },
    passages: { type: 'array', items: { type: 'string' }, description: 'Até 4 frases ou passagens curtas (máx. 60 palavras cada) desta página que dariam boas citações, palavra por palavra, pela ordem em que aparecem' },
    page: { type: 'string', description: 'Número da página se aparecer, senão vazio' },
  },
};

export async function readQuotePhoto(imageB64, book) {
  return ask({
    system: SYSTEM,
    effort: 'medium',
    schema: PAGE_SCHEMA,
    content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageB64 } },
      {
        type: 'text',
        text:
          `Foto de uma página do livro «${book.title}»${book.authors?.length ? ` de ${book.authors.join(', ')}` : ''}. O leitor quer guardar uma citação. ` +
          'Transcreve exatamente o que está escrito, na língua original, sem traduzir nem corrigir. Junta as palavras cortadas por hífen no fim da linha e tira as quebras de linha. ' +
          'Se houver texto sublinhado, marcado ou apontado, põe-no em "marked". A foto pode estar torta, escura ou desfocada; não inventes palavras que não se leem.',
      },
    ],
  });
}

// ---------- 2. Resumo, palavras-chave e temas ----------
const ENRICH_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['known', 'summary', 'keywords', 'themes', 'genre', 'quote'],
  properties: {
    known: { type: 'boolean', description: 'true se conheces mesmo este livro (não só o autor ou o título)' },
    summary: { type: 'string', description: 'Resumo sem spoilers, 160 a 230 palavras, PT-PT, em 2 ou 3 parágrafos separados por linha em branco' },
    keywords: { type: 'array', items: { type: 'string' }, description: '6 a 8 palavras-chave curtas (pessoas, lugares, épocas, conceitos)' },
    themes: { type: 'array', items: { type: 'string' }, description: '3 a 5 temas, cada um com 1 a 4 palavras' },
    genre: { type: 'string', description: 'Género principal numa ou duas palavras' },
    quote: { type: 'string', description: 'Uma citação curta e verdadeira do livro (máx. 40 palavras), na edição portuguesa se a conheceres. Só se tiveres a certeza de que é real e deste livro; caso contrário, string vazia. Nunca inventes.' },
  },
};

export async function enrich(book, existingThemes = []) {
  const info = [
    `Título: ${book.title}`,
    book.authors?.length && `Autor: ${book.authors.join(', ')}`,
    book.year && `Ano: ${book.year}`,
    book.description && `Descrição da editora: ${book.description.slice(0, 2500)}`,
    book.subjects?.length && `Categorias: ${book.subjects.join(', ')}`,
  ].filter(Boolean).join('\n');
  const reuse = existingThemes.length
    ? `\n\nTemas já usados noutros livros desta biblioteca (reutiliza o mesmo nome quando o tema for o mesmo, para os livros se ligarem): ${existingThemes.slice(0, 60).join('; ')}`
    : '';
  return ask({
    system: SYSTEM,
    effort: 'medium',
    schema: ENRICH_SCHEMA,
    maxTokens: 8000,
    content: [{
      type: 'text',
      text: `Faz a ficha deste livro para a biblioteca de casa de um leitor culto e curioso.\n\n${info}${reuse}\n\n${SUMMARY_RULES}`,
    }],
  });
}

const SUMMARY_RULES = `Como escrever o resumo:
- Concreto e específico deste livro: de que trata, quem são as pessoas ou personagens principais, onde e quando se passa, a tese ou a pergunta central, o que se aprende ou o que acontece no início (sem contar o fim).
- Um parágrafo sobre o autor e o contexto (quem é, porque escreveu este livro, como foi recebido), só com factos de que tenhas a certeza.
- Nada de frases feitas que servem para qualquer livro ("uma obra que convida à reflexão", "uma viagem fascinante", "leitura obrigatória", "neste livro, o autor…"). Nada de adjetivos vazios.
- Se não conheces o livro e a informação dada é pouca, diz só o que se sabe com segurança, em menos palavras, sem inventar.`;

// Resumo com pesquisa na web, para livros que a IA não conhece (cerca de 2 a 3 cêntimos por livro)
export async function webSummary(book) {
  const { model } = getSettings();
  const m = model || 'claude-opus-5-5';
  const fb = /haiku/.test(m) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
  const messages = [{ role: 'user', content: `Procura na web informação sobre este livro e escreve o resumo para a ficha da biblioteca de casa.\n\nTítulo: ${book.title}\nAutor: ${(book.authors || []).join(', ')}${book.year ? `\nAno: ${book.year}` : ''}${book.publisher ? `\nEditora: ${book.publisher}` : ''}\n\n${SUMMARY_RULES}\n\nResponde APENAS com o resumo (160 a 230 palavras, 2 ou 3 parágrafos), sem títulos nem fontes. Se não encontrares nada sobre este livro, responde só: NADA` }];
  let res;
  try {
    for (let i = 0; i < 3; i++) {
      res = await client().beta.messages.create({ model: m, max_tokens: 6000, ...fb, system: SYSTEM, output_config: { effort: 'low' }, tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 2 }], messages });
      if (res.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: res.content });
    }
  } catch (e) { throw new Error(friendlyError(e)); }
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  return /^NADA\b/.test(text) || text.length < 80 ? '' : text;
}

// ---------- Ficha de livro a partir de uma foto (capa, contracapa ou página de rosto) ----------
const BOOKPHOTO_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['title', 'subtitle', 'authors', 'publisher', 'year', 'isbn', 'collection'],
  properties: {
    title: { type: 'string', description: 'Título exatamente como aparece' },
    subtitle: { type: 'string' },
    authors: { type: 'array', items: { type: 'string' } },
    publisher: { type: 'string', description: 'Editora, se aparecer' },
    year: { type: 'string', description: 'Ano, só se aparecer' },
    isbn: { type: 'string', description: 'ISBN só com algarismos (e X), se aparecer' },
    collection: { type: 'string', description: 'Coleção, se aparecer' },
  },
};
export async function readBookPhoto(imageB64, mediaType = 'image/jpeg') {
  return ask({
    system: SYSTEM, effort: 'low', schema: BOOKPHOTO_SCHEMA, maxTokens: 3000,
    content: [
      { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageB64 } },
      { type: 'text', text: 'Esta é uma foto de um livro (capa, contracapa, lombada ou página de rosto). Lê o que lá está escrito: título, subtítulo, autor(es), editora, ano, ISBN e coleção. Copia exatamente; deixa vazio o que não se vê. Não inventes.' },
    ],
  });
}

// ---------- 3. Sugestões de livros novos ----------
const SUGGEST_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pick', 'suggestions'],
  properties: {
    pick: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'author', 'why'],
      properties: { title: { type: 'string' }, author: { type: 'string' }, why: { type: 'string', description: 'Duas frases: porque vai gostar, ligando a livros que já tem' } },
    },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'author', 'why', 'theme'],
        properties: {
          title: { type: 'string' },
          author: { type: 'string' },
          why: { type: 'string', description: 'Uma frase curta' },
          theme: { type: 'string' },
        },
      },
    },
  },
};

export async function suggest({ profile, theme, exclude }) {
  return ask({
    system: SYSTEM,
    effort: 'medium',
    schema: SUGGEST_SCHEMA,
    maxTokens: 8000,
    content: [{
      type: 'text',
      text:
        `Com base nesta biblioteca, sugere livros que o leitor ainda NÃO tem. Baseia-te sobretudo nos livros que já leu e nos favoritos (★). Prefere livros disponíveis em português. ` +
        `Inclui também alguns lançamentos recentes (dos últimos dois anos), mas só os que tens a certeza de que existem. ` +
        `Dá uma "sugestão do dia" e mais 8 sugestões${theme ? `, todas ligadas ao tema "${theme}"` : ' variadas'}.\n\n` +
        `Perfil da biblioteca:\n${profile}\n\nNão sugiras nenhum destes (já os tem ou já foram sugeridos):\n${exclude.slice(0, 400).join('\n')}`,
    }],
  });
}

// ---------- 3b. Escolher entre novidades acabadas de sair ----------
const NEW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['picks'],
  properties: {
    picks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['n', 'why'],
        properties: {
          n: { type: 'integer', description: 'Número do livro na lista de novidades' },
          why: { type: 'string', description: 'Uma frase curta: porque esta novidade é para ele, ligando a livros que já tem' },
        },
      },
    },
  },
};

export async function rankNew({ profile, candidates }) {
  const list = candidates.map((b, i) => `${i}. ${b.title} — ${(b.authors || []).join(', ')} (${b.published || b.year}${b.subjects?.length ? `; ${b.subjects.slice(0, 2).join(', ')}` : ''})`).join('\n');
  const out = await ask({
    system: SYSTEM,
    effort: 'low',
    schema: NEW_SCHEMA,
    maxTokens: 6000,
    content: [{
      type: 'text',
      text: `Estas são novidades editoriais recentes. Escolhe até 10 que este leitor vai gostar mais, da melhor para a pior, e ignora as que não têm nada a ver com ele (livros técnicos, escolares, autoajuda fraca).\n\nPerfil da biblioteca:\n${profile}\n\nNovidades:\n${list}`,
    }],
  });
  return out.picks.filter((p) => candidates[p.n]);
}

// ---------- 3c. Arrumar por temas ----------
const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['sections'],
  properties: {
    sections: {
      type: 'array',
      description: 'Secções temáticas pela ordem em que ficam nas estantes',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'shelf', 'themes', 'genres'],
        properties: {
          name: { type: 'string', description: 'Nome curto da secção, PT-PT (ex.: "Literatura portuguesa", "Psicologia e emoções")' },
          shelf: { type: 'integer', description: 'Índice da estante (a começar em 0) onde fica esta secção' },
          themes: { type: 'array', items: { type: 'string' }, description: 'Temas da lista dada que entram nesta secção (copiados exatamente)' },
          genres: { type: 'array', items: { type: 'string' }, description: 'Géneros da lista dada que entram nesta secção (copiados exatamente)' },
        },
      },
    },
  },
};

export async function planShelves({ place, shelves, total, themes, genres }) {
  return ask({
    system: SYSTEM,
    effort: 'medium',
    schema: PLAN_SCHEMA,
    content: [{
      type: 'text',
      text:
        `Vamos arrumar ${total} livros por temas no local «${place}», que tem estas estantes (índice: nome):\n` +
        `${shelves.map((s, i) => `${i}: ${s}`).join('\n')}\n\n` +
        `Temas dos livros (tema: nº de livros):\n${themes.map(([t, n]) => `${t}: ${n}`).join('\n')}\n\n` +
        `Géneros (género: nº de livros):\n${genres.map(([t, n]) => `${t}: ${n}`).join('\n')}\n\n` +
        'Cria entre 4 e 14 secções que façam sentido para um leitor ao procurar um livro, juntando temas parecidos. ' +
        'Distribui as secções pelas estantes de forma a cada estante ficar com um número de livros parecido (as estantes têm tamanhos semelhantes), ' +
        'e secções vizinhas no assunto em estantes vizinhas. Cada tema e cada género só pode entrar numa secção. Inclui no fim uma secção "Vários" sem temas.',
    }],
  });
}

// ---------- 4. Ler email de encomenda ----------
const ORDER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['books', 'store', 'orderNumber', 'trackingNumber', 'carrier', 'eta', 'shipped'],
  properties: {
    books: {
      type: 'array',
      description: 'Só livros (ignora portes, sacos, outros artigos)',
      items: { type: 'object', additionalProperties: false, required: ['title', 'author'], properties: { title: { type: 'string' }, author: { type: 'string' } } },
    },
    store: { type: 'string', description: 'Nome da loja, vazio se não se sabe' },
    orderNumber: { type: 'string' },
    trackingNumber: { type: 'string', description: 'Número de seguimento do envio, vazio se ainda não há' },
    carrier: { type: 'string', description: 'Transportadora (CTT, DPD, GLS, UPS…), vazio se não se sabe' },
    eta: { type: 'string', description: 'Data prevista de entrega em AAAA-MM-DD, vazio se não há' },
    shipped: { type: 'boolean', description: 'true se o email diz que já foi enviado' },
  },
};

export async function extractOrder({ text, image }) {
  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
  content.push({
    type: 'text',
    text: `Hoje é ${new Date().toISOString().slice(0, 10)}. Isto é um email de uma loja sobre uma encomenda. Extrai os livros encomendados e os dados do envio. Não inventes: deixa vazio o que não estiver no email.${text ? `\n\n<email>\n${text.slice(0, 20000)}\n</email>` : ''}`,
  });
  return ask({ system: SYSTEM, effort: 'low', schema: ORDER_SCHEMA, maxTokens: 4000, content });
}

// ---------- Utilitário: reduzir fotos antes de enviar ----------
// Brilho médio (0–255) de uma miniatura da imagem
function meanLuma(bmp) {
  const c = document.createElement('canvas');
  c.width = 48; c.height = 48;
  const x = c.getContext('2d');
  x.drawImage(bmp, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data;
  let t = 0;
  for (let i = 0; i < d.length; i += 4) t += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return t / (d.length / 4);
}

export async function fileToJpegB64(file, maxSide = 1800, { enhance = false } = {}) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  // Fotos de estantes costumam sair escuras: aclarar e dar contraste ajuda a ler as lombadas
  if (enhance) {
    const luma = meanLuma(bmp);
    if (luma < 120) ctx.filter = `brightness(${Math.min(1.9, 125 / Math.max(luma, 30)).toFixed(2)}) contrast(1.15) saturate(1.05)`;
    else ctx.filter = 'contrast(1.08)';
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  const url = canvas.toDataURL('image/jpeg', 0.85);
  return { b64: url.split(',')[1], url };
}

// Pedido mínimo para confirmar que a chave funciona
export async function testKey() {
  const out = await ask({
    effort: 'low',
    maxTokens: 2000,
    schema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'string' } } },
    content: [{ type: 'text', text: 'Responde com ok = "sim".' }],
  });
  return out.ok;
}

// ---------- 3b. Novidades procuradas na web (no máximo uma vez por semana) ----------
// A pesquisa na web da API do Claude: cerca de 1 cêntimo por pesquisa, mais as palavras lidas.
export async function findNewReleases({ profile, today }) {
  const { model } = getSettings();
  const m = model || 'claude-opus-5-5';
  const fb = /haiku/.test(m) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' };
  const messages = [{
    role: 'user',
    content: `Hoje é ${today}. Procura na web livros publicados nos últimos 12 meses (ou a sair nos próximos 2) que este leitor português vai gostar: novos livros dos autores que ele mais tem e lançamentos sobre os temas fortes da biblioteca. Dá prioridade a edições à venda em Portugal (Wook, Bertrand, Fnac, editoras portuguesas). Só livros que encontraste mesmo na pesquisa, com título e autor exatos; nada inventado. Não repitas livros que ele já tem.\n\nPerfil da biblioteca:\n${profile}\n\nNo fim, responde APENAS com um bloco JSON assim, com 6 a 12 livros:\n{"books":[{"title":"...","author":"...","published":"AAAA-MM","publisher":"...","isbn":"ISBN-13 se souberes, senão vazio","why":"uma frase em português de Portugal a dizer porque é para ele","description":"duas frases sobre o livro"}]}`,
  }];
  let res;
  try {
    for (let i = 0; i < 4; i++) {
      res = await client().beta.messages.create({
        model: m,
        max_tokens: 8000,
        ...fb,
        system: SYSTEM,
        output_config: { effort: 'low' },
        tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 4, user_location: { type: 'approximate', country: 'PT', timezone: 'Europe/Lisbon' } }],
        messages,
      });
      if (res.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: res.content });
    }
  } catch (e) {
    throw new Error(friendlyError(e));
  }
  if (res.stop_reason === 'refusal') throw new Error('A IA não conseguiu tratar este pedido.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let out;
  try { out = JSON.parse(json); } catch { throw new Error('A IA respondeu num formato inesperado.'); }
  return (out.books || []).filter((b) => b?.title && b?.author);
}

// ---------- Citações das Notas com formato estranho (só quando o Rui toca no botão) ----------
const NOTES_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['groups'],
  properties: {
    groups: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'author', 'quotes'],
        properties: {
          title: { type: 'string', description: 'Título do livro, como aparece na nota (vazio se não disser)' },
          author: { type: 'string', description: 'Autor, como aparece na nota (vazio se não disser)' },
          quotes: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['page', 'chapter', 'text'],
              properties: {
                page: { type: 'string', description: 'Página indicada antes da citação, só o número (vazio se não houver)' },
                chapter: { type: 'string', description: 'Capítulo em que a citação está, se a nota o disser (vazio se não)' },
                text: { type: 'string', description: 'O texto da citação COPIADO EXATAMENTE, palavra por palavra, com as mesmas mudanças de linha' },
              },
            },
          },
        },
      },
    },
  },
};

export async function splitNotesAI(text) {
  const out = await ask({
    system: SYSTEM,
    effort: 'low',
    schema: NOTES_SCHEMA,
    maxTokens: 16000,
    content: [{ type: 'text', text: `Isto é uma ou mais notas de telemóvel com citações de livros, copiadas pelo leitor. Separa-as em citações, por livro, com a página e o capítulo quando a nota os indicar.\n\nRegras: copia o texto de cada citação EXATAMENTE como está, sem resumir, sem traduzir, sem corrigir o estilo e sem deixar nada de fora. Só podes juntar uma palavra partida no fim da linha (ex.: "prova-\\nvelmente" → "provavelmente"). Os números de página e os títulos de capítulo não fazem parte do texto da citação.\n\n<notas>\n${text}\n</notas>` }],
  });
  return out.groups || [];
}

