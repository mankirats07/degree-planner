// Time handling for class meetings. A Slot is one meeting on one day, in minutes after midnight.
import type { Meeting } from '../model/types';

export const DAYS = 'MTWRFSU';
export const DAY_NAME: Record<string, string> = { M: 'Mon', T: 'Tue', W: 'Wed', R: 'Thu', F: 'Fri', S: 'Sat', U: 'Sun' };

export interface Slot { day: string; start: number; end: number; alternating: boolean }

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "14:30" -> 870. Throws on anything else, so bad data is caught by `npm run validate`. */
export function parseTime(s: string): number {
  const m = s.match(TIME);
  if (!m) throw new Error(`Bad time "${s}" (expected HH:MM, 24-hour)`);
  return +m[1] * 60 + +m[2];
}

export const fmtTime = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

/** Expand meetings into one slot per day. Throws if a meeting is malformed. */
export function toSlots(meetings: Meeting[]): Slot[] {
  const out: Slot[] = [];
  for (const m of meetings) {
    const start = parseTime(m.start), end = parseTime(m.end);
    if (end <= start) throw new Error(`Meeting ends before it starts: ${m.days} ${m.start}-${m.end}`);
    if (!m.days || [...m.days].some(d => !DAYS.includes(d))) throw new Error(`Bad days "${m.days}"`);
    for (const day of m.days) out.push({ day, start, end, alternating: !!m.alternating });
  }
  return out;
}

/**
 * Do two slots overlap? Alternating-week labs are treated as clashing too: the schedule doesn't
 * say which week each one meets, so we can't promise they'd fall on opposite weeks.
 */
export const overlaps = (a: Slot, b: Slot) => a.day === b.day && a.start < b.end && b.start < a.end;

/** The first overlapping pair of slots between two lists, or null. */
export function firstClash(a: Slot[], b: Slot[]): [Slot, Slot] | null {
  for (const x of a) for (const y of b) if (overlaps(x, y)) return [x, y];
  return null;
}

export const slotText = (s: Slot) => `${DAY_NAME[s.day]} ${fmtTime(s.start)}–${fmtTime(s.end)}`;
