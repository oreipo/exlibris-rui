// Coautores: «Maria Silva e João Costa» conta como dois autores, para que ao tocar num deles
// apareçam todos os livros dessa pessoa (os a solo e os escritos com outros).
// Não parte nomes de instituições nem apelidos compostos («Oliveira e Costa», «Sá e Melo»).
import { norm } from './ui.js';

const ORG = /\b(academia|fundac|instituto|associa|centro|editora|edicoes|universidade|comiss|conselho|minist|camara|gabinete|igreja|congrega|companhia|sociedade|museu|biblioteca|escola|ordem|uniao|grupo|servi[cç]o|direc|dire[cç]|ubuntu|nacional|internacional)/;
// Apelidos compostos com «e» que são uma só pessoa
const COMPOUND = /\b(S[aá] e Melo|Oliveira e Costa|Vasconcelos e Sousa|Cunha e Silva|Castro e Almeida|Pinto e Silva|Gama e Castro|Silva e Sousa|Costa e Silva|Mello e Castro|Melo e Castro|Lima e Silva|Reis e Sousa)\b/g;
const NBSP_E = '~e~'; // marca (não pode ser espaço: o split usa \s)

const words = (s) => s.trim().split(/\s+/).filter(Boolean);
const clean = (s) => s.replace(/^(com|e)\s+/i, '').replace(/^(ilustrado|ilustrações|ilustra[cç][oõ]es|com imagens|imagens|fotografias|tradu[cç][aã]o|traduzido|pref[aá]cio|introdu[cç][aã]o|organiza[cç][aã]o|coordena[cç][aã]o)\s+(de|por)\s+/i, '').replace(/\s+/g, ' ').trim();

export function splitAuthor(raw) {
  const a = (raw || '').trim();
  if (!a) return [];
  if (ORG.test(norm(a))) return [a];
  const prot = a.replace(COMPOUND, (m) => m.replace(/ e /, NBSP_E));
  let parts = prot.split(/\s*,\s*|\s+e\s+|\s+&\s+|\s+and\s+|\s*;\s*|\s+\/\s+/i).map(clean).filter(Boolean);
  parts = parts.filter((p) => !/^(outros|al\.?|et al\.?|vários|varios)$/i.test(p));
  if (parts.length < 2) return [a];
  if (parts.length === 2) {
    const [x, y] = parts.map(words);
    // «Bernardo Vasconcelos e Sousa»: apelido composto que escapou à lista, uma só pessoa
    if (y.length === 1 && x.length >= 2) return [a];
    // «Alvin e Heidi Toffler»: o primeiro só tem nome próprio, fica com o apelido do segundo
    if (x.length === 1 && y.length >= 2) parts[0] = `${parts[0]} ${y[y.length - 1]}`;
  }
  const out = parts.map((p) => p.replace(/~e~/g, ' e '));
  return [...new Set(out)];
}

/** Todas as pessoas de um livro, já separadas. */
export function bookPeople(b) {
  return [...new Set((b.authors || []).flatMap(splitAuthor))];
}
