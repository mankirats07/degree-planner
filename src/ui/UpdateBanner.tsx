// Shows "Ready to work offline" once, and "New version available" after you deploy an update
// (the installed app keeps using the old version until you tap Update, so nothing changes mid-edit).
import { useRegisterSW } from 'virtual:pwa-register/react';

export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    // Check for a new version every hour while the app is open.
    onRegisteredSW(_url, reg) { if (reg) setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000); },
  });
  if (!needRefresh && !offlineReady) return null;
  return (
    <div className="update-banner" role="status">
      {needRefresh
        ? <>New version available (e.g. a new timetable). <button className="primary" onClick={() => updateServiceWorker(true)}>Update</button></>
        : <>Ready to work offline.</>}
      <button className="ghost" aria-label="Dismiss" onClick={() => { setNeedRefresh(false); setOfflineReady(false); }}>✕</button>
    </div>
  );
}
