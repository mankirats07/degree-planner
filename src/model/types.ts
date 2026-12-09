// Shapes of the plain data files in /data. Keep these in sync with the JSON.
// If you add a field to a data file, add it here and (if it must be checked) to src/model/validate-data.ts.

/** A requirement: a course code, a list (ALL of them), or { any: [...] } (ONE of them). Nests freely. */
export type Req = string | Req[] | { any: Req[] };

export type Kind = 'core' | 'math-sci' | 'comp' | 'te' | 'coop';

export interface Course {
  title: string;
  /** Credit hours. */
  ch: number;
  kind: Kind;
  /** Heaviness 1 (light) to 5 (heavy). The user can override it in the app. */
  weight: number;
  /** Must be finished in an EARLIER term. */
  pre?: Req;
  /** Must be finished earlier OR taken in the SAME term. */
  co?: Req;
  /** Credit hours that must be earned before the term starts. */
  minCH?: number;
  /** Other codes that satisfy this course (MATH 1500 counts for MATH 1510). */
  equivalents?: string[];
  /** A requirement slot rather than one specific course (Written English, complementary elective). */
  slot?: boolean;
  /** You pick the course/section yourself (often online), so it has no timetable to check. */
  noTimetable?: boolean;
  firstYear?: boolean;
  /** Can be taken in a Summer term. No Summer schedule exists in the data, so Summer has no clash check. */
  summer?: boolean;
  /** Technical-elective stream this course counts toward. */
  stream?: string;
  /** Text for a "needs department waiver" warning. */
  waiver?: string;
  coop?: boolean;
  notes?: string;
}

export interface CoursesFile { courses: Record<string, Course> }

export type SectionType = 'lecture' | 'lab' | 'tutorial';
export type Season = 'F' | 'W' | 'S';

export interface Meeting {
  /** Day letters: M T W R F (R = Thursday), plus S/U for weekends. */
  days: string;
  /** "HH:MM", 24-hour. */
  start: string;
  end: string;
  /** ISO dates, when the schedule gives them. */
  from?: string;
  to?: string;
  /** Meets every second week (alternating-week lab). */
  alternating?: boolean;
}

export interface Section {
  course: string;
  section: string;
  crn: string;
  type: SectionType;
  instructor: string | null;
  /** Empty = online / no fixed time. */
  meetings: Meeting[];
}

export interface SectionsFile {
  /** Banner term code: YYYY10 Winter, YYYY50 Summer, YYYY90 Fall. */
  term: string;
  label: string;
  source: string;
  sections: Section[];
}

export interface ModelProgram { label: string; terms: string[][] }

export interface ProgramFile {
  name: string;
  catalogYear: string;
  totalCH: number;
  required: string[];
  technicalElectives: {
    count: number;
    pool: string[];
    streams: Record<string, { min: number; courses: string[] }>;
    defaultPicks: string[];
  };
  complementary: { notes: string; slots: string[] };
  coop: { workTerms: string[]; notes: string };
  capstone: { course: string; finalYear: boolean };
  models: { startsAt: string; note: string } & Record<string, ModelProgram | string>;
}

export interface MeTermCourse { course: string; sections?: string[]; crn?: string }
export interface MeFile {
  asOf: string;
  notes?: string;
  done: string[];
  terms: Record<string, { status: 'in-progress' | 'registered'; courses: MeTermCourse[] }>;
  maybe?: (MeTermCourse & { term: string; notes?: string })[];
}
