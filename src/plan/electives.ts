// TECHNICAL ELECTIVES and STREAMS — how many you need, how many count toward a stream, and warnings.
// Rules come from data/program.json (technicalElectives.count and .streams), so a rule change is a data edit.
import type { Catalog } from '../model/catalog';
import { DONE, moveCourse, type PlanState } from './state';

export interface StreamProgress { name: string; min: number; courses: string[]; chosen: string[]; met: boolean }

export interface ElectiveSummary {
  need: number;
  chosen: string[];
  streams: StreamProgress[];
  /** Chosen electives needing a department waiver. */
  waivers: string[];
  /** Chosen electives with no sections in any schedule we have. */
  notOffered: string[];
  /** Plain-language problems (empty = requirement met). */
  problems: string[];
}

export function electiveSummary(cat: Catalog, p: PlanState): ElectiveSummary {
  const T = cat.program.technicalElectives;
  const chosen = p.te.filter(c => T.pool.includes(c));
  const streams = Object.entries(T.streams).map(([name, s]) => {
    const inStream = chosen.filter(c => s.courses.includes(c));
    return { name, min: s.min, courses: s.courses, chosen: inStream, met: inStream.length >= s.min };
  });
  const problems: string[] = [];
  if (chosen.length < T.count) problems.push(`Pick ${T.count - chosen.length} more technical elective${T.count - chosen.length === 1 ? '' : 's'} (${chosen.length} of ${T.count}).`);
  if (chosen.length > T.count) problems.push(`You've picked ${chosen.length} technical electives; the program needs ${T.count}. Extra ones still count as credit but lengthen the plan.`);
  for (const s of streams) if (!s.met) problems.push(`The ${s.name} stream needs at least ${s.min} of its courses; you have ${s.chosen.length}.`);
  return {
    need: T.count, chosen, streams, problems,
    waivers: chosen.filter(c => cat.course(c).waiver),
    notOffered: chosen.filter(c => cat.notOfferedThisYear(c)),
  };
}

/** Pick or drop an elective. Dropping one also takes it off the plan (unless it's already done). */
export function toggleElective(p: PlanState, code: string): PlanState {
  if (p.te.includes(code)) {
    const q = { ...p, te: p.te.filter(c => c !== code) };
    return p.at[code] && p.at[code] !== DONE ? moveCourse(q, code, null) : q;
  }
  return { ...p, te: [...p.te, code] };
}
