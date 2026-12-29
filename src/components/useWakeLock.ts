import { useEffect } from 'react';

/** What the browser's Screen Wake Lock API gives (not in every browser). */
interface Sentinel {
  release: () => Promise<void>;
}

/**
 * Keeps the screen on while `on`: a TV shouldn't go dark in the middle of a song, nor a phone while its
 * owner listens. Browsers drop the lock when the page is hidden, so it is taken again when it comes back.
 * Where it isn't allowed (an old browser, a phone saving power) the screen just works as usual.
 */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    const api = (navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } }).wakeLock;
    if (!on || !api) return;
    let held: Sentinel | null = null;
    let done = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      api
        .request('screen')
        .then((lock) => {
          // Asked for twice, or no longer wanted: keep one at most.
          if (done) return void lock.release().catch(() => {});
          void held?.release().catch(() => {});
          held = lock;
        })
        .catch(() => {});
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', take);
      void held?.release().catch(() => {});
    };
  }, [on]);
}
