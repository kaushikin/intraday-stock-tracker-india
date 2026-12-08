'use client';
import { useEffect, useState } from 'react';

// Display-only scan lifecycle. No journal, trading or freshness state is changed.
export default function ScanRunStatus({ busy, progress, summary }: {
  busy: boolean;
  progress: string;
  summary: string;
}) {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!busy) return;
    let stopped = false;
    let lock: WakeLockSentinel | undefined;
    // Optional: refusal/unsupported browsers must never prevent the scan itself.
    if (typeof navigator !== 'undefined' && navigator.wakeLock && !document.hidden) {
      void navigator.wakeLock.request('screen').then(value => {
        if (stopped) { void value.release().catch(() => {}); return; }
        lock = value;
        setAwake(!value.released);
        value.addEventListener('release', () => { if (!stopped) setAwake(false); });
      }).catch(() => {});
    }
    return () => {
      stopped = true;
      setAwake(false);
      if (lock) void lock.release().catch(() => {});
    };
  }, [busy]);
  if (!busy && !summary) return null;
  return <div role="status" aria-live="polite" className="mt-3 text-sm text-slate-300">
    <p>{busy ? `Scan running · ${progress || 'Preparing data requests…'}` : summary}</p>
    {busy && <p className="mt-1 text-xs text-slate-400">{awake ? 'Keeping the screen awake during this scan. ' : ''}Keep this app open and visible until it says completed. Switching apps, locking the phone or losing connectivity stops the scan. Cancel stops it safely.</p>}
    {!busy && summary.startsWith('Scan incomplete') && progress && <p className="mt-1 text-xs">Last progress: {progress}. Run the scan again while the app stays visible and online.</p>}
  </div>;
}
