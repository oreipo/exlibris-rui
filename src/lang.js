// Garantir resumos em português: detetar a língua e, se preciso, procurar outra fonte ou traduzir.
const WORDS = {
  pt: ['de', 'que', 'não', 'uma', 'para', 'com', 'os', 'as', 'é', 'do', 'da', 'em', 'um', 'se', 'mais', 'ao', 'pela', 'pelo', 'sua', 'seu', 'são', 'também', 'livro', 'história', 'romance', 'vida'],
  en: ['the', 'and', 'of', 'to', 'is', 'in', 'that', 'his', 'her', 'with', 'for', 'as', 'was', 'this', 'by', 'from', 'book', 'novel', 'life', 'story', 'an', 'who', 'their'],
  es: ['el', 'la', 'los', 'las', 'y', 'que', 'del', 'una', 'un', 'por', 'con', 'su', 'es', 'no', 'para', 'como', 'novela', 'vida', 'historia', 'pero', 'muy', 'si', 'al', 'le', 'siglo'],
  fr: ['le', 'la', 'les', 'et', 'des', 'du', 'une', 'est', 'qui', 'dans', 'pour', 'pas', 'sur', 'avec', 'roman', 'vie', 'histoire', 'il', 'elle'],
  it: ['il', 'di', 'che', 'e', 'la', 'per', 'del', 'della', 'un', 'una', 'con', 'non', 'romanzo', 'vita', 'storia', 'sono'],
};

export function detectLang(text = '') {
  const words = text.toLowerCase().normalize('NFC').match(/[a-zà-ÿ]+/g) || [];
  if (words.length < 6) return 'pt';
  const score = {};
  for (const [lang, list] of Object.entries(WORDS)) {
    const set = new Set(list);
    score[lang] = words.filter((w) => set.has(w)).length / words.length;
  }
  // Marcas fortes do português
  if (/ção|ções|ã|õ|lh|nh/.test(text)) score.pt += 0.04;
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
}

export const isPortuguese = (t) => !t || detectLang(t) === 'pt';

/** Tradução gratuita (MyMemory), aos bocados. Devolve '' se falhar. */
export async function translateToPt(text, from) {
  const src = from || detectLang(text);
  if (src === 'pt') return text;
  const parts = [];
  let cur = '';
  for (const s of text.split(/(?<=[.!?])\s+/)) {
    if ((cur + ' ' + s).length > 450) { if (cur) parts.push(cur); cur = s; } else cur = cur ? cur + ' ' + s : s;
  }
  if (cur) parts.push(cur);
  const out = [];
  for (const p of parts.slice(0, 8)) {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(p)}&langpair=${src}|pt-PT`);
    if (!r.ok) return '';
    const d = await r.json();
    const t = d?.responseData?.translatedText;
    if (!t || d.responseStatus !== 200 || /MYMEMORY WARNING|QUERY LENGTH/i.test(t)) return '';
    out.push(t);
  }
  return out.join(' ');
}
