// After a big change (applying an auto-plan, moving a course, loading a file), a bar offers Undo for a few
// seconds. Ctrl+Z / Cmd+Z undoes any change while focus isn't in a text field.
import { useEffect } from 'react';
import type { LastAction } from './usePlan';

const SHOW_MS = 8000;

export function UndoBar({ action, canUndo, undo, dismiss }: { action: LastAction | null; canUndo: boolean; undo: () => void; dismiss: () => void }) {
  useEffect(() => {
    if (!action) return;
    const t = setTimeout(dismiss, SHOW_MS);
    return () => clearTimeout(t);
  }, [action, dismiss]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      const el = e.target as HTMLElement | null;
      if (el?.closest('input, textarea, select, [contenteditable="true"]')) return; // let fields undo their own text
      if (!canUndo) return;
      e.preventDefault();
      undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canUndo, undo]);

  if (!action) return null;
  return (
    <div className="undo-bar" role="status">
      <span className="undo-label">{action.label}</span>
      <button className="undo-btn" onClick={undo}>Undo</button>
      <button className="ghost" aria-label="Dismiss" onClick={dismiss}>✕</button>
    </div>
  );
}
