// Shared labels and colour classes for course statuses and kinds.
import type { Status } from '../plan/state';
import type { Kind } from '../model/types';

export const STATUS_ORDER: Status[] = ['done', 'in-progress', 'registered', 'planned', 'available', 'locked'];

export const KIND_LABEL: Record<Kind, string> = {
  'core': 'Core',
  'math-sci': 'Math / science',
  'comp': 'Complementary',
  'te': 'Technical elective',
  'coop': 'Co-op work term',
};

export const SEASON_WORD = { F: 'Fall', W: 'Winter', S: 'Summer' } as const;
