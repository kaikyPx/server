import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

export type DragSourceType = 'deck' | 'library';

export type DropZoneId =
  | 'deck-panel'
  | 'library-panel'
  | 'section-main'
  | 'section-extra'
  | 'section-side'
  | 'mobile-deck'
  | 'mobile-library';

export interface DragPayload {
  source: DragSourceType;
  cardId: number;
  name: string;
  imageUrl?: string | null;
  fromSection?: 'main' | 'extra' | 'side';
}

export interface DropResolution {
  payload: DragPayload;
  zone: DropZoneId | null;
  targetDeckCardId: number | null;
}

interface UseDeckDragDropOptions {
  enabled: boolean;
  onDrop: (resolution: DropResolution) => void;
  onLongPress?: (payload: DragPayload) => void;
}

const MOUSE_DRAG_THRESHOLD_PX = 6;
const TOUCH_CANCEL_MOVE_PX = 9;
const TOUCH_LONG_PRESS_MOVE_PX = 12;
const TOUCH_HOLD_DELAY_MS = 180;
const TOUCH_LONG_PRESS_MS = 1000;

function hitTestDropTarget(x: number, y: number): {
  zone: DropZoneId | null;
  targetDeckCardId: number | null;
} {
  const el = document.elementFromPoint(x, y);
  if (!el) return { zone: null, targetDeckCardId: null };

  const cardEl = el.closest<HTMLElement>('[data-deck-card-id]');
  const targetDeckCardId = cardEl ? Number(cardEl.dataset.deckCardId) || null : null;

  const zoneEl = el.closest<HTMLElement>('[data-drop-zone]');
  const zone = (zoneEl?.dataset.dropZone as DropZoneId | undefined) ?? null;

  return { zone, targetDeckCardId };
}

export function useDeckDragDrop({ enabled, onDrop, onLongPress }: UseDeckDragDropOptions) {
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [activeZone, setActiveZone] = useState<DropZoneId | null>(null);
  const [hoverDeckCardId, setHoverDeckCardId] = useState<number | null>(null);

  const ghostRef = useRef<HTMLDivElement | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  const onLongPressRef = useRef(onLongPress);
  onLongPressRef.current = onLongPress;

  const lastDragEndedAtRef = useRef(0);

  const sessionRef = useRef<{
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    payload: DragPayload;
    active: boolean;
    holdTimer: number | null;
    longPressTimer: number | null;
  } | null>(null);

  const activeZoneRef = useRef<DropZoneId | null>(null);
  const hoverDeckCardIdRef = useRef<number | null>(null);

  const positionGhost = useCallback((x: number, y: number) => {
    const node = ghostRef.current;
    if (!node) return;
    node.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -55%) rotate(3deg) scale(1.06)`;
  }, []);

  const clearSession = useCallback(() => {
    const s = sessionRef.current;
    if (s?.holdTimer != null) {
      window.clearTimeout(s.holdTimer);
    }
    if (s?.longPressTimer != null) {
      window.clearTimeout(s.longPressTimer);
    }
    sessionRef.current = null;
    activeZoneRef.current = null;
    hoverDeckCardIdRef.current = null;
    setDragging(null);
    setActiveZone(null);
    setHoverDeckCardId(null);
  }, []);

  const activateDrag = useCallback(() => {
    const s = sessionRef.current;
    if (!s || s.active) return;
    s.active = true;
    s.holdTimer = null;
    if (s.pointerType === 'touch' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(14);
      } catch {
        // Ignora caso o navegador bloqueie vibração
      }
    }
    setDragging(s.payload);
    requestAnimationFrame(() => {
      positionGhost(s.lastX, s.lastY);
    });
  }, [positionGhost]);

  useEffect(() => {
    if (!enabled) {
      clearSession();
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      s.lastX = e.clientX;
      s.lastY = e.clientY;
      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const dist = Math.hypot(dx, dy);

      if (!s.active) {
        if (s.pointerType === 'touch' || s.pointerType === 'pen') {
          if (dist > TOUCH_CANCEL_MOVE_PX) {
            clearSession();
          }
          return;
        }
        if (dist >= MOUSE_DRAG_THRESHOLD_PX) {
          activateDrag();
        } else {
          return;
        }
      } else if (
        (s.pointerType === 'touch' || s.pointerType === 'pen') &&
        s.longPressTimer != null &&
        dist > TOUCH_LONG_PRESS_MOVE_PX
      ) {
        window.clearTimeout(s.longPressTimer);
        s.longPressTimer = null;
      }

      positionGhost(e.clientX, e.clientY);

      const hit = hitTestDropTarget(e.clientX, e.clientY);
      if (hit.zone !== activeZoneRef.current) {
        activeZoneRef.current = hit.zone;
        setActiveZone(hit.zone);
      }
      if (hit.targetDeckCardId !== hoverDeckCardIdRef.current) {
        hoverDeckCardIdRef.current = hit.targetDeckCardId;
        setHoverDeckCardId(hit.targetDeckCardId);
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      const s = sessionRef.current;
      if (s?.active) {
        e.preventDefault();
      }
    };

    const finishDrag = (e: PointerEvent, cancelled: boolean) => {
      const s = sessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      const wasActive = s.active;
      const payload = s.payload;
      const hit = wasActive && !cancelled ? hitTestDropTarget(e.clientX, e.clientY) : null;

      clearSession();

      if (wasActive) {
        lastDragEndedAtRef.current = performance.now();
        if (!cancelled && hit) {
          onDropRef.current({
            payload,
            zone: hit.zone,
            targetDeckCardId: hit.targetDeckCardId,
          });
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => finishDrag(e, false);
    const handlePointerCancel = (e: PointerEvent) => finishDrag(e, true);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [enabled, activateDrag, clearSession, positionGhost]);

  const startPointerTracking = useCallback(
    (e: ReactPointerEvent, payload: DragPayload) => {
      if (!enabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      clearSession();

      const session = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        payload,
        active: false,
        holdTimer: null as number | null,
        longPressTimer: null as number | null,
      };

      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        session.holdTimer = window.setTimeout(() => {
          activateDrag();
        }, TOUCH_HOLD_DELAY_MS);

        if (onLongPressRef.current) {
          session.longPressTimer = window.setTimeout(() => {
            const current = sessionRef.current;
            if (!current || current.pointerId !== session.pointerId) return;
            const moved = Math.hypot(
              current.lastX - current.startX,
              current.lastY - current.startY,
            );
            if (moved > TOUCH_LONG_PRESS_MOVE_PX) return;
            const targetPayload = current.payload;
            clearSession();
            lastDragEndedAtRef.current = performance.now();
            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
              try {
                navigator.vibrate(24);
              } catch {
                // Ignora caso o navegador bloqueie vibração
              }
            }
            onLongPressRef.current?.(targetPayload);
          }, TOUCH_LONG_PRESS_MS);
        }
      }

      sessionRef.current = session;
    },
    [enabled, clearSession, activateDrag],
  );

  const shouldSuppressClick = useCallback(() => {
    return performance.now() - lastDragEndedAtRef.current < 260;
  }, []);

  return {
    dragging,
    activeZone,
    hoverDeckCardId,
    ghostRef,
    startPointerTracking,
    shouldSuppressClick,
  };
}
