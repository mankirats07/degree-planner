// The "Sync" menu in the top bar: Google sign-in status, download/load the plan as a file, backup, reset.
import { useRef, useState } from 'react';
import type { Catalog } from '../model/catalog';
import type { PlanState } from '../plan/state';
import { BACKUP_KEY, saveBackup, type SyncStatus } from '../sync/useSync';
import { parsePlanJson } from './usePlan';

interface Props {
  cat: Catalog;
  plan: PlanState;
  update: (f: (p: PlanState) => PlanState, label?: string) => void;
  reset: () => void;
  sync: { status: SyncStatus; signIn: () => void; signOut: () => void };
}

const DOT: Record<SyncStatus['kind'], string> = { off: 'grey', starting: 'grey', 'signed-out': 'grey', saving: 'amber', synced: 'green', error: 'red' };
const SHORT: Record<SyncStatus['kind'], string> = { off: 'This device', starting: 'Sync', 'signed-out': 'Sign in', saving: 'Saving…', synced: 'Synced', error: 'Sync problem' };

function readBackup(): PlanState | null {
  try { return JSON.parse(localStorage.getItem(BACKUP_KEY) ?? 'null'); } catch { return null; }
}

export function SyncMenu({ cat, plan, update, reset, sync }: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const s = sync.status;
  const close = () => { if (menu.current) menu.current.open = false; };
  const backup = readBackup();

  /** Replace the plan with `p`, keeping the current one as the backup. Stamped "now" so it syncs out. */
  const swapIn = (p: PlanState, label: string) => { saveBackup(plan); update(() => p, label); };

  const download = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `degree-plan-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    close();
  };

  const load = async (f: File) => {
    try {
      const p = parsePlanJson(await f.text(), cat);
      if (confirm(`Replace your plan with the one in "${f.name}"?\n\nYour current plan is kept as a backup (Sync menu → Restore backup).`)) {
        swapIn(p, `Loaded ${f.name}`);
        setMsg(`Loaded ${f.name}.`);
      }
    } catch (e) { setMsg((e as Error).message); }
    if (file.current) file.current.value = '';
  };

  return (
    <details className="sync" ref={menu}>
      <summary aria-label="Sync and file menu"><i className={`dot ${DOT[s.kind]}`} /> <span className="sync-short">{SHORT[s.kind]}</span></summary>
      <div className="sync-menu" role="menu">
        <section>
          {s.kind === 'off' && <p className="small">Your plan is saved in this browser only. To have it on your phone and laptop, set up sign-in (README: “Set up sign-in and sync”).</p>}
          {s.kind === 'starting' && <p className="small muted">Connecting…</p>}
          {s.kind === 'signed-out' && <>
            <p className="small">Sign in to keep your plan the same on every device. It's still saved here while signed out.</p>
            <button className="primary" onClick={() => { sync.signIn(); close(); }}>Sign in with Google</button>
          </>}
          {(s.kind === 'synced' || s.kind === 'saving') && <>
            <p className="small">{s.kind === 'synced' ? '✓ Synced' : navigator.onLine ? 'Saving…' : 'Offline: changes will upload when you reconnect.'}<br /><span className="muted">{s.email}</span></p>
            <button onClick={() => { sync.signOut(); close(); }}>Sign out</button>
          </>}
          {s.kind === 'error' && <>
            <p className="small err">{s.message}</p>
            {s.email ? <button onClick={sync.signOut}>Sign out</button> : <button onClick={sync.signIn}>Try signing in again</button>}
          </>}
        </section>
        <section className="sync-files">
          <button onClick={download}>⬇ Download plan (.json)</button>
          <button onClick={() => file.current?.click()}>⬆ Load plan from file…</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={e => e.target.files?.[0] && load(e.target.files[0])} />
          {backup && <button onClick={() => {
            if (confirm(`Restore the backup from ${new Date(backup.updatedAt).toLocaleString()}? Your current plan becomes the backup.`)) { swapIn(parsePlanJson(JSON.stringify(backup), cat), 'Restored the backup'); close(); }
          }}>↺ Restore backup</button>}
          <button className="ghost" onClick={() => {
            if (confirm('Reset the plan to your record in data/me.json? Your current plan is kept as a backup.')) { saveBackup(plan); reset(); close(); }
          }}>Reset to my record</button>
        </section>
        {msg && <p className="small muted">{msg}</p>}
      </div>
    </details>
  );
}
