import type { AwammCategory, AwammEntry } from '../types/models.ts';
import { shiftDateKey } from './stats.ts';
import { getLocalDateKey } from './storage.ts';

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
    sourcePlaceholder: 'ชื่อผู้แต่ง / บทที่อ่าน',
  },
  {
    id: 'online_study',
    label: 'เรียนออนไลน์ / ฟังย้อนหลัง',
    shortLabel: 'ออนไลน์',
    sourcePlaceholder: 'ชื่อคอร์ส / ช่อง / ผู้สอน',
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

export function formatDurationTh(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} นาที`;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins > 0 ? `${hrs} ชม. ${mins} นาที` : `${hrs} ชม.`;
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
    const mins = typeof e.durationMinutes === 'number' && e.durationMinutes > 0 ? e.durationMinutes : 0;
    totalMinutes += mins;

    const cat = e.category in catCounts ? e.category : 'other';
    catCounts[cat].count += 1;
    catCounts[cat].minutes += mins;

    if (typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date)) {
      activeDatesSet.add(e.date);
      const mk = e.date.slice(0, 7);
      const mb = (monthBuckets[mk] ??= { count: 0, minutes: 0 });
      mb.count += 1;
      mb.minutes += mins;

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
