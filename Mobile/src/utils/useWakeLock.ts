import { useEffect, useState } from 'react';

type WakeLockSentinel = {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
};

type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinel> };
};

/**
 * Keeps the screen awake for as long as the hook stays mounted, like a Stream Deck.
 * The lock is taken again whenever the page becomes visible again, because the
 * browser drops it when the tab goes to the background.
 */
export function useWakeLock(enabled = true): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined') return;

    const nav = navigator as WakeLockNavigator;
    if (!nav.wakeLock) return;

    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquire = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (sentinel && !sentinel.released) return;

      nav
        .wakeLock!.request('screen')
        .then((next) => {
          if (cancelled) {
            void next.release().catch(() => undefined);
            return;
          }
          sentinel = next;
          setActive(true);
          next.addEventListener?.('release', () => {
            if (sentinel === next) sentinel = null;
            setActive(false);
          });
        })
        .catch(() => {
          setActive(false);
        });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') acquire();
    };

    acquire();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', acquire);
    window.addEventListener('pointerdown', acquire, { passive: true });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', acquire);
      window.removeEventListener('pointerdown', acquire);
      const current = sentinel;
      sentinel = null;
      setActive(false);
      if (current && !current.released) {
        void current.release().catch(() => undefined);
      }
    };
  }, [enabled]);

  return active;
}
