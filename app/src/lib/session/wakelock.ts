'use client';
/** Keep the screen awake while a session runs; re-acquire after the tab becomes visible again. */
export function keepAwake(onState: (s: 'on' | 'off' | 'unsupported') => void) {
  let lock: WakeLockSentinel | null = null;
  let released = false;
  const acquire = async () => {
    if (!('wakeLock' in navigator)) return onState('unsupported');
    try {
      lock = await navigator.wakeLock.request('screen');
      onState('on');
      lock.addEventListener('release', () => { if (!released) onState('off'); });
    } catch { onState('off'); }
  };
  const vis = () => { if (document.visibilityState === 'visible' && !released) acquire(); };
  document.addEventListener('visibilitychange', vis);
  acquire();
  return () => { released = true; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
}
