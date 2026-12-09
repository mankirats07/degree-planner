// The Catalog bundles the data files and answers questions about them:
// which code a course counts as, whether a requirement is met, which schedule applies to a term
// (real or forecast), and which seasons a course runs in.
// It is pure: load the files however you like (Vite in the app, fs in scripts) and pass them in.
import type { Course, CoursesFile, MeFile, ProgramFile, Req, Season, SectionsFile } from './types';
import { seasonOf, termLabel } from './terms';

export interface DataFiles {
  courses: CoursesFile;
  program: ProgramFile;
  me: MeFile;
  /** Every data/sections/<term>.json file. */
  sections: SectionsFile[];
}

/** Which schedule a term uses. `forecast` = no published schedule yet, so a same-season one is reused. */
export interface ScheduleRef { file: SectionsFile; forecast: boolean }

export class Catalog {
  readonly courses: Record<string, Course>;
  readonly program: ProgramFile;
  readonly me: MeFile;
  /** Sections files by term code, oldest first. */
  readonly scheduleFiles: SectionsFile[];
  private readonly equivTo = new Map<string, string>();

  constructor(d: DataFiles) {
    this.courses = d.courses.courses;
    this.program = d.program;
    this.me = d.me;
    this.scheduleFiles = [...d.sections].sort((a, b) => a.term.localeCompare(b.term));
    for (const [code, c] of Object.entries(this.courses)) for (const e of c.equivalents ?? []) this.equivTo.set(e, code);
  }

  course(code: string): Course {
    const c = this.courses[code];
    if (!c) throw new Error(`Unknown course ${code}`);
    return c;
  }

  /** The program code a course counts as: MATH 1500 -> MATH 1510, WOMN 1600 -> WRITTEN. */
  canonical(code: string): string {
    return this.courses[code] ? code : (this.equivTo.get(code) ?? code);
  }

  // ---- Schedules ---------------------------------------------------------

  /**
   * The schedule for a term: the published one if we have it, otherwise the most recent
   * schedule of the same season, marked as a forecast. Summer has none, so it returns null.
   */
  scheduleFor(term: string): ScheduleRef | null {
    const exact = this.scheduleFiles.find(f => f.term === term);
    if (exact) return { file: exact, forecast: false };
    const se = seasonOf(term);
    const same = this.scheduleFiles.filter(f => seasonOf(f.term) === se);
    if (!same.length) return null;
    return { file: same[same.length - 1], forecast: true };
  }

  /** Human text for where a term's times come from. */
  scheduleSource(term: string): string {
    const s = this.scheduleFor(term);
    if (!s) return 'No schedule: times are not checked';
    return s.forecast ? `Forecast from ${termLabel(s.file.term)}` : `Published ${termLabel(term)} schedule`;
  }

  /** Does the most recent schedule of this season list the course? */
  hasSections(code: string, se: Season): boolean {
    const same = this.scheduleFiles.filter(f => seasonOf(f.term) === se);
    const latest = same[same.length - 1];
    return !!latest && latest.sections.some(s => s.course === code);
  }

  /**
   * Seasons a course can be planned in. Timetabled courses: the seasons whose latest schedule lists them.
   * Courses with no timetable (slots, co-op): Fall and Winter. Summer only if flagged `summer` in courses.json.
   */
  seasons(code: string): Season[] {
    const c = this.course(code);
    const out: Season[] = [];
    for (const se of ['F', 'W'] as const) {
      if (c.noTimetable || c.firstYear || this.hasSections(code, se)) out.push(se);
    }
    if (c.summer || c.coop) out.push('S');
    return out;
  }

  /** A technical elective with no sections in any schedule we have. */
  notOfferedThisYear(code: string): boolean {
    return !this.scheduleFiles.some(f => f.sections.some(s => s.course === code));
  }

  // ---- Requirements ------------------------------------------------------

  /** Every course code mentioned in a requirement. */
  static reqCodes(r: Req | undefined): string[] {
    if (!r) return [];
    if (typeof r === 'string') return [r];
    if (Array.isArray(r)) return r.flatMap(x => Catalog.reqCodes(x));
    return r.any.flatMap(x => Catalog.reqCodes(x));
  }

  /** Is the requirement met, given a test for single courses? */
  static reqMet(r: Req | undefined, ok: (code: string) => boolean): boolean {
    if (!r) return true;
    if (typeof r === 'string') return ok(r);
    if (Array.isArray(r)) return r.every(x => Catalog.reqMet(x, ok));
    return r.any.some(x => Catalog.reqMet(x, ok));
  }

  /** The parts of a requirement that are NOT met, as readable strings ("MATH 2130", "one of A or B"). */
  static reqMissing(r: Req | undefined, ok: (code: string) => boolean): string[] {
    if (!r || Catalog.reqMet(r, ok)) return [];
    if (typeof r === 'string') return [r];
    if (Array.isArray(r)) return r.flatMap(x => Catalog.reqMissing(x, ok));
    return [`one of ${r.any.map(Catalog.reqText).join(' or ')}`];
  }

  static reqText(r: Req): string {
    if (typeof r === 'string') return r;
    if (Array.isArray(r)) return r.map(Catalog.reqText).join(' and ');
    return `(${r.any.map(Catalog.reqText).join(' or ')})`;
  }

  /** Codes in the plan's course list: all required courses plus the chosen technical electives. */
  requiredWith(teChoices: string[]): string[] {
    return [...this.program.required, ...teChoices];
  }
}
