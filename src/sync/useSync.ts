// Keeps the plan in step with your Firestore copy while you're signed in with Google.
//
// The plan always lives in this browser first (localStorage, see usePlan), so the app works offline and
// without an account. When signed in:
//   - every edit is uploaded about a second later (Firestore queues it if you're offline);
//   - edits made on another device arrive live and replace this device's copy;
//   - if both devices changed the plan since they last agreed, you're asked which to keep, and the other
//     copy is saved as a backup in this browser (Sync menu -> "Restore backup").
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Catalog } from '../model/catalog';
import { initialPlan, upgradePlan, type PlanState } from '../plan/state';
import { firebaseConfig } from './config';
import type { FirebaseApi } from './firebase';
import { content, decide, toRemote, type RemotePlan } from './merge';

const BASE_KEY = 'degree-planner/sync/v1';
export const BACKUP_KEY = 'degree-planner/plan/backup';

export type SyncStatus =
  | { kind: 'off' } // no Firebase settings in src/sync/config.ts
  | { kind: 'starting' }
  | { kind: 'signed-out' }
  | { kind: 'saving'; email: string }
  | { kind: 'synced'; email: string }
  | { kind: 'error'; message: string; email?: string };

/** Firebase is created once per page (React may run effects twice in development). */
let apiPromise: Promise<FirebaseApi> | null = null;
function getApi(): Promise<FirebaseApi> {
  apiPromise ??= import('./firebase').then(m => m.connect(firebaseConfig!));
  return apiPromise;
}

function readBase(uid: string): string | null {
  try { const b = JSON.parse(localStorage.getItem(BASE_KEY) ?? 'null'); return b?.uid === uid ? b.base : null; } catch { return null; }
}
export function saveBackup(p: PlanState) {
  try { localStorage.setItem(BACKUP_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function friendly(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  if (code.includes('permission-denied')) return 'The cloud refused access. Check the Firestore rules (README, step 5).';
  if (code.includes('unauthorized-domain')) return 'This website address is not allowed to sign in yet. Add it under Authentication → Settings → Authorized domains (README, step 4).';
  if (code.includes('network')) return 'No internet connection. Your plan is saved on this device.';
  return (e as Error).message ?? String(e);
}

export function useSync(cat: Catalog, plan: PlanState, replace: (p: PlanState) => void) {
  const [status, setStatus] = useState<SyncStatus>(firebaseConfig ? { kind: 'starting' } : { kind: 'off' });
  const [user, setUser] = useState<{ uid: string; email: string } | null>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const base = useRef<string | null>(null);
  /** True once the first cloud snapshot after signing in has been handled (no uploads before that). */
  const ready = useRef(false);

  const setBase = (uid: string, v: string) => {
    base.current = v;
    try { localStorage.setItem(BASE_KEY, JSON.stringify({ uid, base: v })); } catch { /* ignore */ }
  };

  useEffect(() => {
    if (!firebaseConfig) return;
    let stopDoc: (() => void) | undefined;
    let stopAuth: (() => void) | undefined;
    let alive = true;
    getApi().then(api => {
      if (!alive) return;
      stopAuth = api.onUser(u => {
        stopDoc?.(); stopDoc = undefined; ready.current = false;
        if (!u) { setUser(null); setStatus({ kind: 'signed-out' }); return; }
        const email = u.email ?? 'your account';
        setUser({ uid: u.uid, email });
        base.current = readBase(u.uid);
        stopDoc = api.watch(u.uid, s => {
          if (s.pendingWrites) { setStatus({ kind: 'saving', email }); return; }
          let remote: PlanState | null = null;
          if (s.remote) {
            try { remote = upgradePlan(JSON.parse((s.remote as RemotePlan).data), cat); }
            catch { setStatus({ kind: 'error', email, message: 'The cloud copy is damaged; this device will overwrite it.' }); }
          }
          const local = planRef.current;
          const first = !ready.current;
          ready.current = true;
          const pull = (r: PlanState) => { setBase(u.uid, r.updatedAt); replace(r); setStatus({ kind: 'synced', email }); };
          const push = () => { api.save(u.uid, toRemote(planRef.current)).catch(e => setStatus({ kind: 'error', email, message: friendly(e) })); };

          switch (decide(local, remote, base.current)) {
            case 'same': pull(remote!); break; // same content: adopt its timestamp so both sides agree
            case 'pull': pull(remote!); break;
            case 'push': push(); break;
            case 'conflict': {
              // A device that was never edited just takes the cloud copy without asking.
              if (first && content(local) === content({ ...initialPlan(cat), updatedAt: '' })) { pull(remote!); break; }
              const useCloud = confirm(
                `Your account has a plan saved ${when(remote!.updatedAt)}.\nThis device has a different plan, last changed ${when(local.updatedAt)}.\n\n` +
                `OK = use the account's plan here.\nCancel = keep this device's plan and upload it.\n\n(The one you don't pick is kept as a backup: Sync menu → Restore backup.)`,
              );
              if (useCloud) { saveBackup(local); pull(remote!); }
              else { saveBackup(remote!); push(); }
            }
          }
        }, e => setStatus({ kind: 'error', email, message: friendly(e) }));
      });
    }).catch(e => setStatus({ kind: 'error', message: friendly(e) }));
    return () => { alive = false; stopDoc?.(); stopAuth?.(); };
  }, [cat, replace]);

  // Upload local edits shortly after they happen.
  useEffect(() => {
    if (!user || !ready.current || plan.updatedAt === base.current) return;
    const t = setTimeout(() => {
      getApi().then(api => api.save(user.uid, toRemote(planRef.current)))
        .catch(e => setStatus({ kind: 'error', email: user.email, message: friendly(e) }));
    }, 800);
    return () => clearTimeout(t);
  }, [plan, user]);

  const signIn = useCallback(() => {
    getApi().then(api => api.signIn()).catch(e => setStatus({ kind: 'error', message: friendly(e) }));
  }, []);
  const signOut = useCallback(() => { getApi().then(api => api.signOut()); }, []);

  return { status, signIn, signOut };
}
