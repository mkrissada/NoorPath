import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';

export interface ChromeScrollInput {
  currentY: number;
  lastY: number;
  anchorY: number;
  maxScrollY: number;
  isHidden: boolean;
  hideThreshold?: number;
  showThreshold?: number;
  topRevealZone?: number;
}

export interface ChromeScrollResult {
  isHidden: boolean;
  nextAnchorY: number;
}

/**
 * Pure scroll-direction state transition for auto-hiding top/bottom bars.
 * Guards against iOS rubber-band overscroll at the top/bottom and micro-jitter.
 */
export function computeNextChromeHidden({
  currentY,
  lastY,
  anchorY,
  maxScrollY,
  isHidden,
  hideThreshold = 14,
  showThreshold = 10,
  topRevealZone = 48,
}: ChromeScrollInput): ChromeScrollResult {
  // Always reveal chrome near the top (including negative iOS overscroll bounce)
  if (currentY <= topRevealZone) {
    return {
      isHidden: false,
      nextAnchorY: Math.max(0, currentY),
    };
  }

  // Ignore bottom rubber-band bounce so scrolling to the end doesn't jitter chrome
  if (maxScrollY > 0 && currentY >= maxScrollY - 8) {
    return {
      isHidden,
      nextAnchorY: currentY,
    };
  }

  const deltaFromLast = currentY - lastY;
  if (deltaFromLast === 0) {
    return { isHidden, nextAnchorY: anchorY };
  }

  // Reset anchor whenever scroll direction reverses
  let effectiveAnchor = anchorY;
  const prevDirection = lastY - anchorY;
  if (
    (deltaFromLast > 0 && prevDirection < 0) ||
    (deltaFromLast < 0 && prevDirection > 0)
  ) {
    effectiveAnchor = lastY;
  }

  if (deltaFromLast > 0) {
    if (!isHidden && currentY > topRevealZone + 16 && currentY - effectiveAnchor >= hideThreshold) {
      return { isHidden: true, nextAnchorY: currentY };
    }
    return { isHidden, nextAnchorY: effectiveAnchor };
  }

  if (isHidden && effectiveAnchor - currentY >= showThreshold) {
    return { isHidden: false, nextAnchorY: currentY };
  }
  return { isHidden, nextAnchorY: effectiveAnchor };
}

interface UseAutoHideChromeOptions {
  disabled?: boolean;
  resetKey?: string | number;
}

const INTERACTIVE_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [data-no-chrome-toggle]';

export function useAutoHideChrome({
  disabled = false,
  resetKey,
}: UseAutoHideChromeOptions = {}) {
  const [chromeHidden, setChromeHidden] = useState(false);

  const isHiddenRef = useRef(false);
  const lastYRef = useRef(0);
  const anchorYRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);

  const showChrome = useCallback(() => {
    isHiddenRef.current = false;
    setChromeHidden(false);
    if (typeof window !== 'undefined') {
      const y = Math.max(0, window.scrollY || window.pageYOffset || 0);
      lastYRef.current = y;
      anchorYRef.current = y;
    }
  }, []);

  useEffect(() => {
    showChrome();
  }, [resetKey, showChrome]);

  useEffect(() => {
    if (disabled) {
      showChrome();
    }
  }, [disabled, showChrome]);

  useEffect(() => {
    if (typeof window === 'undefined' || disabled) return;

    const initialY = Math.max(0, window.scrollY || window.pageYOffset || 0);
    lastYRef.current = initialY;
    anchorYRef.current = initialY;

    const evaluate = () => {
      rafIdRef.current = null;
      const currentY = window.scrollY || window.pageYOffset || 0;
      const docEl = document.documentElement;
      const maxScrollY = Math.max(0, docEl.scrollHeight - window.innerHeight);

      const result = computeNextChromeHidden({
        currentY,
        lastY: lastYRef.current,
        anchorY: anchorYRef.current,
        maxScrollY,
        isHidden: isHiddenRef.current,
      });

      lastYRef.current = currentY;
      anchorYRef.current = result.nextAnchorY;

      if (result.isHidden !== isHiddenRef.current) {
        isHiddenRef.current = result.isHidden;
        setChromeHidden(result.isHidden);
      }
    };

    const onScroll = () => {
      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(evaluate);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [disabled]);

  const handleReadingAreaClick = useCallback(
    (event: React.MouseEvent<HTMLElement>) => {
      if (!isHiddenRef.current) return;
      if (typeof window !== 'undefined') {
        const selectedText = window.getSelection()?.toString().trim();
        if (selectedText) return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      showChrome();
    },
    [showChrome]
  );

  return {
    chromeHidden,
    showChrome,
    handleReadingAreaClick,
  };
}
