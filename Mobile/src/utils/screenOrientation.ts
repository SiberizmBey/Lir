import { useCallback, useEffect, useState } from 'react';

interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface ScreenOrientationExtended {
  lock?: (
    orientation:
      | 'any'
      | 'natural'
      | 'landscape'
      | 'portrait'
      | 'portrait-primary'
      | 'portrait-secondary'
      | 'landscape-primary'
      | 'landscape-secondary',
  ) => Promise<void>;
  unlock?: () => void;
  type?: string;
}

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (/android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(navigator.userAgent)) {
    return true;
  }
  const hasCoarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  return hasCoarse && Math.min(window.innerWidth, window.innerHeight) < 900;
}

export function isCurrentlyFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export async function enterLandscapeFullscreen(): Promise<{
  fullscreen: boolean;
  landscapeLocked: boolean;
  needsGesture: boolean;
}> {
  if (typeof document === 'undefined') {
    return { fullscreen: false, landscapeLocked: false, needsGesture: false };
  }

  let fullscreen = isCurrentlyFullscreen();
  let needsGesture = false;

  if (!fullscreen) {
    const el = document.documentElement as FullscreenElement;
    try {
      if (el.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
        fullscreen = true;
      } else if (el.webkitRequestFullscreen) {
        await el.webkitRequestFullscreen();
        fullscreen = true;
      } else if (el.msRequestFullscreen) {
        await el.msRequestFullscreen();
        fullscreen = true;
      }
    } catch {
      fullscreen = isCurrentlyFullscreen();
      if (!fullscreen) {
        needsGesture = true;
      }
    }
  }

  let landscapeLocked = false;
  const orientation = (typeof screen !== 'undefined'
    ? (screen.orientation as unknown as ScreenOrientationExtended | undefined)
    : undefined);

  if (orientation?.lock) {
    try {
      await orientation.lock('landscape');
      landscapeLocked = true;
    } catch {
      try {
        await orientation.lock('landscape-primary');
        landscapeLocked = true;
      } catch {
        landscapeLocked = false;
      }
    }
  }

  return { fullscreen, landscapeLocked, needsGesture };
}

export async function exitLandscapeFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const orientation = (typeof screen !== 'undefined'
    ? (screen.orientation as unknown as ScreenOrientationExtended | undefined)
    : undefined);

  try {
    orientation?.unlock?.();
  } catch {
    // ignore
  }

  const doc = document as FullscreenDocument;
  try {
    if (doc.fullscreenElement && doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
}

export function useLandscapeFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(isCurrentlyFullscreen);
  const [needsGesture, setNeedsGesture] = useState(false);
  const [isLandscape, setIsLandscape] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= window.innerHeight;
  });

  useEffect(() => {
    const onFullscreenChange = () => {
      const fs = isCurrentlyFullscreen();
      setIsFullscreen(fs);
      if (fs) setNeedsGesture(false);
    };

    const onResizeOrOrient = () => {
      setIsLandscape(window.innerWidth >= window.innerHeight);
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', onFullscreenChange);
    window.addEventListener('resize', onResizeOrOrient);
    window.addEventListener('orientationchange', onResizeOrOrient);

    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange);
      window.removeEventListener('resize', onResizeOrOrient);
      window.removeEventListener('orientationchange', onResizeOrOrient);
    };
  }, []);

  const enter = useCallback(async () => {
    const res = await enterLandscapeFullscreen();
    setIsFullscreen(res.fullscreen);
    setNeedsGesture(res.needsGesture);
    return res;
  }, []);

  const exit = useCallback(async () => {
    await exitLandscapeFullscreen();
    setIsFullscreen(false);
    setNeedsGesture(false);
  }, []);

  const toggle = useCallback(async () => {
    if (isCurrentlyFullscreen()) {
      await exit();
    } else {
      await enter();
    }
  }, [enter, exit]);

  return {
    isFullscreen,
    isLandscape,
    needsGesture,
    setNeedsGesture,
    enter,
    exit,
    toggle,
  };
}
