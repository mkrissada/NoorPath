import type {
  BookmarkItem,
  HifzProgressEntry,
  ReadingLog,
  SurahMeta,
} from '../types/models.ts';

export type QuranBookmarkSortMode = 'surah' | 'recent';

export interface DailyAyahRef {
  surah: number;
  ayah: number;
  globalNumber: number;
}

export interface QuranReadVsHifzSummary {
  totalAyahs: number;
  readAyahs: number;
  memorizedAyahs: number;
  learningAyahs: number;
  reviewAyahs: number;
  inProgressHifzAyahs: number;
  readPercentOfQuran: number;
  memorizedPercentOfQuran: number;
  khatmCount: number;
}

export interface DonutSegment {
  id: 'read' | 'memorized' | 'in_progress';
  label: string;
  value: number;
  percent: number;
  color: string;
}

function fnv1aHash32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministically picks an ayah for a given dateKey (plus optional salt for manual re-roll)
 * across all surahs in `surahsIndex`.
 */
export function pickDailyAyahRef(
  surahsIndex: SurahMeta[],
  dateKey: string,
  salt = 0
): DailyAyahRef | null {
  if (!surahsIndex || surahsIndex.length === 0) return null;
  let totalAyahs = 0;
  for (const s of surahsIndex) {
    if (s.ayahCount > 0) totalAyahs += s.ayahCount;
  }
  if (totalAyahs <= 0) return null;

  const h = fnv1aHash32(`${dateKey}:${salt}`);
  const globalNumber = (h % totalAyahs) + 1;

  let remaining = globalNumber;
  for (const s of surahsIndex) {
    if (s.ayahCount <= 0) continue;
    if (remaining <= s.ayahCount) {
      return {
        surah: s.number,
        ayah: remaining,
        globalNumber,
      };
    }
    remaining -= s.ayahCount;
  }
  return null;
}

/**
 * Computes Quran reading progress (for the current Khatm cycle) vs Hifz memorization counts.
 */
export function computeQuranReadVsHifzSummary(input: {
  readingLog: ReadingLog;
  hifzProgress: Record<string, HifzProgressEntry>;
  surahsIndex: SurahMeta[];
}): QuranReadVsHifzSummary {
  const totalFromIndex = input.surahsIndex.reduce(
    (sum, s) => sum + (s.ayahCount > 0 ? s.ayahCount : 0),
    0
  );
  const totalAyahs = totalFromIndex > 0 ? totalFromIndex : 6236;
  const resetAt = input.readingLog.khatm?.resetAt || 0;

  let readAyahs = 0;
  for (const ts of Object.values(input.readingLog.readAyahs ?? {})) {
    if (typeof ts === 'number' && ts > resetAt) {
      readAyahs++;
    }
  }

  let memorizedAyahs = 0;
  let learningAyahs = 0;
  let reviewAyahs = 0;
  for (const entry of Object.values(input.hifzProgress ?? {})) {
    if (!entry || entry.deleted || entry.status === 'none') continue;
    if (entry.status === 'memorized') memorizedAyahs++;
    else if (entry.status === 'learning') learningAyahs++;
    else if (entry.status === 'review') reviewAyahs++;
  }

  const inProgressHifzAyahs = learningAyahs + reviewAyahs;
  const round1 = (num: number) =>
    totalAyahs > 0 ? Math.round((num / totalAyahs) * 1000) / 10 : 0;

  return {
    totalAyahs,
    readAyahs,
    memorizedAyahs,
    learningAyahs,
    reviewAyahs,
    inProgressHifzAyahs,
    readPercentOfQuran: round1(readAyahs),
    memorizedPercentOfQuran: round1(memorizedAyahs),
    khatmCount: input.readingLog.khatm?.count ?? 0,
  };
}

/**
 * Builds donut chart segments comparing Read ayahs vs Hifz (Memorized + Learning/Review).
 */
export function buildDonutSegments(summary: QuranReadVsHifzSummary): DonutSegment[] {
  const raw: Array<Omit<DonutSegment, 'percent'>> = [
    {
      id: 'read',
      label: 'อ่านแล้ว',
      value: Math.max(0, summary.readAyahs),
      color: 'var(--accent)',
    },
    {
      id: 'memorized',
      label: 'จำแม่นแล้ว (Hifz)',
      value: Math.max(0, summary.memorizedAyahs),
      color: 'var(--gold)',
    },
    {
      id: 'in_progress',
      label: 'กำลังท่อง/ทบทวน',
      value: Math.max(0, summary.inProgressHifzAyahs),
      color: '#0ea5e9',
    },
  ];

  const total = raw.reduce((sum, s) => sum + s.value, 0);
  return raw.map((seg) => ({
    ...seg,
    percent: total > 0 ? Math.round((seg.value / total) * 1000) / 10 : 0,
  }));
}

/**
 * Filters and sorts Quran bookmarks either by Surah/Ayah order (useful for sequential prayer recitation)
 * or by most recently updated/created.
 */
export function sortQuranBookmarks(
  bookmarks: BookmarkItem[],
  mode: QuranBookmarkSortMode = 'surah'
): BookmarkItem[] {
  const quranOnly = bookmarks.filter((b) => b.type === 'quran');
  if (mode === 'recent') {
    return [...quranOnly].sort(
      (a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0)
    );
  }
  return [...quranOnly].sort((a, b) => {
    const sA = a.surah ?? Number.MAX_SAFE_INTEGER;
    const sB = b.surah ?? Number.MAX_SAFE_INTEGER;
    if (sA !== sB) return sA - sB;
    const ayA = a.ayah ?? 0;
    const ayB = b.ayah ?? 0;
    if (ayA !== ayB) return ayA - ayB;
    const endA = a.ayahEnd ?? ayA;
    const endB = b.ayahEnd ?? ayB;
    if (endA !== endB) return endA - endB;
    return (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0);
  });
}
