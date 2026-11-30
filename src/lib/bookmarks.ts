import type { BookmarkItem } from '../types/models.ts';

/**
 * Normalizes an array of ayah numbers into unique, sorted positive integers.
 */
export function normalizeAyahNumbers(ayahs: number[]): number[] {
  const unique = new Set<number>();
  for (const raw of ayahs) {
    const n = Math.floor(raw);
    if (Number.isFinite(raw) && n >= 1) {
      unique.add(n);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

/**
 * Formats normalized ayah numbers into compact ranges (e.g. "255", "255-257", "1-2,5").
 */
export function formatAyahSelectionKey(ayahs: number[], separator = '-', listJoiner = ','): string {
  const norm = normalizeAyahNumbers(ayahs);
  if (norm.length === 0) return '';

  const parts: string[] = [];
  let start = norm[0];
  let end = norm[0];

  for (let i = 1; i < norm.length; i++) {
    const cur = norm[i];
    if (cur === end + 1) {
      end = cur;
    } else {
      parts.push(start === end ? `${start}` : `${start}${separator}${end}`);
      start = cur;
      end = cur;
    }
  }
  parts.push(start === end ? `${start}` : `${start}${separator}${end}`);
  return parts.join(listJoiner);
}

/**
 * Formats normalized ayah numbers into a human-readable Thai range label (e.g. "255–257", "1–2, 5").
 */
export function formatAyahSelectionLabel(ayahs: number[]): string {
  return formatAyahSelectionKey(ayahs, '–', ', ');
}

/**
 * Extracts all ayah numbers covered by a Quran bookmark (single or multi-ayah).
 */
export function getBookmarkAyahs(bookmark: Pick<BookmarkItem, 'ayah' | 'ayahEnd' | 'ayahs'>): number[] {
  if (Array.isArray(bookmark.ayahs) && bookmark.ayahs.length > 0) {
    return normalizeAyahNumbers(bookmark.ayahs);
  }
  if (typeof bookmark.ayah === 'number' && Number.isFinite(bookmark.ayah) && bookmark.ayah >= 1) {
    const start = Math.floor(bookmark.ayah);
    if (
      typeof bookmark.ayahEnd === 'number' &&
      Number.isFinite(bookmark.ayahEnd) &&
      bookmark.ayahEnd >= start
    ) {
      const end = Math.floor(bookmark.ayahEnd);
      const out: number[] = [];
      for (let a = start; a <= end; a++) out.push(a);
      return out;
    }
    return [start];
  }
  return [];
}

/**
 * Checks whether a bookmark covers the given Surah and Ayah number.
 */
export function bookmarkCoversAyah(
  bookmark: BookmarkItem,
  surah: number,
  ayah: number
): boolean {
  if (bookmark.type !== 'quran' || bookmark.surah !== surah) return false;
  return getBookmarkAyahs(bookmark).includes(ayah);
}

/**
 * Builds a single- or multi-ayah Quran BookmarkItem payload ready for saving.
 */
export function buildQuranBookmarkItem(params: {
  surah: number;
  surahNameTh: string;
  ayahs: number[];
  subtitle: string;
  note?: string;
}): Omit<BookmarkItem, 'createdAt'> {
  const norm = normalizeAyahNumbers(params.ayahs);
  const effective = norm.length > 0 ? norm : [1];
  const key = formatAyahSelectionKey(effective);
  const label = formatAyahSelectionLabel(effective);
  const isMulti = effective.length > 1;

  return {
    id: `quran:${params.surah}:${key}`,
    type: 'quran',
    title: `ซูเราะฮ์ ${params.surahNameTh} (${params.surah}:${label})`,
    subtitle: params.subtitle,
    surah: params.surah,
    ayah: effective[0],
    ...(isMulti
      ? {
          ayahEnd: effective[effective.length - 1],
          ayahs: effective,
        }
      : {}),
    note: params.note ?? '',
  };
}
