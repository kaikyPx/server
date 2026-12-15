import { useSyncExternalStore } from 'react';

export type DeviceTier =
  | 'mobile-portrait'
  | 'mobile-landscape'
  | 'tablet-portrait'
  | 'tablet-landscape'
  | 'laptop-compact'
  | 'desktop'
  | 'ultrawide';

export interface ViewportSnapshot {
  tier: DeviceTier;
  orientation: 'portrait' | 'landscape';
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isUltrawide: boolean;
  isShortViewport: boolean;
  isCompactHeight: boolean;
  isTouch: boolean;
}

const DEFAULT_SNAPSHOT: ViewportSnapshot = {
  tier: 'desktop',
  orientation: 'landscape',
  isMobile: false,
  isTablet: false,
  isDesktop: true,
  isUltrawide: false,
  isShortViewport: false,
  isCompactHeight: false,
  isTouch: false,
};

function computeSnapshot(): ViewportSnapshot {
  if (typeof window === 'undefined') return DEFAULT_SNAPSHOT;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const orientation: 'portrait' | 'landscape' = width >= height ? 'landscape' : 'portrait';
  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  const isShortViewport = height <= 560;
  const isCompactHeight = height <= 760;

  let tier: DeviceTier;
  if (orientation === 'landscape' && isShortViewport) {
    tier = 'mobile-landscape';
  } else if (width < 768) {
    tier = orientation === 'landscape' ? 'mobile-landscape' : 'mobile-portrait';
  } else if (width < 1024) {
    tier = 'tablet-portrait';
  } else if (width < 1280) {
    tier = isTouch ? 'tablet-landscape' : 'laptop-compact';
  } else if (width >= 1920) {
    tier = 'ultrawide';
  } else if (isCompactHeight) {
    tier = 'laptop-compact';
  } else {
    tier = 'desktop';
  }

  const isMobile = tier === 'mobile-portrait' || tier === 'mobile-landscape';
  const isTablet = tier === 'tablet-portrait' || tier === 'tablet-landscape';
  const isUltrawide = tier === 'ultrawide';
  const isDesktop = !isMobile && !isTablet;

  return {
    tier,
    orientation,
    isMobile,
    isTablet,
    isDesktop,
    isUltrawide,
    isShortViewport,
    isCompactHeight,
    isTouch,
  };
}

function isSameSnapshot(a: ViewportSnapshot, b: ViewportSnapshot): boolean {
  return (
    a.tier === b.tier &&
    a.orientation === b.orientation &&
    a.isMobile === b.isMobile &&
    a.isTablet === b.isTablet &&
    a.isDesktop === b.isDesktop &&
    a.isUltrawide === b.isUltrawide &&
    a.isShortViewport === b.isShortViewport &&
    a.isCompactHeight === b.isCompactHeight &&
    a.isTouch === b.isTouch
  );
}

let cachedSnapshot: ViewportSnapshot = computeSnapshot();
const listeners = new Set<() => void>();
let bound = false;

function handleViewportChange() {
  const next = computeSnapshot();
  if (!isSameSnapshot(cachedSnapshot, next)) {
    cachedSnapshot = next;
    listeners.forEach((listener) => listener());
  }
}

function bindListeners() {
  if (bound || typeof window === 'undefined') return;
  bound = true;

  const queries = [
    '(max-width: 767px)',
    '(min-width: 768px) and (max-width: 1023px)',
    '(min-width: 1024px) and (max-width: 1279px)',
    '(min-width: 1920px)',
    '(max-height: 560px)',
    '(max-height: 760px)',
    '(orientation: landscape)',
    '(pointer: coarse)',
  ];

  for (const query of queries) {
    const mql = window.matchMedia(query);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleViewportChange);
    } else {
      mql.addListener(handleViewportChange);
    }
  }

  window.addEventListener('orientationchange', handleViewportChange, { passive: true });
  window.addEventListener('resize', handleViewportChange, { passive: true });
}

function subscribe(listener: () => void) {
  bindListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ViewportSnapshot {
  return cachedSnapshot;
}

function getServerSnapshot(): ViewportSnapshot {
  return DEFAULT_SNAPSHOT;
}

/**
 * Hook global de viewport multi-dispositivo.
 * Re-renderiza apenas quando o tier discreto ou capacidade muda (nunca a cada pixel).
 */
export function useViewport(): ViewportSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
