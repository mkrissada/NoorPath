import type {
  AwammCategory,
  AwammEntry,
  AwammEpisodeItem,
  AwammEpisodeSession,
} from '../types/models.ts';
import { shiftDateKey } from './stats.ts';
import {
  formatMinutesToHms,
  getLocalDateKey,
  normalizeDurationHms,
  parseDurationToMinutes,
} from './storage.ts';

export { formatMinutesToHms, normalizeDurationHms, parseDurationToMinutes };

export interface AwammCategoryMeta {
  id: AwammCategory;
  label: string;
  shortLabel: string;
  sourcePlaceholder: string;
}

export const AWAMM_CATEGORY_META: AwammCategoryMeta[] = [
  {
    id: 'live_lecture',
    label: 'ฟังบรรยายสด / คุฏบะฮ์',
    shortLabel: 'บรรยายสด',
    sourcePlaceholder: 'ชื่อวิทยากร / สถานที่บรรยาย',
  },
  {
    id: 'mosque_event',
    label: 'ร่วมงานมัสยิด / ฮะละเกาะฮ์',
    shortLabel: 'งานมัสยิด',
    sourcePlaceholder: 'ชื่อมัสยิด / ชื่อวงเรียน',
  },
  {
    id: 'book_reading',
    label: 'อ่านหนังสือ / ตำราเพิ่มเติม',
    shortLabel: 'อ่านหนังสือ',
    sourcePlaceholder: 'ชื่อผู้แต่ง / สำนักพิมพ์',
  },
  {
    id: 'online_study',
    label: 'เรียนออนไลน์ / หลักสูตร / ซีรีส์',
    shortLabel: 'ออนไลน์',
    sourcePlaceholder: 'ชื่อผู้สอน / ช่อง / สถาบัน (เช่น อ.อามีน ลอนา)',
  },
  {
    id: 'other',
    label: 'กิจกรรมพัฒนาตนเองอื่นๆ',
    shortLabel: 'อื่นๆ',
    sourcePlaceholder: 'แหล่งอ้างอิง / สถานที่',
  },
];

export interface AwammCategoryStat {
  id: AwammCategory;
  label: string;
  shortLabel: string;
  count: number;
  minutes: number;
  percent: number;
}

export interface AwammMonthlyPoint {
  monthKey: string; // YYYY-MM
  label: string;
  count: number;
  minutes: number;
}

export interface AwammDashboardStats {
  totalEntries: number;
  totalMinutes: number;
  totalPagesRead: number;
  totalEpisodesStudied: number;
  thisMonthCount: number;
  lastMonthCount: number;
  monthDelta: number;
  thisWeekCount: number;
  activeDaysCount: number;
  currentStreak: number;
  longestStreak: number;
  topCategory: AwammCategory | null;
  byCategory: AwammCategoryStat[];
  monthlySeries: AwammMonthlyPoint[];
}

const THAI_MONTH_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function splitMinutesAcrossDates(
  totalMinutes: number,
  dates: string[]
): AwammEpisodeSession[] {
  const cleanDates = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const safeTotal = Math.max(0, Math.round(totalMinutes));
  if (cleanDates.length === 0 || safeTotal <= 0) return [];

  const sorted = [...cleanDates].sort((a, b) => a.localeCompare(b));
  const n = sorted.length;
  const base = Math.floor(safeTotal / n);
  const rem = safeTotal % n;

  return sorted
    .map((date, idx) => ({
      date,
      durationMinutes: base + (idx < rem ? 1 : 0),
    }))
    .filter((s) => s.durationMinutes > 0);
}

