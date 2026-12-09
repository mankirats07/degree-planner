// Deciding what to do when this device's plan and the cloud copy differ. Pure, so it's unit-tested.
//
// Each device remembers `base`: the updatedAt of the last version it and the cloud agreed on.
//   - only the cloud changed since then  -> pull (take the cloud copy)
//   - only this device changed            -> push (upload this copy)
//   - both changed, or never synced here  -> conflict (newer wins, but the other copy is kept as a backup
//                                            and the user is asked if this device has real edits)
import type { PlanState } from '../plan/state';

export interface RemotePlan {
  /** The whole plan as JSON text (Firestore can't store arrays inside arrays, so we don't use its maps). */
  data: string;
  updatedAt: string;
}

export type Decision = 'same' | 'pull' | 'push' | 'conflict';

/** The plan's content, ignoring when it was saved. */
export function content(p: PlanState): string {
  const { updatedAt: _ignored, ...rest } = p;
  return JSON.stringify(rest);
}

export function decide(local: PlanState, remote: PlanState | null, base: string | null): Decision {
  if (!remote) return 'push';
  if (content(local) === content(remote)) return 'same';
  if (base !== null && local.updatedAt === base) return 'pull';
  if (base !== null && remote.updatedAt === base) return 'push';
  return 'conflict';
}

export function toRemote(p: PlanState): RemotePlan {
  return { data: JSON.stringify(p), updatedAt: p.updatedAt };
}
