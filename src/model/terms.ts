// Term codes follow the Registrar's (Banner) scheme: YYYY10 = Winter, YYYY50 = Summer, YYYY90 = Fall.
// Codes sort numerically in calendar order: 202690 (Fall 2026) < 202710 (Winter 2027) < 202750 (Summer 2027).
import type { Season } from './types';

export const seasonOf = (term: string): Season => {
  const s = term.slice(4);
  if (s === '10') return 'W';
  if (s === '50') return 'S';
  if (s === '90') return 'F';
  throw new Error(`Bad term code ${term}`);
};

export const SEASON_NAME: Record<Season, string> = { F: 'Fall', W: 'Winter', S: 'Summer' };

export const termLabel = (term: string) => `${SEASON_NAME[seasonOf(term)]} ${term.slice(0, 4)}`;
export const termShort = (term: string) => `${seasonOf(term)}${term.slice(2, 4)}`;

/** The term after this one (Fall -> Winter -> Summer -> Fall). */
export function nextTerm(term: string): string {
  const y = +term.slice(0, 4);
  switch (seasonOf(term)) {
    case 'F': return `${y + 1}10`;
    case 'W': return `${y}50`;
    case 'S': return `${y}90`;
  }
}

/** All terms from `first` to `last` inclusive. */
export function termRange(first: string, last: string): string[] {
  const out: string[] = [];
  for (let t = first; t <= last; t = nextTerm(t)) out.push(t);
  return out;
}

/** Parse "Fall 2026" / "F26" / "202690" into a term code. */
export function parseTerm(s: string): string {
  if (/^\d{4}(10|50|90)$/.test(s)) return s;
  const m = s.match(/^(fall|winter|summer|[fws])\s*'?(\d{2}|\d{4})$/i);
  if (!m) throw new Error(`Can't read term "${s}"`);
  const y = m[2].length === 2 ? 2000 + +m[2] : +m[2];
  const c = m[1][0].toLowerCase();
  return `${y}${c === 'f' ? '90' : c === 'w' ? '10' : '50'}`;
}
