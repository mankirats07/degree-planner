// Checks the data files for mistakes. Used by `npm run validate` (and CI) and by the tests.
// Errors break the app or the plan; warnings are worth a look but won't break anything.
import { Catalog, type DataFiles } from './catalog';
import { toSlots } from '../sched/meetings';
import { seasonOf } from './terms';

export interface Findings { errors: string[]; warnings: string[] }

const KINDS = ['core', 'math-sci', 'comp', 'te', 'coop'];
const TYPES = ['lecture', 'lab', 'tutorial'];

export function validateData(d: DataFiles): Findings {
  const errors: string[] = [], warnings: string[] = [];
  const cat = new Catalog(d);
  const C = cat.courses;
  const exists = (code: string) => !!C[code];

  // ---- courses.json ----
  for (const [code, c] of Object.entries(C)) {
    const at = `courses.json ${code}`;
    if (!c.title) errors.push(`${at}: missing title`);
    if (!(c.ch >= 0)) errors.push(`${at}: credit hours must be a number`);
    if (c.ch === 0 && !c.coop) errors.push(`${at}: 0 credit hours`);
    if (!KINDS.includes(c.kind)) errors.push(`${at}: kind must be one of ${KINDS.join(', ')}`);
    if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 5) errors.push(`${at}: weight must be a whole number 1-5`);
    for (const p of Catalog.reqCodes(c.pre)) if (!exists(p)) errors.push(`${at}: prerequisite ${p} is not in courses.json`);
    for (const p of Catalog.reqCodes(c.co)) if (!exists(p)) errors.push(`${at}: co-requisite ${p} is not in courses.json`);
    for (const e of c.equivalents ?? []) if (exists(e)) errors.push(`${at}: equivalent ${e} is itself a program course`);
  }

  // ---- prerequisite cycles ----
  // A pre edge p -> c means p must come strictly before c; a co edge means "no later than".
  // Impossible if, following edges forward from c, you get back to p through any pre edge.
  const next = new Map<string, string[]>();
  for (const [code, c] of Object.entries(C))
    for (const p of [...Catalog.reqCodes(c.pre), ...Catalog.reqCodes(c.co)]) next.set(p, [...(next.get(p) ?? []), code]);
  const reaches = (from: string, to: string) => {
    const seen = new Set<string>(), stack = [from];
    while (stack.length) {
      const x = stack.pop()!;
      if (x === to) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      stack.push(...(next.get(x) ?? []));
    }
    return false;
  };
  for (const [code, c] of Object.entries(C))
    for (const p of Catalog.reqCodes(c.pre)) if (exists(p) && reaches(code, p)) errors.push(`Prerequisite cycle: ${p} -> ${code} -> ... -> ${p}`);

  // ---- program.json ----
  const P = d.program;
  for (const code of P.required) if (!exists(code)) errors.push(`program.json: required course ${code} is not in courses.json`);
  for (const code of P.technicalElectives.pool) if (!exists(code)) errors.push(`program.json: elective ${code} is not in courses.json`);
  for (const [name, s] of Object.entries(P.technicalElectives.streams))
    for (const code of s.courses) if (!exists(code)) errors.push(`program.json: ${name} stream course ${code} is not in courses.json`);
  for (const code of P.technicalElectives.defaultPicks) if (!P.technicalElectives.pool.includes(code)) errors.push(`program.json: default pick ${code} is not in the elective pool`);
  for (const [key, m] of Object.entries(P.models)) {
    if (typeof m === 'string') continue;
    for (const code of m.terms.flat()) if (code !== 'TE' && !exists(code)) errors.push(`program.json: model ${key} lists unknown course ${code}`);
  }
  const teCh = Math.min(...P.technicalElectives.pool.map(c => C[c]?.ch ?? 0));
  const total = P.required.reduce((s, c) => s + (C[c]?.ch ?? 0), 0) + P.technicalElectives.count * teCh;
  if (total !== P.totalCH) warnings.push(`program.json: required courses + ${P.technicalElectives.count} electives add up to ${total} credit hours, not ${P.totalCH}`);

  // ---- sections/<term>.json ----
  for (const f of d.sections) {
    const at = `sections/${f.term}.json`;
    try { seasonOf(f.term); } catch { errors.push(`${at}: term must be YYYY10, YYYY50 or YYYY90`); continue; }
    const seen = new Set<string>();
    for (const s of f.sections) {
      const where = `${at} ${s.course} ${s.section}`;
      if (!exists(s.course)) warnings.push(`${where}: course not in courses.json (ignored)`);
      if (!TYPES.includes(s.type)) errors.push(`${where}: type must be lecture, lab or tutorial`);
      if (!s.crn) warnings.push(`${where}: no CRN`);
      const k = s.course + '|' + s.section;
      if (seen.has(k)) errors.push(`${where}: listed twice`);
      seen.add(k);
      try { toSlots(s.meetings); } catch (e) { errors.push(`${where}: ${(e as Error).message}`); }
    }
  }

  // ---- me.json ----
  for (const code of d.me.done) if (!exists(cat.canonical(code))) warnings.push(`me.json: done course ${code} isn't a program course or a listed equivalent`);
  for (const [term, t] of Object.entries(d.me.terms)) {
    const ref = cat.scheduleFor(term);
    for (const tc of t.courses) {
      if (!exists(tc.course)) { errors.push(`me.json ${term}: unknown course ${tc.course}`); continue; }
      for (const sec of tc.sections ?? []) {
        if (!ref || ref.forecast) { warnings.push(`me.json ${term}: no published schedule to check ${tc.course} ${sec}`); continue; }
        const s = ref.file.sections.find(x => x.course === tc.course && x.section === sec);
        if (!s) errors.push(`me.json ${term}: ${tc.course} has no section ${sec}`);
        else if (tc.crn && s.type === 'lecture' && s.crn !== tc.crn) errors.push(`me.json ${term}: ${tc.course} ${sec} has CRN ${s.crn}, not ${tc.crn}`);
      }
    }
  }
  return { errors, warnings };
}
