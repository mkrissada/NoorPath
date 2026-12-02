export interface AyahRectEntry {
  ayah: number;
  top: number;
  bottom: number;
}

export interface PickReadingAyahInput {
  rects: AyahRectEntry[];
  scrollY: number;
  viewportHeight: number;
  pinnedAyah?: number | null;
  headerOffsetPx?: number;
  anchorOffsetPx?: number;
  fallbackAyah?: number;
}

/**
 * Computes the exact document `scrollY` needed to position an element at `headerOffsetPx`
 * below the top of the viewport.
 */
export function computeScrollTopForTarget(
  currentScrollY: number,
  rectTop: number,
  headerOffsetPx = 80
): number {
  return Math.max(0, Math.round(currentScrollY + rectTop - headerOffsetPx));
}

/**
 * Picks the Ayah that the user is currently reading in ReaderView without being fooled by
 * a barely-peeking previous ayah or `content-visibility: auto` height differences.
 */
export function pickCurrentReadingAyah({
  rects,
  scrollY,
  viewportHeight,
  pinnedAyah = null,
  headerOffsetPx = 80,
  anchorOffsetPx = 140,
  fallbackAyah = 1,
}: PickReadingAyahInput): number {
  if (rects.length === 0) {
    return pinnedAyah ?? fallbackAyah;
  }

  if (pinnedAyah != null && rects.some((r) => r.ayah === pinnedAyah)) {
    return pinnedAyah;
  }

  if (scrollY <= 60) {
    return rects[0].ayah;
  }

  const anchorY = Math.min(
    anchorOffsetPx,
    Math.max(headerOffsetPx + 24, viewportHeight * 0.22)
  );

  // Pass 1: Ayah whose box spans the reading focal line `anchorY`
  for (const r of rects) {
    if (r.top <= anchorY && r.bottom >= anchorY) {
      return r.ayah;
    }
  }

  // Pass 2: If `anchorY` lands in a divider gap, pick the visible ayah closest to `headerOffsetPx`
  let closestAyah: number | null = null;
  let closestDist = Infinity;
  for (const r of rects) {
    if (r.top >= headerOffsetPx - 24 && r.top < viewportHeight) {
      const dist = Math.abs(r.top - headerOffsetPx);
      if (dist < closestDist) {
        closestDist = dist;
        closestAyah = r.ayah;
      }
    }
  }
  if (closestAyah !== null) {
    return closestAyah;
  }

  // Pass 3: Fallback to the last ayah extending below the header
  for (let i = rects.length - 1; i >= 0; i--) {
    if (rects[i].bottom > headerOffsetPx) {
      return rects[i].ayah;
    }
  }

  return rects[0].ayah;
}

/**
 * Shows the floating "Back to Top" button once document scroll exceeds one viewport height.
 */
export function shouldShowScrollToTop(
  scrollY: number,
  viewportHeight: number
): boolean {
  return viewportHeight > 0 && scrollY > viewportHeight;
}