export function formatDurationTh(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} นาที`;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins > 0 ? `${hrs} ชม. ${mins} นาที` : `${hrs} ชม.`;
}

export function getEffectiveEpisodeMinutes(ep: AwammEpisodeItem): number {
  if (ep.sessions && ep.sessions.length > 0) {
    let sessSum = 0;
    for (const s of ep.sessions) {
      if (typeof s.durationMinutes === 'number' && s.durationMinutes > 0) {
        sessSum += s.durationMinutes;
      }
    }
    if (sessSum > 0) return sessSum;
  }
  return typeof ep.durationMinutes === 'number' && ep.durationMinutes > 0
    ? ep.durationMinutes
    : 0;
}

export function getEffectiveAwammMinutes(entry: AwammEntry): number {
  if (entry.studiedEpisodes && entry.studiedEpisodes.length > 0) {
    let epSum = 0;
    for (const ep of entry.studiedEpisodes) {
      epSum += getEffectiveEpisodeMinutes(ep);
    }
    if (epSum > 0) return epSum;
  }
  return typeof entry.durationMinutes === 'number' && entry.durationMinutes > 0
    ? entry.durationMinutes
    : 0;
}

export function parseEpisodeSelection(input: string, maxEpisode = 2000): number[] {
  const limit = Math.max(1, Math.floor(maxEpisode));
  const normalized = input.replace(/[–—~]/g, '-');
  const tokens = normalized.split(/[,\n;]+/);
  const nums = new Set<number>();

  for (const rawToken of tokens) {
    const token = rawToken.trim();
    if (!token) continue;
    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const a = Number(rangeMatch[1]);
      const b = Number(rangeMatch[2]);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const start = Math.max(1, Math.min(a, b));
      const end = Math.min(limit, Math.max(a, b));
      for (let n = start; n <= end; n++) {
        nums.add(n);
      }
      continue;
    }

    for (const part of token.split(/\s+/)) {
      if (!/^\d+$/.test(part)) continue;
      const n = Number(part);
      if (n >= 1 && n <= limit) {
        nums.add(n);
      }
    }
  }

  return Array.from(nums).sort((a, b) => a - b);
}

export function formatEpisodeRanges(episodeNumbers: number[]): string {
  const sorted = Array.from(
    new Set(
      episodeNumbers
        .filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 1)
        .map((n) => Math.floor(n))
    )
  ).sort((a, b) => a - b);

  if (sorted.length === 0) return '';

  const parts: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === end + 1) {
      end = cur;
    } else {
      parts.push(start === end ? `${start}` : `${start}–${end}`);
      start = cur;
      end = cur;
    }
  }
  parts.push(start === end ? `${start}` : `${start}–${end}`);
  return parts.join(', ');
}

export function getNextUnstudiedEpisode(
  studiedEpisodes?: AwammEpisodeItem[],
  totalEpisodes?: number
): number {
  const set = new Set<number>();
  let maxNum = 0;
  for (const ep of studiedEpisodes ?? []) {
    if (typeof ep.episodeNumber === 'number' && ep.episodeNumber >= 1) {
      const n = Math.floor(ep.episodeNumber);
      set.add(n);
      if (n > maxNum) maxNum = n;
    }
  }

  const limit =
    typeof totalEpisodes === 'number' && Number.isFinite(totalEpisodes) && totalEpisodes > 0
      ? Math.floor(totalEpisodes)
      : 0;
  if (limit > 0) {
    for (let n = 1; n <= limit; n++) {
      if (!set.has(n)) return n;
    }
  }
  return maxNum + 1;
}

export function computeBookProgressPercent(
  pagesRead?: number,
  totalPages?: number
): number | null {
  if (
    typeof pagesRead !== 'number' ||
    !Number.isFinite(pagesRead) ||
    pagesRead <= 0 ||
    typeof totalPages !== 'number' ||
    !Number.isFinite(totalPages) ||
    totalPages <= 0
  ) {
    return null;
  }
  return Math.max(0, Math.min(100, Math.round((pagesRead / totalPages) * 100)));
}

export function computeCourseProgressPercent(
  studiedCount: number,
  totalEpisodes?: number
): number | null {
  if (
    typeof totalEpisodes !== 'number' ||
    !Number.isFinite(totalEpisodes) ||
    totalEpisodes <= 0
  ) {
    return null;
  }
  const safeCount = Math.max(0, Math.floor(studiedCount));
  return Math.max(0, Math.min(100, Math.round((safeCount / totalEpisodes) * 100)));
}

function shiftMonthKey(year: number, month1To12: number, deltaMonths: number): {
  year: number;
  month: number;
  monthKey: string;
} {
  const totalMonths = year * 12 + (month1To12 - 1) + deltaMonths;
  const ny = Math.floor(totalMonths / 12);
  const nm = ((totalMonths % 12) + 12) % 12 + 1;
  return {
    year: ny,
    month: nm,
    monthKey: `${ny}-${String(nm).padStart(2, '0')}`,
  };
}

export function computeAwammStats(
  entries: AwammEntry[],
  todayDateKey = getLocalDateKey()
): AwammDashboardStats {
  const [yStr, mStr, dStr] = todayDateKey.split('-');
  const todayYear = Number(yStr) || new Date().getFullYear();
  const todayMonth = Number(mStr) || 1;
  const todayUtc = new Date(Date.UTC(todayYear, todayMonth - 1, Number(dStr) || 1));
  const jsDay = todayUtc.getUTCDay(); // 0=Sun, 1=Mon
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const mondayKey = shiftDateKey(todayDateKey, -offsetFromMonday);

  const thisMonthKey = `${todayYear}-${String(todayMonth).padStart(2, '0')}`;
  const lastMonthKey = shiftMonthKey(todayYear, todayMonth, -1).monthKey;

  let totalMinutes = 0;
  let totalPagesRead = 0;
  let totalEpisodesStudied = 0;
  let thisMonthCount = 0;
  let lastMonthCount = 0;
  let thisWeekCount = 0;

  const catCounts: Record<AwammCategory, { count: number; minutes: number }> = {
    live_lecture: { count: 0, minutes: 0 },
    mosque_event: { count: 0, minutes: 0 },
    book_reading: { count: 0, minutes: 0 },
    online_study: { count: 0, minutes: 0 },
    other: { count: 0, minutes: 0 },
  };
  const monthBuckets: Record<string, { count: number; minutes: number }> = {};
  const activeDatesSet = new Set<string>();

  for (const e of entries) {
    const mins = getEffectiveAwammMinutes(e);
    totalMinutes += mins;

    if (typeof e.pagesRead === 'number' && e.pagesRead > 0) {
      totalPagesRead += e.pagesRead;
    }
    if (e.studiedEpisodes && e.studiedEpisodes.length > 0) {
      totalEpisodesStudied += e.studiedEpisodes.length;
    }

    const cat = e.category in catCounts ? e.category : 'other';
    catCounts[cat].count += 1;
    catCounts[cat].minutes += mins;

    let distributedSessionMins = 0;
    if (e.studiedEpisodes && e.studiedEpisodes.length > 0) {
      for (const ep of e.studiedEpisodes) {
        if (ep.sessions && ep.sessions.length > 0) {
          for (const s of ep.sessions) {
            if (typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date)) {
              activeDatesSet.add(s.date);
              const smk = s.date.slice(0, 7);
              const smb = (monthBuckets[smk] ??= { count: 0, minutes: 0 });
              const sMins =
                typeof s.durationMinutes === 'number' && s.durationMinutes > 0
                  ? s.durationMinutes
                  : 0;
              smb.minutes += sMins;
              distributedSessionMins += sMins;
            }
          }
        } else if (
          typeof ep.studiedDate === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(ep.studiedDate)
        ) {
          activeDatesSet.add(ep.studiedDate);
        }
      }
    }

    if (typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)) {
      activeDatesSet.add(e.date);
      const mk = e.date.slice(0, 7);
      const mb = (monthBuckets[mk] ??= { count: 0, minutes: 0 });
      mb.count += 1;
      mb.minutes += Math.max(0, mins - distributedSessionMins);

      if (mk === thisMonthKey) thisMonthCount += 1;
      else if (mk === lastMonthKey) lastMonthCount += 1;

      if (e.date >= mondayKey && e.date <= todayDateKey) {
        thisWeekCount += 1;
      }
    }
  }

  const activeDates = Array.from(activeDatesSet).sort();
  let currentStreak = 0;
  let cursor = activeDatesSet.has(todayDateKey)
    ? todayDateKey
    : activeDatesSet.has(shiftDateKey(todayDateKey, -1))
      ? shiftDateKey(todayDateKey, -1)
      : '';
  while (cursor && activeDatesSet.has(cursor)) {
    currentStreak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  let longestStreak = 0;
  let run = 0;
  let prev = '';
  for (const dk of activeDates) {
    if (prev && shiftDateKey(prev, 1) === dk) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = dk;
  }

  const totalEntries = entries.length;
  let topCategory: AwammCategory | null = null;
  let topCount = 0;
  const byCategory: AwammCategoryStat[] = AWAMM_CATEGORY_META.map((meta) => {
    const bucket = catCounts[meta.id];
    if (bucket.count > topCount) {
      topCount = bucket.count;
      topCategory = meta.id;
    }
    return {
      id: meta.id,
      label: meta.label,
      shortLabel: meta.shortLabel,
      count: bucket.count,
      minutes: bucket.minutes,
      percent: totalEntries > 0 ? Math.round((bucket.count / totalEntries) * 100) : 0,
    };
  });

  const monthlySeries: AwammMonthlyPoint[] = [];
  for (let delta = -5; delta <= 0; delta++) {
    const { year, month, monthKey } = shiftMonthKey(todayYear, todayMonth, delta);
    const beShort = String((year + 543) % 100).padStart(2, '0');
    const bucket = monthBuckets[monthKey] ?? { count: 0, minutes: 0 };
    monthlySeries.push({
      monthKey,
      label: `${THAI_MONTH_SHORT[month - 1]} ${beShort}`,
      count: bucket.count,
      minutes: bucket.minutes,
    });
  }

  return {
    totalEntries,
    totalMinutes,
    totalPagesRead,
    totalEpisodesStudied,
    thisMonthCount,
    lastMonthCount,
    monthDelta: thisMonthCount - lastMonthCount,
    thisWeekCount,
    activeDaysCount: activeDatesSet.size,
    currentStreak,
    longestStreak,
    topCategory,
    byCategory,
    monthlySeries,
  };
}
